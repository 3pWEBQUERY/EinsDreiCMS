/**
 * Physisches Datenbankmodell: Tabellen, Spalten, Schlüssel, Indizes, Prüfregeln.
 * Es wird aus der Konfiguration abgeleitet und ist die gemeinsame Quelle für
 * die Drizzle-Tabellen (Abfragen) und die SQL-Migrationen (Schema).
 */

export type ColumnType =
  | "uuid"
  | "text"
  | "text[]"
  | "integer"
  | "double precision"
  | "boolean"
  | "date"
  | "timestamptz"
  | "jsonb";

export interface ColumnModel {
  name: string;
  type: ColumnType;
  notNull: boolean;
  /** SQL-Ausdruck für den Standardwert, z. B. `now()` oder `'draft'`. */
  default?: string;
}

export interface PrimaryKeyModel {
  name: string;
  columns: string[];
}

export type OnDelete = "cascade" | "set null";

export interface ForeignKeyModel {
  name: string;
  columns: string[];
  refTable: string;
  refColumns: string[];
  onDelete: OnDelete;
}

export interface IndexModel {
  name: string;
  columns: string[];
  unique: boolean;
}

export interface CheckModel {
  name: string;
  expression: string;
}

export interface TableModel {
  name: string;
  columns: ColumnModel[];
  primaryKey: PrimaryKeyModel;
  foreignKeys: ForeignKeyModel[];
  indexes: IndexModel[];
  checks: CheckModel[];
}

export interface SchemaModel {
  version: 1;
  tables: TableModel[];
}

/** Name der Tabelle, in der ausgeführte Migrationen festgehalten werden. */
export const MIGRATIONS_TABLE = "einsdrei_migrations";
