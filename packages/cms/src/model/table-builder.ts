import { ConfigError } from "../errors.js";
import { identifier } from "./naming.js";
import type { ColumnModel, TableModel } from "./schema.js";

export class TableBuilder {
  readonly model: TableModel;

  constructor(name: string, primaryKey: string[]) {
    this.model = {
      name,
      columns: [],
      primaryKey: { name: identifier(`${name}_pkey`), columns: primaryKey },
      foreignKeys: [],
      indexes: [],
      checks: [],
    };
  }

  get name(): string {
    return this.model.name;
  }

  column(column: ColumnModel, path: string): void {
    if (this.model.columns.some((existing) => existing.name === column.name)) {
      throw new ConfigError(
        `Feld «${path}»: Spaltenname «${column.name}» in Tabelle «${this.name}» ist bereits vergeben (z. B. durch eine Gruppe mit gleichem Präfix).`,
      );
    }
    this.model.columns.push(column);
  }

  index(columns: string[], unique: boolean): string {
    const suffix = unique ? "key" : "idx";
    const name = identifier(`${this.name}_${columns.join("_")}_${suffix}`);
    this.model.indexes.push({ name, columns, unique });
    return name;
  }

  foreignKey(column: string, refTable: string, onDelete: "cascade" | "set null"): string {
    const name = identifier(`${this.name}_${column}_fkey`);
    this.model.foreignKeys.push({
      name,
      columns: [column],
      refTable,
      refColumns: ["id"],
      onDelete,
    });
    return name;
  }

  check(column: string, expression: string): void {
    this.model.checks.push({ name: identifier(`${this.name}_${column}_check`), expression });
  }
}
