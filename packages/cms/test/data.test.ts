import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  NotFoundError,
  StateError,
  ValidationError,
  defineCollection,
  defineConfig,
  defineGlobal,
  field,
} from "../src/index.js";
import { createTestDatabase, migrate, tempDir, type TestDatabase, testCms } from "./helpers/db.js";

const services = defineCollection({
  slug: "services",
  fields: {
    name: field.text({ required: true }),
    prices: field.list({
      fields: {
        minutes: field.number({ integer: true, required: true }),
        price: field.number({ required: true }),
        notes: field.list({ fields: { text: field.text() } }),
      },
      maxRows: 5,
    }),
  },
});

const profiles = defineCollection({
  slug: "profiles",
  fields: {
    name: field.text({ required: true, index: true }),
    tags: field.select({ options: ["neu", "vip", "pause"], hasMany: true }),
    presence: field.group({
      fields: {
        from: field.date({ mode: "date" }),
        until: field.date({ mode: "date" }),
      },
    }),
    featuredService: field.relationship({ to: "services" }),
    services: field.relationship({ to: "services", hasMany: true }),
    visible: field.checkbox({ defaultValue: true }),
    rating: field.number(),
  },
});

const contact = defineGlobal({
  slug: "contact",
  fields: {
    phone: field.text({ required: true }),
    hours: field.list({ fields: { day: field.text(), from: field.text(), until: field.text() } }),
  },
});

const config = defineConfig({ collections: [services, profiles], globals: [contact] });

describe("Datenzugriff", () => {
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
    await migrations.remove();
    await database.drop();
  });

  it("speichert verschachtelte Listen in eigenen Tabellen und liest sie in Reihenfolge", async () => {
    const service = await cms.system.collections.services.create({
      data: {
        name: "Massage",
        prices: [
          { minutes: 30, price: 150, notes: [{ text: "Kurz" }] },
          { minutes: 60, price: 250, notes: [{ text: "Klassisch" }, { text: "Beliebt" }] },
        ],
      },
    });
    expect(service.prices.map((item) => item.minutes)).toEqual([30, 60]);
    expect(service.prices[1]?.notes.map((note) => note.text)).toEqual(["Klassisch", "Beliebt"]);
    expect(service.prices[0]?.id).toMatch(/^[0-9a-f-]{36}$/);

    const rows = await database.pool.query("SELECT minutes FROM services_prices ORDER BY position");
    expect(rows.rows).toEqual([{ minutes: 30 }, { minutes: 60 }]);
    const notes = await database.pool.query("SELECT count(*)::int AS count FROM services_prices_notes");
    expect(notes.rows[0]).toEqual({ count: 3 });
  });

  it("ersetzt Listen beim Ändern, behält IDs bestehender Einträge und lässt andere Felder unberührt", async () => {
    const service = await cms.system.collections.services.create({
      data: { name: "Sauna", prices: [{ minutes: 20, price: 40 }, { minutes: 40, price: 70 }] },
    });
    const keep = service.prices[1];
    const updated = await cms.system.collections.services.update({
      id: service.id,
      data: { prices: [{ ...keep, price: 75 }, { minutes: 90, price: 120 }] },
    });
    expect(updated.name).toBe("Sauna");
    expect(updated.prices.map((item) => [item.minutes, item.price])).toEqual([
      [40, 75],
      [90, 120],
    ]);
    expect(updated.prices[0]?.id).toBe(keep?.id);

    const renamed = await cms.system.collections.services.update({ id: service.id, data: { name: "Sauna Deluxe" } });
    expect(renamed.prices).toHaveLength(2);
  });

  it("speichert Einfach- und Mehrfachverknüpfungen als Fremdschlüssel bzw. Zwischentabelle", async () => {
    const a = await cms.system.collections.services.create({ data: { name: "A" } });
    const b = await cms.system.collections.services.create({ data: { name: "B" } });
    const profile = await cms.system.collections.profiles.create({
      data: { name: "Lina", featuredService: a.id, services: [b.id, a.id], tags: ["neu"] },
    });
    expect(profile.featuredService).toBe(a.id);
    expect(profile.services).toEqual([b.id, a.id]);
    expect(profile.visible).toBe(true);
    expect(profile.presence).toEqual({ from: null, until: null });

    const withService = await cms.system.collections.profiles.find({ where: { services: { contains: a.id } } });
    expect(withService.docs.map((doc) => doc.name)).toEqual(["Lina"]);

    // Endgültig gelöschtes Ziel: Einfachverknüpfung wird leer, Mehrfachverknüpfung verliert den Eintrag.
    await cms.system.collections.services.delete(a.id);
    await cms.system.collections.services.purge(a.id);
    const after = await cms.system.collections.profiles.findById(profile.id);
    expect(after?.featuredService).toBeNull();
    expect(after?.services).toEqual([b.id]);
  });

  it("meldet Verknüpfungen auf nicht vorhandene Einträge am Feld", async () => {
    await expect(
      cms.system.collections.profiles.create({ data: { name: "X", featuredService: "0190d6c4-0000-7000-8000-000000000000" } }),
    ).rejects.toMatchObject({ issues: [{ path: "featuredService" }] });
    await expect(
      cms.system.collections.profiles.create({ data: { name: "X", services: ["0190d6c4-0000-7000-8000-000000000000"] } }),
    ).rejects.toMatchObject({ issues: [{ path: "services" }] });
  });

  it("filtert, sortiert und blättert", async () => {
    for (const [name, rating, from, tags] of [
      ["Ada", 4.5, "2026-12-01", ["vip"]],
      ["Bea", 3, "2026-11-20", []],
      ["Cleo", null, "2026-12-10", ["vip", "neu"]],
    ] as const) {
      await cms.system.collections.profiles.create({
        data: { name, rating, presence: { from, until: null }, tags: [...tags] },
        status: "published",
      });
    }
    const upcoming = await cms.system.collections.profiles.find({
      where: { "presence.from": { gte: "2026-12-01" } },
      sort: "presence.from",
    });
    expect(upcoming.docs.map((doc) => doc.name)).toEqual(["Ada", "Cleo"]);

    const vip = await cms.system.collections.profiles.find({ where: { tags: { contains: "vip" } }, sort: "-name" });
    expect(vip.docs.map((doc) => doc.name)).toEqual(["Cleo", "Ada"]);

    const either = await cms.system.collections.profiles.find({
      where: { or: [{ name: { contains: "LE" } }, { rating: { lt: 4 } }] },
      sort: "name",
    });
    expect(either.docs.map((doc) => doc.name)).toEqual(["Bea", "Cleo"]);

    const noRating = await cms.system.collections.profiles.find({ where: { rating: { exists: false }, status: { equals: "published" } } });
    expect(noRating.docs.map((doc) => doc.name)).toEqual(["Cleo"]);

    const notBea = await cms.system.collections.profiles.find({ where: { name: { notIn: ["Bea"] } }, status: "published", sort: "name" });
    expect(notBea.docs.map((doc) => doc.name)).toEqual(["Ada", "Cleo"]);

    const page = await cms.system.collections.profiles.find({ status: "published", sort: "name", limit: 2, page: 2 });
    expect(page).toMatchObject({ totalDocs: 3, totalPages: 2, page: 2, hasPrevPage: true, hasNextPage: false });
    expect(page.docs.map((doc) => doc.name)).toEqual(["Cleo"]);

    const all = await cms.system.collections.profiles.find({ status: "published", pagination: false });
    expect(all.docs).toHaveLength(3);
    expect(await cms.system.collections.profiles.count({ where: { tags: { exists: true } }, status: "published" })).toBe(2);
  });

  it("lehnt unbekannte Filterfelder und ungültige Werte mit Pfad ab", async () => {
    await expect(cms.system.collections.profiles.find({ where: { unknown: { equals: 1 } } as never })).rejects.toMatchObject({
      issues: [{ path: "where.unknown" }],
    });
    await expect(cms.system.collections.profiles.find({ where: { rating: { gt: "viel" as never } } })).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(cms.system.collections.profiles.find({ where: { id: { equals: "kein-uuid" } } })).rejects.toMatchObject({
      issues: [{ path: "where.id.equals" }],
    });
    await expect(cms.system.collections.profiles.find({ limit: 0 })).rejects.toMatchObject({ issues: [{ path: "limit" }] });
  });

  it("behandelt Papierkorb und endgültiges Löschen streng", async () => {
    const profile = await cms.system.collections.profiles.create({ data: { name: "Temp" } });
    await expect(cms.system.collections.profiles.purge(profile.id)).rejects.toBeInstanceOf(StateError);
    await cms.system.collections.profiles.delete(profile.id);
    await expect(cms.system.collections.profiles.delete(profile.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(cms.system.collections.profiles.update({ id: profile.id, data: { name: "Neu" } })).rejects.toBeInstanceOf(
      NotFoundError,
    );
    const trashed = await cms.system.collections.profiles.findById(profile.id, { includeTrash: true });
    expect(trashed?.deletedAt).toBeInstanceOf(Date);
    await cms.system.collections.profiles.purge(profile.id);
    await expect(cms.system.collections.profiles.restore(profile.id)).rejects.toBeInstanceOf(NotFoundError);
    expect(await cms.system.collections.profiles.findById("kein-uuid")).toBeNull();
  });

  it("erzwingt Pflichtfelder erst beim Veröffentlichen", async () => {
    const draft = await cms.system.collections.services.create({ data: {} });
    expect(draft.name).toBeNull();
    await expect(cms.system.collections.services.update({ id: draft.id, data: {}, status: "published" })).rejects.toMatchObject({
      issues: [{ path: "name", message: "Pflichtfeld" }],
    });
    await expect(
      cms.system.collections.services.update({ id: draft.id, data: { name: "Fertig", prices: [{ minutes: 10 }] }, status: "published" }),
    ).rejects.toMatchObject({ issues: [{ path: "prices.0.price", message: "Pflichtfeld" }] });
    const published = await cms.system.collections.services.update({ id: draft.id, data: { name: "Fertig" }, status: "published" });
    expect(published.status).toBe("published");
  });

  it("liest und schreibt Einzeleinträge (Globals) als genau eine Zeile", async () => {
    const empty = await cms.system.globals.contact.get();
    expect(empty).toEqual({
      status: "draft",
      createdAt: null,
      updatedAt: null,
      publishedAt: null,
      hasDraft: false,
      draftUpdatedAt: null,
      phone: null,
      hours: [],
    });

    const saved = await cms.system.globals.contact.update({
      data: { phone: "+41 44 000 00 00", hours: [{ day: "Mo–Fr", from: "10:00", until: "22:00" }] },
      status: "published",
    });
    expect(saved).toMatchObject({ status: "published", phone: "+41 44 000 00 00" });
    expect(saved.hours[0]?.day).toBe("Mo–Fr");

    const changed = await cms.system.globals.contact.update({ data: { phone: "+41 44 111 11 11" } });
    expect(changed.hours).toHaveLength(1);
    expect(changed).toMatchObject({ status: "published", hasDraft: true, phone: "+41 44 111 11 11" });
    expect((await cms.system.globals.contact.get()).phone).toBe("+41 44 000 00 00");
    const rows = await database.pool.query("SELECT count(*)::int AS count FROM contact");
    expect(rows.rows[0]).toEqual({ count: 1 });

    await expect(cms.system.globals.contact.update({ data: { phone: "" }, status: "published" })).rejects.toMatchObject({
      issues: [{ path: "phone", message: "Pflichtfeld" }],
    });
  });

  it("legt bei gleichzeitigen ersten Speicherungen eines Einzeleintrags nur eine Zeile an", async () => {
    const bannerConfig = defineConfig({
      collections: [],
      globals: [defineGlobal({ slug: "banner", fields: { text: field.text() } })],
    });
    const own = await createTestDatabase();
    const dir = await tempDir();
    try {
      await migrate(bannerConfig, own.pool, dir.dir);
      const other = testCms(bannerConfig, own.pool);
      await Promise.all(
        Array.from({ length: 5 }, (_, index) => other.system.globals.banner.update({ data: { text: `Text ${String(index)}` } })),
      );
      const rows = await own.pool.query("SELECT count(*)::int AS count FROM banner");
      expect(rows.rows[0]).toEqual({ count: 1 });
    } finally {
      await dir.remove();
      await own.drop();
    }
  });
});
