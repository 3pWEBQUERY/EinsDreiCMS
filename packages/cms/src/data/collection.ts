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
      ...data,
    } as AnyDoc;
  }

  private async load(executor: Executor, rows: Row[], locale: LocaleContext, publicView = false): Promise<AnyDoc[]> {
    const data = await assembleDocs(executor, this.ctx.cms.tables, this.ctx.entity.plan, rows, locale);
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
    const doc = await this.findRow(this.ctx.cms.db, id, locale, !publicView && (options.includeTrash ?? false), publicView);
    return publicView && doc?.status !== "published" ? null : doc;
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
          system: { status, author_id: authorId },
          locale,
          touched: "all",
        });
      });
    } catch (error) {
      throw this.ctx.translateError(error);
    }
    return this.mustFind(id, locale);
  }

  async update(args: UpdateArgs<Fields>): Promise<AnyDoc> {
    requireAccess(this.actor, this.ctx.entity, "update");
    const locale = this.ctx.locale(args.locale);
    if (!isUuid(args.id)) {
      throw new NotFoundError(`Eintrag «${args.id}» nicht gefunden.`);
    }
    const plan = this.ctx.entity.plan;
    const fields = this.ctx.entity.fields;
    const defaultLocale = this.ctx.cms.localization?.defaultLocale;
    try {
      await this.ctx.cms.db.transaction(async (tx) => {
        const main = this.main;
        const rows = (await tx
          .select()
          .from(main.table)
          .where(eq(column(main, "id"), args.id))
          .for("update")) as Row[];
        const row = rows[0];
        if (row?.deleted_at !== null) {
          throw new NotFoundError(`Eintrag «${args.id}» nicht gefunden${row ? " (liegt im Papierkorb)" : ""}.`);
        }
        const [current] = await assembleDocs(tx, this.ctx.cms.tables, plan, [row], { locale, fallback: undefined });
        const merged = mergeData(fields, current ?? emptyData(fields), args.data);
        const status = this.resolveStatus(args.status, row.status as Status);
        // Wer einen veröffentlichten Eintrag ändert oder zurückzieht, ändert, was Besucher sehen.
        if (status === "published" || row.status === "published") {
          requireAccess(this.actor, this.ctx.entity, "publish");
        }
        let clean: Data;
        if (status === "published" && this.ctx.hasLocalizedFields && locale !== defaultLocale) {
          // Pflichtfelder einer Übersetzung dürfen über die Standardsprache erfüllt sein.
          const [withFallback] = await assembleDocs(tx, this.ctx.cms.tables, plan, [row], { locale, fallback: defaultLocale });
          this.ctx.validate("publish", mergeData(fields, withFallback ?? emptyData(fields), args.data));
          clean = this.ctx.validate("draft", merged);
        } else {
          clean = this.ctx.validate(status === "published" ? "publish" : "draft", merged);
        }
        await writeDoc(tx, this.ctx.cms.tables, plan, args.id, clean, {
          mode: "update",
          system: { status, updated_at: new Date() },
          locale,
          touched: new Set(Object.keys(args.data)),
        });
      });
    } catch (error) {
      throw this.ctx.translateError(error);
    }
    return this.mustFind(args.id, locale);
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
    const deleted = await this.ctx.cms.db
      .delete(main.table)
      .where(and(eq(column(main, "id"), id), isNotNull(column(main, "deleted_at"))))
      .returning({ id: column(main, "id") });
    if (deleted.length > 0) {
      return;
    }
    const exists = await this.ctx.cms.db
      .select({ id: column(main, "id") })
      .from(main.table)
      .where(eq(column(main, "id"), id));
    if (exists.length > 0) {
      throw new StateError(`Eintrag «${id}» muss zuerst in den Papierkorb gelegt werden.`);
    }
    throw new NotFoundError(`Eintrag «${id}» nicht gefunden.`);
  }
}
