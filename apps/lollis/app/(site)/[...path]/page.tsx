import type { Metadata } from "next";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { Blocks } from "../../../blocks/render";
import { ProfileView, profileMetadata } from "../../../src/site/ProfileView";
import type { Locale } from "../../../einsdrei.config";
import { getLocale, getMarker, getPage, getProfile, getRedirect, getSite, getT, type Page } from "../../../src/site/data";
import { localizeHref, REGION } from "../../../src/site/i18n";
import { alternates } from "../../../src/site/seo";
import { Untranslated } from "../../../src/site/Untranslated";

interface Props {
  params: Promise<{ path: string[] }>;
}

/** /girls/<name> ist ein Profil; jede andere Adresse mit einem Teil eine Seite aus dem CMS. */
async function resolve(path: string[]) {
  const [first, second] = path;
  if (path.length === 2 && first === "girls" && second) {
    const profile = await getProfile(second);
    return profile ? ({ kind: "profile", profile } as const) : null;
  }
  if (path.length === 1 && first && first !== "start") {
    const page = await getPage(first);
    return page ? ({ kind: "page", page: page.doc, translations: page.translations } as const) : null;
  }
  return null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [found, locale, t] = await Promise.all([resolve((await params).path), getLocale(), getT()]);
  if (!found) {
    return { title: t("notFoundTitle"), robots: { index: false } };
  }
  return found.kind === "profile" ? profileMetadata(found.profile, locale) : pageMetadata(found.page, locale, found.translations);
}

function pageMetadata(page: Page, locale: Locale, translations: readonly Locale[]): Metadata {
  const title = page.seo.title ?? page.title ?? "Lollis";
  const description = page.seo.description ?? page.intro ?? undefined;
  const image = page.seo.image?.sources.filter((source) => source.format === "webp").find((source) => source.width >= 1200);
  return {
    title,
    description,
    alternates: alternates(`/${page.slug ?? ""}`, locale, translations),
    openGraph: { title, description, type: "website", locale: REGION[locale].og, ...(image ? { images: [{ url: image.url, width: image.width, height: image.height }] } : {}) },
  };
}

export default async function SitePage({ params }: Props) {
  const path = (await params).path.map((part) => decodeURIComponent(part));
  const [found, locale] = await Promise.all([resolve(path), getLocale()]);
  if (!found) {
    // Alte Adressen (z. B. der früheren WordPress-Seite) leiten auf die neuen weiter – in der Sprache der Anfrage.
    const target = (await getRedirect(localizeHref(`/${path.join("/")}`, locale))) ?? (await getRedirect(`/${path.join("/")}`));
    if (target?.to) {
      const to = localizeHref(target.to, locale);
      if (target.permanent) {
        permanentRedirect(to);
      }
      redirect(to);
    }
    notFound();
  }
  const [site, mark, t] = await Promise.all([getSite(), getMarker(), getT()]);
  if (found.kind === "profile") {
    return <ProfileView profile={found.profile} site={site} mark={mark} locale={locale} t={t} />;
  }
  const { page } = found;
  const ref = { collection: "pages", id: page.id };
  return (
    <Untranslated locale={locale} translations={found.translations}>
      <header className="l-page-head">
        <h1 className="l-page-head__title" {...mark.field(ref, "title", { placeholder: "Titel" })}>
          {page.title}
        </h1>
        {page.intro || mark.on ? (
          <p className="l-page-head__intro" {...mark.field(ref, "intro", { placeholder: "Einleitung (optional)" })}>
            {page.intro}
          </p>
        ) : null}
      </header>
      <Blocks page={page} site={site} hasTitle />
    </Untranslated>
  );
}
