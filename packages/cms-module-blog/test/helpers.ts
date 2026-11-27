import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { createCms, generateMigration, OutboxMailer, runMigrations, type CmsConfig, type CollectionConfig, type GlobalConfig } from "@einsdrei/cms";

/** Eigene, frische Datenbank pro Testdatei (echte Postgres-Instanz, lokal: docker compose up -d). */
const ADMIN_URL = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL ?? "postgres://einsdrei:einsdrei@localhost:5432/einsdrei";

export async function setup<C extends readonly CollectionConfig[], G extends readonly GlobalConfig[]>(config: CmsConfig<C, G>) {
  const name = `einsdrei_test_${randomBytes(6).toString("hex")}`;
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`CREATE DATABASE "${name}"`);
  await admin.end();
  const url = new URL(ADMIN_URL);
  url.pathname = `/${name}`;
  const pool = new pg.Pool({ connectionString: url.toString(), max: 5 });
  pool.on("error", () => undefined);
  const dir = await mkdtemp(path.join(tmpdir(), "einsdrei-migrationen-"));
  await generateMigration(config, dir);
  await runMigrations(pool, dir);
  const mailer = new OutboxMailer();
  const cms = createCms(config, { pool, secret: "test-geheimnis-test-geheimnis-test-geheimnis", publicUrl: "http://localhost:3000", siteName: "Testseite", mailer });
  return {
    cms,
    mailer,
    async teardown() {
      await pool.end();
      await rm(dir, { recursive: true, force: true });
      const cleanup = new pg.Client({ connectionString: ADMIN_URL });
      await cleanup.connect();
      await cleanup.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
      await cleanup.end();
    },
  };
}
