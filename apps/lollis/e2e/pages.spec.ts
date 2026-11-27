/**
 * Übrige Seiten von lollis.ch: Profile (Übersicht, Demnächst, Detail mit Galerie), Preise, FAQ, Jobs,
 * Kontakt, Datenschutz, Weiterleitungen alter Adressen und Seite «nicht gefunden».
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { testCms } from "./helpers";
import { E2E_URL } from "./env";

const AXE_SOURCE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const IMAGE = path.resolve(import.meta.dirname, "fixtures/stimmung.jpg");

async function axe(page: Page): Promise<string[]> {
  await page.addScriptTag({ content: AXE_SOURCE });
  return page.evaluate(async () => {
    const runner = (window as unknown as { axe: { run: (context: Document, options: object) => Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }> } }).axe;
    const result = await runner.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] });
    return result.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`);
  });
}

async function visitor(browser: Browser, options: { theme?: "dark" | "light"; width?: number } = {}) {
  const context = await browser.newContext({
    colorScheme: options.theme ?? "dark",
    reducedMotion: "reduce",
    viewport: { width: options.width ?? 1280, height: 900 },
  });
  await context.addCookies([{ name: "lollis_age", value: "1", url: E2E_URL }]);
  return { context, page: await context.newPage() };
}

const paragraph = (text: string) => ({ type: "doc" as const, content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

test.describe("Übrige Seiten", () => {
  test.beforeAll(async () => {
    const { cms } = testCms();
    if ((await cms.system.collections.pages.count({ where: { slug: { equals: "preise" } } })) > 0) {
      await cms.close();
      return;
    }
    const file = new Uint8Array(readFileSync(IMAGE));
    const photos = [];
    for (const index of [1, 2, 3]) {
      photos.push(await cms.system.media.upload({ file, filename: `lena-${String(index)}.jpg`, alt: `Lena, Foto ${String(index)}` }));
    }
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich" }).format(new Date());
    const later = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
    await cms.system.globals.company.update({
      status: "published",
      data: { name: "Lollis", street: "Teststrasse 1", postalCode: "8000", city: "Zürich", phone: "+41 00 000 00 00", openingHours: [{ days: "Mo–So", from: "10:00", until: "00:00" }] },
    });
    await cms.system.globals.promotions.update({
      status: "published",
      data: {
        notice: "Bezahlen mit TWINT",
        happyHour: { active: true, title: "Happy Hour", hours: "10–14 Uhr", offers: [{ duration: "30 Minuten", price: 80 }] },
        priceNotes: [{ text: "Gratis Parken." }],
      },
    });
    await cms.system.collections.profiles.create({
      status: "published",
      data: {
        name: "Lena",
        slug: "lena",
        tagline: "Neu im Haus",
        portrait: photos[0]?.id ?? null,
        gallery: photos.slice(1).map((photo) => ({ image: photo.id })),
        presence: { from: today, until: today },
        details: { age: 25, height: 168, origin: "Schweiz", tattoo: "nein" },
        services: [{ name: "Massage" }],
        extras: [{ name: "Fotoaufnahmen", price: 50 }],
      },
    });
    await cms.system.collections.profiles.create({
      status: "published",
      data: { name: "Nora", slug: "nora", portrait: photos[0]?.id ?? null, presence: { from: later, until: later } },
    });
    for (const [index, row] of [
      { name: "30 Minuten", category: "visit", price: 100, note: "2 mal Entspannen" },
      { name: "1 Stunde", category: "visit", price: 200, note: null },
      { name: "1 Stunde", category: "escort", price: 200, note: null },
      { name: "bis 5 Km", category: "travel", price: 30, note: null },
      { name: "Küsse", category: "included", price: null, note: null },
    ].entries()) {
      await cms.system.collections.services.create({ status: "published", data: { ...(row as { name: string; category: "visit" }), order: index } });
    }
    await cms.system.collections.faqs.create({ status: "published", data: { question: "Kann ich mit Karte zahlen?", answer: paragraph("Zurzeit nur bar oder TWINT."), order: 1 } });
    await cms.system.collections.jobs.create({ status: "published", data: { title: "Girls für unser Team", body: paragraph("Melde dich telefonisch."), order: 1 } });
    for (const page of [
      { title: "Girls diese Woche", slug: "girls", content: [{ type: "profiles", show: "current" }] },
      { title: "Girls demnächst", slug: "demnaechst", content: [{ type: "profiles", show: "upcoming" }] },
      { title: "Preise & Leistungen", slug: "preise", content: [{ type: "prices" }, { type: "happyHour" }] },
      { title: "FAQ", slug: "faq", intro: "Antworten auf häufige Fragen.", content: [{ type: "faqs" }] },
      { title: "Jobs", slug: "jobs", content: [{ type: "text", body: paragraph("Wir suchen Verstärkung.") }, { type: "jobs" }] },
      { title: "Kontakt", slug: "kontakt", content: [{ type: "visit" }] },
      { title: "Datenschutz", slug: "datenschutz", content: [{ type: "text", body: { type: "doc", content: [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Verantwortliche Stelle" }] }, ...paragraph("Lollis, Teststrasse 1").content] } }] },
    ]) {
      // Andere Testdateien legen teils Seiten mit derselben Adresse an (z. B. «jobs»): dann überschreiben.
      const [existing] = (await cms.system.collections.pages.find({ where: { slug: { equals: page.slug } }, trash: "include", limit: 1 })).docs;
      if (existing) {
        if (existing.deletedAt) {
          await cms.system.collections.pages.restore(existing.id);
        }
        await cms.system.collections.pages.update({ id: existing.id, status: "published", data: { intro: null, ...page } as never });
      } else {
        await cms.system.collections.pages.create({ status: "published", data: page as never });
      }
    }
    await cms.system.collections.pages.create({ data: { title: "Entwurf", slug: "geheim", content: [] } });
    await cms.system.collections.redirects.create({ data: { from: "/girl/lena", to: "/girls/lena", permanent: true } });
    await cms.close();
  });

  test("Profilübersicht und Demnächst: Karten mit Status; keine axe-Verstösse in beiden Themen", async ({ browser }) => {
    for (const theme of ["dark", "light"] as const) {
      for (const width of [375, 1280]) {
        const { context, page } = await visitor(browser, { theme, width });
        await page.goto("/girls");
        await expect(page.getByRole("heading", { level: 1, name: "Girls diese Woche" })).toBeVisible();
        const card = page.getByRole("link", { name: /Lena/ });
        await expect(card).toContainText("Diese Woche");
        await expect(page.getByRole("link", { name: /Nora/ })).toHaveCount(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        expect(await axe(page), `girls ${theme} ${String(width)}`).toEqual([]);
        await page.goto("/demnaechst");
        await expect(page.getByRole("link", { name: /Nora/ })).toContainText(/^Nora\s*Ab /);
        expect(await axe(page), `demnaechst ${theme} ${String(width)}`).toEqual([]);
        await context.close();
      }
    }
  });

  test("Profil-Detail: Galerie zum Wischen, Angaben, Anrufen; Altershinweis auch bei direktem Aufruf", async ({ browser }) => {
    const fresh = await browser.newContext();
    const direct = await fresh.newPage();
    await direct.goto("/girls/lena");
    await expect(direct.getByRole("dialog", { name: "Zutritt ab 18 Jahren" })).toBeVisible();
    await expect(direct).toHaveTitle("Lena – Lollis");
    await fresh.close();

    for (const theme of ["dark", "light"] as const) {
      const { context, page } = await visitor(browser, { theme, width: 375 });
      await page.goto("/girls/lena");
      await expect(page.getByRole("heading", { level: 1, name: "Lena" })).toBeVisible();
      const gallery = page.getByRole("list", { name: "Fotos von Lena" });
      await expect(gallery.getByRole("img")).toHaveCount(3);
      await expect(page.getByText("Bild 1 von 3")).toBeVisible();
      await page.getByRole("button", { name: "Nächstes Bild" }).click();
      await expect(page.getByText("Bild 2 von 3")).toBeVisible();
      await expect(page.getByRole("definition").filter({ hasText: "168 cm" })).toBeVisible();
      await expect(page.getByRole("row", { name: /Fotoaufnahmen/ })).toContainText("+ 50 CHF");
      await expect(page.getByRole("link", { name: "Anrufen +41 00 000 00 00" }).first()).toHaveAttribute("href", "tel:+41000000000");
      expect(await axe(page), `profil ${theme}`).toEqual([]);
      await context.close();
    }
  });

  test("Preise: Tabellen, Inklusivleistungen, Hinweise, Happy Hour; FAQ per Tastatur; Jobs, Kontakt, Datenschutz", async ({ browser }) => {
    for (const theme of ["dark", "light"] as const) {
      const { context, page } = await visitor(browser, { theme });
      await page.goto("/preise");
      const table = page.getByRole("table", { name: "Preise im Haus" });
      await expect(table.getByRole("row", { name: /30 Minuten/ })).toContainText("100 CHF");
      await expect(page.getByRole("table", { name: "Escort" })).toBeVisible();
      await expect(page.getByRole("table", { name: "Anfahrt" })).toBeVisible();
      await expect(page.getByText("Bezahlen mit TWINT").first()).toBeVisible();
      await expect(page.getByText("Gratis Parken.")).toBeVisible();
      await expect(page.getByRole("region", { name: "Happy Hour" })).toContainText("80 CHF");
      expect(await axe(page), `preise ${theme}`).toEqual([]);

      await page.goto("/faq");
      const question = page.getByText("Kann ich mit Karte zahlen?");
      await question.focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("Zurzeit nur bar oder TWINT.")).toBeVisible();
      expect(await axe(page), `faq ${theme}`).toEqual([]);

      for (const [url, heading] of [
        ["/jobs", "Jobs"],
        ["/kontakt", "Kontakt"],
        ["/datenschutz", "Datenschutz"],
      ] as const) {
        await page.goto(url);
        await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
        expect(await axe(page), `${url} ${theme}`).toEqual([]);
      }
      await context.close();
    }
  });

  test("Alte Adressen leiten weiter; Entwürfe und Unbekanntes ergeben «nicht gefunden»", async ({ browser, request }) => {
    const old = await request.get("/girl/lena/", { maxRedirects: 0 });
    expect([301, 308]).toContain(old.status());
    const { context, page } = await visitor(browser);
    await page.goto("/girl/lena/");
    await expect(page).toHaveURL(`${E2E_URL}/girls/lena`);
    for (const url of ["/geheim", "/gibt-es-nicht", "/girls/niemand"]) {
      const response = await page.goto(url);
      expect(response?.status(), url).toBe(404);
      await expect(page.getByRole("heading", { level: 1, name: "Diese Seite gibt es nicht" })).toBeVisible();
    }
    expect(await axe(page)).toEqual([]);
    await context.close();
    const sitemap = await (await request.get("/sitemap.xml")).text();
    expect(sitemap).toContain("/girls/lena");
    expect(sitemap).not.toContain("/geheim");
  });
});
