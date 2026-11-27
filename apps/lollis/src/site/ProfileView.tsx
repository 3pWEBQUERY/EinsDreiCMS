import type { MediaRef } from "@einsdrei/cms";
import { ArrowLeft, Phone } from "lucide-react";
import type { Metadata } from "next";
import { GalleryControls } from "./GalleryControls";
import { Picture } from "./Picture";
import { RichText } from "./RichText";
import type { Marker } from "@einsdrei/cms-editor";
import { presenceLabel, telHref, today, type Profile, type Site } from "./data";

type FullProfile = Profile;

const DAY = new Intl.DateTimeFormat("de-CH", { weekday: "short", day: "numeric", month: "long", timeZone: "UTC" });
const CHF = new Intl.NumberFormat("de-CH");

function formatDay(value: string): string {
  return DAY.format(new Date(`${value}T00:00:00Z`));
}

/** Anwesenheit in Worten, z. B. «Mo., 24. November bis So., 30. November». */
function presenceText(profile: FullProfile): string | null {
  const { from, until } = profile.presence;
  if (from && until) {
    return `${formatDay(from)} bis ${formatDay(until)}`;
  }
  if (from) {
    return `ab ${formatDay(from)}`;
  }
  return null;
}

const DETAILS: { key: keyof FullProfile["details"]; label: string; unit?: string }[] = [
  { key: "age", label: "Alter" },
  { key: "height", label: "Grösse", unit: "cm" },
  { key: "dressSize", label: "Konfektion" },
  { key: "bust", label: "Oberweite" },
  { key: "shoeSize", label: "Schuhgrösse" },
  { key: "origin", label: "Herkunft" },
  { key: "languages", label: "Sprachen" },
  { key: "tattoo", label: "Tattoo" },
  { key: "piercing", label: "Piercing" },
  { key: "smoker", label: "Raucherin" },
];

function detailValue(value: string | number | null, unit?: string): string | null {
  if (value === null || value === "") {
    return null;
  }
  if (value === "ja") {
    return "Ja";
  }
  if (value === "nein") {
    return "Nein";
  }
  return unit ? `${String(value)} ${unit}` : String(value);
}

export function profileMetadata(profile: FullProfile): Metadata {
  const title = profile.name ?? "Profil";
  const description = profile.tagline ?? `${title} bei Lollis in Bad Zurzach`;
  const image = profile.portrait?.sources.filter((source) => source.format === "webp").find((source) => source.width >= 640);
  return {
    title,
    description,
    alternates: { canonical: `/girls/${profile.slug ?? ""}` },
    openGraph: { title, description, type: "profile", locale: "de_CH", ...(image ? { images: [{ url: image.url, width: image.width, height: image.height }] } : {}) },
  };
}

export function ProfileView({ profile, site, mark }: { profile: FullProfile; site: Site; mark: Marker }) {
  const ref = { collection: "profiles", id: profile.id };
  // Hauptbild und Galerie mit ihrem Feldpfad (für den Live-Editor); Hauptbild nicht doppelt zeigen.
  const images: { image: MediaRef; path: string }[] = [
    ...(profile.portrait ? [{ image: profile.portrait, path: "portrait" }] : []),
    ...profile.gallery.flatMap((item, index) => (item.image ? [{ image: item.image, path: `gallery.${String(index)}.image` }] : [])),
  ];
  const unique = images.filter((entry, index) => images.findIndex((other) => other.image.id === entry.image.id) === index);
  const details = DETAILS.map((detail) => ({ ...detail, value: detailValue(profile.details[detail.key], detail.unit) })).filter((detail) => detail.value !== null);
  const presence = presenceText(profile);
  const upcoming = profile.presence.from !== null && profile.presence.from > today();
  const phone = site.company.phone;
  const trackId = "l-profile-gallery";
  return (
    <article className="l-profile" {...mark.entry(ref, { primary: true, label: profile.name ?? "Profil" })}>
      <a className="l-back" href={upcoming || profile.presence.announce ? "/demnaechst" : "/girls"}>
        <ArrowLeft className="l-icon l-icon--sm" aria-hidden />
        {upcoming || profile.presence.announce ? "Girls demnächst" : "Girls diese Woche"}
      </a>
      <div className="l-profile__layout">
        <div className="l-profile__media">
          <ul className="l-profile__gallery" id={trackId} tabIndex={0} aria-label={`Fotos von ${profile.name ?? ""}`}>
            {unique.map((entry, index) => (
              <li key={entry.image.id} className="l-profile__slide" {...mark.field(ref, entry.path)}>
                <Picture image={entry.image} sizes="(min-width: 960px) 560px, 100vw" className="l-profile__image" priority={index === 0} />
              </li>
            ))}
          </ul>
          <GalleryControls trackId={trackId} count={unique.length} />
        </div>
        <div className="l-profile__info">
          {presenceLabel(profile) ? <p className="l-label">{presenceLabel(profile)}</p> : null}
          <h1 className="l-profile__name" {...mark.field(ref, "name", { placeholder: "Name" })}>
            {profile.name}
          </h1>
          {profile.tagline || mark.on ? (
            <p className="l-profile__tagline" {...mark.field(ref, "tagline", { placeholder: "Kurzbeschreibung (optional)" })}>
              {profile.tagline}
            </p>
          ) : null}
          {presence ? <p className="l-profile__presence">{`Anwesend ${presence}`}</p> : null}
          {phone ? (
            <div className="l-profile__call">
              <a className="l-button l-button--primary" href={telHref(phone)}>
                <Phone className="l-icon" aria-hidden />
                {`Anrufen ${phone}`}
              </a>
              {site.company.phoneNote ? <p className="l-muted">{site.company.phoneNote}</p> : null}
            </div>
          ) : null}
          <RichText value={profile.description} mark={mark.field(ref, "description", { placeholder: "Text (optional)" })} editable={mark.on} />
          {details.length > 0 ? (
            <section aria-labelledby="l-profile-details">
              <h2 className="l-label" id="l-profile-details">
                Angaben
              </h2>
              <dl className="l-details">
                {details.map((detail) => (
                  <div key={detail.key} className="l-details__row">
                    <dt>{detail.label}</dt>
                    <dd>{detail.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}
          {profile.services.length > 0 ? (
            <section aria-labelledby="l-profile-services">
              <h2 className="l-label" id="l-profile-services">
                Service
              </h2>
              <ul className="l-tags">
                {profile.services.map((service) => (
                  <li key={service.id}>{service.name}</li>
                ))}
              </ul>
            </section>
          ) : null}
          {profile.extras.length > 0 ? (
            <section aria-labelledby="l-profile-extras">
              <h2 className="l-label" id="l-profile-extras">
                Spezialservice
              </h2>
              <table className="l-table l-table--compact">
                <caption className="l-sr-only">Spezialservice mit Aufpreis</caption>
                <thead className="l-sr-only">
                  <tr>
                    <th scope="col">Leistung</th>
                    <th scope="col">Aufpreis</th>
                  </tr>
                </thead>
                <tbody>
                  {profile.extras.map((extra) => (
                    <tr key={extra.id}>
                      <th scope="row">{extra.name}</th>
                      <td className="l-table__price">{extra.price === null ? "–" : `+ ${CHF.format(extra.price)} CHF`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ) : null}
          <a className="l-more" href="/preise">
            Preise & Leistungen
          </a>
        </div>
      </div>
    </article>
  );
}
