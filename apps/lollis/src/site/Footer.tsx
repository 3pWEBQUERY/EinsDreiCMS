import { socialNetworkLabel } from "@einsdrei/cms";
import type { Marker } from "@einsdrei/cms-editor";
import { localePath, type Locale } from "../../einsdrei.config";
import { siteName, telHref, type Settings, type Site } from "./data";
import { Logo } from "./Header";
import { localizeHref, type Translate } from "./i18n";

export function OpeningHours({ hours, suffix }: { hours: Site["company"]["openingHours"]; suffix: string }) {
  return (
    <dl className="l-hours">
      {hours.map((row) => (
        <div className="l-hours__row" key={row.id}>
          <dt>{row.days}</dt>
          <dd>{`${row.from ?? ""} – ${row.until ?? ""}${suffix ? ` ${suffix}` : ""}`}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Address({ company }: { company: Site["company"] }) {
  return (
    <address className="l-address">
      {company.name}
      <br />
      {company.street}
      <br />
      {`${company.postalCode ?? ""} ${company.city ?? ""}`}
      {company.country ? (
        <>
          <br />
          {company.country}
        </>
      ) : null}
    </address>
  );
}

export function Footer({ site, settings, mark, locale, t }: { site: Site; settings: Settings; mark: Marker; locale: Locale; t: Translate }) {
  const { company, navigation } = site;
  return (
    <footer className="l-footer">
      <div className="l-footer__inner" {...mark.entry({ global: "company" }, { label: "Firmendaten" })}>
        <div className="l-footer__brand">
          <a className="l-logo" href={localePath(locale, "/")} aria-label={`${siteName(settings, site)} – ${t("home")}`}>
            <Logo settings={settings} name={siteName(settings, site)} />
          </a>
          <Address company={company} />
        </div>
        <section aria-labelledby="l-footer-hours">
          <h2 className="l-label" id="l-footer-hours">
            {t("openingHours")}
          </h2>
          <OpeningHours hours={company.openingHours} suffix={t("hoursSuffix")} />
        </section>
        <section aria-labelledby="l-footer-contact">
          <h2 className="l-label" id="l-footer-contact">
            {t("contact")}
          </h2>
          <ul className="l-footer__list">
            {company.phone ? (
              <li>
                <a href={telHref(company.phone)}>{company.phone}</a>
                {company.phoneNote ? <span className="l-muted">{` · ${company.phoneNote}`}</span> : null}
              </li>
            ) : null}
            {company.email ? (
              <li>
                <a href={`mailto:${company.email}`}>{company.email}</a>
              </li>
            ) : null}
          </ul>
        </section>
        {settings.social.length > 0 ? (
          <section aria-labelledby="l-footer-social">
            <h2 className="l-label" id="l-footer-social">
              {t("socialMedia")}
            </h2>
            <ul className="l-footer__list">
              {settings.social.map((entry) => (
                <li key={entry.id}>
                  <a href={entry.url} rel="me noopener">
                    {entry.label ?? socialNetworkLabel(entry.network)}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <nav aria-label={t("moreNav")}>
          <ul className="l-footer__list">
            {navigation.footer.map((item) => (
              <li key={item.id}>
                <a href={localizeHref(item.href ?? "/", locale)}>{item.label}</a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </footer>
  );
}
