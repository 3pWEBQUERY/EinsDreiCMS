import {
  boolean,
  date,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
  type PgColumn,
  type PgColumnBuilderBase,
  type PgTable,
} from "drizzle-orm/pg-core";
import type { ColumnModel, SchemaModel, TableModel } from "../model/schema.js";

/** Drizzle-Tabelle mit Spalten unter ihrem SQL-Namen (snake_case). */
export interface DynamicTable {
  table: PgTable;
  columns: Readonly<Record<string, PgColumn>>;
}

function columnBuilder(column: ColumnModel): PgColumnBuilderBase {
  const base = (() => {
    switch (column.type) {
      case "uuid":
        return uuid(column.name);
      case "text":
        return text(column.name);
      case "text[]":
        return text(column.name).array();
      case "integer":
        return integer(column.name);
      case "double precision":
        return doublePrecision(column.name);
      case "boolean":
        return boolean(column.name);
      case "date":
        return date(column.name, { mode: "string" });
      case "timestamptz":
        return timestamp(column.name, { withTimezone: true, precision: 3, mode: "date" });
      case "jsonb":
        return jsonb(column.name);
    }
  })();
  // Standardwerte und NOT NULL bestimmt die Migration; für Abfragen genügt der Spaltentyp.
  return base;
}

export function buildDrizzleTable(model: TableModel): DynamicTable {
  const builders: Record<string, PgColumnBuilderBase> = {};
  for (const column of model.columns) {
    builders[column.name] = columnBuilder(column);
  }
  const table = pgTable(model.name, builders);
  const byName = table as unknown as Partial<Record<string, PgColumn>>;
  const columns: Record<string, PgColumn> = {};
  for (const column of model.columns) {
    const built = byName[column.name];
    if (!built) {
      throw new Error(`Spalte «${model.name}.${column.name}» wurde nicht erzeugt.`);
    }
    columns[column.name] = built;
  }
  return { table, columns };
}

export function buildDrizzleTables(schema: SchemaModel): ReadonlyMap<string, DynamicTable> {
  return new Map(schema.tables.map((model) => [model.name, buildDrizzleTable(model)]));
}
