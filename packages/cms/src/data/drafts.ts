/**
 * Entwurf neben dem veröffentlichten Stand und Versionsverlauf.
 *
 * - Die Tabellen eines Eintrags halten, was Besucher sehen (veröffentlicht), oder –
 *   solange nie veröffentlicht – den aktuellen Arbeitsstand.
 * - Änderungen an einem veröffentlichten Eintrag liegen als Entwurf in der Spalte
 *   `draft` (pro Sprache), bis jemand mit Recht veröffentlicht.
 * - Jedes Veröffentlichen legt eine Version mit dem vollständigen Stand aller Sprachen an.
 */
import { desc, eq, sql } from "drizzle-orm";
import type { Fields } from "../config/fields.js";
import { EditConflictError, ValidationError } from "../errors.js";
import { USERS_TABLE } from "../model/system.js";
import { collectImageIds } from "../media/refs.js";
import { uuidv7 } from "../uuid.js";
import type { EntityContext } from "./context.js";
import { column, type Executor, type Row } from "./executor.js";
import { assembleDocs } from "./read.js";
import type { Data } from "./values.js";
import { writeDoc } from "./write.js";

/** Schlüssel ohne Mehrsprachigkeit. */
export const NO_LOCALE_KEY = "_";

/** Stand aller Sprachen, als JSON gespeichert (Entwurf und Versionen). */
export interface Snapshot {
  locales: Record<string, Data>;
}

export interface VersionRecord {
  id: string;
  number: number;
  authorId: string | null;
  createdAt: Date;
}

export function localeKey(locale: string | undefined): string {
  return locale ?? NO_LOCALE_KEY;
}

function keyToLocale(key: string): string | undefined {
  return key === NO_LOCALE_KEY ? undefined : key;
}

/** In reines JSON umwandeln (Date → ISO-Text), wie es in jsonb gespeichert wird. */
export function toJson(data: Data): Data {
  return JSON.parse(JSON.stringify(data)) as Data;
}

/**
 * Liest einen gespeicherten Stand. Stammt er aus der Zeit ohne Mehrsprachigkeit (Schlüssel `_`),
 * gilt er für die Standardsprache – so bleiben Entwürfe und Versionen nach dem Einschalten
 * der Sprachen lesbar und wiederherstellbar.
 */
export function parseSnapshot(value: unknown, defaultLocale?: string): Snapshot | undefined {
  if (!(value && typeof value === "object" && "locales" in value && typeof value.locales === "object" && value.locales)) {
    return undefined;
  }
  const snapshot = value as Snapshot;
  const legacy = snapshot.locales[NO_LOCALE_KEY];
  if (!defaultLocale || !legacy) {
    return snapshot;
  }
  const locales: Record<string, Data> = Object.fromEntries(Object.entries(snapshot.locales).filter(([key]) => key !== NO_LOCALE_KEY));
  locales[defaultLocale] ??= legacy;
  return { locales };
}

/** Felder auf oberster Ebene, die nicht übersetzbar sind (gelten für alle Sprachen gleich). */
function sharedFields(ctx: EntityContext): string[] {
  return Object.entries(ctx.entity.fields)
    .filter(([, definition]) => !definition.localized)
    .map(([name]) => name);
}

/**
 * Setzt den Stand einer Sprache in den Entwurf und übernimmt die nicht übersetzbaren
 * Felder in die übrigen Sprachen des Entwurfs.
 */
export function withLocale(ctx: EntityContext, draft: Snapshot | undefined, key: string, data: Data): Snapshot {
  const locales: Record<string, Data> = { ...(draft?.locales ?? {}) };
  const json = toJson(data);
  locales[key] = json;
  for (const [otherKey, other] of Object.entries(locales)) {
    if (otherKey === key) {
      continue;
    }
    const updated = { ...other };
    for (const name of sharedFields(ctx)) {
      updated[name] = json[name];
    }
    locales[otherKey] = updated;
  }
  return { locales };
}

/** Entwurfsdaten zurück in die gelesene Form (z. B. Zeitpunkte als Date). */
export function parseDraftData(ctx: EntityContext, data: Data): Data {
  try {
    return ctx.validate("draft", data);
  } catch (error) {
    if (error instanceof ValidationError) {
      // Passt der Entwurf nicht mehr zum Schema (Feld entfernt), gilt der gespeicherte Stand ohne Prüfung.
      return data;
    }
    throw error;
  }
}

/** Arbeitsstand einer Sprache: Entwurf, sonst die Tabellen (ohne Rückfall). */
export async function workingData(
  ctx: EntityContext,
  executor: Executor,
  row: Row,
  locale: string | undefined,
): Promise<{ data: Data; draft: Snapshot | undefined }> {
  const draft = parseSnapshot(row.draft, ctx.cms.localization?.defaultLocale);
  const [stored] = await assembleDocs(executor, ctx.cms.tables, ctx.entity.plan, [row], { locale, fallback: undefined });
  const fromTables = stored ?? {};
  if (!draft) {
    return { data: fromTables, draft };
  }
  const own = draft.locales[localeKey(locale)];
  if (own) {
    return { data: parseDraftData(ctx, own), draft };
  }
  // Entwurf in einer anderen Sprache: übersetzbare Felder aus den Tabellen, gemeinsame aus dem Entwurf.
  const anyLocale = Object.values(draft.locales)[0];
  const shared = anyLocale ? parseDraftData(ctx, anyLocale) : {};
  const merged = { ...fromTables };
  for (const name of sharedFields(ctx)) {
    if (name in shared) {
      merged[name] = shared[name];
    }
  }
  return { data: merged, draft };
}

/** Vollständiger Stand aller Sprachen aus den Tabellen. */
export async function readSnapshot(ctx: EntityContext, executor: Executor, row: Row): Promise<Snapshot> {
  const locales: Record<string, Data> = {};
  const codes = ctx.cms.localization ? ctx.cms.localization.locales.map((locale) => locale.code) : [undefined];
  for (const code of codes) {
    const [data] = await assembleDocs(executor, ctx.cms.tables, ctx.entity.plan, [row], { locale: code, fallback: undefined });
    locales[localeKey(code)] = toJson(data ?? {});
  }
  return { locales };
}

/** Schreibt alle Sprachen eines Stands in die Tabellen. */
export async function applySnapshot(
  ctx: EntityContext,
  executor: Executor,
  id: string,
  snapshot: Snapshot,
  system: Row,
): Promise<void> {
  for (const [key, data] of Object.entries(snapshot.locales)) {
    const clean = ctx.validate("draft", data);
    await writeDoc(executor, ctx.cms.tables, ctx.entity.plan, id, clean, {
      mode: "update",
      system,
      locale: keyToLocale(key),
      touched: "all",
    });
  }
}

/** Legt eine neue Version mit dem aktuellen Stand der Tabellen an. */
export async function recordVersion(
  ctx: EntityContext,
  executor: Executor,
  id: string,
  authorId: string | null,
): Promise<void> {
  const versionsTable = ctx.entity.plan.versionsTable;
  if (!versionsTable) {
    return;
  }
  const versions = ctx.cms.tables.get(versionsTable);
  const main = ctx.cms.tables.get(ctx.entity.plan.table);
  const [row] = (await executor.select().from(main.table).where(eq(column(main, "id"), id))) as Row[];
  if (!row) {
    return;
  }
  const snapshot = await readSnapshot(ctx, executor, row);
  const [last] = (await executor
    .select({ number: sql<number>`coalesce(max(${column(versions, "number")}), 0)::int` })
    .from(versions.table)
    .where(eq(column(versions, "parent_id"), id))) as { number: number }[];
  await executor.insert(versions.table).values({
    id: uuidv7(),
    parent_id: id,
    number: (last?.number ?? 0) + 1,
    snapshot,
    author_id: authorId,
  });
}

export async function listVersions(ctx: EntityContext, executor: Executor, id: string): Promise<VersionRecord[]> {
  const versionsTable = ctx.entity.plan.versionsTable;
  if (!versionsTable) {
    return [];
  }
  const versions = ctx.cms.tables.get(versionsTable);
  const rows = (await executor
    .select({
      id: column(versions, "id"),
      number: column(versions, "number"),
      authorId: column(versions, "author_id"),
      createdAt: column(versions, "created_at"),
    })
    .from(versions.table)
    .where(eq(column(versions, "parent_id"), id))
    .orderBy(desc(column(versions, "number")))) as unknown as VersionRecord[];
  return rows.map((row) => ({ ...row, authorId: row.authorId ?? null }));
}

export async function loadVersion(ctx: EntityContext, executor: Executor, id: string, versionId: string): Promise<Snapshot | undefined> {
  const versionsTable = ctx.entity.plan.versionsTable;
  if (!versionsTable) {
    return undefined;
  }
  const versions = ctx.cms.tables.get(versionsTable);
  const rows = (await executor
    .select({ snapshot: column(versions, "snapshot") })
    .from(versions.table)
    .where(sql`${column(versions, "id")} = ${versionId} AND ${column(versions, "parent_id")} = ${id}`)) as { snapshot: unknown }[];
  return parseSnapshot(rows[0]?.snapshot, ctx.cms.localization?.defaultLocale);
}

/** Systemspalten, die nach dem Veröffentlichen gelten. */
/**
 * Systemspalten nach dem Veröffentlichen. `remaining`: Entwürfe anderer Sprachen, die liegen bleiben
 * (Veröffentlichen gilt nur für die eine Sprache); ohne Rest ist der Entwurf erledigt.
 */
export function publishedSystem(remaining: Snapshot | null = null): Row {
  const now = new Date();
  if (remaining) {
    return { status: "published", published_at: now, updated_at: now, draft: remaining };
  }
  return { status: "published", published_at: now, updated_at: now, draft: null, draft_updated_at: null, draft_author_id: null };
}

/** Entwurf aufteilen: die zu veröffentlichende Sprache und die Entwürfe der übrigen Sprachen. */
export function splitDraft(snapshot: Snapshot, key: string): { publish: Snapshot; remaining: Snapshot | null } {
  const own = snapshot.locales[key];
  const rest = Object.fromEntries(Object.entries(snapshot.locales).filter(([other]) => other !== key));
  return { publish: { locales: own ? { [key]: own } : {} }, remaining: Object.keys(rest).length > 0 ? { locales: rest } : null };
}

function hasOwnedImages(fields: Fields): boolean {
  return Object.values(fields).some((definition) =>
    definition.type === "image"
      ? definition.deleteWithEntry === true
      : definition.type === "group" || definition.type === "list"
        ? hasOwnedImages(definition.fields)
        : false,
  );
}

/** Bilder aus Feldern mit `deleteWithEntry` – im gespeicherten Stand, im Entwurf und in allen Versionen. */
export async function ownedMediaIds(ctx: EntityContext, executor: Executor, row: Row): Promise<string[]> {
  const fields = ctx.entity.fields;
  if (!hasOwnedImages(fields)) {
    return [];
  }
  const snapshots: Snapshot[] = [await readSnapshot(ctx, executor, row)];
  const draft = parseSnapshot(row.draft, ctx.cms.localization?.defaultLocale);
  if (draft) {
    snapshots.push(draft);
  }
  const versionsTable = ctx.entity.plan.versionsTable;
  if (versionsTable) {
    const versions = ctx.cms.tables.get(versionsTable);
    const rows = (await executor
      .select({ snapshot: column(versions, "snapshot") })
      .from(versions.table)
      .where(eq(column(versions, "parent_id"), row.id as string))) as { snapshot: unknown }[];
    for (const version of rows) {
      const snapshot = parseSnapshot(version.snapshot, ctx.cms.localization?.defaultLocale);
      if (snapshot) {
        snapshots.push(snapshot);
      }
    }
  }
  const ids = new Set<string>();
  for (const snapshot of snapshots) {
    for (const data of Object.values(snapshot.locales)) {
      for (const id of collectImageIds(fields, data, (definition) => definition.deleteWithEntry === true)) {
        ids.add(id);
      }
    }
  }
  return [...ids];
}

/**
 * Konflikterkennung: Der Bearbeiter sendet den Versionsstand (`updatedAt`), den er geladen hat.
 * Hat seither jemand anderes gespeichert, wird nicht überschrieben.
 */
export async function assertVersion(
  ctx: EntityContext,
  executor: Executor,
  row: Row | undefined,
  expected: Date | string | null | undefined,
): Promise<void> {
  if (expected === undefined) {
    return;
  }
  const current = row ? (row.updated_at as Date) : null;
  const wanted = expected === null ? null : new Date(expected);
  if (wanted !== null && Number.isNaN(wanted.getTime())) {
    throw new ValidationError([{ path: "expectedUpdatedAt", message: "Ungültiger Zeitpunkt" }]);
  }
  if ((current?.getTime() ?? null) === (wanted?.getTime() ?? null)) {
    return;
  }
  const authorId = (row?.draft_author_id ?? row?.author_id ?? null) as string | null;
  let updatedBy: string | null = null;
  if (authorId) {
    const users = ctx.cms.tables.get(USERS_TABLE);
    const [user] = (await executor
      .select({ name: column(users, "name"), email: column(users, "email") })
      .from(users.table)
      .where(eq(column(users, "id"), authorId))) as { name: string | null; email: string }[];
    updatedBy = user ? (user.name ?? user.email) : null;
  }
  throw new EditConflictError(
    "Dieser Eintrag wurde inzwischen von jemand anderem geändert. Bitte neu laden oder deine Fassung bewusst übernehmen.",
    { updatedAt: current ?? new Date(0), updatedBy },
  );
}
