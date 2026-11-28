import { ADMIN_ROLE, SITE_SETTINGS, type AuthUser } from "@einsdrei/cms";
import { Boxes, FileText, History, ImageIcon, Layers, Settings, Users, X } from "lucide-react";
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
  /** Aktiver Hauptbereich. */
  area: "content" | "media" | "schema" | "settings" | "audit" | "users" | "account";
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
  const { t } = ctx.i18n;
  const panelId = "ed-panel";
  return (
    <div className="ed-app" data-panel="auto">
      <a className="ed-skip-link" href="#ed-main">
        {t("shell.skip")}
      </a>
      <header className="ed-header">
        <span className="ed-header__project">{ctx.siteName}</span>
        <nav aria-label={t("shell.mainNav")}>
          <ul className="ed-nav">
            <li>
              <a className="ed-nav__link" href={`${ctx.basePath}/inhalte`} aria-current={areaCurrent(area, "content")}>
                <FileText className="ed-icon" aria-hidden />
                <span className="ed-nav__label">{t("shell.content")}</span>
              </a>
            </li>
            {ctx.cms.mediaPermissions(user).read ? (
              <li>
                <a className="ed-nav__link" href={`${ctx.basePath}/medien`} aria-current={areaCurrent(area, "media")}>
                  <ImageIcon className="ed-icon" aria-hidden />
                  <span className="ed-nav__label">{t("shell.media")}</span>
                </a>
              </li>
            ) : null}
            {ctx.cms.schema.canManage(user) ? (
              <li>
                <a className="ed-nav__link" href={`${ctx.basePath}/inhaltsmodell`} aria-current={areaCurrent(area, "schema")}>
                  <Boxes className="ed-icon" aria-hidden />
                  <span className="ed-nav__label">{t("schema.title")}</span>
                </a>
              </li>
            ) : null}
            {ctx.cms.config.siteSettings && ctx.cms.permissions(user)[SITE_SETTINGS]?.update === true ? (
              <li>
                <a className="ed-nav__link" href={`${ctx.basePath}/einstellungen`} aria-current={areaCurrent(area, "settings")}>
                  <Settings className="ed-icon" aria-hidden />
                  <span className="ed-nav__label">{t("settings.title")}</span>
                </a>
              </li>
            ) : null}
            {user.role === ADMIN_ROLE ? (
              <li>
                <a className="ed-nav__link" href={`${ctx.basePath}/aenderungen`} aria-current={areaCurrent(area, "audit")}>
                  <History className="ed-icon" aria-hidden />
                  <span className="ed-nav__label">{t("audit.title")}</span>
                </a>
              </li>
            ) : null}
            {user.role === ADMIN_ROLE ? (
              <li>
                <a className="ed-nav__link" href={`${ctx.basePath}/benutzer`} aria-current={areaCurrent(area, "users")}>
                  <Users className="ed-icon" aria-hidden />
                  <span className="ed-nav__label">{t("shell.users")}</span>
                </a>
              </li>
            ) : null}
          </ul>
        </nav>
        <div className="ed-header__end">
          <a className="ed-user" href={`${ctx.basePath}/konto`} aria-current={areaCurrent(area, "account")} title={t("shell.account")}>
            <span className="ed-avatar" aria-hidden>
              {initials(user)}
            </span>
            <span className="ed-user__name">{user.name ?? user.email}</span>
            <span className="ed-sr-only">{`, ${t("shell.account")}`}</span>
          </a>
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
          <PanelToggleClose controls={panelId} label={t("shell.closePanel")} />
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
                        <span className="ed-sr-only">{` ${t("shell.entries")}`}</span>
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

function PanelToggleClose({ controls, label }: { controls: string; label: string }) {
  return (
    <PanelToggle label={label} controls={controls} variant="close">
      <X className="ed-icon" aria-hidden />
    </PanelToggle>
  );
}
