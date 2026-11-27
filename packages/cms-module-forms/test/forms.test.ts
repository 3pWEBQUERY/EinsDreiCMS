import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createRestHandler, defineConfig } from "@einsdrei/cms";
import { formsModule } from "../src/index.js";
import { setup } from "./helpers.js";

const config = defineConfig({
  collections: [],
  modules: [formsModule({ submissionsPerTenMinutes: 6 })],
  localization: { locales: [{ code: "de", label: "Deutsch" }, { code: "fr", label: "Français" }], defaultLocale: "de" },
});

describe("Modul Formulare", () => {
  let env: Awaited<ReturnType<typeof setup<typeof config.collections, typeof config.globals>>>;
  let handle: (request: Request) => Promise<Response>;
  const ids: Record<string, string> = {};
  let ip = 0;

  const post = (slug: string, body: Record<string, unknown>, from = `192.0.2.${String(++ip)}`) =>
    handle(
      new Request(`http://localhost:3000/api/v1/modules/forms/${slug}`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3000", "x-forwarded-for": from },
        body: JSON.stringify(body),
      }),
    );

  beforeAll(async () => {
    env = await setup(config);
    handle = createRestHandler(env.cms);
    const form = await env.cms.system.collections.forms.create({
      status: "published",
      data: {
        title: "Kontakt",
        slug: "kontakt",
        recipients: "team@example.ch, falsch",
        successMessage: "Danke, wir melden uns.",
        fields: [
          { label: "Name", type: "text", required: true },
          { label: "E-Mail", type: "email", required: true },
          { label: "Thema", type: "select", options: "Termin\nFrage" },
          { label: "Nachricht", type: "textarea" },
          { label: "Ich bin einverstanden", type: "checkbox", required: true },
        ],
      },
    });
    for (const row of form.fields) {
      ids[row.label ?? ""] = row.id;
    }
    await env.cms.system.collections.forms.create({ data: { title: "Entwurf", slug: "entwurf", fields: [{ label: "Name", type: "text" }] } });
  });

  afterAll(async () => {
    await env.teardown();
  });

  const valid = () => ({
    values: { [ids.Name ?? ""]: "Ana Muster", [ids["E-Mail"] ?? ""]: "ana@example.ch", [ids.Thema ?? ""]: "Termin", [ids.Nachricht ?? ""]: "Hallo\nZweite Zeile", [ids["Ich bin einverstanden"] ?? ""]: true },
    startedAt: Date.now() - 10_000,
  });

  it("speichert eine Anfrage in der Eingangsliste und schickt eine E-Mail an die Empfänger", async () => {
    const response = await post("kontakt", valid());
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ message: "Danke, wir melden uns." });
    const [submission] = (await env.cms.system.collections["form-submissions"].find({ limit: 1 })).docs;
    expect(submission).toMatchObject({ subject: "Kontakt – Ana Muster", email: "ana@example.ch", done: false });
    expect(submission?.values.map((entry) => `${entry.label ?? ""}=${entry.value ?? ""}`)).toEqual([
      "Name=Ana Muster",
      "E-Mail=ana@example.ch",
      "Thema=Termin",
      "Nachricht=Hallo\nZweite Zeile",
      "Ich bin einverstanden=Ja",
    ]);
    expect(env.mailer.messages).toHaveLength(1);
    expect(env.mailer.messages[0]).toMatchObject({ to: "team@example.ch", subject: "Neue Anfrage: Kontakt – Ana Muster" });
    expect(env.mailer.messages[0]?.text).toContain("Nachricht: Hallo");
  });

  it("prüft auf dem Server und meldet Fehler pro Feld – in der Sprache der Seite", async () => {
    const response = await post("kontakt", { values: { [ids["E-Mail"] ?? ""]: "kein-at", [ids.Thema ?? ""]: "Anderes" }, locale: "fr" });
    expect(response.status).toBe(422);
    const body = (await response.json()) as { error: { issues: { path: string; message: string }[] } };
    expect(Object.fromEntries(body.error.issues.map((issue) => [issue.path, issue.message]))).toEqual({
      [`values.${ids.Name ?? ""}`]: "Veuillez remplir ce champ.",
      [`values.${ids["E-Mail"] ?? ""}`]: "Veuillez indiquer une adresse e-mail valable (p. ex. nom@exemple.ch).",
      [`values.${ids.Thema ?? ""}`]: "Veuillez choisir l’une des options.",
      [`values.${ids["Ich bin einverstanden"] ?? ""}`]: "Veuillez confirmer.",
    });
  });

  it("nimmt Spam scheinbar an, speichert aber nichts (Honigtopf, zu schnell ausgefüllt)", async () => {
    const before = await env.cms.system.collections["form-submissions"].count();
    expect((await post("kontakt", { ...valid(), website: "http://spam.example" })).status).toBe(201);
    expect((await post("kontakt", { ...valid(), startedAt: Date.now() })).status).toBe(201);
    expect(await env.cms.system.collections["form-submissions"].count()).toBe(before);
  });

  it("begrenzt Anfragen pro Adresse; Entwürfe und Unbekanntes gibt es nicht", async () => {
    const statuses = [];
    for (let attempt = 0; attempt < 7; attempt++) {
      statuses.push((await post("kontakt", valid(), "198.51.100.7")).status);
    }
    expect(statuses.slice(0, 6).every((status) => status === 201)).toBe(true);
    expect(statuses[6]).toBe(429);
    expect((await post("entwurf", valid())).status).toBe(404);
    expect((await post("gibt-es-nicht", valid())).status).toBe(404);
  });

  it("Anfragen lesen nur Angemeldete im Team; anlegen geht nur über das Formular", async () => {
    const visitor = await handle(new Request("http://localhost:3000/api/v1/form-submissions"));
    expect(visitor.status).toBeGreaterThanOrEqual(401);
    const editor = { id: "00000000-0000-7000-8000-000000000001", email: "redaktion@example.ch", name: null, role: "editor" };
    expect((await env.cms.as(editor).collections["form-submissions"].find()).docs.length).toBeGreaterThan(0);
    await expect(env.cms.as(editor).collections["form-submissions"].create({ data: { subject: "Gefälscht" } })).rejects.toMatchObject({ code: "forbidden" });
  });
});
