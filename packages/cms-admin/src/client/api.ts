"use client";

import { ADMIN_DEFAULT_LOCALE, adminI18n, type AdminTranslator, type UiLocale } from "../i18n.js";

export interface FieldIssue {
  path: string;
  message: string;
}

export type ApiResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; message: string; issues: FieldIssue[]; /** Fehlercode der Schnittstelle, z. B. `validation`. */ code: string | undefined };

/** Kopfzeile, mit der die Schnittstelle Meldungen in der Sprache der Oberfläche liefert. */
export const LOCALE_HEADER = "x-einsdrei-locale";

let requestLocale: UiLocale | undefined;

/**
 * Sprache für Anfragen und Rückfall-Meldungen. `AdminI18nProvider` setzt sie; ohne Provider wird keine
 * Sprache mitgeschickt (die Schnittstelle nimmt dann die Einstellung der Person bzw. den Browser).
 */
export function setRequestLocale(locale: UiLocale | undefined): void {
  requestLocale = locale;
}

/** Kopfzeilen mit der Sprache der Oberfläche (für eigene `fetch`-Aufrufe, z. B. Hochladen). */
export function localeHeaders(): Record<string, string> {
  return requestLocale ? { [LOCALE_HEADER]: requestLocale } : {};
}

/** Übersetzer in der Sprache der Anfragen (für Meldungen ausserhalb von Komponenten). */
export function requestT(): AdminTranslator {
  return adminI18n(requestLocale ?? ADMIN_DEFAULT_LOCALE).t;
}

/** JSON-Anfrage an die REST-Schnittstelle. Fehler kommen als Meldung plus Fehler pro Feld zurück. */
export async function apiRequest<T>(url: string, method: string, body?: unknown): Promise<ApiResult<T>> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      credentials: "same-origin",
      headers: { ...localeHeaders(), ...(body === undefined ? {} : { "content-type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    return { ok: false, status: 0, message: requestT()("api.offline"), issues: [], code: undefined };
  }
  const text = await response.text();
  const parsed: unknown = text ? JSON.parse(text) : null;
  if (response.ok) {
    return { ok: true, status: response.status, data: parsed as T };
  }
  const error = (parsed as { error?: { code?: string; message?: string; issues?: FieldIssue[] } } | null)?.error;
  const retry = response.headers.get("retry-after");
  const translate = requestT();
  const message =
    response.status === 429 && retry
      ? translate("api.retryIn", { message: error?.message ?? translate("api.tooMany"), wait: formatWait(Number(retry)) })
      : (error?.message ?? translate("api.unexpected"));
  return { ok: false, status: response.status, message, issues: error?.issues ?? [], code: error?.code };
}

function formatWait(seconds: number): string {
  if (seconds < 90) {
    return requestT()("api.seconds", { n: seconds });
  }
  return requestT()("api.minutes", { n: Math.ceil(seconds / 60) });
}

export function issueFor(issues: readonly FieldIssue[], path: string): string | undefined {
  return issues.find((issue) => issue.path === path)?.message;
}
