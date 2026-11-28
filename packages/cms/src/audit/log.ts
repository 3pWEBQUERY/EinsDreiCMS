/**
 * Änderungsprotokoll: wer hat was wann geändert – Inhalte, Einzeleinträge, Medien und Benutzer.
 * Geschrieben wird nach jeder gespeicherten Änderung (Verwaltung, Live-Editor, REST, Skripte);
 * lesen dürfen nur Administratoren.
 */
import { sql, type SQL } from "drizzle-orm";
import { ADMIN_ROLE, type AuthUser } from "../auth/access.js";
import type { Database } from "../data/executor.js";
import { ForbiddenError, ValidationError } from "../errors.js";
import { quoteIdent } from "../model/naming.js";
import { AUDIT_TABLE, USERS_TABLE } from "../model/system.js";
import { isUuid, uuidv7 } from "../uuid.js";

export const AUDIT_KINDS = ["collection", "global", "media", "user"] as const;
export type AuditKind = (typeof AUDIT_KINDS)[number];

export const AUDIT_ACTIONS = [
  "create",
  "update",
  "publish",
  "unpublish",
  "discardDraft",
  "restoreVersion",
  "delete",
  "restore",
  "purge",
  "schedule",
  "unschedule",
  "upload",
  "invite",
  "export",
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

/** Was protokolliert wird. */
export interface AuditRecord {
  /** Person; `null` für das System (Skripte, Importe). */
  actorId: string | null;
  kind: AuditKind;
  /** Inhaltstyp, Einzeleintrag, `media` oder `users`. */
  slug: string;
  entryId: string | null;
  /** Bezeichnung zum Zeitpunkt der Änderung (Titel, Dateiname, E-Mail). */
  title: string | null;
  action: AuditAction;
  locale?: string | undefined;
  /** Geänderte Felder (oberste Ebene). */
  fields?: readonly string[] | undefined;
  /** Weitere Angaben, z. B. `{ scheduled: true }` oder `{ publishAt }`. */
  extra?: Readonly<Record<string, unknown>> | undefined;
}

export interface AuditEntry {
  id: string;
  createdAt: Date;
  /** Person; `null` für das System oder eine gelöschte Person. */
  actor: { id: string; name: string | null; email: string } | null;
  /** Es gab eine Person, ihr Konto ist aber gelöscht. */
  actorDeleted: boolean;
  kind: AuditKind;
  slug: string;
  entryId: string | null;
  title: string | null;
  action: AuditAction;
  locale: string | null;
  fields: string[];
  extra: Record<string, unknown>;
}

export interface AuditFilter {
  slug?: string | undefined;
  entryId?: string | undefined;
  actorId?: string | undefined;
  /** Nur Einträge vor diesem (Seite weiter: `next` der letzten Antwort). */
  before?: string | undefined;
  limit?: number | undefined;
}

export interface AuditPage {
  entries: AuditEntry[];
  /** Kennung für die nächste Seite; `null`, wenn es keine älteren Einträge gibt. */
  next: string | null;
}

/** Gespeichert als Entwurf: aufeinanderfolgende Änderungen derselben Person werden zusammengefasst. */
const MERGE_WINDOW_MINUTES = 10;

const AUDIT = sql.raw(quoteIdent(AUDIT_TABLE));
const USERS = sql.raw(quoteIdent(USERS_TABLE));

interface AuditRow extends Record<string, unknown> {
  id: string;
  created_at: Date | string;
  actor_id: string | null;
  had_actor: boolean;
  actor_name: string | null;
  actor_email: string | null;
  kind: AuditKind;
  slug: string;
  entry_id: string | null;
  title: string | null;
  action: AuditAction;
  locale: string | null;
  details: { fields?: string[]; extra?: Record<string, unknown> } | null;
}

/** Tabelle fehlt: Das Projekt hat die Migration für das Protokoll noch nicht ausgeführt. */
export function isMissingTable(error: unknown): boolean {
  const code = (value: unknown) => (typeof value === "object" && value !== null ? (value as { code?: unknown }).code : undefined);
  return code(error) === "42P01" || code((error as { cause?: unknown } | null)?.cause) === "42P01";
}

export class AuditLog {
  constructor(private readonly db: Database) {}

  /** Schreibt einen Eintrag. Wiederholtes Speichern eines Entwurfs ergänzt den letzten Eintrag, statt neue anzulegen. */
  async write(record: AuditRecord): Promise<void> {
    const fields = [...new Set(record.fields ?? [])].sort();
    const locale = record.locale ?? null;
    try {
      if (record.action === "update") {
        const latest = await this.db.execute<{ id: string; actor_id: string | null; action: string; locale: string | null; recent: boolean; details: AuditRow["details"] }>(sql`
          SELECT "id", "actor_id", "action", "locale", "details", "created_at" > now() - make_interval(mins => ${MERGE_WINDOW_MINUTES}) AS "recent"
          FROM ${AUDIT}
          WHERE "slug" = ${record.slug} AND "entry_id" IS NOT DISTINCT FROM ${record.entryId}
          ORDER BY "created_at" DESC, "id" DESC LIMIT 1`);
        const row = latest.rows[0];
        if (row?.recent && row.action === "update" && row.actor_id === record.actorId && row.locale === locale) {
          const merged = [...new Set([...(row.details?.fields ?? []), ...fields])].sort();
          await this.db.execute(sql`
            UPDATE ${AUDIT} SET "created_at" = now(), "title" = coalesce(${record.title}, "title"),
              "details" = jsonb_set("details", '{fields}', ${JSON.stringify(merged)}::jsonb)
            WHERE "id" = ${row.id}`);
          return;
        }
      }
      const details = { fields, ...(record.extra ? { extra: record.extra } : {}) };
      await this.db.execute(sql`
        INSERT INTO ${AUDIT} ("id", "actor_id", "kind", "slug", "entry_id", "title", "action", "locale", "details")
        VALUES (${uuidv7()}, ${record.actorId}, ${record.kind}, ${record.slug}, ${record.entryId}, ${record.title}, ${record.action}, ${locale}, ${JSON.stringify(details)}::jsonb)`);
    } catch (error) {
      if (isMissingTable(error)) {
        return;
      }
      throw error;
    }
  }

  /** Liste für Administratoren, neueste zuerst, seitenweise. */
  async list(actor: AuthUser | "system", filter: AuditFilter = {}): Promise<AuditPage> {
    if (actor !== "system" && actor.role !== ADMIN_ROLE) {
      throw new ForbiddenError("Das Änderungsprotokoll sehen nur Administratoren.");
    }
    const limit = Math.min(Math.max(filter.limit ?? 50, 1), 200);
    const conditions = [sql`TRUE`];
    if (filter.slug) {
      conditions.push(sql`a."slug" = ${filter.slug}`);
    }
    if (filter.entryId) {
      conditions.push(sql`a."entry_id" = ${filter.entryId}`);
    }
    if (filter.actorId) {
      if (!isUuid(filter.actorId)) {
        throw new ValidationError([{ path: "actor", message: "Ungültige ID" }]);
      }
      conditions.push(sql`a."actor_id" = ${filter.actorId}`);
    }
    if (filter.before) {
      if (!isUuid(filter.before)) {
        throw new ValidationError([{ path: "before", message: "Ungültige ID" }]);
      }
      conditions.push(sql`(a."created_at", a."id") < (SELECT "created_at", "id" FROM ${AUDIT} WHERE "id" = ${filter.before})`);
    }
    let rows: AuditRow[];
    try {
      const result = await this.db.execute<AuditRow>(sql`
        SELECT a.*, (a."details" ? 'actor') AS "had_actor", u."name" AS "actor_name", u."email" AS "actor_email"
        FROM ${AUDIT} a LEFT JOIN ${USERS} u ON u."id" = a."actor_id"
        WHERE ${sql.join(conditions, sql` AND `)}
        ORDER BY a."created_at" DESC, a."id" DESC
        LIMIT ${limit + 1}`);
      rows = result.rows;
    } catch (error) {
      if (isMissingTable(error)) {
        return { entries: [], next: null };
      }
      throw error;
    }
    const entries = rows.slice(0, limit).map(toEntry);
    return { entries, next: rows.length > limit ? (entries.at(-1)?.id ?? null) : null };
  }

  /** Bezeichnung eines endgültig gelöschten Eintrags aus dem Protokoll entfernen (Datenschutz). */
  async forgetEntry(slug: string, entryId: string): Promise<void> {
    await this.ignoreMissing(sql`UPDATE ${AUDIT} SET "title" = NULL WHERE "slug" = ${slug} AND "entry_id" = ${entryId}`);
  }

  /**
   * Vor dem Löschen eines Kontos: Einträge über das Konto verlieren die E-Mail-Adresse; Einträge der Person
   * bleiben (ohne Bezug zur Person, sobald das Konto weg ist), markiert als «gelöschte Person».
   */
  async forgetUser(userId: string): Promise<void> {
    await this.ignoreMissing(sql`UPDATE ${AUDIT} SET "title" = NULL WHERE "kind" = 'user' AND "entry_id" = ${userId}`);
    await this.ignoreMissing(sql`
      UPDATE ${AUDIT} SET "details" = jsonb_set("details", '{actor}', 'true'::jsonb) WHERE "actor_id" = ${userId}`);
  }

  /** Alle Einträge einer Person (für den Export ihrer Daten). */
  async byActor(userId: string): Promise<AuditEntry[]> {
    try {
      const result = await this.db.execute<AuditRow>(sql`
        SELECT a.*, FALSE AS "had_actor", u."name" AS "actor_name", u."email" AS "actor_email"
        FROM ${AUDIT} a LEFT JOIN ${USERS} u ON u."id" = a."actor_id"
        WHERE a."actor_id" = ${userId} ORDER BY a."created_at" DESC, a."id" DESC`);
      return result.rows.map(toEntry);
    } catch (error) {
      if (isMissingTable(error)) {
        return [];
      }
      throw error;
    }
  }

  private async ignoreMissing(query: SQL): Promise<void> {
    try {
      await this.db.execute(query);
    } catch (error) {
      if (!isMissingTable(error)) {
        throw error;
      }
    }
  }
}

function toEntry(row: AuditRow): AuditEntry {
  return {
    id: row.id,
    createdAt: new Date(row.created_at),
    actor: row.actor_id && row.actor_email ? { id: row.actor_id, name: row.actor_name, email: row.actor_email } : null,
    actorDeleted: !row.actor_id && row.had_actor,
    kind: row.kind,
    slug: row.slug,
    entryId: row.entry_id,
    title: row.title,
    action: row.action,
    locale: row.locale,
    fields: row.details?.fields ?? [],
    extra: row.details?.extra ?? {},
  };
}
