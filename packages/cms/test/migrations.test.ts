import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  MigrationError,
  checkMigrations,
  defineCollection,
  defineConfig,
  diffSchemas,
  field,
  generateMigration,
  migrationStatus,
  runMigrations,
} from "../src/index.js";
import { createTestDatabase, tempDir, type TestDatabase, testCms } from "./helpers/db.js";

const v1 = defineConfig({
  collections: [
    defineCollection({
      slug: "faqs",
      fields: {
        question: field.text({ required: true }),
        answer: field.text(),
        category: field.select({ options: ["allgemein", "preise"] }),
      },
    }),
  ],
});

describe("Migrationen", () => {
  let database: TestDatabase;
  let migrations: { dir: string; remove: () => Promise<void> };

  beforeEach(async () => {
    database = await createTestDatabase();
    migrations = await tempDir();
  });

  afterEach(async () => {
    await migrations.remove();
    await database.drop();
  });

  it("erzeugt keine Migration, wenn sich nichts geändert hat, und migrate:check meldet «aktuell»", async () => {
    await generateMigration(v1, migrations.dir);
    const second = await generateMigration(v1, migrations.dir);
    expect(second.file).toBeUndefined();
    expect((await checkMigrations(v1, migrations.dir)).statements).toEqual([]);
  });

  it("entwickelt ein Schema weiter, ohne vorhandene Daten zu verlieren", async () => {
    await generateMigration(v1, migrations.dir);
    await runMigrations(database.pool, migrations.dir);
    const cms1 = testCms(v1, database.pool);
    const faq = await cms1.system.collections.faqs.create({ data: { question: "Wo parkieren?", answer: "Vor dem Haus.", category: "allgemein" } });

    // v2: Feld umbenannt, Feld hinzugefügt, Option ergänzt.
    const v2 = defineConfig({
      collections: [
        defineCollection({
          slug: "faqs",
          fields: {
            question: field.text({ required: true }),
            reply: field.text(),
            category: field.select({ options: ["allgemein", "preise", "anfahrt"] }),
            order: field.number({ integer: true }),
          },
        }),
      ],
    });
    await expect(generateMigration(v2, migrations.dir)).rejects.toThrow(/Spalte «faqs.answer» wird gelöscht/);
    const result = await generateMigration(v2, migrations.dir, {
      name: "rename answer",
      renames: { columns: { "faqs.answer": "reply" } },
    });
    expect(path.basename(result.file ?? "")).toBe("0002_rename_answer.sql");
    const sql = await readFile(result.file ?? "", "utf8");
    expect(sql).toContain('ALTER TABLE "faqs" RENAME COLUMN "answer" TO "reply";');
    expect(sql).toContain('ALTER TABLE "faqs" ADD COLUMN "order" integer;');
    expect(sql).toContain(`'anfahrt'`);
    expect(sql).not.toContain("DROP COLUMN");

    expect((await runMigrations(database.pool, migrations.dir)).applied).toEqual(["0002_rename_answer"]);
    const cms2 = testCms(v2, database.pool);
    const moved = await cms2.system.collections.faqs.findById(faq.id);
    expect(moved).toMatchObject({ question: "Wo parkieren?", reply: "Vor dem Haus.", order: null });
    await cms2.system.collections.faqs.update({ id: faq.id, data: { category: "anfahrt" } });
  });

  it("macht Felder nachträglich übersetzbar: Werte, Listen, Entwürfe und Versionen gelten danach als Standardsprache", async () => {
    const block = { slug: "text", version: 1, fields: { body: field.text() } } as const;
    const fields = (localized: boolean) => ({
      title: field.text({ required: true, localized }),
      slug: field.text({ required: true, unique: true, localized }),
      order: field.number({ integer: true }),
      tags: field.list({ localized, fields: { text: field.text() } }),
      content: field.blocks({ localized, blocks: [block] }),
    });
    const before = defineConfig({ collections: [defineCollection({ slug: "pages", drafts: true, fields: fields(false) })] });
    await generateMigration(before, migrations.dir);
    await runMigrations(database.pool, migrations.dir);
    const cms1 = testCms(before, database.pool);
    const page = await cms1.system.collections.pages.create({
      status: "published",
      data: { title: "Preise", slug: "preise", order: 2, tags: [{ text: "Bar" }], content: [{ type: "text", body: "Alt" }] },
    });
    await cms1.system.collections.pages.update({ id: page.id, status: "published", data: { content: [{ type: "text", body: "Version 2" }] } });
    await cms1.system.collections.pages.update({ id: page.id, data: { title: "Preise (Entwurf)" } });

    const after = defineConfig({
      collections: [defineCollection({ slug: "pages", drafts: true, fields: fields(true) })],
      localization: { locales: [{ code: "de", label: "Deutsch" }, { code: "fr", label: "Français" }], defaultLocale: "de" },
    });
    const result = await generateMigration(after, migrations.dir, { name: "sprachen" });
    expect(result.diff.dataLoss).toEqual([]);
    await runMigrations(database.pool, migrations.dir);
    const cms2 = testCms(after, database.pool);
    const pages = cms2.system.collections.pages;

    const live = await pages.findById(page.id, { locale: "de" });
    expect(live).toMatchObject({ title: "Preise", slug: "preise", order: 2, tags: [{ text: "Bar" }], content: [{ type: "text", body: "Version 2" }] });
    expect((await pages.findById(page.id, { locale: "de", draft: true }))?.title).toBe("Preise (Entwurf)");
    // Französisch fällt auf Deutsch zurück, bis es übersetzt ist; danach eigene Werte.
    expect((await pages.findById(page.id, { locale: "fr" }))?.title).toBe("Preise");
    await pages.update({ id: page.id, locale: "fr", status: "published", data: { title: "Prix", slug: "prix", tags: [{ text: "Espèces" }] } });
    expect(await pages.findById(page.id, { locale: "fr" })).toMatchObject({ title: "Prix", slug: "prix", tags: [{ text: "Espèces" }], order: 2 });
    expect((await pages.findById(page.id, { locale: "de", draft: true }))?.title).toBe("Preise (Entwurf)");
    // Alte Version (aus der Zeit ohne Sprachen) lässt sich zurückholen.
    const versions = await pages.versions(page.id);
    const first = versions.at(-1);
    expect(first?.number).toBe(1);
    await pages.restoreVersion(page.id, first?.id ?? "");
    expect((await pages.findById(page.id, { locale: "de", draft: true }))?.content).toMatchObject([{ type: "text", body: "Alt" }]);
  });

  it("löscht Spalten und Tabellen nur mit ausdrücklicher Erlaubnis", async () => {
    await generateMigration(v1, migrations.dir);
    const v2 = defineConfig({
      collections: [defineCollection({ slug: "jobs", fields: { title: field.text() } })],
    });
    await expect(generateMigration(v2, migrations.dir)).rejects.toBeInstanceOf(MigrationError);
    const result = await generateMigration(v2, migrations.dir, { allowDataLoss: true });
    const sql = await readFile(result.file ?? "", "utf8");
    expect(sql).toContain("-- DATENVERLUST: Tabelle «faqs» wird gelöscht.");
    expect(sql).toContain('DROP TABLE "faqs";');
    await runMigrations(database.pool, migrations.dir);
    const tables = await database.pool.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name NOT LIKE 'einsdrei%' ORDER BY table_name",
    );
    expect(tables.rows.map((row) => row.table_name)).toEqual(["jobs", "jobs_versions", "site_settings", "site_settings_social", "site_settings_versions"]);
  });

  it("benennt Tabellen samt Bedingungen um, wenn ein Slug sich ändert", async () => {
    const withList = <const S extends string>(slug: S) =>
      defineConfig({
        collections: [
          defineCollection({
            slug,
            fields: { question: field.text({ unique: true }), links: field.list({ fields: { url: field.text() } }) },
          }),
        ],
      });
    await generateMigration(withList("faqs"), migrations.dir);
    await runMigrations(database.pool, migrations.dir);
    const before = testCms(withList("faqs"), database.pool);
    const entry = await before.system.collections.faqs.create({ data: { question: "Q?", links: [{ url: "https://lollis.ch" }] } });

    await generateMigration(withList("questions"), migrations.dir, {
      // Abgeleitete Tabellen (Liste, Versionen) folgen der Haupttabelle von selbst.
      renames: { tables: { faqs: "questions" } },
    });
    await runMigrations(database.pool, migrations.dir);
    const after = testCms(withList("questions"), database.pool);
    const moved = await after.system.collections.questions.findById(entry.id);
    expect(moved?.links.map((link) => link.url)).toEqual(["https://lollis.ch"]);
    await expect(after.system.collections.questions.create({ data: { question: "Q?" } })).rejects.toMatchObject({
      issues: [{ path: "question" }],
    });
  });

  it("wandelt eine Einfach- in eine Mehrfachauswahl um und behält den Wert", async () => {
    await generateMigration(v1, migrations.dir);
    await runMigrations(database.pool, migrations.dir);
    const cms1 = testCms(v1, database.pool);
    const faq = await cms1.system.collections.faqs.create({ data: { question: "?", category: "preise" } });
    const v2 = defineConfig({
      collections: [
        defineCollection({
          slug: "faqs",
          fields: {
            question: field.text({ required: true }),
            answer: field.text(),
            category: field.select({ options: ["allgemein", "preise"], hasMany: true }),
          },
        }),
      ],
    });
    await generateMigration(v2, migrations.dir, { allowDataLoss: true });
    await runMigrations(database.pool, migrations.dir);
    const cms2 = testCms(v2, database.pool);
    expect((await cms2.system.collections.faqs.findById(faq.id))?.category).toEqual(["preise"]);
  });

  it("erkennt nachträglich veränderte, fehlende und falsch nummerierte Migrationen", async () => {
    await generateMigration(v1, migrations.dir);
    await runMigrations(database.pool, migrations.dir);
    const [file] = (await readdir(migrations.dir)).filter((name) => name.endsWith(".sql"));
    const filePath = path.join(migrations.dir, file ?? "");
    const original = await readFile(filePath, "utf8");

    await writeFile(filePath, `${original}\n-- geändert\n`);
    await expect(runMigrations(database.pool, migrations.dir)).rejects.toThrow(/verändert/);
    await writeFile(filePath, original);

    await writeFile(path.join(migrations.dir, "0000_early.sql"), "SELECT 1;");
    await expect(runMigrations(database.pool, migrations.dir)).rejects.toThrow(/älter/);
  });

  it("führt eine fehlerhafte Migration nicht halb aus", async () => {
    await writeFile(path.join(migrations.dir, "0001_broken.sql"), 'CREATE TABLE "a" ("id" int);\nSELECT * FROM gibt_es_nicht;');
    await expect(runMigrations(database.pool, migrations.dir)).rejects.toThrow(/0001_broken/);
    const exists = await database.pool.query("SELECT to_regclass('public.a') AS name");
    expect(exists.rows[0]).toEqual({ name: null });
    const status = await migrationStatus(database.pool, migrations.dir);
    expect(status.pending).toEqual(["0001_broken"]);
  });

  it("migriert bei gleichzeitigen Deploys nur einmal", async () => {
    await generateMigration(v1, migrations.dir);
    const results = await Promise.all([
      runMigrations(database.pool, migrations.dir),
      runMigrations(database.pool, migrations.dir),
      runMigrations(database.pool, migrations.dir),
    ]);
    expect(results.flatMap((result) => result.applied)).toEqual(["0001_initial"]);
  });

  it("erzeugt deterministische Anweisungen aus zwei Modellständen", () => {
    const diff = diffSchemas(undefined, v1.model.schema);
    expect(diff.statements.filter((statement) => statement.startsWith("CREATE TABLE")).map((statement) => statement.split('"')[1])).toEqual([
      "einsdrei_users",
      "einsdrei_sessions",
      "einsdrei_auth_tokens",
      "einsdrei_api_tokens",
      "einsdrei_recovery_codes",
      "einsdrei_login_events",
      "einsdrei_rate_limits",
      "einsdrei_media_folders",
      "einsdrei_media",
      "einsdrei_changes",
      "einsdrei_content_types",
      "einsdrei_schema_log",
      "einsdrei_audit_log",
      "einsdrei_scheduled",
      "faqs",
      "faqs_versions",
      "site_settings",
      "site_settings_social",
      "site_settings_versions",
    ]);
    expect(diffSchemas(v1.model.schema, v1.model.schema).statements).toEqual([]);
  });
});
