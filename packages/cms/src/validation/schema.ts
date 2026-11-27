import { z } from "zod";
import { optionValue, type BlocksField, type Field, type Fields } from "../config/fields.js";
import { emptyData } from "../data/values.js";
import { uuidv7 } from "../uuid.js";
import { upgradeBlocks } from "./blocks.js";
import { ValidationError, type FieldIssue } from "../errors.js";
import { errorMap } from "./messages.js";
import { isRichTextEmpty, richTextSchema } from "./richtext.js";

/**
 * `draft`: Typen und Grenzen werden geprüft, Pflichtfelder dürfen leer sein.
 * `publish`: zusätzlich müssen Pflichtfelder gesetzt und Mindestanzahlen erfüllt sein.
 */
export type ValidationMode = "draft" | "publish";

const REQUIRED = "Pflichtfeld";


function scalar(definition: Field, base: z.ZodType, mode: ValidationMode, isEmpty?: (value: never) => boolean): z.ZodType {
  if (mode === "publish" && definition.required) {
    return base.nullable().superRefine((value, ctx) => {
      if (value === null || isEmpty?.(value as never)) {
        ctx.addIssue({ code: "custom", message: REQUIRED });
      }
    });
  }
  return base.nullable();
}

function manyWithDefault(item: z.ZodType, definition: Field, mode: ValidationMode, unique: boolean): z.ZodType {
  let array = z.array(item);
  if (mode === "publish" && definition.required) {
    array = array.min(1, { error: REQUIRED });
  }
  const checked = unique
    ? array.refine((values) => new Set(values).size === values.length, { error: "Einträge doppelt ausgewählt" })
    : array;
  return z.preprocess((value) => value ?? [], checked);
}

export function fieldSchema(definition: Field, mode: ValidationMode): z.ZodType {
  switch (definition.type) {
    case "text": {
      let base = z.string();
      if (definition.minLength !== undefined) {
        base = base.min(definition.minLength);
      }
      if (definition.maxLength !== undefined) {
        base = base.max(definition.maxLength);
      }
      return scalar(definition, base, mode, (value: string) => value.trim().length === 0);
    }
    case "richText":
      return scalar(definition, richTextSchema, mode, isRichTextEmpty);
    case "number": {
      let base = definition.integer ? z.int() : z.number();
      if (definition.min !== undefined) {
        base = base.min(definition.min);
      }
      if (definition.max !== undefined) {
        base = base.max(definition.max);
      }
      return scalar(definition, base, mode);
    }
    case "date": {
      const base =
        definition.mode === "date"
          ? z.iso.date()
          : z.union([z.date(), z.iso.datetime({ offset: true }).transform((value) => new Date(value))]);
      return scalar(definition, base, mode);
    }
    case "select": {
      const values = definition.options.map(optionValue) as [string, ...string[]];
      // Optionen aus eigenen Inhaltstypen können (noch) leer sein: dann ist kein Wert gültig.
      const option = values.length > 0 ? z.enum(values) : z.never();
      return definition.hasMany ? manyWithDefault(option, definition, mode, true) : scalar(definition, option, mode);
    }
    case "checkbox":
      return z.preprocess((value) => value ?? false, z.boolean());
    case "relationship":
      return definition.hasMany
        ? manyWithDefault(z.uuid(), definition, mode, true)
        : scalar(definition, z.uuid(), mode);
    case "image":
      // Gelesene Einträge enthalten das Bild als Objekt; gespeichert wird die ID.
      return z.preprocess(
        (value) => (value && typeof value === "object" && "id" in value ? value.id : value),
        scalar(definition, z.uuid(), mode),
      );
    case "blocks":
      return blocksSchema(definition, mode);
    case "group":
      return fieldsSchema(definition.fields, mode);
    case "list": {
      const item = z.strictObject({ id: z.uuid(), ...fieldShape(definition.fields, mode) });
      let array = z.array(item);
      if (definition.maxRows !== undefined) {
        array = array.max(definition.maxRows);
      }
      if (mode === "publish") {
        const min = Math.max(definition.minRows ?? 0, definition.required ? 1 : 0);
        if (min > 0) {
          array = array.min(min, { error: min === 1 ? REQUIRED : `Mindestens ${String(min)} Einträge` });
        }
      }
      // Neue Einträge (z. B. in Listen innerhalb von Blöcken) erhalten eine Kennung.
      return z.preprocess(
        (value) =>
          Array.isArray(value)
            ? value.map((row: unknown) =>
                row && typeof row === "object" && !Array.isArray(row)
                  ? { id: uuidv7(), ...emptyData(definition.fields), ...(row as Record<string, unknown>) }
                  : row,
              )
            : (value ?? []),
        array,
      );
    }
  }
}

function blocksSchema(definition: BlocksField, mode: ValidationMode): z.ZodType {
  const variants = definition.blocks.map((block) =>
    z.strictObject({
      id: z.uuid(),
      type: z.literal(block.slug),
      version: z.literal(block.version),
      ...fieldShape(block.fields, mode),
    }),
  );
  const known = new Set(definition.blocks.map((block) => block.slug));
  const item = z.unknown().superRefine((value, ctx) => {
    const type = value && typeof value === "object" ? (value as { type?: unknown }).type : undefined;
    if (typeof type !== "string" || !known.has(type)) {
      ctx.addIssue({ code: "custom", message: `Unbekannter Blocktyp${typeof type === "string" ? ` «${type}»` : ""}`, path: ["type"] });
    }
  }).pipe(z.discriminatedUnion("type", variants as unknown as [(typeof variants)[number], ...(typeof variants)[number][]]));
  let array = z.array(item);
  if (definition.maxBlocks !== undefined) {
    array = array.max(definition.maxBlocks);
  }
  if (mode === "publish") {
    const min = Math.max(definition.minBlocks ?? 0, definition.required ? 1 : 0);
    if (min > 0) {
      array = array.min(min, { error: min === 1 ? REQUIRED : `Mindestens ${String(min)} Blöcke` });
    }
  }
  return z.preprocess((value) => {
    if (value === null || value === undefined) {
      return [];
    }
    if (!Array.isArray(value)) {
      return value;
    }
    // Alte Blockversionen umwandeln, fehlende Kennungen und leere Felder ergänzen, dann prüfen.
    const bySlug = new Map(definition.blocks.map((block) => [block.slug, block]));
    return upgradeBlocks(definition, value).map((item) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        return item;
      }
      const block = bySlug.get(String((item as { type?: unknown }).type));
      return { id: uuidv7(), ...(block ? { version: block.version, ...emptyData(block.fields) } : {}), ...(item as Record<string, unknown>) };
    });
  }, array);
}

function fieldShape(fields: Fields, mode: ValidationMode): Record<string, z.ZodType> {
  return Object.fromEntries(Object.entries(fields).map(([name, definition]) => [name, fieldSchema(definition, mode)]));
}

export function fieldsSchema(fields: Fields, mode: ValidationMode): z.ZodType<Record<string, unknown>> {
  return z.strictObject(fieldShape(fields, mode));
}

/** Prüft Daten gegen das Schema und liefert die bereinigte Form (z. B. `Date` statt ISO-Text). */
export function validateData(
  schema: z.ZodType<Record<string, unknown>>,
  data: unknown,
): Record<string, unknown> {
  const result = schema.safeParse(data, { error: errorMap });
  if (result.success) {
    return result.data;
  }
  throw new ValidationError(toFieldIssues(result.error));
}

export function toFieldIssues(error: z.ZodError): FieldIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.map(String).join("."),
    message: issue.message,
  }));
}
