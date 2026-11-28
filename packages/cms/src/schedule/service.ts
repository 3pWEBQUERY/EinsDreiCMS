/**
 * Geplantes Veröffentlichen: Ein Entwurf wird zu einem Zeitpunkt veröffentlicht – minutengenau
 * durch die laufende App (`startJobs`) oder durch `einsdrei publish:scheduled` (z. B. als Cron).
 * Planen und Aufheben dürfen nur Personen mit dem Recht «Veröffentlichen».
 */
import { sql } from "drizzle-orm";
import type pg from "pg";
import type { AuthUser } from "../auth/access.js";
import type { AuditLog } from "../audit/log.js";
import { isMissingTable } from "../audit/log.js";
import type { Database } from "../data/executor.js";
import { ForbiddenError, isCmsError, NotFoundError, StateError, ValidationError } from "../errors.js";
import { quoteIdent } from "../model/naming.js";
import { SCHEDULE_TABLE } from "../model/system.js";
import { isUuid, uuidv7 } from "../uuid.js";

const SCHEDULED = sql.raw(quoteIdent(SCHEDULE_TABLE));
/** Eigene Sperre, damit bei mehreren Prozessen genau einer veröffentlicht. */
const LOCK_KEY = 0x65_31_33_70; // "e13p"
/** Höchstens so weit in der Zukunft (Tippfehler im Jahr abfangen). */
const MAX_YEARS_AHEAD = 5;

export interface ScheduleTarget {
  /** Inhaltstyp oder Einzeleintrag. */
  slug: string;
  /** Eintrag; bei Einzeleinträgen leer. */
  id?: string | null | undefined;
  /** Sprache, die veröffentlicht wird (ohne Mehrsprachigkeit leer). */
  locale?: string | null | undefined;
}

export interface ScheduledPublication {
  id: string;
  kind: "collection" | "global";
  slug: string;
  entryId: string | null;
  locale: string | null;
  publishAt: Date;
  authorId: string | null;
  /** Fehlgeschlagen (z. B. Pflichtfeld leer); bleibt stehen, bis neu geplant oder aufgehoben wird. */
  error: string | null;
  failedAt: Date | null;
  createdAt: Date;
}

export interface ScheduleRunResult {
  published: number;
  failed: number;
}

interface Row extends Record<string, unknown> {
  id: string;
  kind: "collection" | "global";
  slug: string;
  entry_id: string;
  locale: string;
  publish_at: Date | string;
  author_id: string | null;
  error: string | null;
  failed_at: Date | string | null;
  created_at: Date | string;
}

export interface ScheduleServiceOptions {
  db: Database;
  pool: pg.Pool;
  audit: AuditLog;
  /** Art des Inhaltstyps (`undefined`, wenn es ihn nicht gibt). */
  kindOf: (slug: string) => "collection" | "global" | undefined;
  canPublish: (user: AuthUser, slug: string) => boolean;
  /** Eintrag vorhanden und nicht im Papierkorb? */
  exists: (slug: string, id: string) => Promise<boolean>;
  /** Veröffentlicht mit vollen Rechten; im Protokoll steht die Person, die geplant hat. */
  publish: (item: ScheduledPublication) => Promise<void>;
  /** Fehler beim Veröffentlichen melden (zusätzlich zum Eintrag in der Liste). */
  report: (error: unknown) => void;
}

export class ScheduleService {
  constructor(private readonly options: ScheduleServiceOptions) {}

  /** Plant die Veröffentlichung (ersetzt eine bestehende Planung desselben Eintrags und derselben Sprache). */
  async schedule(actor: AuthUser, target: ScheduleTarget, publishAt: unknown): Promise<ScheduledPublication> {
    const { kind, entryId, locale } = await this.check(actor, target);
    const when = parseTime(publishAt);
    const id = uuidv7();
    await this.options.db.execute(sql`
      INSERT INTO ${SCHEDULED} ("id", "kind", "slug", "entry_id", "locale", "publish_at", "author_id")
      VALUES (${id}, ${kind}, ${target.slug}, ${entryId}, ${locale}, ${when.toISOString()}, ${actor.id})
      ON CONFLICT ("slug", "entry_id", "locale") DO UPDATE SET
        "publish_at" = excluded."publish_at", "author_id" = excluded."author_id", "error" = NULL, "failed_at" = NULL, "created_at" = now()`);
    await this.options.audit.write({
      actorId: actor.id,
      kind,
      slug: target.slug,
      entryId: entryId || null,
      title: null,
      action: "schedule",
      locale: locale || undefined,
      extra: { publishAt: when.toISOString() },
    });
    const saved = await this.get(target);
    if (!saved) {
      throw new StateError("Die Planung konnte nicht gespeichert werden.");
    }
    return saved;
  }

  /** Hebt eine Planung auf. */
  async unschedule(actor: AuthUser, target: ScheduleTarget): Promise<void> {
    const { kind, entryId, locale } = await this.check(actor, target);
    const result = await this.options.db.execute(sql`
      DELETE FROM ${SCHEDULED} WHERE "slug" = ${target.slug} AND "entry_id" = ${entryId} AND "locale" = ${locale} RETURNING "id"`);
    if (result.rows.length === 0) {
      throw new NotFoundError("Für diesen Eintrag ist keine Veröffentlichung geplant.");
    }
    await this.options.audit.write({ actorId: actor.id, kind, slug: target.slug, entryId: entryId || null, title: null, action: "unschedule", locale: locale || undefined });
  }

  /** Geplante Veröffentlichung eines Eintrags (in einer Sprache). */
  async get(target: ScheduleTarget): Promise<ScheduledPublication | null> {
    const rows = await this.select(sql`"slug" = ${target.slug} AND "entry_id" = ${target.id ?? ""} AND "locale" = ${target.locale ?? ""}`);
    return rows[0] ?? null;
  }

  /** Alle Planungen eines Inhaltstyps (z. B. für die Liste in der Verwaltung). */
  async list(slug?: string): Promise<ScheduledPublication[]> {
    return this.select(slug ? sql`"slug" = ${slug}` : sql`TRUE`);
  }

  /**
   * Veröffentlicht, was fällig ist. Mehrere Prozesse dürfen das gleichzeitig aufrufen: Eine Datenbank-Sperre
   * lässt nur einen arbeiten, die anderen kehren sofort zurück.
   */
  async runDue(now: Date = new Date()): Promise<ScheduleRunResult> {
    const result: ScheduleRunResult = { published: 0, failed: 0 };
    let client: pg.PoolClient;
    try {
      client = await this.options.pool.connect();
    } catch (error) {
      this.options.report(error);
      return result;
    }
    try {
      const lock = await client.query<{ locked: boolean }>("SELECT pg_try_advisory_lock($1) AS locked", [LOCK_KEY]);
      if (!lock.rows[0]?.locked) {
        return result;
      }
      try {
        const due = await this.select(sql`"publish_at" <= ${now.toISOString()} AND "failed_at" IS NULL`);
        for (const item of due) {
          try {
            await this.options.publish(item);
            await this.options.db.execute(sql`DELETE FROM ${SCHEDULED} WHERE "id" = ${item.id} AND "publish_at" = ${item.publishAt.toISOString()}`);
            result.published++;
          } catch (error) {
            result.failed++;
            const message = isCmsError(error) && error.code === "validation" ? "Pflichtfelder fehlen oder sind ungültig." : error instanceof Error ? error.message : String(error);
            await this.options.db.execute(sql`UPDATE ${SCHEDULED} SET "error" = ${message}, "failed_at" = now() WHERE "id" = ${item.id}`);
            this.options.report(error);
          }
        }
      } finally {
        await client.query("SELECT pg_advisory_unlock($1)", [LOCK_KEY]);
      }
    } catch (error) {
      if (!isMissingTable(error)) {
        this.options.report(error);
      }
    } finally {
      client.release();
    }
    return result;
  }

  private async check(actor: AuthUser, target: ScheduleTarget): Promise<{ kind: "collection" | "global"; entryId: string; locale: string }> {
    const kind = this.options.kindOf(target.slug);
    if (!kind) {
      throw new NotFoundError(`Inhaltstyp «${target.slug}» nicht gefunden.`);
    }
    if (!this.options.canPublish(actor, target.slug)) {
      throw new ForbiddenError("Planen darf nur, wer veröffentlichen darf.");
    }
    if (kind === "collection") {
      if (!target.id || !isUuid(target.id) || !(await this.options.exists(target.slug, target.id))) {
        throw new NotFoundError(`Eintrag «${target.id ?? ""}» nicht gefunden.`);
      }
    }
    return { kind, entryId: kind === "collection" ? (target.id ?? "") : "", locale: target.locale ?? "" };
  }

  private async select(condition: ReturnType<typeof sql>): Promise<ScheduledPublication[]> {
    try {
      const result = await this.options.db.execute<Row>(sql`SELECT * FROM ${SCHEDULED} WHERE ${condition} ORDER BY "publish_at", "id"`);
      return result.rows.map(toPublication);
    } catch (error) {
      if (isMissingTable(error)) {
        return [];
      }
      throw error;
    }
  }
}

function parseTime(value: unknown): Date {
  const date = typeof value === "string" || value instanceof Date ? new Date(value) : new Date(Number.NaN);
  if (Number.isNaN(date.getTime())) {
    throw new ValidationError([{ path: "publishAt", message: "Bitte Datum und Uhrzeit angeben." }]);
  }
  if (date.getTime() <= Date.now()) {
    throw new ValidationError([{ path: "publishAt", message: "Der Zeitpunkt muss in der Zukunft liegen." }]);
  }
  const limit = new Date();
  limit.setFullYear(limit.getFullYear() + MAX_YEARS_AHEAD);
  if (date > limit) {
    throw new ValidationError([{ path: "publishAt", message: `Höchstens ${String(MAX_YEARS_AHEAD)} Jahre im Voraus.` }]);
  }
  return date;
}

function toPublication(row: Row): ScheduledPublication {
  return {
    id: row.id,
    kind: row.kind,
    slug: row.slug,
    entryId: row.entry_id || null,
    locale: row.locale || null,
    publishAt: new Date(row.publish_at),
    authorId: row.author_id,
    error: row.error,
    failedAt: row.failed_at ? new Date(row.failed_at) : null,
    createdAt: new Date(row.created_at),
  };
}
