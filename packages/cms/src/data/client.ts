import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import type { AuthUser } from "../auth/access.js";
import { AuthService } from "../auth/service.js";
import type { CmsConfig, CollectionConfig, GlobalConfig } from "../config/define.js";
import { buildDrizzleTables, type DynamicTable } from "../db/tables.js";
import { CmsError } from "../errors.js";
import type { Mailer } from "../mail/mailer.js";
import { can, readMode, SYSTEM_ACTOR, type Actor } from "./actor.js";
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
}

export interface Cms<C extends readonly CollectionConfig[], G extends readonly GlobalConfig[]> {
  readonly config: CmsConfig<C, G>;
  /** Volle Rechte: für Skripte, Importe, Hooks. Nie direkt mit Eingaben von Besuchern verwenden. */
  readonly system: ScopedCms<C, G>;
  /** Rechte eines angemeldeten Benutzers oder eines Besuchers (`null`). REST und Editor nutzen nur das. */
  as(user: AuthUser | null): ScopedCms<C, G>;
  /** Rechte eines Benutzers pro Inhaltstyp und Einzeleintrag (für Oberflächen: nur zeigen, was erlaubt ist). */
  permissions(user: AuthUser | null): Record<string, EntityPermissions>;
  /** Anmeldung, Benutzer, Sitzungen, Token. */
  readonly auth: AuthService;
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
  /** Fehler einer ruhenden Datenbankverbindung (z. B. Neustart der Datenbank) melden. */
  onDatabaseError?: (error: Error) => void;
}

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
  const context: CmsContext = { db, tables: createTables(tableMap), localization: config.localization };
  const entityContexts = [...config.model.entities.values()].map((entity) => new EntityContext(context, entity));

  const scoped = (actor: Actor): ScopedCms<C, G> => {
    const collections: Record<string, CollectionStore> = {};
    const globals: Record<string, GlobalStore> = {};
    for (const entityContext of entityContexts) {
      if (entityContext.entity.kind === "collection") {
        collections[entityContext.entity.slug] = new CollectionStore(entityContext, actor);
      } else {
        globals[entityContext.entity.slug] = new GlobalStore(entityContext, actor);
      }
    }
    return {
      collections: collections as unknown as CollectionsApi<C>,
      globals: globals as unknown as GlobalsApi<G>,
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

  return {
    config,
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
}
