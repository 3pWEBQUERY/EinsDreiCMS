/**
 * Etappe 7: Eigene Inhaltstypen und Einzeleinträge – in der Verwaltung angelegt, auf der Website
 * dargestellt und live bearbeitbar.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { EDITOR, signedInContext, testCms } from "./helpers";
import { E2E_URL } from "./env";

const AXE_SOURCE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

async function axe(page: Page): Promise<string[]> {
  await page.addScriptTag({ content: AXE_SOURCE });
  return page.evaluate(async () => {
    const runner = (window as unknown as { axe: { run: (context: Document, options: object) => Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }> } }).axe;
    const result = await runner.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] });
    return result.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`);
  });
}

const signedIn = signedInContext;

async function visitor(browser: Browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  await context.addCookies([{ name: "lollis_age", value: "1", url: E2E_URL }]);
  return { context, page: await context.newPage() };
}

/** Feld über den Dialog «Feldtyp wählen» hinzufügen und beschriften. */
async function addField(page: Page, type: string, label: string, container = page.locator("#ct-fields")) {
  await container.getByRole("button", { name: /^(Feld|Unterfeld) hinzufügen$/ }).last().click();
  const dialog = page.getByRole("dialog", { name: "Feldtyp wählen" });
  await dialog.getByRole("button", { name: new RegExp(`^${type}\\b`) }).click();
  await expect(dialog).toBeHidden();
  const labelInput = page.getByLabel("Beschriftung (Deutsch)").last();
  await expect(labelInput).toBeFocused();
  await labelInput.fill(label);
}

test.describe("Inhaltsmodell: eigene Inhaltstypen und Einzeleinträge", () => {
  test.describe.configure({ mode: "serial" });

  test("Administrator legt einen Inhaltstyp mit Feldern und eigenen Seiten an – mit Prüfung und Vorschau", async ({ browser }) => {
    const { context, page } = await signedIn(browser);
    await page.goto("/admin/inhaltsmodell");
    await expect(page.getByRole("heading", { level: 1, name: "Inhaltsmodell" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Aus dem Code" })).toBeVisible();
    await expect(page.getByRole("rowheader", { name: "Seiten" })).toBeVisible();
    expect(await axe(page)).toEqual([]);

    await page.getByRole("link", { name: "Inhaltstyp anlegen" }).click();
    await page.getByLabel("Bezeichnung Einzahl (Deutsch)").fill("Person");
    await page.getByLabel("Bezeichnung Mehrzahl (Deutsch)").fill("Unser Team");
    await expect(page.getByLabel("Kennung")).toHaveValue("unser-team");
    await page.getByLabel("Kennung").fill("team");

    // Ohne Felder: Fehler in der Zusammenfassung mit Link, Eingaben bleiben.
    await page.getByRole("button", { name: "Prüfen und anlegen" }).click();
    const summary = page.locator(".ed-summary");
    await expect(summary).toBeFocused();
    await expect(summary).toContainText("Mindestens ein Feld anlegen");

    await addField(page, "Text", "Name");
    await expect(page.getByLabel("Feldname").last()).toHaveValue("name");
    await page.getByLabel("Pflichtfeld (beim Veröffentlichen)").last().check();
    await addField(page, "Text", "Telefon");
    await addField(page, "Formatierter Text", "Über mich");
    await page.getByLabel("Übersetzbar").last().check();
    await addField(page, "Auswahl", "Rolle");
    await page.getByRole("button", { name: "Option hinzufügen" }).click();
    await page.getByLabel("Beschriftung Deutsch, Option 1").fill("Leitung");
    await page.getByRole("button", { name: "Option hinzufügen" }).click();
    await page.getByLabel("Beschriftung Deutsch, Option 2").fill("Empfang");
    await expect(page.getByLabel("Wert, Option 2")).toHaveValue("empfang");

    await page.getByLabel("Eigene Seiten auf der Website").check();
    await expect(page.getByLabel("Adresse der Übersicht")).toHaveValue("team");
    await expect(page.getByRole("button", { name: /^Adresse/ })).toBeVisible();
    expect(await axe(page)).toEqual([]);

    await page.getByRole("button", { name: "Prüfen und anlegen" }).click();
    const preview = page.getByRole("dialog", { name: "«Person» anlegen" });
    await expect(preview).toContainText("Wird neu angelegt.");
    await preview.getByText(/Technische Details/).click();
    await expect(preview.locator(".ed-code")).toContainText('CREATE TABLE "team"');
    expect(await axe(page)).toEqual([]);
    await preview.getByRole("button", { name: "Anlegen" }).click();
    await expect(page).toHaveURL(/\/admin\/inhaltsmodell\/team\?angelegt=1$/);
    await expect(page.getByText("Angelegt. Einträge lassen sich jetzt")).toBeVisible();
    // Der neue Typ erscheint sofort unter «Inhalte».
    await page.getByRole("link", { name: "Zu den Einträgen" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Unser Team" })).toBeVisible();
    await context.close();
  });

  test("Einträge erfassen und veröffentlichen; Website zeigt Übersicht und Seite pro Eintrag (axe, Sitemap)", async ({ browser, request }) => {
    const { context, page } = await signedIn(browser);
    await page.goto("/admin/inhalte/team/neu");
    await page.getByRole("textbox", { name: /^Name/ }).fill("Ana Muster");
    await page.getByRole("textbox", { name: /^Adresse/ }).fill("ana");
    await page.getByRole("textbox", { name: /^Telefon/ }).fill("079 123 45 67");
    await page.getByLabel(/^Rolle/).selectOption({ label: "Leitung" });
    await page.getByRole("button", { name: "Veröffentlichen" }).click();
    await expect(page).toHaveURL(/\/admin\/inhalte\/team\/[0-9a-f-]{36}/);
    await expect(page.locator(".ed-editor__state .ed-status")).toHaveText("Veröffentlicht");
    await context.close();

    const guest = await visitor(browser);
    await guest.page.goto("/team");
    await expect(guest.page.getByRole("heading", { level: 1, name: "Unser Team" })).toBeVisible();
    await expect(guest.page.getByRole("heading", { level: 2, name: "Ana Muster" })).toBeVisible();
    expect(await axe(guest.page)).toEqual([]);
    await guest.page.getByRole("link", { name: "Ana Muster", exact: true }).click();
    await expect(guest.page).toHaveURL(`${E2E_URL}/team/ana`);
    await expect(guest.page.getByRole("heading", { level: 1, name: "Ana Muster" })).toBeVisible();
    await expect(guest.page.getByRole("term").filter({ hasText: "Telefon" })).toBeVisible();
    await expect(guest.page.getByRole("definition").filter({ hasText: "079 123 45 67" })).toBeVisible();
    await expect(guest.page.getByRole("definition").filter({ hasText: "Leitung" })).toBeVisible();
    expect(await axe(guest.page)).toEqual([]);
    // Andere Sprachen: gleiche Seite, Beschriftungen der Oberfläche übersetzt.
    await guest.page.goto("/fr/team/ana");
    await expect(guest.page.getByRole("link", { name: "Tout : Unser Team" })).toBeVisible();
    expect(await (await request.get("/sitemap.xml")).text()).toContain(`${E2E_URL}/team/ana`);
    expect((await request.get("/team/gibt-es-nicht", { headers: { cookie: "lollis_age=1" } })).status()).toBe(404);
    await guest.context.close();
  });

  test("Live-Bearbeitung auf der Seite eines Eintrags: Titel an Ort und Stelle ändern, als Entwurf, dann veröffentlichen", async ({ browser }) => {
    const { context, page } = await signedIn(browser);
    await page.goto("/team/ana");
    await expect(page.locator(".ed-live-bar")).toBeVisible();
    await expect(page.locator('.ed-live-ui[data-ready="true"]')).toHaveCount(1);
    const title = page.locator('[data-ed-field="name"]');
    await title.click();
    await expect(title).toHaveAttribute("contenteditable", /plaintext-only|true/);
    await page.keyboard.press("End");
    await page.keyboard.type(" (Leitung)");
    await page.keyboard.press("Enter");
    await expect(page.locator(".ed-live-bar__status")).toContainText("Entwurf gespeichert um");
    await page.getByRole("button", { name: "Veröffentlichen" }).click();
    await expect(page.locator(".ed-live-notice")).toContainText("Veröffentlicht um");
    await context.close();

    const guest = await visitor(browser);
    await guest.page.goto("/team/ana");
    await expect(guest.page.getByRole("heading", { level: 1, name: "Ana Muster (Leitung)" })).toBeVisible();
    // Besucher erhalten keine Markierungen.
    expect(await guest.page.content()).not.toContain("data-ed-");
    await guest.context.close();
  });

  test("Feld umbenennen behält die Werte; Feld löschen braucht eine ausdrückliche Bestätigung", async ({ browser }) => {
    const { context, page } = await signedIn(browser);
    await page.goto("/admin/inhaltsmodell/team");
    await page.getByRole("button", { name: /^Telefon/ }).first().click();
    await page.getByLabel("Feldname").fill("mobile");
    await page.getByRole("button", { name: "Änderungen prüfen" }).click();
    const preview = page.getByRole("dialog", { name: "Änderungen an «Person»" });
    await expect(preview).toContainText("Feld «Telefon» heisst neu «mobile» (vorher «telefon»); die Werte bleiben.");
    await preview.getByRole("button", { name: "Änderungen übernehmen" }).click();
    await expect(page.locator(".ed-saved")).toHaveText("Gespeichert.");

    // Löschen: ohne Bestätigung erscheint die Meldung am Kästchen, mit Bestätigung wird übernommen.
    await page.getByRole("button", { name: "«Über mich» entfernen" }).click();
    await page.getByRole("button", { name: "Änderungen prüfen" }).click();
    const loss = page.getByRole("dialog", { name: "Änderungen an «Person»" });
    await expect(loss).toContainText("Feld «Über mich» wird gelöscht – seine Werte gehen verloren.");
    await loss.getByRole("button", { name: "Übernehmen und Werte löschen" }).click();
    await expect(loss.getByText("Bitte bestätigen, dass Werte gelöscht werden dürfen.")).toBeVisible();
    await loss.getByLabel("Ich verstehe, dass gespeicherte Werte gelöscht werden.").check();
    await loss.getByRole("button", { name: "Übernehmen und Werte löschen" }).click();
    await expect(page.locator(".ed-saved")).toHaveText("Gespeichert.");
    await expect(page.getByRole("button", { name: /^Über mich/ })).toHaveCount(0);

    await page.goto("/admin/inhaltsmodell/protokoll");
    await expect(page.getByText("Feld «Telefon» heisst neu «mobile»")).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await context.close();

    const guest = await visitor(browser);
    await guest.page.goto("/team/ana");
    await expect(guest.page.getByRole("definition").filter({ hasText: "079 123 45 67" })).toBeVisible();
    await guest.context.close();
  });

  test("Tastatur: Feldtyp-Dialog mit Escape, Reihenfolge und Einstellungen ohne Maus; ungespeicherte Änderungen sichtbar", async ({ browser }) => {
    const { context, page } = await signedIn(browser);
    await page.goto("/admin/inhaltsmodell/team");
    const add = page.locator("#ct-add-field");
    await add.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Feldtyp wählen" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: /^Text\b/ })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(add).toBeFocused();

    // Nach unten verschieben: Fokus bleibt beim verschobenen Feld.
    const down = page.getByRole("button", { name: "«Name» nach unten" });
    await down.focus();
    await page.keyboard.press("Enter");
    const toggle = page.locator(".ed-fieldcard__toggle").nth(1);
    await expect(toggle).toBeFocused();
    await expect(toggle).toContainText("Name");
    await expect(page.locator(".ed-dirty")).toHaveText("Ungespeicherte Änderungen");
    // Einstellungen per Tastatur auf- und zuklappen.
    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Tab");
    await expect(page.getByLabel("Beschriftung (Deutsch)").nth(0)).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await context.close();
  });

  test("Blöcke «Einträge» und «Einzeleintrag» auf einer Seite; Auswahl der Typen kommt aus dem Inhaltsmodell", async ({ browser }) => {
    const { cms } = testCms();
    await cms.schema.save("system", {
      kind: "global",
      slug: "hinweise",
      labels: { singular: { de: "Hinweise" }, plural: { de: "Hinweise" } },
      drafts: false,
      fields: [{ id: "hinweis01", name: "hinweis", label: { de: "Hinweis" }, type: "text", localized: true }],
    });
    await cms.ready({ fresh: true });
    await cms.system.global("hinweise")?.update({ data: { hinweis: "Heute bis 2 Uhr geöffnet." } });
    await cms.system.collections.pages.create({
      status: "published",
      data: { title: "Über uns", slug: "ueber-uns", content: [{ type: "entries", heading: "Das Team", contentType: "team" } as never, { type: "single", contentType: "hinweise" } as never] },
    });
    await cms.close();

    const guest = await visitor(browser);
    // Angelegt in einem anderen Prozess (diesem Test): Die Website übernimmt die Struktur spätestens nach einer Sekunde.
    await expect(async () => {
      await guest.page.goto("/ueber-uns");
      await expect(guest.page.getByText("Heute bis 2 Uhr geöffnet.")).toBeVisible({ timeout: 500 });
    }).toPass({ timeout: 10_000 });
    const block = guest.page.getByRole("region", { name: "Das Team" });
    await expect(block.getByRole("article")).toHaveCount(1);
    await expect(block.getByRole("link", { name: "Ana Muster (Leitung)", exact: true })).toBeVisible();
    await expect(guest.page.getByText("Heute bis 2 Uhr geöffnet.")).toBeVisible();
    expect(await axe(guest.page)).toEqual([]);
    await guest.context.close();

    // In der Verwaltung bietet der Block die eigenen Typen zur Auswahl an.
    const { context, page } = await signedIn(browser);
    await page.goto("/admin/inhaltsmodell");
    await expect(page.getByRole("rowheader", { name: "Hinweise" })).toBeVisible();
    await context.close();
  });

  test("Rechte: Redaktion sieht das Inhaltsmodell nicht und kann es auch über die Schnittstelle nicht ändern", async ({ browser }) => {
    const { context, page } = await signedIn(browser, EDITOR.email);
    await page.goto("/admin/inhalte/team");
    await expect(page.getByRole("link", { name: "Inhaltsmodell" })).toHaveCount(0);
    expect((await page.goto("/admin/inhaltsmodell"))?.status()).toBe(404);
    const direct = await page.request.post("/api/v1/schema", { data: { definition: { kind: "collection", slug: "x" } }, headers: { origin: E2E_URL } });
    expect(direct.status()).toBe(403);
    await context.close();
  });

  test("Beschriftungen in der Sprache der Seite (fr) und Reihenfolge der Einträge (neueste zuerst)", async ({ browser }) => {
    const { context, page } = await signedIn(browser);
    await page.goto("/admin/inhaltsmodell/team");
    await page.getByRole("button", { name: /^Telefon/ }).first().click();
    await page.getByLabel("Beschriftung (Français)").fill("Téléphone");
    await page.getByLabel("Sortieren", { exact: true }).selectOption({ label: "Neueste zuerst" });
    await page.getByRole("button", { name: "Änderungen prüfen" }).click();
    const preview = page.getByRole("dialog", { name: "Änderungen an «Person»" });
    await expect(preview).toContainText("Einstellungen geändert.");
    await preview.getByRole("button", { name: "Änderungen übernehmen" }).click();
    await expect(page.locator(".ed-saved")).toHaveText("Gespeichert.");
    await context.close();

    const { cms } = testCms();
    await cms.ready({ fresh: true });
    await cms.system.collection("team")?.create({ status: "published", data: { name: "Zora Neu", adresse: "zora" } });
    await cms.close();

    const guest = await visitor(browser);
    await expect(async () => {
      await guest.page.goto("/fr/team/ana");
      await expect(guest.page.getByRole("term").filter({ hasText: "Téléphone" })).toBeVisible({ timeout: 500 });
    }).toPass({ timeout: 10_000 });
    await guest.page.goto("/team");
    await expect(guest.page.getByRole("heading", { level: 2 }).first()).toHaveText("Zora Neu");
    await guest.context.close();
  });

  test("Inhaltstyp löschen: Bestätigung nötig, danach sind Seiten und Einträge weg", async ({ browser, request }) => {
    const { context, page } = await signedIn(browser);
    // Ein zweiter, kleiner Typ zum Löschen.
    await page.goto("/admin/inhaltsmodell/neu?art=inhaltstyp");
    await page.getByLabel("Bezeichnung Einzahl (Deutsch)").fill("Angebot");
    await page.getByLabel("Bezeichnung Mehrzahl (Deutsch)").fill("Angebote");
    await addField(page, "Text", "Titel");
    await page.getByRole("button", { name: "Prüfen und anlegen" }).click();
    await page.getByRole("dialog", { name: "«Angebot» anlegen" }).getByRole("button", { name: "Anlegen" }).click();
    await expect(page).toHaveURL(/\/admin\/inhaltsmodell\/angebote\?angelegt=1$/);

    await page.getByRole("button", { name: "Löschen" }).click();
    const dialog = page.getByRole("dialog", { name: "«Angebot» löschen?" });
    await dialog.getByRole("button", { name: "Endgültig löschen" }).click();
    await expect(dialog.getByText("Bitte bestätigen, dass alle Inhalte gelöscht werden dürfen.")).toBeVisible();
    await dialog.getByLabel("Ich verstehe, dass alle Inhalte gelöscht werden.").check();
    await dialog.getByRole("button", { name: "Endgültig löschen" }).click();
    await expect(page).toHaveURL(/\/admin\/inhaltsmodell\?geloescht=/);
    await expect(page.getByRole("status")).toContainText("«Angebot» wurde gelöscht.");
    expect((await request.get("/api/v1/angebote")).status()).toBe(404);
    await context.close();
  });
});
