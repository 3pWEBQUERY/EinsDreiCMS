import { and, eq, gt, gte, ilike, inArray, isNotNull, isNull, lt, lte, not, or, sql, type SQL } from "drizzle-orm";
import { alias, type PgColumn, type PgTable } from "drizzle-orm/pg-core";
import { z } from "zod";
import { optionValue, type Field } from "../config/fields.js";
import type { DynamicTable } from "../db/tables.js";
import { ValidationError } from "../errors.js";
import { errorMap } from "../validation/messages.js";
import type { ColumnNode, RelationManyNode, StorageNode, TablePlan } from "../model/build.js";
import { column, type Tables } from "./executor.js";
import { isPlainObject } from "./values.js";

/** Spalten werden als SQL-Ausdruck geführt, damit Spalte und coalesce(…) gleich behandelt werden. */
type Operand = SQL;

interface Target {
  kind: "scalar" | "array" | "relationMany";
  expression: Operand;
  operand: z.ZodType;
  relation?: RelationManyNode;
}

const SYSTEM_FIELDS: Record<string, { column: string; operand: () => z.ZodType }> = {
  id: { column: "id", operand: () => z.uuid() },
  status: { column: "status", operand: () => z.enum(["draft", "published"]) },
  createdAt: { column: "created_at", operand: datetimeOperand },
  updatedAt: { column: "updated_at", operand: datetimeOperand },
};

function datetimeOperand(): z.ZodType {
  return z.union([z.date(), z.iso.datetime({ offset: true }).transform((value) => new Date(value))]);
}

function operandSchema(definition: Field): z.ZodType {
  switch (definition.type) {
    case "text":
      return z.string();
    case "number":
      return z.number();
    case "date":
      return definition.mode === "date" ? z.iso.date() : datetimeOperand();
    case "select":
      return z.enum(definition.options.map(optionValue) as [string, ...string[]]);
    case "checkbox":
      return z.boolean();
    case "relationship":
    case "image":
      return z.uuid();
    case "richText":
    case "group":
    case "list":
    case "blocks":
      return z.never();
  }
}

const OPERATORS = new Set(["equals", "notEquals", "in", "notIn", "gt", "gte", "lt", "lte", "contains", "exists"]);

export interface QueryInput {
  where?: unknown;
  sort?: string | readonly string[] | undefined;
  locale: string | undefined;
  fallback: string | undefined;
}

/** Baut WHERE- und ORDER-BY-Teile; merkt sich, ob die Sprachtabelle verbunden werden muss. */
export class QueryBuilder {
  private readonly primaryLocales: PgTable | undefined;
  private readonly fallbackLocales: PgTable | undefined;
  private usesLocales = false;

  constructor(
    private readonly plan: TablePlan,
    private readonly main: DynamicTable,
    private readonly tables: Tables,
    private readonly input: QueryInput,
  ) {
    if (plan.localesTable) {
      const locales = tables.get(plan.localesTable).table;
      this.primaryLocales = alias(locales, "loc_primary");
      this.fallbackLocales = alias(locales, "loc_fallback");
    }
  }

  /** Verbindet die Sprachtabelle, falls ein Filter oder eine Sortierung sie braucht. */
  joins(): { table: PgTable; on: SQL }[] {
    if (!this.usesLocales || !this.primaryLocales || !this.fallbackLocales) {
      return [];
    }
    const id = column(this.main, "id");
    const result = [
      {
        table: this.primaryLocales,
        on: allOf([eq(localeColumn(this.primaryLocales, "parent_id"), id), eq(localeColumn(this.primaryLocales, "locale"), this.input.locale ?? "")]),
      },
    ];
    if (this.input.fallback && this.input.fallback !== this.input.locale) {
      result.push({
        table: this.fallbackLocales,
        on: allOf([eq(localeColumn(this.fallbackLocales, "parent_id"), id), eq(localeColumn(this.fallbackLocales, "locale"), this.input.fallback)]),
      });
    }
    return result;
  }

  where(): SQL | undefined {
    if (this.input.where === undefined) {
      return undefined;
    }
    return this.whereClause(this.input.where, "where");
  }

  orderBy(): SQL[] {
    const specs = this.input.sort === undefined ? ["-createdAt"] : typeof this.input.sort === "string" ? [this.input.sort] : this.input.sort;
    const result = specs.map((spec) => {
      const descending = spec.startsWith("-");
      const path = descending ? spec.slice(1) : spec;
      const target = this.resolve(path, `sort.${path}`);
      if (target.kind !== "scalar") {
        throw new ValidationError([{ path: `sort.${path}`, message: "Nach diesem Feld kann nicht sortiert werden" }]);
      }
      return descending ? sql`${target.expression} desc nulls last` : sql`${target.expression} asc nulls last`;
    });
    // Eindeutige Reihenfolge für stabile Seiten.
    result.push(sql`${column(this.main, "id")} asc`);
    return result;
  }

  private whereClause(where: unknown, path: string): SQL | undefined {
    if (!isPlainObject(where)) {
      throw new ValidationError([{ path, message: "Filter muss ein Objekt sein" }]);
    }
    const parts: SQL[] = [];
    for (const [key, value] of Object.entries(where)) {
      if (value === undefined) {
        continue;
      }
      if (key === "and" || key === "or") {
        if (!Array.isArray(value)) {
          throw new ValidationError([{ path: `${path}.${key}`, message: "Erwartet eine Liste von Filtern" }]);
        }
        const nested = value.map((item: unknown, index) => this.whereClause(item, `${path}.${key}.${index}`)).filter((item): item is SQL => item !== undefined);
        if (nested.length > 0) {
          parts.push(key === "and" ? allOf(nested) : anyOf(nested));
        }
        continue;
      }
      parts.push(...this.fieldConditions(key, value, `${path}.${key}`));
    }
    return parts.length > 0 ? allOf(parts) : undefined;
  }

  private fieldConditions(fieldPath: string, operators: unknown, path: string): SQL[] {
    const target = this.resolve(fieldPath, path);
    if (!isPlainObject(operators)) {
      throw new ValidationError([{ path, message: "Erwartet Operatoren wie { equals: … }" }]);
    }
    const result: SQL[] = [];
    for (const [operator, raw] of Object.entries(operators)) {
      if (raw === undefined) {
        continue;
      }
      if (!OPERATORS.has(operator)) {
        throw new ValidationError([{ path: `${path}.${operator}`, message: "Unbekannter Operator" }]);
      }
      result.push(this.condition(target, operator, raw, `${path}.${operator}`));
    }
    return result;
  }

  private parse(schema: z.ZodType, value: unknown, path: string): unknown {
    const parsed = schema.safeParse(value, { error: errorMap });
    if (!parsed.success) {
      throw new ValidationError([{ path, message: parsed.error.issues[0]?.message ?? "Ungültiger Wert" }]);
    }
    return parsed.data;
  }

  private condition(target: Target, operator: string, raw: unknown, path: string): SQL {
    const expression = target.expression;
    if (operator === "exists") {
      const exists = this.parse(z.boolean(), raw, path) as boolean;
      let present: SQL;
      if (target.kind === "array") {
        present = sql`coalesce(cardinality(${expression}), 0) > 0`;
      } else if (target.kind === "relationMany") {
        present = this.relationExists(target, undefined);
      } else {
        present = isNotNull(expression);
      }
      return exists ? present : not(present);
    }

    if (target.kind !== "scalar") {
      if (operator !== "contains") {
        throw new ValidationError([{ path, message: "Bei Mehrfachwerten sind nur «contains» und «exists» möglich" }]);
      }
      const value = this.parse(target.operand, raw, path);
      return target.kind === "array"
        ? sql`${expression} @> ARRAY[${value}]::text[]`
        : this.relationExists(target, value);
    }

    switch (operator) {
      case "equals":
        return raw === null ? isNull(expression) : eq(expression, this.parse(target.operand, raw, path));
      case "notEquals":
        return raw === null
          ? isNotNull(expression)
          : sql`${expression} IS DISTINCT FROM ${this.parse(target.operand, raw, path)}`;
      case "in":
      case "notIn": {
        const values = this.parse(z.array(target.operand), raw, path) as unknown[];
        if (values.length === 0) {
          return operator === "in" ? sql`false` : sql`true`;
        }
        const inside = inArray(expression, values);
        return operator === "in" ? inside : anyOf([isNull(expression), not(inside)]);
      }
      case "gt":
        return gt(expression, this.parse(target.operand, raw, path));
      case "gte":
        return gte(expression, this.parse(target.operand, raw, path));
      case "lt":
        return lt(expression, this.parse(target.operand, raw, path));
      case "lte":
        return lte(expression, this.parse(target.operand, raw, path));
      case "contains": {
        const text = this.parse(z.string(), raw, path) as string;
        return ilike(expression, `%${text.replace(/[\\%_]/g, (match) => `\\${match}`)}%`);
      }
      default:
        throw new ValidationError([{ path, message: "Unbekannter Operator" }]);
    }
  }

  private relationExists(target: Target, value: unknown): SQL {
    const node = target.relation;
    if (!node) {
      throw new ValidationError([{ path: "", message: "Ungültiger Filter" }]);
    }
    const rel = this.tables.get(node.table);
    const conditions: SQL[] = [eq(column(rel, "parent_id"), column(this.main, "id"))];
    if (node.localized && this.input.locale) {
      conditions.push(eq(column(rel, "locale"), this.input.locale));
    }
    if (value !== undefined) {
      conditions.push(eq(column(rel, "target_id"), value));
    }
    return sql`exists (select 1 from ${rel.table} where ${allOf(conditions)})`;
  }

  private resolve(fieldPath: string, path: string): Target {
    const system = SYSTEM_FIELDS[fieldPath];
    if (system) {
      return { kind: "scalar", expression: sql`${column(this.main, system.column)}`, operand: system.operand() };
    }
    const node = findNode(this.plan.nodes, fieldPath.split("."));
    if (!node) {
      throw new ValidationError([{ path, message: "Unbekanntes Feld oder nicht filterbar" }]);
    }
    if (node.kind === "relationMany") {
      return { kind: "relationMany", expression: sql`${column(this.main, "id")}`, operand: z.uuid(), relation: node };
    }
    if (node.field.type === "richText") {
      throw new ValidationError([{ path, message: "Nach Rich-Text kann nicht gefiltert werden" }]);
    }
    return {
      kind: node.array ? "array" : "scalar",
      expression: this.columnExpression(node),
      operand: operandSchema(node.field),
    };
  }

  private columnExpression(node: ColumnNode): Operand {
    if (!node.localized) {
      return sql`${column(this.main, node.column)}`;
    }
    if (!this.primaryLocales || !this.fallbackLocales) {
      throw new ValidationError([{ path: node.name, message: "Sprachtabelle fehlt" }]);
    }
    this.usesLocales = true;
    const primary = localeColumn(this.primaryLocales, node.column);
    if (this.input.fallback && this.input.fallback !== this.input.locale) {
      return sql`coalesce(${primary}, ${localeColumn(this.fallbackLocales, node.column)})`;
    }
    return sql`${primary}`;
  }
}

function localeColumn(table: PgTable, name: string): PgColumn {
  const result = (table as unknown as Partial<Record<string, PgColumn>>)[name];
  if (!result) {
    throw new ValidationError([{ path: name, message: "Spalte fehlt in der Sprachtabelle" }]);
  }
  return result;
}

/** UND-Verknüpfung, die nie `undefined` ist. */
function allOf(parts: SQL[]): SQL {
  return and(...parts) ?? sql`true`;
}

function anyOf(parts: SQL[]): SQL {
  return or(...parts) ?? sql`false`;
}

function findNode(nodes: readonly StorageNode[], segments: string[]): ColumnNode | RelationManyNode | undefined {
  const [head, ...rest] = segments;
  const node = nodes.find((candidate) => candidate.name === head);
  if (!node) {
    return undefined;
  }
  if (node.kind === "group") {
    return rest.length > 0 ? findNode(node.children, rest) : undefined;
  }
  if (rest.length > 0 || node.kind === "list") {
    return undefined;
  }
  return node;
}
