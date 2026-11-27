import type { ReactNode } from "react";
import { DEFAULT_LOCALE, type Locale } from "../../einsdrei.config";
import { REGION, translator } from "./i18n";

/**
 * Inhalt einer Seite, die in dieser Sprache noch nicht übersetzt ist: erscheint auf Deutsch, als solcher
 * ausgezeichnet (`lang`), mit einem kurzen Hinweis in der Sprache der Seite.
 */
export function Untranslated({ locale, translations, children }: { locale: Locale; translations: readonly Locale[]; children: ReactNode }) {
  if (translations.includes(locale)) {
    return <>{children}</>;
  }
  return (
    <div lang={REGION[DEFAULT_LOCALE].lang}>
      <p className="l-translation-note" lang={REGION[locale].lang}>
        {translator(locale)("notTranslated")}
      </p>
      {children}
    </div>
  );
}
