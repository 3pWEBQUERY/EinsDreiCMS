import { DEFAULT_UI_LOCALE, uiLocaleFromHeader, type AuthUser, type UiLocale } from "@einsdrei/cms";
import { headers } from "next/headers";
import type { AnyCms } from "../context.js";
import { readSession } from "./session.js";

let registered: AnyCms | undefined;

/** `createAdmin` meldet das CMS hier an, damit `AdminDocument` (im Layout) die Sprache der Person kennt. */
export function registerAdminCms(cms: AnyCms): void {
  registered = cms;
}

/** Sprache nach `Accept-Language` (vor der Anmeldung oder ohne eigene Wahl). */
export async function browserLocale(): Promise<UiLocale> {
  return uiLocaleFromHeader((await headers()).get("accept-language"));
}

/** Angemeldet: gewählte Sprache, sonst die des Browsers. */
export async function userLocale(user: AuthUser | null | undefined): Promise<UiLocale> {
  return user?.uiLocale ?? (await browserLocale());
}

/** Sprache der aktuellen Anfrage; ohne lesbare Sitzung die des Browsers, im Zweifel Deutsch. */
export async function requestLocale(cms: AnyCms | undefined = registered): Promise<UiLocale> {
  try {
    const session = cms ? await readSession(cms) : null;
    return await userLocale(session?.user);
  } catch {
    return DEFAULT_UI_LOCALE;
  }
}
