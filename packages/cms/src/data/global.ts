import { eq, sql } from "drizzle-orm";
import type { Fields } from "../config/fields.js";
import { ForbiddenError, NotFoundError } from "../errors.js";
import { isUuid, uuidv7 } from "../uuid.js";
import { requireAccess, requireRead, SYSTEM_ACTOR, type Actor } from "./actor.js";
import { assertStatus, type EntityContext } from "./context.js";
import { column, type Executor, type Row } from "./executor.js";
import { assembleDocs, type LocaleContext } from "./read.js";
import {
  applySnapshot,
  assertVersion,
  listVersions,
  loadVersion,
  localeKey,
  publishedSystem,
  splitDraft,
  recordVersion,
  withLocale,
  workingData,
} from "./drafts.js";
import type { GlobalApi, GlobalDoc, GlobalGetOptions, GlobalUpdateArgs, Status, VersionInfo } from "./types.js";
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

  private empty(): AnyGlobal {
    return {
      status: "draft",
      createdAt: null,
      updatedAt: null,
      publishedAt: null,
      hasDraft: false,
      draftUpdatedAt: null,
      ...emptyData(this.ctx.entity.fields),
    };
  }

  private toDoc(row: Row, data: Data, publicView: boolean): AnyGlobal {
    return {
      status: row.status as Status,
      createdAt: row.created_at as Date,
      updatedAt: row.updated_at as Date,
      publishedAt: (row.published_at as Date | null | undefined) ?? null,
      hasDraft: publicView ? false : row.draft !== null && row.draft !== undefined,
      draftUpdatedAt: publicView ? null : ((row.draft_updated_at as Date | null | undefined) ?? null),
      ...data,
    };
  }

  private async row(executor: Executor, lock: boolean): Promise<Row | undefined> {
    const query = executor.select().from(this.main.table).limit(1);
    const rows = (lock ? await query.for("update") : await query) as Row[];
    return rows[0];
  }

  private async read(executor: Executor, locale: LocaleContext, publicView: boolean): Promise<AnyGlobal> {
    const row = await this.row(executor, false);
    if (!row) {
      return this.empty();
    }
    const assembled = await assembleDocs(executor, this.ctx.cms.tables, this.ctx.entity.plan, [row], locale);
    const [data] = await this.ctx.cms.media.resolve(executor, this.ctx.entity.fields, assembled);
    return this.toDoc(row, data ?? {}, publicView);
  }

  private async readWorking(executor: Executor, locale: string | undefined): Promise<AnyGlobal> {
    const row = await this.row(executor, false);
    if (!row) {
      return this.empty();
    }
    const { data } = await workingData(this.ctx, executor, row, locale);
    const [resolved] = await this.ctx.cms.media.resolve(executor, this.ctx.entity.fields, [data]);
    return this.toDoc(row, resolved ?? data, false);
  }

  async get(options: GlobalGetOptions = {}): Promise<AnyGlobal> {
    const publicView = requireRead(this.actor, this.ctx.entity) === "published";
    if (options.draft && !publicView) {
      return this.readWorking(this.ctx.cms.db, this.ctx.locale(options.locale));
    }
    const doc = await this.read(this.ctx.cms.db, this.ctx.localeContext(options.locale, options.fallback), publicView);
    if (publicView && doc.status !== "published") {
      // Besucher sehen einen nie veröffentlichten Einzeleintrag als leer.
      return this.empty();
    }
    return doc;
  }

  /**
   * Speichern. Ohne `status: "published"` wird nicht veröffentlicht: Ist der Einzeleintrag
   * bereits veröffentlicht, liegt die Änderung als Entwurf daneben.
   */
  async update(args: GlobalUpdateArgs<Fields>): Promise<AnyGlobal> {
    const locale = this.ctx.locale(args.locale);
    const defaultLocale = this.ctx.cms.localization?.defaultLocale;
    const plan = this.ctx.entity.plan;
    const fields = this.ctx.entity.fields;
    const key = localeKey(locale);
    const actorId = this.actorId();
    assertStatus(args.status);
    requireAccess(this.actor, this.ctx.entity, "update");
    const status: Status = this.ctx.entity.drafts ? (args.status ?? "draft") : "published";
    if (status === "published") {
      requireAccess(this.actor, this.ctx.entity, "publish");
    }
    try {
      await this.ctx.cms.db.transaction(async (tx) => {
        // Verhindert, dass zwei gleichzeitige erste Speicherungen zwei Zeilen anlegen wollen.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${plan.table}))`);
        const row = await this.row(tx, true);
        await assertVersion(this.ctx, tx, row, args.expectedUpdatedAt);
        const working = row ? await workingData(this.ctx, tx, row, locale) : { data: emptyData(fields), draft: undefined };
        const merged = mergeData(fields, working.data, args.data);
        const id = row ? (row.id as string) : uuidv7();

        if (status === "published") {
          let clean: Data;
          if (this.ctx.hasLocalizedFields && locale !== defaultLocale && row) {
            const fallbackBase = (await workingData(this.ctx, tx, row, defaultLocale)).data;
            const withFallback = { ...fallbackBase, ...Object.fromEntries(Object.entries(merged).filter(([, value]) => value !== null && !(Array.isArray(value) && value.length === 0))) };
            this.ctx.validate("publish", withFallback);
            clean = this.ctx.validate("draft", merged);
          } else {
            clean = this.ctx.validate("publish", merged);
          }
          if (row && working.draft) {
            // Nur diese Sprache geht live; Entwürfe anderer Sprachen bleiben liegen.
            const { publish, remaining } = splitDraft(withLocale(this.ctx, working.draft, key, clean), key);
            await applySnapshot(this.ctx, tx, id, publish, publishedSystem(remaining));
          } else {
            await writeDoc(tx, this.ctx.cms.tables, plan, id, clean, {
              mode: row ? "update" : "insert",
              system: publishedSystem(),
              locale,
              touched: row?.status === "draft" ? new Set(Object.keys(args.data)) : "all",
            });
          }
          await recordVersion(this.ctx, tx, id, actorId);
          return;
        }

        const clean = this.ctx.validate("draft", merged);
        if (row?.status === "published") {
          await tx
            .update(this.main.table)
            .set({ draft: withLocale(this.ctx, working.draft, key, clean), draft_updated_at: new Date(), draft_author_id: actorId, updated_at: new Date() })
            .where(eq(column(this.main, "id"), id));
          return;
        }
        await writeDoc(tx, this.ctx.cms.tables, plan, id, clean, {
          mode: row ? "update" : "insert",
          system: { status: "draft", updated_at: new Date() },
          locale,
          touched: row ? new Set(Object.keys(args.data)) : "all",
        });
      });
    } catch (error) {
      throw this.ctx.translateError(error);
    }
    return this.readWorking(this.ctx.cms.db, locale);
  }

  private actorId(): string | null {
    return this.actor.kind === "user" ? (this.actor.user?.id ?? null) : null;
  }

  async discardDraft(): Promise<AnyGlobal> {
    requireAccess(this.actor, this.ctx.entity, "update");
    await this.ctx.cms.db
      .update(this.main.table)
      .set({ draft: null, draft_updated_at: null, draft_author_id: null, updated_at: new Date() });
    return this.readWorking(this.ctx.cms.db, this.ctx.locale(undefined));
  }

  async versions(): Promise<VersionInfo[]> {
    if (requireRead(this.actor, this.ctx.entity) !== true) {
      throw new ForbiddenError(`Keine Berechtigung: Versionen von «${this.ctx.entity.slug}».`);
    }
    const row = await this.row(this.ctx.cms.db, false);
    return row ? listVersions(this.ctx, this.ctx.cms.db, row.id as string) : [];
  }

  async restoreVersion(versionId: string): Promise<AnyGlobal> {
    requireAccess(this.actor, this.ctx.entity, "update");
    if (!isUuid(versionId)) {
      throw new NotFoundError("Version nicht gefunden.");
    }
    await this.ctx.cms.db.transaction(async (tx) => {
      const row = await this.row(tx, true);
      const snapshot = row ? await loadVersion(this.ctx, tx, row.id as string, versionId) : undefined;
      if (!row || !snapshot) {
        throw new NotFoundError("Version nicht gefunden.");
      }
      if (row.status === "published") {
        await tx
          .update(this.main.table)
          .set({ draft: snapshot, draft_updated_at: new Date(), draft_author_id: this.actorId(), updated_at: new Date() })
          .where(eq(column(this.main, "id"), row.id as string));
      } else {
        await applySnapshot(this.ctx, tx, row.id as string, snapshot, { updated_at: new Date() });
      }
    });
    return this.readWorking(this.ctx.cms.db, this.ctx.locale(undefined));
  }
}
