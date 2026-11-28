/**
 * Etappe 5: Verwaltung und Live-Editor auf Deutsch und Englisch. Vor der Anmeldung gilt die Sprache des
 * Browsers, danach die Einstellung im Konto; Meldungen des Servers kommen in derselben Sprache.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";
import { ADMIN, PASSWORD, testCms } from "./helpers";
import { E2E_URL } from "./env";

const AXE_SOURCE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

async function axe(page: Page): Promise<string[]> {
  await page.addScriptTag({ content: AXE_SOURCE });
  return page.evaluate(async () => {
    const runner = (window as unknown as { axe: { run: (context: Document, options: object) => Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }> } }).axe;
    const result = await runner.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] });
    return result.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`);
  });
}

async function setLanguage(uiLocale: "de" | "en" | null): Promise<void> {
  const { cms } = testCms();
  const [user] = (await cms.auth.listUsers({ id: "", email: "", name: null, role: "admin" }).catch(() => [])).filter((entry) => entry.email === ADMIN.email);
  if (user) {
    await cms.auth.updateProfile(user, { uiLocale });
  }
  await cms.close();
}

test.describe("Verwaltung auf Deutsch und Englisch", () => {
  test.describe.configure({ mode: "serial" });

  test.afterAll(async () => {
    await setLanguage(null);
  });

  test("Vor der Anmeldung nach dem Browser: englische Anmeldung, Fehlermeldung des Servers auf Englisch", async ({ browser }) => {
    const context = await browser.newContext({ locale: "en-GB" });
    const page = await context.newPage();
    await page.goto("/admin/anmelden");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
    await page.getByLabel("Email").fill(ADMIN.email);
    await page.getByLabel("Password", { exact: true }).fill("falsch-falsch-falsch");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("Email or password is incorrect.")).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await context.close();
  });

  test("Sprache im Konto wählen: Verwaltung wechselt auf Englisch, auch bei deutschem Browser", async ({ browser }) => {
    const context = await browser.newContext({ locale: "de-CH" });
    const page = await context.newPage();
    const login = await page.request.post("/api/v1/auth/login", { data: { email: ADMIN.email, password: PASSWORD }, headers: { origin: E2E_URL } });
    expect(login.status()).toBe(200);
    await page.goto("/admin/konto");
    const language = page.getByRole("group", { name: "Sprache der Verwaltung" });
    await language.getByRole("radio", { name: "English" }).check();
    await page.getByRole("button", { name: "Sprache speichern" }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("group", { name: "Admin language" }).getByRole("radio", { name: "English" })).toBeChecked();
    await expect(page.getByRole("link", { name: "My account" })).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await context.close();
  });

  test("Live-Editor auf Englisch: Leiste, Platzhalter und Meldung am Feld", async ({ browser }) => {
    const { cms } = testCms();
    const pages = cms.system.collections.pages;
    if ((await pages.count({ where: { slug: { equals: "verwaltung-en" } } })) === 0) {
      await pages.create({ status: "published", data: { title: "Verwaltung", slug: "verwaltung-en", content: [{ type: "text", heading: "Über uns", body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Diskret." }] }] } }] } });
    }
    await cms.close();
    const context = await browser.newContext({ locale: "de-CH", viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    expect((await page.request.post("/api/v1/auth/login", { data: { email: ADMIN.email, password: PASSWORD }, headers: { origin: E2E_URL } })).status()).toBe(200);
    await page.goto("/verwaltung-en");
    await expect(page.locator('.ed-live-ui[data-ready="true"]')).toHaveCount(1);
    await expect(page.getByRole("region", { name: "Live editing" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Edit" })).toHaveAttribute("aria-pressed", "true");
    // Leeres Feld: Platzhalter in der Sprache der Verwaltung.
    await expect(page.locator('[data-ed-field="intro"]')).toHaveAttribute("data-ed-placeholder", "Introduction (optional)");
    const title = page.locator('[data-ed-field="title"]');
    await title.click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("x".repeat(130));
    await expect(page.locator(".ed-live-bar__status")).toHaveText("Check your input");
    await expect(page.locator(".ed-live-issue")).toHaveText(/At most 120 characters/);
    await context.close();
  });
});
