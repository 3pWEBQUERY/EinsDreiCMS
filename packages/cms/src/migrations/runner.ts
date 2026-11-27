import type { Pool, PoolClient } from "pg";
import { MigrationError } from "../errors.js";
import { quoteIdent } from "../model/naming.js";
import { MIGRATIONS_TABLE } from "../model/schema.js";
import { readMigrations, type MigrationFile } from "./files.js";

/** Schlüssel für die Sperre, damit nie zwei Deploys gleichzeitig migrieren. */
const LOCK_KEY = 7_301_220_013;

export interface AppliedMigration {
  name: string;
  checksum: string;
  appliedAt: Date;
}

export interface MigrationStatus {
  applied: AppliedMigration[];
  pending: string[];
}

async function ensureTable(client: PoolClient): Promise<void> {
  await client.query(
    `CREATE TABLE IF NOT EXISTS ${quoteIdent(MIGRATIONS_TABLE)} (
      "name" text PRIMARY KEY,
      "checksum" text NOT NULL,
      "applied_at" timestamp(3) with time zone NOT NULL DEFAULT now()
    )`,
  );
}

async function readApplied(client: PoolClient): Promise<AppliedMigration[]> {
  const result = await client.query<{ name: string; checksum: string; applied_at: Date }>(
    `SELECT "name", "checksum", "applied_at" FROM ${quoteIdent(MIGRATIONS_TABLE)} ORDER BY "name"`,
  );
  return result.rows.map((row) => ({ name: row.name, checksum: row.checksum, appliedAt: row.applied_at }));
}

/** Prüft, dass ausgeführte Migrationen unverändert vorliegen, und liefert die ausstehenden. */
function planPending(applied: AppliedMigration[], files: MigrationFile[]): MigrationFile[] {
  const byName = new Map(files.map((file) => [file.name, file]));
  for (const migration of applied) {
    const file = byName.get(migration.name);
    if (!file) {
      throw new MigrationError(`Migration «${migration.name}» wurde ausgeführt, die Datei fehlt aber.`);
    }
    if (file.checksum !== migration.checksum) {
      throw new MigrationError(
        `Migration «${migration.name}» wurde nach dem Ausführen verändert. Ausgeführte Migrationen nie ändern, sondern eine neue erzeugen.`,
      );
    }
  }
  const appliedNames = new Set(applied.map((migration) => migration.name));
  const pending = files.filter((file) => !appliedNames.has(file.name));
  const lastApplied = applied.at(-1)?.name;
  const outOfOrder = lastApplied === undefined ? undefined : pending.find((file) => file.name < lastApplied);
  if (outOfOrder) {
    throw new MigrationError(
      `Migration «${outOfOrder.name}» ist älter als die bereits ausgeführte «${String(lastApplied)}». Neu nummerieren und erneut erzeugen.`,
    );
  }
  return pending;
}

async function withLock<T>(pool: Pool, action: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock($1)", [LOCK_KEY]);
    try {
      await ensureTable(client);
      return await action(client);
    } finally {
      await client.query("SELECT pg_advisory_unlock($1)", [LOCK_KEY]);
    }
  } finally {
    client.release();
  }
}

/** Führt alle ausstehenden Migrationen aus, jede in einer eigenen Transaktion. */
export async function runMigrations(pool: Pool, dir: string): Promise<{ applied: string[] }> {
  return withLock(pool, async (client) => {
    const pending = planPending(await readApplied(client), await readMigrations(dir));
    const appliedNow: string[] = [];
    for (const migration of pending) {
      await client.query("BEGIN");
      try {
        await client.query(migration.sql);
        await client.query(`INSERT INTO ${quoteIdent(MIGRATIONS_TABLE)} ("name", "checksum") VALUES ($1, $2)`, [
          migration.name,
          migration.checksum,
        ]);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        const reason = error instanceof Error ? error.message : String(error);
        throw new MigrationError(`Migration «${migration.name}» ist fehlgeschlagen: ${reason}`, { cause: error });
      }
      appliedNow.push(migration.name);
    }
    return { applied: appliedNow };
  });
}

export async function migrationStatus(pool: Pool, dir: string): Promise<MigrationStatus> {
  return withLock(pool, async (client) => {
    const applied = await readApplied(client);
    const pending = planPending(applied, await readMigrations(dir));
    return { applied, pending: pending.map((file) => file.name) };
  });
}
