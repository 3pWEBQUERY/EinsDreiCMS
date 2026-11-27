/**
 * Öffentliche Seite: Startseite in beiden Themen und drei Breiten, Altershinweis, Themen-Umschalter.
 * Die Testinhalte legt beforeAll über den Kern an (eigene Testdatenbank lollis_e2e).
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { testCms } from "./helpers";
import { E2E_URL } from "./env";

const AXE_SOURCE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const IMAGE = path.resolve(import.meta.dirname, "fixtures/stimmung.jpg");
const WIDTHS = [375, 768, 1280] as const;

async function axe(page: Page): Promise<string[]> {
  await page.addScriptTag({ content: AXE_SOURCE });
  return page.evaluate(async () => {
    const runner = (window as unknown as { axe: { run: (context: Document, options: object) => Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }> } }).axe;
    const result = await runner.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] });
    return result.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`);
  });
}

async function confirmAge(context: BrowserContext): Promise<void> {
  await context.addCookies([{ name: "lollis_age", value: "1", url: E2E_URL }]);
}

test.describe("Öffentliche Seite", () => {
  test.beforeAll(async () => {
    const { cms } = testCms();
    // Nach einem Fehlschlag startet Playwright einen neuen Arbeitsprozess und ruft beforeAll erneut auf.
    if ((await cms.system.collections.pages.count({ where: { slug: { equals: "start" } } })) > 0) {
      await cms.close();
      return;
    }
    const file = new Uint8Array(readFileSync(IMAGE));
    const hero = await cms.system.media.upload({ file, filename: "stimmung.jpg", alt: "Warmes Licht in der Bar" });
    const portrait = await cms.system.media.upload({ file, filename: "profil.jpg", alt: "Mia, Porträt" });
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich" }).format(new Date());
    const later = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);
    await cms.system.globals.company.update({
      status: "published",
      data: {
        name: "Lollis",
        street: "Teststrasse 1",
        postalCode: "8000",
        city: "Zürich",
        phone: "+41 00 000 00 00",
        openingHours: [{ days: "Mo–So", from: "10:00", until: "00:00" }],
      },
    });
    await cms.system.globals.promotions.update({
      status: "published",
      data: { notice: "Testhinweis", happyHour: { active: true, title: "Happy Hour", hours: "10–14 Uhr", offers: [{ duration: "30 Minuten", price: 80 }] } },
    });
    await cms.system.globals.navigation.update({
      status: "published",
      data: { main: [{ label: "Girls", href: "/girls" }, { label: "Preise", href: "/preise" }], footer: [{ label: "Datenschutz", href: "/datenschutz" }] },
    });
    await cms.system.globals["age-gate"].update({
      status: "published",
      data: { title: "Zutritt ab 18 Jahren", text: "Bitte bestätige dein Alter.", confirmLabel: "Ich bin 18 oder älter", leaveLabel: "Verlassen", leaveUrl: "https://example.org/", days: 30 },
    });
    for (const [name, presence] of [
      ["Mia", { from: today, until: today }],
      ["Zoe", { from: later, until: later }],
    ] as const) {
      await cms.system.collections.profiles.create({ status: "published", data: { name, slug: name.toLowerCase(), portrait: portrait.id, presence } });
    }
    await cms.system.collections.testimonials.create({ status: "published", data: { author: "Gast", quote: "Sehr gepflegt.", order: 1 } });
    await cms.system.collections.pages.create({
      status: "published",
      data: {
        title: "Start",
        slug: "start",
        seo: { title: "Lollis – Test", description: "Beschreibung für Suchmaschinen" },
        content: [
          { type: "hero", eyebrow: "Bad Zurzach", heading: "Willkommen", image: hero.id, primary: { label: "Girls diese Woche", href: "/girls" }, secondary: { label: "Preise", href: "/preise" } },
          { type: "profiles", heading: "Diese Woche", show: "current" },
          { type: "happyHour" },
          { type: "testimonials", heading: "Bewertungen" },
          { type: "visit", heading: "Öffnungszeiten" },
        ],
      },
    });
    await cms.close();
  });

  test("Altershinweis: erster Besuch, Inhalt unscharf und nicht bedienbar; Titel bleibt für Suchmaschinen", async ({ page }) => {
    await page.goto("/");
    const gate = page.getByRole("dialog", { name: "Zutritt ab 18 Jahren" });
    await expect(gate).toBeVisible();
    await expect(gate).toHaveAccessibleDescription("Bitte bestätige dein Alter.");
    await expect(gate.getByRole("button", { name: "Ich bin 18 oder älter" })).toBeFocused();
    await expect(page.locator("[data-gate-content]")).toHaveAttribute("inert", "");
    await expect(page).toHaveTitle("Lollis – Test");
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", "Beschreibung für Suchmaschinen");
    // Escape schliesst nicht; Tab bleibt im Dialog.
    await page.keyboard.press("Escape");
    await expect(gate).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(gate.getByRole("link", { name: "Verlassen" })).toBeFocused();
    await expect(gate.getByRole("link", { name: "Verlassen" })).toHaveAttribute("href", "https://example.org/");
    expect(await axe(page)).toEqual([]);

    await gate.getByRole("button", { name: "Ich bin 18 oder älter" }).click();
    await expect(gate).toHaveCount(0);
    await expect(page.locator("[data-gate-content]")).not.toHaveAttribute("inert", "");
    await page.reload();
    await expect(page.getByRole("dialog", { name: "Zutritt ab 18 Jahren" })).toHaveCount(0);
    const cookie = (await page.context().cookies()).find((candidate) => candidate.name === "lollis_age");
    expect(cookie?.value).toBe("1");
    // 30 Tage (± eine Minute)
    expect(Math.abs((cookie?.expires ?? 0) - (Date.now() / 1000 + 30 * 86_400))).toBeLessThan(60);
  });

  test("Altershinweis: nach Ablauf wieder; ohne JavaScript bestätigt das Formular", async ({ browser }) => {
    const expired = await browser.newContext();
    await expired.addCookies([{ name: "lollis_age", value: "1", url: E2E_URL, expires: Math.floor(Date.now() / 1000) - 60 }]);
    const page = await expired.newPage();
    await page.goto("/");
    await expect(page.getByRole("dialog", { name: "Zutritt ab 18 Jahren" })).toBeVisible();
    await expired.close();

    const noScript = await browser.newContext({ javaScriptEnabled: false });
    const plain = await noScript.newPage();
    await plain.goto("/");
    await plain.getByRole("button", { name: "Ich bin 18 oder älter" }).click();
    await expect(plain).toHaveURL(`${E2E_URL}/`);
    await expect(plain.getByRole("dialog", { name: "Zutritt ab 18 Jahren" })).toHaveCount(0);
    await noScript.close();
  });

  for (const theme of ["dark", "light"] as const) {
    test(`Startseite im ${theme === "dark" ? "dunklen" : "hellen"} Thema: keine axe-Verstösse bei 375, 768 und 1280 px, kein Querscrollen`, async ({ browser }) => {
      // Kontraste im Endzustand messen: ohne Einblend-Animation (sonst zählt axe halb transparente Abschnitte).
      const context = await browser.newContext({ colorScheme: theme, reducedMotion: "reduce" });
      await confirmAge(context);
      const page = await context.newPage();
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto("/");
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await expect(page.getByRole("heading", { level: 1, name: "Willkommen" })).toBeVisible();
        await expect(page.getByRole("link", { name: /Mia/ })).toBeVisible();
        await expect(page.getByRole("link", { name: /Zoe/ })).toHaveCount(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        // Mobil bleibt «Anrufen» als Leiste unten, auf dem Desktop steht es in der Kopfleiste.
        const call = width < 960 ? page.locator(".l-call-bar a") : page.locator(".l-header__call");
        await expect(call).toBeVisible();
        await expect(call).toHaveAttribute("href", "tel:+41000000000");
        expect(await axe(page), `${theme} ${String(width)} px`).toEqual([]);
      }
      await context.close();
    });
  }

  test("Themen-Umschalter: Wahl bleibt gespeichert und gilt vor dem ersten Zeichnen", async ({ browser }) => {
    const context = await browser.newContext({ colorScheme: "dark" });
    await confirmAge(context);
    const page = await context.newPage();
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.getByRole("button", { name: "Helles Design einschalten" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    expect(await page.evaluate(() => localStorage.getItem("lollis-theme"))).toBe("light");
    // Neu laden: Das Inline-Skript setzt das Thema, bevor die Seite gezeichnet wird.
    await page.goto("/", { waitUntil: "commit" });
    await page.waitForSelector("body");
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe("light");
    await expect(page.getByRole("button", { name: "Dunkles Design einschalten" })).toBeVisible();
    await context.close();
  });

  test("Einblenden beim Scrollen: weiter unten liegende Abschnitte erscheinen beim Hinscrollen", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 700 } });
    await confirmAge(context);
    const page = await context.newPage();
    await page.goto("/");
    const quotes = page.locator(".l-quotes");
    await expect(quotes).toHaveAttribute("data-reveal-pending", "");
    await quotes.scrollIntoViewIfNeeded();
    await expect(quotes).toHaveAttribute("data-revealed", "");
    await expect(quotes).toHaveCSS("opacity", "1");
    await context.close();
  });

  test("Handy: Menü öffnet sich per Tastatur und schliesst mit Escape", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 375, height: 800 } });
    await confirmAge(context);
    const page = await context.newPage();
    await page.goto("/");
    const toggle = page.getByRole("button", { name: "Menü öffnen" });
    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("navigation", { name: "Hauptnavigation" }).getByRole("link", { name: "Girls" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Menü öffnen" })).toHaveAttribute("aria-expanded", "false");
    await context.close();
  });
});
