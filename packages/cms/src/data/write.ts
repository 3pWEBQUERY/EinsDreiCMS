import { and, eq, type SQL } from "drizzle-orm";
import { CmsError } from "../errors.js";
import type { ListNode, RelationManyNode, StorageNode, TablePlan } from "../model/build.js";
import { uuidv7 } from "../uuid.js";
import { column, type Executor, type Row, type Tables } from "./executor.js";
import type { Data } from "./values.js";

interface ChildWrite {
  node: ListNode | RelationManyNode;
  value: unknown[];
  /** Feld auf oberster Ebene, zu dem der Wert gehört (für Teiländerungen). */
  topKey: string;
}

interface SplitResult {
  main: Row;
  localized: Row;
  children: ChildWrite[];
}

/** Verteilt die Werte eines Eintrags auf Haupttabelle, Sprachtabelle und Untertabellen. */
function split(nodes: readonly StorageNode[], data: Data, topKey?: string, out?: SplitResult): SplitResult {
  const result = out ?? { main: {}, localized: {}, children: [] };
  for (const node of nodes) {
    const key = topKey ?? node.name;
    const value = data[node.name];
    switch (node.kind) {
      case "column":
        (node.localized ? result.localized : result.main)[node.column] = value ?? null;
        break;
      case "group":
        split(node.children, (value ?? {}) as Data, key, result);
        break;
      case "list":
      case "relationMany":
        result.children.push({ node, value: (value ?? []) as unknown[], topKey: key });
        break;
    }
  }
  return result;
}

export interface WriteOptions {
  mode: "insert" | "update";
  /** Systemspalten (status, author_id, updated_at …). */
  system: Row;
  locale: string | undefined;
  /** Felder auf oberster Ebene, deren Listen/Verknüpfungen neu geschrieben werden; `all` beim Anlegen. */
  touched: ReadonlySet<string> | "all";
}

export async function writeDoc(
  executor: Executor,
  tables: Tables,
  plan: TablePlan,
  id: string,
  data: Data,
  options: WriteOptions,
): Promise<void> {
  const main = tables.get(plan.table);
  const parts = split(plan.nodes, data);
  const values = { ...options.system, ...parts.main };
  if (options.mode === "insert") {
    await executor.insert(main.table).values({ id, ...values });
  } else {
    await executor.update(main.table).set(values).where(eq(column(main, "id"), id));
  }

  if (plan.localesTable && Object.keys(parts.localized).length > 0) {
    if (!options.locale) {
      throw new CmsError("Übersetzbare Felder ohne Sprache geschrieben.");
    }
    const locales = tables.get(plan.localesTable);
    await executor
      .insert(locales.table)
      .values({ id: uuidv7(), parent_id: id, locale: options.locale, ...parts.localized })
      .onConflictDoUpdate({
        target: [column(locales, "parent_id"), column(locales, "locale")],
        set: parts.localized,
      });
  }

  for (const child of parts.children) {
    if (options.touched === "all" || options.touched.has(child.topKey)) {
      await writeChild(executor, tables, child, id, options.locale, options.mode === "update");
    }
  }
}

async function writeChild(
  executor: Executor,
  tables: Tables,
  child: ChildWrite,
  parentId: string,
  locale: string | undefined,
  replace: boolean,
): Promise<void> {
  const { node } = child;
  const tableName = node.kind === "list" ? node.table.table : node.table;
  const table = tables.get(tableName);
  const localeColumns: Row = node.localized ? { locale } : {};

  if (replace) {
    const conditions: SQL[] = [eq(column(table, "parent_id"), parentId)];
    if (node.localized) {
      if (!locale) {
        throw new CmsError("Übersetzbare Liste ohne Sprache geschrieben.");
      }
      conditions.push(eq(column(table, "locale"), locale));
    }
    // Untertabellen verschachtelter Listen werden per ON DELETE CASCADE mitgelöscht.
    await executor.delete(table.table).where(and(...conditions));
  }
  if (child.value.length === 0) {
    return;
  }

  if (node.kind === "relationMany") {
    await executor.insert(table.table).values(
      child.value.map((targetId, position) => ({ parent_id: parentId, ...localeColumns, target_id: targetId, position })),
    );
    return;
  }

  const items = child.value as Data[];
  const nested: { itemId: string; children: ChildWrite[] }[] = [];
  const rows = items.map((item, position) => {
    const itemId = item.id as string;
    const parts = split(node.table.nodes, item);
    nested.push({ itemId, children: parts.children });
    return { id: itemId, parent_id: parentId, ...localeColumns, position, ...parts.main };
  });
  await executor.insert(table.table).values(rows);
  for (const { itemId, children } of nested) {
    for (const grandChild of children) {
      await writeChild(executor, tables, grandChild, itemId, undefined, false);
    }
  }
}
