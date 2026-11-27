import type { ReactNode } from "react";

/** Schmale Karte auf schwarzem Grund für Anmeldung, Einladung und Passwort. */
export function AuthCard({ siteName, title, text, children }: { siteName: string; title: string; text?: string | undefined; children: ReactNode }) {
  return (
    <main className="ed-auth">
      <div className="ed-auth__card">
        <div>
          <p className="ed-auth__project">{siteName}</p>
          <h1 className="ed-auth__title">{title}</h1>
        </div>
        {text ? <p className="ed-auth__text">{text}</p> : null}
        {children}
      </div>
    </main>
  );
}
