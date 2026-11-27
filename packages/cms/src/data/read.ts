import { and, asc, inArray, type SQL } from "drizzle-orm";
import type { ListNode, RelationManyNode, StorageNode, TablePlan } from "../model/build.js";
import { column, type Executor, type Row, type Tables } from "./executor.js";
import { upgradeBlocks } from "../validation/blocks.js";
import type { Data } from "./values.js";

export interface LocaleContext {
  /** Angefragte Sprache; `undefined` ohne Mehrsprachigkeit. */
  locale: string | undefined;
  /** Rückfallsprache für leere Übersetzungen; `undefined` = kein Rückfall. */
  fallback: string | undefined;
}

export const NO_LOCALE: LocaleContext = { locale: undefined, fallback: undefined };

function locales(ctx: LocaleContext): string[] {
  const result: string[] = [];
  if (ctx.locale) {
    result.push(ctx.locale);
  }
  if (ctx.fallback && ctx.fallback !== ctx.locale) {
    result.push(ctx.fallback);
  }
  return result;
}

interface LocaleRows {
  primary?: Row;
  fallback?: Row;
}

type ChildNode = ListNode | RelationManyNode;

export function collectChildNodes(nodes: readonly StorageNode[]): ChildNode[] {
  const result: ChildNode[] = [];
  for (const node of nodes) {
    if (node.kind === "group") {
      result.push(...collectChildNodes(node.children));
    } else if (node.kind === "list" || node.kind === "relationMany") {
      result.push(node);
    }
  }
  return result;
}

/** Pro Elterneintrag die Zeilen der angefragten Sprache, sonst die der Rückfallsprache. */
function pickLocaleRows(rows: Row[], localized: boolean, ctx: LocaleContext): Map<string, Row[]> {
  const primary = new Map<string, Row[]>();
  const fallback = new Map<string, Row[]>();
  for (const row of rows) {
    const parentId = row.parent_id as string;
    const target = !localized || row.locale === ctx.locale ? primary : fallback;
    const list = target.get(parentId) ?? [];
    list.push(row);
    target.set(parentId, list);
  }
  for (const [parentId, list] of fallback) {
    if (!primary.has(parentId)) {
      primary.set(parentId, list);
    }
  }
  return primary;
}

/** Setzt gelesene Zeilen samt Übersetzungen, Listen und Verknüpfungen zu Einträgen zusammen. */
export async function assembleDocs(
  executor: Executor,
  tables: Tables,
  plan: TablePlan,
  rows: readonly Row[],
  ctx: LocaleContext,
): Promise<Data[]> {
  if (rows.length === 0) {
    return [];
  }
  const ids = rows.map((row) => row.id as string);
  const wantedLocales = locales(ctx);

  const localeRows = new Map<string, LocaleRows>();
  if (plan.localesTable && wantedLocales.length > 0) {
    const table = tables.get(plan.localesTable);
    const found = await executor
      .select()
      .from(table.table)
      .where(and(inArray(column(table, "parent_id"), ids), inArray(column(table, "locale"), wantedLocales)));
    for (const row of found as Row[]) {
      const parentId = row.parent_id as string;
      const entry = localeRows.get(parentId) ?? {};
      if (row.locale === ctx.locale) {
        entry.primary = row;
      } else {
        entry.fallback = row;
      }
      localeRows.set(parentId, entry);
    }
  }

  const childValues = new Map<ChildNode, Map<string, unknown[]>>();
  for (const node of collectChildNodes(plan.nodes)) {
    const tableName = node.kind === "list" ? node.table.table : node.table;
    const table = tables.get(tableName);
    const conditions: SQL[] = [inArray(column(table, "parent_id"), ids)];
    if (node.localized) {
      if (wantedLocales.length === 0) {
        childValues.set(node, new Map());
        continue;
      }
      conditions.push(inArray(column(table, "locale"), wantedLocales));
    }
    const found = (await executor
      .select()
      .from(table.table)
      .where(and(...conditions))
      .orderBy(asc(column(table, "position")))) as Row[];
    const byParent = pickLocaleRows(found, node.localized, ctx);
    const values = new Map<string, unknown[]>();
    if (node.kind === "relationMany") {
      for (const [parentId, list] of byParent) {
        values.set(
          parentId,
          list.map((row) => row.target_id),
        );
      }
    } else {
      const chosen = [...byParent.values()].flat();
      const items = await assembleDocs(executor, tables, node.table, chosen, NO_LOCALE);
      chosen.forEach((row, index) => {
        const parentId = row.parent_id as string;
        const list = values.get(parentId) ?? [];
        list.push({ id: row.id, ...items[index] });
        values.set(parentId, list);
      });
    }
    childValues.set(node, values);
  }

  return rows.map((row) => {
    const id = row.id as string;
    return buildData(plan.nodes, row, localeRows.get(id), childValues, id);
  });
}

function buildData(
  nodes: readonly StorageNode[],
  row: Row,
  locale: LocaleRows | undefined,
  childValues: Map<ChildNode, Map<string, unknown[]>>,
  id: string,
): Data {
  const data: Data = {};
  for (const node of nodes) {
    switch (node.kind) {
      case "column": {
        const value = node.localized ? localizedValue(locale, node.column) : row[node.column];
        data[node.name] =
          node.field.type === "blocks"
            ? upgradeBlocks(node.field, Array.isArray(value) ? value : [])
            : normalize(node.field.type, node.array, value);
        break;
      }
      case "group":
        data[node.name] = buildData(node.children, row, locale, childValues, id);
        break;
      case "list":
      case "relationMany":
        data[node.name] = childValues.get(node)?.get(id) ?? [];
        break;
    }
  }
  return data;
}

function localizedValue(locale: LocaleRows | undefined, columnName: string): unknown {
  const primary = locale?.primary?.[columnName];
  if (primary !== null && primary !== undefined) {
    return primary;
  }
  return locale?.fallback?.[columnName] ?? primary ?? null;
}

function normalize(type: string, array: boolean, value: unknown): unknown {
  if (array) {
    return value ?? [];
  }
  if (type === "checkbox") {
    return value ?? false;
  }
  return value ?? null;
}
