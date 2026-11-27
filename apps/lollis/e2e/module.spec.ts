/**
 * Etappe 6: Module auf lollis.ch – Formulare (Kontakt, Eingangsliste) und Blog.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { ADMIN, login, testCms } from "./helpers";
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

async function visitor(browser: Browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  await context.addCookies([{ name: "lollis_age", value: "1", url: E2E_URL }]);
  const page = await context.newPage();
  // Das Formular gilt erst nach ein paar Sekunden als von Menschen ausgefüllt: Uhr im Browser zurückstellen.
  await page.clock.install({ time: Date.now() - 10_000 });
  return { context, page };
}

const paragraph = (text: string) => ({ type: "doc" as const, content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

test.describe("Module: Formulare und Blog", () => {
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async () => {
    const { cms } = testCms();
    const { forms, pages, posts } = cms.system.collections;
    if ((await forms.count({ where: { slug: { equals: "kontakt-test" } } })) > 0) {
      await cms.close();
      return;
    }
    const form = await forms.create({
      status: "published",
      data: {
        title: "Kontakt",
        slug: "kontakt-test",
        intro: "Wir antworten diskret.",
        submitLabel: "Anfrage senden",
        successMessage: "Danke – wir melden uns heute noch.",
        recipients: "team@lollis.test",
        fields: [
          { label: "Name", type: "text", required: true },
          { label: "E-Mail", type: "email", required: true, hint: "Nur für die Antwort." },
          { label: "Telefon", type: "tel" },
          { label: "Nachricht", type: "textarea", required: true },
          { label: "Ich bin einverstanden, dass meine Angaben für die Antwort gespeichert werden.", type: "checkbox", required: true },
        ],
      },
    });
    await forms.update({ id: form.id, locale: "fr", status: "published", data: { title: "Contact", submitLabel: "Envoyer la demande" } });
    await pages.create({ status: "published", data: { title: "Schreib uns", slug: "schreib-uns", content: [{ type: "form", form: form.id }] } });
    await posts.create({ status: "published", data: { title: "Neue Öffnungszeiten", slug: "oeffnungszeiten", date: day(-1), excerpt: "Ab Dezember länger offen.", body: paragraph("Neu bis Mitternacht.") } });
    await posts.create({ status: "published", data: { title: "Willkommen im Blog", slug: "willkommen", date: day(-5), body: paragraph("Hier gibt es Neuigkeiten.") } });
    await posts.create({ status: "published", data: { title: "Noch nicht", slug: "spaeter", date: day(3), body: paragraph("Später.") } });
    await pages.create({ status: "published", data: { title: "Neuigkeiten", slug: "neuigkeiten", content: [{ type: "posts", heading: "Aus dem Blog", limit: 2 }] } });
    await cms.close();
  });

  test("Formular: Fehler am Feld und in der Zusammenfassung, dann gesendet; Anfrage in der Eingangsliste", async ({ browser }) => {
    const { context, page } = await visitor(browser);
    await page.goto("/schreib-uns");
    await expect(page.getByRole("main").getByRole("heading", { level: 2, name: "Kontakt" })).toBeVisible();
    await expect(page.getByLabel("Telefon (optional)")).toBeVisible();
    await page.getByRole("button", { name: "Anfrage senden" }).click();
    const summary = page.getByRole("alert").filter({ hasText: "Bitte 4 Angaben prüfen:" });
    await expect(summary).toBeFocused();
    await expect(page.getByLabel("Name", { exact: true })).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByLabel("Name", { exact: true })).toHaveAccessibleDescription("Bitte ausfüllen.");
    expect(await axe(page)).toEqual([]);
    await summary.getByRole("link", { name: /^E-Mail:/ }).click();
    await expect(page.getByLabel("E-Mail")).toBeFocused();

    await page.getByLabel("Name", { exact: true }).fill("Ana Muster");
    await page.getByLabel("E-Mail").fill("kein-at");
    await page.getByLabel("Nachricht").fill("Gibt es heute noch einen Termin?");
    await page.getByLabel(/Ich bin einverstanden/).check();
    await page.getByRole("button", { name: "Anfrage senden" }).click();
    await expect(page.getByLabel("E-Mail")).toHaveAccessibleDescription(/Nur für die Antwort\. Bitte eine gültige E-Mail-Adresse angeben/);
    await page.getByLabel("E-Mail").fill("ana@example.ch");
    await page.getByRole("button", { name: "Anfrage senden" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Danke – wir melden uns heute noch." })).toBeVisible();
    await expect(page.getByLabel("Name", { exact: true })).toHaveValue("");
    await context.close();

    const { cms } = testCms();
    const [submission] = (await cms.system.collections["form-submissions"].find({ where: { email: { equals: "ana@example.ch" } }, limit: 1 })).docs;
    await cms.close();
    expect(submission).toMatchObject({ subject: "Kontakt – Ana Muster", language: "de", done: false });
    expect(submission?.values.find((entry) => entry.label === "Nachricht")?.value).toBe("Gibt es heute noch einen Termin?");
  });

  test("Formular auf Französisch: Beschriftungen und Meldungen des Servers in der Sprache der Seite", async ({ browser }) => {
    const { context, page } = await visitor(browser);
    await page.goto("/fr/schreib-uns");
    await expect(page.getByRole("main").getByRole("heading", { level: 2, name: "Contact" })).toBeVisible();
    await expect(page.getByLabel("Telefon (facultatif)")).toBeVisible();
    await page.getByRole("button", { name: "Envoyer la demande" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Veuillez vérifier 4 champs :" })).toBeVisible();
    await expect(page.getByLabel("Name", { exact: true })).toHaveAccessibleDescription("Veuillez remplir ce champ.");
    await context.close();
  });

  test("Eingangsliste: Anfragen erscheinen in der Verwaltung unter «Anfragen»", async ({ page }) => {
    await login(page, ADMIN.email);
    await page.goto("/admin/inhalte/form-submissions");
    await expect(page.getByRole("link", { name: "Kontakt – Ana Muster" })).toBeVisible();
    await page.getByRole("link", { name: "Kontakt – Ana Muster" }).click();
    await expect(page.getByRole("textbox", { name: /^E-Mail der Person/ })).toHaveValue("ana@example.ch");
  });

  test("Blog: Übersicht, Beitrag und Block «Neueste Beiträge»; Beiträge mit Datum in der Zukunft noch nicht", async ({ browser, request }) => {
    const { context, page } = await visitor(browser);
    await page.goto("/blog");
    await expect(page.getByRole("heading", { level: 1, name: "Blog" })).toBeVisible();
    const titles = page.getByRole("heading", { level: 2 });
    await expect(titles.filter({ hasText: "Neue Öffnungszeiten" })).toBeVisible();
    await expect(titles.filter({ hasText: "Noch nicht" })).toHaveCount(0);
    expect(await axe(page)).toEqual([]);

    await page.getByRole("link", { name: "Neue Öffnungszeiten", exact: true }).click();
    await expect(page).toHaveURL(`${E2E_URL}/blog/oeffnungszeiten`);
    await expect(page.getByRole("heading", { level: 1, name: "Neue Öffnungszeiten" })).toBeVisible();
    await expect(page.getByText("Neu bis Mitternacht.")).toBeVisible();
    expect(await axe(page)).toEqual([]);

    await page.goto("/neuigkeiten");
    const block = page.getByRole("region", { name: "Aus dem Blog" });
    await expect(block.getByRole("article")).toHaveCount(2);
    expect(await axe(page)).toEqual([]);
    expect((await request.get("/blog/spaeter", { headers: { cookie: "lollis_age=1" } })).status()).toBe(404);
    expect(await (await request.get("/sitemap.xml")).text()).toContain(`${E2E_URL}/blog/oeffnungszeiten`);
    await context.close();
  });
});
