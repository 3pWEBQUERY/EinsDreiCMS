import { NextResponse, type NextRequest } from "next/server";

/** Kopfzeilen, mit denen die Seiten Sprache und Pfad ohne Präfix erfahren (werden hier immer gesetzt). */
const LOCALE_HEADER = "x-lollis-locale";
const PATH_HEADER = "x-lollis-path";
/** Sprachen mit Präfix; Deutsch steht ohne (/preise statt /de/preise). */
const PREFIXED = new Set(["en", "fr", "it"]);

/**
 * Sprachadressen: /fr/preise wird intern zu /preise mit Sprache «fr». /de/… leitet dauerhaft auf
 * die Adresse ohne Präfix weiter, damit es pro Inhalt und Sprache genau eine Adresse gibt.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const [, first = "", ...rest] = pathname.split("/");
  const headers = new Headers(request.headers);
  if (first === "de") {
    const url = request.nextUrl.clone();
    url.pathname = `/${rest.join("/")}`;
    url.search = search;
    return NextResponse.redirect(url, 308);
  }
  if (PREFIXED.has(first)) {
    const url = request.nextUrl.clone();
    url.pathname = `/${rest.join("/")}`;
    headers.set(LOCALE_HEADER, first);
    headers.set(PATH_HEADER, url.pathname);
    return NextResponse.rewrite(url, { request: { headers } });
  }
  headers.set(LOCALE_HEADER, "de");
  headers.set(PATH_HEADER, pathname);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  // Nicht für Verwaltung, Schnittstelle, Bilder, Next.js-Dateien und Dateien mit Endung (robots.txt, sitemap.xml …).
  matcher: ["/((?!api/|admin|_next/|altersbestaetigung|.*\\.[a-z0-9]+$).*)"],
};
