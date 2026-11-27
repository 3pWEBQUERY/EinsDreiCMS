import type { Marker } from "@einsdrei/cms-editor";
import { telHref, type Site } from "./data";

export function OpeningHours({ hours }: { hours: Site["company"]["openingHours"] }) {
  return (
    <dl className="l-hours">
      {hours.map((row) => (
        <div className="l-hours__row" key={row.id}>
          <dt>{row.days}</dt>
          <dd>{`${row.from ?? ""} – ${row.until ?? ""} Uhr`}</dd>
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

export function Footer({ site, mark }: { site: Site; mark: Marker }) {
  const { company, navigation } = site;
  return (
    <footer className="l-footer">
      <div className="l-footer__inner" {...mark.entry({ global: "company" }, { label: "Firmendaten" })}>
        <div className="l-footer__brand">
          <a className="l-logo" href="/">
            {company.name ?? "Lollis"}
          </a>
          <Address company={company} />
        </div>
        <section aria-labelledby="l-footer-hours">
          <h2 className="l-label" id="l-footer-hours">
            Öffnungszeiten
          </h2>
          <OpeningHours hours={company.openingHours} />
        </section>
        <section aria-labelledby="l-footer-contact">
          <h2 className="l-label" id="l-footer-contact">
            Kontakt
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
        <nav aria-label="Weitere Seiten">
          <ul className="l-footer__list">
            {navigation.footer.map((item) => (
              <li key={item.id}>
                <a href={item.href ?? "/"}>{item.label}</a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </footer>
  );
}
