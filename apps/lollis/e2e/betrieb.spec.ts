/**
 * Etappe 9: Betrieb und Datenschutz – Änderungsprotokoll, geplantes Veröffentlichen (Verwaltung und
 * Live-Editor), Export und Löschung von Personendaten. Nur Administratoren sehen Protokoll und Export.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";
import { EDITOR, signedInContext, testCms } from "./helpers";
import { E2E_URL } from "./env";

const AXE_SOURCE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const SLUG = "betrieb";
let pageId = "";

async function axe(page: Page): Promise<string[]> {
  await page.addScriptTag({ content: AXE_SOURCE });
  return page.evaluate(async () => {
    const runner = (window as unknown as { axe: { run: (context: Document, options: object) => Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }> } }).axe;
    const result = await runner.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] });
    return result.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`);
  });
}

/** Wert für `datetime-local` (Zeitzone des Browsers), `hours` Stunden ab jetzt. */
function inHours(hours: number): string {
  const date = new Date(Date.now() + hours * 60 * 60 * 1000);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

test.describe("Betrieb und Datenschutz", () => {
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async ({ browser }) => {
    const { context, page } = await signedInContext(browser);
    const response = await page.request.post("/api/v1/pages", { data: { data: { title: "Betriebsseite", slug: SLUG } }, headers: { origin: E2E_URL } });
    expect(response.status()).toBe(201);
    pageId = ((await response.json()) as { id: string }).id;
    await page.request.patch(`/api/v1/pages/${pageId}`, { data: { data: { title: "Betriebsseite neu" } }, headers: { origin: E2E_URL } });
    await context.close();
  });

  test("Änderungen: Administratorin sieht wer was wann geändert hat, filtert nach Bereich und Person (axe, Tastatur)", async ({ browser }) => {
    const { context, page } = await signedInContext(browser);
    await page.goto("/admin/inhalte/pages");
    await page.getByRole("link", { name: "Änderungen" }).click();
    await expect(page).toHaveURL(`${E2E_URL}/admin/aenderungen`);
    await expect(page.getByRole("heading", { level: 1, name: "Änderungen" })).toBeVisible();
    const row = page.getByRole("row").filter({ has: page.getByRole("link", { name: "Betriebsseite neu" }) });
    await expect(row.first()).toContainText("Chefin");
    await expect(row.first()).toContainText("Geändert");
    expect(await axe(page)).toEqual([]);

    // Per Tastatur filtern: Bereich wählen, «Anzeigen».
    await page.getByLabel("Bereich", { exact: true }).focus();
    await page.getByLabel("Bereich", { exact: true }).selectOption({ label: "Seiten" });
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Anzeigen" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/bereich=pages/);
    await expect(page.getByRole("cell", { name: "Seiten" }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Auswahl zurücksetzen" })).toBeVisible();

    // Vom Eintrag aus: «Änderungen an diesem Eintrag».
    await page.goto(`/admin/inhalte/pages/${pageId}`);
    await page.getByRole("link", { name: "Änderungen an diesem Eintrag" }).click();
    await expect(page).toHaveURL(new RegExp(`eintrag=${pageId}`));
    await expect(page.getByRole("row")).toHaveCount(3);
    await context.close();
  });

  test("Geplantes Veröffentlichen in der Verwaltung: Fehler am Feld, planen, automatisch veröffentlicht, im Protokoll", async ({ browser }) => {
    const { context, page } = await signedInContext(browser);
    await page.goto(`/admin/inhalte/pages/${pageId}`);
    const section = page.getByRole("region", { name: "Veröffentlichung planen" });
    await section.getByRole("button", { name: "Planen" }).click();
    const input = section.getByLabel("Datum und Uhrzeit");
    await expect(input).toBeFocused();
    await expect(input).toHaveAttribute("aria-invalid", "true");
    await expect(section).toContainText("Bitte Datum und Uhrzeit angeben.");

    await input.fill(inHours(2));
    await section.getByRole("button", { name: "Planen" }).click();
    await expect(section).toContainText("Veröffentlichung geplant.");
    await expect(section).toContainText("Geplant: Veröffentlichung am");
    await expect(section.getByRole("button", { name: "Planung aufheben" })).toBeVisible();
    expect(await axe(page)).toEqual([]);

    // Nach dem Neuladen steht die Planung noch da.
    await page.reload();
    await expect(page.getByRole("region", { name: "Veröffentlichung planen" })).toContainText("Geplant: Veröffentlichung am");

    // Der Zeitpunkt kommt: Der Planer veröffentlicht (hier ausgelöst, sonst jede Minute im Server).
    const { cms } = testCms();
    const result = await cms.schedule.runDue(new Date(Date.now() + 3 * 60 * 60 * 1000));
    await cms.close();
    expect(result.published).toBeGreaterThanOrEqual(1);
    await page.reload();
    await expect(page.locator(".ed-editor__state .ed-status")).toHaveText("Veröffentlicht");
    await expect(page.getByRole("region", { name: "Veröffentlichung planen" }).getByRole("button", { name: "Planen" })).toBeVisible();
    const visitor = await browser.newContext();
    await visitor.addCookies([{ name: "lollis_age", value: "1", url: E2E_URL }]);
    expect((await visitor.request.get(`/${SLUG}`)).status()).toBe(200);
    await visitor.close();

    await page.goto(`/admin/aenderungen?bereich=pages&eintrag=${pageId}`);
    const published = page.getByRole("row").filter({ hasText: "Veröffentlicht" });
    await expect(published).toContainText("Automatisch (geplant)");
    await expect(published).toContainText("Chefin");
    await expect(page.getByRole("row").filter({ hasText: "Veröffentlichung geplant" })).toHaveCount(1);
    await context.close();
  });

  test("Geplantes Veröffentlichen im Live-Editor: «Planen» in der Leiste, planen und aufheben (axe)", async ({ browser }) => {
    const { context, page } = await signedInContext(browser);
    await page.goto(`/${SLUG}`);
    await expect(page.locator('.ed-live-ui[data-ready="true"]')).toHaveCount(1);
    await page.locator(".ed-live-bar").getByRole("button", { name: "Planen" }).click();
    const panel = page.getByRole("complementary", { name: "Planen" });
    await expect(panel).toBeVisible();
    await panel.getByLabel("Datum und Uhrzeit").fill(inHours(5));
    await panel.getByRole("button", { name: "Planen" }).click();
    await expect(panel).toContainText("Geplant: Veröffentlichung am");
    expect(await axe(page)).toEqual([]);
    await panel.getByRole("button", { name: "Planung aufheben" }).click();
    await expect(panel).toContainText("Planung aufgehoben.");
    const { cms } = testCms();
    expect(await cms.schedule.get({ slug: "pages", id: pageId })).toBeNull();
    await cms.close();
    await context.close();
  });

  test("Personendaten: Export als Datei und vollständiges Löschen einer Person (axe)", async ({ browser }) => {
    const { cms } = testCms();
    const person = (await cms.auth.inviteUser("system", { email: "gast@lollis.test", name: "Gabi Gast", role: "editor" })).user;
    await cms.close();
    const { context, page } = await signedInContext(browser);
    await page.goto(`/admin/benutzer/${person.id}`);
    const privacy = page.getByRole("region", { name: "Datenschutz" });
    await expect(privacy).toContainText("Auskunft nach revDSG und DSGVO");
    expect(await axe(page)).toEqual([]);
    const [download] = await Promise.all([page.waitForEvent("download"), privacy.getByRole("link", { name: "Personendaten exportieren" }).click()]);
    expect(download.suggestedFilename()).toBe(`personendaten-${person.id}.json`);
    const data = JSON.parse(readFileSync(await download.path(), "utf8")) as { account: { email: string; name: string } };
    expect(data.account).toMatchObject({ email: "gast@lollis.test", name: "Gabi Gast" });

    await page.getByRole("button", { name: "Konto löschen" }).click();
    const dialog = page.getByRole("dialog", { name: "Konto löschen?" });
    await expect(dialog).toContainText("Anmeldeprotokoll und allen weiteren Personendaten");
    await dialog.getByRole("button", { name: "Konto löschen" }).click();
    await expect(page).toHaveURL(`${E2E_URL}/admin/benutzer`);
    await expect(page.getByRole("link", { name: "Gabi Gast" })).toHaveCount(0);

    await page.goto("/admin/aenderungen?bereich=users");
    await expect(page.getByRole("row").filter({ hasText: "Personendaten exportiert" }).first()).toBeVisible();
    await expect(page.getByText("gast@lollis.test")).toHaveCount(0);
    await context.close();
  });

  test("Redaktion sieht weder Änderungen noch Export und kann über die Schnittstelle nichts davon abrufen", async ({ browser }) => {
    const { context, page } = await signedInContext(browser, EDITOR.email);
    await page.goto("/admin/inhalte/pages");
    await expect(page.getByRole("link", { name: "Änderungen" })).toHaveCount(0);
    expect((await page.goto("/admin/aenderungen"))?.status()).toBe(404);
    expect((await page.request.get("/api/v1/audit")).status()).toBe(403);
    expect((await page.request.get("/api/v1/users")).status()).toBe(403);
    const schedule = await page.request.post(`/api/v1/pages/${pageId}/schedule`, { data: { publishAt: new Date(Date.now() + 3_600_000).toISOString() }, headers: { origin: E2E_URL } });
    expect(schedule.status()).toBe(403);
    await page.goto(`/admin/inhalte/pages/${pageId}`);
    await expect(page.getByRole("region", { name: "Veröffentlichung planen" })).toHaveCount(0);
    await context.close();
  });
});
