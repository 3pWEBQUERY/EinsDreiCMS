import "@fontsource-variable/inter";
import "./site.css";
import { siteSettings, socialNetworkLabel, type MediaRef } from "@einsdrei/cms";
import { EditorMount } from "@einsdrei/cms-editor";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { cache } from "react";
import { cms } from "../../src/cms";
import { getEditor } from "../../src/site";

/** Einstellungen der Website (Verwaltung → Einstellungen), einmal pro Anfrage. */
const getSettings = cache(() => siteSettings(cms.as(null)));

function variant(image: MediaRef, width: number): string {
  const webp = image.sources.filter((source) => source.format === "webp");
  return (webp.find((source) => source.width >= width) ?? webp.at(-1))?.url ?? image.url;
}

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSettings();
  const name = settings.brand.siteName ?? "{{NAME}}";
  const { favicon } = settings.brand;
  const share = settings.seo.shareImage;
  return {
    metadataBase: new URL(process.env.PUBLIC_URL ?? "http://localhost:3000"),
    title: { default: name, template: `%s – ${settings.seo.titleSuffix ?? name}` },
    ...(settings.seo.description ? { description: settings.seo.description } : {}),
    ...(settings.seo.noIndex ? { robots: { index: false, follow: false } } : {}),
    ...(favicon ? { icons: { icon: [{ url: variant(favicon, 64) }], apple: [{ url: variant(favicon, 180) }] } } : {}),
    openGraph: { siteName: name, ...(share ? { images: [{ url: variant(share, 1200), alt: share.alt }] } : {}) },
  };
}

const HEX = /^#[0-9a-fA-F]{6}$/;

export default async function SiteLayout({ children }: { children: ReactNode }) {
  const [editor, settings] = await Promise.all([getEditor(), getSettings()]);
  const name = settings.brand.siteName ?? "{{NAME}}";
  const { logoLight, logoDark } = settings.brand;
  const { accentLight, accentDark } = settings.colors;
  // Akzentfarben sind im Kern auf Kontrast geprüft; hier nur noch als Hex-Wert übernommen.
  const accent = [
    accentLight && HEX.test(accentLight) ? `:root{--accent:${accentLight};--focus:${accentLight}}` : "",
    accentDark && HEX.test(accentDark) ? `@media (prefers-color-scheme: dark){:root{--accent:${accentDark};--focus:${accentDark}}}` : "",
  ].join("");
  return (
    <html lang="de-CH">
      <head>{accent ? <style dangerouslySetInnerHTML={{ __html: accent }} /> : null}</head>
      <body>
        <a className="skip" href="#inhalt">
          Zum Inhalt
        </a>
        <header className="header">
          <a className="logo" href="/" aria-label={`${name} – Startseite`}>
            {logoLight ?? logoDark ? (
              <picture>
                {logoDark ? <source media="(prefers-color-scheme: dark)" srcSet={variant(logoDark, 640)} /> : null}
                <img className="logo__image" src={variant((logoLight ?? logoDark) as MediaRef, 640)} alt="" />
              </picture>
            ) : (
              name
            )}
          </a>
          <nav aria-label="Hauptnavigation">
            <a href="/blog">Blog</a>
          </nav>
        </header>
        <main id="inhalt" tabIndex={-1}>
          {children}
        </main>
        {settings.social.length > 0 ? (
          <footer className="footer">
            <ul aria-label="Social Media">
              {settings.social.map((entry) => (
                <li key={entry.id}>
                  <a href={entry.url} rel="me noopener">
                    {entry.label ?? socialNetworkLabel(entry.network)}
                  </a>
                </li>
              ))}
            </ul>
          </footer>
        ) : null}
        {editor ? <EditorMount cms={cms} user={editor} /> : null}
      </body>
    </html>
  );
}
