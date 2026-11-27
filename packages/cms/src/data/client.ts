import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import type { CmsConfig, CollectionConfig, GlobalConfig } from "../config/define.js";
import { buildDrizzleTables, type DynamicTable } from "../db/tables.js";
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

export interface Cms<C extends readonly CollectionConfig[], G extends readonly GlobalConfig[]> {
  collections: CollectionsApi<C>;
  globals: GlobalsApi<G>;
  /** Drizzle-Datenbank für eigene Abfragen in Projekten und Modulen. */
  db: Database;
  /** Drizzle-Tabellen unter ihrem SQL-Namen. */
  tables: ReadonlyMap<string, DynamicTable>;
  pool: pg.Pool;
  /** Schliesst den Verbindungspool, sofern er von `createCms` angelegt wurde. */
  close(): Promise<void>;
}

export interface CreateCmsOptions {
  /** Bestehender Pool (z. B. geteilt mit dem Projekt). */
  pool?: pg.Pool;
  /** Alternativ: Verbindungs-URL; dann legt `createCms` den Pool an. */
  connectionString?: string;
}

/** Verbindet die Konfiguration mit der Datenbank und liefert typisierte Lese- und Schreibfunktionen. */
export function createCms<C extends readonly CollectionConfig[], G extends readonly GlobalConfig[]>(
  config: CmsConfig<C, G>,
  options: CreateCmsOptions,
): Cms<C, G> {
  const ownsPool = !options.pool;
  const pool = options.pool ?? new pg.Pool({ connectionString: options.connectionString });
  const db = drizzle({ client: pool });
  const tableMap = buildDrizzleTables(config.model.schema);
  const context: CmsContext = { db, tables: createTables(tableMap), localization: config.localization };

  const collections: Record<string, CollectionStore> = {};
  const globals: Record<string, GlobalStore> = {};
  for (const entity of config.model.entities.values()) {
    const entityContext = new EntityContext(context, entity);
    if (entity.kind === "collection") {
      collections[entity.slug] = new CollectionStore(entityContext);
    } else {
      globals[entity.slug] = new GlobalStore(entityContext);
    }
  }

  return {
    collections: collections as unknown as CollectionsApi<C>,
    globals: globals as unknown as GlobalsApi<G>,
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
