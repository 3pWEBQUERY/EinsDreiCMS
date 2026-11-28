import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { contrastRatio, defineCollection, defineConfig, field, hasErrorCode, siteSettings, SITE_SETTINGS, type AuthUser, type FieldIssue } from "../src/index.js";
import { createTestDatabase, migrate, tempDir, type TestDatabase, testCms } from "./helpers/db.js";

const config = defineConfig({
  collections: [defineCollection({ slug: "pages", fields: { title: field.text() } })],
  localization: { locales: [{ code: "de", label: "Deutsch" }, { code: "fr", label: "Français" }], defaultLocale: "de" },
  settings: {
    colors: {
      light: { surfaces: ["#faf6f2", "#ffffff"], onAccent: "#ffffff" },
      dark: { surfaces: ["#121013", "#1c181d"], onAccent: "#121013" },
    },
  },
});

function issuesOf(error: unknown): readonly FieldIssue[] {
  return hasErrorCode(error, "validation") ? (error as unknown as { issues: readonly FieldIssue[] }).issues : [];
}

describe("Einstellungen der Website", () => {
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
    editor = (await cms.auth.inviteUser("system", { email: "redaktion@example.ch", role: "editor" })).user;
  });

  afterAll(async () => {
    await migrations.remove();
    await database.drop();
  });

  it("bringt jeder Konfiguration den Einzeleintrag «Einstellungen» mit; abschaltbar", () => {
    expect((config.globals as unknown as readonly { slug: string }[]).map((global) => global.slug)).toContain(SITE_SETTINGS);
    expect(config.siteSettings).toBe(true);
    const without = defineConfig({ collections: [defineCollection({ slug: "pages", fields: { title: field.text() } })], settings: false });
    const slugs = (without.globals as unknown as readonly { slug: string }[]).map((global) => global.slug);
    expect(slugs).not.toContain(SITE_SETTINGS);
  });

  it("nur Administratoren ändern die Einstellungen; Besucher lesen sie; leer liefert der Helfer Standardwerte", async () => {
    expect(await siteSettings(cms.as(null))).toMatchObject({ brand: { siteName: null, logoLight: null }, seo: { noIndex: false }, social: [] });
    const denied = await cms
      .as(editor)
      .global(SITE_SETTINGS)
      ?.update({ data: { brand: { siteName: "Lollis" } } })
      .catch((error: unknown) => error);
    expect(hasErrorCode(denied, "forbidden")).toBe(true);
    await cms.as(admin).global(SITE_SETTINGS)?.update({
      data: {
        brand: { siteName: "Lollis Zürich" },
        seo: { titleSuffix: "Lollis", description: "Diskret und stilvoll.", noIndex: true },
        social: [{ network: "instagram", url: "https://instagram.com/lollis" }],
      },
    });
    await cms.as(admin).global(SITE_SETTINGS)?.update({ locale: "fr", data: { seo: { description: "Discret et élégant." } } });
    const de = await siteSettings(cms.as(null));
    expect(de).toMatchObject({ brand: { siteName: "Lollis Zürich" }, seo: { titleSuffix: "Lollis", description: "Diskret und stilvoll.", noIndex: true } });
    expect(de.social).toMatchObject([{ network: "instagram", url: "https://instagram.com/lollis" }]);
    expect((await siteSettings(cms.as(null), { locale: "fr" })).seo.description).toBe("Discret et élégant.");
  });

  it("prüft Farben auf Hex-Wert und WCAG-Kontrast (4.5:1) gegen Hintergründe und Schrift; Links nur mit https", async () => {
    const api = cms.as(admin).global(SITE_SETTINGS);
    const weak = await api?.update({ data: { colors: { accentLight: "#f0c0d0", accentDark: "rot" } } }).catch((error: unknown) => error);
    const issues = issuesOf(weak);
    // Zu blass: zu wenig Kontrast zum Hintergrund und zur weissen Schrift darauf.
    expect(issues.map((issue) => issue.path)).toEqual(["colors.accentLight", "colors.accentLight", "colors.accentDark"]);
    expect(issues[0]?.message).toMatch(/^Zu wenig Kontrast zum Hintergrund: \d\.\d:1, nötig sind 4\.5:1$/);
    expect(issues[1]?.message).toMatch(/^Zu wenig Kontrast zur Schrift auf der Farbe: \d\.\d:1, nötig sind 4\.5:1$/);
    expect(issues[2]?.message).toBe("Farbe als Hex-Wert mit sechs Stellen, z. B. #9e1b45");
    const http = await api?.update({ data: { social: [{ network: "facebook", url: "http://facebook.com/x" }] } }).catch((error: unknown) => error);
    expect(issuesOf(http)[0]?.path).toBe("social.0.url");
    await api?.update({ data: { colors: { accentLight: "#9e1b45", accentDark: "#e0527a" } } });
    expect((await siteSettings(cms.as(null))).colors).toEqual({ accentLight: "#9e1b45", accentDark: "#e0527a" });
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
  });

  it("eigene Inhaltstypen können die Kennung der Einstellungen nicht verwenden", async () => {
    await cms.ready();
    const error = await cms.schema
      .plan("system", { kind: "global", slug: SITE_SETTINGS, labels: { singular: { de: "X" }, plural: { de: "X" } }, drafts: false, fields: [{ id: "aaaaaa1", name: "x", label: { de: "X" }, type: "text" }] })
      .catch((caught: unknown) => caught);
    expect(issuesOf(error)[0]?.path).toBe("slug");
  });
});
