/**
 * Abnahme Etappe 2 (PRD): Ein Redakteur ohne Veröffentlichungsrecht kann speichern,
 * aber nicht veröffentlichen. Der Server lehnt den Versuch auch bei direktem API-Aufruf ab.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { OutboxMailer, createRestHandler, defineCollection, defineConfig, field } from "../src/index.js";
import { createTestDatabase, migrate, tempDir, testCms, type TestDatabase } from "./helpers/db.js";
import { createClient, type Client } from "./helpers/rest.js";

const config = defineConfig({
  collections: [
    defineCollection({
      slug: "pages",
      labels: { singular: "Seite", plural: "Seiten" },
      fields: { title: field.text({ required: true }), slug: field.text({ required: true, unique: true }) },
    }),
  ],
});

const PASSWORD = "Blauer-Himmel-ueber-Zuerich-7";

describe("Abnahme Etappe 2: Redakteur ohne Veröffentlichungsrecht", () => {
  let database: TestDatabase;
  let migrations: { dir: string; remove: () => Promise<void> };
  let editor: Client;
  let admin: Client;
  let pageId = "";

  beforeAll(async () => {
    database = await createTestDatabase();
    migrations = await tempDir();
    await migrate(config, database.pool, migrations.dir);
    const outbox = new OutboxMailer();
    const cms = testCms(config, database.pool, outbox);
    const handler = createRestHandler(cms);

    for (const [email, role] of [
      ["admin@example.ch", "admin"],
      ["redaktion@example.ch", "editor"],
    ] as const) {
      const { url } = await cms.auth.inviteUser("system", { email, role });
      await cms.auth.acceptInvitation({ token: new URL(url).searchParams.get("token"), password: PASSWORD });
    }
    editor = createClient(handler, { ip: "198.51.100.1" });
    admin = createClient(handler, { ip: "198.51.100.2" });
    expect((await editor.request("POST", "/auth/login", { email: "redaktion@example.ch", password: PASSWORD })).status).toBe(200);
    expect((await admin.request("POST", "/auth/login", { email: "admin@example.ch", password: PASSWORD })).status).toBe(200);
  });

  afterAll(async () => {
    await migrations.remove();
    await database.drop();
  });

  it("Redakteur speichert einen Entwurf über die API", async () => {
    const created = await editor.request("POST", "/pages", { data: { title: "Preise", slug: "preise" } });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ status: "draft", title: "Preise" });
    pageId = (created.body as { id: string }).id;

    const changed = await editor.request("PATCH", `/pages/${pageId}`, { data: { title: "Preise & Leistungen" } });
    expect(changed.status).toBe(200);
    expect(changed.body).toMatchObject({ status: "draft", title: "Preise & Leistungen" });
  });

  it("Server lehnt Veröffentlichen durch den Redakteur bei direktem API-Aufruf ab", async () => {
    const publish = await editor.request("PATCH", `/pages/${pageId}`, { data: {}, status: "published" });
    expect(publish.status).toBe(403);
    expect(publish.body).toMatchObject({ error: { code: "forbidden", message: expect.stringContaining("Veröffentlichen") as unknown } });

    const createPublished = await editor.request("POST", "/pages", { data: { title: "Direkt live", slug: "direkt" }, status: "published" });
    expect(createPublished.status).toBe(403);

    const stored = await admin.request("GET", `/pages/${pageId}`);
    expect(stored.body).toMatchObject({ status: "draft", title: "Preise & Leistungen" });
    const all = await admin.request("GET", "/pages?pagination=false");
    expect((all.body as { docs: { slug: string }[] }).docs.map((doc) => doc.slug)).toEqual(["preise"]);
  });

  it("die Rechte in /auth/me zeigen dasselbe, damit die Oberfläche keine wirkungslosen Schaltflächen zeigt", async () => {
    const me = await editor.request("GET", "/auth/me");
    expect(me.body).toMatchObject({
      user: { email: "redaktion@example.ch", role: "editor" },
      permissions: { pages: { read: true, create: true, update: true, publish: false, delete: false } },
    });
  });

  it("Administrator veröffentlicht; danach ändert der Redakteur nur noch einen Entwurf daneben", async () => {
    const published = await admin.request("PATCH", `/pages/${pageId}`, { data: {}, status: "published" });
    expect(published.status).toBe(200);
    expect(published.body).toMatchObject({ status: "published" });
    const changed = await editor.request("PATCH", `/pages/${pageId}`, { data: { title: "Heimlich" } });
    expect(changed.status).toBe(200);
    expect(changed.body).toMatchObject({ status: "published", hasDraft: true });
    expect((await editor.request("POST", `/pages/${pageId}/unpublish`)).status).toBe(403);
    const live = await admin.request("GET", `/pages/${pageId}`);
    expect(live.body).toMatchObject({ title: "Preise & Leistungen" });
    expect((await admin.request("DELETE", `/pages/${pageId}/draft`)).status).toBe(200);
  });

  it("Besucher ohne Anmeldung lesen nur Veröffentlichtes und können nichts schreiben", async () => {
    const visitor = createClient(createRestHandler(testCms(config, database.pool)), { ip: "198.51.100.3" });
    const list = await visitor.request("GET", "/pages");
    expect((list.body as { docs: { status: string }[] }).docs.every((doc) => doc.status === "published")).toBe(true);
    expect((await visitor.request("POST", "/pages", { data: { title: "x", slug: "x" } })).status).toBe(401); // ohne Anmeldung: anmelden, nicht «keine Berechtigung»
  });
});
