/**
 * Abnahme Etappe 1 (PRD): Ein Inhaltstyp «Seite» mit fünf Feldtypen lässt sich
 * definieren, migrieren, anlegen, lesen, ändern und löschen. Tests laufen gegen
 * eine echte Postgres-Instanz.
 */
import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { defineCollection, defineConfig, field, type RichTextDocument } from "../src/index.js";
import { createTestDatabase, migrate, tempDir, type TestDatabase, testCms } from "./helpers/db.js";

const body: RichTextDocument = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Willkommen bei uns." }] }],
};

const pages = defineCollection({
  slug: "pages",
  labels: { singular: "Seite", plural: "Seiten" },
  fields: {
    title: field.text({ label: "Titel", required: true, maxLength: 120 }),
    slug: field.text({ label: "Adresse", required: true, unique: true }),
    body: field.richText({ label: "Inhalt" }),
    order: field.number({ label: "Reihenfolge", integer: true, min: 0 }),
    publishedOn: field.date({ label: "Erscheinungsdatum", mode: "date" }),
    template: field.select({
      label: "Vorlage",
      options: [
        { value: "standard", label: "Standard" },
        { value: "landing", label: "Landingpage" },
      ],
      defaultValue: "standard",
    }),
  },
});

const config = defineConfig({ collections: [pages] });

describe("Abnahme Etappe 1: Inhaltstyp «Seite»", () => {
  let database: TestDatabase;
  let migrations: { dir: string; remove: () => Promise<void> };
  let cms: ReturnType<typeof testCms<typeof config.collections, typeof config.globals>>;

  beforeAll(async () => {
    database = await createTestDatabase();
    migrations = await tempDir();
  });

  afterAll(async () => {
    await migrations.remove();
    await database.drop();
  });

  it("erzeugt aus der Definition eine SQL-Migration mit echten Spalten und führt sie aus", async () => {
    const file = await migrate(config, database.pool, migrations.dir);
    expect(file).toMatch(/0001_initial\.sql$/);
    const sql = await readFile(file ?? "", "utf8");
    expect(sql).toContain('CREATE TABLE "pages"');
    expect(sql).toContain('"title" text');
    expect(sql).toContain('"body" jsonb');
    expect(sql).toContain('"order" integer');
    expect(sql).toContain('"published_on" date');
    expect(sql).toContain(`"template" IN ('standard', 'landing')`);
    expect(sql).toContain('CREATE UNIQUE INDEX "pages_slug_key"');

    const columns = await database.pool.query<{ column_name: string; data_type: string }>(
      "SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'pages' ORDER BY ordinal_position",
    );
    expect(Object.fromEntries(columns.rows.map((row) => [row.column_name, row.data_type]))).toEqual({
      id: "uuid",
      status: "text",
      title: "text",
      slug: "text",
      body: "jsonb",
      order: "integer",
      published_on: "date",
      template: "text",
      author_id: "uuid",
      created_at: "timestamp with time zone",
      updated_at: "timestamp with time zone",
      deleted_at: "timestamp with time zone",
      draft: "jsonb",
      draft_updated_at: "timestamp with time zone",
      draft_author_id: "uuid",
      published_at: "timestamp with time zone",
    });
    cms = testCms(config, database.pool);
  });

  let id = "";

  it("legt eine Seite an und liest sie typisiert zurück", async () => {
    const created = await cms.system.collections.pages.create({
      data: { title: "Startseite", slug: "start", body, order: 1, publishedOn: "2026-11-27" },
    });
    id = created.id;
    expect(created).toMatchObject({
      status: "draft",
      title: "Startseite",
      slug: "start",
      body,
      order: 1,
      publishedOn: "2026-11-27",
      template: "standard",
      deletedAt: null,
    });
    expect(created.createdAt).toBeInstanceOf(Date);

    const read = await cms.system.collections.pages.findById(id);
    expect(read?.title).toBe("Startseite");
    const list = await cms.system.collections.pages.find({ where: { slug: { equals: "start" } } });
    expect(list.totalDocs).toBe(1);
    expect(list.docs[0]?.id).toBe(id);
  });

  it("ändert eine Seite teilweise und veröffentlicht sie", async () => {
    const updated = await cms.system.collections.pages.update({
      id,
      data: { title: "Willkommen", template: "landing" },
      status: "published",
    });
    expect(updated).toMatchObject({ title: "Willkommen", slug: "start", template: "landing", status: "published", order: 1 });
    expect(updated.updatedAt.getTime()).toBeGreaterThanOrEqual(updated.createdAt.getTime());
    const published = await cms.system.collections.pages.find({ status: "published" });
    expect(published.docs.map((doc) => doc.title)).toEqual(["Willkommen"]);
  });

  it("weist ungültige Eingaben serverseitig mit Fehler am Feld ab", async () => {
    await expect(
      cms.system.collections.pages.create({ data: { title: "x".repeat(121), slug: "zu-lang", order: -1 } }),
    ).rejects.toMatchObject({
      issues: expect.arrayContaining([
        expect.objectContaining({ path: "title" }),
        expect.objectContaining({ path: "order" }),
      ]) as unknown,
    });
    await expect(cms.system.collections.pages.create({ data: { title: "Doppelt", slug: "start" } })).rejects.toMatchObject({
      issues: [{ path: "slug", message: expect.stringContaining("bereits vergeben") as unknown }],
    });
  });

  it("löscht eine Seite in den Papierkorb, stellt sie wieder her und löscht sie endgültig", async () => {
    await cms.system.collections.pages.delete(id);
    expect(await cms.system.collections.pages.findById(id)).toBeNull();
    expect((await cms.system.collections.pages.find({ trash: "only" })).docs.map((doc) => doc.id)).toEqual([id]);

    const restored = await cms.system.collections.pages.restore(id);
    expect(restored.deletedAt).toBeNull();
    expect(await cms.system.collections.pages.findById(id)).not.toBeNull();

    await cms.system.collections.pages.delete(id);
    await cms.system.collections.pages.purge(id);
    expect(await cms.system.collections.pages.findById(id, { includeTrash: true })).toBeNull();
    const rows = await database.pool.query("SELECT count(*)::int AS count FROM pages");
    expect(rows.rows[0]).toEqual({ count: 0 });
  });
});
