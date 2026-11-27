import type { Metadata } from "next";
import { DEFAULT_LOCALE, LOCALES, localePath, type Locale } from "../../einsdrei.config";
import { REGION } from "./i18n";

/**
 * Kanonische Adresse und hreflang-Angaben. Nur übersetzte Sprachen erscheinen als Alternative;
 * eine noch nicht übersetzte Sprachfassung (Inhalt auf Deutsch) verweist kanonisch auf die deutsche Seite.
 * `x-default` ist die deutsche Fassung.
 */
export function alternates(path: string, locale: Locale, translations: readonly Locale[] | "all"): NonNullable<Metadata["alternates"]> {
  const available = translations === "all" ? LOCALES.map((option) => option.code) : translations;
  const languages: Record<string, string> = {};
  for (const code of available) {
    languages[REGION[code].lang] = localePath(code, path);
  }
  languages["x-default"] = localePath(DEFAULT_LOCALE, path);
  return {
    canonical: localePath(available.includes(locale) ? locale : DEFAULT_LOCALE, path),
    languages,
  };
}
