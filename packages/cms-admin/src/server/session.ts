import { SESSION_COOKIE, type AuthenticatedSession } from "@einsdrei/cms";
import { cookies } from "next/headers";
import { cache } from "react";
import type { AnyCms } from "../context.js";

/**
 * Sitzung aus dem Cookie – dieselbe Prüfung wie in der REST-Schnittstelle. Pro Anfrage nur einmal
 * (Layout, Seite und Seitentitel fragen alle danach).
 */
export const readSession = cache(async (cms: AnyCms): Promise<AuthenticatedSession | null> => {
  const store = await cookies();
  return cms.auth.authenticateSession(store.get(SESSION_COOKIE)?.value);
});

/** Nur interne Ziele innerhalb des Verwaltungsbereichs (kein offener Redirect). */
export function safeNext(value: unknown, basePath: string): string {
  if (typeof value === "string" && value.startsWith(`${basePath}/`) && !value.startsWith("//") && !value.includes("\\")) {
    return value;
  }
  return basePath;
}
