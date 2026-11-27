"use client";

export interface FieldIssue {
  path: string;
  message: string;
}

export type ApiResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; message: string; issues: FieldIssue[] };

/** JSON-Anfrage an die REST-Schnittstelle. Fehler kommen als Meldung plus Fehler pro Feld zurück. */
export async function apiRequest<T>(url: string, method: string, body?: unknown): Promise<ApiResult<T>> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? {} : { "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    return { ok: false, status: 0, message: "Keine Verbindung. Bitte Netzwerk prüfen und erneut versuchen.", issues: [] };
  }
  const text = await response.text();
  const parsed: unknown = text ? JSON.parse(text) : null;
  if (response.ok) {
    return { ok: true, status: response.status, data: parsed as T };
  }
  const error = (parsed as { error?: { message?: string; issues?: FieldIssue[] } } | null)?.error;
  const retry = response.headers.get("retry-after");
  const message =
    response.status === 429 && retry
      ? `${error?.message ?? "Zu viele Versuche."} Erneut möglich in ${formatWait(Number(retry))}.`
      : (error?.message ?? "Unerwarteter Fehler. Bitte erneut versuchen.");
  return { ok: false, status: response.status, message, issues: error?.issues ?? [] };
}

function formatWait(seconds: number): string {
  if (seconds < 90) {
    return `${String(seconds)} Sekunden`;
  }
  return `${String(Math.ceil(seconds / 60))} Minuten`;
}

export function issueFor(issues: readonly FieldIssue[], path: string): string | undefined {
  return issues.find((issue) => issue.path === path)?.message;
}
