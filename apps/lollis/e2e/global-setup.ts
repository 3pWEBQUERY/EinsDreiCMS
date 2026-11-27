import { rm } from "node:fs/promises";
import path from "node:path";
import { runMigrations } from "@einsdrei/cms";
import pg from "pg";
import { ADMIN, EDITOR, PASSWORD, testCms } from "./helpers";
import { ADMIN_DATABASE_URL, E2E_DATABASE, E2E_ENV } from "./env";

/** Frische Datenbank, Migrationen aus apps/lollis/migrations, eine Administratorin und eine Redaktion. */
export default async function globalSetup(): Promise<void> {
  const admin = new pg.Client({ connectionString: ADMIN_DATABASE_URL });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS "${E2E_DATABASE}" WITH (FORCE)`);
  await admin.query(`CREATE DATABASE "${E2E_DATABASE}"`);
  await admin.end();

  await rm(path.resolve(import.meta.dirname, "..", E2E_ENV.MEDIA_DIR), { recursive: true, force: true });
  const pool = new pg.Pool({ connectionString: E2E_ENV.DATABASE_URL });
  await runMigrations(pool, path.resolve(import.meta.dirname, "../migrations"));
  await pool.end();

  const { cms } = testCms();
  for (const [person, role] of [
    [ADMIN, "admin"],
    [EDITOR, "editor"],
  ] as const) {
    const { url } = await cms.auth.inviteUser("system", { email: person.email, name: person.name, role });
    await cms.auth.acceptInvitation({ token: new URL(url).searchParams.get("token"), password: PASSWORD });
  }
  await cms.close();
}
