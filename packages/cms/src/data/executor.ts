import { getTableName } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { PgColumn } from "drizzle-orm/pg-core";
import { CmsError } from "../errors.js";
import type { DynamicTable } from "../db/tables.js";

export type Database = NodePgDatabase;
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
/** Datenbank oder laufende Transaktion. */
export type Executor = Database | Transaction;

export type Row = Record<string, unknown>;

export interface Tables {
  get(name: string): DynamicTable;
}

export function createTables(map: ReadonlyMap<string, DynamicTable>): Tables {
  return {
    get(name) {
      const table = map.get(name);
      if (!table) {
        throw new CmsError(`Interne Tabelle «${name}» fehlt im Modell.`);
      }
      return table;
    },
  };
}

export function column(table: DynamicTable, name: string): PgColumn {
  const result = table.columns[name];
  if (!result) {
    throw new CmsError(`Interne Spalte «${getTableName(table.table)}.${name}» fehlt im Modell.`);
  }
  return result;
}
