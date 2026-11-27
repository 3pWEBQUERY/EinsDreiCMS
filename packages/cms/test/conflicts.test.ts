import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  clientSchema,
  createRestHandler,
  defineBlock,
  defineCollection,
  defineConfig,
  defineGlobal,
  EditConflictError,
  field,
} from "../src/index.js";
import { createTestDatabase, migrate, tempDir, testCms, type TestDatabase } from "./helpers/db.js";
import { createClient } from "./helpers/rest.js";

const hero = defineBlock({
  slug: "hero",
  version: 2,
  fields: { heading: field.text() },
  migrations: { 1: (data) => ({ heading: data.title }) },
});

const config = defineConfig({
  collections: [defineCollection({ slug: "pages", fields: { title: field.text(), content: field.blocks({ blocks: [hero] }) } })],
  globals: [defineGlobal({ slug: "notice", fields: { text: field.text() } })],
});

describe("Konflikterkennung beim Speichern", () => {
  let database: TestDatabase;
  let migrations: { dir: string; remove: () => Promise<void> };
  let cms: ReturnType<typeof testCms<typeof config.collections, typeof config.globals>>;

  beforeAll(async () => {
    database = await createTestDatabase();
    migrations = await tempDir();
    await migrate(config, database.pool, migrations.dir);
    cms = testCms(config, database.pool);
  });

  afterAll(async () => {
    await database.drop();
    await migrations.remove();
  });

  it("speichert mit passendem Versionsstand und lehnt veralteten Stand ab", async () => {
    const pages = cms.system.collections.pages;
    const page = await pages.create({ data: { title: "A" }, status: "published" });
    // Person 1 und Person 2 laden denselben Stand.
    const loaded = page.updatedAt;
    const first = await pages.update({ id: page.id, data: { title: "B" }, expectedUpdatedAt: loaded });
    expect(first.title).toBe("B");
    await expect(pages.update({ id: page.id, data: { title: "C" }, expectedUpdatedAt: loaded.toISOString() })).rejects.toBeInstanceOf(EditConflictError);
    // Mit dem neuen Stand geht es weiter; ohne Angabe wird bewusst überschrieben.
    const second = await pages.update({ id: page.id, data: { title: "C" }, expectedUpdatedAt: first.updatedAt });
    expect(second.title).toBe("C");
    expect((await pages.update({ id: page.id, data: { title: "D" } })).title).toBe("D");
  });

  it("Einzeleinträge: auch der allererste Stand wird verglichen", async () => {
    const notice = cms.system.globals.notice;
    const saved = await notice.update({ data: { text: "Eins" }, expectedUpdatedAt: null });
    await expect(notice.update({ data: { text: "Zwei" }, expectedUpdatedAt: null })).rejects.toMatchObject({ code: "edit_conflict" });
    expect((await notice.update({ data: { text: "Zwei" }, expectedUpdatedAt: saved.updatedAt ?? null })).text).toBe("Zwei");
  });

  it("REST: 409 mit Zeitpunkt und Person des aktuellen Stands", async () => {
    const handler = createRestHandler(cms);
    const { url } = await cms.auth.inviteUser("system", { email: "chefin@example.ch", name: "Chefin", role: "admin" });
    await cms.auth.acceptInvitation({ token: new URL(url).searchParams.get("token"), password: "Blauer-Himmel-ueber-Zuerich-7" });
    const client = createClient(handler);
    await client.request("POST", "/auth/login", { email: "chefin@example.ch", password: "Blauer-Himmel-ueber-Zuerich-7" });
    const created = (await client.request("POST", "/pages", { data: { title: "X" }, status: "published" })).body as { id: string; updatedAt: string };
    const changed = await client.request("PATCH", `/pages/${created.id}`, { data: { title: "Y" }, expectedUpdatedAt: created.updatedAt });
    expect(changed.status).toBe(200);
    const stale = await client.request("PATCH", `/pages/${created.id}`, { data: { title: "Z" }, expectedUpdatedAt: created.updatedAt });
    expect(stale.status).toBe(409);
    expect(stale.body).toMatchObject({ error: { code: "edit_conflict", current: { updatedBy: "Chefin" } } });
  });

  it("Schema für den Editor ist reines JSON ohne Funktionen", () => {
    const schema = clientSchema(config);
    expect(JSON.parse(JSON.stringify(schema))).toEqual(schema);
    expect(schema.pages?.fields.content).toMatchObject({ type: "blocks", blocks: [{ slug: "hero", version: 2 }] });
    expect(JSON.stringify(schema)).not.toContain("migrations");
  });
});
