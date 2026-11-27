import "@fontsource-variable/inter";
import "./site.css";
import { EditorMount } from "@einsdrei/cms-editor";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { cms } from "../../src/cms";
import { getEditor } from "../../src/site";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.PUBLIC_URL ?? "http://localhost:3000"),
  title: { default: "Beispiel", template: "%s – Beispiel" },
};

export default async function SiteLayout({ children }: { children: ReactNode }) {
  const editor = await getEditor();
  return (
    <html lang="de-CH">
      <body>
        <a className="skip" href="#inhalt">
          Zum Inhalt
        </a>
        <header className="header">
          <a className="logo" href="/">
            {"Beispiel"}
          </a>
          <nav aria-label="Hauptnavigation">
            <a href="/blog">Blog</a>
          </nav>
        </header>
        <main id="inhalt" tabIndex={-1}>
          {children}
        </main>
        {editor ? <EditorMount cms={cms} user={editor} /> : null}
      </body>
    </html>
  );
}
