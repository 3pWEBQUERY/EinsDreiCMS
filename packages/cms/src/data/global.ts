import { sql } from "drizzle-orm";
import type { Fields } from "../config/fields.js";
import { uuidv7 } from "../uuid.js";
import { requireAccess, requireRead, SYSTEM_ACTOR, type Actor } from "./actor.js";
import { assertStatus, type EntityContext } from "./context.js";
import type { Executor, Row } from "./executor.js";
import { assembleDocs, type LocaleContext } from "./read.js";
import type { GlobalApi, GlobalDoc, GlobalUpdateArgs, LocaleOptions, Status } from "./types.js";
import { emptyData, mergeData, type Data } from "./values.js";
import { writeDoc } from "./write.js";

type AnyGlobal = GlobalDoc<Fields>;

export class GlobalStore implements GlobalApi<Fields> {
  constructor(
    private readonly ctx: EntityContext,
    private readonly actor: Actor = SYSTEM_ACTOR,
  ) {}

  private get main() {
    return this.ctx.cms.tables.get(this.ctx.entity.plan.table);
  }

  private async read(executor: Executor, locale: LocaleContext, lock: boolean): Promise<{ row: Row | undefined; doc: AnyGlobal }> {
    const query = executor.select().from(this.main.table).limit(1);
    const rows = (lock ? await query.for("update") : await query) as Row[];
    const row = rows[0];
    if (!row) {
      return {
        row: undefined,
        doc: { status: "draft", createdAt: null, updatedAt: null, ...emptyData(this.ctx.entity.fields) },
      };
    }
    const [data] = await assembleDocs(executor, this.ctx.cms.tables, this.ctx.entity.plan, [row], locale);
    return {
      row,
      doc: {
        status: row.status as Status,
        createdAt: row.created_at as Date,
        updatedAt: row.updated_at as Date,
        ...data,
      },
    };
  }

  async get(options: LocaleOptions = {}): Promise<AnyGlobal> {
    const publicView = requireRead(this.actor, this.ctx.entity) === "published";
    const { doc } = await this.read(this.ctx.cms.db, this.ctx.localeContext(options.locale, options.fallback), false);
    if (publicView && doc.status !== "published") {
      // Besucher sehen einen nie veröffentlichten Einzeleintrag als leer.
      return { status: "draft", createdAt: null, updatedAt: null, ...emptyData(this.ctx.entity.fields) };
    }
    return doc;
  }

  async update(args: GlobalUpdateArgs<Fields>): Promise<AnyGlobal> {
    const locale = this.ctx.locale(args.locale);
    const defaultLocale = this.ctx.cms.localization?.defaultLocale;
    const plan = this.ctx.entity.plan;
    const fields = this.ctx.entity.fields;
    assertStatus(args.status);
    requireAccess(this.actor, this.ctx.entity, "update");
    try {
      await this.ctx.cms.db.transaction(async (tx) => {
        // Verhindert, dass zwei gleichzeitige erste Speicherungen zwei Zeilen anlegen wollen.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${plan.table}))`);
        const { row, doc } = await this.read(tx, { locale, fallback: undefined }, true);
        const current = row ? doc : undefined;
        const base = current ? stripSystem(current) : emptyData(fields);
        const merged = mergeData(fields, base, args.data);
        const status: Status = this.ctx.entity.drafts ? (args.status ?? (current?.status ?? "draft")) : "published";
        if (status === "published" || current?.status === "published") {
          requireAccess(this.actor, this.ctx.entity, "publish");
        }
        let clean: Data;
        if (status === "published" && this.ctx.hasLocalizedFields && locale !== defaultLocale && row) {
          const fallback = await this.read(tx, { locale, fallback: defaultLocale }, false);
          this.ctx.validate("publish", mergeData(fields, stripSystem(fallback.doc), args.data));
          clean = this.ctx.validate("draft", merged);
        } else {
          clean = this.ctx.validate(status === "published" ? "publish" : "draft", merged);
        }
        await writeDoc(tx, this.ctx.cms.tables, plan, row ? (row.id as string) : uuidv7(), clean, {
          mode: row ? "update" : "insert",
          system: { status, updated_at: new Date() },
          locale,
          touched: row ? new Set(Object.keys(args.data)) : "all",
        });
      });
    } catch (error) {
      throw this.ctx.translateError(error);
    }
    const { doc } = await this.read(this.ctx.cms.db, { locale, fallback: undefined }, false);
    return doc;
  }
}

function stripSystem(doc: AnyGlobal): Data {
  const { status: _status, createdAt: _createdAt, updatedAt: _updatedAt, ...data } = doc;
  return data;
}
