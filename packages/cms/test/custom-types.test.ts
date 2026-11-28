import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createRestHandler,
  defineBlock,
  defineCollection,
  defineConfig,
  field,
  hasErrorCode,
  type AuthUser,
  type CollectionConfig,
  type CustomTypeDefinition,
  type FieldIssue,
} from "../src/index.js";
import { checkMigrations } from "../src/migrations/files.js";
import { createClient } from "./helpers/rest.js";
import { createTestDatabase, migrate, tempDir, type TestDatabase, testCms } from "./helpers/db.js";

const contentBlocks = [
  defineBlock({ slug: "entries", fields: { heading: field.text(), contentType: field.select({ options: [], optionsFrom: "collections", required: true }) } }),
  defineBlock({ slug: "single", fields: { contentType: field.select({ options: [], optionsFrom: "globals" }) } }),
];

const config = defineConfig({
  collections: [
    defineCollection({ slug: "pages", fields: { title: field.text({ required: true }), content: field.blocks({ blocks: contentBlocks }) } }),
    defineCollection({ slug: "places", fields: { name: field.text({ required: true }) } }),
  ],
  localization: { locales: [{ code: "de", label: "Deutsch" }, { code: "fr", label: "Français" }], defaultLocale: "de" },
  customTypes: { url: (path, locale) => (locale && locale !== "de" ? `/${locale}${path}` : path) },
});

function present<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) {
    throw new Error("Wert fehlt");
  }
  return value;
}

/** Meldungen einer Validierung (ohne Klasse: Fehler werden über `code` erkannt). */
function issuesOf(error: unknown): readonly FieldIssue[] {
  return hasErrorCode(error, "validation") ? (error as unknown as { issues: readonly FieldIssue[] }).issues : [];
}

const team = (): CustomTypeDefinition => ({
  kind: "collection",
  slug: "team",
  labels: { singular: { de: "Person", en: "Person" }, plural: { de: "Team", en: "Team" } },
  drafts: true,
  fields: [
    { id: "f1name0", name: "name", label: { de: "Name" }, type: "text", required: true },
    { id: "f2slug0", name: "adresse", label: { de: "Adresse" }, type: "text", required: true, unique: true },
    { id: "f3role0", name: "rolle", label: { de: "Rolle" }, type: "select", options: [{ value: "leitung", label: { de: "Leitung" } }, { value: "team", label: { de: "Team" } }] },
    { id: "f4bio00", name: "bio", label: { de: "Über mich" }, type: "richText", localized: true },
    { id: "f5tel00", name: "telefon", label: { de: "Telefon" }, type: "text" },
    { id: "f6ort00", name: "ort", label: { de: "Ort" }, type: "relationship", to: "places" },
    {
      id: "f7links",
      name: "links",
      label: { de: "Links" },
      type: "list",
      fields: [{ id: "f7a0url", name: "url", label: { de: "Adresse" }, type: "text", required: true }],
    },
  ],
  titleField: "f1name0",
  site: { path: "team", slugField: "f2slug0" },
});

describe("Eigene Inhaltstypen und Einzeleinträge (in der Verwaltung angelegt)", () => {
  let database: TestDatabase;
  let migrations: { dir: string; remove: () => Promise<void> };
  let cms: ReturnType<typeof testCms<typeof config.collections, typeof config.globals>>;
  let admin: AuthUser;
  let editor: AuthUser;

  beforeAll(async () => {
    database = await createTestDatabase();
    migrations = await tempDir();
    await migrate(config, database.pool, migrations.dir);
    cms = testCms(config, database.pool);
    admin = (await cms.auth.inviteUser("system", { email: "admin@example.ch", role: "admin" })).user;
    editor = (await cms.auth.inviteUser("system", { email: "redaktion@example.ch", role: "editor" })).user;
    await cms.ready();
  });

  afterAll(async () => {
    await migrations.remove();
    await database.drop();
  });

  it("legt einen Inhaltstyp mit echten Tabellen an; Einträge lesen und schreiben wie bei Typen aus dem Code", async () => {
    const plan = await cms.schema.plan(admin, team());
    expect(plan.changes).toEqual([{ kind: "createType" }]);
    expect(plan.dataLoss).toBe(false);
    expect(plan.statements.some((statement) => statement.startsWith('CREATE TABLE "team"'))).toBe(true);
    expect(plan.statements.some((statement) => statement.includes('"team_locales"'))).toBe(true);
    expect(plan.statements.some((statement) => statement.includes('"team_links"'))).toBe(true);

    await cms.schema.save(admin, team());
    expect(cms.config.collections.map((collection) => collection.slug)).toContain("team");
    const place = await cms.system.collections.places.create({ data: { name: "Zürich" } });
    const api = present(cms.as(admin).collection("team"));
    const entry = await api.create({
      status: "published",
      data: { name: "Ana", adresse: "ana", rolle: "leitung", ort: place.id, links: [{ url: "https://example.ch" }] },
    });
    expect(entry).toMatchObject({ name: "Ana", adresse: "ana", rolle: "leitung", status: "published" });
    await api.update({ id: entry.id, locale: "fr", data: { bio: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Bonjour" }] }] } } });
    const visitor = await present(cms.as(null).collection("team")).find({ locale: "fr" });
    expect(visitor.docs).toHaveLength(1);
    // Adresse auf der Website aus den Einstellungen des Typs (mit Sprachpräfix des Projekts).
    const definition = (cms.config.collections as readonly CollectionConfig[]).find((collection) => collection.slug === "team");
    expect(definition?.url?.({ adresse: "ana" }, { locale: "fr" })).toBe("/fr/team/ana");
    expect(definition?.url?.({ adresse: "ana" }, { locale: "de" })).toBe("/team/ana");
  });

  it("ein zweiter Prozess sieht die neue Struktur, sobald er ready() aufruft", async () => {
    const other = testCms(config, database.pool);
    expect((other.config.collections as readonly CollectionConfig[]).some((collection) => collection.slug === "team")).toBe(false);
    await other.ready();
    expect((other.config.collections as readonly CollectionConfig[]).some((collection) => collection.slug === "team")).toBe(true);
    expect((await present(other.system.collection("team")).find()).totalDocs).toBe(1);
  });

  it("Code-Migrationen lassen eigene Tabellen in Ruhe (kein Löschen, keine Abweichung)", async () => {
    const diff = await checkMigrations(config, migrations.dir);
    expect(diff.statements).toEqual([]);
  });

  it("benennt ein Feld um, ohne Werte zu verlieren; fügt Felder hinzu", async () => {
    const { definition, updatedAt } = await cms.schema.get(admin, "team");
    // Unverändert (auch wenn Postgres die JSON-Schlüssel anders ordnet): keine Änderungen, kein SQL.
    const same = await cms.schema.plan(admin, JSON.parse(JSON.stringify(definition)), { slug: "team" });
    expect(same.changes).toEqual([]);
    expect(same.statements).toEqual([]);
    const next: CustomTypeDefinition = {
      ...definition,
      fields: [
        ...definition.fields.map((entry) => (entry.id === "f5tel00" ? { ...entry, name: "mobile", label: { de: "Mobile" } } : entry)),
        { id: "f8email", name: "email", label: { de: "E-Mail" }, type: "text" },
      ],
    };
    const plan = await cms.schema.plan(admin, next, { slug: "team" });
    expect(plan.changes).toEqual(expect.arrayContaining([{ kind: "renameField", field: [{ de: "Mobile" }], from: "telefon", to: "mobile" }, { kind: "addField", field: [{ de: "E-Mail" }] }]));
    expect(plan.dataLoss).toBe(false);
    expect(plan.statements).toContain('ALTER TABLE "team" RENAME COLUMN "telefon" TO "mobile";');

    const api = present(cms.system.collection("team"));
    const [ana] = (await api.find({ where: { adresse: { equals: "ana" } } })).docs;
    await api.update({ id: present(ana).id, status: "published", data: { telefon: "079 000 00 00" } });
    await cms.schema.save(admin, next, { slug: "team", expectedUpdatedAt: updatedAt });
    const after = await present(cms.system.collection("team")).findById(present(ana).id);
    expect(after).toMatchObject({ mobile: "079 000 00 00", name: "Ana" });
    expect(after).not.toHaveProperty("telefon");
  });

  it("Löschen eines Felds braucht eine ausdrückliche Bestätigung; veralteter Stand ergibt einen Konflikt", async () => {
    const { definition, updatedAt } = await cms.schema.get(admin, "team");
    const without = { ...definition, fields: definition.fields.filter((entry) => entry.id !== "f8email") };
    const plan = await cms.schema.plan(admin, without, { slug: "team" });
    expect(plan.dataLoss).toBe(true);
    expect(plan.changes).toContainEqual({ kind: "removeField", field: [{ de: "E-Mail" }] });
    const refused = await cms.schema.save(admin, without, { slug: "team" }).catch((error: unknown) => error);
    expect(issuesOf(refused)[0]?.path).toBe("allowDataLoss");
    await cms.schema.save(admin, without, { slug: "team", allowDataLoss: true, expectedUpdatedAt: updatedAt });
    const stale = await cms.schema.save(admin, definition, { slug: "team", allowDataLoss: true, expectedUpdatedAt: updatedAt }).catch((error: unknown) => error);
    expect(hasErrorCode(stale, "edit_conflict")).toBe(true);
  });

  it("macht ein Feld übersetzbar: Werte werden zur Standardsprache", async () => {
    const { definition } = await cms.schema.get(admin, "team");
    const next = { ...definition, fields: definition.fields.map((entry) => (entry.id === "f1name0" ? { ...entry, localized: true } : entry)) };
    await cms.schema.save(admin, next, { slug: "team" });
    const api = present(cms.system.collection("team"));
    const [ana] = (await api.find({ where: { adresse: { equals: "ana" } }, locale: "de" })).docs;
    expect(ana?.name).toBe("Ana");
  });

  it("prüft die Definition mit Meldungen pro Feld", async () => {
    const broken: CustomTypeDefinition = {
      ...team(),
      slug: "places",
      fields: [
        { id: "aaaaaa1", name: "Name", label: { de: "" }, type: "text" },
        { id: "aaaaaa2", name: "status", label: { de: "Status" }, type: "text" },
        { id: "aaaaaa3", name: "wahl", label: { de: "Wahl" }, type: "select", options: [] },
        { id: "aaaaaa4", name: "ziel", label: { de: "Ziel" }, type: "relationship", to: "gibt-es-nicht" },
      ],
      titleField: "aaaaaa3",
      site: { path: "team", slugField: "aaaaaa1" },
    };
    const error = await cms.schema.plan(admin, broken).catch((caught: unknown) => caught);
    expect(hasErrorCode(error, "validation")).toBe(true);
    const paths = issuesOf(error).map((issue) => issue.path);
    expect(paths).toEqual(
      expect.arrayContaining(["slug", "fields.aaaaaa1.name", "fields.aaaaaa1.label", "fields.aaaaaa2.name", "fields.aaaaaa3.options", "fields.aaaaaa4.to", "titleField", "site.path", "site.slugField"]),
    );
    // Feldtyp und Kennung bleiben nach dem Anlegen fest.
    const { definition } = await cms.schema.get(admin, "team");
    const changedType = { ...definition, fields: definition.fields.map((entry) => (entry.id === "f3role0" ? { ...entry, type: "text" as const, options: undefined } : entry)) };
    const typeError = await cms.schema.plan(admin, JSON.parse(JSON.stringify(changedType)), { slug: "team" }).catch((caught: unknown) => caught);
    expect(issuesOf(typeError).map((issue) => issue.path)).toContain("fields.f3role0.type");
  });

  it("Beschriftungen in weiteren Sprachen der Website und Sortierung der Einträge", async () => {
    const { definition } = await cms.schema.get(admin, "team");
    const next = {
      ...definition,
      labels: { singular: { ...definition.labels.singular, fr: "Personne" }, plural: { ...definition.labels.plural, fr: "Équipe" } },
      fields: definition.fields.map((entry) => (entry.id === "f1name0" ? { ...entry, label: { de: "Name", fr: "Nom", it: "Nome", xx_ungueltig: "weg" } } : entry)),
      sort: { field: "createdAt", direction: "desc" as const },
    };
    const plan = await cms.schema.plan(admin, next, { slug: "team" });
    expect(plan.definition?.labels.plural.fr).toBe("Équipe");
    expect(plan.definition?.fields.find((entry) => entry.id === "f1name0")?.label).toEqual({ de: "Name", fr: "Nom", it: "Nome" });
    expect(plan.statements).toEqual([]);
    await cms.schema.save(admin, next, { slug: "team" });
    expect((await cms.schema.get(admin, "team")).definition.sort).toEqual({ field: "createdAt", direction: "desc" });
    // Sortieren nur nach einfachen Feldern auf oberster Ebene.
    const invalid = await cms.schema.plan(admin, { ...next, sort: { field: "f7links", direction: "asc" } }, { slug: "team" }).catch((error: unknown) => error);
    expect(issuesOf(invalid).map((issue) => issue.path)).toContain("sort");
  });

  it("eindeutig machen scheitert verständlich, wenn Werte doppelt sind; nichts wird halb geändert", async () => {
    const api = present(cms.system.collection("team"));
    await api.create({ data: { name: "Ben", adresse: "ben", mobile: "079 000 00 00" } });
    const { definition } = await cms.schema.get(admin, "team");
    const next = { ...definition, fields: definition.fields.map((entry) => (entry.id === "f5tel00" ? { ...entry, unique: true } : entry)) };
    const plan = await cms.schema.plan(admin, next, { slug: "team" });
    expect(plan.warnings.join(" ")).toContain("Eindeutig");
    const error = await cms.schema.save(admin, next, { slug: "team" }).catch((caught: unknown) => caught);
    expect(issuesOf(error)[0]?.message).toContain("denselben Wert");
    expect((await cms.schema.get(admin, "team")).definition.fields.find((entry) => entry.id === "f5tel00")?.unique).toBeUndefined();
  });

  it("Einzeleinträge und Blöcke: Auswahl der eigenen Typen in Blöcken zur Laufzeit", async () => {
    await cms.schema.save(admin, {
      kind: "global",
      slug: "oeffnungszeiten",
      labels: { singular: { de: "Öffnungszeiten", en: "Opening hours" }, plural: { de: "Öffnungszeiten" } },
      drafts: false,
      fields: [{ id: "g1text0", name: "hinweis", label: { de: "Hinweis" }, type: "text", localized: true }],
    });
    const global = present(cms.system.global("oeffnungszeiten"));
    await global.update({ data: { hinweis: "Heute bis 22 Uhr" } });
    expect((await present(cms.as(null).global("oeffnungszeiten")).get()).hinweis).toBe("Heute bis 22 Uhr");

    const page = await cms.system.collections.pages
      .create({ status: "published", data: { title: "Über uns", content: [{ type: "entries", heading: "Unser Team" }] } as never })
      .catch((error: unknown) => error);
    // Ohne gewählten Typ ist der Block beim Veröffentlichen unvollständig.
    expect(hasErrorCode(page, "validation")).toBe(true);
    const pages = present(cms.config.collections.find((collection) => collection.slug === "pages"));
    const blocks = (pages.fields.content as unknown as { blocks: { slug: string; fields: Record<string, { options?: unknown }> }[] }).blocks;
    expect(blocks.find((block) => block.slug === "entries")?.fields.contentType?.options).toEqual([{ value: "team", label: { de: "Team", en: "Team", fr: "Équipe" } }]);
    expect(blocks.find((block) => block.slug === "single")?.fields.contentType?.options).toEqual([{ value: "oeffnungszeiten", label: { de: "Öffnungszeiten", en: "Opening hours" } }]);
  });

  it("Rechte: nur Administratoren ändern die Struktur – auch über die Schnittstelle; Einträge über REST wie gewohnt", async () => {
    const forbidden = await cms.schema.list(editor).catch((error: unknown) => error);
    expect(hasErrorCode(forbidden, "forbidden")).toBe(true);

    const handler = createRestHandler(cms);
    const login = async (email: string) => {
      const { url } = await cms.auth.inviteUser("system", { email, role: email.startsWith("chef") ? "admin" : "editor" });
      await cms.auth.acceptInvitation({ token: new URL(url).searchParams.get("token"), password: "sehr-geheimes-passwort-123" });
      const client = createClient(handler, { ip: `198.51.100.${String(email.length)}` });
      expect((await client.request("POST", "/auth/login", { email, password: "sehr-geheimes-passwort-123" })).status).toBe(200);
      return client;
    };
    const chef = await login("chef@example.ch");
    const redaktion = await login("mitarbeit@example.ch");
    expect((await redaktion.request("GET", "/schema")).status).toBe(403);
    const list = (await chef.request("GET", "/schema")).body as { available: boolean; docs: { slug: string; source: string }[] };
    expect(list.available).toBe(true);
    expect(list.docs.map((doc) => [doc.slug, doc.source])).toEqual(expect.arrayContaining([["pages", "code"], ["team", "custom"], ["oeffnungszeiten", "custom"]]));

    const created = await chef.request("POST", "/schema", {
      definition: { kind: "collection", slug: "faq-themen", labels: { singular: { de: "Thema" }, plural: { de: "Themen" } }, drafts: true, fields: [{ id: "h1titel", name: "titel", label: { de: "Titel" }, type: "text", required: true }] },
    });
    expect(created.status).toBe(201);
    const entry = await redaktion.request("POST", "/faq-themen", { data: { titel: "Preise" } });
    expect(entry.status).toBe(201);
    const openapi = (await chef.request("GET", "/openapi.json")).body as { paths: Record<string, unknown> };
    expect(Object.keys(openapi.paths)).toContain("/faq-themen");
    const log = (await chef.request("GET", "/schema/log")).body as { docs: { slug: string; action: string; author: { email: string } | null }[] };
    expect(log.docs[0]).toMatchObject({ slug: "faq-themen", action: "create", author: { email: "chef@example.ch" } });
  });

  it("löscht einen Typ samt Einträgen nur mit Bestätigung; verknüpfte Typen verhindern das Löschen", async () => {
    await cms.schema.save(admin, {
      kind: "collection",
      slug: "projekte",
      labels: { singular: { de: "Projekt" }, plural: { de: "Projekte" } },
      drafts: true,
      fields: [
        { id: "p1titel", name: "titel", label: { de: "Titel" }, type: "text" },
        { id: "p2team0", name: "leute", label: { de: "Leute" }, type: "relationship", to: "team", hasMany: true },
      ],
    });
    const blocked = await cms.schema.remove(admin, "team", { confirm: true }).catch((error: unknown) => error);
    expect(issuesOf(blocked)[0]?.message).toContain("projekte");
    const unconfirmed = await cms.schema.remove(admin, "projekte").catch((error: unknown) => error);
    expect(issuesOf(unconfirmed)[0]?.path).toBe("confirm");
    const plan = await cms.schema.remove(admin, "projekte", { confirm: true });
    expect(plan.statements.some((statement) => statement.startsWith('DROP TABLE "projekte'))).toBe(true);
    expect(cms.system.collection("projekte")).toBeUndefined();
    const exists = await database.pool.query<{ name: string | null }>(`SELECT to_regclass('public.projekte') AS name`);
    expect(exists.rows[0]?.name).toBeNull();
    const log = await cms.schema.log(admin, { slug: "projekte" });
    expect(log.map((entry) => entry.action)).toEqual(["delete", "create"]);
  });
});
