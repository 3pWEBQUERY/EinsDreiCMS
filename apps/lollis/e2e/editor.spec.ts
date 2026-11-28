/**
 * Etappe 4: Live-Bearbeitung. Abnahme (PRD): Alle fünf Zustände aus dem Abschnitt Live-Bearbeitung
 * sind als Browser-Tests abgedeckt, und im HTML für Besucher steckt kein Editor-Code.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { ADMIN, EDITOR, PASSWORD, testCms } from "./helpers";
import { E2E_URL } from "./env";

const AXE_SOURCE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const IMAGE = path.resolve(import.meta.dirname, "fixtures/stimmung.jpg");
const MARKER = "einsdrei-live-editor";
let pageId = "";

async function axe(page: Page): Promise<string[]> {
  await page.addScriptTag({ content: AXE_SOURCE });
  return page.evaluate(async () => {
    const runner = (window as unknown as { axe: { run: (context: Document, options: object) => Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }> } }).axe;
    const result = await runner.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] });
    return result.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`);
  });
}

type StorageState = Awaited<ReturnType<BrowserContext["storageState"]>>;
/** Eine Anmeldung pro Person für alle Tests (die Anmeldung ist pro IP-Adresse begrenzt). */
const sessions = new Map<string, StorageState>();

/** Angemeldet über die REST-Schnittstelle; danach die Testseite mit geladenem Editor. */
async function staff(browser: Browser, email = ADMIN.email): Promise<{ context: BrowserContext; page: Page }> {
  const options = { viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" as const };
  let state = sessions.get(email);
  if (!state) {
    const fresh = await browser.newContext(options);
    const login = await fresh.request.post("/api/v1/auth/login", { data: { email, password: PASSWORD }, headers: { origin: E2E_URL } });
    expect(login.status()).toBe(200);
    state = await fresh.storageState();
    sessions.set(email, state);
    await fresh.close();
  }
  const context = await browser.newContext({ ...options, storageState: state });
  const page = await context.newPage();
  await page.goto("/live");
  await expect(page.locator(".ed-live-bar")).toBeVisible();
  // Einträge der Seite sind geladen (Bearbeiten klappt auch bei kurz unterbrochener Verbindung).
  await expect(page.locator('.ed-live-ui[data-ready="true"]')).toHaveCount(1);
  return { context, page };
}

const heading = (page: Page) => page.locator('[data-ed-field="content.0.heading"]');
const status = (page: Page) => page.locator(".ed-live-bar__status");

async function liveHeading(page: Page): Promise<string> {
  const response = await page.context().request.fetch(`${E2E_URL}/api/v1/pages/${pageId}`, { headers: { cookie: "" } });
  const body = (await response.json()) as { content: { heading?: string }[] };
  return body.content[0]?.heading ?? "";
}

async function draftHeading(): Promise<string> {
  const { cms } = testCms();
  const doc = await cms.system.collections.pages.findById(pageId, { draft: true });
  await cms.close();
  return (doc?.content[0] as { heading?: string } | undefined)?.heading ?? "";
}

async function typeInHeading(page: Page, text: string): Promise<void> {
  await heading(page).click();
  await expect(heading(page)).toHaveAttribute("contenteditable", /plaintext-only|true/);
  await page.keyboard.type(text);
}

test.describe("Live-Bearbeitung", () => {
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async () => {
    const { cms } = testCms();
    const existing = await cms.system.collections.pages.find({ where: { slug: { equals: "live" } }, trash: "include", limit: 1 });
    if (existing.docs[0]) {
      pageId = existing.docs[0].id;
      await cms.close();
      return;
    }
    const image = await cms.system.media.upload({ file: new Uint8Array(readFileSync(IMAGE)), filename: "live.jpg", alt: "Warmes Licht" });
    const page = await cms.system.collections.pages.create({
      status: "published",
      data: {
        title: "Live",
        slug: "live",
        content: [
          { type: "hero", heading: "Willkommen", image: image.id, primary: { label: "Girls", href: "/girls" } },
          { type: "text", heading: "Über uns", body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Diskret und stilvoll." }] }] } },
          { type: "happyHour" },
        ],
      },
    });
    pageId = page.id;
    await cms.close();
  });

  test("Besucher erhalten keinen Editor-Code und keine Markierungen", async ({ browser, request }) => {
    const html = await (await request.get("/live", { headers: { cookie: "lollis_age=1" } })).text();
    expect(html).not.toContain("data-ed-");
    expect(html).not.toContain(MARKER);
    const scripts = [...new Set([...html.matchAll(/src="(\/_next\/static\/[^"]+\.js)"/g)].map((match) => match[1] ?? ""))];
    expect(scripts.length).toBeGreaterThan(0);
    for (const script of scripts) {
      const code = await (await request.get(script)).text();
      expect(code, script).not.toContain(MARKER);
    }
    // Bearbeitende erhalten Leiste und Markierungen.
    const { context, page } = await staff(browser);
    await expect(page.locator(`[data-editor="${MARKER}"]`)).toHaveCount(1);
    await expect(heading(page)).toHaveAttribute("data-ed-doc", `c:pages:${pageId}`);
    await context.close();
  });

  test("Text an Ort und Stelle: läuft als Entwurf, Besucher sehen den veröffentlichten Stand; Veröffentlichen macht ihn live", async ({ browser }) => {
    const { context, page } = await staff(browser);
    await typeInHeading(page, " im Haus");
    await page.keyboard.press("Enter");
    await expect(status(page)).toContainText("Entwurf gespeichert um");
    expect(await draftHeading()).toBe("Willkommen im Haus");
    expect(await liveHeading(page)).toBe("Willkommen");
    await page.getByRole("button", { name: "Veröffentlichen" }).click();
    await expect(page.locator(".ed-live-notice")).toContainText("Veröffentlicht um");
    expect(await liveHeading(page)).toBe("Willkommen im Haus");
    await context.close();
  });

  test("Zustand: ungespeicherte Änderungen beim Verlassen der Seite werden nachgefragt", async ({ browser }) => {
    const { context, page } = await staff(browser);
    // Speichern hängt (langsame Verbindung): Die Änderung ist noch nicht gesichert.
    await page.route("**/api/v1/pages/**", async (route) => {
      if (route.request().method() === "PATCH") {
        await new Promise((resolve) => setTimeout(resolve, 20_000));
      }
      await route.fallback();
    });
    await typeInHeading(page, "!");
    let asked = false;
    page.once("dialog", async (dialog) => {
      asked = dialog.type() === "beforeunload";
      await dialog.dismiss();
    });
    await page.getByRole("link", { name: "Lollis – Startseite" }).click();
    await expect.poll(() => asked).toBe(true);
    await expect(page).toHaveURL(/\/live$/);
    await context.close();
  });

  test("Zustand: Verbindung unterbrochen während des Speicherns – Änderungen bleiben und gehen danach raus", async ({ browser }) => {
    const { context, page } = await staff(browser);
    await context.setOffline(true);
    await typeInHeading(page, " (offline)");
    await expect(status(page)).toContainText("Keine Verbindung – Änderungen bleiben erhalten");
    await expect(heading(page)).toContainText("(offline)");
    await expect(page.getByRole("button", { name: "Erneut versuchen" })).toBeVisible();
    // Sobald die Verbindung zurück ist, sendet der Editor selbst erneut.
    await context.setOffline(false);
    await expect(status(page)).toContainText("Entwurf gespeichert um");
    expect(await draftHeading()).toContain("(offline)");
    await context.close();
  });

  test("Zustand: ungültige Eingabe zeigt den Fehler am Feld, nicht als allgemeine Meldung", async ({ browser }) => {
    const { context, page } = await staff(browser);
    await heading(page).click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("x".repeat(130));
    await expect(status(page)).toHaveText("Eingabe prüfen");
    await expect(heading(page)).toHaveAttribute("aria-invalid", "true");
    const bubble = page.locator(".ed-live-issue");
    await expect(bubble).toHaveText(/Höchstens 120 Zeichen/);
    await expect(heading(page)).toHaveAttribute("aria-errormessage", (await bubble.getAttribute("id")) ?? "");
    await heading(page).click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("Willkommen zurück");
    await expect(status(page)).toContainText("Entwurf gespeichert um");
    await expect(heading(page)).not.toHaveAttribute("aria-invalid", "true");
    await context.close();
  });

  test("Zustand: Sitzung abgelaufen während des Bearbeitens – erneut anmelden, nichts geht verloren", async ({ browser }) => {
    const { context, page } = await staff(browser);
    await context.clearCookies();
    await typeInHeading(page, " – nach der Anmeldung");
    const dialog = page.getByRole("dialog", { name: "Bitte erneut anmelden" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("E-Mail")).toHaveValue(ADMIN.email);
    await expect(heading(page)).toContainText("nach der Anmeldung");
    await dialog.getByLabel("Passwort", { exact: true }).fill(PASSWORD);
    await dialog.getByRole("button", { name: "Anmelden" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(status(page)).toContainText("Entwurf gespeichert um");
    expect(await draftHeading()).toBe("Willkommen zurück – nach der Anmeldung");
    await context.close();
  });

  test("Zustand: zurück zu einer früheren Version", async ({ browser }) => {
    const { context, page } = await staff(browser);
    await page.getByRole("button", { name: "Versionen" }).click();
    const panel = page.getByRole("complementary", { name: "Versionen" });
    await expect(panel.locator(".ed-versions__number").first()).toHaveText("Version 2");
    await panel.getByRole("button", { name: "Version 1 zurückholen" }).click();
    await expect(page.locator(".ed-live-notice")).toContainText("Version 1 als Entwurf zurückgeholt");
    await expect(heading(page)).toHaveText("Willkommen");
    expect(await liveHeading(page)).toBe("Willkommen im Haus");
    await page.getByRole("button", { name: "Veröffentlichen" }).click();
    await expect(page.locator(".ed-live-notice")).toContainText("Veröffentlicht um");
    expect(await liveHeading(page)).toBe("Willkommen");
    await context.close();
  });

  test("Konflikt: Zwei Personen bearbeiten gleichzeitig – der Konflikt wird angezeigt statt überschrieben", async ({ browser }) => {
    const first = await staff(browser, ADMIN.email);
    const second = await staff(browser, EDITOR.email);
    await typeInHeading(second.page, " (Redaktion)");
    await expect(status(second.page)).toContainText("Entwurf gespeichert um");
    await typeInHeading(first.page, " (Chefin)");
    const dialog = first.page.getByRole("dialog", { name: "Gleichzeitig bearbeitet" });
    await expect(dialog).toContainText("Redaktion hat «Seite»");
    await dialog.getByRole("button", { name: "Meine Fassung übernehmen" }).click();
    await expect(status(first.page)).toContainText("Entwurf gespeichert um");
    expect(await draftHeading()).toBe("Willkommen (Chefin)");
    await first.context.close();
    await second.context.close();
  });

  test("Blöcke: hinzufügen, verschieben, duplizieren, entfernen; Seitenleiste mit den übrigen Feldern", async ({ browser }) => {
    const { context, page } = await staff(browser);
    const types = async () => {
      const { cms } = testCms();
      const doc = await cms.system.collections.pages.findById(pageId, { draft: true });
      await cms.close();
      return (doc?.content ?? []).map((block) => block.type);
    };
    await page.locator('[data-ed-block="content.1"]').click({ position: { x: 4, y: 4 } });
    const chip = page.getByRole("toolbar", { name: /Block 2: Text/ });
    await expect(chip).toBeVisible();
    await chip.getByRole("button", { name: "Text: Duplizieren" }).click();
    await expect.poll(types).toEqual(["hero", "text", "text", "happyHour"]);
    await page.getByRole("toolbar", { name: /Block 3: Text/ }).getByRole("button", { name: "Text: Nach unten" }).click();
    await expect.poll(types).toEqual(["hero", "text", "happyHour", "text"]);
    const moved = page.getByRole("toolbar", { name: /Block 4: Text/ });
    await moved.getByRole("button", { name: "Text: Entfernen" }).click();
    await page.getByRole("dialog", { name: "Block entfernen?" }).getByRole("button", { name: "Block entfernen" }).click();
    await expect.poll(types).toEqual(["hero", "text", "happyHour"]);

    await page.locator('[data-ed-block="content.2"]').click({ position: { x: 4, y: 4 } });
    const happy = page.getByRole("toolbar", { name: /Block 3: Happy-Hour-Hinweis/ });
    await happy.getByRole("button", { name: "Happy-Hour-Hinweis: Block danach hinzufügen" }).click();
    await page.getByRole("button", { name: "Kundenstimmen" }).click();
    await expect.poll(types).toEqual(["hero", "text", "happyHour", "testimonials"]);
    const sidebar = page.getByRole("complementary", { name: "Block 4" });
    await expect(sidebar).toBeVisible();
    await sidebar.getByRole("textbox", { name: /^Überschrift/ }).fill("Stimmen");
    await expect(status(page)).toContainText("Entwurf gespeichert um");
    expect(await axe(page)).toEqual([]);
    await context.close();
  });

  test("Sofort sichtbar: Änderungen aus der Seitenleiste erscheinen auf der Seite, bevor sie gesichert sind; entfernte Blöcke verschwinden sofort", async ({ browser }) => {
    const { context, page } = await staff(browser);
    // Sichern hält an, bis der Test es freigibt: Was jetzt auf der Seite steht, kommt aus dem Editor, nicht vom Server.
    const hold: { release?: () => void } = {};
    const gate = new Promise<null>((resolve) => {
      hold.release = () => {
        resolve(null);
      };
    });
    await page.route("**/api/v1/pages/**", async (route) => {
      if (route.request().method() === "PATCH") {
        await gate;
      }
      await route.fallback();
    });
    await page.locator('[data-ed-block="content.1"]').click({ position: { x: 4, y: 4 } });
    await page.getByRole("toolbar", { name: /Block 2: Text/ }).getByRole("button", { name: "Text: Einstellungen" }).click();
    const sidebar = page.getByRole("complementary", { name: "Block 2" });
    const field = sidebar.getByRole("textbox", { name: /^Überschrift/ });
    await field.fill("");
    await page.keyboard.type("Über uns heute");
    const onPage = page.locator('[data-ed-field="content.1.heading"]');
    await expect(onPage).toHaveText("Über uns heute");
    await expect(status(page)).not.toContainText("Entwurf gespeichert um");
    await expect(field).toBeFocused();

    // Entfernen: Der Block ist sofort weg, auch wenn das Sichern noch läuft.
    await page.getByRole("toolbar", { name: /Block 2: Text/ }).getByRole("button", { name: "Text: Entfernen" }).click();
    await page.getByRole("dialog", { name: "Block entfernen?" }).getByRole("button", { name: "Block entfernen" }).click();
    await expect(page.getByText("Über uns heute")).toBeHidden();

    hold.release?.();
    await expect(status(page)).toContainText("Entwurf gespeichert um");
    const { cms } = testCms();
    const doc = await cms.system.collections.pages.findById(pageId, { draft: true });
    await cms.close();
    expect((doc?.content ?? []).map((block) => block.type)).toEqual(["hero", "happyHour", "testimonials"]);
    await context.close();
  });

  test("Tastatur: markierte Felder sind erreichbar, Enter bearbeitet, Escape beendet", async ({ browser }) => {
    const { context, page } = await staff(browser);
    await heading(page).focus();
    await page.keyboard.press("Enter");
    await expect(heading(page)).toHaveAttribute("contenteditable", /plaintext-only|true/);
    await page.keyboard.type("!");
    await page.keyboard.press("Escape");
    await expect(heading(page)).not.toHaveAttribute("contenteditable", /.+/);
    await expect(status(page)).toContainText("Entwurf gespeichert um");
    await page.getByRole("button", { name: "Bearbeiten" }).click();
    await expect(page.getByRole("button", { name: "Bearbeiten" })).toHaveAttribute("aria-pressed", "false");
    await expect(heading(page)).not.toHaveAttribute("tabindex", "0");
    await context.close();
  });

  test("Redakteur: speichert Entwürfe, sieht aber kein «Veröffentlichen»", async ({ browser }) => {
    const { context, page } = await staff(browser, EDITOR.email);
    await typeInHeading(page, "?");
    await expect(status(page)).toContainText("Entwurf gespeichert um");
    await expect(page.getByRole("button", { name: "Veröffentlichen" })).toHaveCount(0);
    await context.close();
  });

  test("Wochenplan: Profil mit einem Klick dieser Woche zuordnen – sofort auf der Seite", async ({ browser, request }) => {
    const { cms } = testCms();
    const [existing] = (await cms.system.collections.profiles.find({ where: { slug: { equals: "sina" } }, trash: "include", limit: 1 })).docs;
    if (existing) {
      await cms.system.collections.profiles.update({ id: existing.id, status: "published", data: { presence: { from: null, until: null, announce: false } } });
    } else {
      const photo = await cms.system.media.upload({ file: new Uint8Array(readFileSync(IMAGE)), filename: "plan.jpg", alt: "Sina, Porträt" });
      await cms.system.collections.profiles.create({ status: "published", data: { name: "Sina", slug: "sina", portrait: photo.id } });
    }
    await cms.close();
    const { context, page } = await staff(browser);
    await page.getByRole("button", { name: "Wochenplan" }).click();
    const panel = page.getByRole("complementary", { name: "Wochenplan" });
    await panel.getByRole("group", { name: "Sina" }).getByRole("radio", { name: "Diese Woche" }).check();
    await expect(panel.getByRole("status")).toContainText("Sina: Diese Woche – auf der Seite sichtbar.");
    const list = await (await request.get("/api/v1/profiles?pagination=false")).json() as { docs: { name: string; presence: { from: string | null } }[] };
    expect(list.docs.find((profile) => profile.name === "Sina")?.presence.from).not.toBeNull();
    expect(await axe(page)).toEqual([]);
    await context.close();
  });
});
