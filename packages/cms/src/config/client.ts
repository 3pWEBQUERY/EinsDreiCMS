/**
 * Inhaltsmodell ohne Funktionen (Rechte, Block-Umwandlungen) – so lässt es sich an
 * Client-Komponenten wie den Live-Editor weitergeben.
 */
import { titleFieldOf, type CmsConfig } from "./define.js";
import type { Fields } from "./fields.js";

function strip(value: unknown): unknown {
  if (typeof value === "function") {
    return undefined;
  }
  if (Array.isArray(value)) {
    return value.map(strip);
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key, entry]) => key !== "migrations" && typeof entry !== "function")
        .map(([key, entry]) => [key, strip(entry)]),
    );
  }
  return value;
}

/** Felddefinitionen als reines JSON (Block-Umwandlungen und andere Funktionen entfernt). */
export function clientFields(fields: Fields): Fields {
  return strip(fields) as Fields;
}

export interface ClientEntitySchema {
  kind: "collection" | "global";
  slug: string;
  label: string;
  drafts: boolean;
  fields: Fields;
  /** Feld, das einen Eintrag benennt (nur Inhaltstypen). */
  titleField: string | undefined;
}

/** Alle Inhaltstypen und Einzeleinträge als JSON-Schema für Client-Komponenten. */
export function clientSchema(config: CmsConfig): Record<string, ClientEntitySchema> {
  const result: Record<string, ClientEntitySchema> = {};
  for (const collection of config.collections) {
    result[collection.slug] = {
      kind: "collection",
      slug: collection.slug,
      label: collection.labels?.singular ?? collection.slug,
      drafts: collection.drafts ?? true,
      fields: clientFields(collection.fields),
      titleField: titleFieldOf(collection),
    };
  }
  for (const global of config.globals) {
    result[global.slug] = {
      kind: "global",
      slug: global.slug,
      label: global.label ?? global.slug,
      drafts: global.drafts ?? true,
      fields: clientFields(global.fields),
      titleField: undefined,
    };
  }
  return result;
}
