/** Bildverweise in Eintragsdaten finden und ersetzen (auch in Gruppen, Listen und Blöcken). */
import type { Field, Fields, ImageField } from "../config/fields.js";

type Data = Record<string, unknown>;

function isObject(value: unknown): value is Data {
  return typeof value === "object" && value !== null && !Array.isArray(value) && !(value instanceof Date);
}

function imageId(value: unknown): string | undefined {
  if (typeof value === "string") {
    return value;
  }
  if (isObject(value) && typeof value.id === "string") {
    return value.id;
  }
  return undefined;
}

/** Gibt es in diesen Feldern überhaupt Bilder? Spart Abfragen bei Inhaltstypen ohne Bilder. */
export function hasImageFields(fields: Fields): boolean {
  return Object.values(fields).some(fieldHasImages);
}

function fieldHasImages(definition: Field): boolean {
  switch (definition.type) {
    case "image":
      return true;
    case "group":
    case "list":
      return hasImageFields(definition.fields);
    case "blocks":
      return definition.blocks.some((block) => hasImageFields(block.fields));
    default:
      return false;
  }
}

/** Ruft `visit` für jedes Bildfeld mit Wert auf; der Rückgabewert ersetzt den Wert. */
export function mapImages(fields: Fields, data: Data, visit: (value: unknown, definition: ImageField) => unknown): Data {
  const result: Data = { ...data };
  for (const [name, definition] of Object.entries(fields)) {
    if (name in data) {
      result[name] = mapValue(definition, data[name], visit);
    }
  }
  return result;
}

function mapValue(definition: Field, value: unknown, visit: (value: unknown, definition: ImageField) => unknown): unknown {
  switch (definition.type) {
    case "image":
      return value === null || value === undefined ? value : visit(value, definition);
    case "group":
      return isObject(value) ? mapImages(definition.fields, value, visit) : value;
    case "list":
      return Array.isArray(value)
        ? (value as unknown[]).map((item) => (isObject(item) ? mapImages(definition.fields, item, visit) : item))
        : value;
    case "blocks": {
      if (!Array.isArray(value)) {
        return value;
      }
      const bySlug = new Map(definition.blocks.map((block) => [block.slug, block]));
      return (value as unknown[]).map((item) => {
        const block = isObject(item) && typeof item.type === "string" ? bySlug.get(item.type) : undefined;
        return block && isObject(item) ? mapImages(block.fields, item, visit) : item;
      });
    }
    default:
      return value;
  }
}

export function collectImageIds(fields: Fields, data: Data, filter: (definition: ImageField) => boolean = () => true): Set<string> {
  const ids = new Set<string>();
  mapImages(fields, data, (value, definition) => {
    const id = imageId(value);
    if (id && filter(definition)) {
      ids.add(id);
    }
    return value;
  });
  return ids;
}

export { imageId };
