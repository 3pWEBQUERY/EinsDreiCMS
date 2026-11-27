import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import type { AuthUser } from "../auth/access.js";
import { AuthService } from "../auth/service.js";
import type { CmsConfig, CollectionConfig, GlobalConfig } from "../config/define.js";
import { buildDrizzleTables, type DynamicTable } from "../db/tables.js";
import { CmsError } from "../errors.js";
import type { Mailer } from "../mail/mailer.js";
import { MediaService, type MediaApi } from "../media/service.js";
import type { MediaStorage, StoredFile } from "../media/storage.js";
import { can, readMode, SYSTEM_ACTOR, type Actor } from "./actor.js";
import { quoteIdent } from "../model/naming.js";
import { CHANGES_TABLE } from "../model/system.js";
import { changeKey, watchCollection, watchGlobal, watchMedia, type ChangeContext, type ChangeListener } from "./changes.js";
import { CollectionStore } from "./collection.js";
import { EntityContext, type CmsContext } from "./context.js";
import { createTables, type Database } from "./executor.js";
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
}

export interface Cms<C extends readonly CollectionConfig[], G extends readonly GlobalConfig[]> {
  readonly config: CmsConfig<C, G>;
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
  const tableMap = buildDrizzleTables(config.model.schema);
  const tables = createTables(tableMap);
  const media = new MediaService({
    db,
    tables,
    config,
    storage: options.media?.storage,
    publicPath: options.media?.publicPath ?? "/api/v1/files",
    maxUploadBytes: options.media?.maxUploadBytes ?? 20 * 1024 * 1024,
  });
  const context: CmsContext = { db, tables, localization: config.localization, media };
  const entityContexts = [...config.model.entities.values()].map((entity) => new EntityContext(context, entity));

  const report = (error: unknown) => {
    options.onChangeError?.(error);
  };
  const raw = (actor: Actor): Record<string, CollectionStore> => {
    const collections: Record<string, CollectionStore> = {};
    for (const entityContext of entityContexts) {
      if (entityContext.entity.kind === "collection") {
        collections[entityContext.entity.slug] = new CollectionStore(entityContext, actor);
      }
    }
    return collections;
  };
  let systemRaw: Record<string, CollectionStore> | undefined;
  const changes: ChangeContext = {
    config,
    system: () => (systemRaw ??= raw(SYSTEM_ACTOR)) as never,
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
      for (const module of config.modules) {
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
    report,
  };
  const collectionConfigs = new Map(config.collections.map((collection) => [collection.slug, collection]));

  const scoped = (actor: Actor): ScopedCms<C, G> => {
    const collections: Record<string, unknown> = {};
    const globals: Record<string, unknown> = {};
    for (const [slug, store] of Object.entries(raw(actor))) {
      const definition = collectionConfigs.get(slug);
      collections[slug] = definition ? watchCollection(store as never, definition, changes) : store;
    }
    for (const entityContext of entityContexts) {
      if (entityContext.entity.kind === "global") {
        const store = new GlobalStore(entityContext, actor);
        globals[entityContext.entity.slug] = watchGlobal(store as never, entityContext.entity.slug, entityContext.entity.drafts, changes);
      }
    }
    return {
      collections: collections as unknown as CollectionsApi<C>,
      globals: globals as unknown as GlobalsApi<G>,
      media: watchMedia(media.as(actor.kind === "system" ? { kind: "system" } : { kind: "user", user: actor.user }), changes),
    };
  };

  const auth = new AuthService({
    db,
    tables: context.tables,
    roles: config.roles,
    session: config.session,
    secret: options.secret,
    publicUrl: options.publicUrl.replace(/\/+$/, ""),
    siteName: options.siteName,
    mailer: options.mailer,
  });

  const self: Cms<C, G> = {
    config,
    mailer: options.mailer,
    system: scoped(SYSTEM_ACTOR),
    as: (user) => scoped({ kind: "user", user }),
    permissions(user) {
      const actor: Actor = { kind: "user", user };
      const result: Record<string, EntityPermissions> = {};
      for (const entity of config.model.entities.values()) {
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
        read: media.can(actor, "read"),
        create: media.configured && media.can(actor, "create"),
        update: media.can(actor, "update"),
        delete: media.can(actor, "delete"),
      };
    },
    readMediaFile: (key) => media.getFile(key),
    async contentVersions() {
      // Zähler plus Zeitpunkt: eindeutig auch nach dem Zurückspielen einer Sicherung oder einer neu angelegten Datenbank.
      const result = await db.execute<{ key: string; version: number; changed_at: Date | string }>(sql`SELECT "key", "version", "changed_at" FROM ${CHANGES}`);
      return Object.fromEntries(result.rows.map((row) => [row.key, `${String(row.version)}.${String(new Date(row.changed_at).getTime())}`]));
    },
    mediaUploadLimit: options.media?.maxUploadBytes ?? 20 * 1024 * 1024,
    auth,
    db,
    tables: tableMap,
    pool,
    async close() {
      if (ownsPool) {
        await pool.end();
      }
    },
  };
  return self;
}
