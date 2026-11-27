import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import type { CmsConfig, CollectionConfig, GlobalConfig } from "../../src/config/define.js";
import { createCms, type CreateCmsMediaOptions, type CreateCmsOptions } from "../../src/data/client.js";
import { OutboxMailer } from "../../src/mail/mailer.js";
import { generateMigration } from "../../src/migrations/files.js";
import { runMigrations } from "../../src/migrations/runner.js";

/**
 * Tests laufen gegen eine echte Postgres-Instanz (lokal: docker compose up -d).
 * Jede Testdatei erhält eine eigene, frisch angelegte Datenbank.
 */
export const ADMIN_URL =
  process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL ?? "postgres://einsdrei:einsdrei@localhost:5432/einsdrei";

export interface TestDatabase {
  url: string;
  pool: pg.Pool;
  drop: () => Promise<void>;
}

export async function createTestDatabase(): Promise<TestDatabase> {
  const name = `einsdrei_test_${randomBytes(6).toString("hex")}`;
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`CREATE DATABASE "${name}"`);
  await admin.end();
  const url = new URL(ADMIN_URL);
  url.pathname = `/${name}`;
  const pool = new pg.Pool({ connectionString: url.toString(), max: 5 });
  // Beim Löschen der Testdatenbank trennt Postgres noch schliessende Verbindungen.
  pool.on("error", () => undefined);
  return {
    url: url.toString(),
    pool,
    async drop() {
      await pool.end();
      const cleanup = new pg.Client({ connectionString: ADMIN_URL });
      await cleanup.connect();
      await cleanup.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
      await cleanup.end();
    },
  };
}

export async function tempDir(): Promise<{ dir: string; remove: () => Promise<void> }> {
  const dir = await mkdtemp(path.join(tmpdir(), "einsdrei-"));
  return { dir, remove: () => rm(dir, { recursive: true, force: true }) };
}

/** Erzeugt die Migration für eine Konfiguration und führt sie aus. */
export async function migrate(config: CmsConfig, pool: pg.Pool, dir: string): Promise<string | undefined> {
  const result = await generateMigration(config, dir);
  await runMigrations(pool, dir);
  return result.file;
}

/** CMS für Tests: Postausgang statt E-Mail-Versand, fester Testschlüssel. */
export function testCms<C extends readonly CollectionConfig[], G extends readonly GlobalConfig[]>(
  config: CmsConfig<C, G>,
  pool: pg.Pool,
  mailer = new OutboxMailer(),
  media?: CreateCmsMediaOptions,
  extra: Pick<CreateCmsOptions, "onChange" | "onChangeError"> = {},
) {
  return createCms(config, {
    pool,
    secret: "test-geheimnis-test-geheimnis-test-geheimnis",
    publicUrl: "http://localhost:3000",
    siteName: "Testseite",
    mailer,
    ...(media ? { media } : {}),
    ...extra,
  });
}
