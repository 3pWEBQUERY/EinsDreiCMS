import type { Field, Fields } from "../config/fields.js";
import { ValidationError, type FieldIssue } from "../errors.js";
import { uuidv7 } from "../uuid.js";

export type Data = Record<string, unknown>;

export function isPlainObject(value: unknown): value is Data {
  return typeof value === "object" && value !== null && !Array.isArray(value) && !(value instanceof Date);
}

/** Leerer Eintrag mit Standardwerten aus der Definition. */
export function emptyData(fields: Fields): Data {
  const data: Data = {};
  for (const [name, definition] of Object.entries(fields)) {
    data[name] = emptyValue(definition);
  }
  return data;
}

function emptyValue(definition: Field): unknown {
  switch (definition.type) {
    case "group":
      return emptyData(definition.fields);
    case "list":
      return [];
    case "checkbox":
      return definition.defaultValue ?? false;
    case "select":
      return definition.defaultValue ?? (definition.hasMany ? [] : null);
    case "relationship":
      return definition.hasMany ? [] : null;
    case "blocks":
      return [];
    case "image":
      return null;
    case "text":
    case "number":
      return definition.defaultValue ?? null;
    case "richText":
    case "date":
      return null;
  }
}

/**
 * Wendet eine Teiländerung auf einen vollständigen Stand an.
 * Gruppen werden zusammengeführt, Listen und Mehrfachwerte als Ganzes ersetzt.
 * Unbekannte Felder werden abgelehnt; Typprüfung übernimmt danach Zod.
 */
export function mergeData(fields: Fields, base: Data, patch: unknown): Data {
  const issues: FieldIssue[] = [];
  const result = mergeInto(fields, base, patch, "", issues);
  if (issues.length > 0) {
    throw new ValidationError(issues);
  }
  return result;
}

function mergeInto(fields: Fields, base: Data, patch: unknown, path: string, issues: FieldIssue[]): Data {
  if (!isPlainObject(patch)) {
    issues.push({ path: path.slice(0, -1), message: "Erwartet ein Objekt" });
    return base;
  }
  const result: Data = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    const definition = fields[key];
    if (!definition) {
      issues.push({ path: `${path}${key}`, message: `Unbekanntes Feld: ${key}` });
      continue;
    }
    if (value === undefined) {
      continue;
    }
    if (definition.type === "group") {
      result[key] =
        value === null
          ? emptyData(definition.fields)
          : mergeInto(definition.fields, (base[key] as Data | undefined) ?? emptyData(definition.fields), value, `${path}${key}.`, issues);
      continue;
    }
    if (definition.type === "list") {
      if (value === null) {
        result[key] = [];
      } else if (Array.isArray(value)) {
        result[key] = value.map((item: unknown, index) => mergeListItem(definition.fields, item, `${path}${key}.${index}.`, issues));
      } else {
        result[key] = value; // Zod meldet den Typfehler am Feld.
      }
      continue;
    }
    result[key] = value;
  }
  return result;
}

function mergeListItem(fields: Fields, item: unknown, path: string, issues: FieldIssue[]): unknown {
  if (!isPlainObject(item)) {
    return item;
  }
  const { id, ...rest } = item;
  const merged = mergeInto(fields, emptyData(fields), rest, path, issues);
  return { id: id ?? uuidv7(), ...merged };
}
