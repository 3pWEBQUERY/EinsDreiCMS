import { readdir } from "node:fs/promises";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createRestHandler,
  defineBlock,
  defineCollection,
  defineConfig,
  field,
  ForbiddenError,
  localMediaStorage,
  ValidationError,
} from "../src/index.js";
import { createTestDatabase, migrate, tempDir, testCms, type TestDatabase } from "./helpers/db.js";
import { createClient } from "./helpers/rest.js";

const gallery = defineBlock({ slug: "gallery", fields: { images: field.list({ fields: { image: field.image() } }) } });

const config = defineConfig({
  collections: [
    defineCollection({
      slug: "profiles",
      fields: {
        name: field.text({ required: true }),
        portrait: field.image({ required: true, deleteWithEntry: true }),
        photos: field.list({ fields: { image: field.image({ deleteWithEntry: true }) } }),
      },
    }),
    defineCollection({
      slug: "pages",
      fields: { title: field.text(), cover: field.image(), content: field.blocks({ blocks: [gallery] }) },
    }),
  ],
});

async function jpegWithGps(width = 1600, height = 1000): Promise<Uint8Array> {
  const buffer = await sharp({ create: { width, height, channels: 3, background: "#4a6ab0" } })
    .withExif({ IFD0: { Make: "Testkamera" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "47/1 22/1 0/1" } })
    .jpeg()
    .toBuffer();
  return new Uint8Array(buffer);
}

describe("Mediathek", () => {
  let database: TestDatabase;
  let migrations: { dir: string; remove: () => Promise<void> };
  let files: { dir: string; remove: () => Promise<void> };
  let cms: ReturnType<typeof testCms<typeof config.collections, typeof config.globals>>;

  const storedFiles = async (): Promise<string[]> => {
    const dirs = await readdir(files.dir).catch(() => []);
    const result: string[] = [];
    for (const dir of dirs) {
      for (const file of await readdir(`${files.dir}/${dir}`).catch(() => [])) {
        result.push(`${dir}/${file}`);
      }
    }
    return result;
  };

  beforeAll(async () => {
    database = await createTestDatabase();
    migrations = await tempDir();
    files = await tempDir();
    await migrate(config, database.pool, migrations.dir);
    cms = testCms(config, database.pool, undefined, { storage: localMediaStorage(files.dir) });
  });

  afterAll(async () => {
    await cms.close();
    await database.drop();
    await migrations.remove();
    await files.remove();
  });

  it("lädt ein Bild hoch: Bildgrössen in AVIF und WebP, ohne Standortangaben, mit Alternativtext", async () => {
    const item = await cms.system.media.upload({ file: await jpegWithGps(), filename: "C:\\fotos\\eingang.jpg", alt: "  Eingang bei Nacht " });
    expect(item).toMatchObject({ filename: "eingang.jpg", alt: "Eingang bei Nacht", width: 1600, height: 1000, mimeType: "image/jpeg" });
    expect(item.focalPoint).toEqual({ x: 0.5, y: 0.5 });
    expect(item.sources.filter((source) => source.format === "avif").map((source) => source.width)).toEqual([320, 640, 960, 1280, 1600]);
    expect(item.sources.filter((source) => source.format === "webp")).toHaveLength(5);
    expect(item.url).toBe(`/api/v1/files/${item.id}/original.jpg`);

    const original = await cms.readMediaFile(`${item.id}/original.jpg`);
    const metadata = await sharp(original?.body as Uint8Array).metadata();
    expect(metadata.exif).toBeUndefined();
    const avif = await cms.readMediaFile(`${item.id}/640.avif`);
    expect((await sharp(avif?.body as Uint8Array).metadata()).width).toBe(640);
  });

  it("verlangt einen Alternativtext und ein echtes Bild", async () => {
    await expect(cms.system.media.upload({ file: await jpegWithGps(10, 10), filename: "a.jpg", alt: " " })).rejects.toMatchObject({
      issues: [{ path: "alt" }],
    });
    await expect(
      cms.system.media.upload({ file: new TextEncoder().encode("<svg onload=alert(1)>"), filename: "a.svg", alt: "x" }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("speichert Fokuspunkt und Ordner; sucht nach Name und Alternativtext", async () => {
    const folder = await cms.system.media.createFolder("Ambiente");
    await expect(cms.system.media.createFolder("ambiente")).rejects.toMatchObject({ issues: [{ path: "name" }] });
    const item = await cms.system.media.upload({ file: await jpegWithGps(400, 300), filename: "bar.jpg", alt: "Bar mit Spiegelwand", folderId: folder.id });
    const updated = await cms.system.media.update(item.id, { focalPoint: { x: 0.25, y: 0.75 } });
    expect(updated.focalPoint).toEqual({ x: 0.25, y: 0.75 });
    await expect(cms.system.media.update(item.id, { focalPoint: { x: 2, y: 0 } })).rejects.toBeInstanceOf(ValidationError);
    expect((await cms.system.media.find({ folderId: folder.id })).docs.map((doc) => doc.id)).toEqual([item.id]);
    expect((await cms.system.media.find({ search: "spiegel" })).docs.map((doc) => doc.id)).toEqual([item.id]);
    await cms.system.media.deleteFolder(folder.id);
    expect((await cms.system.media.findById(item.id))?.folderId).toBeNull();
  });

  it("zeigt, wo ein Bild verwendet wird – auch in Blöcken, Entwürfen und Versionen", async () => {
    const image = await cms.system.media.upload({ file: await jpegWithGps(500, 400), filename: "sofa.jpg", alt: "Sofa" });
    const page = await cms.system.collections.pages.create({
      data: { title: "Ambiente", content: [{ type: "gallery", images: [{ image: image.id }] }] },
      status: "published",
    });
    const cover = await cms.system.collections.pages.create({ data: { title: "Titelbild", cover: image.id } });
    const usage = await cms.system.media.usage(image.id);
    expect(usage).toEqual(
      expect.arrayContaining([
        { entity: "pages", kind: "collection", entryId: page.id, title: "Ambiente", places: ["current", "versions"] },
        { entity: "pages", kind: "collection", entryId: cover.id, title: "Titelbild", places: ["current"] },
      ]),
    );
    const read = await cms.system.collections.pages.findById(page.id);
    expect(read?.content[0]?.images[0]?.image).toMatchObject({ id: image.id, alt: "Sofa" });
  });

  it("löscht ein Bild überall: Einträge, Entwürfe, Versionen und Dateien", async () => {
    const image = await cms.system.media.upload({ file: await jpegWithGps(500, 400), filename: "weg.jpg", alt: "Wird gelöscht" });
    const page = await cms.system.collections.pages.create({ data: { title: "Mit Bild", cover: image.id }, status: "published" });
    await cms.system.collections.pages.update({ id: page.id, data: { content: [{ type: "gallery", images: [{ image: image.id }] }] } });
    expect((await storedFiles()).some((file) => file.startsWith(image.id))).toBe(true);

    await cms.system.media.delete(image.id);
    const dump = await database.pool.query<{ dump: string }>(
      "SELECT (SELECT json_agg(p)::text FROM pages p) || (SELECT json_agg(v)::text FROM pages_versions v) AS dump",
    );
    expect(dump.rows[0]?.dump).not.toContain(image.id);
    expect((await storedFiles()).some((file) => file.startsWith(image.id))).toBe(false);
    const read = await cms.system.collections.pages.findById(page.id, { draft: true });
    expect(read?.cover).toBeNull();
    expect(read?.content[0]?.images[0]?.image).toBeNull();
  });

  it("löscht beim endgültigen Löschen eines Profils dessen Fotos – auch aus Versionen und dem Speicher", async () => {
    const first = await cms.system.media.upload({ file: await jpegWithGps(300, 400), filename: "p1.jpg", alt: "Porträt" });
    const second = await cms.system.media.upload({ file: await jpegWithGps(300, 400), filename: "p2.jpg", alt: "Porträt neu" });
    const extra = await cms.system.media.upload({ file: await jpegWithGps(300, 400), filename: "p3.jpg", alt: "Weiteres Foto" });
    const profile = await cms.system.collections.profiles.create({ data: { name: "Mia", portrait: first.id }, status: "published" });
    // Version 2 mit neuem Porträt, danach ein Entwurf mit weiterem Foto.
    await cms.system.collections.profiles.update({ id: profile.id, data: { portrait: second.id }, status: "published" });
    await cms.system.collections.profiles.update({ id: profile.id, data: { photos: [{ image: extra.id }] } });

    await cms.system.collections.profiles.delete(profile.id);
    await cms.system.collections.profiles.purge(profile.id);
    for (const id of [first.id, second.id, extra.id]) {
      expect(await cms.system.media.findById(id)).toBeNull();
      expect((await storedFiles()).some((file) => file.startsWith(id))).toBe(false);
    }
    const versions = await database.pool.query("SELECT count(*)::int AS count FROM profiles_versions");
    expect(versions.rows[0]).toEqual({ count: 0 });
  });

  it("Rechte: Redakteure laden hoch, nur Administratoren löschen; Besucher sehen die Mediathek nicht", async () => {
    const { user: record } = await cms.auth.inviteUser("system", { email: "r@example.ch", role: "editor" });
    const editor = { id: record.id, email: record.email, name: null, role: "editor" };
    const item = await cms.as(editor).media.upload({ file: await jpegWithGps(50, 50), filename: "e.jpg", alt: "Von Redaktion" });
    await expect(cms.as(editor).media.delete(item.id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(cms.as(null).media.find()).rejects.toBeInstanceOf(ForbiddenError);
    expect(cms.mediaPermissions(editor)).toEqual({ read: true, create: true, update: true, delete: false });
  });

  it("REST: Hochladen per multipart nur mit Schutz-Kopfzeile, Dateien öffentlich mit Zwischenspeicher", async () => {
    const handler = createRestHandler(cms);
    const { url } = await cms.auth.inviteUser("system", { email: "admin@example.ch", role: "admin" });
    await cms.auth.acceptInvitation({ token: new URL(url).searchParams.get("token"), password: "Blauer-Himmel-ueber-Zuerich-7" });
    const admin = createClient(handler);
    await admin.request("POST", "/auth/login", { email: "admin@example.ch", password: "Blauer-Himmel-ueber-Zuerich-7" });

    const upload = async (headers: Record<string, string>) => {
      const form = new FormData();
      form.set("file", new File([await jpegWithGps(200, 100)], "rest.jpg", { type: "image/jpeg" }));
      form.set("alt", "Hochgeladen über REST");
      form.set("focalX", "0.1");
      form.set("focalY", "0.9");
      return handler(
        new Request("http://localhost:3000/api/v1/media", {
          method: "POST",
          body: form,
          headers: { origin: "http://localhost:3000", cookie: admin.cookie ?? "", ...headers },
        }),
      );
    };
    expect((await upload({})).status).toBe(400);
    const response = await upload({ "x-einsdrei-upload": "1" });
    expect(response.status).toBe(201);
    const item = (await response.json()) as { id: string; url: string; focalPoint: { x: number } };
    expect(item.focalPoint.x).toBe(0.1);

    const file = await handler(new Request(`http://localhost:3000${item.url}`));
    expect(file.status).toBe(200);
    expect(file.headers.get("content-type")).toBe("image/jpeg");
    expect(file.headers.get("cache-control")).toContain("immutable");
    expect((await handler(new Request("http://localhost:3000/api/v1/files/../../etc/passwd"))).status).toBe(404);
    expect((await handler(new Request(`http://localhost:3000/api/v1/files/${item.id}/fehlt.avif`))).status).toBe(404);

    const usage = await admin.request("GET", `/media/${item.id}/usage`);
    expect(usage.body).toEqual({ docs: [] });
    const visitor = createClient(handler, { ip: "198.51.100.40" });
    expect((await visitor.request("GET", "/media")).status).toBe(403);
  });
});
