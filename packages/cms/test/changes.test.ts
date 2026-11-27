import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { defineCollection, defineConfig, field, type ContentChange } from "../src/index.js";
import { createTestDatabase, migrate, tempDir, type TestDatabase, testCms } from "./helpers/db.js";

const prefix = (locale: string | undefined) => (locale && locale !== "de" ? `/${locale}` : "");

const config = defineConfig({
  collections: [
    defineCollection({
      slug: "pages",
      fields: { title: field.text({ localized: true }), slug: field.text({ required: true, unique: true, localized: true }) },
      url: (doc, { locale }) => (typeof doc.slug === "string" ? `${prefix(locale)}/${doc.slug}` : null),
    }),
    defineCollection({
      slug: "redirects",
      drafts: false,
      fields: { from: field.text({ required: true, unique: true }), to: field.text({ required: true }), permanent: field.checkbox() },
    }),
  ],
  localization: { locales: [{ code: "de", label: "Deutsch" }, { code: "fr", label: "Français" }], defaultLocale: "de" },
  redirects: { collection: "redirects" },
});

describe("Nach dem Speichern: Weiterleitungen und Benachrichtigung", () => {
  let database: TestDatabase;
  let migrations: { dir: string; remove: () => Promise<void> };
  const changes: ContentChange[] = [];
  let cms: ReturnType<typeof testCms<typeof config.collections, typeof config.globals>>;

  beforeAll(async () => {
    database = await createTestDatabase();
    migrations = await tempDir();
    await migrate(config, database.pool, migrations.dir);
    cms = testCms(config, database.pool, undefined, undefined, { onChange: (change) => { changes.push(change); } });
  });

  afterAll(async () => {
    await migrations.remove();
    await database.drop();
  });

  const redirects = async () =>
    (await cms.system.collections.redirects.find({ sort: "from" })).docs.map((doc) => `${doc.from ?? ""} → ${doc.to ?? ""}${doc.permanent ? " (dauerhaft)" : ""}`);

  it("legt beim Veröffentlichen einer neuen Adresse eine Weiterleitung an – pro Sprache, ohne Ketten und Schleifen", async () => {
    const page = await cms.system.collections.pages.create({ status: "published", data: { title: "Preise", slug: "preise" } });
    await cms.system.collections.pages.update({ id: page.id, locale: "fr", status: "published", data: { title: "Prix", slug: "prix" } });
    expect(await redirects()).toEqual([]);

    // Entwurf ändert die Adresse noch nicht.
    await cms.system.collections.pages.update({ id: page.id, data: { slug: "tarife" } });
    expect(await redirects()).toEqual([]);
    await cms.system.collections.pages.update({ id: page.id, status: "published", data: {} });
    expect(await redirects()).toEqual(["/preise → /tarife (dauerhaft)"]);

    await cms.system.collections.pages.update({ id: page.id, locale: "fr", status: "published", data: { slug: "tarifs" } });
    expect(await redirects()).toEqual(["/fr/prix → /fr/tarifs (dauerhaft)", "/preise → /tarife (dauerhaft)"]);

    // Nochmals umbenannt: alte Weiterleitung zeigt direkt aufs neue Ziel (keine Kette).
    await cms.system.collections.pages.update({ id: page.id, status: "published", data: { slug: "kosten" } });
    expect(await redirects()).toEqual(["/fr/prix → /fr/tarifs (dauerhaft)", "/preise → /kosten (dauerhaft)", "/tarife → /kosten (dauerhaft)"]);

    // Zurück auf eine alte Adresse: deren Weiterleitung würde eine Schleife bilden und entfällt.
    await cms.system.collections.pages.update({ id: page.id, status: "published", data: { slug: "preise" } });
    expect(await redirects()).toEqual(["/fr/prix → /fr/tarifs (dauerhaft)", "/kosten → /preise (dauerhaft)", "/tarife → /preise (dauerhaft)"]);
  });

  it("meldet jede Änderung; sichtbar nur, was Besucher betrifft, mit den Adressen davor und danach", async () => {
    changes.length = 0;
    const page = await cms.system.collections.pages.create({ data: { title: "Neu", slug: "neu" } });
    await cms.system.collections.pages.update({ id: page.id, data: { title: "Neu 2" } });
    await cms.system.collections.pages.update({ id: page.id, status: "published", data: {} });
    await cms.system.collections.pages.update({ id: page.id, status: "published", data: { slug: "neuer" } });
    await cms.system.collections.pages.delete(page.id);
    const pageChanges = changes.filter((change) => change.slug === "pages").map((change) => [change.action, change.visible, change.urls.join(",")]);
    expect(pageChanges).toEqual([
      ["create", false, ""],
      ["update", false, ""],
      ["publish", true, "/neu"],
      ["publish", true, "/neu,/neuer"],
      ["delete", true, "/neuer"],
    ]);
    expect(changes.some((change) => change.slug === "redirects" && change.visible)).toBe(true);
  });

  it("zählt den Änderungsstand pro Inhaltstyp hoch – nur bei sichtbaren Änderungen, für alle Prozesse", async () => {
    const other = testCms(config, database.pool); // z. B. ein Skript oder eine zweite Instanz
    const before = await cms.contentVersions();
    const page = await other.system.collections.pages.create({ data: { title: "Zähler", slug: "zaehler" } });
    expect((await cms.contentVersions())["collection:pages"]).toBe(before["collection:pages"]);
    await other.system.collections.pages.update({ id: page.id, status: "published", data: {} });
    const after = await cms.contentVersions();
    const counter = (value: string | undefined) => Number((value ?? "0").split(".")[0]);
    expect(counter(after["collection:pages"])).toBe(counter(before["collection:pages"]) + 1);
    expect(after["collection:redirects"]).toBe(before["collection:redirects"]);
  });

  it("bricht das Speichern nicht ab, wenn die Benachrichtigung scheitert", async () => {
    const errors: unknown[] = [];
    const failing = testCms(config, database.pool, undefined, undefined, {
      onChange: () => {
        throw new Error("Cache nicht erreichbar");
      },
      onChangeError: (error) => errors.push(error),
    });
    const page = await failing.system.collections.pages.create({ status: "published", data: { title: "Robust", slug: "robust" } });
    expect(page.slug).toBe("robust");
    expect(errors).toHaveLength(1);
  });
});
