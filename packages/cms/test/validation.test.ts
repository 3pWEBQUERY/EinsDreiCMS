import { describe, expect, it } from "vitest";
import { ValidationError, field, type RichTextDocument } from "../src/index.js";
import { mergeData, emptyData } from "../src/data/values.js";
import { isRichTextEmpty } from "../src/validation/richtext.js";
import { fieldsSchema, validateData } from "../src/validation/schema.js";

const fields = {
  title: field.text({ required: true, maxLength: 10 }),
  body: field.richText({ required: true }),
  count: field.number({ integer: true, min: 1 }),
  when: field.date(),
  day: field.date({ mode: "date" }),
  kind: field.select({ options: ["a", "b"] }),
  tags: field.select({ options: ["x", "y"], hasMany: true }),
  flag: field.checkbox(),
  parent: field.relationship({ to: "pages" }),
  items: field.list({ fields: { label: field.text({ required: true }) }, minRows: 1, maxRows: 2 }),
};

const draft = fieldsSchema(fields, "draft");
const publish = fieldsSchema(fields, "publish");
const full = (patch: Record<string, unknown>) => mergeData(fields, emptyData(fields), patch);

function issues(fn: () => unknown): { path: string; message: string }[] {
  try {
    fn();
  } catch (error) {
    if (error instanceof ValidationError) {
      return [...error.issues];
    }
    throw error;
  }
  return [];
}

describe("Validierung", () => {
  it("lässt Entwürfe unvollständig, verlangt beim Veröffentlichen Pflichtfelder", () => {
    expect(issues(() => validateData(draft, full({})))).toEqual([]);
    expect(issues(() => validateData(publish, full({}))).map((issue) => [issue.path, issue.message])).toEqual([
      ["title", "Pflichtfeld"],
      ["body", "Pflichtfeld"],
      ["items", "Pflichtfeld"],
    ]);
  });

  it("behandelt leeren Text und leeren Rich-Text als nicht ausgefüllt", () => {
    const emptyBody: RichTextDocument = { type: "doc", content: [{ type: "paragraph" }] };
    expect(isRichTextEmpty(emptyBody)).toBe(true);
    expect(isRichTextEmpty({ type: "doc", content: [{ type: "horizontalRule" }] })).toBe(false);
    const result = issues(() => validateData(publish, full({ title: "   ", body: emptyBody, items: [{ label: "x" }] })));
    expect(result.map((issue) => issue.path)).toEqual(["title", "body"]);
  });

  it("meldet Typ- und Grenzfehler auf Deutsch mit Feldpfad", () => {
    const result = issues(() =>
      validateData(
        draft,
        full({
          title: "zu lang für das Feld",
          count: 1.5,
          kind: "c",
          tags: ["x", "x"],
          parent: "nicht-uuid",
          day: "27.11.2026",
          items: [{ label: "a" }, { label: "b" }, { label: "c" }],
        }),
      ),
    );
    expect(result.map((issue) => issue.path)).toEqual(["title", "count", "day", "kind", "tags", "parent", "items"]);
    expect(result.map((issue) => issue.message)).toEqual([
      "Höchstens 10 Zeichen",
      "Ungültiger Wert (erwartet: ganze Zahl)",
      "Ungültiges Datum (erwartet JJJJ-MM-TT)",
      "Ungültige Auswahl (erlaubt: a, b)",
      "Einträge doppelt ausgewählt",
      "Ungültige ID",
      "Höchstens 2 Einträge",
    ]);
  });

  it("wandelt ISO-Zeitpunkte in Date um und füllt Standardwerte", () => {
    const data = validateData(draft, full({ when: "2026-11-27T10:00:00+01:00" }));
    expect(data.when).toEqual(new Date("2026-11-27T09:00:00Z"));
    expect(data.flag).toBe(false);
    expect(data.tags).toEqual([]);
  });

  it("lehnt unbekannte Felder ab, auch in Listen", () => {
    expect(issues(() => full({ nope: 1 }))).toEqual([{ path: "nope", message: "Unbekanntes Feld: nope" }]);
    expect(issues(() => full({ items: [{ label: "a", extra: true }] }))).toEqual([
      { path: "items.0.extra", message: "Unbekanntes Feld: extra" },
    ]);
  });

  it("prüft Rich-Text als Tiptap-JSON", () => {
    const result = issues(() => validateData(draft, full({ body: "<p>HTML</p>" })));
    expect(result.map((issue) => issue.path)).toEqual(["body"]);
    expect(
      issues(() => validateData(draft, full({ body: { type: "doc", content: [{ type: "paragraph", content: [{ text: "ohne Typ" }] }] } }))),
    ).not.toEqual([]);
  });
});
