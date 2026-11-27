import type { CollectionConfig, GlobalConfig } from "../config/define.js";
import {
  optionValue,
  type Field,
  type Fields,
  type GroupField,
  type ListField,
  type RelationshipField,
} from "../config/fields.js";
import { ConfigError } from "../errors.js";
import { identifier, quoteIdent, quoteLiteral, snakeCase } from "./naming.js";
import {
  MIGRATIONS_TABLE,
  type ColumnModel,
  type ColumnType,
  type SchemaModel,
  type TableModel,
} from "./schema.js";

/** Einfaches Feld: eine Spalte in der Haupttabelle, der Sprachtabelle oder einer Listentabelle. */
export interface ColumnNode {
  kind: "column";
  name: string;
  field: Exclude<Field, GroupField | ListField>;
  /** Spalte liegt in der Sprachtabelle (`<tabelle>_locales`). */
  localized: boolean;
  column: string;
  /** Spalte ist ein Array (Mehrfachauswahl). */
  array: boolean;
  /** Name des Eindeutigkeits-Index, falls `unique`. */
  uniqueIndex: string | undefined;
  /** Name des Fremdschlüssels bei Verknüpfungen. */
  foreignKey: string | undefined;
}

export interface GroupNode {
  kind: "group";
  name: string;
  field: GroupField;
  children: StorageNode[];
}

export interface ListNode {
  kind: "list";
  name: string;
  field: ListField;
  /** Liste wird pro Sprache gespeichert (Spalte `locale`). */
  localized: boolean;
  table: TablePlan;
}

export interface RelationManyNode {
  kind: "relationMany";
  name: string;
  field: RelationshipField;
  localized: boolean;
  table: string;
  targetTable: string;
  /** Name des Fremdschlüssels auf den verknüpften Eintrag. */
  targetForeignKey: string;
}

export type StorageNode = ColumnNode | GroupNode | ListNode | RelationManyNode;

export interface TablePlan {
  table: string;
  /** Nur bei Haupttabellen mit übersetzbaren einfachen Feldern. */
  localesTable: string | undefined;
  nodes: StorageNode[];
}

export interface EntityPlan {
  kind: "collection" | "global";
  slug: string;
  drafts: boolean;
  fields: Fields;
  plan: TablePlan;
}

export interface BuiltModel {
  schema: SchemaModel;
  entities: ReadonlyMap<string, EntityPlan>;
}

/** Name der Haupttabelle eines Inhaltstyps oder Einzeleintrags. */
export function tableNameForSlug(slug: string): string {
  return identifier(snakeCase(slug));
}

export function buildSchemaModel(
  collections: readonly CollectionConfig[],
  globals: readonly GlobalConfig[],
): BuiltModel {
  const tables: TableModel[] = [];
  const entities = new Map<string, EntityPlan>();
  for (const entity of [...collections, ...globals]) {
    const plan = buildEntity(entity, tables);
    entities.set(entity.slug, {
      kind: entity.kind,
      slug: entity.slug,
      drafts: entity.drafts ?? true,
      fields: entity.fields,
      plan,
    });
  }
  const seen = new Set<string>([MIGRATIONS_TABLE]);
  for (const table of tables) {
    if (seen.has(table.name)) {
      throw new ConfigError(
        `Tabellenname «${table.name}» ist mehrfach vergeben (Inhaltstyp, Liste oder Mehrfachverknüpfung). Benenne ein Feld oder einen Slug um.`,
      );
    }
    seen.add(table.name);
  }
  return { schema: { version: 1, tables }, entities };
}

class TableBuilder {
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

const SYSTEM_TIMESTAMP: ColumnType = "timestamptz";

function buildEntity(entity: CollectionConfig | GlobalConfig, tables: TableModel[]): TablePlan {
  const tableName = tableNameForSlug(entity.slug);
  const main = new TableBuilder(tableName, ["id"]);
  main.column({ name: "id", type: "uuid", notNull: true }, `${entity.slug}.id`);
  main.column({ name: "status", type: "text", notNull: true, default: "'draft'" }, `${entity.slug}.status`);
  main.check("status", `${quoteIdent("status")} IN ('draft', 'published')`);
  if (entity.kind === "global") {
    // Genau eine Zeile pro Einzeleintrag.
    main.column({ name: "singleton", type: "boolean", notNull: true, default: "true" }, `${entity.slug}.singleton`);
    main.check("singleton", quoteIdent("singleton"));
    main.index(["singleton"], true);
  }

  const childTables: TableModel[] = [];
  let locales: TableBuilder | undefined;
  const getLocales = (): TableBuilder => {
    if (!locales) {
      locales = new TableBuilder(identifier(`${tableName}_locales`), ["id"]);
      locales.column({ name: "id", type: "uuid", notNull: true }, `${entity.slug}.locales.id`);
      locales.column({ name: "parent_id", type: "uuid", notNull: true }, `${entity.slug}.locales.parent_id`);
      locales.column({ name: "locale", type: "text", notNull: true }, `${entity.slug}.locales.locale`);
      locales.foreignKey("parent_id", tableName, "cascade");
      locales.index(["parent_id", "locale"], true);
    }
    return locales;
  };

  const nodes = buildNodes(entity.fields, {
    path: `${entity.slug}.`,
    table: main,
    getLocales,
    localized: false,
    columnPrefix: "",
    tablePrefix: `${tableName}_`,
    insideList: false,
    childTables,
  });

  main.column({ name: "author_id", type: "uuid", notNull: false }, `${entity.slug}.author_id`);
  main.column(
    { name: "created_at", type: SYSTEM_TIMESTAMP, notNull: true, default: "now()" },
    `${entity.slug}.created_at`,
  );
  main.column(
    { name: "updated_at", type: SYSTEM_TIMESTAMP, notNull: true, default: "now()" },
    `${entity.slug}.updated_at`,
  );
  if (entity.kind === "collection") {
    main.column({ name: "deleted_at", type: SYSTEM_TIMESTAMP, notNull: false }, `${entity.slug}.deleted_at`);
    main.index(["deleted_at"], false);
  }

  const localesBuilder = locales;
  tables.push(main.model);
  if (localesBuilder) {
    tables.push(localesBuilder.model);
  }
  tables.push(...childTables);
  return { table: tableName, localesTable: localesBuilder?.name, nodes };
}

interface BuildContext {
  path: string;
  table: TableBuilder;
  getLocales: (() => TableBuilder) | undefined;
  localized: boolean;
  columnPrefix: string;
  tablePrefix: string;
  insideList: boolean;
  childTables: TableModel[];
}

function buildNodes(fields: Fields, ctx: BuildContext): StorageNode[] {
  return Object.entries(fields).map(([name, definition]) => buildNode(name, definition, ctx));
}

function buildNode(name: string, definition: Field, ctx: BuildContext): StorageNode {
  const path = `${ctx.path}${name}`;
  const localized = ctx.localized || definition.localized === true;
  const snake = snakeCase(name);

  switch (definition.type) {
    case "group":
      return {
        kind: "group",
        name,
        field: definition,
        children: buildNodes(definition.fields, {
          ...ctx,
          path: `${path}.`,
          localized,
          columnPrefix: `${ctx.columnPrefix}${snake}_`,
          tablePrefix: `${ctx.tablePrefix}${snake}_`,
        }),
      };

    case "list": {
      const tableName = identifier(`${ctx.tablePrefix}${snake}`);
      const list = new TableBuilder(tableName, ["id"]);
      list.column({ name: "id", type: "uuid", notNull: true }, `${path}.id`);
      list.column({ name: "parent_id", type: "uuid", notNull: true }, `${path}.parent_id`);
      if (localized) {
        list.column({ name: "locale", type: "text", notNull: true }, `${path}.locale`);
      }
      list.column({ name: "position", type: "integer", notNull: true }, `${path}.position`);
      list.foreignKey("parent_id", ctx.table.name, "cascade");
      list.index(localized ? ["parent_id", "locale", "position"] : ["parent_id", "position"], false);
      ctx.childTables.push(list.model);
      const nodes = buildNodes(definition.fields, {
        path: `${path}.`,
        table: list,
        getLocales: undefined,
        localized: false,
        columnPrefix: "",
        tablePrefix: `${tableName}_`,
        insideList: true,
        childTables: ctx.childTables,
      });
      return {
        kind: "list",
        name,
        field: definition,
        localized,
        table: { table: tableName, localesTable: undefined, nodes },
      };
    }

    case "relationship":
      if (definition.hasMany) {
        const tableName = identifier(`${ctx.tablePrefix}${snake}`);
        const targetTable = tableNameForSlug(definition.to);
        const key = localized ? ["parent_id", "locale", "target_id"] : ["parent_id", "target_id"];
        const rel = new TableBuilder(tableName, key);
        rel.column({ name: "parent_id", type: "uuid", notNull: true }, `${path}.parent_id`);
        if (localized) {
          rel.column({ name: "locale", type: "text", notNull: true }, `${path}.locale`);
        }
        rel.column({ name: "target_id", type: "uuid", notNull: true }, `${path}.target_id`);
        rel.column({ name: "position", type: "integer", notNull: true }, `${path}.position`);
        rel.foreignKey("parent_id", ctx.table.name, "cascade");
        const targetForeignKey = rel.foreignKey("target_id", targetTable, "cascade");
        rel.index(["target_id"], false);
        ctx.childTables.push(rel.model);
        return {
          kind: "relationMany",
          name,
          field: definition,
          localized,
          table: tableName,
          targetTable,
          targetForeignKey,
        };
      }
      return addColumn(name, definition, ctx, localized, path, `${ctx.columnPrefix}${snake}_id`);

    default:
      return addColumn(name, definition, ctx, localized, path, `${ctx.columnPrefix}${snake}`);
  }
}

function addColumn(
  name: string,
  definition: Exclude<Field, GroupField | ListField>,
  ctx: BuildContext,
  localized: boolean,
  path: string,
  rawColumn: string,
): ColumnNode {
  const target = localized ? ctx.getLocales?.() : ctx.table;
  if (!target) {
    throw new ConfigError(`Feld «${path}»: übersetzbare Felder sind innerhalb von Listen nicht möglich.`);
  }
  const column = identifier(rawColumn);
  const array = definition.type === "select" && definition.hasMany === true;
  target.column(
    {
      name: column,
      type: columnType(definition),
      notNull: definition.type === "checkbox",
      ...(definition.type === "checkbox" ? { default: "false" } : {}),
    },
    path,
  );

  if (definition.type === "select") {
    const values = definition.options.map((option) => quoteLiteral(optionValue(option))).join(", ");
    target.check(
      column,
      array ? `${quoteIdent(column)} <@ ARRAY[${values}]::text[]` : `${quoteIdent(column)} IN (${values})`,
    );
  }
  let foreignKey: string | undefined;
  let uniqueIndex: string | undefined;
  if (definition.type === "relationship") {
    foreignKey = target.foreignKey(column, tableNameForSlug(definition.to), "set null");
    target.index(localized ? ["locale", column] : [column], false);
  }
  if (definition.type === "text" && definition.unique) {
    if (ctx.insideList) {
      throw new ConfigError(`Feld «${path}»: «unique» ist innerhalb von Listen nicht möglich.`);
    }
    uniqueIndex = target.index(localized ? ["locale", column] : [column], true);
  } else if ("index" in definition && definition.index) {
    target.index(localized ? ["locale", column] : [column], false);
  }
  return { kind: "column", name, field: definition, localized, column, array, uniqueIndex, foreignKey };
}

function columnType(definition: Exclude<Field, GroupField | ListField>): ColumnType {
  switch (definition.type) {
    case "text":
      return "text";
    case "richText":
      return "jsonb";
    case "number":
      return definition.integer ? "integer" : "double precision";
    case "date":
      return definition.mode === "date" ? "date" : "timestamptz";
    case "select":
      return definition.hasMany ? "text[]" : "text";
    case "checkbox":
      return "boolean";
    case "relationship":
      return "uuid";
  }
}
