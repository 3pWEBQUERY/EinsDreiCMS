import { sql } from "drizzle-orm";
import type { Database } from "../data/executor.js";
import { quoteIdent } from "../model/naming.js";
import { RATE_LIMITS_TABLE } from "../model/system.js";

export interface RateLimitResult {
  allowed: boolean;
  count: number;
  /** Sekunden bis zum Ende des Zeitfensters. */
  retryAfterSeconds: number;
}

const TABLE = sql.raw(quoteIdent(RATE_LIMITS_TABLE));

/**
 * Zählt Ereignisse pro Schlüssel in festen Zeitfenstern – in Postgres, damit es
 * auch mit mehreren App-Instanzen stimmt und kein zusätzlicher Dienst nötig ist.
 */
export class RateLimiter {
  constructor(private readonly db: Database) {}

  /** Zählt ein Ereignis und sagt, ob es noch innerhalb des Limits liegt. */
  async hit(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
    const result = await this.db.execute<{ count: number; retry_after: number }>(sql`
      INSERT INTO ${TABLE} ("key", "count", "window_start") VALUES (${key}, 1, now())
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE WHEN ${TABLE}."window_start" <= now() - make_interval(secs => ${windowSeconds}) THEN 1 ELSE ${TABLE}."count" + 1 END,
        "window_start" = CASE WHEN ${TABLE}."window_start" <= now() - make_interval(secs => ${windowSeconds}) THEN now() ELSE ${TABLE}."window_start" END
      RETURNING "count", greatest(1, ceil(extract(epoch FROM ("window_start" + make_interval(secs => ${windowSeconds}) - now()))))::int AS retry_after
    `);
    const row = result.rows[0];
    const count = row?.count ?? 1;
    return { allowed: count <= limit, count, retryAfterSeconds: row?.retry_after ?? windowSeconds };
  }

  /** Aktueller Stand, ohne zu zählen. */
  async peek(key: string, windowSeconds: number): Promise<RateLimitResult & { allowed: true }> {
    const result = await this.db.execute<{ count: number; retry_after: number }>(sql`
      SELECT "count", greatest(1, ceil(extract(epoch FROM ("window_start" + make_interval(secs => ${windowSeconds}) - now()))))::int AS retry_after
      FROM ${TABLE} WHERE "key" = ${key} AND "window_start" > now() - make_interval(secs => ${windowSeconds})
    `);
    const row = result.rows[0];
    return { allowed: true, count: row?.count ?? 0, retryAfterSeconds: row?.retry_after ?? 0 };
  }

  async reset(key: string): Promise<void> {
    await this.db.execute(sql`DELETE FROM ${TABLE} WHERE "key" = ${key}`);
  }
}
