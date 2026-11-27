import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ForbiddenError,
  defineCollection,
  defineConfig,
  defineGlobal,
  field,
  hasRole,
  type AuthUser,
} from "../src/index.js";
import { createTestDatabase, migrate, tempDir, testCms, type TestDatabase } from "./helpers/db.js";

const pages = defineCollection({
  slug: "pages",
  fields: { title: field.text({ required: true }) },
});

const news = defineCollection({
  slug: "news",
  fields: { title: field.text() },
  // Projektregel: Redakteure dürfen hier auch veröffentlichen.
  access: { publish: ({ user }) => hasRole(user, "admin", "editor") },
});

const secrets = defineCollection({
  slug: "secrets",
  fields: { note: field.text() },
  access: { read: ({ user }) => hasRole(user, "admin") },
});

const banner = defineGlobal({ slug: "banner", fields: { text: field.text() } });

const config = defineConfig({
  collections: [pages, news, secrets],
  globals: [banner],
  auth: { roles: { member: { label: "Mitglied", adminPanel: false } } },
});

describe("Rechte im Datenzugriff", () => {
  let database: TestDatabase;
  let migrations: { dir: string; remove: () => Promise<void> };
  let cms: ReturnType<typeof testCms<typeof config.collections, typeof config.globals>>;
  let admin: AuthUser;
  let editor: AuthUser;
  const member: AuthUser = { id: "0190d6c4-0000-7000-8000-00000000000a", email: "m@example.ch", name: null, role: "member" };

  beforeAll(async () => {
    database = await createTestDatabase();
    migrations = await tempDir();
    await migrate(config, database.pool, migrations.dir);
    cms = testCms(config, database.pool);
    admin = (await cms.auth.inviteUser("system", { email: "admin@example.ch", role: "admin" })).user;
    editor = (await cms.auth.inviteUser("system", { email: "redaktion@example.ch", role: "editor" })).user;
  });

  afterAll(async () => {
    await migrations.remove();
    await database.drop();
  });

  it("Redakteur speichert Entwürfe, darf aber nicht veröffentlichen", async () => {
    const pagesAsEditor = cms.as(editor).collections.pages;
    const draft = await pagesAsEditor.create({ data: { title: "Entwurf" } });
    expect(draft.status).toBe("draft");
    expect(draft.authorId).toBe(editor.id);
    await pagesAsEditor.update({ id: draft.id, data: { title: "Entwurf 2" } });

    await expect(pagesAsEditor.create({ data: { title: "Live" }, status: "published" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(pagesAsEditor.update({ id: draft.id, data: {}, status: "published" })).rejects.toThrow(/Veröffentlichen/);
    expect((await cms.system.collections.pages.findById(draft.id))?.status).toBe("draft");
  });

  it("Redakteur ändert einen veröffentlichten Eintrag nur als Entwurf und kann ihn nicht zurückziehen", async () => {
    const live = await cms.as(admin).collections.pages.create({ data: { title: "Live" }, status: "published" });
    const pagesAsEditor = cms.as(editor).collections.pages;
    const changed = await pagesAsEditor.update({ id: live.id, data: { title: "Geändert" } });
    expect(changed).toMatchObject({ status: "published", hasDraft: true, title: "Geändert" });
    await expect(pagesAsEditor.update({ id: live.id, data: {}, status: "published" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(pagesAsEditor.unpublish(live.id)).rejects.toBeInstanceOf(ForbiddenError);
    // Sichtbar bleibt der veröffentlichte Stand.
    expect((await cms.system.collections.pages.findById(live.id))?.title).toBe("Live");
    expect((await cms.system.collections.pages.findById(live.id, { draft: true }))?.title).toBe("Geändert");
  });

  it("Administrator darf veröffentlichen und löschen, Redakteur nicht löschen", async () => {
    const asAdmin = cms.as(admin).collections.pages;
    const page = await asAdmin.create({ data: { title: "Admin" }, status: "published" });
    await expect(cms.as(editor).collections.pages.delete(page.id)).rejects.toBeInstanceOf(ForbiddenError);
    await asAdmin.delete(page.id);
    await asAdmin.purge(page.id);
  });

  it("Projektregeln überschreiben Standardrechte pro Inhaltstyp", async () => {
    const post = await cms.as(editor).collections.news.create({ data: { title: "Neu" }, status: "published" });
    expect(post.status).toBe("published");
    await expect(cms.as(editor).collections.secrets.find()).rejects.toBeInstanceOf(ForbiddenError);
    await cms.as(admin).collections.secrets.create({ data: { note: "intern" } });
    expect((await cms.as(admin).collections.secrets.find()).totalDocs).toBe(1);
  });

  it("Besucher und Rollen ohne Verwaltung sehen nur Veröffentlichtes und keinen Autor", async () => {
    const asAdmin = cms.as(admin).collections.pages;
    const hidden = await asAdmin.create({ data: { title: "Geheimer Entwurf" } });
    const visible = await asAdmin.create({ data: { title: "Öffentlich" }, status: "published" });
    for (const viewer of [null, member]) {
      const asViewer = cms.as(viewer).collections.pages;
      const result = await asViewer.find({ pagination: false });
      expect(result.docs.every((doc) => doc.status === "published")).toBe(true);
      expect(result.docs.some((doc) => doc.id === hidden.id)).toBe(false);
      expect(await asViewer.findById(hidden.id)).toBeNull();
      expect((await asViewer.findById(visible.id))?.authorId).toBeNull();
      await expect(asViewer.find({ trash: "include" })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(asViewer.find({ status: "draft" })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(asViewer.create({ data: { title: "Spam" } })).rejects.toBeInstanceOf(ForbiddenError);
    }
  });

  it("schützt Einzeleinträge ebenso", async () => {
    await cms.as(editor).globals.banner.update({ data: { text: "Entwurf" } });
    expect((await cms.as(null).globals.banner.get()).text).toBeNull();
    await expect(cms.as(editor).globals.banner.update({ data: {}, status: "published" })).rejects.toBeInstanceOf(ForbiddenError);
    await cms.as(admin).globals.banner.update({ data: {}, status: "published" });
    expect((await cms.as(null).globals.banner.get()).text).toBe("Entwurf");
    await expect(cms.as(null).globals.banner.update({ data: { text: "x" } })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("setzt den Autor auf leer, wenn das Benutzerkonto gelöscht wird", async () => {
    const temp = (await cms.auth.inviteUser("system", { email: "temp@example.ch", role: "editor" })).user;
    const page = await cms.as(temp).collections.pages.create({ data: { title: "Von temp" } });
    await cms.auth.deleteUser(admin, temp.id);
    expect((await cms.system.collections.pages.findById(page.id))?.authorId).toBeNull();
  });
});
