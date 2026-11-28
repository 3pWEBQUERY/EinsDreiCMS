/**
 * Etappe 9: Betrieb und Datenschutz – Änderungsprotokoll, geplantes Veröffentlichen,
 * Export und Löschung von Personendaten, Aufbewahrung des Anmeldeprotokolls.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { defineCollection, defineConfig, field, hasErrorCode, type AuthUser } from "../src/index.js";
import { createTestDatabase, migrate, tempDir, type TestDatabase, testCms } from "./helpers/db.js";

const config = defineConfig({
  collections: [
    defineCollection({
      slug: "pages",
      fields: { title: field.text({ required: true }), intro: field.text() },
    }),
  ],
  settings: false,
});

const IN_ONE_HOUR = () => new Date(Date.now() + 60 * 60 * 1000);
const IN_TWO_HOURS = () => new Date(Date.now() + 2 * 60 * 60 * 1000);

describe("Betrieb und Datenschutz", () => {
  let database: TestDatabase;
  let migrations: { dir: string; remove: () => Promise<void> };
  let cms: ReturnType<typeof testCms<typeof config.collections, typeof config.globals>>;
  let admin: AuthUser;
  let editor: AuthUser;

  beforeAll(async () => {
    database = await createTestDatabase();
    migrations = await tempDir();
    await migrate(config, database.pool, migrations.dir);
    cms = testCms(config, database.pool);
    admin = (await cms.auth.inviteUser("system", { email: "admin@example.ch", role: "admin" })).user;
    editor = (await cms.auth.inviteUser("system", { email: "redaktion@example.ch", name: "Rita Redaktion", role: "editor" })).user;
  });

  afterAll(async () => {
    await migrations.remove();
    await database.drop();
  });

  it("Änderungsprotokoll: wer hat was wann geändert – Entwürfe zusammengefasst, Papierkorb, endgültig gelöscht ohne Titel", async () => {
    const pages = cms.as(editor).collections.pages;
    const page = await pages.create({ data: { title: "Über uns" } });
    await pages.update({ id: page.id, data: { intro: "Hallo" } });
    await pages.update({ id: page.id, data: { title: "Über uns heute" } });
    await cms.as(admin).collections.pages.update({ id: page.id, status: "published", data: {} });
    await cms.system.collections.pages.update({ id: page.id, data: { intro: "Vom Import" } });

    const log = await cms.audit.list(admin, { slug: "pages", entryId: page.id });
    expect(log.entries.map((entry) => [entry.action, entry.actor?.email ?? null])).toEqual([
      ["update", null],
      ["publish", "admin@example.ch"],
      ["update", "redaktion@example.ch"],
      ["create", "redaktion@example.ch"],
    ]);
    // Zwei Speicherungen derselben Person kurz hintereinander: ein Eintrag mit beiden Feldern.
    expect(log.entries[2]).toMatchObject({ title: "Über uns heute", fields: ["intro", "title"] });

    // Nur Administratoren sehen das Protokoll.
    expect(hasErrorCode(await cms.audit.list(editor).catch((error: unknown) => error), "forbidden")).toBe(true);

    // Papierkorb und endgültig löschen: Danach steht kein Titel mehr im Protokoll.
    await cms.as(admin).collections.pages.delete(page.id);
    await cms.as(admin).collections.pages.purge(page.id);
    const after = await cms.audit.list(admin, { slug: "pages", entryId: page.id });
    expect(after.entries.map((entry) => entry.action).slice(0, 2)).toEqual(["purge", "delete"]);
    expect(after.entries.every((entry) => entry.title === null)).toBe(true);

    // Seitenweise: ältere Einträge über `before`.
    const first = await cms.audit.list(admin, { limit: 2 });
    expect(first.entries).toHaveLength(2);
    expect(first.next).toBe(first.entries[1]?.id);
    const second = await cms.audit.list(admin, { limit: 2, before: first.next ?? undefined });
    expect(second.entries[0]?.id).not.toBe(first.entries[0]?.id);
    expect(second.entries[0]?.createdAt.getTime()).toBeLessThanOrEqual(first.entries[1]?.createdAt.getTime() ?? 0);

    // Benutzerverwaltung steht ebenfalls im Protokoll.
    await cms.auth.updateUser(admin, editor.id, { name: "Rita R." });
    const users = await cms.audit.list(admin, { slug: "users", entryId: editor.id });
    expect(users.entries.map((entry) => [entry.action, entry.fields])).toEqual([
      ["update", ["name"]],
      ["invite", ["email", "name", "role"]],
    ]);
  });

  it("Geplantes Veröffentlichen: nur mit Recht «Veröffentlichen», Zeitpunkt in der Zukunft, minutengenau durch runDue", async () => {
    const page = await cms.as(editor).collections.pages.create({ data: { title: "Sommeraktion" } });
    const denied = await cms.schedule.schedule(editor, { slug: "pages", id: page.id }, IN_ONE_HOUR().toISOString()).catch((error: unknown) => error);
    expect(hasErrorCode(denied, "forbidden")).toBe(true);
    const past = await cms.schedule.schedule(admin, { slug: "pages", id: page.id }, new Date(Date.now() - 60_000).toISOString()).catch((error: unknown) => error);
    expect(hasErrorCode(past, "validation")).toBe(true);

    const planned = await cms.schedule.schedule(admin, { slug: "pages", id: page.id }, IN_ONE_HOUR().toISOString());
    expect(planned).toMatchObject({ slug: "pages", entryId: page.id, authorId: admin.id, error: null });
    // Noch nicht fällig: nichts passiert.
    expect(await cms.schedule.runDue()).toEqual({ published: 0, failed: 0 });
    expect((await cms.system.collections.pages.findById(page.id))?.status).toBe("draft");

    // Zwei Prozesse gleichzeitig: genau einer veröffentlicht.
    const other = testCms(config, database.pool);
    const results = await Promise.all([cms.schedule.runDue(IN_TWO_HOURS()), other.schedule.runDue(IN_TWO_HOURS())]);
    expect(results.reduce((sum, result) => sum + result.published, 0)).toBe(1);
    expect((await cms.system.collections.pages.findById(page.id))?.status).toBe("published");
    expect(await cms.schedule.get({ slug: "pages", id: page.id })).toBeNull();

    const log = await cms.audit.list(admin, { slug: "pages", entryId: page.id });
    expect(log.entries[0]).toMatchObject({ action: "publish", actor: { email: "admin@example.ch" }, extra: { scheduled: true } });
    expect(log.entries[1]).toMatchObject({ action: "schedule", extra: { publishAt: planned.publishAt.toISOString() } });
  });

  it("Geplantes Veröffentlichen: fehlende Pflichtfelder werden als Fehler festgehalten; Papierkorb hebt die Planung auf", async () => {
    const empty = await cms.as(admin).collections.pages.create({ data: {} });
    await cms.schedule.schedule(admin, { slug: "pages", id: empty.id }, IN_ONE_HOUR().toISOString());
    expect(await cms.schedule.runDue(IN_TWO_HOURS())).toEqual({ published: 0, failed: 1 });
    const failed = await cms.schedule.get({ slug: "pages", id: empty.id });
    expect(failed).toMatchObject({ error: "Pflichtfelder fehlen oder sind ungültig." });
    expect(failed?.failedAt).toBeInstanceOf(Date);
    // Fehlgeschlagene werden nicht endlos wiederholt.
    expect(await cms.schedule.runDue(IN_TWO_HOURS())).toEqual({ published: 0, failed: 0 });

    // Neu planen setzt den Fehler zurück; Papierkorb hebt die Planung auf.
    await cms.schedule.schedule(admin, { slug: "pages", id: empty.id }, IN_ONE_HOUR().toISOString());
    expect((await cms.schedule.get({ slug: "pages", id: empty.id }))?.error).toBeNull();
    await cms.as(admin).collections.pages.delete(empty.id);
    expect(await cms.schedule.get({ slug: "pages", id: empty.id })).toBeNull();

    // Aufheben einer nicht vorhandenen Planung meldet das verständlich.
    const missing = await cms.schedule.unschedule(admin, { slug: "pages", id: empty.id }).catch((error: unknown) => error);
    expect(hasErrorCode(missing, "not_found")).toBe(true);
  });

  it("Personendaten: Export ohne Geheimnisse; Löschen entfernt Konto, Anmeldeprotokoll und Zähler – Inhalte bleiben ohne Autor", async () => {
    const person = (await cms.auth.inviteUser(admin, { email: "gast@example.ch", name: "Gabi Gast", role: "editor" })).user;
    const page = await cms.as(person).collections.pages.create({ data: { title: "Von Gabi" } });
    await database.pool.query(
      `INSERT INTO einsdrei_login_events ("id", "user_id", "email", "success", "reason", "ip", "user_agent") VALUES (gen_random_uuid(), $1, $2, true, 'ok', '203.0.113.7', 'Test'), (gen_random_uuid(), NULL, $2, false, 'password', '203.0.113.7', 'Test')`,
      [person.id, person.email],
    );
    await database.pool.query(`INSERT INTO einsdrei_rate_limits ("key", "count", "window_start") VALUES ($1, 2, now())`, [`login:fail:${person.email}`]);

    const denied = await cms.exportUserData(editor, person.id).catch((error: unknown) => error);
    expect(hasErrorCode(denied, "forbidden")).toBe(true);
    const data = await cms.exportUserData(admin, person.id);
    expect(data.account).toMatchObject({ email: "gast@example.ch", name: "Gabi Gast", role: "editor", invitationPending: true });
    expect(JSON.stringify(data)).not.toMatch(/password_hash|totp_secret|token_hash/);
    expect(data.loginEvents.map((event) => event.success)).toEqual([true, false]);
    expect(data.content).toEqual([{ kind: "collection", slug: "pages", entryIds: [page.id], versions: 0 }]);
    expect(data.changes.map((change) => change.action)).toContain("create");

    await cms.auth.deleteUser(admin, person.id);
    const remaining = await database.pool.query(`SELECT count(*)::int AS n FROM einsdrei_login_events WHERE "email" = $1 OR "user_id" = $2`, [person.email, person.id]);
    expect(remaining.rows[0]).toEqual({ n: 0 });
    const counters = await database.pool.query(`SELECT count(*)::int AS n FROM einsdrei_rate_limits WHERE "key" LIKE $1`, [`%${person.email}%`]);
    expect(counters.rows[0]).toEqual({ n: 0 });
    expect((await cms.system.collections.pages.findById(page.id))?.authorId).toBeNull();
    // Im Protokoll: keine E-Mail-Adresse mehr, Änderungen als «gelöschte Person».
    const userLog = await cms.audit.list(admin, { slug: "users", entryId: person.id });
    expect(userLog.entries.every((entry) => entry.title === null)).toBe(true);
    const pageLog = await cms.audit.list(admin, { slug: "pages", entryId: page.id });
    expect(pageLog.entries[0]).toMatchObject({ action: "create", actor: null, actorDeleted: true });
  });

  it("Aufbewahrung: Anmeldeprotokoll nach 90 Tagen, abgelaufene Sitzungen und Zähler werden gelöscht", async () => {
    await database.pool.query(
      `INSERT INTO einsdrei_login_events ("id", "user_id", "email", "success", "reason", "created_at") VALUES
        (gen_random_uuid(), NULL, 'alt@example.ch', false, 'password', now() - interval '91 days'),
        (gen_random_uuid(), NULL, 'neu@example.ch', false, 'password', now() - interval '89 days')`,
    );
    await database.pool.query(`INSERT INTO einsdrei_rate_limits ("key", "count", "window_start") VALUES ('login:ip:alt', 3, now() - interval '2 days')`);
    const result = await cms.auth.cleanup();
    expect(result.loginEvents).toBe(1);
    expect(result.rateLimits).toBeGreaterThanOrEqual(1);
    const emails = await database.pool.query(`SELECT "email" FROM einsdrei_login_events WHERE "email" IN ('alt@example.ch', 'neu@example.ch')`);
    expect(emails.rows).toEqual([{ email: "neu@example.ch" }]);
  });
});
