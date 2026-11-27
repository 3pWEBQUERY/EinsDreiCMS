import { Secret, TOTP } from "otpauth";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { OutboxMailer, createRestHandler, defineCollection, defineConfig, defineGlobal, field } from "../src/index.js";
import { createTestDatabase, migrate, tempDir, testCms, type TestDatabase } from "./helpers/db.js";
import { createClient, ORIGIN } from "./helpers/rest.js";

const config = defineConfig({
  collections: [
    defineCollection({
      slug: "faq-items",
      labels: { singular: "Frage", plural: "Fragen" },
      fields: {
        question: field.text({ required: true }),
        order: field.number({ integer: true }),
        category: field.select({ options: ["allgemein", "preise"] }),
      },
    }),
  ],
  globals: [defineGlobal({ slug: "company", fields: { phone: field.text() } })],
});

const PASSWORD = "Sehr-sicheres-Passwort-1";

describe("REST-Schnittstelle", () => {
  let database: TestDatabase;
  let migrations: { dir: string; remove: () => Promise<void> };
  let outbox: OutboxMailer;
  let handler: (request: Request) => Promise<Response>;

  beforeAll(async () => {
    database = await createTestDatabase();
    migrations = await tempDir();
    await migrate(config, database.pool, migrations.dir);
    outbox = new OutboxMailer();
    const cms = testCms(config, database.pool, outbox);
    handler = createRestHandler(cms, { requestsPerMinute: 1000 });
    const { url } = await cms.auth.inviteUser("system", { email: "admin@example.ch", role: "admin" });
    await cms.auth.acceptInvitation({ token: new URL(url).searchParams.get("token"), password: PASSWORD });
  });

  afterAll(async () => {
    await migrations.remove();
    await database.drop();
  });

  async function loggedIn(ip = "192.0.2.1") {
    const client = createClient(handler, { ip });
    const login = await client.request("POST", "/auth/login", { email: "admin@example.ch", password: PASSWORD });
    expect(login.status).toBe(200);
    return client;
  }

  it("setzt ein HttpOnly-Sitzungscookie mit SameSite=Lax und meldet ab", async () => {
    const client = createClient(handler);
    const login = await client.request("POST", "/auth/login", { email: "admin@example.ch", password: PASSWORD });
    const cookie = login.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/^einsdrei_session=[^;]+; Path=\/; HttpOnly; SameSite=Lax; Max-Age=604800$/);
    expect(login.body).not.toHaveProperty("token");
    expect((await client.request("GET", "/auth/me")).status).toBe(200);
    expect((await client.request("POST", "/auth/logout")).status).toBe(204);
    expect(client.cookie).toBeUndefined();
    expect((await client.request("GET", "/auth/me")).status).toBe(401);
  });

  it("legt an, listet mit Filter und Sortierung, ändert, löscht und stellt wieder her", async () => {
    const client = await loggedIn();
    for (const [question, order] of [
      ["Wo parkieren?", 2],
      ["Wie bezahlen?", 1],
      ["Gibt es Rabatte?", 3],
    ] as const) {
      expect((await client.request("POST", "/faq-items", { data: { question, order, category: "allgemein" } })).status).toBe(201);
    }
    const where = encodeURIComponent(JSON.stringify({ order: { lte: 2 } }));
    const list = await client.request("GET", `/faq-items?where=${where}&sort=order&limit=10`);
    expect(list.status).toBe(200);
    const docs = (list.body as { docs: { id: string; question: string; createdAt: string }[] }).docs;
    expect(docs.map((doc) => doc.question)).toEqual(["Wie bezahlen?", "Wo parkieren?"]);
    expect(docs[0]?.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    const id = docs[0]?.id ?? "";
    const invalid = await client.request("PATCH", `/faq-items/${id}`, { data: { category: "unbekannt" } });
    expect(invalid.status).toBe(422);
    expect(invalid.body).toMatchObject({ error: { code: "validation", issues: [{ path: "category" }] } });

    expect((await client.request("DELETE", `/faq-items/${id}`)).status).toBe(204);
    expect((await client.request("GET", `/faq-items/${id}`)).status).toBe(404);
    expect((await client.request("GET", `/faq-items/${id}?trash=include`)).status).toBe(200);
    expect((await client.request("POST", `/faq-items/${id}/restore`)).status).toBe(200);
    expect((await client.request("DELETE", `/faq-items/${id}?permanent=true`)).status).toBe(409);
    await client.request("DELETE", `/faq-items/${id}`);
    expect((await client.request("DELETE", `/faq-items/${id}?permanent=true`)).status).toBe(204);
  });

  it("liest und schreibt Einzeleinträge", async () => {
    const client = await loggedIn();
    expect((await client.request("PATCH", "/globals/company", { data: { phone: "+41 44 123 45 67" }, status: "published" })).status).toBe(200);
    const visitor = createClient(handler, { ip: "192.0.2.50" });
    expect((await visitor.request("GET", "/globals/company")).body).toMatchObject({ phone: "+41 44 123 45 67" });
    expect((await visitor.request("GET", "/globals/unbekannt")).status).toBe(404);
  });

  it("lehnt Schreibzugriffe mit Cookie von fremder Herkunft ab (CSRF)", async () => {
    const client = await loggedIn();
    const foreign = await client.request("POST", "/faq-items", { data: { question: "Böse?" } }, { origin: "https://boese.example" });
    expect(foreign.status).toBe(403);
    expect(foreign.body).toMatchObject({ error: { code: "forbidden_origin" } });
    const crossSite = await client.request("POST", "/faq-items", { data: { question: "Böse?" } }, { origin: "", "sec-fetch-site": "cross-site" });
    expect(crossSite.status).toBe(403);
    const formPost = await handler(
      new Request(`${ORIGIN}/api/v1/faq-items`, {
        method: "POST",
        headers: { origin: ORIGIN, cookie: client.cookie ?? "", "content-type": "application/x-www-form-urlencoded" },
        body: "data=x",
      }),
    );
    expect(formPost.status).toBe(415);
  });

  it("meldet eine abgelaufene Sitzung beim Speichern mit 401 statt 403", async () => {
    const client = createClient(handler);
    client.cookie = "einsdrei_session=abgelaufen-abgelaufen-abgelaufen";
    const result = await client.request("POST", "/faq-items", { data: { question: "?" } });
    expect(result.status).toBe(401);
    expect(result.body).toMatchObject({ error: { message: expect.stringContaining("abgelaufen") as unknown } });
  });

  it("meldet Schreiben ohne Anmeldung mit 401 (Cookie schon verworfen), Lesen bleibt erlaubt", async () => {
    const client = createClient(handler);
    const result = await client.request("POST", "/faq-items", { data: { question: "?" } });
    expect(result.status).toBe(401);
    expect(result.body).toMatchObject({ error: { code: "unauthorized" } });
    expect((await client.request("GET", "/faq-items")).status).toBe(200);
  });

  it("meldet Apps mit Zugriffstoken an (auch mit Zwei-Faktor) und widerruft es beim Abmelden", async () => {
    const browser = await loggedIn("192.0.2.20");
    const setup = (await browser.request("POST", "/auth/2fa/setup")).body as { secret: string };
    const totp = new TOTP({ secret: Secret.fromBase32(setup.secret) });
    const enabled = await browser.request("POST", "/auth/2fa/enable", { code: totp.generate() });
    expect((enabled.body as { recoveryCodes: string[] }).recoveryCodes).toHaveLength(10);

    const app = createClient(handler, { ip: "192.0.2.21" });
    const first = await app.request("POST", "/auth/login", { email: "admin@example.ch", password: PASSWORD, mode: "token" });
    expect(first.body).toMatchObject({ twoFactorRequired: true });
    const challenge = (first.body as { challenge: string }).challenge;
    const second = await app.request("POST", "/auth/login/2fa", {
      challenge,
      code: totp.generate({ timestamp: Date.now() + 30_000 }),
      mode: "token",
    });
    expect(second.status).toBe(200);
    expect(second.headers.get("set-cookie")).toBeNull();
    app.bearer = (second.body as { token: string }).token;
    expect(app.bearer).toMatch(/^ed_/);

    // Token-Anfragen brauchen keine Origin-Prüfung (kein Cookie, kein CSRF).
    expect((await app.request("POST", "/faq-items", { data: { question: "Aus der App?" } }, { origin: "" })).status).toBe(201);
    expect((await app.request("POST", "/auth/logout")).status).toBe(204);
    expect((await app.request("GET", "/faq-items")).status).toBe(401);

    const disabled = await browser.request("POST", "/auth/2fa/disable", { password: PASSWORD });
    expect(disabled.status).toBe(204);
  });

  it("begrenzt Anfragen pro Adresse mit 429 und Retry-After", async () => {
    const cms = testCms(config, database.pool);
    const strict = createClient(createRestHandler(cms, { requestsPerMinute: 3 }), { ip: "192.0.2.99" });
    const statuses: number[] = [];
    for (let index = 0; index < 4; index++) {
      const response = await strict.request("GET", "/faq-items");
      statuses.push(response.status);
      if (response.status === 429) {
        expect(Number(response.headers.get("retry-after"))).toBeGreaterThan(0);
      }
    }
    expect(statuses).toEqual([200, 200, 200, 429]);
  });

  it("lädt per API ein; nur Administratoren verwalten Benutzer", async () => {
    const client = await loggedIn();
    const invited = await client.request("POST", "/users", { email: "team@example.ch", name: "Team", role: "editor" });
    expect(invited.status).toBe(201);
    expect(invited.body).toMatchObject({ email: "team@example.ch", pending: true });
    expect(outbox.lastTo("team@example.ch")).toBeDefined();
    const users = await client.request("GET", "/users");
    expect((users.body as { docs: unknown[] }).docs.length).toBeGreaterThanOrEqual(2);
    expect((await createClient(handler).request("GET", "/users")).status).toBe(401);
    const events = await client.request("GET", "/login-events?limit=5");
    expect((events.body as { docs: unknown[] }).docs.length).toBeGreaterThan(0);
  });

  it("ändert den eigenen Namen über /auth/me", async () => {
    const client = await loggedIn();
    const changed = await client.request("PATCH", "/auth/me", { name: "Chefin" });
    expect(changed.body).toMatchObject({ name: "Chefin" });
    expect((await client.request("PATCH", "/auth/me", { name: "x".repeat(101) })).status).toBe(422);
  });

  it("antwortet bei «Passwort vergessen» immer gleich", async () => {
    const client = createClient(handler, { ip: "192.0.2.70" });
    const known = await client.request("POST", "/auth/password/forgot", { email: "admin@example.ch" });
    const unknown = await client.request("POST", "/auth/password/forgot", { email: "niemand@example.ch" });
    expect([known.status, unknown.status]).toEqual([202, 202]);
    expect(known.body).toEqual(unknown.body);
  });

  it("liefert eine OpenAPI-Beschreibung aus dem Schema", async () => {
    const response = await createClient(handler).request("GET", "/openapi.json");
    const spec = response.body as {
      openapi: string;
      paths: Record<string, Record<string, { operationId: string }>>;
      components: { schemas: Record<string, { properties: Record<string, unknown>; required?: string[] }> };
    };
    expect(spec.openapi).toBe("3.1.0");
    expect(spec.paths["/faq-items"]?.get?.operationId).toBe("listFaqItems");
    expect(spec.paths["/faq-items/{id}"]?.patch?.operationId).toBe("updateFaqItems");
    expect(spec.paths["/globals/company"]?.get?.operationId).toBe("getCompany");
    expect(spec.components.schemas.FaqItemsDoc?.properties.category).toEqual({
      anyOf: [{ type: "string", enum: ["allgemein", "preise"] }, { type: "null" }],
    });
    expect(spec.components.schemas.FaqItemsDoc?.required).toContain("createdAt");
  });

  it("antwortet bei unbekannten Pfaden und ungültigem JSON verständlich", async () => {
    const client = await loggedIn();
    expect((await client.request("GET", "/gibt-es-nicht")).status).toBe(404);
    const broken = await handler(
      new Request(`${ORIGIN}/api/v1/faq-items`, {
        method: "POST",
        headers: { origin: ORIGIN, cookie: client.cookie ?? "", "content-type": "application/json" },
        body: "{kaputt",
      }),
    );
    expect(broken.status).toBe(400);
    expect((await client.request("GET", `/faq-items?where=${encodeURIComponent("{kaputt")}`)).status).toBe(400);
  });
});
