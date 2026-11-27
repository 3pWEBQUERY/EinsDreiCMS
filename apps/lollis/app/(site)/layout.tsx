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
import { getEditor, getMarker, getSite } from "../../src/site/data";
import { WeekPlan } from "../../src/site/WeekPlan";
import { Footer } from "../../src/site/Footer";
import { CallBar, Header } from "../../src/site/Header";
import { Reveal } from "../../src/site/Reveal";
import { THEME_SCRIPT } from "../../src/site/ThemeToggle";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.PUBLIC_URL ?? "http://localhost:3000"),
  title: { default: "Lollis – Bad Zurzach", template: "%s – Lollis" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#121013" },
    { media: "(prefers-color-scheme: light)", color: "#faf6f2" },
  ],
};

export default async function SiteLayout({ children }: { children: ReactNode }) {
  const [site, jar, editor, mark] = await Promise.all([getSite(), cookies(), getEditor(), getMarker()]);
  // Bearbeitende sind volljährig angemeldet: kein Altershinweis.
  const confirmed = editor !== null || jar.get(AGE_COOKIE)?.value === "1";
  return (
    <html lang="de-CH" suppressHydrationWarning>
      <head>
        {/* Thema vor dem ersten Zeichnen setzen: gespeicherte Wahl, sonst Geräteeinstellung, sonst Dunkel. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="l-body">
        <div data-gate-content className={confirmed ? undefined : "l-gated"} inert={!confirmed}>
          <a className="l-skip" href="#inhalt">
            Zum Inhalt
          </a>
          <Header site={site} mark={mark} />
          <main id="inhalt" tabIndex={-1} className="l-main">
            {children}
          </main>
          <Footer site={site} mark={mark} />
          <CallBar site={site} />
        </div>
        {confirmed ? null : <AgeGate site={site} />}
        <Reveal />
        {/* Nur für angemeldete Bearbeitende: Besucher erhalten keinen Editor-Code. */}
        {editor ? <EditorMount cms={cms} user={editor} tools={[{ id: "wochenplan", label: "Wochenplan", panel: <WeekPlan /> }]} /> : null}
      </body>
    </html>
  );
}
