/**
 * Typableitung: Diese Prüfungen laufen bei `pnpm typecheck` (tsc) und in Vitest.
 */
import { describe, expectTypeOf, it } from "vitest";
import {
  defineCollection,
  defineConfig,
  field,
  type CollectionApi,
  type Doc,
  type InputData,
  type RichTextDocument,
  type Where,
} from "../src/index.js";

const pages = defineCollection({
  slug: "pages",
  fields: {
    title: field.text({ required: true }),
    body: field.richText(),
    order: field.number(),
    day: field.date({ mode: "date" }),
    at: field.date(),
    kind: field.select({ options: ["a", { value: "b", label: "B" }] }),
    tags: field.select({ options: ["x", "y"], hasMany: true }),
    flag: field.checkbox(),
    parent: field.relationship({ to: "pages" }),
    related: field.relationship({ to: "pages", hasMany: true }),
    seo: field.group({ fields: { description: field.text() } }),
    links: field.list({ fields: { url: field.text({ required: true }) } }),
  },
});
type F = typeof pages.fields;

describe("Typen", () => {
  it("leitet die Typen gelesener Einträge aus der Definition ab", () => {
    expectTypeOf<Doc<F>["title"]>().toEqualTypeOf<string | null>();
    expectTypeOf<Doc<F, true>["title"]>().toEqualTypeOf<string>();
    expectTypeOf<Doc<F>["body"]>().toEqualTypeOf<RichTextDocument | null>();
    expectTypeOf<Doc<F>["order"]>().toEqualTypeOf<number | null>();
    expectTypeOf<Doc<F>["day"]>().toEqualTypeOf<string | null>();
    expectTypeOf<Doc<F>["at"]>().toEqualTypeOf<Date | null>();
    expectTypeOf<Doc<F>["kind"]>().toEqualTypeOf<"a" | "b" | null>();
    expectTypeOf<Doc<F>["tags"]>().toEqualTypeOf<("x" | "y")[]>();
    expectTypeOf<Doc<F>["flag"]>().toEqualTypeOf<boolean>();
    expectTypeOf<Doc<F>["parent"]>().toEqualTypeOf<string | null>();
    expectTypeOf<Doc<F>["related"]>().toEqualTypeOf<string[]>();
    expectTypeOf<Doc<F>["seo"]>().toEqualTypeOf<{ description: string | null }>();
    expectTypeOf<Doc<F>["links"]>().toEqualTypeOf<{ id: string; url: string | null }[]>();
    expectTypeOf<Doc<F>["id"]>().toEqualTypeOf<string>();
  });

  it("erlaubt Teiländerungen und ISO-Text für Zeitpunkte", () => {
    expectTypeOf<{ title: string }>().toExtend<InputData<F>>();
    expectTypeOf<{ at: string }>().toExtend<InputData<F>>();
    expectTypeOf<{ kind: "c" }>().not.toExtend<InputData<F>>();
    expectTypeOf<{ unknown: 1 }>().not.toExtend<Required<InputData<F>>>();
  });

  it("typisiert Filterpfade und Operatoren", () => {
    expectTypeOf<{ "seo.description": { contains: string } }>().toExtend<Where<F>>();
    expectTypeOf<{ tags: { contains: "x" } }>().toExtend<Where<F>>();
    expectTypeOf<{ kind: { equals: "z" } }>().not.toExtend<Where<F>>();
    expectTypeOf<{ links: { equals: "x" } }>().not.toExtend<Where<F>>();
  });

  it("liefert typisierte Zugriffe pro Slug", () => {
    const config = defineConfig({ collections: [pages] });
    expectTypeOf(config.collections[0].slug).toEqualTypeOf<"pages">();
    type Api = CollectionApi<(typeof config.collections)[0]["fields"]>;
    expectTypeOf<Awaited<ReturnType<Api["findById"]>>>().toEqualTypeOf<Doc<F> | null>();
  });
});
