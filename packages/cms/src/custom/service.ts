/**
 * Struktur-Dienst: eigene Inhaltstypen und Einzeleinträge anlegen, ändern und löschen.
 *
 * Jede Änderung wird zuerst als Plan berechnet (verständliche Änderungen plus SQL aus demselben
 * Modellvergleich wie die Migrationen des Projekts). Beim Speichern läuft sie unter einer Sperre in
 * einer Transaktion: SQL ausführen, Definition speichern, Protokoll schreiben, Strukturstand erhöhen.
 * Danach laden alle Prozesse den neuen Stand (`cms.ready()`).
 */
import { sql } from "drizzle-orm";
import type pg from "pg";
import { ADMIN_ROLE, hasRole, type AuthUser } from "../auth/access.js";
import { extendConfig, RESERVED_SLUGS, type CmsConfig, type CollectionConfig, type GlobalConfig } from "../config/define.js";
import { EditConflictError, ForbiddenError, NotFoundError, ValidationError, isCmsError } from "../errors.js";
import { diffSchemas } from "../migrations/diff.js";
import { quoteIdent } from "../model/naming.js";
import { CHANGES_TABLE, CONTENT_TYPES_TABLE, SCHEMA_LOG_TABLE, USERS_TABLE } from "../model/system.js";
import type { Database } from "../data/executor.js";
import { uuidv7 } from "../uuid.js";
import {
  describeChanges,
  parseDefinition,
  renameHints,
  toEntityConfig,
  walkFields,
  type CustomLabel,
  type CustomTypeDefinition,
  type DefinitionIssue,
  type SchemaChange,
} from "./definition.js";

/** Sperre, damit nie zwei Strukturänderungen (oder eine Migration) gleichzeitig laufen. */
const LOCK_KEY = 7_301_220_014;

export type SchemaActor = AuthUser | "system";

export interface SchemaHost {
  db: Database;
  pool: pg.Pool;
  /** Stand aus `defineConfig` (ohne eigene Typen). */
  codeConfig: CmsConfig;
  current: () => CmsConfig;
  available: () => boolean;
  problems: () => readonly { slug: string; message: string }[];
  /** Neuen Stand laden (nach einer gespeicherten Änderung). */
  reload: () => Promise<void>;
}

export interface ContentTypeSummary {
  slug: string;
  kind: "collection" | "global";
  /** `code`: im Projekt definiert, `module`: aus einem Modul, `custom`: in der Verwaltung angelegt. */
  source: "code" | "module" | "custom";
  labels: { singular: CustomLabel | string; plural: CustomLabel | string };
  fieldCount: number;
  /** Nur bei eigenen Typen. */
  definition?: CustomTypeDefinition;
  updatedAt?: Date;
}

export interface SchemaPlan {
  definition: CustomTypeDefinition | undefined;
  /** Verständliche Änderungen. */
  changes: SchemaChange[];
  /** SQL, das ausgeführt wird. */
  statements: string[];
  /** Es gehen Daten verloren (Felder oder Tabellen werden gelöscht): ausdrücklich bestätigen. */
  dataLoss: boolean;
  /** Was bei vorhandenen Daten scheitern kann. */
  warnings: string[];
}

export interface SchemaLogEntry {
  id: string;
  slug: string;
  action: "create" | "update" | "delete";
  changes: SchemaChange[];
  statements: string[];
  author: { id: string; name: string | null; email: string } | null;
  createdAt: Date;
}

interface Row extends Record<string, unknown> {
  id: string;
  slug: string;
  definition: CustomTypeDefinition;
  position: number;
  updated_at: Date;
  author_id: string | null;
}

const T_LOG = sql.raw(quoteIdent(SCHEMA_LOG_TABLE));
const T_USERS = sql.raw(quoteIdent(USERS_TABLE));

export class SchemaService {
  constructor(private readonly host: SchemaHost) {}

  /** Darf diese Person die Struktur ändern? (Nur Administratoren.) */
  canManage(user: AuthUser | null): boolean {
    return hasRole(user, ADMIN_ROLE);
  }

  private require(actor: SchemaActor): void {
    if (actor !== "system" && !this.canManage(actor)) {
      throw new ForbiddenError("Keine Berechtigung: Nur Administratoren ändern das Inhaltsmodell.");
    }
  }

  private requireAvailable(): void {
    if (!this.host.available()) {
      throw new ValidationError([
        { path: "", message: "Eigene Inhaltstypen sind noch nicht eingerichtet: Die Migration dafür fehlt (einsdrei migrate:generate, dann einsdrei migrate)." },
      ]);
    }
  }

  /** Ob die Tabellen für eigene Inhaltstypen bestehen (Migration ausgeführt). */
  get available(): boolean {
    return this.host.available();
  }

  /** Eigene Typen, die nicht geladen werden konnten (z. B. Kennung inzwischen im Code vergeben). */
  get problems(): readonly { slug: string; message: string }[] {
    return this.host.problems();
  }

  /** Alle Inhaltstypen und Einzeleinträge: aus dem Code (nur lesen) und eigene. */
  async list(actor: SchemaActor): Promise<ContentTypeSummary[]> {
    this.require(actor);
    const config = this.host.codeConfig;
    const moduleSlugs = new Set(config.modules.flatMap((module) => [...(module.collections ?? []), ...(module.globals ?? [])].map((entity) => entity.slug)));
    const summaries: ContentTypeSummary[] = [];
    for (const entity of [...config.collections, ...config.globals]) {
      const labels =
        entity.kind === "collection"
          ? { singular: entity.labels?.singular ?? entity.slug, plural: entity.labels?.plural ?? entity.slug }
          : { singular: entity.label ?? entity.slug, plural: entity.label ?? entity.slug };
      summaries.push({ slug: entity.slug, kind: entity.kind, source: moduleSlugs.has(entity.slug) ? "module" : "code", labels, fieldCount: Object.keys(entity.fields).length });
    }
    if (this.host.available()) {
      for (const row of await this.rows()) {
        summaries.push({
          slug: row.slug,
          kind: row.definition.kind,
          source: "custom",
          labels: row.definition.labels,
          fieldCount: row.definition.fields.length,
          definition: row.definition,
          updatedAt: new Date(row.updated_at),
        });
      }
    }
    return summaries;
  }

  /** Ein eigener Typ mit Definition und Stand (für Konflikterkennung beim Speichern). */
  async get(actor: SchemaActor, slug: string): Promise<{ definition: CustomTypeDefinition; updatedAt: Date }> {
    this.require(actor);
    this.requireAvailable();
    const row = (await this.rows()).find((candidate) => candidate.slug === slug);
    if (!row) {
      throw new NotFoundError(`Eigener Inhaltstyp «${slug}» nicht gefunden.`);
    }
    return { definition: row.definition, updatedAt: new Date(row.updated_at) };
  }

  /** Plan einer Änderung, ohne sie auszuführen. Ohne `slug`: neuer Typ. */
  async plan(actor: SchemaActor, input: unknown, options: { slug?: string } = {}): Promise<SchemaPlan> {
    this.require(actor);
    this.requireAvailable();
    const rows = await this.rows();
    return this.compute(rows, input, options.slug);
  }

  /**
   * Änderung ausführen. Ohne `slug`: neuer Typ. Gehen Daten verloren, braucht es `allowDataLoss: true`.
   * `expectedUpdatedAt`: Stand, auf dem die Änderung beruht (sonst Konflikt statt still überschreiben).
   */
  async save(
    actor: SchemaActor,
    input: unknown,
    options: { slug?: string; allowDataLoss?: boolean; expectedUpdatedAt?: Date | string } = {},
  ): Promise<{ definition: CustomTypeDefinition; updatedAt: Date; plan: SchemaPlan }> {
    this.require(actor);
    this.requireAvailable();
    const result = await this.locked(async (client) => {
      const rows = await this.rows(client);
      const existing = options.slug === undefined ? undefined : rows.find((row) => row.slug === options.slug);
      if (options.slug !== undefined && !existing) {
        throw new NotFoundError(`Eigener Inhaltstyp «${options.slug}» nicht gefunden.`);
      }
      if (existing && options.expectedUpdatedAt !== undefined && new Date(options.expectedUpdatedAt).getTime() !== new Date(existing.updated_at).getTime()) {
        throw new EditConflictError("Das Inhaltsmodell wurde inzwischen von jemand anderem geändert. Bitte neu laden.", {
          updatedAt: new Date(existing.updated_at),
          updatedBy: existing.author_id,
        });
      }
      const plan = this.compute(rows, input, options.slug);
      const definition = plan.definition;
      if (!definition) {
        throw new ValidationError([{ path: "", message: "Ungültige Eingabe" }]);
      }
      if (plan.dataLoss && !options.allowDataLoss) {
        throw new ValidationError([{ path: "allowDataLoss", message: "Diese Änderung löscht gespeicherte Werte. Bitte ausdrücklich bestätigen." }]);
      }
      if (existing && plan.changes.length === 0) {
        return { definition, updatedAt: new Date(existing.updated_at), plan };
      }
      await this.execute(client, plan.statements);
      const author = actor === "system" ? null : actor.id;
      let updatedAt: Date;
      if (existing) {
        const updated = await client.query<{ updated_at: Date }>(
          `UPDATE ${quoteIdent(CONTENT_TYPES_TABLE)} SET "definition" = $1, "updated_at" = now(), "author_id" = $2 WHERE "id" = $3 RETURNING "updated_at"`,
          [JSON.stringify(definition), author, existing.id],
        );
        updatedAt = new Date(updated.rows[0]?.updated_at ?? Date.now());
      } else {
        const position = rows.reduce((max, row) => Math.max(max, row.position), -1) + 1;
        const inserted = await client.query<{ updated_at: Date }>(
          `INSERT INTO ${quoteIdent(CONTENT_TYPES_TABLE)} ("id", "slug", "kind", "definition", "position", "author_id") VALUES ($1, $2, $3, $4, $5, $6) RETURNING "updated_at"`,
          [uuidv7(), definition.slug, definition.kind, JSON.stringify(definition), position, author],
        );
        updatedAt = new Date(inserted.rows[0]?.updated_at ?? Date.now());
      }
      await this.logAndStamp(client, definition.slug, existing ? "update" : "create", plan, author);
      return { definition, updatedAt, plan };
    });
    await this.host.reload();
    return result;
  }

  /** Plan zum Löschen eines eigenen Typs (Tabellen samt Einträgen). */
  async planRemove(actor: SchemaActor, slug: string): Promise<SchemaPlan> {
    this.require(actor);
    this.requireAvailable();
    return this.computeRemove(await this.rows(), slug);
  }

  /** Eigenen Typ samt allen Einträgen löschen. Braucht `confirm: true`. */
  async remove(actor: SchemaActor, slug: string, options: { confirm?: boolean } = {}): Promise<SchemaPlan> {
    this.require(actor);
    this.requireAvailable();
    const plan = await this.locked(async (client) => {
      const rows = await this.rows(client);
      const result = this.computeRemove(rows, slug);
      if (!options.confirm) {
        throw new ValidationError([{ path: "confirm", message: "Löschen entfernt alle Einträge dieses Typs. Bitte ausdrücklich bestätigen." }]);
      }
      await this.execute(client, result.statements);
      await client.query(`DELETE FROM ${quoteIdent(CONTENT_TYPES_TABLE)} WHERE "slug" = $1`, [slug]);
      await this.logAndStamp(client, slug, "delete", result, actor === "system" ? null : actor.id);
      return result;
    });
    await this.host.reload();
    return plan;
  }

  /** Protokoll der Strukturänderungen, neueste zuerst. */
  async log(actor: SchemaActor, options: { slug?: string; limit?: number } = {}): Promise<SchemaLogEntry[]> {
    this.require(actor);
    this.requireAvailable();
    const limit = Math.min(Math.max(Math.trunc(options.limit ?? 50), 1), 200);
    const result = await this.host.db.execute<{
      id: string;
      slug: string;
      action: SchemaLogEntry["action"];
      changes: SchemaChange[];
      statements: string[];
      created_at: Date | string;
      author_id: string | null;
      author_name: string | null;
      author_email: string | null;
    }>(sql`
      SELECT l."id", l."slug", l."action", l."changes", l."statements", l."created_at", l."author_id", u."name" AS author_name, u."email" AS author_email
      FROM ${T_LOG} l LEFT JOIN ${T_USERS} u ON u."id" = l."author_id"
      ${options.slug ? sql`WHERE l."slug" = ${options.slug}` : sql``}
      ORDER BY l."created_at" DESC, l."id" DESC LIMIT ${limit}
    `);
    return result.rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      action: row.action,
      changes: row.changes,
      statements: row.statements,
      author: row.author_id && row.author_email ? { id: row.author_id, name: row.author_name, email: row.author_email } : null,
      createdAt: new Date(row.created_at),
    }));
  }

  // -------------------------------------------------------------------------------------------

  private async rows(client?: pg.PoolClient): Promise<Row[]> {
    const text = `SELECT "id", "slug", "definition", "position", "updated_at", "author_id" FROM ${quoteIdent(CONTENT_TYPES_TABLE)} ORDER BY "position", "created_at"`;
    if (client) {
      return (await client.query<Row>(text)).rows;
    }
    return (await this.host.db.execute<Row>(sql.raw(text))).rows;
  }

  private entries(definitions: readonly CustomTypeDefinition[]): { definition: CustomTypeDefinition; entity: CollectionConfig | GlobalConfig }[] {
    const url = this.host.codeConfig.customTypes.url;
    return definitions.map((definition) => ({ definition, entity: toEntityConfig(definition, { url }) }));
  }

  /** Stand mit den gegebenen Definitionen; solche, die nicht passen (siehe `problems`), bleiben aussen vor. */
  private configWith(definitions: readonly CustomTypeDefinition[]): CmsConfig {
    const problems = new Set(this.host.problems().map((problem) => problem.slug));
    return extendConfig(this.host.codeConfig, this.entries(definitions.filter((definition) => !problems.has(definition.slug))));
  }

  private compute(rows: readonly Row[], input: unknown, slug: string | undefined): SchemaPlan {
    const config = this.host.codeConfig;
    const current = rows.map((row) => row.definition);
    const previous = slug === undefined ? undefined : current.find((definition) => definition.slug === slug);
    const others = current.filter((definition) => definition.slug !== slug);
    const collectionSlugs = new Set([
      ...config.collections.map((entity) => entity.slug),
      ...others.filter((definition) => definition.kind === "collection").map((definition) => definition.slug),
    ]);
    const candidate = typeof input === "object" && input !== null ? (input as { slug?: unknown; kind?: unknown }) : {};
    if (typeof candidate.slug === "string" && candidate.kind === "collection") {
      // Verknüpfungen auf sich selbst (z. B. «verwandte Einträge»).
      collectionSlugs.add(candidate.slug);
    }
    const { definition, issues } = parseDefinition(input, {
      localization: config.localization,
      codeSlugs: config.codeSlugs,
      collectionSlugs,
      others,
      previous,
      reservedSlugs: RESERVED_SLUGS,
    });
    if (!definition) {
      throw new ValidationError(issues);
    }
    const next = previous ? current.map((entry) => (entry.slug === slug ? definition : entry)) : [...current, definition];
    let before: CmsConfig;
    let after: CmsConfig;
    try {
      before = this.configWith(current);
      after = this.configWith(next);
    } catch (error) {
      if (isCmsError(error) && error.code === "config") {
        throw new ValidationError([{ path: "", message: `Die Definition passt nicht zum Inhaltsmodell: ${error.message}` }]);
      }
      throw error;
    }
    const beforePlan = before.model.entities.get(definition.slug)?.plan;
    const afterPlan = after.model.entities.get(definition.slug)?.plan;
    const hints = previous && beforePlan && afterPlan ? renameHints(previous, definition, beforePlan, afterPlan) : {};
    const diff = diffSchemas(before.model.schema, after.model.schema, hints, { defaultLocale: config.localization?.defaultLocale });
    const changes = describeChanges(previous, definition);
    const warnings = [...diff.warnings];
    for (const change of changes) {
      if (change.kind === "unique") {
        warnings.push("Eindeutig: Gibt es schon Einträge mit gleichem Wert, schlägt das Speichern fehl.");
      }
      if (change.kind === "removeOptions") {
        warnings.push("Entfernte Optionen: Verwenden Einträge sie noch, schlägt das Speichern fehl.");
      }
    }
    return { definition, changes, statements: diff.statements, dataLoss: diff.dataLoss.length > 0, warnings: [...new Set(warnings)] };
  }

  private computeRemove(rows: readonly Row[], slug: string): SchemaPlan {
    const current = rows.map((row) => row.definition);
    const target = current.find((definition) => definition.slug === slug);
    if (!target) {
      throw new NotFoundError(`Eigener Inhaltstyp «${slug}» nicht gefunden.`);
    }
    const users: string[] = [];
    for (const other of current) {
      if (other.slug === slug) {
        continue;
      }
      walkFields(other.fields, (field) => {
        if (field.type === "relationship" && field.to === slug) {
          users.push(other.slug);
        }
      });
    }
    if (users.length > 0) {
      const issues: DefinitionIssue[] = [{ path: "", message: `Andere Inhaltstypen verknüpfen darauf: ${[...new Set(users)].join(", ")}. Zuerst diese Felder entfernen.` }];
      throw new ValidationError(issues);
    }
    const before = this.configWith(current);
    const after = this.configWith(current.filter((definition) => definition.slug !== slug));
    const diff = diffSchemas(before.model.schema, after.model.schema, {}, {});
    return { definition: target, changes: describeChanges(target, undefined), statements: diff.statements, dataLoss: true, warnings: diff.warnings };
  }

  private async execute(client: pg.PoolClient, statements: readonly string[]): Promise<void> {
    for (const statement of statements) {
      try {
        await client.query(statement);
      } catch (error) {
        const code = (error as { code?: unknown }).code;
        if (code === "23505") {
          throw new ValidationError([{ path: "", message: "Die Änderung passt nicht zu den vorhandenen Einträgen: Mehrere Einträge haben denselben Wert." }]);
        }
        if (code === "23514") {
          throw new ValidationError([{ path: "", message: "Die Änderung passt nicht zu den vorhandenen Einträgen: Sie verwenden einen Wert, den es danach nicht mehr gibt." }]);
        }
        if (code === "23502") {
          throw new ValidationError([{ path: "", message: "Die Änderung passt nicht zu den vorhandenen Einträgen: Es fehlen Werte." }]);
        }
        throw error;
      }
    }
  }

  private async logAndStamp(client: pg.PoolClient, slug: string, action: SchemaLogEntry["action"], plan: SchemaPlan, author: string | null): Promise<void> {
    await client.query(
      `INSERT INTO ${quoteIdent(SCHEMA_LOG_TABLE)} ("id", "slug", "action", "changes", "statements", "author_id") VALUES ($1, $2, $3, $4, $5, $6)`,
      [uuidv7(), slug, action, JSON.stringify(plan.changes), JSON.stringify(plan.statements), author],
    );
    // Struktur und Inhalte des Typs haben sich geändert: Zwischenspeicher aller Prozesse erneuern.
    for (const key of ["schema", `${plan.definition?.kind ?? "collection"}:${slug}`]) {
      await client.query(
        `INSERT INTO ${quoteIdent(CHANGES_TABLE)} ("key", "version", "changed_at") VALUES ($1, 1, now())
         ON CONFLICT ("key") DO UPDATE SET "version" = ${quoteIdent(CHANGES_TABLE)}."version" + 1, "changed_at" = now()`,
        [key],
      );
    }
  }

  private async locked<T>(action: (client: pg.PoolClient) => Promise<T>): Promise<T> {
    const client = await this.host.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock($1)", [LOCK_KEY]);
      const result = await action(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}

