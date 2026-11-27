import { describe, expect, it } from "vitest";
import { ConfigError, defineCollection, defineConfig, defineGlobal, field, type Fields } from "../src/index.js";

const collection = (fields: Fields, slug = "pages") => defineCollection({ slug, fields });
const localization = { locales: [{ code: "de", label: "Deutsch" }], defaultLocale: "de" };

describe("Konfiguration", () => {
  it.each([
    ["ungültiger Slug", () => defineConfig({ collections: [collection({ a: field.text() }, "Pages")] }), /Slug/],
    [
      "doppelter Slug",
      () => defineConfig({ collections: [collection({ a: field.text() })], globals: [defineGlobal({ slug: "pages", fields: { a: field.text() } })] }),
      /doppelt/,
    ],
    ["ohne Felder", () => defineConfig({ collections: [collection({})] }), /keine Felder/],
    ["reservierter Feldname", () => defineConfig({ collections: [collection({ status: field.text() })] }), /reserviert/],
    ["Feldname nicht camelCase", () => defineConfig({ collections: [collection({ "my-field": field.text() })] }), /camelCase/],
    [
      "Verknüpfung auf unbekannten Typ",
      () => defineConfig({ collections: [collection({ parent: field.relationship({ to: "nope" }) })] }),
      /unbekannten Inhaltstyp/,
    ],
    ["leere Auswahl", () => defineConfig({ collections: [collection({ kind: field.select({ options: [] }) })] }), /mindestens eine Option/],
    [
      "Standardwert ausserhalb der Optionen",
      () => defineConfig({ collections: [collection({ kind: field.select({ options: ["a"], defaultValue: "b" as "a" }) })] }),
      /Standardwert/,
    ],
    ["min grösser als max", () => defineConfig({ collections: [collection({ n: field.number({ min: 5, max: 1 }) })] }), /grösser/],
    [
      "übersetzbar ohne Mehrsprachigkeit",
      () => defineConfig({ collections: [collection({ title: field.text({ localized: true }) })] }),
      /Mehrsprachigkeit/,
    ],
    [
      "übersetzbares Feld innerhalb einer Liste",
      () =>
        defineConfig({
          collections: [collection({ items: field.list({ fields: { text: field.text({ localized: true }) } }) })],
          localization,
        }),
      /Liste selbst/,
    ],
    [
      "unique innerhalb einer Liste",
      () => defineConfig({ collections: [collection({ items: field.list({ fields: { code: field.text({ unique: true }) } }) })] }),
      /innerhalb von Listen/,
    ],
    [
      "Spaltenkollision durch Gruppe",
      () =>
        defineConfig({
          collections: [collection({ seoTitle: field.text(), seo: field.group({ fields: { title: field.text() } }) })],
        }),
      /bereits vergeben/,
    ],
    [
      "Tabellenkollision durch Liste",
      () =>
        defineConfig({
          collections: [
            collection({ links: field.list({ fields: { url: field.text() } }) }),
            collection({ url: field.text() }, "pages-links"),
          ],
        }),
      /mehrfach vergeben/,
    ],
    [
      "Standardsprache nicht in der Liste",
      () => defineConfig({ collections: [collection({ a: field.text() })], localization: { ...localization, defaultLocale: "fr" } }),
      /Standardsprache/,
    ],
  ])("lehnt ab: %s", (_name, build, message) => {
    expect(build).toThrow(ConfigError);
    expect(build).toThrow(message);
  });

  it("kürzt zu lange Bezeichner eindeutig auf 63 Zeichen", () => {
    const longName = "a".repeat(40);
    const config = defineConfig({
      collections: [
        collection({
          [`${longName}List`]: field.list({ fields: { [`${longName}Nested`]: field.list({ fields: { value: field.text() } }) } }),
        }),
      ],
    });
    const names = config.model.schema.tables.map((table) => table.name);
    expect(names.every((name) => Buffer.byteLength(name) <= 63)).toBe(true);
    expect(new Set(names).size).toBe(names.length);
    const constraintNames = config.model.schema.tables.flatMap((table) => [
      table.primaryKey.name,
      ...table.indexes.map((index) => index.name),
      ...table.foreignKeys.map((fk) => fk.name),
    ]);
    expect(constraintNames.every((name) => Buffer.byteLength(name) <= 63)).toBe(true);
  });

  it("leitet Spaltennamen in snake_case ab und legt Systemspalten an", () => {
    const config = defineConfig({
      collections: [collection({ publishDate: field.date(), seo: field.group({ fields: { metaTitle: field.text() } }) })],
    });
    const table = config.model.schema.tables.find((candidate) => candidate.name === "pages");
    expect(table?.columns.map((column) => column.name)).toEqual([
      "id",
      "status",
      "publish_date",
      "seo_meta_title",
      "author_id",
      "created_at",
      "updated_at",
      "deleted_at",
      "draft",
      "draft_updated_at",
      "draft_author_id",
      "published_at",
    ]);
  });
});
