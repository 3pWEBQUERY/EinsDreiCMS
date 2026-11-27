/**
 * Mediathek: Hochladen mit Bildgrössen, Alternativtext (Pflicht), Fokuspunkt, Ordner,
 * Verwendung und vollständiges Löschen (auch aus Entwürfen, Versionen und dem Speicher).
 */
import { and, count, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import type { AuthUser, MediaAccess } from "../auth/access.js";
import { titleFieldOf, type CmsConfig } from "../config/define.js";
import type { Fields } from "../config/fields.js";
import { CmsError, ForbiddenError, NotFoundError, ValidationError } from "../errors.js";
import type { StorageNode, TablePlan } from "../model/build.js";
import { MEDIA_FOLDERS_TABLE, MEDIA_TABLE, SYSTEM_TABLE_PREFIX } from "../model/system.js";
import { isUuid, uuidv7 } from "../uuid.js";
import type { Database, Executor, Row, Tables } from "../data/executor.js";
import { column } from "../data/executor.js";
import { processImage, type ProcessedVariant } from "./process.js";
import { hasImageFields, imageId, mapImages } from "./refs.js";
import { assertStorageKey, type MediaStorage, type StoredFile } from "./storage.js";
import type { MediaRef } from "./types.js";

export interface MediaItem extends MediaRef {
  filename: string;
  /** Grösse des Originals in Bytes. */
  size: number;
  folderId: string | null;
  authorId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface MediaFolder {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: Date;
}

export type MediaUsagePlace = "current" | "draft" | "versions";

export interface MediaUsage {
  /** Slug des Inhaltstyps oder Einzeleintrags. */
  entity: string;
  kind: "collection" | "global";
  entryId: string;
  title: string | null;
  /** `current`: gespeicherter bzw. veröffentlichter Stand, `draft`: offener Entwurf, `versions`: frühere Versionen. */
  places: MediaUsagePlace[];
}

export interface UploadArgs {
  file: Uint8Array;
  filename: string;
  alt: string;
  folderId?: string | null;
  focalPoint?: { x: number; y: number };
}

export interface MediaUpdateArgs {
  alt?: string;
  filename?: string;
  folderId?: string | null;
  focalPoint?: { x: number; y: number };
}

export interface MediaFindOptions {
  /** `null`: nur Medien ohne Ordner; ohne Angabe: alle. */
  folderId?: string | null;
  /** Suche in Dateiname und Alternativtext. */
  search?: string;
  limit?: number;
  page?: number;
}

export interface MediaList {
  docs: MediaItem[];
  totalDocs: number;
  limit: number;
  page: number;
  totalPages: number;
}

export interface MediaApi {
  upload(args: UploadArgs): Promise<MediaItem>;
  find(options?: MediaFindOptions): Promise<MediaList>;
  findById(id: string): Promise<MediaItem | null>;
  update(id: string, args: MediaUpdateArgs): Promise<MediaItem>;
  /** Löscht das Bild überall: Einträge, Entwürfe, Versionen und Speicher. */
  delete(id: string): Promise<void>;
  usage(id: string): Promise<MediaUsage[]>;
  folders(): Promise<MediaFolder[]>;
  createFolder(name: string, parentId?: string | null): Promise<MediaFolder>;
  renameFolder(id: string, name: string): Promise<MediaFolder>;
  /** Unterordner werden mitgelöscht; Bilder darin landen ohne Ordner. */
  deleteFolder(id: string): Promise<void>;
}

export interface MediaServiceOptions {
  db: Database;
  tables: Tables;
  config: CmsConfig;
  storage: MediaStorage | undefined;
  /** Pfad, unter dem die Dateien ausgeliefert werden, z. B. `/api/v1/files`. */
  publicPath: string;
  /** Höchstgrösse einer hochgeladenen Datei. */
  maxUploadBytes: number;
}

type MediaActor = { kind: "system" } | { kind: "user"; user: AuthUser | null };

const ALT_MAX = 500;
const FILENAME_MAX = 255;
const MAX_LIMIT = 200;

interface StoredVariant extends ProcessedVariant {
  key: string;
}

export class MediaService {
  private readonly media;
  private readonly folders;

  constructor(private readonly options: MediaServiceOptions) {
    this.media = options.tables.get(MEDIA_TABLE);
    this.folders = options.tables.get(MEDIA_FOLDERS_TABLE);
  }

  get configured(): boolean {
    return this.options.storage !== undefined;
  }

  as(actor: MediaActor): MediaApi {
    return new ScopedMedia(this, actor);
  }

  can(actor: MediaActor, action: keyof MediaAccess): boolean {
    return actor.kind === "system" || this.options.config.media.access[action]({ user: actor.user });
  }

  require(actor: MediaActor, action: keyof MediaAccess): void {
    if (!this.can(actor, action)) {
      const labels = { read: "Lesen", create: "Hochladen", update: "Ändern", delete: "Löschen" } as const;
      throw new ForbiddenError(`Keine Berechtigung: ${labels[action]} in der Mediathek.`);
    }
  }

  private storage(): MediaStorage {
    if (!this.options.storage) {
      throw new CmsError("Kein Medienspeicher eingerichtet (Option «media.storage» von createCms).");
    }
    return this.options.storage;
  }

  url(key: string): string {
    return `${this.options.publicPath.replace(/\/+$/, "")}/${key}`;
  }

  toItem(row: Row): MediaItem {
    const variants = (row.variants as StoredVariant[] | null) ?? [];
    return {
      id: row.id as string,
      url: this.url(row.storage_key as string),
      alt: row.alt as string,
      width: row.width as number,
      height: row.height as number,
      mimeType: row.mime_type as string,
      focalPoint: { x: row.focal_x as number, y: row.focal_y as number },
      sources: variants
        .map((variant) => ({ format: variant.format, width: variant.width, height: variant.height, url: this.url(variant.key) }))
        .sort((a, b) => a.width - b.width),
      filename: row.filename as string,
      size: row.size as number,
      folderId: (row.folder_id as string | null) ?? null,
      authorId: (row.author_id as string | null) ?? null,
      createdAt: row.created_at as Date,
      updatedAt: row.updated_at as Date,
    };
  }

  /** Bilder für gelesene Einträge (ohne Verwaltungsangaben). */
  async refs(executor: Executor, ids: readonly string[]): Promise<Map<string, MediaRef>> {
    const unique = [...new Set(ids.filter(isUuid))];
    if (unique.length === 0) {
      return new Map();
    }
    const rows = (await executor.select().from(this.media.table).where(inArray(column(this.media, "id"), unique))) as Row[];
    return new Map(
      rows.map((row) => {
        const { filename: _f, size: _s, folderId: _fo, authorId: _a, createdAt: _c, updatedAt: _u, ...ref } = this.toItem(row);
        return [ref.id, ref];
      }),
    );
  }

  /** Ersetzt Bild-IDs in gelesenen Daten durch Bildangaben; gelöschte Bilder werden `null`. */
  async resolve<D extends Record<string, unknown>>(executor: Executor, fields: Fields, docs: D[]): Promise<D[]> {
    if (docs.length === 0 || !hasImageFields(fields)) {
      return docs;
    }
    const ids: string[] = [];
    for (const doc of docs) {
      mapImages(fields, doc, (value) => {
        const id = imageId(value);
        if (id) {
          ids.push(id);
        }
        return value;
      });
    }
    const refs = await this.refs(executor, ids);
    return docs.map((doc) => mapImages(fields, doc, (value) => refs.get(imageId(value) ?? "") ?? null) as D);
  }

  async getFile(key: string): Promise<StoredFile | null> {
    const [id] = key.split("/");
    if (!id || !isUuid(id)) {
      return null;
    }
    assertStorageKey(key);
    return this.storage().get(key);
  }

  // --- Schreiben -------------------------------------------------------------------

  async upload(actor: MediaActor, args: UploadArgs): Promise<MediaItem> {
    this.require(actor, "create");
    const issues = [];
    const alt = args.alt.trim();
    if (alt.length === 0) {
      issues.push({ path: "alt", message: "Beschreibe das Bild für Menschen, die es nicht sehen (Alternativtext)." });
    } else if (alt.length > ALT_MAX) {
      issues.push({ path: "alt", message: `Höchstens ${String(ALT_MAX)} Zeichen` });
    }
    if (args.file.byteLength === 0) {
      issues.push({ path: "file", message: "Die Datei ist leer." });
    } else if (args.file.byteLength > this.options.maxUploadBytes) {
      issues.push({ path: "file", message: `Die Datei ist zu gross (höchstens ${String(Math.round(this.options.maxUploadBytes / 1024 / 1024))} MB).` });
    }
    const focal = checkFocal(args.focalPoint, issues);
    if (issues.length > 0) {
      throw new ValidationError(issues);
    }
    const folderId = await this.checkFolder(args.folderId ?? null);
    const storage = this.storage();
    const image = await processImage(args.file);
    const id = uuidv7();
    const keys: string[] = [];
    try {
      for (const file of image.files) {
        const key = `${id}/${file.name}`;
        await storage.put(key, file.body, file.contentType);
        keys.push(key);
      }
      await this.options.db.insert(this.media.table).values({
        id,
        filename: cleanFilename(args.filename),
        mime_type: image.mimeType,
        size: image.original.body.byteLength,
        width: image.width,
        height: image.height,
        alt,
        focal_x: focal.x,
        focal_y: focal.y,
        folder_id: folderId,
        storage_key: `${id}/${image.original.name}`,
        variants: image.variants.map((variant) => ({ ...variant, key: `${id}/${variant.name}` })),
        author_id: actor.kind === "user" ? (actor.user?.id ?? null) : null,
      });
    } catch (error) {
      await storage.delete(keys).catch(() => undefined);
      throw error;
    }
    return this.mustFind(id);
  }

  async find(actor: MediaActor, options: MediaFindOptions = {}): Promise<MediaList> {
    this.require(actor, "read");
    const limit = options.limit ?? 40;
    const page = options.page ?? 1;
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
      throw new ValidationError([{ path: "limit", message: `Erwartet eine ganze Zahl von 1 bis ${String(MAX_LIMIT)}` }]);
    }
    if (!Number.isInteger(page) || page < 1) {
      throw new ValidationError([{ path: "page", message: "Erwartet eine ganze Zahl ab 1" }]);
    }
    const conditions: SQL[] = [];
    if (options.folderId === null) {
      conditions.push(isNull(column(this.media, "folder_id")));
    } else if (options.folderId !== undefined) {
      if (!isUuid(options.folderId)) {
        throw new ValidationError([{ path: "folderId", message: "Unbekannter Ordner" }]);
      }
      conditions.push(eq(column(this.media, "folder_id"), options.folderId));
    }
    const search = options.search?.trim();
    if (search) {
      const pattern = `%${search.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
      const match = or(ilike(column(this.media, "filename"), pattern), ilike(column(this.media, "alt"), pattern));
      if (match) {
        conditions.push(match);
      }
    }
    const where = conditions.length > 0 ? and(...conditions) : undefined;
    const rows = (await this.options.db
      .select()
      .from(this.media.table)
      .where(where)
      .orderBy(desc(column(this.media, "created_at")), desc(column(this.media, "id")))
      .limit(limit)
      .offset((page - 1) * limit)) as Row[];
    const [total] = await this.options.db.select({ value: count() }).from(this.media.table).where(where);
    const totalDocs = total?.value ?? 0;
    return { docs: rows.map((row) => this.toItem(row)), totalDocs, limit, page, totalPages: Math.max(1, Math.ceil(totalDocs / limit)) };
  }

  async findById(actor: MediaActor, id: string): Promise<MediaItem | null> {
    this.require(actor, "read");
    return isUuid(id) ? this.findRow(id) : null;
  }

  private async findRow(id: string): Promise<MediaItem | null> {
    const [row] = (await this.options.db.select().from(this.media.table).where(eq(column(this.media, "id"), id))) as Row[];
    return row ? this.toItem(row) : null;
  }

  private async mustFind(id: string): Promise<MediaItem> {
    const item = isUuid(id) ? await this.findRow(id) : null;
    if (!item) {
      throw new NotFoundError("Bild nicht gefunden.");
    }
    return item;
  }

  async update(actor: MediaActor, id: string, args: MediaUpdateArgs): Promise<MediaItem> {
    this.require(actor, "update");
    await this.mustFind(id);
    const issues: { path: string; message: string }[] = [];
    const set: Row = { updated_at: new Date() };
    if (args.alt !== undefined) {
      const alt = args.alt.trim();
      if (alt.length === 0) {
        issues.push({ path: "alt", message: "Beschreibe das Bild für Menschen, die es nicht sehen (Alternativtext)." });
      } else if (alt.length > ALT_MAX) {
        issues.push({ path: "alt", message: `Höchstens ${String(ALT_MAX)} Zeichen` });
      }
      set.alt = alt;
    }
    if (args.filename !== undefined) {
      if (args.filename.trim().length === 0) {
        issues.push({ path: "filename", message: "Pflichtfeld" });
      }
      set.filename = cleanFilename(args.filename);
    }
    if (args.focalPoint !== undefined) {
      const focal = checkFocal(args.focalPoint, issues);
      set.focal_x = focal.x;
      set.focal_y = focal.y;
    }
    if (issues.length > 0) {
      throw new ValidationError(issues);
    }
    if (args.folderId !== undefined) {
      set.folder_id = await this.checkFolder(args.folderId);
    }
    await this.options.db.update(this.media.table).set(set).where(eq(column(this.media, "id"), id));
    return this.mustFind(id);
  }

  async delete(actor: MediaActor, id: string): Promise<void> {
    this.require(actor, "delete");
    await this.mustFind(id);
    await this.purge([id]);
  }

  /** Löscht Bilder ohne Rechteprüfung, samt Dateien. */
  async purge(ids: readonly string[]): Promise<void> {
    const keys = await this.options.db.transaction((tx) => this.purgeRows(tx, ids));
    // Dateien erst nach der Datenbank löschen: Scheitert die Transaktion, bleibt alles erhalten.
    await this.deleteFiles(keys);
  }

  async deleteFiles(keys: readonly string[]): Promise<void> {
    if (keys.length > 0) {
      await this.storage().delete(keys);
    }
  }

  /**
   * Entfernt Bilder in einer laufenden Transaktion und liefert die Speicherschlüssel;
   * die Dateien löscht `deleteFiles` nach dem Abschluss der Transaktion.
   */
  async purgeRows(tx: Executor, ids: readonly string[]): Promise<string[]> {
    const unique = [...new Set(ids.filter(isUuid))];
    if (unique.length === 0) {
      return [];
    }
    {
      const rows = (await tx
        .select({ key: column(this.media, "storage_key"), variants: column(this.media, "variants") })
        .from(this.media.table)
        .where(inArray(column(this.media, "id"), unique))) as { key: string; variants: StoredVariant[] }[];
      // Verweise in JSON-Spalten (Blöcke, Entwürfe, Versionen) entfernen; Bildspalten leert der Fremdschlüssel.
      for (const { table, columns } of this.jsonColumns()) {
        for (const name of columns) {
          for (const id of unique) {
            await tx.execute(sql`
              UPDATE ${sql.identifier(table)}
              SET ${sql.identifier(name)} = regexp_replace(${sql.identifier(name)}::text, ${`"${id}"`}, 'null', 'g')::jsonb
              WHERE ${sql.identifier(name)}::text LIKE ${`%${id}%`}`);
          }
        }
      }
      await tx.delete(this.media.table).where(inArray(column(this.media, "id"), unique));
      return rows.flatMap((row) => [row.key, ...row.variants.map((variant) => variant.key)]);
    }
  }

  private jsonColumns(): { table: string; columns: string[] }[] {
    return this.options.config.model.schema.tables
      .filter((table) => !table.name.startsWith(SYSTEM_TABLE_PREFIX))
      .map((table) => ({ table: table.name, columns: table.columns.filter((col) => col.type === "jsonb").map((col) => col.name) }))
      .filter((entry) => entry.columns.length > 0);
  }

  // --- Verwendung ------------------------------------------------------------------

  async usage(actor: MediaActor, id: string): Promise<MediaUsage[]> {
    this.require(actor, "read");
    await this.mustFind(id);
    const db = this.options.db;
    const pattern = `%${id}%`;
    const result: MediaUsage[] = [];
    for (const entity of this.options.config.model.entities.values()) {
      const places = new Map<string, Set<MediaUsagePlace>>();
      const add = (entryId: string, place: MediaUsagePlace) => {
        const set = places.get(entryId) ?? new Set();
        set.add(place);
        places.set(entryId, set);
      };
      for (const entryId of await this.findInPlan(entity.plan, [], id, pattern)) {
        add(entryId, "current");
      }
      const main = entity.plan.table;
      const drafts = (await db.execute(
        sql`SELECT id FROM ${sql.identifier(main)} WHERE draft::text LIKE ${pattern}`,
      )) as unknown as { rows: { id: string }[] };
      for (const row of drafts.rows) {
        add(row.id, "draft");
      }
      if (entity.plan.versionsTable) {
        const versions = (await db.execute(
          sql`SELECT DISTINCT parent_id FROM ${sql.identifier(entity.plan.versionsTable)} WHERE snapshot::text LIKE ${pattern}`,
        )) as unknown as { rows: { parent_id: string }[] };
        for (const row of versions.rows) {
          add(row.parent_id, "versions");
        }
      }
      if (places.size === 0) {
        continue;
      }
      const titles = await this.titles(entity.slug, [...places.keys()]);
      for (const [entryId, set] of places) {
        result.push({
          entity: entity.slug,
          kind: entity.kind,
          entryId,
          title: titles.get(entryId) ?? null,
          places: (["current", "draft", "versions"] as const).filter((place) => set.has(place)),
        });
      }
    }
    return result;
  }

  /** IDs der Haupteinträge, deren Tabellen (inkl. Sprachen und Listen) das Bild enthalten. */
  private async findInPlan(plan: TablePlan, ancestors: string[], id: string, pattern: string): Promise<string[]> {
    const db = this.options.db;
    const found = new Set<string>();
    const mainConditions: SQL[] = [];
    const localeConditions: SQL[] = [];
    const lists: TablePlan[] = [];
    const visit = (nodes: readonly StorageNode[]) => {
      for (const node of nodes) {
        if (node.kind === "group") {
          visit(node.children);
        } else if (node.kind === "list") {
          lists.push(node.table);
        } else if (node.kind === "column" && (node.field.type === "image" || node.field.type === "blocks")) {
          const condition =
            node.field.type === "image"
              ? sql`${sql.identifier(node.column)} = ${id}`
              : sql`${sql.identifier(node.column)}::text LIKE ${pattern}`;
          (node.localized ? localeConditions : mainConditions).push(condition);
        }
      }
    };
    visit(plan.nodes);
    const isRoot = ancestors.length === 0;
    const idColumn = isRoot ? "id" : "parent_id";
    if (mainConditions.length > 0) {
      const rows = (await db.execute(
        sql`SELECT ${sql.identifier(idColumn)} AS ref FROM ${sql.identifier(plan.table)} WHERE ${sql.join(mainConditions, sql` OR `)}`,
      )) as unknown as { rows: { ref: string }[] };
      for (const row of await this.toRoots(ancestors, rows.rows.map((r) => r.ref))) {
        found.add(row);
      }
    }
    if (plan.localesTable && localeConditions.length > 0) {
      const rows = (await db.execute(
        sql`SELECT DISTINCT parent_id AS ref FROM ${sql.identifier(plan.localesTable)} WHERE ${sql.join(localeConditions, sql` OR `)}`,
      )) as unknown as { rows: { ref: string }[] };
      for (const row of rows.rows) {
        found.add(row.ref);
      }
    }
    for (const list of lists) {
      for (const root of await this.findInPlan(list, [...ancestors, plan.table], id, pattern)) {
        found.add(root);
      }
    }
    return [...found];
  }

  /** Verfolgt `parent_id` über verschachtelte Listen bis zur Haupttabelle. */
  private async toRoots(ancestors: string[], ids: string[]): Promise<string[]> {
    let current = ids;
    // ancestors[0] ist die Haupttabelle; die gelieferten IDs gehören zur letzten Vorfahrentabelle.
    for (const table of ancestors.slice(1).reverse()) {
      if (current.length === 0) {
        break;
      }
      const rows = (await this.options.db.execute(
        sql`SELECT parent_id AS ref FROM ${sql.identifier(table)} WHERE id IN (${sql.join(
          current.map((value) => sql`${value}`),
          sql`, `,
        )})`,
      )) as unknown as { rows: { ref: string }[] };
      current = rows.rows.map((row) => row.ref);
    }
    return [...new Set(current)];
  }

  private async titles(slug: string, ids: string[]): Promise<Map<string, string>> {
    const collection = this.options.config.collections.find((candidate) => candidate.slug === slug);
    const entity = this.options.config.model.entities.get(slug);
    const titleField = collection ? titleFieldOf(collection) : undefined;
    const node = entity?.plan.nodes.find((candidate) => candidate.kind === "column" && candidate.name === titleField);
    if (!entity || node?.kind !== "column" || ids.length === 0) {
      return new Map();
    }
    const list = sql.join(
      ids.map((value) => sql`${value}`),
      sql`, `,
    );
    const defaultLocale = this.options.config.localization?.defaultLocale ?? "";
    const query =
      node.localized && entity.plan.localesTable
        ? sql`SELECT parent_id AS id, ${sql.identifier(node.column)} AS title FROM ${sql.identifier(entity.plan.localesTable)}
              WHERE parent_id IN (${list}) AND locale = ${defaultLocale}`
        : sql`SELECT id, ${sql.identifier(node.column)} AS title FROM ${sql.identifier(entity.plan.table)} WHERE id IN (${list})`;
    const rows = (await this.options.db.execute(query)) as unknown as { rows: { id: string; title: string | null }[] };
    return new Map(rows.rows.flatMap((row) => (row.title ? [[row.id, row.title] as const] : [])));
  }

  // --- Ordner ----------------------------------------------------------------------

  private toFolder(row: Row): MediaFolder {
    return {
      id: row.id as string,
      name: row.name as string,
      parentId: (row.parent_id as string | null) ?? null,
      createdAt: row.created_at as Date,
    };
  }

  private async checkFolder(folderId: string | null): Promise<string | null> {
    if (folderId === null) {
      return null;
    }
    const [row] = isUuid(folderId)
      ? ((await this.options.db.select().from(this.folders.table).where(eq(column(this.folders, "id"), folderId))) as Row[])
      : [];
    if (!row) {
      throw new ValidationError([{ path: "folderId", message: "Unbekannter Ordner" }]);
    }
    return folderId;
  }

  async listFolders(actor: MediaActor): Promise<MediaFolder[]> {
    this.require(actor, "read");
    const rows = (await this.options.db.select().from(this.folders.table).orderBy(column(this.folders, "name"))) as Row[];
    return rows.map((row) => this.toFolder(row));
  }

  async createFolder(actor: MediaActor, name: string, parentId: string | null): Promise<MediaFolder> {
    this.require(actor, "update");
    const clean = checkFolderName(name);
    const parent = await this.checkFolder(parentId);
    const id = uuidv7();
    await this.options.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${MEDIA_FOLDERS_TABLE}))`);
      await this.assertUniqueName(tx, clean, parent, undefined);
      await tx.insert(this.folders.table).values({ id, name: clean, parent_id: parent });
    });
    return this.mustFindFolder(id);
  }

  async renameFolder(actor: MediaActor, id: string, name: string): Promise<MediaFolder> {
    this.require(actor, "update");
    const folder = await this.mustFindFolder(id);
    const clean = checkFolderName(name);
    await this.options.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${MEDIA_FOLDERS_TABLE}))`);
      await this.assertUniqueName(tx, clean, folder.parentId, id);
      await tx.update(this.folders.table).set({ name: clean }).where(eq(column(this.folders, "id"), id));
    });
    return this.mustFindFolder(id);
  }

  async deleteFolder(actor: MediaActor, id: string): Promise<void> {
    this.require(actor, "update");
    await this.mustFindFolder(id);
    await this.options.db.delete(this.folders.table).where(eq(column(this.folders, "id"), id));
  }

  private async mustFindFolder(id: string): Promise<MediaFolder> {
    const [row] = isUuid(id)
      ? ((await this.options.db.select().from(this.folders.table).where(eq(column(this.folders, "id"), id))) as Row[])
      : [];
    if (!row) {
      throw new NotFoundError("Ordner nicht gefunden.");
    }
    return this.toFolder(row);
  }

  private async assertUniqueName(executor: Executor, name: string, parentId: string | null, except: string | undefined): Promise<void> {
    const rows = (await executor
      .select({ id: column(this.folders, "id") })
      .from(this.folders.table)
      .where(
        and(
          parentId === null ? isNull(column(this.folders, "parent_id")) : eq(column(this.folders, "parent_id"), parentId),
          sql`lower(${column(this.folders, "name")}) = lower(${name})`,
        ),
      )) as { id: string }[];
    if (rows.some((row) => row.id !== except)) {
      throw new ValidationError([{ path: "name", message: "Hier gibt es bereits einen Ordner mit diesem Namen" }]);
    }
  }
}

class ScopedMedia implements MediaApi {
  constructor(
    private readonly service: MediaService,
    private readonly actor: MediaActor,
  ) {}
  upload(args: UploadArgs) {
    return this.service.upload(this.actor, args);
  }
  find(options?: MediaFindOptions) {
    return this.service.find(this.actor, options);
  }
  findById(id: string) {
    return this.service.findById(this.actor, id);
  }
  update(id: string, args: MediaUpdateArgs) {
    return this.service.update(this.actor, id, args);
  }
  delete(id: string) {
    return this.service.delete(this.actor, id);
  }
  usage(id: string) {
    return this.service.usage(this.actor, id);
  }
  folders() {
    return this.service.listFolders(this.actor);
  }
  createFolder(name: string, parentId: string | null = null) {
    return this.service.createFolder(this.actor, name, parentId);
  }
  renameFolder(id: string, name: string) {
    return this.service.renameFolder(this.actor, id, name);
  }
  deleteFolder(id: string) {
    return this.service.deleteFolder(this.actor, id);
  }
}

function checkFocal(value: { x: number; y: number } | undefined, issues: { path: string; message: string }[]): { x: number; y: number } {
  if (value === undefined) {
    return { x: 0.5, y: 0.5 };
  }
  const valid = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1;
  if (!valid(value.x) || !valid(value.y)) {
    issues.push({ path: "focalPoint", message: "Fokuspunkt: x und y zwischen 0 und 1" });
    return { x: 0.5, y: 0.5 };
  }
  return { x: value.x, y: value.y };
}

function checkFolderName(name: string): string {
  const clean = name.trim();
  if (clean.length === 0) {
    throw new ValidationError([{ path: "name", message: "Pflichtfeld" }]);
  }
  if (clean.length > 100) {
    throw new ValidationError([{ path: "name", message: "Höchstens 100 Zeichen" }]);
  }
  return clean;
}

function cleanFilename(name: string): string {
  // Pfadangaben und Steuerzeichen entfernen; der Name dient nur der Anzeige.
  const base = name.split(/[\\/]/).pop() ?? name;
  // eslint-disable-next-line no-control-regex
  const clean = base.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return (clean || "bild").slice(0, FILENAME_MAX);
}

