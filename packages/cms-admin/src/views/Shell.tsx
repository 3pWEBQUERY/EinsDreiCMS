import type { AuthUser } from "@einsdrei/cms";
import { FileText, Layers, X } from "lucide-react";
import type { ReactNode } from "react";
import { LogoutButton } from "../client/LogoutButton.js";
import { PanelToggle } from "../client/PanelToggle.js";
import type { AdminContext } from "../context.js";

export interface PanelEntry {
  href: string;
  label: string;
  count?: number;
  current: boolean;
}

export interface PanelSection {
  title: string;
  entries: PanelEntry[];
}

interface ShellProps {
  ctx: AdminContext;
  user: AuthUser;
  /** Aktiver Hauptbereich; weitere Bereiche (Benutzer) folgen mit ihren Ansichten. */
  area: "content" | "users";
  panelTitle: string;
  sections: PanelSection[];
  children: ReactNode;
}

type Area = ShellProps["area"];

function areaCurrent(active: Area, area: Area): "page" | undefined {
  return active === area ? "page" : undefined;
}

function initials(user: AuthUser): string {
  const source = user.name ?? user.email;
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

/** Rahmen des Verwaltungsbereichs: Kopfleiste, Icon-Leiste, Seitenpanel, Arbeitsfläche. */
export function Shell({ ctx, user, area, panelTitle, sections, children }: ShellProps) {
  const panelId = "ed-panel";
  return (
    <div className="ed-app" data-panel="auto">
      <a className="ed-skip-link" href="#ed-main">
        Zum Inhalt springen
      </a>
      <header className="ed-header">
        <span className="ed-header__project">{ctx.siteName}</span>
        <nav aria-label="Hauptbereiche">
          <ul className="ed-nav">
            <li>
              <a className="ed-nav__link" href={`${ctx.basePath}/inhalte`} aria-current={areaCurrent(area, "content")}>
                <FileText className="ed-icon" aria-hidden />
                <span className="ed-nav__label">Inhalte</span>
              </a>
            </li>
          </ul>
        </nav>
        <div className="ed-header__end">
          <span className="ed-user">
            <span className="ed-avatar" aria-hidden>
              {initials(user)}
            </span>
            <span className="ed-user__name">{user.name ?? user.email}</span>
          </span>
          <LogoutButton apiPath={ctx.apiPath} loginPath={`${ctx.basePath}/anmelden`} />
        </div>
      </header>
      <div className="ed-rail">
        <PanelToggle label={panelTitle} controls={panelId}>
          <Layers className="ed-icon" aria-hidden />
        </PanelToggle>
      </div>
      <nav className="ed-panel" id={panelId} aria-label={panelTitle}>
        <div className="ed-panel__head">
          <h2 className="ed-panel__title">{panelTitle}</h2>
          <PanelToggleClose controls={panelId} />
        </div>
        {sections.map((section) => (
          <div key={section.title}>
            <h3 className="ed-section-title">{section.title}</h3>
            <ul className="ed-panel__list">
              {section.entries.map((entry) => (
                <li key={entry.href}>
                  <a className="ed-panel__item" href={entry.href} aria-current={entry.current ? "page" : undefined}>
                    <span>{entry.label}</span>
                    {entry.count === undefined ? null : (
                      <span className="ed-panel__count">
                        {entry.count}
                        <span className="ed-sr-only"> Einträge</span>
                      </span>
                    )}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <main className="ed-main" id="ed-main" tabIndex={-1}>
        <div className="ed-main__inner">{children}</div>
      </main>
    </div>
  );
}

function PanelToggleClose({ controls }: { controls: string }) {
  return (
    <PanelToggle label="Panel schliessen" controls={controls} variant="close">
      <X className="ed-icon" aria-hidden />
    </PanelToggle>
  );
}
