import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createRestHandler, defineCollection, defineConfig, defineModule, field, OutboxMailer, type ContentChange } from "../src/index.js";
import { createTestDatabase, migrate, tempDir, type TestDatabase, testCms } from "./helpers/db.js";

const seen: ContentChange[] = [];

const guestbook = defineModule({
  name: "guestbook",
  collections: [defineCollection({ slug: "guestbook-entries", drafts: false, fields: { name: field.text({ required: true, maxLength: 60 }), message: field.text({ maxLength: 500 }) } })],
  routes: [
    {
      method: "POST",
      path: "books/:book/entries",
      handler: async (context) => {
        const { params, cms, ip } = context;
        await context.rateLimit(`ip:${ip ?? "?"}`, 2, 60);
        const body = await context.readJson();
        const entry = await cms.system.collections["guestbook-entries"]?.create({ data: { name: body.name, message: `${params.book ?? ""}: ${String(body.message)}` } as never });
        await cms.mailer.send({ to: "inhaber@example.ch", subject: "Neuer Eintrag", text: String(body.name), html: `<p>${String(body.name)}</p>` });
        return Response.json({ id: entry?.id }, { status: 201 });
      },
    },
  ],
  hooks: {
    afterChange: (change) => {
      seen.push(change);
    },
  },
});

const config = defineConfig({
  collections: [defineCollection({ slug: "pages", fields: { title: field.text() } })],
  modules: [guestbook],
});

describe("Modul-Schnittstelle", () => {
  let database: TestDatabase;
  let migrations: { dir: string; remove: () => Promise<void> };
  const mailer = new OutboxMailer();
  let cms: ReturnType<typeof testCms<typeof config.collections, typeof config.globals>>;

  beforeAll(async () => {
    database = await createTestDatabase();
    migrations = await tempDir();
    await migrate(config, database.pool, migrations.dir);
    cms = testCms(config, database.pool, mailer);
  });

  afterAll(async () => {
    await migrations.remove();
    await database.drop();
  });

  it("bringt Inhaltstypen mit: Tabellen über die Migrationen des Projekts, typisierter Zugriff", async () => {
    const entry = await cms.system.collections["guestbook-entries"].create({ data: { name: "Ana", message: "Hallo" } });
    expect(entry.name).toBe("Ana");
    expect(config.collections.map((collection) => collection.slug)).toEqual(["pages", "guestbook-entries"]);
  });

  it("stellt eigene Endpunkte bereit – mit Platzhaltern, Begrenzung und E-Mail über den Kern", async () => {
    const handle = createRestHandler(cms, { trustProxy: false });
    const send = (method = "POST") =>
      handle(
        new Request("http://localhost:3000/api/v1/modules/guestbook/books/sommer/entries", {
          method,
          headers: { "content-type": "application/json", origin: "http://localhost:3000" },
          ...(method === "POST" ? { body: JSON.stringify({ name: "Bea", message: "Schön" }) } : {}),
        }),
      );
    const first = await send();
    expect(first.status).toBe(201);
    const { id } = (await first.json()) as { id: string };
    expect((await cms.system.collections["guestbook-entries"].findById(id))?.message).toBe("sommer: Schön");
    expect(mailer.messages.at(-1)).toMatchObject({ to: "inhaber@example.ch", subject: "Neuer Eintrag" });
    expect((await send()).status).toBe(201);
    expect((await send()).status).toBe(429);
    expect((await send("GET")).status).toBe(405);
    const unknown = await handle(new Request("http://localhost:3000/api/v1/modules/nichts/x"));
    expect(unknown.status).toBe(404);
  });

  it("ruft Hooks nach dem Speichern auf, auch für Inhaltstypen des Projekts", async () => {
    seen.length = 0;
    await cms.system.collections.pages.create({ status: "published", data: { title: "Start" } });
    expect(seen.map((change) => `${change.slug}:${change.action}:${String(change.visible)}`)).toContain("pages:create:true");
  });

  it("Module mit übersetzbaren Feldern laufen auch in einsprachigen Projekten", () => {
    const multilingual = defineModule({ name: "news", collections: [defineCollection({ slug: "news", fields: { title: field.text({ localized: true }), items: field.list({ localized: true, fields: { text: field.text() } }) } })] });
    const single = defineConfig({ collections: [], modules: [multilingual] });
    expect(single.collections[0]?.fields.title).toEqual({ type: "text" });
    expect(single.model.schema.tables.some((table) => table.name === "news_locales")).toBe(false);
  });

  it("lehnt doppelte Module und ungültige Namen ab", () => {
    expect(() => defineConfig({ collections: [], modules: [guestbook, guestbook] })).toThrow(/doppelt/);
    expect(() => defineConfig({ collections: [], modules: [defineModule({ name: "Gäste" })] })).toThrow(/Kleinbuchstaben/);
  });
});
