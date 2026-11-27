/**
 * Inhaltsmodell ohne Funktionen (Rechte, Block-Umwandlungen) – so lässt es sich an
 * Client-Komponenten wie den Live-Editor weitergeben.
 */
import { DEFAULT_UI_LOCALE, localizedText, type LocalizedText, type UiLocale } from "../i18n/ui.js";
import { titleFieldOf, type CmsConfig } from "./define.js";
import type { Fields } from "./fields.js";

/** Zweisprachige Beschriftung (nicht etwa ein Feld, das «label» heisst, z. B. in einer Gruppe). */
function isLabel(value: unknown): value is LocalizedText {
  return typeof value === "object" && value !== null && !("type" in value) && typeof (value as { de?: unknown }).de === "string";
}

function strip(value: unknown, locale: UiLocale): unknown {
  if (typeof value === "function") {
    return undefined;
  }
  if (Array.isArray(value)) {
    return value.map((entry) => strip(entry, locale));
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key, entry]) => key !== "migrations" && typeof entry !== "function")
        // Beschriftungen in der Sprache der Oberfläche als Text.
        .map(([key, entry]) => [key, key === "label" && isLabel(entry) ? localizedText(entry, locale) : strip(entry, locale)]),
    );
  }
  return value;
}

/** Felddefinitionen als reines JSON (Funktionen entfernt, Beschriftungen in der gewünschten Sprache). */
export function clientFields(fields: Fields, locale: UiLocale = DEFAULT_UI_LOCALE): Fields {
  return strip(fields, locale) as Fields;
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
export function clientSchema(config: CmsConfig, locale: UiLocale = DEFAULT_UI_LOCALE): Record<string, ClientEntitySchema> {
  const result: Record<string, ClientEntitySchema> = {};
  for (const collection of config.collections) {
    result[collection.slug] = {
      kind: "collection",
      slug: collection.slug,
      label: localizedText(collection.labels?.singular, locale) ?? collection.slug,
      drafts: collection.drafts ?? true,
      fields: clientFields(collection.fields, locale),
      titleField: titleFieldOf(collection),
    };
  }
  for (const global of config.globals) {
    result[global.slug] = {
      kind: "global",
      slug: global.slug,
      label: localizedText(global.label, locale) ?? global.slug,
      drafts: global.drafts ?? true,
      fields: clientFields(global.fields, locale),
      titleField: undefined,
    };
  }
  return result;
}
