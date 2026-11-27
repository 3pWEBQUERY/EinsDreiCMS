import { and, eq, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import type { Fields } from "../config/fields.js";
import { ForbiddenError, NotFoundError, StateError, ValidationError } from "../errors.js";
import { isUuid, uuidv7 } from "../uuid.js";
import { requireAccess, requireRead, SYSTEM_ACTOR, type Actor } from "./actor.js";
import { assertStatus, type EntityContext } from "./context.js";
import { column, type Executor, type Row } from "./executor.js";
import { QueryBuilder } from "./query.js";
import { assembleDocs, type LocaleContext } from "./read.js";
import type {
  CollectionApi,
  CountOptions,
  CreateArgs,
  Doc,
  FindByIdOptions,
  FindOptions,
  PaginatedDocs,
  Status,
  UpdateArgs,
} from "./types.js";
import { emptyData, mergeData, type Data } from "./values.js";
import { writeDoc } from "./write.js";
import {
  applySnapshot,
  assertVersion,
  listVersions,
  loadVersion,
  localeKey,
  ownedMediaIds,
  parseSnapshot,
  publishedSystem,
  splitDraft,
  recordVersion,
  withLocale,
  workingData,
  type VersionRecord,
} from "./drafts.js";

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 500;

type AnyDoc = Doc<Fields>;

export class CollectionStore implements CollectionApi<Fields> {
  constructor(
    private readonly ctx: EntityContext,
    private readonly actor: Actor = SYSTEM_ACTOR,
  ) {}

  private get main() {
    return this.ctx.cms.tables.get(this.ctx.entity.plan.table);
  }

  private toDoc(row: Row, data: Data, publicView = false): AnyDoc {
    return {
      id: row.id,
      status: row.status,
      // Besucher sehen nicht, wer einen Eintrag angelegt hat.
      authorId: publicView ? null : (row.author_id ?? null),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      deletedAt: row.deleted_at ?? null,
      publishedAt: row.published_at ?? null,
      // Besucher erfahren nicht, ob ein Entwurf existiert.
      hasDraft: publicView ? false : row.draft !== null && row.draft !== undefined,
      draftUpdatedAt: publicView ? null : (row.draft_updated_at ?? null),
      ...data,
    } as AnyDoc;
  }

  private async load(executor: Executor, rows: Row[], locale: LocaleContext, publicView = false): Promise<AnyDoc[]> {
    const assembled = await assembleDocs(executor, this.ctx.cms.tables, this.ctx.entity.plan, rows, locale);
    const data = await this.ctx.cms.media.resolve(executor, this.ctx.entity.fields, assembled);
    return rows.map((row, index) => this.toDoc(row, data[index] ?? {}, publicView));
  }

  private filters(options: { trash?: string | undefined; status?: Status | undefined }): SQL[] {
    const main = this.main;
    const result: SQL[] = [];
    const trash = options.trash ?? "exclude";
    if (trash === "exclude") {
      result.push(isNull(column(main, "deleted_at")));
    } else if (trash === "only") {
      result.push(isNotNull(column(main, "deleted_at")));
    } else if (trash !== "include") {
      throw new ValidationError([{ path: "trash", message: "Erwartet «exclude», «include» oder «only»" }]);
    }
    assertStatus(options.status);
    if (options.status !== undefined) {
      result.push(eq(column(main, "status"), options.status));
    }
    return result;
  }

  async find(requested: FindOptions<Fields> = {}): Promise<PaginatedDocs<AnyDoc>> {
    const publicView = requireRead(this.actor, this.ctx.entity) === "published";
    const options = publicView ? this.publicOptions(requested) : requested;
    const locale = this.ctx.localeContext(options.locale, options.fallback);
    const pagination = options.pagination ?? true;
    const limit = options.limit ?? DEFAULT_LIMIT;
    const page = options.page ?? 1;
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
      throw new ValidationError([{ path: "limit", message: `Erwartet eine ganze Zahl von 1 bis ${MAX_LIMIT}` }]);
    }
    if (!Number.isInteger(page) || page < 1) {
      throw new ValidationError([{ path: "page", message: "Erwartet eine ganze Zahl ab 1" }]);
    }

    const query = new QueryBuilder(this.ctx.entity.plan, this.main, this.ctx.cms.tables, {
      where: options.where,
      sort: options.sort,
      ...locale,
    });
    const where = and(...this.filters(options), ...[query.where()].filter((part): part is SQL => part !== undefined));
    const orderBy = query.orderBy();
    const joins = query.joins();

    const db = this.ctx.cms.db;
    let select = db.select(this.main.columns).from(this.main.table).$dynamic();
    let countSelect = db
      .select({ count: sql<number>`count(*)::int` })
      .from(this.main.table)
      .$dynamic();
    for (const join of joins) {
      select = select.leftJoin(join.table, join.on);
      countSelect = countSelect.leftJoin(join.table, join.on);
    }
    select = select.where(where).orderBy(...orderBy);
    if (pagination) {
      select = select.limit(limit).offset((page - 1) * limit);
    }
    const rows = (await select) as Row[];
    const docs = await this.load(db, rows, locale, publicView);

    const totalDocs = pagination ? ((await countSelect.where(where))[0]?.count ?? 0) : docs.length;
    const effectiveLimit = pagination ? limit : Math.max(totalDocs, 1);
    const totalPages = pagination ? Math.max(1, Math.ceil(totalDocs / limit)) : 1;
    const currentPage = pagination ? page : 1;
    return {
      docs,
      totalDocs,
      limit: effectiveLimit,
      page: currentPage,
      totalPages,
      hasPrevPage: currentPage > 1,
      hasNextPage: currentPage < totalPages,
    };
  }

  /** Wer nur Veröffentlichtes lesen darf, sieht weder Entwürfe noch den Papierkorb. */
  private publicOptions<O extends { trash?: string | undefined; status?: Status | undefined }>(options: O): O {
    if ((options.trash ?? "exclude") !== "exclude") {
      throw new ForbiddenError(`Keine Berechtigung: Papierkorb in «${this.ctx.entity.slug}».`);
    }
    if (options.status === "draft") {
      throw new ForbiddenError(`Keine Berechtigung: Entwürfe in «${this.ctx.entity.slug}».`);
    }
    return { ...options, trash: "exclude", status: "published" };
  }

  async count(options: CountOptions<Fields> = {}): Promise<number> {
    const result = await this.find({ ...options, limit: 1 });
    return result.totalDocs;
  }

  async findById(id: string, options: FindByIdOptions = {}): Promise<AnyDoc | null> {
    const publicView = requireRead(this.actor, this.ctx.entity) === "published";
    const locale = this.ctx.localeContext(options.locale, options.fallback);
    if (!isUuid(id)) {
      return null;
    }
    if (options.draft && !publicView) {
      return this.findWorking(this.ctx.cms.db, id, locale.locale, options.includeTrash ?? false);
    }
    const doc = await this.findRow(this.ctx.cms.db, id, locale, !publicView && (options.includeTrash ?? false), publicView);
    return publicView && doc?.status !== "published" ? null : doc;
  }

  /** Arbeitsstand für die Bearbeitung: Entwurf, falls vorhanden, sonst der gespeicherte Stand. */
  private async findWorking(executor: Executor, id: string, locale: string | undefined, includeTrash: boolean): Promise<AnyDoc | null> {
    const main = this.main;
    const conditions: SQL[] = [eq(column(main, "id"), id)];
    if (!includeTrash) {
      conditions.push(isNull(column(main, "deleted_at")));
    }
    const [row] = (await executor.select().from(main.table).where(and(...conditions))) as Row[];
    if (!row) {
      return null;
    }
    const { data } = await workingData(this.ctx, executor, row, locale);
    const [resolved] = await this.ctx.cms.media.resolve(executor, this.ctx.entity.fields, [data]);
    return this.toDoc(row, resolved ?? data);
  }

  private async findRow(
    executor: Executor,
    id: string,
    locale: LocaleContext,
    includeTrash: boolean,
    publicView = false,
  ): Promise<AnyDoc | null> {
    const main = this.main;
    const conditions: SQL[] = [eq(column(main, "id"), id)];
    if (!includeTrash) {
      conditions.push(isNull(column(main, "deleted_at")));
    }
    const rows = (await executor.select().from(main.table).where(and(...conditions))) as Row[];
    const [doc] = await this.load(executor, rows, locale, publicView);
    return doc ?? null;
  }

  private resolveStatus(requested: Status | undefined, current: Status | undefined): Status {
    const drafts = this.ctx.entity.drafts;
    assertStatus(requested);
    if (!drafts) {
      if (requested === "draft") {
        throw new ValidationError([{ path: "status", message: "Dieser Inhaltstyp hat keine Entwürfe" }]);
      }
      return "published";
    }
    return requested ?? current ?? "draft";
  }

  async create(args: CreateArgs<Fields>): Promise<AnyDoc> {
    requireAccess(this.actor, this.ctx.entity, "create");
    const locale = this.ctx.locale(args.locale);
    const status = this.resolveStatus(args.status, undefined);
    if (status === "published") {
      requireAccess(this.actor, this.ctx.entity, "publish");
    }
    if (args.authorId !== undefined && !isUuid(args.authorId)) {
      throw new ValidationError([{ path: "authorId", message: "Ungültige ID" }]);
    }
    // Im Namen eines Benutzers ist er selbst der Autor; nur das System darf ihn frei setzen.
    const authorId = this.actor.kind === "user" ? (this.actor.user?.id ?? null) : (args.authorId ?? null);
    const fields = this.ctx.entity.fields;
    const merged = mergeData(fields, emptyData(fields), args.data);
    const clean = this.ctx.validate(status === "published" ? "publish" : "draft", merged);
    const id = uuidv7();
    try {
      await this.ctx.cms.db.transaction(async (tx) => {
        await writeDoc(tx, this.ctx.cms.tables, this.ctx.entity.plan, id, clean, {
          mode: "insert",
          system: status === "published" ? { ...publishedSystem(), author_id: authorId } : { status, author_id: authorId },
          locale,
          touched: "all",
        });
        if (status === "published") {
          await recordVersion(this.ctx, tx, id, authorId);
        }
      });
    } catch (error) {
      throw this.ctx.translateError(error);
    }
    return this.mustFind(id, locale);
  }

  /**
   * Ändern. Ohne `status: "published"` wird gespeichert, ohne zu veröffentlichen:
   * bei einem veröffentlichten Eintrag als Entwurf daneben, sonst direkt.
   * Mit `status: "published"` wird veröffentlicht (Recht «Veröffentlichen») und eine Version angelegt.
   */
  async update(args: UpdateArgs<Fields>): Promise<AnyDoc> {
    requireAccess(this.actor, this.ctx.entity, "update");
    const locale = this.ctx.locale(args.locale);
    if (!isUuid(args.id)) {
      throw new NotFoundError(`Eintrag «${args.id}» nicht gefunden.`);
    }
    const plan = this.ctx.entity.plan;
    const fields = this.ctx.entity.fields;
    const defaultLocale = this.ctx.cms.localization?.defaultLocale;
    const key = localeKey(locale);
    const actorId = this.actor.kind === "user" ? (this.actor.user?.id ?? null) : null;
    try {
      await this.ctx.cms.db.transaction(async (tx) => {
        const row = await this.lockRow(tx, args.id);
        await assertVersion(this.ctx, tx, row, args.expectedUpdatedAt);
        // Speichern ohne Angabe veröffentlicht nie; bei veröffentlichten Einträgen entsteht ein Entwurf.
        const status = this.resolveStatus(args.status, "draft");
        const { data: base, draft } = await workingData(this.ctx, tx, row, locale);
        const merged = mergeData(fields, base, args.data);

        if (status === "published") {
          requireAccess(this.actor, this.ctx.entity, "publish");
          let clean: Data;
          if (this.ctx.hasLocalizedFields && locale !== defaultLocale) {
            // Pflichtfelder einer Übersetzung dürfen über die Standardsprache erfüllt sein.
            const fallbackBase = (await workingData(this.ctx, tx, row, defaultLocale)).data;
            const withFallback = { ...fallbackBase, ...Object.fromEntries(Object.entries(merged).filter(([, value]) => value !== null && !(Array.isArray(value) && value.length === 0))) };
            this.ctx.validate("publish", withFallback);
            clean = this.ctx.validate("draft", merged);
          } else {
            clean = this.ctx.validate("publish", merged);
          }
          if (draft) {
            // Nur diese Sprache geht live; Entwürfe anderer Sprachen bleiben liegen.
            const { publish, remaining } = splitDraft(withLocale(this.ctx, draft, key, clean), key);
            await applySnapshot(this.ctx, tx, args.id, publish, publishedSystem(remaining));
          } else {
            await writeDoc(tx, this.ctx.cms.tables, plan, args.id, clean, {
              mode: "update",
              system: publishedSystem(),
              locale,
              touched: row.status === "published" ? new Set(Object.keys(args.data)) : "all",
            });
          }
          await recordVersion(this.ctx, tx, args.id, actorId);
          return;
        }

        const clean = this.ctx.validate("draft", merged);
        if (row.status === "published") {
          // Veröffentlichter Stand bleibt sichtbar; die Änderung liegt als Entwurf daneben.
          await tx
            .update(this.main.table)
            .set({ draft: withLocale(this.ctx, draft, key, clean), draft_updated_at: new Date(), draft_author_id: actorId, updated_at: new Date() })
            .where(eq(column(this.main, "id"), args.id));
          return;
        }
        await writeDoc(tx, this.ctx.cms.tables, plan, args.id, clean, {
          mode: "update",
          system: { status: "draft", updated_at: new Date() },
          locale,
          touched: new Set(Object.keys(args.data)),
        });
      });
    } catch (error) {
      throw this.ctx.translateError(error);
    }
    const doc = await this.findWorking(this.ctx.cms.db, args.id, locale, true);
    if (!doc) {
      throw new NotFoundError(`Eintrag «${args.id}» nicht gefunden.`);
    }
    return doc;
  }

  private async lockRow(executor: Executor, id: string): Promise<Row> {
    const main = this.main;
    const rows = (await executor.select().from(main.table).where(eq(column(main, "id"), id)).for("update")) as Row[];
    const row = rows[0];
    if (row?.deleted_at !== null) {
      throw new NotFoundError(`Eintrag «${id}» nicht gefunden${row ? " (liegt im Papierkorb)" : ""}.`);
    }
    return row;
  }

  /** Nimmt einen Eintrag von der Website. Ein offener Entwurf wird zum Arbeitsstand. */
  async unpublish(id: string): Promise<AnyDoc> {
    requireAccess(this.actor, this.ctx.entity, "publish");
    if (!isUuid(id)) {
      throw new NotFoundError(`Eintrag «${id}» nicht gefunden.`);
    }
    if (!this.ctx.entity.drafts) {
      throw new StateError("Dieser Inhaltstyp hat keine Entwürfe; Einträge sind immer veröffentlicht.");
    }
    await this.ctx.cms.db.transaction(async (tx) => {
      const row = await this.lockRow(tx, id);
      if (row.status !== "published") {
        throw new StateError("Der Eintrag ist nicht veröffentlicht.");
      }
      const draft = parseSnapshot(row.draft, this.ctx.cms.localization?.defaultLocale);
      const system = { status: "draft", updated_at: new Date(), draft: null, draft_updated_at: null, draft_author_id: null };
      if (draft) {
        await applySnapshot(this.ctx, tx, id, draft, system);
      } else {
        await tx.update(this.main.table).set(system).where(eq(column(this.main, "id"), id));
      }
    });
    return this.mustFind(id, this.ctx.locale(undefined));
  }

  /** Verwirft den Entwurf eines veröffentlichten Eintrags. */
  async discardDraft(id: string): Promise<AnyDoc> {
    requireAccess(this.actor, this.ctx.entity, "update");
    if (!isUuid(id)) {
      throw new NotFoundError(`Eintrag «${id}» nicht gefunden.`);
    }
    await this.ctx.cms.db.transaction(async (tx) => {
      await this.lockRow(tx, id);
      await tx
        .update(this.main.table)
        .set({ draft: null, draft_updated_at: null, draft_author_id: null, updated_at: new Date() })
        .where(eq(column(this.main, "id"), id));
    });
    return this.mustFind(id, this.ctx.locale(undefined));
  }

  async versions(id: string): Promise<VersionRecord[]> {
    if (requireRead(this.actor, this.ctx.entity) !== true) {
      throw new ForbiddenError(`Keine Berechtigung: Versionen in «${this.ctx.entity.slug}».`);
    }
    return isUuid(id) ? listVersions(this.ctx, this.ctx.cms.db, id) : [];
  }

  /**
   * Holt eine frühere Version zurück – als Entwurf (bei veröffentlichten Einträgen)
   * oder direkt als Arbeitsstand. Sichtbar wird sie erst mit «Veröffentlichen».
   */
  async restoreVersion(id: string, versionId: string): Promise<AnyDoc> {
    requireAccess(this.actor, this.ctx.entity, "update");
    if (!isUuid(id) || !isUuid(versionId)) {
      throw new NotFoundError("Version nicht gefunden.");
    }
    const actorId = this.actor.kind === "user" ? (this.actor.user?.id ?? null) : null;
    await this.ctx.cms.db.transaction(async (tx) => {
      const row = await this.lockRow(tx, id);
      const snapshot = await loadVersion(this.ctx, tx, id, versionId);
      if (!snapshot) {
        throw new NotFoundError("Version nicht gefunden.");
      }
      if (row.status === "published") {
        await tx
          .update(this.main.table)
          .set({ draft: snapshot, draft_updated_at: new Date(), draft_author_id: actorId, updated_at: new Date() })
          .where(eq(column(this.main, "id"), id));
      } else {
        await applySnapshot(this.ctx, tx, id, snapshot, { updated_at: new Date() });
      }
    });
    const doc = await this.findWorking(this.ctx.cms.db, id, this.ctx.locale(undefined), false);
    if (!doc) {
      throw new NotFoundError(`Eintrag «${id}» nicht gefunden.`);
    }
    return doc;
  }

  /** Gespeicherter Stand der geschriebenen Sprache, ohne Rückfall. */
  private async mustFind(id: string, locale: string | undefined): Promise<AnyDoc> {
    const doc = await this.findRow(this.ctx.cms.db, id, { locale, fallback: undefined }, true);
    if (!doc) {
      throw new NotFoundError(`Eintrag «${id}» nicht gefunden.`);
    }
    return doc;
  }

  async delete(id: string): Promise<void> {
    requireAccess(this.actor, this.ctx.entity, "delete");
    const main = this.main;
    const changed = isUuid(id)
      ? await this.ctx.cms.db
          .update(main.table)
          .set({ deleted_at: new Date() })
          .where(and(eq(column(main, "id"), id), isNull(column(main, "deleted_at"))))
          .returning({ id: column(main, "id") })
      : [];
    if (changed.length === 0) {
      throw new NotFoundError(`Eintrag «${id}» nicht gefunden oder bereits im Papierkorb.`);
    }
  }

  async restore(id: string): Promise<AnyDoc> {
    requireAccess(this.actor, this.ctx.entity, "delete");
    const main = this.main;
    const changed = isUuid(id)
      ? await this.ctx.cms.db
          .update(main.table)
          .set({ deleted_at: null })
          .where(and(eq(column(main, "id"), id), isNotNull(column(main, "deleted_at"))))
          .returning({ id: column(main, "id") })
      : [];
    if (changed.length === 0) {
      throw new NotFoundError(`Eintrag «${id}» liegt nicht im Papierkorb.`);
    }
    return this.mustFind(id, this.ctx.locale(undefined));
  }

  async purge(id: string): Promise<void> {
    requireAccess(this.actor, this.ctx.entity, "delete");
    const main = this.main;
    if (!isUuid(id)) {
      throw new NotFoundError(`Eintrag «${id}» nicht gefunden.`);
    }
    const keys = await this.ctx.cms.db.transaction(async (tx) => {
      const [row] = (await tx.select().from(main.table).where(eq(column(main, "id"), id)).for("update")) as Row[];
      if (!row) {
        throw new NotFoundError(`Eintrag «${id}» nicht gefunden.`);
      }
      if (row.deleted_at === null) {
        throw new StateError(`Eintrag «${id}» muss zuerst in den Papierkorb gelegt werden.`);
      }
      // Bilder, die mit dem Eintrag verschwinden sollen (z. B. Fotos einer Person) – aus allen Ständen.
      const owned = await ownedMediaIds(this.ctx, tx, row);
      const mediaKeys = await this.ctx.cms.media.purgeRows(tx, owned);
      // Versionen, Übersetzungen, Listen und Verknüpfungen hängen mit ON DELETE CASCADE daran.
      await tx.delete(main.table).where(eq(column(main, "id"), id));
      return mediaKeys;
    });
    await this.ctx.cms.media.deleteFiles(keys);
  }

}
