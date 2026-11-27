"use client";

import { createContext, use, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { ADMIN_DEFAULT_LOCALE, adminI18n, isAdminLocale, type AdminI18n, type AdminTranslator, type UiLocale } from "../i18n.js";
import { setRequestLocale } from "./api.js";

const AdminI18nContext = createContext<AdminI18n | null>(null);

interface ProviderProps {
  locale: UiLocale;
  /** Setzt `<html lang>` passend zur Sprache (nur im Verwaltungsbereich, nicht auf der öffentlichen Seite). */
  documentLang?: boolean;
  children: ReactNode;
}

/**
 * Sprache der Verwaltung für alle Client-Komponenten darunter (Texte, Datum, Zahlen). Anfragen über
 * `apiRequest` schicken die Sprache mit, damit die Schnittstelle ihre Meldungen passend liefert.
 */
export function AdminI18nProvider({ locale, documentLang = false, children }: ProviderProps) {
  // Schon beim Rendern setzen: Effekte der Kinder (z. B. erstes Laden) laufen vor den eigenen.
  setRequestLocale(locale);
  const value = adminI18n(locale);
  useEffect(() => {
    setRequestLocale(locale);
    if (documentLang) {
      document.documentElement.lang = adminI18n(locale).htmlLang;
    }
  }, [locale, documentLang]);
  return <AdminI18nContext value={value}>{children}</AdminI18nContext>;
}

/** Übersetzer und Formatierung der aktuellen Sprache; ohne Provider Deutsch. */
export function useAdminI18n(): AdminI18n {
  return use(AdminI18nContext) ?? adminI18n(ADMIN_DEFAULT_LOCALE);
}

/** Nur der Übersetzer: `const t = useAdminT(); t("common.save")`. */
export function useAdminT(): AdminTranslator {
  return useAdminI18n().t;
}

function subscribeNever(): () => void {
  return () => undefined;
}

function documentLocale(): UiLocale {
  const lang = document.documentElement.lang.slice(0, 2).toLowerCase();
  return isAdminLocale(lang) ? lang : ADMIN_DEFAULT_LOCALE;
}

/**
 * Wie `useAdminI18n`, aber ohne Provider aus `<html lang>` (z. B. die Fehlerseite, die Next.js
 * ausserhalb der Seite und damit ausserhalb des Providers zeigt).
 */
export function useAdminI18nOrDocument(): AdminI18n {
  const provided = use(AdminI18nContext);
  const fromDocument = useSyncExternalStore(subscribeNever, documentLocale, () => ADMIN_DEFAULT_LOCALE);
  return provided ?? adminI18n(fromDocument);
}
