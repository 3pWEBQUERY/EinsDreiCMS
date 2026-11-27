/**
 * Abnahme Etappe 3 (PRD): Eine Seite aus fünf Blöcken wird veröffentlicht, geändert und
 * auf die vorherige Version zurückgesetzt. Besucher sehen nie einen Entwurf.
 */
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createRestHandler,
  defineBlock,
  defineCollection,
  defineConfig,
  field,
  localMediaStorage,
  type BlockItem,
} from "../src/index.js";
import { createTestDatabase, migrate, tempDir, testCms, type TestDatabase } from "./helpers/db.js";
import { createClient, type Client } from "./helpers/rest.js";

const hero = defineBlock({
  slug: "hero",
  label: "Titelbild",
  fields: { heading: field.text({ required: true }), image: field.image() },
});
const text = defineBlock({ slug: "text", fields: { body: field.richText({ required: true }) } });
const gallery = defineBlock({
  slug: "gallery",
  fields: { images: field.list({ fields: { image: field.image({ required: true }), caption: field.text() } }) },
});
const quote = defineBlock({ slug: "quote", fields: { quote: field.text({ required: true }), author: field.text() } });
const cta = defineBlock({ slug: "cta", fields: { label: field.text({ required: true }), href: field.text({ required: true }) } });

const config = defineConfig({
  collections: [
    defineCollection({
      slug: "pages",
      fields: {
        title: field.text({ required: true }),
        slug: field.text({ required: true, unique: true }),
        content: field.blocks({ blocks: [hero, text, gallery, quote, cta], required: true }),
      },
    }),
  ],
});

type PageBlock = BlockItem<typeof hero | typeof text | typeof gallery | typeof quote | typeof cta>;

const PASSWORD = "Blauer-Himmel-ueber-Zuerich-7";

function paragraph(value: string) {
  return { type: "doc" as const, content: [{ type: "paragraph", content: [{ type: "text", text: value }] }] };
}

describe("Abnahme Etappe 3: Blöcke, Entwurf und Versionen", () => {
  let database: TestDatabase;
  let migrations: { dir: string; remove: () => Promise<void> };
  let files: { dir: string; remove: () => Promise<void> };
  let cms: ReturnType<typeof testCms<typeof config.collections, typeof config.globals>>;
  let admin: Client;
  let visitor: Client;
  let pageId = "";
  let imageId = "";

  beforeAll(async () => {
    database = await createTestDatabase();
    migrations = await tempDir();
    files = await tempDir();
    await migrate(config, database.pool, migrations.dir);
    cms = testCms(config, database.pool, undefined, { storage: localMediaStorage(files.dir) });
    const handler = createRestHandler(cms);
    const { url } = await cms.auth.inviteUser("system", { email: "admin@example.ch", role: "admin" });
    await cms.auth.acceptInvitation({ token: new URL(url).searchParams.get("token"), password: PASSWORD });
    admin = createClient(handler, { ip: "198.51.100.20" });
    visitor = createClient(handler, { ip: "198.51.100.21" });
    expect((await admin.request("POST", "/auth/login", { email: "admin@example.ch", password: PASSWORD })).status).toBe(200);

    const png = await sharp({ create: { width: 1200, height: 800, channels: 3, background: "#b04a6a" } }).png().toBuffer();
    imageId = (await cms.system.media.upload({ file: new Uint8Array(png), filename: "ambiente.png", alt: "Eingangsbereich mit warmem Licht" })).id;
  });

  afterAll(async () => {
    await cms.close();
    await database.drop();
    await migrations.remove();
    await files.remove();
  });

  it("veröffentlicht eine Seite aus fünf Blöcken", async () => {
    const created = await admin.request("POST", "/pages", {
      status: "published",
      data: {
        title: "Ambiente",
        slug: "ambiente",
        content: [
          { type: "hero", heading: "Willkommen", image: imageId },
          { type: "text", body: paragraph("Diskret und stilvoll.") },
          { type: "gallery", images: [{ image: imageId, caption: "Empfang" }] },
          { type: "quote", quote: "Sehr gepflegt.", author: "Gast" },
          { type: "cta", label: "Kontakt", href: "/kontakt" },
        ],
      },
    });
    expect(created.body).not.toHaveProperty("error");
    expect(created.status).toBe(201);
    const page = created.body as { id: string; status: string; content: PageBlock[] };
    pageId = page.id;
    expect(page.status).toBe("published");
    expect(page.content.map((block) => block.type)).toEqual(["hero", "text", "gallery", "quote", "cta"]);
    const first = page.content[0];
    expect(first?.type === "hero" && first.image?.alt).toBe("Eingangsbereich mit warmem Licht");
    expect(first?.type === "hero" && first.image?.sources.length).toBeGreaterThan(0);

    const seen = await visitor.request("GET", `/pages/${pageId}`);
    expect(seen.status).toBe(200);
    expect((seen.body as { content: PageBlock[] }).content).toHaveLength(5);
    expect((await admin.request("GET", `/pages/${pageId}/versions`)).body).toMatchObject({ docs: [{ number: 1 }] });
  });

  it("ändert die Seite als Entwurf: Besucher sehen weiterhin den veröffentlichten Stand", async () => {
    const current = (await admin.request("GET", `/pages/${pageId}?draft=true`)).body as { content: PageBlock[] };
    const changed = current.content.map((block) => (block.type === "quote" ? { ...block, quote: "Entwurf: neues Zitat" } : block));
    const saved = await admin.request("PATCH", `/pages/${pageId}`, {
      data: { title: "Ambiente (Entwurf)", content: [...changed.filter((block) => block.type !== "cta")] },
    });
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ status: "published", hasDraft: true, title: "Ambiente (Entwurf)" });

    for (const path of [`/pages/${pageId}`, `/pages/${pageId}?draft=true`, "/pages"]) {
      const response = await visitor.request("GET", path);
      expect(JSON.stringify(response.body)).not.toContain("Entwurf");
      expect(JSON.stringify(response.body)).not.toContain('"hasDraft":true');
    }
    const live = (await admin.request("GET", `/pages/${pageId}`)).body as { title: string; content: PageBlock[] };
    expect(live.title).toBe("Ambiente");
    expect(live.content).toHaveLength(5);
  });

  it("veröffentlicht die Änderung und legt Version 2 an", async () => {
    const published = await admin.request("PATCH", `/pages/${pageId}`, { data: {}, status: "published" });
    expect(published.status).toBe(200);
    expect(published.body).toMatchObject({ hasDraft: false, title: "Ambiente (Entwurf)" });
    const seen = (await visitor.request("GET", `/pages/${pageId}`)).body as { content: PageBlock[] };
    expect(seen.content.map((block) => block.type)).toEqual(["hero", "text", "gallery", "quote"]);
    const versions = (await admin.request("GET", `/pages/${pageId}/versions`)).body as { docs: { id: string; number: number }[] };
    expect(versions.docs.map((version) => version.number)).toEqual([2, 1]);
  });

  it("setzt auf die vorherige Version zurück – erst als Entwurf, dann veröffentlicht", async () => {
    const versions = (await admin.request("GET", `/pages/${pageId}/versions`)).body as { docs: { id: string; number: number }[] };
    const previous = versions.docs.find((version) => version.number === 1);
    const restored = await admin.request("POST", `/pages/${pageId}/versions/${previous?.id ?? ""}/restore`);
    expect(restored.status).toBe(200);
    expect(restored.body).toMatchObject({ title: "Ambiente", hasDraft: true });

    // Zurückholen ist ein Entwurf: Besucher sehen noch Version 2.
    expect(((await visitor.request("GET", `/pages/${pageId}`)).body as { title: string }).title).toBe("Ambiente (Entwurf)");

    await admin.request("PATCH", `/pages/${pageId}`, { data: {}, status: "published" });
    const seen = (await visitor.request("GET", `/pages/${pageId}`)).body as { title: string; content: PageBlock[] };
    expect(seen.title).toBe("Ambiente");
    expect(seen.content.map((block) => block.type)).toEqual(["hero", "text", "gallery", "quote", "cta"]);
    const quoteBlock = seen.content.find((block) => block.type === "quote");
    expect(quoteBlock?.type === "quote" && quoteBlock.quote).toBe("Sehr gepflegt.");
    const after = (await admin.request("GET", `/pages/${pageId}/versions`)).body as { docs: { number: number }[] };
    expect(after.docs.map((version) => version.number)).toEqual([3, 2, 1]);
  });

  it("Besucher sehen nie einen Entwurf – auch nicht bei einer nie veröffentlichten Seite", async () => {
    const draft = await admin.request("POST", "/pages", {
      data: { title: "Geheim", slug: "geheim", content: [{ type: "quote", quote: "noch nicht" }] },
    });
    const id = (draft.body as { id: string }).id;
    expect((await visitor.request("GET", `/pages/${id}`)).status).toBe(404);
    expect((await visitor.request("GET", `/pages/${id}?draft=true`)).status).toBe(404);
    expect((await visitor.request("GET", `/pages/${id}/versions`)).status).toBe(403);
    expect((await visitor.request("GET", "/pages?status=draft")).status).toBe(403);
    const list = (await visitor.request("GET", "/pages")).body as { docs: { slug: string }[] };
    expect(list.docs.map((doc) => doc.slug)).toEqual(["ambiente"]);
    expect(await cms.as(null).collections.pages.findById(id, { draft: true })).toBeNull();
  });
});
