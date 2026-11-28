/**
 * Etappe 9: Datensicherung mit getesteter Wiederherstellung – Datenbank (inkl. eigener Inhaltstypen) und
 * Mediendateien in einen eigenen Speicher, zurück in eine frische Datenbank, alte Sicherungen aufräumen.
 */
import { readdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createBackup,
  defineCollection,
  defineConfig,
  field,
  listBackups,
  localMediaStorage,
  restoreBackup,
  type AuthUser,
  type CustomTypeDefinition,
} from "../src/index.js";
import { createTestDatabase, migrate, tempDir, type TestDatabase, testCms } from "./helpers/db.js";

const config = defineConfig({
  collections: [defineCollection({ slug: "pages", fields: { title: field.text({ required: true }), image: field.image() } })],
  settings: false,
});

const places = (): CustomTypeDefinition => ({
  kind: "collection",
  slug: "orte",
  labels: { singular: { de: "Ort", en: "Place" }, plural: { de: "Orte", en: "Places" } },
  drafts: true,
  fields: [{ id: "f1name0", name: "name", label: { de: "Name" }, type: "text", required: true }],
  titleField: "f1name0",
});

async function files(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries.filter((entry) => entry.isFile()).map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name))).sort();
}

describe("Datensicherung", () => {
  let source: TestDatabase;
  let fresh: TestDatabase;
  let migrations: { dir: string; remove: () => Promise<void> };
  let media: { dir: string; remove: () => Promise<void> };
  let restoredMedia: { dir: string; remove: () => Promise<void> };
  let backups: { dir: string; remove: () => Promise<void> };
  let admin: AuthUser;
  let pageId = "";
  let imageId = "";

  beforeAll(async () => {
    source = await createTestDatabase();
    fresh = await createTestDatabase();
    migrations = await tempDir();
    media = await tempDir();
    restoredMedia = await tempDir();
    backups = await tempDir();
    await migrate(config, source.pool, migrations.dir);
    const cms = testCms(config, source.pool, undefined, { storage: localMediaStorage(media.dir) });
    admin = (await cms.auth.inviteUser("system", { email: "admin@example.ch", role: "admin" })).user;
    const jpeg = new Uint8Array(await sharp({ create: { width: 800, height: 600, channels: 3, background: "#4a6ab0" } }).jpeg().toBuffer());
    imageId = (await cms.system.media.upload({ file: jpeg, filename: "eingang.jpg", alt: "Eingang" })).id;
    pageId = (await cms.as(admin).collections.pages.create({ status: "published", data: { title: "Über uns", image: imageId } })).id;
    await cms.as(admin).collections.pages.update({ id: pageId, data: { title: "Über uns (Entwurf)" } });
    await cms.schema.save(admin, places());
    await cms.ready({ fresh: true });
    await cms.as(admin).collection("orte")?.create({ data: { name: "Bad Zurzach" } });
  });

  afterAll(async () => {
    for (const dir of [migrations, media, restoredMedia, backups]) {
      await dir.remove();
    }
    await source.drop();
    await fresh.drop();
  });

  it("sichert alle Tabellen und Dateien und spielt sie in eine frische Datenbank zurück – inklusive eigener Inhaltstypen, Entwürfe, Versionen und Benutzer", async () => {
    const target = localMediaStorage(backups.dir);
    const manifest = await createBackup({ pool: source.pool, media: localMediaStorage(media.dir), target });
    expect(manifest.missingFiles).toEqual([]);
    expect(manifest.files.length).toBeGreaterThan(1);
    expect(manifest.tables.find((table) => table.name === "orte")?.rows).toBe(1);
    expect(manifest.tables.find((table) => table.name === "pages_versions")?.rows).toBe(1);

    // Frische Datenbank: nur die Migrationen des Projekts, keine Daten, kein eigener Inhaltstyp.
    await migrate(config, fresh.pool, migrations.dir);
    const result = await restoreBackup({ pool: fresh.pool, config, target, id: manifest.id, media: localMediaStorage(restoredMedia.dir) });
    expect(result.missingFiles).toEqual([]);
    expect(result.files).toBe(manifest.files.length);
    expect(await files(restoredMedia.dir)).toEqual(await files(media.dir));

    const restored = testCms(config, fresh.pool, undefined, { storage: localMediaStorage(restoredMedia.dir) });
    await restored.ready({ fresh: true });
    const page = await restored.system.collections.pages.findById(pageId);
    expect(page).toMatchObject({ title: "Über uns", status: "published", hasDraft: true });
    expect((page?.image as { id: string } | null)?.id).toBe(imageId);
    expect((await restored.system.collections.pages.findById(pageId, { draft: true }))?.title).toBe("Über uns (Entwurf)");
    expect(await restored.system.collections.pages.versions(pageId)).toHaveLength(1);
    expect((await restored.system.collection("orte")?.find())?.docs.map((doc) => doc.name)).toEqual(["Bad Zurzach"]);
    expect((await restored.auth.listUsers(admin)).map((user) => user.email)).toEqual(["admin@example.ch"]);
    expect((await restored.audit.list(admin, { slug: "pages", entryId: pageId })).entries.map((entry) => entry.action)).toEqual(["update", "create"]);

    // Ohne --force wird eine Datenbank mit Inhalten nicht überschrieben.
    const refused = await restoreBackup({ pool: fresh.pool, config, target, id: manifest.id }).catch((error: unknown) => error);
    expect(String(refused)).toContain("nicht leer");
    expect((await restoreBackup({ pool: fresh.pool, config, target, id: manifest.id, force: true })).rows).toBe(result.rows);
  });

  it("kopiert Dateien nur einmal und behält die gewünschte Anzahl Sicherungen; nicht mehr gebrauchte Dateien verschwinden", async () => {
    const target = localMediaStorage(backups.dir);
    const source_ = localMediaStorage(media.dir);
    const before = await listBackups(target);
    const second = await createBackup({ pool: source.pool, media: source_, target, now: new Date(Date.now() + 1000) });
    const third = await createBackup({ pool: source.pool, media: source_, target, now: new Date(Date.now() + 2000), keep: 2 });
    const list = await listBackups(target);
    expect(list.map((backup) => backup.id)).toEqual([third.id, second.id]);
    expect(list.map((backup) => backup.id)).not.toContain(before[0]?.id);
    const stored = await files(backups.dir);
    expect(stored.filter((file) => file.startsWith(`backups${path.sep}${before[0]?.id ?? "-"}`))).toEqual([]);
    // Die Dateien liegen einmal unter files/, nicht pro Sicherung.
    expect(stored.filter((file) => file.startsWith(`files${path.sep}`))).toHaveLength(third.files.length);
  });
});
