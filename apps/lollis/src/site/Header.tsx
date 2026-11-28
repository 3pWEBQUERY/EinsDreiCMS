import { Phone } from "lucide-react";
import type { Marker } from "@einsdrei/cms-editor";
import { LOCALES, localePath, type Locale } from "../../einsdrei.config";
import { MenuToggle } from "./MenuToggle";
import { NavList } from "./NavList";
import { ThemeToggle } from "./ThemeToggle";
import { imageVariant, siteName, telHref, type Settings, type Site } from "./data";
import { localizeHref, REGION, type Translate } from "./i18n";

interface Props {
  site: Site;
  settings: Settings;
  mark: Marker;
  locale: Locale;
  t: Translate;
  /** Pfad ohne Sprachpräfix, für den Sprachumschalter. */
  path: string;
}

/** Sprachumschalter: dieselbe Seite in den anderen Sprachen (Kürzel, ausgeschrieben für Screenreader). */
function LanguageSwitch({ locale, path, t }: { locale: Locale; path: string; t: Translate }) {
  return (
    <nav className="l-langs" aria-label={t("languageNav")}>
      <ul className="l-langs__list">
        {LOCALES.map((option) => (
          <li key={option.code}>
            <a
              className="l-langs__link"
              href={localePath(option.code, path)}
              hrefLang={REGION[option.code].lang}
              lang={REGION[option.code].lang}
              aria-current={option.code === locale ? "true" : undefined}
            >
              {/* Sichtbar das Kürzel, vorgelesen «FR – Français» (das Sichtbare steckt im Namen). */}
              {option.code.toUpperCase()}
              <span className="l-sr-only">{` – ${option.label}`}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Logo aus den Einstellungen (helles und dunkles Design), sonst der Name als Text. */
/** Logo aus den Einstellungen (hell/dunkel) oder der Name als Text. `alt` nur, wenn der Link keinen eigenen Namen hat. */
export function Logo({ settings, name, alt = "" }: { settings: Settings; name: string; alt?: string }) {
  const { logoLight, logoDark } = settings.brand;
  const light = logoLight ?? logoDark;
  const dark = logoDark ?? logoLight;
  if (!light || !dark) {
    return <>{name}</>;
  }
  const image = (logo: NonNullable<typeof light>, className: string) => (
    <img
      className={`l-logo__image ${className}`}
      src={imageVariant(logo, 640)}
      srcSet={`${imageVariant(logo, 320)} 320w, ${imageVariant(logo, 640)} 640w`}
      sizes="320px"
      width={logo.width}
      height={logo.height}
      alt={alt}
    />
  );
  return light.id === dark.id ? image(light, "") : (
    <>
      {image(light, "l-logo__image--light")}
      {image(dark, "l-logo__image--dark")}
    </>
  );
}

export function Header({ site, settings, mark, locale, t, path }: Props) {
  const { company, navigation, promotions } = site;
  const navId = "l-main-nav";
  const items = navigation.main.map((item) => ({ ...item, href: localizeHref(item.href ?? "/", locale) }));
  return (
    <header className="l-header">
      {promotions.notice || mark.on ? (
        <p className="l-notice" {...mark.field({ global: "promotions" }, "notice", { placeholder: "Hinweis (optional)" })}>
          {promotions.notice}
        </p>
      ) : null}
      <div className="l-header__bar">
        <a className="l-logo" href={localePath(locale, "/")} aria-label={`${siteName(settings, site)} – ${t("home")}`}>
          <Logo settings={settings} name={siteName(settings, site)} />
        </a>
        {/* Auf dem Handy klappt das Menü Navigation und Sprachwahl gemeinsam auf. */}
        <div className="l-nav" id={navId}>
          <nav aria-label={t("mainNav")}>
            <NavList items={items} />
          </nav>
          <LanguageSwitch locale={locale} path={path} t={t} />
        </div>
        <div className="l-header__actions">
          <ThemeToggle labels={{ light: t("themeLight"), dark: t("themeDark"), lightShort: t("themeLightShort"), darkShort: t("themeDarkShort") }} />
          {company.phone ? (
            <a className="l-button l-button--primary l-header__call" href={telHref(company.phone)}>
              <Phone className="l-icon" aria-hidden />
              {t("call")}
            </a>
          ) : null}
          <MenuToggle controls={navId} labels={{ open: t("menuOpen"), close: t("menuClose") }} />
        </div>
      </div>
    </header>
  );
}

/** Feste Leiste «Anrufen» auf dem Handy. */
export function CallBar({ site, t }: { site: Site; t: Translate }) {
  const phone = site.company.phone;
  if (!phone) {
    return null;
  }
  return (
    <aside className="l-call-bar" aria-label={t("call")}>
      <a className="l-button l-button--primary l-button--block" href={telHref(phone)}>
        <Phone className="l-icon" aria-hidden />
        {`${t("call")} ${phone}`}
      </a>
    </aside>
  );
}
