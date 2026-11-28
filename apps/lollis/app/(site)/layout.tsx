import "@fontsource-variable/inter";
import "@fontsource-variable/fraunces/opsz.css";
import "./tokens.css";
import "./site.css";
import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { AGE_COOKIE, AgeGate } from "../../src/site/AgeGate";
import { EditorMount } from "@einsdrei/cms-editor";
import { cms } from "../../src/cms";
import { getCompanyForSearch, getEditor, getLocale, getMarker, getPath, getSettings, getSite, getStaffLocale, getT, imageVariant, siteName, type Settings } from "../../src/site/data";
import { staffText } from "../../src/site/staff-i18n";
import { StructuredData } from "../../src/site/StructuredData";
import { localePath } from "../../einsdrei.config";
import { REGION } from "../../src/site/i18n";
import { WeekPlan } from "../../src/site/WeekPlan";
import { Footer } from "../../src/site/Footer";
import { CallBar, Header } from "../../src/site/Header";
import { Reveal } from "../../src/site/Reveal";
import { THEME_SCRIPT } from "../../src/site/ThemeToggle";

/** Titel, Beschreibung, Favicon, Vorschaubild und Sperre für Suchmaschinen aus Verwaltung → Einstellungen. */
export async function generateMetadata(): Promise<Metadata> {
  const [settings, site] = await Promise.all([getSettings(), getSite()]);
  const name = siteName(settings, site);
  const { favicon, siteName: configuredName } = settings.brand;
  const share = settings.seo.shareImage;
  return {
    metadataBase: new URL(process.env.PUBLIC_URL ?? "http://localhost:3000"),
    title: configuredName ? { default: name, template: `%s – ${settings.seo.titleSuffix ?? name}` } : { default: "Lollis – Bad Zurzach", template: `%s – ${settings.seo.titleSuffix ?? "Lollis"}` },
    ...(settings.seo.description ? { description: settings.seo.description } : {}),
    ...(settings.seo.noIndex ? { robots: { index: false, follow: false } } : {}),
    ...(favicon ? { icons: { icon: [{ url: imageVariant(favicon, 64), type: "image/webp" }], apple: [{ url: imageVariant(favicon, 180) }] } } : {}),
    openGraph: { siteName: name, ...(share ? { images: [{ url: imageVariant(share, 1200), alt: share.alt }] } : {}) },
  };
}

const HEX = /^#[0-9a-fA-F]{6}$/;

/** Akzentfarben aus den Einstellungen als CSS-Variablen (vom Kern auf Kontrast geprüft). */
function accentStyle(settings: Settings): string | null {
  const light = settings.colors.accentLight && HEX.test(settings.colors.accentLight) ? settings.colors.accentLight : null;
  const dark = settings.colors.accentDark && HEX.test(settings.colors.accentDark) ? settings.colors.accentDark : null;
  const rules: string[] = [];
  const lightVars = light ? `--accent:${light};--accent-hover:color-mix(in oklab, ${light} 85%, black);` : "";
  const darkVars = dark ? `--accent:${dark};--accent-hover:color-mix(in oklab, ${dark} 85%, white);` : "";
  if (lightVars) {
    rules.push(`:root[data-theme="light"]{${lightVars}}`, `@media (prefers-color-scheme: light){:root:not([data-theme]){${lightVars}}}`);
  }
  if (darkVars) {
    rules.push(`:root[data-theme="dark"]{${darkVars}}`, `@media not (prefers-color-scheme: light){:root:not([data-theme]){${darkVars}}}`);
  }
  return rules.length > 0 ? rules.join("") : null;
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#121013" },
    { media: "(prefers-color-scheme: light)", color: "#faf6f2" },
  ],
};

export default async function SiteLayout({ children }: { children: ReactNode }) {
  const [settings, site, jar, editor, mark, locale, t, path, company] = await Promise.all([
    getSettings(),
    getSite(),
    cookies(),
    getEditor(),
    getMarker(),
    getLocale(),
    getT(),
    getPath(),
    getCompanyForSearch(),
  ]);
  const staffLocale = await getStaffLocale();
  const base = (process.env.PUBLIC_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  // Bearbeitende sind volljährig angemeldet: kein Altershinweis.
  const confirmed = editor !== null || jar.get(AGE_COOKIE)?.value === "1";
  const accent = accentStyle(settings);
  return (
    <html lang={REGION[locale].lang} suppressHydrationWarning>
      <head>
        {/* Thema vor dem ersten Zeichnen setzen: gespeicherte Wahl, sonst Geräteeinstellung, sonst Dunkel. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        {accent ? <style dangerouslySetInnerHTML={{ __html: accent }} /> : null}
      </head>
      <body className="l-body">
        <div data-gate-content className={confirmed ? undefined : "l-gated"} inert={!confirmed}>
          <a className="l-skip" href="#inhalt">
            {t("skipToContent")}
          </a>
          <Header site={site} settings={settings} mark={mark} locale={locale} t={t} path={path} />
          <main id="inhalt" tabIndex={-1} className="l-main">
            {children}
          </main>
          <Footer site={site} settings={settings} mark={mark} locale={locale} t={t} />
          <CallBar site={site} t={t} />
        </div>
        {confirmed ? null : <AgeGate site={site} t={t} />}
        <StructuredData company={company} url={`${base}${localePath(locale, "/")}`} />
        <Reveal />
        {/* Nur für angemeldete Bearbeitende: Besucher erhalten keinen Editor-Code. */}
        {editor ? (
          <EditorMount cms={cms} user={editor} locale={locale} tools={[{ id: "wochenplan", label: staffText("Wochenplan", staffLocale), panel: <WeekPlan locale={staffLocale} /> }]} />
        ) : null}
      </body>
    </html>
  );
}
