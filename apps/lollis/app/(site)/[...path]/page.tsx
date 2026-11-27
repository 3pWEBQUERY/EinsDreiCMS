import type { Metadata } from "next";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { Blocks } from "../../../blocks/render";
import { ProfileView, profileMetadata } from "../../../src/site/ProfileView";
import { getMarker, getPage, getProfile, getRedirect, getSite, type Page } from "../../../src/site/data";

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
    return page ? ({ kind: "page", page } as const) : null;
  }
  return null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await resolve((await params).path);
  if (!found) {
    return { title: "Seite nicht gefunden", robots: { index: false } };
  }
  return found.kind === "profile" ? profileMetadata(found.profile) : pageMetadata(found.page);
}

function pageMetadata(page: Page): Metadata {
  const title = page.seo.title ?? page.title ?? "Lollis";
  const description = page.seo.description ?? page.intro ?? undefined;
  const image = page.seo.image?.sources.filter((source) => source.format === "webp").find((source) => source.width >= 1200);
  return {
    title,
    description,
    alternates: { canonical: `/${page.slug ?? ""}` },
    openGraph: { title, description, type: "website", locale: "de_CH", ...(image ? { images: [{ url: image.url, width: image.width, height: image.height }] } : {}) },
  };
}

export default async function SitePage({ params }: Props) {
  const path = (await params).path.map((part) => decodeURIComponent(part));
  const found = await resolve(path);
  if (!found) {
    // Alte Adressen (z. B. der früheren WordPress-Seite) leiten auf die neuen weiter.
    const target = await getRedirect(`/${path.join("/")}`);
    if (target?.to) {
      if (target.permanent) {
        permanentRedirect(target.to);
      }
      redirect(target.to);
    }
    notFound();
  }
  const [site, mark] = await Promise.all([getSite(), getMarker()]);
  if (found.kind === "profile") {
    return <ProfileView profile={found.profile} site={site} mark={mark} />;
  }
  const { page } = found;
  const ref = { collection: "pages", id: page.id };
  return (
    <>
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
    </>
  );
}
