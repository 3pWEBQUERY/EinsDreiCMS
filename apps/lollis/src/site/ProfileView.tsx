import type { MediaRef } from "@einsdrei/cms";
import { ArrowLeft, Phone } from "lucide-react";
import type { Metadata } from "next";
import { GalleryControls } from "./GalleryControls";
import { Picture } from "./Picture";
import { RichText } from "./RichText";
import type { Marker } from "@einsdrei/cms-editor";
import { localePath, type Locale } from "../../einsdrei.config";
import { presenceLabel, telHref, today, type Profile, type Site } from "./data";
import { alternates } from "./seo";
import { REGION, translator, type Messages, type Translate } from "./i18n";

type FullProfile = Profile;

function formatDay(value: string, locale: Locale): string {
  return new Intl.DateTimeFormat(REGION[locale].intl, { weekday: "short", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));
}

/** Anwesenheit in Worten, z. B. «Anwesend Mo., 24. November bis So., 30. November». */
function presenceText(profile: FullProfile, locale: Locale, t: Translate): string | null {
  const { from, until } = profile.presence;
  if (from && until) {
    return t("presentFromTo", { from: formatDay(from, locale), until: formatDay(until, locale) });
  }
  if (from) {
    return t("presentFrom", { from: formatDay(from, locale) });
  }
  return null;
}

const DETAILS: { key: keyof FullProfile["details"] & keyof Messages; unit?: string }[] = [
  { key: "age" },
  { key: "height", unit: "cm" },
  { key: "dressSize" },
  { key: "bust" },
  { key: "shoeSize" },
  { key: "origin" },
  { key: "languages" },
  { key: "tattoo" },
  { key: "piercing" },
  { key: "smoker" },
];

function detailValue(value: string | number | null, t: Translate, unit?: string): string | null {
  if (value === null || value === "") {
    return null;
  }
  if (value === "ja") {
    return t("yes");
  }
  if (value === "nein") {
    return t("no");
  }
  return unit ? `${String(value)} ${unit}` : String(value);
}

export function profileMetadata(profile: FullProfile, locale: Locale): Metadata {
  const t = translator(locale);
  const title = profile.name ?? t("profile");
  const description = profile.tagline ?? t("profileDescription", { name: title });
  const image = profile.portrait?.sources.filter((source) => source.format === "webp").find((source) => source.width >= 640);
  // Profile gibt es in allen Sprachen (Angaben und Oberfläche übersetzt, Texte bei Bedarf auf Deutsch).
  return {
    title,
    description,
    alternates: alternates(`/girls/${profile.slug ?? ""}`, locale, "all"),
    openGraph: { title, description, type: "profile", locale: REGION[locale].og, ...(image ? { images: [{ url: image.url, width: image.width, height: image.height }] } : {}) },
  };
}

export function ProfileView({ profile, site, mark, locale, t }: { profile: FullProfile; site: Site; mark: Marker; locale: Locale; t: Translate }) {
  const ref = { collection: "profiles", id: profile.id };
  // Hauptbild und Galerie mit ihrem Feldpfad (für den Live-Editor); Hauptbild nicht doppelt zeigen.
  const images: { image: MediaRef; path: string }[] = [
    ...(profile.portrait ? [{ image: profile.portrait, path: "portrait" }] : []),
    ...profile.gallery.flatMap((item, index) => (item.image ? [{ image: item.image, path: `gallery.${String(index)}.image` }] : [])),
  ];
  const unique = images.filter((entry, index) => images.findIndex((other) => other.image.id === entry.image.id) === index);
  const details = DETAILS.map((detail) => ({ ...detail, label: t(detail.key), value: detailValue(profile.details[detail.key], t, detail.unit) })).filter(
    (detail) => detail.value !== null,
  );
  const presence = presenceText(profile, locale, t);
  const CHF = new Intl.NumberFormat(REGION[locale].intl);
  const status = presenceLabel(profile, locale);
  const upcoming = profile.presence.from !== null && profile.presence.from > today();
  const phone = site.company.phone;
  const trackId = "l-profile-gallery";
  return (
    <article className="l-profile" {...mark.entry(ref, { primary: true, label: profile.name ?? "Profil" })}>
      <a className="l-back" href={localePath(locale, upcoming || profile.presence.announce ? "/demnaechst" : "/girls")}>
        <ArrowLeft className="l-icon l-icon--sm" aria-hidden />
        {upcoming || profile.presence.announce ? t("girlsUpcoming") : t("girlsThisWeek")}
      </a>
      <div className="l-profile__layout">
        <div className="l-profile__media">
          <ul className="l-profile__gallery" id={trackId} tabIndex={0} aria-label={t("photosOf", { name: profile.name ?? "" })}>
            {unique.map((entry, index) => (
              <li key={entry.image.id} className="l-profile__slide" {...mark.field(ref, entry.path)}>
                <Picture image={entry.image} sizes="(min-width: 960px) 560px, 100vw" className="l-profile__image" priority={index === 0} />
              </li>
            ))}
          </ul>
          <GalleryControls trackId={trackId} count={unique.length} labels={{ previous: t("previousImage"), next: t("nextImage"), position: t("imageOf") }} />
        </div>
        <div className="l-profile__info">
          {status ? <p className="l-label">{status}</p> : null}
          <h1 className="l-profile__name" {...mark.field(ref, "name", { placeholder: "Name" })}>
            {profile.name}
          </h1>
          {profile.tagline || mark.on ? (
            <p className="l-profile__tagline" {...mark.field(ref, "tagline", { placeholder: "Kurzbeschreibung (optional)" })}>
              {profile.tagline}
            </p>
          ) : null}
          {presence ? <p className="l-profile__presence">{presence}</p> : null}
          {phone ? (
            <div className="l-profile__call">
              <a className="l-button l-button--primary" href={telHref(phone)}>
                <Phone className="l-icon" aria-hidden />
                {`${t("call")} ${phone}`}
              </a>
              {site.company.phoneNote ? <p className="l-muted">{site.company.phoneNote}</p> : null}
            </div>
          ) : null}
          <RichText value={profile.description} mark={mark.field(ref, "description", { placeholder: "Text (optional)" })} editable={mark.on} />
          {details.length > 0 ? (
            <section aria-labelledby="l-profile-details">
              <h2 className="l-label" id="l-profile-details">
                {t("details")}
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
                {t("service")}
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
                {t("extras")}
              </h2>
              <table className="l-table l-table--compact">
                <caption className="l-sr-only">{t("extrasCaption")}</caption>
                <thead className="l-sr-only">
                  <tr>
                    <th scope="col">{t("serviceColumn")}</th>
                    <th scope="col">{t("surchargeColumn")}</th>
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
          <a className="l-more" href={localePath(locale, "/preise")}>
            {t("pricesLink")}
          </a>
        </div>
      </div>
    </article>
  );
}
