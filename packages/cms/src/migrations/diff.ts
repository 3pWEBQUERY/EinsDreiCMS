import { MigrationError } from "../errors.js";
import { quoteIdent, quoteLiteral } from "../model/naming.js";
import type {
  CheckModel,
  ColumnModel,
  ForeignKeyModel,
  IndexModel,
  SchemaModel,
  TableModel,
} from "../model/schema.js";
import * as sql from "./sql.js";

/**
 * Umbenennungen lassen sich aus zwei Modellständen nicht sicher erkennen
 * (verschwundene + neue Spalte kann auch Löschen + Anlegen sein). Sie werden
 * deshalb ausdrücklich angegeben, statt interaktiv erfragt oder erraten.
 */
export interface RenameHints {
  /** Alter Tabellenname → neuer Tabellenname. */
  tables?: Readonly<Record<string, string>>;
  /** `neue_tabelle.alte_spalte` → `neue_spalte`. */
  columns?: Readonly<Record<string, string>>;
}

export interface MigrationDiff {
  statements: string[];
  /** Änderungen, bei denen Daten verloren gehen können. */
  dataLoss: string[];
  /** Änderungen, die bei vorhandenen Daten scheitern können und von Hand geprüft werden müssen. */
  warnings: string[];
}

export interface DiffOptions {
  /**
   * Standardsprache des Projekts. Werden Felder übersetzbar, wandern ihre Werte in die
   * Sprachtabelle (als Standardsprache), statt gelöscht und leer neu angelegt zu werden.
   */
  defaultLocale?: string | undefined;
}

interface Phases {
  drops: string[];
  renames: string[];
  removals: string[];
  creates: string[];
  constraints: string[];
  /** Daten verschieben (Felder werden übersetzbar). */
  moves: string[];
  /** Spalten, deren Daten verschoben wurden, erst danach entfernen. */
  lateRemovals: string[];
  foreignKeys: string[];
}

const LOCALE_SYSTEM_COLUMNS = new Set(["id", "parent_id", "locale"]);

/**
 * Wird eine Haupttabelle umbenannt, folgen ihre abgeleiteten Tabellen (`<tabelle>_versions`,
 * `<tabelle>_locales`, Listen und Verknüpfungen) mit, sofern es sie im neuen Stand mit
 * gleicher Endung gibt und nichts anderes angegeben ist.
 */
function withDerivedRenames(
  explicit: Readonly<Record<string, string>>,
  prevTables: ReadonlyMap<string, unknown>,
  nextTables: ReadonlyMap<string, unknown>,
): Record<string, string> {
  const result: Record<string, string> = { ...explicit };
  const targets = new Set(Object.values(explicit));
  for (const [from, to] of Object.entries(explicit)) {
    for (const name of prevTables.keys()) {
      if (!name.startsWith(`${from}_`) || name in result) {
        continue;
      }
      const derived = `${to}${name.slice(from.length)}`;
      if (nextTables.has(derived) && !nextTables.has(name) && !prevTables.has(derived) && !targets.has(derived)) {
        result[name] = derived;
        targets.add(derived);
      }
    }
  }
  return result;
}

export function diffSchemas(
  prev: SchemaModel | undefined,
  next: SchemaModel,
  hints: RenameHints = {},
  options: DiffOptions = {},
): MigrationDiff {
  const prevTables = new Map((prev?.tables ?? []).map((table) => [table.name, table]));
  const nextTables = new Map(next.tables.map((table) => [table.name, table]));
  const phases: Phases = { drops: [], renames: [], removals: [], creates: [], constraints: [], moves: [], lateRemovals: [], foreignKeys: [] };
  const dataLoss: string[] = [];
  const warnings: string[] = [];

  const tableRenames = new Map<string, string>(); // alt → neu
  for (const [from, to] of Object.entries(withDerivedRenames(hints.tables ?? {}, prevTables, nextTables))) {
    if (!prevTables.has(from)) {
      throw new MigrationError(`Umbenennung: Tabelle «${from}» gibt es im bisherigen Stand nicht.`);
    }
    if (!nextTables.has(to)) {
      throw new MigrationError(`Umbenennung: Tabelle «${to}» gibt es im neuen Stand nicht.`);
    }
    if (nextTables.has(from) || prevTables.has(to)) {
      throw new MigrationError(`Umbenennung «${from}» → «${to}»: Beide Namen bestehen gleichzeitig.`);
    }
    tableRenames.set(from, to);
    phases.renames.push(sql.renameTable(from, to));
  }
  const renamedTo = new Map([...tableRenames].map(([from, to]) => [to, from]));
  const mapTable = (name: string): string => tableRenames.get(name) ?? name;

  // Felder, die übersetzbar werden: Spalte verschwindet aus der Haupttabelle und erscheint
  // gleich benannt und gleich typisiert in `<tabelle>_locales` → Werte als Standardsprache übernehmen.
  const moved = new Map<string, Set<string>>();
  if (prev && options.defaultLocale) {
    for (const localesTable of next.tables) {
      const parent = localesTable.foreignKeys.find((fk) => fk.columns.join(",") === "parent_id" && fk.onDelete === "cascade");
      if (!localesTable.name.endsWith("_locales") || !parent || !localesTable.columns.some((column) => column.name === "locale")) {
        continue;
      }
      const nextMain = nextTables.get(parent.refTable);
      const prevMain = prevTables.get(renamedTo.get(parent.refTable) ?? parent.refTable);
      if (!nextMain || !prevMain) {
        continue;
      }
      const prevLocales = prevTables.get(renamedTo.get(localesTable.name) ?? localesTable.name);
      const columns = localesTable.columns
        .filter(
          (column) =>
            !LOCALE_SYSTEM_COLUMNS.has(column.name) &&
            !prevLocales?.columns.some((existing) => existing.name === column.name) &&
            !nextMain.columns.some((existing) => existing.name === column.name) &&
            prevMain.columns.some((existing) => existing.name === column.name && existing.type === column.type),
        )
        .map((column) => column.name);
      if (columns.length === 0) {
        continue;
      }
      moved.set(nextMain.name, new Set(columns));
      const list = columns.map(quoteIdent).join(", ");
      phases.moves.push(
        `INSERT INTO ${quoteIdent(localesTable.name)} ("id", "parent_id", "locale", ${list})\n` +
          `SELECT uuidv7(), "id", ${quoteLiteral(options.defaultLocale)}, ${list} FROM ${quoteIdent(nextMain.name)}\n` +
          `ON CONFLICT ("parent_id", "locale") DO UPDATE SET ${columns.map((name) => `${quoteIdent(name)} = EXCLUDED.${quoteIdent(name)}`).join(", ")};`,
      );
      warnings.push(
        `${columns.map((name) => `«${nextMain.name}.${name}»`).join(", ")} werden übersetzbar: Die Werte gehen als Sprache «${options.defaultLocale}» nach «${localesTable.name}».`,
      );
    }
  }

  const usedColumnHints = new Set<string>();
  for (const nextTable of next.tables) {
    const prevName = renamedTo.get(nextTable.name) ?? nextTable.name;
    const prevTable = prevTables.get(prevName);
    if (!prevTable) {
      phases.creates.push(sql.createTable(nextTable));
      for (const check of nextTable.checks) {
        phases.constraints.push(sql.addCheck(nextTable.name, check));
      }
      for (const index of nextTable.indexes) {
        phases.constraints.push(sql.createIndex(nextTable.name, index));
      }
      for (const fk of nextTable.foreignKeys) {
        phases.foreignKeys.push(sql.addForeignKey(nextTable.name, fk));
      }
      continue;
    }
    diffTable(prevTable, nextTable, {
      moved: moved.get(nextTable.name) ?? new Set(),
      defaultLocale: options.defaultLocale,
      hints: hints.columns ?? {},
      usedColumnHints,
      mapTable,
      phases,
      dataLoss,
      warnings,
    });
  }

  for (const key of Object.keys(hints.columns ?? {})) {
    if (!usedColumnHints.has(key)) {
      throw new MigrationError(`Umbenennung «${key}»: Tabelle gibt es im neuen Stand nicht.`);
    }
  }

  for (const prevTable of prevTables.values()) {
    if (nextTables.has(prevTable.name) || tableRenames.has(prevTable.name)) {
      continue;
    }
    // Fremdschlüssel zuerst entfernen, damit die Reihenfolge der Tabellen egal ist.
    for (const fk of prevTable.foreignKeys) {
      phases.drops.push(sql.dropConstraint(prevTable.name, fk.name));
    }
    phases.removals.push(sql.dropTable(prevTable.name));
    dataLoss.push(`Tabelle «${prevTable.name}» wird gelöscht.`);
  }

  return {
    statements: [
      ...phases.drops,
      ...phases.renames,
      ...phases.removals,
      ...phases.creates,
      ...phases.constraints,
      ...phases.moves,
      ...phases.lateRemovals,
      ...phases.foreignKeys,
    ],
    dataLoss,
    warnings,
  };
}

interface TableDiffContext {
  /** Spalten, deren Werte in die Sprachtabelle verschoben werden. */
  moved: ReadonlySet<string>;
  defaultLocale: string | undefined;
  hints: Readonly<Record<string, string>>;
  usedColumnHints: Set<string>;
  mapTable: (name: string) => string;
  phases: Phases;
  dataLoss: string[];
  warnings: string[];
}

function diffTable(prevTable: TableModel, nextTable: TableModel, ctx: TableDiffContext): void {
  const table = nextTable.name;
  const { phases } = ctx;

  // Spalten-Umbenennungen anwenden: alter Stand wird auf neue Namen abgebildet.
  const columnRenames = new Map<string, string>();
  for (const [key, to] of Object.entries(ctx.hints)) {
    const dot = key.indexOf(".");
    if (key.slice(0, dot) !== table) {
      continue;
    }
    ctx.usedColumnHints.add(key);
    const from = key.slice(dot + 1);
    const hasFrom = prevTable.columns.some((column) => column.name === from);
    const nextHasFrom = nextTable.columns.some((column) => column.name === from);
    const hasTo = nextTable.columns.some((column) => column.name === to);
    const prevHasTo = prevTable.columns.some((column) => column.name === to);
    if (!hasFrom || !hasTo || nextHasFrom || prevHasTo) {
      throw new MigrationError(
        `Umbenennung «${key}» → «${to}»: Spalte muss im bisherigen Stand «${from}» und im neuen Stand «${to}» heissen.`,
      );
    }
    columnRenames.set(from, to);
    phases.renames.push(sql.renameColumn(table, from, to));
  }
  const mapColumn = (name: string): string => columnRenames.get(name) ?? name;
  const mapColumns = (columns: readonly string[]): string[] => columns.map(mapColumn);
  const mapExpression = (expression: string): string => {
    let result = expression;
    for (const [from, to] of columnRenames) {
      result = result.split(quoteIdent(from)).join(quoteIdent(to));
    }
    return result;
  };

  const prevColumns = new Map(prevTable.columns.map((column) => [mapColumn(column.name), { ...column, name: mapColumn(column.name) }]));
  const nextColumns = new Map(nextTable.columns.map((column) => [column.name, column]));
  const prevTableName = prevTable.name;

  // Bedingungen und Indizes vergleichen (Namen können sich durch Umbenennungen ändern).
  diffNamed<IndexModel>(
    prevTable.indexes.map((index) => ({ ...index, columns: mapColumns(index.columns) })),
    nextTable.indexes,
    (index) => `${String(index.unique)}|${index.columns.join(",")}`,
    {
      drop: (index) => phases.drops.push(sql.dropIndex(index.name)),
      rename: (from, to) => phases.renames.push(sql.renameIndex(from.name, to.name)),
      create: (index) => phases.constraints.push(sql.createIndex(table, index)),
    },
  );
  diffNamed<CheckModel>(
    prevTable.checks.map((check) => ({ ...check, expression: mapExpression(check.expression) })),
    nextTable.checks,
    (check) => check.expression,
    {
      drop: (check) => phases.drops.push(sql.dropConstraint(prevTableName, check.name)),
      rename: (from, to) => phases.renames.push(sql.renameConstraint(table, from.name, to.name)),
      create: (check) => phases.constraints.push(sql.addCheck(table, check)),
    },
  );
  diffNamed<ForeignKeyModel>(
    prevTable.foreignKeys.map((fk) => ({ ...fk, columns: mapColumns(fk.columns), refTable: ctx.mapTable(fk.refTable) })),
    nextTable.foreignKeys,
    (fk) => `${fk.columns.join(",")}|${fk.refTable}|${fk.refColumns.join(",")}|${fk.onDelete}`,
    {
      drop: (fk) => phases.drops.push(sql.dropConstraint(prevTableName, fk.name)),
      rename: (from, to) => phases.renames.push(sql.renameConstraint(table, from.name, to.name)),
      create: (fk) => phases.foreignKeys.push(sql.addForeignKey(table, fk)),
    },
  );
  diffNamed(
    [{ ...prevTable.primaryKey, columns: mapColumns(prevTable.primaryKey.columns) }],
    [nextTable.primaryKey],
    (pk) => pk.columns.join(","),
    {
      drop: (pk) => phases.drops.push(sql.dropConstraint(prevTableName, pk.name)),
      rename: (from, to) => phases.renames.push(sql.renameConstraint(table, from.name, to.name)),
      create: (pk) => phases.constraints.push(sql.addPrimaryKey(table, pk)),
    },
  );

  for (const [name] of prevColumns) {
    if (!nextColumns.has(name) && ctx.moved.has(name)) {
      phases.lateRemovals.push(sql.dropColumn(table, name));
    } else if (!nextColumns.has(name)) {
      phases.removals.push(sql.dropColumn(table, name));
      ctx.dataLoss.push(`Spalte «${table}.${name}» wird gelöscht.`);
    }
  }

  for (const nextColumn of nextTable.columns) {
    const prevColumn = prevColumns.get(nextColumn.name);
    if (!prevColumn && nextColumn.name === "locale" && nextColumn.notNull && nextColumn.default === undefined && ctx.defaultLocale) {
      // Liste oder Verknüpfung wird übersetzbar: vorhandene Zeilen gehören zur Standardsprache.
      phases.creates.push(sql.addColumn(table, { ...nextColumn, default: quoteLiteral(ctx.defaultLocale) }));
      phases.creates.push(sql.alterColumnDefault(table, nextColumn.name, undefined));
      continue;
    }
    if (!prevColumn) {
      phases.creates.push(sql.addColumn(table, nextColumn));
      if (nextColumn.notNull && nextColumn.default === undefined) {
        ctx.warnings.push(
          `Spalte «${table}.${nextColumn.name}» ist NOT NULL ohne Standardwert; bei vorhandenen Zeilen muss die Migration von Hand ergänzt werden.`,
        );
      }
      continue;
    }
    diffColumn(table, prevColumn, nextColumn, ctx);
  }
}

function diffColumn(table: string, prev: ColumnModel, next: ColumnModel, ctx: TableDiffContext): void {
  const { phases } = ctx;
  const typeChanged = prev.type !== next.type;
  const defaultChanged = prev.default !== next.default;
  if (typeChanged && prev.default !== undefined) {
    phases.creates.push(sql.alterColumnDefault(table, next.name, undefined));
  }
  if (typeChanged) {
    phases.creates.push(sql.alterColumnType(table, next.name, prev.type, next.type));
    ctx.dataLoss.push(`Spalte «${table}.${next.name}»: Typ ${prev.type} → ${next.type}.`);
  }
  if (next.default !== undefined && (typeChanged || defaultChanged)) {
    phases.creates.push(sql.alterColumnDefault(table, next.name, next.default));
  } else if (!typeChanged && defaultChanged) {
    phases.creates.push(sql.alterColumnDefault(table, next.name, undefined));
  }
  if (prev.notNull !== next.notNull) {
    phases.creates.push(sql.alterColumnNotNull(table, next.name, next.notNull));
    if (next.notNull) {
      ctx.warnings.push(`Spalte «${table}.${next.name}» wird NOT NULL; vorhandene leere Werte lassen die Migration scheitern.`);
    }
  }
}

interface NamedHandlers<T> {
  drop: (item: T) => void;
  rename: (from: T, to: T) => void;
  create: (item: T) => void;
}

function diffNamed<T extends { name: string }>(
  prevItems: readonly T[],
  nextItems: readonly T[],
  signature: (item: T) => string,
  handlers: NamedHandlers<T>,
): void {
  const prevByName = new Map(prevItems.map((item) => [item.name, item]));
  const remainingPrev: T[] = [];
  const remainingNext: T[] = [];
  const unchanged = new Set<string>();
  for (const item of nextItems) {
    const before = prevByName.get(item.name);
    if (before && signature(before) === signature(item)) {
      unchanged.add(item.name);
    } else {
      remainingNext.push(item);
    }
  }
  for (const item of prevItems) {
    if (!unchanged.has(item.name)) {
      remainingPrev.push(item);
    }
  }
  const nextNames = new Set(nextItems.map((item) => item.name));
  const toCreate: T[] = [];
  for (const item of remainingNext) {
    const index = remainingPrev.findIndex(
      // Nur umbenennen, wenn der alte Name im neuen Stand nicht mehr vorkommt.
      (candidate) => signature(candidate) === signature(item) && !nextNames.has(candidate.name),
    );
    if (index >= 0) {
      const [from] = remainingPrev.splice(index, 1);
      if (from) {
        handlers.rename(from, item);
      }
    } else {
      toCreate.push(item);
    }
  }
  for (const item of remainingPrev) {
    handlers.drop(item);
  }
  for (const item of toCreate) {
    handlers.create(item);
  }
}
