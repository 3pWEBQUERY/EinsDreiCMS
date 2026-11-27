import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ConfigError, defineBlock, defineCollection, defineConfig, field } from "../src/index.js";
import { createTestDatabase, migrate, tempDir, testCms, type TestDatabase } from "./helpers/db.js";

const headingV1 = defineBlock({ slug: "heading", fields: { title: field.text({ required: true }) } });
// Version 2: «title» heisst jetzt «text», neu gibt es eine Ebene.
const headingV2 = defineBlock({
  slug: "heading",
  version: 2,
  fields: { text: field.text({ required: true }), level: field.select({ options: ["h2", "h3"], defaultValue: "h2" }) },
  migrations: { 1: ({ title, ...rest }) => ({ ...rest, text: title, level: "h2" }) },
});

const withBlock = (block: typeof headingV1 | typeof headingV2) =>
  defineConfig({
    collections: [defineCollection({ slug: "pages", fields: { title: field.text(), content: field.blocks({ blocks: [block], maxBlocks: 3 }) } })],
  });

describe("Blöcke", () => {
  let database: TestDatabase;
  let migrations: { dir: string; remove: () => Promise<void> };

  beforeAll(async () => {
    database = await createTestDatabase();
    migrations = await tempDir();
  });

  afterAll(async () => {
    await database.drop();
    await migrations.remove();
  });

  it("speichert Blöcke als JSONB mit Kennung und Versionsnummer", async () => {
    const config = withBlock(headingV1);
    await migrate(config, database.pool, migrations.dir);
    const cms = testCms(config, database.pool);
    const page = await cms.system.collections.pages.create({ data: { title: "A", content: [{ type: "heading", title: "Hallo" }] } });
    expect(page.content).toEqual([{ id: expect.any(String) as unknown, type: "heading", version: 1, title: "Hallo" }]);
    const raw = await database.pool.query<{ content: unknown }>("SELECT content FROM pages WHERE id = $1", [page.id]);
    expect(raw.rows[0]?.content).toEqual([{ id: page.content[0]?.id, type: "heading", version: 1, title: "Hallo" }]);
  });

  it("wandelt alte Blockdaten beim Lesen und Speichern in die neue Version um", async () => {
    const before = testCms(withBlock(headingV1), database.pool);
    const page = await before.system.collections.pages.create({
      data: { title: "B", content: [{ type: "heading", title: "Alt" }] },
      status: "published",
    });

    const config = withBlock(headingV2);
    const after = testCms(config, database.pool);
    // Gelesen wird in der neuen Form, ohne dass die Datenbank schon geändert ist.
    const read = await after.system.collections.pages.findById(page.id);
    expect(read?.content).toEqual([{ id: page.content[0]?.id, type: "heading", version: 2, text: "Alt", level: "h2" }]);
    // Auch frühere Versionen lassen sich nach der Änderung zurückholen.
    const [version] = await after.system.collections.pages.versions(page.id);
    const restored = await after.system.collections.pages.restoreVersion(page.id, version?.id ?? "");
    expect(restored.content[0]).toMatchObject({ version: 2, text: "Alt" });

    await after.system.collections.pages.update({ id: page.id, data: {}, status: "published" });
    const raw = await database.pool.query<{ content: { version: number; text: string }[] }>("SELECT content FROM pages WHERE id = $1", [page.id]);
    expect(raw.rows[0]?.content[0]).toMatchObject({ version: 2, text: "Alt" });
  });

  it("prüft Felder pro Block, unbekannte Blocktypen und die Höchstzahl", async () => {
    const cms = testCms(withBlock(headingV2), database.pool);
    const pages = cms.system.collections.pages;
    await expect(pages.create({ data: { content: [{ type: "heading", text: "x", level: "h9" as "h2" }] } })).rejects.toMatchObject({
      issues: [{ path: "content.0.level" }],
    });
    await expect(pages.create({ data: { content: [{ type: "video" as "heading", text: "x" }] } })).rejects.toMatchObject({
      issues: [{ path: "content.0.type", message: "Unbekannter Blocktyp «video»" }],
    });
    const four = Array.from({ length: 4 }, () => ({ type: "heading" as const, text: "x" }));
    await expect(pages.create({ data: { content: four } })).rejects.toMatchObject({ issues: [{ path: "content" }] });
    // Pflichtfelder im Block gelten erst beim Veröffentlichen.
    const draft = await pages.create({ data: { content: [{ type: "heading" }] } });
    await expect(pages.update({ id: draft.id, data: {}, status: "published" })).rejects.toMatchObject({
      issues: [{ path: "content.0.text", message: "Pflichtfeld" }],
    });
  });

  it("lehnt fehlerhafte Blockdefinitionen beim Start ab", () => {
    const missingMigration = defineBlock({ slug: "card", version: 2, fields: { title: field.text() } });
    expect(() =>
      defineConfig({ collections: [defineCollection({ slug: "a", fields: { content: field.blocks({ blocks: [missingMigration] }) } })] }),
    ).toThrow(ConfigError);
    const reserved = defineBlock({ slug: "card", fields: { type: field.text() } });
    expect(() =>
      defineConfig({ collections: [defineCollection({ slug: "a", fields: { content: field.blocks({ blocks: [reserved] }) } })] }),
    ).toThrow(/reserviert/);
    const unique = defineBlock({ slug: "card", fields: { title: field.text({ unique: true }) } });
    expect(() =>
      defineConfig({ collections: [defineCollection({ slug: "a", fields: { content: field.blocks({ blocks: [unique] }) } })] }),
    ).toThrow(/unique/);
  });
});
