/**
 * Etappe 5: Mehrsprachigkeit, SEO, Zwischenspeicher. Abnahme (PRD): Eine Seite in Deutsch und Französisch
 * mit korrekten hreflang-Angaben. Nach dem Veröffentlichen ist die Änderung innert Sekunden live.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { expect, test, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import { ADMIN, PASSWORD, testCms } from "./helpers";
import { E2E_URL } from "./env";

const AXE_SOURCE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const SLUG = "sprachen";
const IMAGE = path.resolve(import.meta.dirname, "fixtures/stimmung.jpg");
let pageId = "";

async function axe(page: Page): Promise<string[]> {
  await page.addScriptTag({ content: AXE_SOURCE });
  return page.evaluate(async () => {
    const runner = (window as unknown as { axe: { run: (context: Document, options: object) => Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }> } }).axe;
    const result = await runner.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] });
    return result.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`);
  });
}

async function visitor(browser: Browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  await context.addCookies([{ name: "lollis_age", value: "1", url: E2E_URL }]);
  return { context, page: await context.newPage() };
}

/** hreflang-Angaben im Kopf der Seite, als «Sprache → Adresse». */
async function hreflang(page: Page): Promise<Record<string, string>> {
  const links = await page.locator('head link[rel="alternate"][hreflang]').evaluateAll((elements) =>
    elements.map((element) => [element.getAttribute("hreflang") ?? "", new URL(element.getAttribute("href") ?? "", location.href).pathname]),
  );
  return Object.fromEntries(links) as Record<string, string>;
}

const canonical = (page: Page) => page.locator('head link[rel="canonical"]').evaluate((element) => new URL(element.getAttribute("href") ?? "", location.href).pathname);

/** Als Administratorin über die Schnittstelle (wie Verwaltung und Editor). */
async function admin(request: APIRequestContext) {
  const login = await request.post("/api/v1/auth/login", { data: { email: ADMIN.email, password: PASSWORD }, headers: { origin: E2E_URL } });
  expect(login.status()).toBe(200);
  return async (locale: string, data: Record<string, unknown>) => {
    const current = (await (await request.get(`/api/v1/pages/${pageId}?draft=true&locale=${locale}`)).json()) as { updatedAt: string };
    const response = await request.patch(`/api/v1/pages/${pageId}`, {
      data: { locale, status: "published", data, expectedUpdatedAt: current.updatedAt },
      headers: { origin: E2E_URL },
    });
    expect(response.status(), await response.text()).toBe(200);
  };
}

test.describe("Sprachen, SEO und Zwischenspeicher", () => {
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async () => {
    const { cms } = testCms();
    const pages = cms.system.collections.pages;
    const [existing] = (await pages.find({ where: { slug: { in: [SLUG, "sprachen-neu"] } }, trash: "include", limit: 1 })).docs;
    if (existing) {
      await pages.delete(existing.id).catch(() => undefined);
      await pages.purge(existing.id);
    }
    for (const redirect of (await cms.system.collections.redirects.find({ where: { from: { contains: "sprachen" } }, pagination: false })).docs) {
      await cms.system.collections.redirects.delete(redirect.id);
      await cms.system.collections.redirects.purge(redirect.id);
    }
    // Firmendaten (strukturierte Daten) und ein Profil (Sitemap), wie in den übrigen Tests.
    await cms.system.globals.company.update({
      status: "published",
      data: { name: "Lollis", street: "Teststrasse 1", postalCode: "8000", city: "Zürich", phone: "+41 00 000 00 00", openingHours: [{ days: "Mo–So", from: "10:00", until: "00:00" }] },
    });
    if ((await cms.system.collections.profiles.count({ where: { slug: { equals: "ella" } } })) === 0) {
      const photo = await cms.system.media.upload({ file: new Uint8Array(readFileSync(IMAGE)), filename: "ella.jpg", alt: "Ella, Porträt" });
      await cms.system.collections.profiles.create({ status: "published", data: { name: "Ella", slug: "ella", portrait: photo.id } });
    }
    const paragraph = (text: string) => ({ type: "doc" as const, content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
    const page = await pages.create({
      status: "published",
      data: { title: "Willkommen bei Lollis", slug: SLUG, intro: "Diskret und stilvoll.", content: [{ type: "text", body: paragraph("Ein Haus mit Stil.") }] },
    });
    await pages.update({
      id: page.id,
      locale: "fr",
      status: "published",
      data: { title: "Bienvenue chez Lollis", intro: "Discret et élégant.", content: [{ type: "text", body: paragraph("Une maison avec du style.") }] },
    });
    pageId = page.id;
    await cms.close();
  });

  test("Abnahme: Seite auf Deutsch und Französisch mit hreflang; ohne Übersetzung kanonisch auf Deutsch", async ({ browser }) => {
    const { context, page } = await visitor(browser);
    const expected = { "de-CH": `/${SLUG}`, "fr-CH": `/fr/${SLUG}`, "x-default": `/${SLUG}` };

    await page.goto(`/${SLUG}`);
    await expect(page.locator("html")).toHaveAttribute("lang", "de-CH");
    await expect(page.getByRole("heading", { level: 1, name: "Willkommen bei Lollis" })).toBeVisible();
    expect(await hreflang(page)).toEqual(expected);
    expect(await canonical(page)).toBe(`/${SLUG}`);
    expect(await axe(page)).toEqual([]);

    await page.goto(`/fr/${SLUG}`);
    await expect(page.locator("html")).toHaveAttribute("lang", "fr-CH");
    await expect(page.getByRole("heading", { level: 1, name: "Bienvenue chez Lollis" })).toBeVisible();
    await expect(page.getByText("Une maison avec du style.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Aller au contenu" })).toBeAttached();
    expect(await hreflang(page)).toEqual(expected);
    expect(await canonical(page)).toBe(`/fr/${SLUG}`);
    const languages = page.getByRole("navigation", { name: "Langue" });
    const toggle = languages.getByRole("button", { name: "Langue: FR – Français" });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(languages.getByRole("link")).toHaveCount(0);
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(languages.getByRole("link", { name: "Français" })).toHaveAttribute("aria-current", "true");
    await expect(languages.getByRole("link", { name: "Deutsch" })).toHaveAttribute("href", `/${SLUG}`);
    expect(await axe(page)).toEqual([]);
    // Klick daneben schliesst die Liste.
    await page.getByRole("heading", { level: 1 }).click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(await axe(page)).toEqual([]);

    // Englisch ist nicht übersetzt: deutscher Inhalt, als Deutsch ausgezeichnet, kanonisch die deutsche Seite.
    await page.goto(`/en/${SLUG}`);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByText("This page has not been translated yet and is shown in German.")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Willkommen bei Lollis" })).toBeVisible();
    await expect(page.locator('[lang="de-CH"]').filter({ has: page.getByRole("heading", { level: 1 }) })).toHaveCount(1);
    expect(await canonical(page)).toBe(`/${SLUG}`);
    expect(await hreflang(page)).toEqual(expected);
    expect(await axe(page)).toEqual([]);

    // /de/… gibt es nicht doppelt: dauerhaft auf die Adresse ohne Präfix.
    const response = await page.request.get(`/de/${SLUG}`, { maxRedirects: 0 });
    expect(response.status()).toBe(308);
    expect(response.headers().location).toBe(`/${SLUG}`);
    await context.close();
  });

  test("Sprachwahl im Kopf: Knopf mit Liste, per Tastatur bedienbar (Enter, Tab, Escape) und im Handy-Menü", async ({ browser }) => {
    const { context, page } = await visitor(browser);
    await page.goto(`/${SLUG}`);
    const toggle = page.getByRole("button", { name: "Sprache: DE – Deutsch" });
    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Deutsch" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "English" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toBeFocused();

    // Fokus verlässt die Liste: sie schliesst sich.
    await page.keyboard.press("Enter");
    for (let index = 0; index < 5; index += 1) {
      await page.keyboard.press("Tab");
    }
    await expect(toggle).toHaveAttribute("aria-expanded", "false");

    // Auswahl wechselt die Sprache derselben Seite.
    await toggle.click();
    await page.getByRole("link", { name: "Français" }).click();
    await expect(page).toHaveURL(`${E2E_URL}/fr/${SLUG}`);

    // Handy: im aufgeklappten Menü öffnet die Liste unter dem Knopf, ohne Querscrollen.
    await page.setViewportSize({ width: 375, height: 800 });
    await page.getByRole("button", { name: "Ouvrir le menu" }).click();
    await page.getByRole("button", { name: "Langue: FR – Français" }).click();
    await expect(page.getByRole("link", { name: "Italiano" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(await axe(page)).toEqual([]);
    await context.close();
  });

  test("Abnahme: Nach dem Veröffentlichen ist die Änderung innert Sekunden live (Zwischenspeicher wird erneuert)", async ({ browser, request }) => {
    const { context, page } = await visitor(browser);
    // Besuch füllt den Zwischenspeicher.
    await page.goto(`/fr/${SLUG}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Bienvenue chez Lollis");
    const publish = await admin(request);
    await publish("fr", { title: "Bienvenue au Lollis" });
    const started = Date.now();
    await expect
      .poll(async () => {
        await page.goto(`/fr/${SLUG}`);
        return page.getByRole("heading", { level: 1 }).textContent();
      }, { timeout: 5_000, intervals: [250] })
      .toBe("Bienvenue au Lollis");
    expect(Date.now() - started).toBeLessThan(5_000);
    // Deutsch bleibt, wie es war.
    await page.goto(`/${SLUG}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Willkommen bei Lollis");
    await context.close();
  });

  test("Neue Adresse beim Veröffentlichen: alte leitet automatisch weiter, in jeder übersetzten Sprache", async ({ browser, request }) => {
    const publish = await admin(request);
    await publish("de", { slug: "sprachen-neu" });
    for (const [from, to] of [
      [`/${SLUG}`, "/sprachen-neu"],
      [`/fr/${SLUG}`, "/fr/sprachen-neu"],
    ] as const) {
      const response = await request.get(from, { maxRedirects: 0, headers: { cookie: "lollis_age=1" } });
      expect(response.status(), from).toBe(308);
      expect(response.headers().location, from).toBe(to);
    }
    const { context, page } = await visitor(browser);
    await page.goto(`/fr/${SLUG}`);
    await expect(page).toHaveURL(`${E2E_URL}/fr/sprachen-neu`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Bienvenue au Lollis");
    await context.close();
    // Zurück auf die erste Adresse: keine Schleife.
    await publish("de", { slug: SLUG });
    expect((await request.get(`/${SLUG}`, { maxRedirects: 0, headers: { cookie: "lollis_age=1" } })).status()).toBe(200);
  });

  test("Sitemap mit Sprachfassungen, robots.txt, strukturierte Daten", async ({ request, browser }) => {
    const sitemap = await (await request.get("/sitemap.xml")).text();
    expect(sitemap).toContain(`<loc>${E2E_URL}/fr/${SLUG}</loc>`);
    expect(sitemap).toContain(`hreflang="fr-CH" href="${E2E_URL}/fr/${SLUG}"`);
    expect(sitemap).not.toContain(`<loc>${E2E_URL}/en/${SLUG}</loc>`);
    expect(sitemap).toContain(`<loc>${E2E_URL}/it/girls/ella</loc>`);
    expect(await (await request.get("/robots.txt")).text()).toContain(`Sitemap: ${E2E_URL}/sitemap.xml`);

    const { context, page } = await visitor(browser);
    await page.goto("/it");
    await expect(page.locator("html")).toHaveAttribute("lang", "it-CH");
    const data = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent()) ?? "{}") as Record<string, unknown>;
    expect(data).toMatchObject({ "@type": "LocalBusiness", name: "Lollis", url: `${E2E_URL}/it`, address: { addressLocality: "Zürich" } });
    expect(data.openingHours).toEqual(["Mo-Su 10:00-24:00"]);
    await context.close();
  });

  test("Live-Bearbeitung auf /fr speichert Französisch, Deutsch bleibt unberührt", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    const login = await page.request.post("/api/v1/auth/login", { data: { email: ADMIN.email, password: PASSWORD }, headers: { origin: E2E_URL } });
    expect(login.status()).toBe(200);
    await page.goto(`/fr/${SLUG}`);
    await expect(page.locator('.ed-live-ui[data-ready="true"]')).toHaveCount(1);
    await expect(page.locator(".ed-live-bar__locale")).toContainText("FR");
    const title = page.locator('[data-ed-field="title"]');
    await title.click();
    await page.keyboard.press("End");
    await page.keyboard.type(" !");
    await page.keyboard.press("Enter");
    await expect(page.locator(".ed-live-bar__status")).toContainText("Entwurf gespeichert um");
    const { cms } = testCms();
    const fr = await cms.system.collections.pages.findById(pageId, { locale: "fr", draft: true });
    const de = await cms.system.collections.pages.findById(pageId, { locale: "de", draft: true });
    await cms.close();
    expect(fr?.title).toBe("Bienvenue au Lollis !");
    expect(de?.title).toBe("Willkommen bei Lollis");
    await context.close();
  });
});
