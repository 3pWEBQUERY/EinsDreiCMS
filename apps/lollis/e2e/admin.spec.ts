import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";
import { Secret, TOTP } from "otpauth";
import { ADMIN, EDITOR, login, PASSWORD, testCms, tokenFromText } from "./helpers";
import { E2E_URL } from "./env";

const AXE_SOURCE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

async function expectNoAxeViolations(page: Page): Promise<void> {
  await page.addScriptTag({ content: AXE_SOURCE });
  const violations = await page.evaluate(async () => {
    const axe = (window as unknown as { axe: { run: (context: Document, options: object) => Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }> } }).axe;
    const result = await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] });
    return result.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`);
  });
  expect(violations).toEqual([]);
}

async function createPage(page: Page, title: string, slug: string): Promise<string> {
  await page.goto("/admin/inhalte/pages/neu");
  await page.getByRole("textbox", { name: /^Titel \(Pflicht/ }).fill(title);
  await page.getByRole("textbox", { name: /^Adresse/ }).fill(slug);
  await page.getByRole("button", { name: "Entwurf speichern" }).click();
  await expect(page).toHaveURL(/\/admin\/inhalte\/pages\/[0-9a-f-]{36}$/);
  return page.url().split("/").pop() ?? "";
}

test.describe("Verwaltungsbereich", () => {
  test("ohne Anmeldung führt jede Seite zur Anmeldung und danach zurück zum Ziel", async ({ page }) => {
    await page.goto("/admin/benutzer/protokoll");
    await expect(page).toHaveURL(/\/admin\/anmelden\?weiter=%2Fadmin%2Fbenutzer%2Fprotokoll$/);
    await page.getByLabel("E-Mail").fill(ADMIN.email);
    await page.getByLabel("Passwort", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Anmelden" }).click();
    await expect(page).toHaveURL(/\/admin\/benutzer\/protokoll$/);
    await expect(page.getByRole("heading", { name: "Anmeldeprotokoll" })).toBeVisible();
  });

  test("falsches Passwort zeigt eine Meldung; Abmelden beendet die Sitzung", async ({ page }) => {
    await page.goto("/admin/anmelden");
    await page.getByLabel("E-Mail").fill(ADMIN.email);
    await page.getByLabel("Passwort", { exact: true }).fill("ganz-falsches-passwort");
    await page.getByRole("button", { name: "Anmelden" }).click();
    await expect(page.locator(".ed-alert")).toHaveText("E-Mail oder Passwort ist falsch.");
    await expect(page.locator(".ed-alert")).toBeFocused();

    await login(page, ADMIN.email);
    await page.getByRole("button", { name: "Abmelden" }).click();
    await expect(page).toHaveURL(/\/admin\/anmelden$/);
    await page.goto("/admin/inhalte/pages");
    await expect(page).toHaveURL(/\/admin\/anmelden\?weiter=/);
  });

  test("Abnahme Etappe 2: Redakteur speichert Entwürfe, kann aber nicht veröffentlichen – auch nicht per API", async ({ page }) => {
    await login(page, EDITOR.email);
    await page.goto("/admin/inhalte/pages/neu");
    await expect(page.locator(".ed-editor__actions button")).toHaveText(["Entwurf speichern"]);
    const id = await createPage(page, "Jobs", "jobs");
    await expect(page.locator(".ed-editor__state .ed-status")).toHaveText("Entwurf");

    const direct = await page.request.patch(`/api/v1/pages/${id}`, {
      data: { data: {}, status: "published" },
      headers: { origin: E2E_URL },
    });
    expect(direct.status()).toBe(403);
    expect(await direct.json()).toMatchObject({ error: { code: "forbidden" } });

    await page.reload();
    await expect(page.locator(".ed-editor__state .ed-status")).toHaveText("Entwurf");
    await expect(page.getByRole("link", { name: "Benutzer" })).toHaveCount(0);
    expect((await page.goto("/admin/benutzer"))?.status()).toBe(404);
  });

  test("Pflichtfelder: Zusammenfassung mit Links zu den Feldern, Eingaben bleiben erhalten", async ({ page }) => {
    await login(page, ADMIN.email);
    await page.goto("/admin/inhalte/pages/neu");
    await page.getByRole("textbox", { name: /^Titel \(Pflicht/ }).fill("Ohne Adresse");
    await page.getByRole("button", { name: "Veröffentlichen" }).click();
    const summary = page.locator(".ed-summary");
    await expect(summary).toBeFocused();
    await expect(summary.getByRole("listitem")).toHaveText(["Adresse: Pflichtfeld"]);
    await summary.getByRole("link", { name: "Adresse" }).click();
    await expect(page.getByRole("textbox", { name: /^Adresse/ })).toBeFocused();
    await expect(page.getByRole("textbox", { name: /^Titel \(Pflicht/ })).toHaveValue("Ohne Adresse");
    await expect(page.locator(".ed-dirty")).toBeVisible();
  });

  test("Administrator veröffentlicht, ändert als Entwurf, verwirft, nimmt von der Website, Papierkorb", async ({ page, request }) => {
    await login(page, ADMIN.email);
    const id = await createPage(page, "Ambiente", "ambiente");
    const state = page.locator(".ed-editor__state .ed-status");
    const title = page.getByRole("textbox", { name: /^Titel \(Pflicht/ });
    await page.getByRole("button", { name: "Veröffentlichen" }).click();
    await expect(page.locator(".ed-saved")).toContainText("Veröffentlicht um");
    await expect(state).toHaveText("Veröffentlicht");

    // Änderung an einer veröffentlichten Seite: Entwurf daneben, Besucher sehen weiter den alten Titel.
    await title.fill("Ambiente (neu)");
    await page.getByRole("button", { name: "Als Entwurf speichern" }).click();
    await expect(page.locator(".ed-saved")).toContainText("Die Website zeigt weiterhin den veröffentlichten Stand");
    await expect(page.locator(".ed-draft-note")).toContainText("Unveröffentlichter Entwurf");
    // Eigener Anfragekontext ohne Sitzung = Besucher.
    const live = await request.get(`/api/v1/pages/${id}`);
    expect(((await live.json()) as { title: string }).title).toBe("Ambiente");
    await page.getByRole("button", { name: "Entwurf verwerfen" }).click();
    await page.getByRole("dialog", { name: "Entwurf verwerfen?" }).getByRole("button", { name: "Entwurf verwerfen" }).click();
    await expect(title).toHaveValue("Ambiente");
    await expect(page.locator(".ed-draft-note")).toHaveCount(0);

    await page.getByRole("button", { name: "Von der Website nehmen" }).click();
    await page.getByRole("dialog", { name: /von der Website nehmen\?/ }).getByRole("button", { name: "Von der Website nehmen" }).click();
    await expect(page.locator(".ed-saved")).toContainText("Von der Website genommen");
    await expect(state).toHaveText("Entwurf");

    await page.getByRole("button", { name: "In den Papierkorb" }).click();
    const dialog = page.getByRole("dialog", { name: "Seite in den Papierkorb legen?" });
    await expect(dialog.getByRole("button", { name: "Abbrechen" })).toBeFocused();
    await dialog.getByRole("button", { name: "In den Papierkorb" }).click();
    await expect(page).toHaveURL(/filter=trash/);
    await page.getByRole("link", { name: "Ambiente" }).click();
    await expect(page.getByText("liegt im Papierkorb")).toBeVisible();
    await expect(page.getByRole("textbox", { name: /^Titel \(Pflicht/ })).toBeDisabled();
    await page.getByRole("button", { name: "Wiederherstellen" }).click();
    await expect(page.locator(".ed-saved")).toContainText("wiederhergestellt");
  });

  test("Liste: Suche, Statusfilter, Sortierung und leere Treffer", async ({ page }) => {
    await login(page, ADMIN.email);
    await createPage(page, "Datenschutz", "datenschutz");
    await page.goto("/admin/inhalte/pages");
    await page.getByRole("searchbox", { name: "Seiten durchsuchen" }).fill("daten");
    await page.getByRole("button", { name: "Suchen" }).click();
    await expect(page.getByRole("status").filter({ hasText: "für «daten»" })).toBeVisible();
    await expect(page.locator("tbody tr")).toHaveCount(1);
    await page.getByRole("searchbox", { name: "Seiten durchsuchen" }).fill("gibt-es-nicht");
    await page.getByRole("button", { name: "Suchen" }).click();
    await expect(page.getByText("Keine Treffer für «gibt-es-nicht».")).toBeVisible();
    await page.getByRole("link", { name: "Suche und Filter zurücksetzen" }).click();
    await page.getByRole("link", { name: "Titel, sortieren" }).click();
    await expect(page.getByRole("columnheader", { name: /Titel/ })).toHaveAttribute("aria-sort", "ascending");
    await page.getByRole("link", { name: "Entwürfe" }).click();
    await expect(page.getByRole("link", { name: "Entwürfe" })).toHaveAttribute("aria-current", "page");
  });

  test("Benutzer einladen; die Person nimmt an; Administrator sperrt das Konto", async ({ page, browser }) => {
    await login(page, ADMIN.email);
    await page.goto("/admin/benutzer/einladen");
    await page.getByLabel("E-Mail").fill("neu@lollis.test");
    await page.getByLabel("Rolle").selectOption("editor");
    await page.getByRole("button", { name: "Einladung senden" }).click();
    await expect(page.getByText("Einladung an neu@lollis.test gesendet.")).toBeVisible();

    // Die E-Mail geht ohne SMTP ins Server-Protokoll; für den Test erzeugen wir einen neuen Link über den Kern.
    const { cms, mailer } = testCms();
    const users = await cms.auth.listUsers({ id: "00000000-0000-0000-0000-000000000000", email: "system", name: null, role: "admin" });
    const invited = users.find((user) => user.email === "neu@lollis.test");
    const adminUser = users.find((user) => user.email === ADMIN.email);
    if (!invited || !adminUser) {
      throw new Error("Benutzer fehlen");
    }
    await cms.auth.resendInvitation(adminUser, invited.id);
    await cms.close();

    const guest = await browser.newPage();
    await guest.goto(`/admin/einladung?token=${tokenFromText(mailer.lastTo("neu@lollis.test")?.text)}`);
    await guest.getByLabel("Passwort", { exact: true }).fill(PASSWORD);
    await guest.getByRole("button", { name: "Passwort festlegen und anmelden" }).click();
    await expect(guest).toHaveURL(/\/admin\/inhalte\//);

    await page.goto(`/admin/benutzer/${invited.id}`);
    await page.getByRole("button", { name: "Konto sperren" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Konto sperren" }).click();
    await expect(page.getByText("Konto gesperrt.")).toBeVisible();
    await guest.reload();
    await expect(guest).toHaveURL(/\/admin\/anmelden/);
    await guest.close();
  });

  test("Passwort vergessen und mit dem Link aus der E-Mail neu festlegen", async ({ page }) => {
    const { cms, mailer } = testCms();
    const { url } = await cms.auth.inviteUser("system", { email: "vergesslich@lollis.test", role: "editor" });
    await cms.auth.acceptInvitation({ token: new URL(url).searchParams.get("token"), password: PASSWORD });

    await page.goto("/admin/anmelden");
    await page.getByRole("link", { name: "Passwort vergessen?" }).click();
    await page.getByLabel("E-Mail").fill("vergesslich@lollis.test");
    await page.getByRole("button", { name: "Link senden" }).click();
    await expect(page.getByText("Wenn es zu dieser Adresse ein Konto gibt")).toBeVisible();

    // Den Link holen wir über den Kern (gleiche Datenbank); der Server prüft ihn wie einen aus der E-Mail.
    await cms.auth.requestPasswordReset({ email: "vergesslich@lollis.test", ip: "e2e" });
    await cms.close();
    await page.goto(`/admin/passwort-zuruecksetzen?token=${tokenFromText(mailer.lastTo("vergesslich@lollis.test")?.text)}`);
    await page.getByLabel("Neues Passwort").fill("Ein-ganz-neues-Passwort-9");
    await page.getByRole("button", { name: "Passwort speichern" }).click();
    await expect(page.getByText("Das Passwort ist geändert.")).toBeVisible();
    await login(page, "vergesslich@lollis.test", "Ein-ganz-neues-Passwort-9");
  });

  test("Zwei-Faktor einrichten; danach verlangt die Anmeldung einen Code", async ({ page }) => {
    const { cms } = testCms();
    const { url } = await cms.auth.inviteUser("system", { email: "sicher@lollis.test", role: "editor" });
    await cms.auth.acceptInvitation({ token: new URL(url).searchParams.get("token"), password: PASSWORD });
    await cms.close();

    await login(page, "sicher@lollis.test");
    await page.goto("/admin/konto");
    await page.getByRole("button", { name: "Einrichten" }).click();
    await expect(page.getByRole("img", { name: "QR-Code für die Authenticator-App" })).toBeVisible();
    const secret = ((await page.locator(".ed-secret").first().textContent()) ?? "").replace(/\s/g, "");
    const totp = new TOTP({ secret: Secret.fromBase32(secret) });
    await page.getByLabel("Code aus der App").fill(totp.generate());
    await page.getByRole("button", { name: "Bestätigen und einschalten" }).click();
    await expect(page.locator(".ed-codes__list li")).toHaveCount(10);

    await page.getByRole("button", { name: "Abmelden" }).click();
    await page.getByLabel("E-Mail").fill("sicher@lollis.test");
    await page.getByLabel("Passwort", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Anmelden" }).click();
    await page.getByLabel("Code aus der Authenticator-App").fill(totp.generate({ timestamp: Date.now() + 30_000 }));
    await page.getByRole("button", { name: "Bestätigen" }).click();
    await expect(page).toHaveURL(/\/admin\/inhalte\//);
  });

  test("Barrierefreiheit: keine Verstösse nach axe (WCAG 2.2 AA) auf allen Ansichten", async ({ page }) => {
    for (const path of ["/admin/anmelden", "/admin/passwort-vergessen", "/admin/einladung?token=abc"]) {
      await page.goto(path);
      await expectNoAxeViolations(page);
    }
    await login(page, ADMIN.email);
    const id = await createPage(page, "Kontakt", "kontakt");
    for (const path of [
      "/admin/inhalte/pages",
      "/admin/inhalte/pages/neu",
      `/admin/inhalte/pages/${id}`,
      "/admin/benutzer",
      "/admin/benutzer/einladen",
      "/admin/benutzer/protokoll",
      "/admin/konto",
    ]) {
      await page.goto(path);
      await expectNoAxeViolations(page);
    }
  });

  test("Tastatur: «Zum Inhalt springen» ist der erste Fokus, das Panel lässt sich per Tastatur schliessen", async ({ page }) => {
    await login(page, ADMIN.email);
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Zum Inhalt springen" })).toBeFocused();
    await page.getByRole("button", { name: "Panel schliessen" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".ed-panel")).toBeHidden();
    await expect(page.locator(".ed-rail__button")).toBeFocused();
    await expect(page.locator(".ed-rail__button")).toHaveAttribute("aria-expanded", "false");
    await page.keyboard.press("Enter");
    await expect(page.locator(".ed-panel")).toBeVisible();
  });

  test("Handy (375 px): keine horizontale Scrollleiste in Liste und Formular", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await login(page, ADMIN.email);
    for (const path of ["/admin/inhalte/pages", "/admin/inhalte/pages/neu", "/admin/benutzer", "/admin/konto"]) {
      await page.goto(path);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
  });
});
