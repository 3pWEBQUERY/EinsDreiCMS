import { Phone } from "lucide-react";
import { MenuToggle } from "./MenuToggle";
import { NavList } from "./NavList";
import { ThemeToggle } from "./ThemeToggle";
import type { Marker } from "@einsdrei/cms-editor";
import { telHref, type Site } from "./data";

export function Header({ site, mark }: { site: Site; mark: Marker }) {
  const { company, navigation, promotions } = site;
  const navId = "l-main-nav";
  return (
    <header className="l-header">
      {promotions.notice || mark.on ? (
        <p className="l-notice" {...mark.field({ global: "promotions" }, "notice", { placeholder: "Hinweis (optional)" })}>
          {promotions.notice}
        </p>
      ) : null}
      <div className="l-header__bar">
        <a className="l-logo" href="/" aria-label={`${company.name ?? "Lollis"} – Startseite`}>
          {company.name ?? "Lollis"}
        </a>
        <nav className="l-nav" id={navId} aria-label="Hauptnavigation">
          <NavList items={navigation.main} />
        </nav>
        <div className="l-header__actions">
          <ThemeToggle />
          {company.phone ? (
            <a className="l-button l-button--primary l-header__call" href={telHref(company.phone)}>
              <Phone className="l-icon" aria-hidden />
              Anrufen
            </a>
          ) : null}
          <MenuToggle controls={navId} />
        </div>
      </div>
    </header>
  );
}

/** Feste Leiste «Anrufen» auf dem Handy. */
export function CallBar({ site }: { site: Site }) {
  const phone = site.company.phone;
  if (!phone) {
    return null;
  }
  return (
    <aside className="l-call-bar" aria-label="Anrufen">
      <a className="l-button l-button--primary l-button--block" href={telHref(phone)}>
        <Phone className="l-icon" aria-hidden />
        {`Anrufen ${phone}`}
      </a>
    </aside>
  );
}
