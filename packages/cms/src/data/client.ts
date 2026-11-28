import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import type { AuthUser } from "../auth/access.js";
import { AuthService, type UserDataExport } from "../auth/service.js";
import { AuditLog, isMissingTable } from "../audit/log.js";
import { ScheduleService } from "../schedule/service.js";
import { extendConfig, type CmsConfig, type CollectionConfig, type GlobalConfig } from "../config/define.js";
import type { Fields } from "../config/fields.js";
import { toEntityConfig, type CustomTypeDefinition } from "../custom/definition.js";
import { SchemaService } from "../custom/service.js";
import { buildDrizzleTables, type DynamicTable } from "../db/tables.js";
import { CmsError } from "../errors.js";
import type { Mailer } from "../mail/mailer.js";
import { MediaService, type MediaApi } from "../media/service.js";
import type { MediaStorage, StoredFile } from "../media/storage.js";
import { can, readMode, SYSTEM_ACTOR, type Actor } from "./actor.js";
import { quoteIdent } from "../model/naming.js";
import { CHANGES_TABLE, CONTENT_TYPES_TABLE, MEDIA_TABLE, SCHEDULE_TABLE } from "../model/system.js";
import { changeKey, watchCollection, watchGlobal, watchMedia, type ChangeContext, type ChangeListener } from "./changes.js";
import { CollectionStore } from "./collection.js";
import { EntityContext, type CmsContext } from "./context.js";
import { createTables, type Database, type Tables } from "./executor.js";
import { GlobalStore } from "./global.js";
import type { CollectionApi, GlobalApi } from "./types.js";

export type CollectionsApi<C extends readonly CollectionConfig[]> = {
  [K in C[number] as K["slug"]]: CollectionApi<K["fields"]>;
};

export type GlobalsApi<G extends readonly GlobalConfig[]> = {
  [K in G[number] as K["slug"]]: GlobalApi<K["fields"]>;
};

/** Zugriff mit festgelegten Rechten (System oder ein bestimmter Benutzer/Besucher). */
export interface ScopedCms<C extends readonly CollectionConfig[], G extends readonly GlobalConfig[]> {
  collections: CollectionsApi<C>;
  globals: GlobalsApi<G>;
  /** Mediathek. */
  media: MediaApi;
  /** Inhaltstyp nach Slug, auch eigene aus der Verwaltung (ohne Typen); `undefined`, wenn es ihn nicht gibt. */
  collection(slug: string): CollectionApi<Fields> | undefined;
  /** Einzeleintrag nach Slug, auch eigene aus der Verwaltung (ohne Typen). */
  global(slug: string): GlobalApi<Fields> | undefined;
}

export interface Cms<C extends readonly CollectionConfig[], G extends readonly GlobalConfig[]> {
  /**
   * Aktueller Stand: Konfiguration aus dem Code plus eigene Inhaltstypen aus der Verwaltung
   * (geladen mit `ready()`). Die Typen beschreiben nur den Stand aus dem Code.
   */
  readonly config: CmsConfig<C, G>;
  /**
   * Lädt eigene Inhaltstypen und Einzeleinträge, wenn sich die Struktur seit dem letzten Laden
   * geändert hat (auch aus einem anderen Prozess). Zu Beginn jeder Anfrage aufrufen; geprüft wird
   * höchstens einmal pro Sekunde (`fresh: true` prüft sofort).
   */
  ready(options?: { fresh?: boolean }): Promise<void>;
  /** Eigene Inhaltstypen und Einzeleinträge anlegen, ändern und löschen (nur Administratoren). */
  readonly schema: SchemaService;
  /** Volle Rechte: für Skripte, Importe, Hooks. Nie direkt mit Eingaben von Besuchern verwenden. */
  readonly system: ScopedCms<C, G>;
  /** Rechte eines angemeldeten Benutzers oder eines Besuchers (`null`). REST und Editor nutzen nur das. */
  as(user: AuthUser | null): ScopedCms<C, G>;
  /** Rechte eines Benutzers pro Inhaltstyp und Einzeleintrag (für Oberflächen: nur zeigen, was erlaubt ist). */
  permissions(user: AuthUser | null): Record<string, EntityPermissions>;
  /** Rechte in der Mediathek. */
  mediaPermissions(user: AuthUser | null): MediaPermissions;
  /**
   * Änderungsstand pro Inhaltstyp (`collection:pages`), Einzeleintrag (`global:company`) und Mediathek (`media`),
   * als Kennzeichen (Zähler und Zeitpunkt der letzten Änderung).
   * Steigt bei jeder Änderung, die Besucher sehen – aus jedem Prozess (Website, Skripte, weitere Instanzen).
   * Als Teil des Schlüssels im Zwischenspeicher verwendet, ist ein Ergebnis veraltet, sobald sich ein Stand ändert.
   */
  contentVersions(): Promise<Record<string, string>>;
  /** Höchstgrösse einer hochgeladenen Datei in Bytes. */
  readonly mediaUploadLimit: number;
  /** Mediendatei für die Auslieferung; `null`, wenn es sie nicht gibt. */
  readMediaFile(key: string): Promise<StoredFile | null>;
  /** Anmeldung, Benutzer, Sitzungen, Token. */
  readonly auth: AuthService;
  /** Änderungsprotokoll: wer hat was wann geändert (lesen nur Administratoren). */
  readonly audit: AuditLog;
  /** Geplantes Veröffentlichen. */
  readonly schedule: ScheduleService;
  /**
   * Alle Personendaten eines Kontos (revDSG, DSGVO): Konto, Sitzungen, App-Token, Anmeldeprotokoll,
   * verfasste Einträge, hochgeladene Bilder und Änderungen. Nur Administratoren; wird protokolliert.
   * Löschen: `auth.deleteUser` (entfernt Konto und Personendaten, Inhalte bleiben ohne Autor).
   */
  exportUserData(actor: AuthUser, userId: string): Promise<UserDataFullExport>;
  /**
   * Startet die regelmässigen Aufgaben dieses Prozesses: fällige Veröffentlichungen (jede Minute) und
   * Aufbewahrung (stündlich, z. B. Anmeldeprotokoll nach 90 Tagen). Liefert eine Funktion zum Anhalten.
   */
  startJobs(intervalMs?: number): () => void;
  /** E-Mail-Versand des Projekts (SMTP oder Postausgang), z. B. für Module. */
  readonly mailer: Mailer;
  /** Drizzle-Datenbank für eigene Abfragen in Projekten und Modulen. */
  readonly db: Database;
  /** Drizzle-Tabellen unter ihrem SQL-Namen. */
  readonly tables: ReadonlyMap<string, DynamicTable>;
  readonly pool: pg.Pool;
  /** Schliesst den Verbindungspool, sofern er von `createCms` angelegt wurde. */
  close(): Promise<void>;
}

export interface UserContentExport {
  kind: "collection" | "global";
  slug: string;
  /** Einträge, die die Person angelegt hat oder an deren Entwurf sie zuletzt gearbeitet hat. */
  entryIds: string[];
  /** Veröffentlichte Versionen der Person. */
  versions: number;
}

export interface UserDataFullExport extends UserDataExport {
  exportedAt: Date;
  content: UserContentExport[];
  media: { id: string; filename: string; createdAt: Date }[];
  changes: { at: Date; action: string; kind: string; slug: string; entryId: string | null; title: string | null; locale: string | null; fields: string[] }[];
}

export interface EntityPermissions {
  /** `true` alles, `"published"` nur Veröffentlichtes, `false` nichts. */
  read: boolean | "published";
  create: boolean;
  update: boolean;
  publish: boolean;
  delete: boolean;
}

export interface MediaPermissions {
  read: boolean;
  create: boolean;
  update: boolean;
  delete: boolean;
}

export interface CreateCmsMediaOptions {
  /** Speicher für Bilder (lokal oder S3-kompatibler Bucket). */
  storage: MediaStorage;
  /** Pfad, unter dem Dateien ausgeliefert werden. Standard: `/api/v1/files` (REST-Schnittstelle). */
  publicPath?: string;
  /** Höchstgrösse einer Datei in Bytes. Standard: 20 MB. */
  maxUploadBytes?: number;
}

export interface CreateCmsOptions {
  /** Bestehender Pool (z. B. geteilt mit dem Projekt). */
  pool?: pg.Pool;
  /** Alternativ: Verbindungs-URL; dann legt `createCms` den Pool an. */
  connectionString?: string;
  /**
   * Geheimer Schlüssel (mindestens 32 Zeichen, z. B. aus EINSDREI_SECRET).
   * Verschlüsselt die Zwei-Faktor-Geheimnisse in der Datenbank.
   */
  secret: string;
  /** Öffentliche Adresse der Website, z. B. https://lollis.ch – für Links in E-Mails. */
  publicUrl: string;
  /** Name in E-Mails und in der Authenticator-App, z. B. «lollis.ch». */
  siteName: string;
  /** E-Mail-Versand (SMTP, oder Postausgang in Entwicklung und Tests). */
  mailer: Mailer;
  /** Mediathek. Ohne Speicher lassen sich keine Bilder hochladen. */
  media?: CreateCmsMediaOptions;
  /** Fehler einer ruhenden Datenbankverbindung (z. B. Neustart der Datenbank) melden. */
  onDatabaseError?: (error: Error) => void;
  /**
   * Nach jeder gespeicherten Änderung (auch aus Verwaltung, Editor und REST), z. B. um den
   * Zwischenspeicher der Website gezielt zu erneuern. Fehler darin brechen das Speichern nicht ab.
   */
  onChange?: ChangeListener;
  /** Fehler aus `onChange` oder beim automatischen Anlegen einer Weiterleitung. */
  onChangeError?: (error: unknown) => void;
}

const CHANGES = sql.raw(quoteIdent(CHANGES_TABLE));

export function createCms<C extends readonly CollectionConfig[], G extends readonly GlobalConfig[]>(
  config: CmsConfig<C, G>,
  options: CreateCmsOptions,
): Cms<C, G> {
  if (options.secret.length < 32) {
    throw new CmsError("Der geheime Schlüssel (secret) muss mindestens 32 Zeichen lang sein.");
  }
  const ownsPool = !options.pool;
  const pool = options.pool ?? new pg.Pool({ connectionString: options.connectionString });
  if (ownsPool) {
    // Ohne Empfänger würde ein Abbruch einer ruhenden Verbindung den ganzen Prozess beenden.
    // Der Pool ersetzt die Verbindung selbst; der Fehler wird nur gemeldet.
    pool.on("error", (error) => options.onDatabaseError?.(error));
  }
  const db = drizzle({ client: pool });
  const codeConfig = config;
  const report = (error: unknown) => {
    options.onChangeError?.(error);
  };

  interface State {
    config: CmsConfig<C, G>;
    tableMap: ReadonlyMap<string, DynamicTable>;
    tables: Tables;
    media: MediaService;
    entityContexts: EntityContext[];
    collectionConfigs: Map<string, CollectionConfig>;
    systemRaw?: Record<string, CollectionStore>;
    system?: ScopedCms<C, G>;
  }

  const buildState = (current: CmsConfig<C, G>): State => {
    const tableMap = buildDrizzleTables(current.model.schema);
    const tables = createTables(tableMap);
    const media = new MediaService({
      db,
      tables,
      config: current,
      storage: options.media?.storage,
      publicPath: options.media?.publicPath ?? "/api/v1/files",
      maxUploadBytes: options.media?.maxUploadBytes ?? 20 * 1024 * 1024,
    });
    const context: CmsContext = { db, tables, localization: current.localization, media };
    return {
      config: current,
      tableMap,
      tables,
      media,
      entityContexts: [...current.model.entities.values()].map((entity) => new EntityContext(context, entity)),
      collectionConfigs: new Map(current.collections.map((collection) => [collection.slug, collection])),
    };
  };
  let state = buildState(codeConfig);

  const raw = (actor: Actor, current: State = state): Record<string, CollectionStore> => {
    const collections: Record<string, CollectionStore> = {};
    for (const entityContext of current.entityContexts) {
      if (entityContext.entity.kind === "collection") {
        collections[entityContext.entity.slug] = new CollectionStore(entityContext, actor);
      }
    }
    return collections;
  };
  const auditLog = new AuditLog(db);
  const changes: ChangeContext = {
    get config() {
      return state.config;
    },
    system: () => (state.systemRaw ??= raw(SYSTEM_ACTOR)) as never,
    notify: async (change) => {
      try {
        if (change.visible) {
          await db.execute(sql`
            INSERT INTO ${CHANGES} ("key", "version", "changed_at") VALUES (${changeKey(change)}, 1, now())
            ON CONFLICT ("key") DO UPDATE SET "version" = ${CHANGES}."version" + 1, "changed_at" = now()
          `);
        }
        await options.onChange?.(change);
      } catch (error) {
        report(error);
      }
      // Hooks der Module: jeder für sich, ein Fehler hält die anderen nicht auf.
      for (const module of codeConfig.modules) {
        const hook = module.hooks?.afterChange;
        if (!hook) {
          continue;
        }
        try {
          // `self` steht fest, bevor etwas gespeichert werden kann (createCms ist dann zurück).
          await hook(change, { cms: self });
        } catch (error) {
          report(error);
        }
      }
    },
    audit: async (record) => {
      if (record.action === "purge" && record.entryId) {
        // Endgültig gelöscht: Die Bezeichnung (z. B. Name einer Person) verschwindet auch aus dem Protokoll.
        await auditLog.forgetEntry(record.slug, record.entryId);
      }
      if ((record.action === "delete" || record.action === "purge") && record.kind === "collection" && record.entryId) {
        // Im Papierkorb wird nichts mehr veröffentlicht.
        await db
          .execute(sql`DELETE FROM ${sql.raw(quoteIdent(SCHEDULE_TABLE))} WHERE "slug" = ${record.slug} AND "entry_id" = ${record.entryId}`)
          .catch((error: unknown) => {
            if (!isMissingTable(error)) {
              throw error;
            }
          });
      }
      await auditLog.write(record);
    },
    report,
  };

  /** `audit`: wer im Protokoll steht, wenn das nicht der Handelnde ist (geplantes Veröffentlichen läuft mit vollen Rechten). */
  const scoped = (actor: Actor, audit?: { actorId: string | null; extra: Readonly<Record<string, unknown>> }): ScopedCms<C, G> => {
    const actorId = audit ? audit.actorId : actor.kind === "user" ? (actor.user?.id ?? null) : null;
    const current = state;
    const collections: Record<string, unknown> = {};
    const globals: Record<string, unknown> = {};
    for (const [slug, store] of Object.entries(raw(actor, current))) {
      const definition = current.collectionConfigs.get(slug);
      collections[slug] = definition ? watchCollection(store as never, definition, changes, actorId, audit?.extra) : store;
    }
    for (const entityContext of current.entityContexts) {
      if (entityContext.entity.kind === "global") {
        const store = new GlobalStore(entityContext, actor);
        const label = current.config.globals.find((global) => global.slug === entityContext.entity.slug)?.label;
        globals[entityContext.entity.slug] = watchGlobal(store as never, entityContext.entity.slug, entityContext.entity.drafts, changes, actorId, label, audit?.extra);
      }
    }
    return {
      collections: collections as unknown as CollectionsApi<C>,
      globals: globals as unknown as GlobalsApi<G>,
      media: watchMedia(current.media.as(actor.kind === "system" ? { kind: "system" } : { kind: "user", user: actor.user }), changes, actorId),
      collection: (slug) => (Object.hasOwn(collections, slug) ? (collections[slug] as CollectionApi<Fields>) : undefined),
      global: (slug) => (Object.hasOwn(globals, slug) ? (globals[slug] as GlobalApi<Fields>) : undefined),
    };
  };

  // Eigene Inhaltstypen: Stand der Struktur (Schlüssel `schema` in den Änderungsständen).
  let loadedStamp: string | undefined;
  let lastCheck = 0;
  let pendingRefresh: Promise<void> | undefined;
  let available = true;
  let problems: { slug: string; message: string }[] = [];

  /** Definitionen in den Stand übernehmen; fehlerhafte einzeln auslassen (mit Meldung). */
  const applyDefinitions = (definitions: readonly CustomTypeDefinition[]) => {
    const entries = definitions.map((definition) => ({ definition, entity: toEntityConfig(definition, { url: codeConfig.customTypes.url }) }));
    const found: { slug: string; message: string }[] = [];
    let next: CmsConfig<C, G>;
    try {
      next = extendConfig(codeConfig, entries);
    } catch {
      const accepted: typeof entries = [];
      for (const entry of entries) {
        try {
          extendConfig(codeConfig, [...accepted, entry]);
          accepted.push(entry);
        } catch (error) {
          found.push({ slug: entry.definition.slug, message: error instanceof Error ? error.message : String(error) });
        }
      }
      next = extendConfig(codeConfig, accepted);
    }
    problems = found;
    state = buildState(next);
  };

  const readStamp = async (): Promise<string> => {
    const result = await db.execute<{ version: number; changed_at: Date | string }>(sql`SELECT "version", "changed_at" FROM ${CHANGES} WHERE "key" = 'schema'`);
    const row = result.rows[0];
    return row ? `${String(row.version)}.${String(new Date(row.changed_at).getTime())}` : "0";
  };

  const loadDefinitions = async (): Promise<CustomTypeDefinition[]> => {
    const result = await db.execute<{ definition: CustomTypeDefinition }>(
      sql`SELECT "definition" FROM ${sql.raw(quoteIdent(CONTENT_TYPES_TABLE))} ORDER BY "position", "created_at"`,
    );
    return result.rows.map((row) => row.definition);
  };

  const refresh = async (): Promise<void> => {
    lastCheck = Date.now();
    let stamp: string;
    try {
      stamp = await readStamp();
      if (stamp === loadedStamp) {
        return;
      }
      const definitions = await loadDefinitions();
      available = true;
      applyDefinitions(definitions);
    } catch (error) {
      // Tabelle fehlt: Das Projekt hat die Migration für eigene Inhaltstypen noch nicht ausgeführt.
      if (typeof error === "object" && error !== null && ((error as { code?: unknown }).code === "42P01" || (error as { cause?: { code?: unknown } }).cause?.code === "42P01")) {
        available = false;
        loadedStamp = "unavailable";
        return;
      }
      throw error;
    }
    loadedStamp = stamp;
  };

  const schema = new SchemaService({
    db,
    pool,
    codeConfig,
    current: () => state.config,
    available: () => available,
    problems: () => problems,
    reload: async () => {
      lastCheck = 0;
      loadedStamp = undefined;
      await self.ready({ fresh: true });
    },
  });

  const auth = new AuthService({
    db,
    tables: state.tables,
    roles: codeConfig.roles,
    session: codeConfig.session,
    secret: options.secret,
    publicUrl: options.publicUrl.replace(/\/+$/, ""),
    siteName: options.siteName,
    mailer: options.mailer,
    audit: auditLog,
  });

  const scheduler = new ScheduleService({
    db,
    pool,
    audit: auditLog,
    kindOf: (slug) => state.config.model.entities.get(slug)?.kind,
    canPublish: (user, slug) => {
      const entity = state.config.model.entities.get(slug);
      return entity ? can({ kind: "user", user }, entity, "publish") : false;
    },
    exists: async (slug, id) => {
      const store = scoped(SYSTEM_ACTOR).collection(slug);
      return Boolean(store && (await store.findById(id, { draft: true })));
    },
    publish: async (item) => {
      await self.ready();
      const api = scoped(SYSTEM_ACTOR, { actorId: item.authorId, extra: { scheduled: true } });
      const locale = item.locale ?? undefined;
      if (item.kind === "collection") {
        const store = api.collection(item.slug);
        if (!store || !item.entryId) {
          throw new CmsError(`Inhaltstyp «${item.slug}» gibt es nicht mehr.`);
        }
        await store.update({ id: item.entryId, status: "published", data: {}, ...(locale ? { locale } : {}) } as never);
      } else {
        const store = api.global(item.slug);
        if (!store) {
          throw new CmsError(`Einzeleintrag «${item.slug}» gibt es nicht mehr.`);
        }
        await store.update({ status: "published", data: {}, ...(locale ? { locale } : {}) } as never);
      }
    },
    report,
  });

  let jobTimer: ReturnType<typeof setInterval> | undefined;
  let lastCleanup = 0;
  const runJobs = async (): Promise<void> => {
    await scheduler.runDue();
    if (Date.now() - lastCleanup >= 60 * 60 * 1000) {
      lastCleanup = Date.now();
      await auth.cleanup().catch((error: unknown) => {
        if (!isMissingTable(error)) {
          report(error);
        }
      });
    }
  };

  const self: Cms<C, G> = {
    get config() {
      return state.config;
    },
    async ready(readyOptions) {
      if (!readyOptions?.fresh && Date.now() - lastCheck < 1000) {
        return;
      }
      pendingRefresh ??= refresh().finally(() => {
        pendingRefresh = undefined;
      });
      await pendingRefresh;
    },
    schema,
    mailer: options.mailer,
    get system() {
      const current = state;
      return (current.system ??= scoped(SYSTEM_ACTOR));
    },
    as: (user) => scoped({ kind: "user", user }),
    permissions(user) {
      const actor: Actor = { kind: "user", user };
      const result: Record<string, EntityPermissions> = {};
      for (const entity of state.config.model.entities.values()) {
        const isCollection = entity.kind === "collection";
        result[entity.slug] = {
          read: readMode(actor, entity),
          create: isCollection && can(actor, entity, "create"),
          update: can(actor, entity, "update"),
          publish: can(actor, entity, "publish"),
          delete: isCollection && can(actor, entity, "delete"),
        };
      }
      return result;
    },
    mediaPermissions(user) {
      const actor = { kind: "user", user } as const;
      return {
        read: state.media.can(actor, "read"),
        create: state.media.configured && state.media.can(actor, "create"),
        update: state.media.can(actor, "update"),
        delete: state.media.can(actor, "delete"),
      };
    },
    readMediaFile: (key) => state.media.getFile(key),
    async contentVersions() {
      // Zähler plus Zeitpunkt: eindeutig auch nach dem Zurückspielen einer Sicherung oder einer neu angelegten Datenbank.
      const result = await db.execute<{ key: string; version: number; changed_at: Date | string }>(sql`SELECT "key", "version", "changed_at" FROM ${CHANGES}`);
      return Object.fromEntries(result.rows.map((row) => [row.key, `${String(row.version)}.${String(new Date(row.changed_at).getTime())}`]));
    },
    mediaUploadLimit: options.media?.maxUploadBytes ?? 20 * 1024 * 1024,
    auth,
    audit: auditLog,
    db,
    get tables() {
      return state.tableMap;
    },
    pool,
    schedule: scheduler,
    async exportUserData(actor, userId) {
      const account = await auth.exportUser(actor, userId);
      const content: UserContentExport[] = [];
      for (const entity of state.config.model.entities.values()) {
        const table = sql.raw(quoteIdent(entity.plan.table));
        const draftCondition = entity.drafts ? sql` OR "draft_author_id" = ${userId}` : sql``;
        const entries = await db.execute<{ id: string }>(sql`SELECT "id" FROM ${table} WHERE "author_id" = ${userId}${draftCondition} ORDER BY "id"`);
        const versions = entity.plan.versionsTable
          ? Number(
              (await db.execute<{ count: string }>(sql`SELECT count(*) AS "count" FROM ${sql.raw(quoteIdent(entity.plan.versionsTable))} WHERE "author_id" = ${userId}`)).rows[0]
                ?.count ?? 0,
            )
          : 0;
        if (entries.rows.length > 0 || versions > 0) {
          content.push({ kind: entity.kind, slug: entity.slug, entryIds: entries.rows.map((row) => row.id), versions });
        }
      }
      const media = await db.execute<{ id: string; filename: string; created_at: Date }>(
        sql`SELECT "id", "filename", "created_at" FROM ${sql.raw(quoteIdent(MEDIA_TABLE))} WHERE "author_id" = ${userId} ORDER BY "created_at"`,
      );
      return {
        exportedAt: new Date(),
        ...account,
        content,
        media: media.rows.map((row) => ({ id: row.id, filename: row.filename, createdAt: row.created_at })),
        changes: (await auditLog.byActor(userId)).map((entry) => ({
          at: entry.createdAt,
          action: entry.action,
          kind: entry.kind,
          slug: entry.slug,
          entryId: entry.entryId,
          title: entry.title,
          locale: entry.locale,
          fields: entry.fields,
        })),
      };
    },
    startJobs(intervalMs = 60_000) {
      if (!jobTimer) {
        void runJobs();
        jobTimer = setInterval(() => void runJobs(), intervalMs);
        // Der Planer hält den Prozess nicht am Leben (Skripte, Tests).
        jobTimer.unref();
      }
      return () => {
        clearInterval(jobTimer);
        jobTimer = undefined;
      };
    },
    async close() {
      clearInterval(jobTimer);
      jobTimer = undefined;
      if (ownsPool) {
        await pool.end();
      }
    },
  };
  return self;
}
