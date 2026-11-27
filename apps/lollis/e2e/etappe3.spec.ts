/**
 * Etappe 3 im Browser: Mediathek, Bildauswahl, Block-Editor, Entwurf neben dem veröffentlichten Stand
 * und Versionsverlauf. Abnahme (PRD): Eine Seite aus fünf Blöcken wird veröffentlicht, geändert und auf
 * die vorherige Version zurückgesetzt; Besucher sehen nie einen Entwurf.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { ADMIN, EDITOR, login, testCms } from "./helpers";

const AXE_SOURCE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const IMAGE = path.resolve(import.meta.dirname, "fixtures/stimmung.jpg");

async function expectNoAxeViolations(page: Page): Promise<void> {
  await page.addScriptTag({ content: AXE_SOURCE });
  const violations = await page.evaluate(async () => {
    const axe = (window as unknown as { axe: { run: (context: Document, options: object) => Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }> } }).axe;
    const result = await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] });
    return result.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`);
  });
  expect(violations).toEqual([]);
}

test.describe("Etappe 3: Mediathek, Blöcke, Versionen", () => {
  test("Mediathek: Hochladen verlangt Alternativtext; Fokuspunkt und Ordner speichern; Verwendung", async ({ page }) => {
    await login(page, EDITOR.email);
    await page.getByRole("link", { name: "Medien" }).click();
    await expect(page.getByRole("heading", { name: "Alle Bilder" })).toBeVisible();
    await expectNoAxeViolations(page);

    await page.getByRole("button", { name: "Hochladen" }).click();
    await page.getByLabel(/^Datei/).setInputFiles(IMAGE);
    await page.getByRole("group", { name: "Neues Bild hochladen" }).getByRole("button", { name: "Hochladen" }).click();
    await expect(page.getByText("Beschreibe das Bild für Menschen, die es nicht sehen (Alternativtext).")).toBeVisible();
    await expect(page.getByLabel("Alternativtext")).toBeFocused();
    await page.getByLabel("Alternativtext").fill("Warmes Licht im Eingangsbereich");
    await page.getByRole("group", { name: "Neues Bild hochladen" }).getByRole("button", { name: "Hochladen" }).click();

    await expect(page).toHaveURL(/\/admin\/medien\/[0-9a-f-]{36}\?hochgeladen=1$/);
    await expect(page.getByText("Hochgeladen. Prüfe den Fokuspunkt")).toBeVisible();
    await page.getByLabel("Waagrecht (%)").fill("30");
    await page.getByLabel("Senkrecht (%)").fill("20");
    await expect(page.locator(".ed-dirty")).toBeVisible();
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(page.locator(".ed-saved")).toHaveText("Gespeichert.");
    await expect(page.getByText("Das Bild wird noch nirgends verwendet.")).toBeVisible();
    // Löschen dürfen nur Administratoren.
    await expect(page.getByRole("button", { name: "Bild löschen" })).toHaveCount(0);
    await expectNoAxeViolations(page);

    const id = page.url().split("/").pop()?.split("?")[0] ?? "";
    const { cms } = testCms();
    const item = await cms.system.media.findById(id);
    await cms.close();
    expect(item?.focalPoint).toEqual({ x: 0.3, y: 0.2 });
    expect(item?.sources.map((source) => source.format)).toContain("avif");
  });

  test("Block-Editor mit Bildauswahl; Abnahme: fünf Blöcke veröffentlichen, ändern, vorherige Version zurückholen", async ({ page, request }) => {
    const { cms } = testCms();
    const image = await cms.system.media.upload({ file: new Uint8Array(readFileSync(IMAGE)), filename: "zimmer.jpg", alt: "Zimmer mit gedämpftem Licht" });
    await cms.close();

    await login(page, ADMIN.email);
    await page.goto("/admin/inhalte/pages/neu");
    await page.getByRole("textbox", { name: /^Titel \(Pflicht/ }).fill("Ambiente");
    await page.getByRole("textbox", { name: /^Adresse/ }).fill("ambiente-test");

    const addBlock = async (label: string) => {
      await page.getByLabel("Blocktyp").selectOption({ label });
      await page.getByRole("button", { name: "Block hinzufügen" }).click();
    };
    await addBlock("Stimmungsbild");
    const hero = page.getByRole("listitem").filter({ hasText: "Block 1: Stimmungsbild" });
    await hero.getByRole("textbox", { name: /^Überschrift/ }).fill("Willkommen");
    await hero.getByRole("button", { name: "Bild wählen" }).click();
    const picker = page.getByRole("dialog", { name: "Bild wählen" });
    await expect(picker).toBeVisible();
    await expectNoAxeViolations(page);
    await picker.getByRole("button", { name: "Zimmer mit gedämpftem Licht" }).click();
    await expect(picker).toHaveCount(0);
    await expect(hero.getByRole("img", { name: "Zimmer mit gedämpftem Licht" })).toBeVisible();
    await expect(hero.getByRole("button", { name: "Anderes Bild wählen" })).toBeFocused();

    await addBlock("Text");
    const textBlock = page.getByRole("listitem").filter({ hasText: "Block 2: Text" });
    await textBlock.getByRole("textbox").last().fill("Diskret und stilvoll.");
    await addBlock("Happy-Hour-Hinweis");
    await addBlock("Öffnungszeiten und Anfahrt");
    await addBlock("Kundenstimmen");
    // Reihenfolge per Tastatur-Knopf ändern.
    await page.getByRole("button", { name: "Block 5: Kundenstimmen nach oben" }).click();
    await expect(page.locator(".ed-blocks .ed-list__title")).toHaveText([
      "Block 1: Stimmungsbild",
      "Block 2: Text",
      "Block 3: Happy-Hour-Hinweis",
      "Block 4: Kundenstimmen",
      "Block 5: Öffnungszeiten und Anfahrt",
    ]);
    await expectNoAxeViolations(page);

    await page.getByRole("button", { name: "Entwurf speichern" }).click();
    await expect(page).toHaveURL(/\/admin\/inhalte\/pages\/[0-9a-f-]{36}$/);
    const id = page.url().split("/").pop() ?? "";
    await page.getByRole("button", { name: "Veröffentlichen" }).click();
    await expect(page.locator(".ed-saved")).toContainText("Veröffentlicht um");

    // Ändern: Entwurf neben dem veröffentlichten Stand.
    await hero.getByRole("textbox", { name: /^Überschrift/ }).fill("Willkommen (Entwurf)");
    await page.getByRole("button", { name: "Als Entwurf speichern" }).click();
    await expect(page.locator(".ed-draft-note")).toBeVisible();
    const visitorView = async () => ((await (await request.get(`/api/v1/pages/${id}`)).json()) as { content: { type: string; heading?: string }[] }).content;
    expect((await visitorView())[0]?.heading).toBe("Willkommen");
    expect(JSON.stringify(await (await request.get(`/api/v1/pages/${id}?draft=true`)).json())).not.toContain("Entwurf");

    await page.getByRole("button", { name: "Änderungen veröffentlichen" }).click();
    await expect(page.locator(".ed-saved")).toContainText("Veröffentlicht um");
    expect((await visitorView())[0]?.heading).toBe("Willkommen (Entwurf)");

    // Vorherige Version zurückholen: zuerst als Entwurf, nach dem Veröffentlichen live.
    await page.getByRole("button", { name: "Versionen anzeigen" }).click();
    await expect(page.locator(".ed-versions__number")).toHaveText(["Version 2", "Version 1"]);
    await page.getByRole("button", { name: "Version 1 zurückholen" }).click();
    await expect(page.locator(".ed-saved")).toContainText("Version 1 als Entwurf zurückgeholt");
    await expect(hero.getByRole("textbox", { name: /^Überschrift/ })).toHaveValue("Willkommen");
    expect((await visitorView())[0]?.heading).toBe("Willkommen (Entwurf)");
    await page.getByRole("button", { name: "Änderungen veröffentlichen" }).click();
    await expect(page.locator(".ed-saved")).toContainText("Veröffentlicht um");
    const restored = await visitorView();
    expect(restored.map((block) => block.type)).toEqual(["hero", "text", "happyHour", "testimonials", "visit"]);
    expect(restored[0]?.heading).toBe("Willkommen");
    await expectNoAxeViolations(page);
  });

  test("Bild-Verwendung zeigt die Seite; Administrator löscht das Bild – es verschwindet überall", async ({ page }) => {
    await login(page, ADMIN.email);
    await page.goto("/admin/medien?suche=Zimmer");
    await page.getByRole("link", { name: /zimmer\.jpg/ }).click();
    const usage = page.getByRole("region", { name: "Verwendung" });
    await expect(usage.getByRole("link", { name: "Ambiente" })).toBeVisible();
    await expect(usage).toContainText("gespeicherter Stand, frühere Versionen");
    await page.getByRole("button", { name: "Bild löschen" }).click();
    const dialog = page.getByRole("dialog", { name: "Bild endgültig löschen?" });
    await expect(dialog).toContainText("an 1 Stelle verwendet");
    await expect(dialog.getByRole("button", { name: "Abbrechen" })).toBeFocused();
    await dialog.getByRole("button", { name: "Endgültig löschen" }).click();
    await expect(page).toHaveURL(/\/admin\/medien$/);
    await expect(page.getByRole("link", { name: /zimmer\.jpg/ })).toHaveCount(0);
  });
});
