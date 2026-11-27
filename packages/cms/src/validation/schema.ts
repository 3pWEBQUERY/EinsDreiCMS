import { z } from "zod";
import { optionValue, type Field, type Fields } from "../config/fields.js";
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
      const option = z.enum(values);
      return definition.hasMany ? manyWithDefault(option, definition, mode, true) : scalar(definition, option, mode);
    }
    case "checkbox":
      return z.preprocess((value) => value ?? false, z.boolean());
    case "relationship":
      return definition.hasMany
        ? manyWithDefault(z.uuid(), definition, mode, true)
        : scalar(definition, z.uuid(), mode);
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
      return z.preprocess((value) => value ?? [], array);
    }
  }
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
