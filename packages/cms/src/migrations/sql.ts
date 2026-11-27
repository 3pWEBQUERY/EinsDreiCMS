import { quoteIdent } from "../model/naming.js";
import type {
  CheckModel,
  ColumnModel,
  ColumnType,
  ForeignKeyModel,
  IndexModel,
  PrimaryKeyModel,
  TableModel,
} from "../model/schema.js";

const SQL_TYPES: Record<ColumnType, string> = {
  uuid: "uuid",
  text: "text",
  "text[]": "text[]",
  integer: "integer",
  "double precision": "double precision",
  boolean: "boolean",
  date: "date",
  timestamptz: "timestamp(3) with time zone",
  jsonb: "jsonb",
};

export function sqlType(type: ColumnType): string {
  return SQL_TYPES[type];
}

const columnList = (columns: readonly string[]): string => columns.map(quoteIdent).join(", ");

export function columnDefinition(column: ColumnModel): string {
  let definition = `${quoteIdent(column.name)} ${sqlType(column.type)}`;
  if (column.default !== undefined) {
    definition += ` DEFAULT ${column.default}`;
  }
  if (column.notNull) {
    definition += " NOT NULL";
  }
  return definition;
}

export function createTable(table: TableModel): string {
  const lines = table.columns.map((column) => `  ${columnDefinition(column)}`);
  lines.push(`  CONSTRAINT ${quoteIdent(table.primaryKey.name)} PRIMARY KEY (${columnList(table.primaryKey.columns)})`);
  return `CREATE TABLE ${quoteIdent(table.name)} (\n${lines.join(",\n")}\n);`;
}

export function dropTable(name: string): string {
  return `DROP TABLE ${quoteIdent(name)};`;
}

export function renameTable(from: string, to: string): string {
  return `ALTER TABLE ${quoteIdent(from)} RENAME TO ${quoteIdent(to)};`;
}

export function addColumn(table: string, column: ColumnModel): string {
  return `ALTER TABLE ${quoteIdent(table)} ADD COLUMN ${columnDefinition(column)};`;
}

export function dropColumn(table: string, column: string): string {
  return `ALTER TABLE ${quoteIdent(table)} DROP COLUMN ${quoteIdent(column)};`;
}

export function renameColumn(table: string, from: string, to: string): string {
  return `ALTER TABLE ${quoteIdent(table)} RENAME COLUMN ${quoteIdent(from)} TO ${quoteIdent(to)};`;
}

export function alterColumnType(table: string, column: string, from: ColumnType, to: ColumnType): string {
  const name = quoteIdent(column);
  let using: string;
  if (from === "text" && to === "text[]") {
    using = `CASE WHEN ${name} IS NULL THEN NULL ELSE ARRAY[${name}] END`;
  } else if (from === "text[]" && to === "text") {
    using = `${name}[1]`;
  } else {
    using = `${name}::${sqlType(to)}`;
  }
  return `ALTER TABLE ${quoteIdent(table)} ALTER COLUMN ${name} TYPE ${sqlType(to)} USING ${using};`;
}

export function alterColumnDefault(table: string, column: string, value: string | undefined): string {
  const action = value === undefined ? "DROP DEFAULT" : `SET DEFAULT ${value}`;
  return `ALTER TABLE ${quoteIdent(table)} ALTER COLUMN ${quoteIdent(column)} ${action};`;
}

export function alterColumnNotNull(table: string, column: string, notNull: boolean): string {
  return `ALTER TABLE ${quoteIdent(table)} ALTER COLUMN ${quoteIdent(column)} ${notNull ? "SET" : "DROP"} NOT NULL;`;
}

export function addPrimaryKey(table: string, pk: PrimaryKeyModel): string {
  return `ALTER TABLE ${quoteIdent(table)} ADD CONSTRAINT ${quoteIdent(pk.name)} PRIMARY KEY (${columnList(pk.columns)});`;
}

export function addForeignKey(table: string, fk: ForeignKeyModel): string {
  return (
    `ALTER TABLE ${quoteIdent(table)} ADD CONSTRAINT ${quoteIdent(fk.name)} FOREIGN KEY (${columnList(fk.columns)}) ` +
    `REFERENCES ${quoteIdent(fk.refTable)} (${columnList(fk.refColumns)}) ON DELETE ${fk.onDelete.toUpperCase()};`
  );
}

export function addCheck(table: string, check: CheckModel): string {
  return `ALTER TABLE ${quoteIdent(table)} ADD CONSTRAINT ${quoteIdent(check.name)} CHECK (${check.expression});`;
}

export function dropConstraint(table: string, name: string): string {
  return `ALTER TABLE ${quoteIdent(table)} DROP CONSTRAINT ${quoteIdent(name)};`;
}

export function renameConstraint(table: string, from: string, to: string): string {
  return `ALTER TABLE ${quoteIdent(table)} RENAME CONSTRAINT ${quoteIdent(from)} TO ${quoteIdent(to)};`;
}

export function createIndex(table: string, index: IndexModel): string {
  return `CREATE ${index.unique ? "UNIQUE " : ""}INDEX ${quoteIdent(index.name)} ON ${quoteIdent(table)} (${columnList(index.columns)});`;
}

export function dropIndex(name: string): string {
  return `DROP INDEX ${quoteIdent(name)};`;
}

export function renameIndex(from: string, to: string): string {
  return `ALTER INDEX ${quoteIdent(from)} RENAME TO ${quoteIdent(to)};`;
}
