/**
 * Etappe 8: Einstellungen der Website (Verwaltung → Einstellungen) – wirken sofort auf die Website.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { ADMIN, EDITOR, PASSWORD, testCms } from "./helpers";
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

type StorageState = Awaited<ReturnType<BrowserContext["storageState"]>>;
const sessions = new Map<string, StorageState>();

async function signedIn(browser: Browser, email = ADMIN.email): Promise<{ context: BrowserContext; page: Page }> {
  let state = sessions.get(email);
  if (!state) {
    const fresh = await browser.newContext();
    const response = await fresh.request.post("/api/v1/auth/login", { data: { email, password: PASSWORD }, headers: { origin: E2E_URL } });
    expect(response.status()).toBe(200);
    state = await fresh.storageState();
    sessions.set(email, state);
    await fresh.close();
  }
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce", storageState: state });
  return { context, page: await context.newPage() };
}

async function visitor(browser: Browser, colorScheme: "light" | "dark" = "dark") {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce", colorScheme });
  await context.addCookies([{ name: "lollis_age", value: "1", url: E2E_URL }]);
  return { context, page: await context.newPage() };
}

test.describe("Einstellungen der Website", () => {
  test.describe.configure({ mode: "serial" });

  test("Administrator ändert Name, Titel, Beschreibung, Social-Links und Farbe; zu schwacher Kontrast wird am Feld gemeldet", async ({ browser }) => {
    const { context, page } = await signedIn(browser);
    await page.goto("/admin/inhalte/pages");
    await page.getByRole("link", { name: "Einstellungen" }).click();
    await expect(page).toHaveURL(`${E2E_URL}/admin/einstellungen`);
    await expect(page.getByRole("heading", { level: 1, name: "Einstellungen" })).toBeVisible();
    expect(await axe(page)).toEqual([]);

    await page.getByRole("textbox", { name: /^Name der Website/ }).fill("Lollis Zürich");
    await page.getByRole("textbox", { name: /^Zusatz im Titel/ }).fill("Lollis Zürich");
    await page.getByRole("textbox", { name: /^Standard-Beschreibung/ }).fill("Diskreter Treffpunkt in Bad Zurzach.");
    await page.getByRole("button", { name: "Social-Media-Links: Eintrag hinzufügen" }).click();
    await page.getByLabel(/^Netzwerk/).selectOption({ label: "Instagram" });
    await page.getByRole("textbox", { name: /^Adresse \(https/ }).fill("https://instagram.com/lollis");
    await page.getByRole("textbox", { name: /^Akzentfarbe dunkles Design/ }).fill("#3a1020");
    await page.getByRole("button", { name: "Speichern" }).click();
    const summary = page.locator(".ed-summary");
    await expect(summary).toBeFocused();
    await expect(summary).toContainText("Zu wenig Kontrast zum Hintergrund");
    await expect(page.getByRole("textbox", { name: /^Akzentfarbe dunkles Design/ })).toHaveAttribute("aria-invalid", "true");

    await page.getByRole("textbox", { name: /^Akzentfarbe dunkles Design/ }).fill("#e8608a");
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(page.locator(".ed-saved")).toBeVisible();
    await expect(page.locator(".ed-summary")).toHaveCount(0);
    await context.close();
  });

  test("Die Website übernimmt die Einstellungen sofort: Titel, Beschreibung, Social-Links, Akzentfarbe (axe)", async ({ browser }) => {
    const guest = await visitor(browser);
    await guest.page.goto("/blog");
    await expect(guest.page).toHaveTitle(/ – Lollis Zürich$/);
    await expect(guest.page.locator('meta[property="og:site_name"]')).toHaveAttribute("content", "Lollis Zürich");
    const footer = guest.page.getByRole("contentinfo");
    await expect(footer.getByRole("link", { name: "Instagram" })).toHaveAttribute("href", "https://instagram.com/lollis");
    const accent = await guest.page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim());
    expect(accent).toBe("#e8608a");
    await expect(guest.page.getByRole("link", { name: "Lollis Zürich – Startseite" }).first()).toBeVisible();
    expect(await axe(guest.page)).toEqual([]);
    await guest.context.close();
  });

  test("Logo für helles und dunkles Design, Favicon und Sperre für Suchmaschinen", async ({ browser, request }) => {
    const { cms } = testCms();
    const upload = (alt: string) => cms.system.media.upload({ file: new Uint8Array(readFileSync(IMAGE)), filename: `${alt}.jpg`, alt });
    const [light, dark, icon] = [await upload("Logo hell"), await upload("Logo dunkel"), await upload("Symbol")];
    await cms.system.global("site-settings")?.update({ data: { brand: { logoLight: light.id, logoDark: dark.id, favicon: icon.id }, seo: { noIndex: true } } });
    await cms.close();

    for (const scheme of ["dark", "light"] as const) {
      const guest = await visitor(browser, scheme);
      await guest.page.goto("/blog");
      const logo = guest.page.getByRole("banner").getByRole("link", { name: "Lollis Zürich – Startseite" });
      const visible = logo.locator("img.l-logo__image:visible");
      await expect(visible).toHaveCount(1);
      await expect(visible).toHaveClass(new RegExp(`l-logo__image--${scheme}`));
      await expect(guest.page.locator('link[rel="icon"]')).toHaveAttribute("href", /\/api\/v1\/files\//);
      await expect(guest.page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
      expect(await axe(guest.page)).toEqual([]);
      await guest.context.close();
    }
    expect(await (await request.get("/robots.txt")).text()).toMatch(/Disallow: \/\s*$/m);

    // Sperre wieder aufheben (andere Tests prüfen robots.txt und die Sitemap).
    const again = testCms();
    await again.cms.system.global("site-settings")?.update({ data: { seo: { noIndex: false } } });
    await again.cms.close();
    expect(await (await request.get("/robots.txt")).text()).toContain("Disallow: /admin");
  });

  test("Redaktion sieht die Einstellungen nicht und kann sie auch über die Schnittstelle nicht ändern", async ({ browser }) => {
    const { context, page } = await signedIn(browser, EDITOR.email);
    await page.goto("/admin/inhalte/pages");
    await expect(page.getByRole("link", { name: "Einstellungen" })).toHaveCount(0);
    expect((await page.goto("/admin/einstellungen"))?.status()).toBe(404);
    const direct = await page.request.patch("/api/v1/globals/site-settings", { data: { data: { brand: { siteName: "X" } } }, headers: { origin: E2E_URL } });
    expect(direct.status()).toBe(403);
    await context.close();
  });
});
