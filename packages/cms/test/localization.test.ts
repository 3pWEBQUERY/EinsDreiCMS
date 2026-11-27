import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { defineCollection, defineConfig, defineGlobal, field } from "../src/index.js";
import { createTestDatabase, migrate, tempDir, type TestDatabase, testCms } from "./helpers/db.js";

const pages = defineCollection({
  slug: "pages",
  fields: {
    title: field.text({ required: true, localized: true }),
    slug: field.text({ required: true, localized: true, unique: true }),
    order: field.number({ integer: true }),
    seo: field.group({ localized: true, fields: { description: field.text() } }),
    highlights: field.list({ localized: true, fields: { text: field.text() } }),
    related: field.relationship({ to: "pages", hasMany: true, localized: true }),
  },
});

const notice = defineGlobal({ slug: "notice", fields: { text: field.text({ localized: true, required: true }) } });

const config = defineConfig({
  collections: [pages],
  globals: [notice],
  localization: {
    locales: [
      { code: "de", label: "Deutsch" },
      { code: "fr", label: "Français" },
    ],
    defaultLocale: "de",
  },
});

describe("Mehrsprachigkeit im Datenmodell", () => {
  let database: TestDatabase;
  let migrations: { dir: string; remove: () => Promise<void> };
  let cms: ReturnType<typeof testCms<typeof config.collections, typeof config.globals>>;

  beforeAll(async () => {
    database = await createTestDatabase();
    migrations = await tempDir();
    await migrate(config, database.pool, migrations.dir);
    cms = testCms(config, database.pool);
  });

  afterAll(async () => {
    await migrations.remove();
    await database.drop();
  });

  it("legt übersetzbare Felder in einer Sprachtabelle mit echten Spalten ab", async () => {
    const columns = await database.pool.query<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_name = 'pages_locales' ORDER BY ordinal_position",
    );
    expect(columns.rows.map((row) => row.column_name)).toEqual(["id", "parent_id", "locale", "title", "slug", "seo_description"]);
    const listColumns = await database.pool.query<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_name = 'pages_highlights' ORDER BY ordinal_position",
    );
    expect(listColumns.rows.map((row) => row.column_name)).toContain("locale");
  });

  it("speichert pro Sprache und fällt bei fehlender Übersetzung auf die Standardsprache zurück", async () => {
    const page = await cms.system.collections.pages.create({
      data: { title: "Preise", slug: "preise", order: 2, seo: { description: "Unsere Preise" }, highlights: [{ text: "Happy Hour" }] },
    });
    await cms.system.collections.pages.update({ id: page.id, locale: "fr", data: { title: "Tarifs", slug: "tarifs" } });

    const de = await cms.system.collections.pages.findById(page.id);
    expect(de).toMatchObject({ title: "Preise", slug: "preise", order: 2 });

    const fr = await cms.system.collections.pages.findById(page.id, { locale: "fr" });
    expect(fr).toMatchObject({ title: "Tarifs", slug: "tarifs", order: 2, seo: { description: "Unsere Preise" } });
    expect(fr?.highlights.map((item) => item.text)).toEqual(["Happy Hour"]);

    const frOnly = await cms.system.collections.pages.findById(page.id, { locale: "fr", fallback: false });
    expect(frOnly).toMatchObject({ title: "Tarifs", seo: { description: null }, highlights: [] });
  });

  it("filtert und sortiert nach übersetzbaren Feldern in der gewünschten Sprache", async () => {
    const found = await cms.system.collections.pages.find({ locale: "fr", where: { slug: { equals: "tarifs" } } });
    expect(found.docs.map((doc) => doc.title)).toEqual(["Tarifs"]);
    const none = await cms.system.collections.pages.find({ where: { slug: { equals: "tarifs" } } });
    expect(none.totalDocs).toBe(0);
  });

  it("prüft Eindeutigkeit pro Sprache", async () => {
    await cms.system.collections.pages.create({ data: { title: "Tarifs DE", slug: "tarifs" } });
    await expect(
      cms.system.collections.pages.create({ data: { title: "Doppelt", slug: "preise" } }),
    ).rejects.toMatchObject({ issues: [{ path: "slug" }] });
  });

  it("erlaubt das Veröffentlichen einer Übersetzung, wenn die Standardsprache die Pflichtfelder füllt", async () => {
    const page = await cms.system.collections.pages.create({ data: { title: "Ambiente", slug: "ambiente" }, status: "published" });
    const fr = await cms.system.collections.pages.update({ id: page.id, locale: "fr", data: { order: 3 }, status: "published" });
    expect(fr.status).toBe("published");
    expect(fr.title).toBeNull();
  });

  it("lehnt unbekannte Sprachen ab", async () => {
    await expect(cms.system.collections.pages.find({ locale: "it" })).rejects.toMatchObject({ issues: [{ path: "locale" }] });
  });

  it("veröffentlicht nur die gewählte Sprache; Entwürfe anderer Sprachen bleiben liegen", async () => {
    const pages = cms.system.collections.pages;
    const page = await pages.create({ status: "published", data: { title: "Preise", slug: "preise-entwurf" } });
    await pages.update({ id: page.id, locale: "fr", data: { title: "Prix (Entwurf)", slug: "prix-entwurf" } });
    await pages.update({ id: page.id, locale: "de", data: { title: "Preise neu" } });
    // Deutsch veröffentlichen: Französisch bleibt Entwurf, Besucher sehen es nicht.
    await pages.update({ id: page.id, locale: "de", status: "published", data: {} });
    expect((await pages.findById(page.id, { locale: "de" }))?.title).toBe("Preise neu");
    expect((await pages.findById(page.id, { locale: "fr", fallback: false }))?.title).toBeNull();
    const working = await pages.findById(page.id, { locale: "fr", draft: true });
    expect(working).toMatchObject({ title: "Prix (Entwurf)", hasDraft: true });
    // Danach Französisch: jetzt ist auch der Entwurf erledigt.
    await pages.update({ id: page.id, locale: "fr", status: "published", data: {} });
    expect((await pages.findById(page.id, { locale: "fr" }))?.title).toBe("Prix (Entwurf)");
    expect((await pages.findById(page.id, { locale: "fr", draft: true }))?.hasDraft).toBe(false);
  });

  it("eine Übersetzung ohne eigene Liste übernimmt beim Veröffentlichen die Liste der Standardsprache als Pflicht", async () => {
    const strict = defineConfig({
      collections: [defineCollection({ slug: "forms", fields: { title: field.text({ localized: true }), rows: field.list({ localized: true, minRows: 1, fields: { label: field.text() } }) } })],
      localization: { locales: [{ code: "de", label: "Deutsch" }, { code: "fr", label: "Français" }], defaultLocale: "de" },
    });
    const db = await createTestDatabase();
    const dir = await tempDir();
    await migrate(strict, db.pool, dir.dir);
    const local = testCms(strict, db.pool);
    const form = await local.system.collections.forms.create({ status: "published", data: { title: "Kontakt", rows: [{ label: "Name" }] } });
    await local.system.collections.forms.update({ id: form.id, locale: "fr", status: "published", data: { title: "Contact" } });
    expect((await local.system.collections.forms.findById(form.id, { locale: "fr" }))?.rows.map((row) => row.label)).toEqual(["Name"]);
    await dir.remove();
    await db.drop();
  });

  it("übersetzt auch Einzeleinträge", async () => {
    await cms.system.globals.notice.update({ data: { text: "Zutritt ab 18 Jahren" }, status: "published" });
    await cms.system.globals.notice.update({ locale: "fr", data: { text: "Accès dès 18 ans" } });
    // Noch nicht veröffentlicht: Französisch fällt auf Deutsch zurück, der Entwurf liegt daneben.
    expect((await cms.system.globals.notice.get({ locale: "fr" })).text).toBe("Zutritt ab 18 Jahren");
    expect((await cms.system.globals.notice.get({ locale: "fr", draft: true })).text).toBe("Accès dès 18 ans");
    await cms.system.globals.notice.update({ locale: "fr", data: {}, status: "published" });
    expect((await cms.system.globals.notice.get()).text).toBe("Zutritt ab 18 Jahren");
    expect((await cms.system.globals.notice.get({ locale: "fr" })).text).toBe("Accès dès 18 ans");
  });
});
