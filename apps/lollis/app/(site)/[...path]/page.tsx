import type { Metadata } from "next";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { Blocks } from "../../../blocks/render";
import { ProfileView, profileMetadata } from "../../../src/site/ProfileView";
import type { Locale } from "../../../einsdrei.config";
import { getLocale, getMarker, getPage, getPost, getProfile, getRedirect, getSite, getT, type Page } from "../../../src/site/data";
import { BlogIndex, PostView, postMetadata } from "../../../src/site/Blog";
import { localizeHref, REGION } from "../../../src/site/i18n";
import { alternates } from "../../../src/site/seo";
import { Untranslated } from "../../../src/site/Untranslated";

interface Props {
  params: Promise<{ path: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** /girls/<name> ist ein Profil; jede andere Adresse mit einem Teil eine Seite aus dem CMS. */
async function resolve(path: string[]) {
  const [first, second] = path;
  if (path.length === 2 && first === "girls" && second) {
    const profile = await getProfile(second);
    return profile ? ({ kind: "profile", profile } as const) : null;
  }
  if (first === "blog" && path.length === 1) {
    return { kind: "blog" } as const;
  }
  if (first === "blog" && path.length === 2 && second) {
    const found = await getPost(second);
    return found ? ({ kind: "post", post: found.post, translations: found.translations } as const) : null;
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
  switch (found.kind) {
    case "profile":
      return profileMetadata(found.profile, locale);
    case "blog":
      return { title: t("blog"), alternates: alternates("/blog", locale, "all") };
    case "post":
      return postMetadata(found.post, locale, found.translations);
    case "page":
      return pageMetadata(found.page, locale, found.translations);
  }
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

export default async function SitePage({ params, searchParams }: Props) {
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
  if (found.kind === "blog") {
    const pageParam = (await searchParams).seite;
    const number = Math.max(1, Number.parseInt(typeof pageParam === "string" ? pageParam : "1", 10) || 1);
    return <BlogIndex page={number} locale={locale} t={t} mark={mark} />;
  }
  if (found.kind === "post") {
    return (
      <Untranslated locale={locale} translations={found.translations}>
        <PostView post={found.post} locale={locale} t={t} mark={mark} />
      </Untranslated>
    );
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
