import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { defineCollection, defineConfig, defineGlobal, field } from "../src/index.js";
import { createTestDatabase, migrate, tempDir, testCms, type TestDatabase } from "./helpers/db.js";

const config = defineConfig({
  localization: { locales: [{ code: "de", label: "Deutsch" }, { code: "fr", label: "Français" }], defaultLocale: "de" },
  collections: [
    defineCollection({
      slug: "pages",
      fields: {
        title: field.text({ required: true, localized: true }),
        order: field.number(),
        links: field.list({ fields: { url: field.text() } }),
      },
    }),
  ],
  globals: [defineGlobal({ slug: "notice", fields: { text: field.text({ required: true, localized: true }) } })],
});

describe("Entwurf neben dem veröffentlichten Stand", () => {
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
    await database.drop();
    await migrations.remove();
  });

  it("hält Entwürfe pro Sprache; Veröffentlichen gilt für eine Sprache, gemeinsame Felder für alle", async () => {
    const pages = cms.system.collections.pages;
    const page = await pages.create({ data: { title: "Start", order: 1, links: [{ url: "/a" }] }, status: "published" });
    await pages.update({ id: page.id, locale: "fr", data: { title: "Accueil" }, status: "published" });

    await pages.update({ id: page.id, data: { title: "Start neu", order: 2 } });
    await pages.update({ id: page.id, locale: "fr", data: { title: "Accueil neuf", links: [{ url: "/b" }] } });
    expect(await pages.findById(page.id, { locale: "fr" })).toMatchObject({ title: "Accueil", order: 1 });
    // Gemeinsame Felder gelten im Entwurf für alle Sprachen.
    expect(await pages.findById(page.id, { draft: true })).toMatchObject({ title: "Start neu", order: 2, links: [{ url: "/b" }] });

    // Deutsch veröffentlichen: gemeinsame Felder gehen live, der französische Text bleibt Entwurf.
    await pages.update({ id: page.id, data: {}, status: "published" });
    expect(await pages.findById(page.id)).toMatchObject({ title: "Start neu", order: 2, hasDraft: true });
    expect(await pages.findById(page.id, { locale: "fr" })).toMatchObject({ title: "Accueil", links: [{ url: "/b" }] });
    expect(await pages.findById(page.id, { locale: "fr", draft: true })).toMatchObject({ title: "Accueil neuf" });

    await pages.update({ id: page.id, locale: "fr", data: {}, status: "published" });
    expect(await pages.findById(page.id, { locale: "fr" })).toMatchObject({ title: "Accueil neuf", hasDraft: false });

    // Eine Version enthält alle Sprachen: Version 2 = Französisch veröffentlicht, vor den Änderungen.
    const versions = await pages.versions(page.id);
    expect(versions.map((version) => version.number)).toEqual([4, 3, 2, 1]);
    await pages.restoreVersion(page.id, versions[2]?.id ?? "");
    expect(await pages.findById(page.id, { locale: "fr", draft: true })).toMatchObject({ title: "Accueil", order: 1, links: [{ url: "/a" }] });
  });

  it("verwirft einen Entwurf und nimmt einen Eintrag von der Website", async () => {
    const pages = cms.system.collections.pages;
    const page = await pages.create({ data: { title: "Jobs" }, status: "published" });
    await pages.update({ id: page.id, data: { title: "Jobs (Entwurf)" } });
    expect(await pages.discardDraft(page.id)).toMatchObject({ title: "Jobs", hasDraft: false });

    await pages.update({ id: page.id, data: { title: "Jobs offline" } });
    const offline = await pages.unpublish(page.id);
    expect(offline).toMatchObject({ status: "draft", title: "Jobs offline", hasDraft: false });
    expect(await cms.as(null).collections.pages.findById(page.id)).toBeNull();
    await expect(pages.unpublish(page.id)).rejects.toMatchObject({ code: "conflict" });
  });

  it("Einzeleinträge: Entwurf, Versionen und Zurückholen", async () => {
    const notice = cms.system.globals.notice;
    await notice.update({ data: { text: "Ab 18" }, status: "published" });
    await notice.update({ data: { text: "Ab 18 Jahren" }, status: "published" });
    await notice.update({ data: { text: "Entwurf" } });
    expect((await cms.as(null).globals.notice.get()).text).toBe("Ab 18 Jahren");
    expect(await cms.as(null).globals.notice.get({ draft: true })).toMatchObject({ text: "Ab 18 Jahren", hasDraft: false });

    const versions = await notice.versions();
    expect(versions.map((version) => version.number)).toEqual([2, 1]);
    const restored = await notice.restoreVersion(versions[1]?.id ?? "");
    expect(restored).toMatchObject({ text: "Ab 18", hasDraft: true });
    expect((await notice.discardDraft()).text).toBe("Ab 18 Jahren");
  });
});
