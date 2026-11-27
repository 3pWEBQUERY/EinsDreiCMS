/**
 * Sprachen der Oberfläche für Bearbeitende (Verwaltung, Live-Editor). Unabhängig von den Sprachen
 * der Inhalte eines Projekts.
 */
export const UI_LOCALES = ["de", "en"] as const;
export type UiLocale = (typeof UI_LOCALES)[number];
export const DEFAULT_UI_LOCALE: UiLocale = "de";

export function isUiLocale(value: unknown): value is UiLocale {
  return typeof value === "string" && (UI_LOCALES as readonly string[]).includes(value);
}

/**
 * Beschriftung in einer oder mehreren Oberflächensprachen, z. B. `"Titel"` oder `{ de: "Titel", en: "Title" }`.
 * Fehlt eine Sprache, gilt Deutsch.
 */
export type LocalizedText = string | { readonly de: string; readonly en?: string };

/** Beschriftung in der gewünschten Sprache (Rückfall Deutsch). */
export function localizedText(value: LocalizedText, locale: UiLocale): string;
export function localizedText(value: LocalizedText | undefined, locale: UiLocale): string | undefined;
export function localizedText(value: LocalizedText | undefined, locale: UiLocale): string | undefined {
  if (value === undefined || typeof value === "string") {
    return value;
  }
  return (locale === "en" ? value.en : undefined) ?? value.de;
}

/** Oberflächensprache aus `Accept-Language` (vor der Anmeldung): Englisch, wenn bevorzugt, sonst Deutsch. */
export function uiLocaleFromHeader(header: string | null | undefined): UiLocale {
  if (!header) {
    return DEFAULT_UI_LOCALE;
  }
  const ranked = header
    .split(",")
    .map((part) => {
      const [tag = "", ...params] = part.trim().toLowerCase().split(";");
      const quality = params.find((param) => param.trim().startsWith("q="));
      return { language: tag.split("-")[0] ?? "", q: quality ? Number(quality.trim().slice(2)) || 0 : 1 };
    })
    .filter((entry) => entry.language)
    .sort((a, b) => b.q - a.q);
  for (const entry of ranked) {
    if (isUiLocale(entry.language)) {
      return entry.language;
    }
  }
  return DEFAULT_UI_LOCALE;
}
