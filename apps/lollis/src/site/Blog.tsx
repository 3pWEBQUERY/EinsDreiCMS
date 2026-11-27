import type { Marker } from "@einsdrei/cms-editor";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import type { Locale } from "../../einsdrei.config";
import { PostCard } from "../../blocks/render";
import { getPosts, type Post } from "./data";
import { localizeHref, REGION, type Translate } from "./i18n";
import { Picture } from "./Picture";
import { RichText } from "./RichText";
import { alternates } from "./seo";

const PER_PAGE = 9;

/** Übersicht unter /blog, neueste zuerst, seitenweise (?seite=2). */
export async function BlogIndex({ page, locale, t, mark }: { page: number; locale: Locale; t: Translate; mark: Marker }) {
  const result = await getPosts(PER_PAGE, page);
  const href = (number: number) => localizeHref(number > 1 ? `/blog?seite=${String(number)}` : "/blog", locale);
  return (
    <>
      <header className="l-page-head">
        <h1 className="l-page-head__title">{t("blog")}</h1>
      </header>
      <section className="l-section l-section--wide" aria-label={t("blog")}>
        {result.docs.length === 0 ? (
          <p className="l-empty">{t("noPosts")}</p>
        ) : (
          <div className="l-posts">
            {result.docs.map((post) => (
              <PostCard key={post.id} post={post} locale={locale} t={t} mark={mark} headingLevel={2} />
            ))}
          </div>
        )}
        {result.totalPages > 1 ? (
          <nav className="l-pager" aria-label={t("postsNav")}>
            {page > 1 ? (
              <a className="l-button l-button--secondary" href={href(page - 1)}>
                {t("newerPosts")}
              </a>
            ) : null}
            {page < result.totalPages ? (
              <a className="l-button l-button--secondary" href={href(page + 1)}>
                {t("olderPosts")}
              </a>
            ) : null}
          </nav>
        ) : null}
      </section>
    </>
  );
}

export function postMetadata(post: Post, locale: Locale, translations: readonly Locale[]): Metadata {
  const title = post.title ?? "Blog";
  const description = post.excerpt ?? undefined;
  const image = post.cover?.sources.filter((source) => source.format === "webp").find((source) => source.width >= 1200);
  return {
    title,
    description,
    alternates: alternates(`/blog/${post.slug ?? ""}`, locale, translations),
    openGraph: {
      title,
      description,
      type: "article",
      locale: REGION[locale].og,
      ...(post.date ? { publishedTime: post.date } : {}),
      ...(image ? { images: [{ url: image.url, width: image.width, height: image.height }] } : {}),
    },
  };
}

/** Ein Beitrag. Bearbeitende ändern Titel, Kurztext und Text direkt auf der Seite. */
export function PostView({ post, locale, t, mark }: { post: Post; locale: Locale; t: Translate; mark: Marker }) {
  const ref = { collection: "posts", id: post.id };
  const date = post.date ? new Intl.DateTimeFormat(REGION[locale].intl, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${post.date}T00:00:00Z`)) : null;
  return (
    <article className="l-post" {...mark.entry(ref, { primary: true, label: post.title ?? "Beitrag" })}>
      <a className="l-back" href={localizeHref("/blog", locale)}>
        <ArrowLeft className="l-icon l-icon--sm" aria-hidden />
        {t("backToBlog")}
      </a>
      <header className="l-page-head l-post__head">
        {date ? (
          <p className="l-label">
            <time dateTime={post.date ?? undefined}>{date}</time>
          </p>
        ) : null}
        <h1 className="l-page-head__title" {...mark.field(ref, "title", { placeholder: "Titel" })}>
          {post.title}
        </h1>
        {post.excerpt || mark.on ? (
          <p className="l-page-head__intro" {...mark.field(ref, "excerpt", { placeholder: "Kurzbeschreibung (optional)" })}>
            {post.excerpt}
          </p>
        ) : null}
      </header>
      {post.cover ? (
        <div className="l-post__cover" {...mark.field(ref, "cover")}>
          <Picture image={post.cover} sizes="(min-width: 960px) 900px, 100vw" className="l-post__image" priority />
        </div>
      ) : null}
      <div className="l-section l-section--text">
        <RichText value={post.body} mark={mark.field(ref, "body", { placeholder: "Text" })} editable={mark.on} />
      </div>
    </article>
  );
}
