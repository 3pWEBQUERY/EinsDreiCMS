/**
 * Modul Blog: Beiträge mit Titelbild, Kurztext, Text und Kategorie, pro Sprache übersetzbar.
 * Die Darstellung liegt im Projekt (eigenes Design); das Modul liefert Inhaltstypen und Abfragen.
 * Ändert sich die Adresse eines veröffentlichten Beitrags, legt der Kern die Weiterleitung an
 * (sofern das Projekt Weiterleitungen eingerichtet hat).
 */
import { defineCollection, defineModule, field, type Cms, type CollectionConfig, type GlobalConfig } from "@einsdrei/cms";

export const POSTS = "posts";
export const CATEGORIES = "post-categories";

export interface BlogModuleOptions {
  /**
   * Adresse eines Beitrags auf der Website, z. B. `(slug, locale) => localePath(locale, \`/blog/${slug}\`)`.
   * Ohne Angabe: `/blog/<slug>` ohne Sprachpräfix.
   */
  url?: (slug: string, locale: string | undefined) => string;
}

export function postsCollection(options: BlogModuleOptions = {}) {
  const url = options.url ?? ((slug: string) => `/blog/${slug}`);
  return defineCollection({
    slug: POSTS,
    labels: { singular: { de: "Beitrag", en: "Post" }, plural: { de: "Blog", en: "Blog" } },
    fields: {
      title: field.text({ localized: true, label: { de: "Titel", en: "Title" }, required: true, maxLength: 160 }),
      slug: field.text({ label: { de: "Adresse", en: "Address" }, required: true, unique: true, maxLength: 120 }),
      date: field.date({ label: { de: "Datum", en: "Date" }, mode: "date", required: true, index: true }),
      category: field.relationship({ label: { de: "Kategorie", en: "Category" }, to: CATEGORIES }),
      cover: field.image({ label: { de: "Titelbild", en: "Cover image" } }),
      excerpt: field.text({ localized: true, label: { de: "Kurztext (Liste und Suchmaschinen)", en: "Summary (lists and search engines)" }, maxLength: 300 }),
      body: field.richText({ localized: true, label: { de: "Text", en: "Text" }, required: true }),
    },
    admin: { titleField: "title", columns: ["date", "slug"] },
    url: (doc, { locale }) => (typeof doc.slug === "string" ? url(doc.slug, locale) : null),
  });
}

export const categoriesCollection = defineCollection({
  slug: CATEGORIES,
  labels: { singular: { de: "Kategorie", en: "Category" }, plural: { de: "Kategorien", en: "Categories" } },
  drafts: false,
  fields: {
    name: field.text({ localized: true, label: { de: "Name", en: "Name" }, required: true, maxLength: 60 }),
    slug: field.text({ label: { de: "Adresse", en: "Address" }, required: true, unique: true, maxLength: 60 }),
  },
  admin: { titleField: "name", columns: ["slug"] },
});

/** Modul für `defineConfig({ modules: [blogModule({ url })] })`. */
export function blogModule(options: BlogModuleOptions = {}) {
  return defineModule({ name: "blog", collections: [postsCollection(options), categoriesCollection] });
}

type AnyCms = Cms<readonly CollectionConfig[], readonly GlobalConfig[]>;
type Api = ReturnType<AnyCms["as"]>;

/** Heutiges Datum (YYYY-MM-DD) in einer Zeitzone: Beiträge mit Datum in der Zukunft erscheinen erst an diesem Tag. */
export function todayIn(timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export interface PostQuery {
  locale?: string;
  /** Anzahl; Standard: 10 */
  limit?: number;
  page?: number;
  /** Adresse einer Kategorie. */
  category?: string;
  /** Zeitzone für «heute». Standard: Europe/Zurich */
  timeZone?: string;
}

/**
 * Veröffentlichte Beiträge, neueste zuerst; Beiträge mit Datum in der Zukunft noch nicht.
 * `api` ist `cms.as(null)` (Besucher) oder `cms.as(user)`.
 */
export async function latestPosts(api: Api, query: PostQuery = {}) {
  const posts = api.collections[POSTS];
  const categories = api.collections[CATEGORIES];
  if (!posts || !categories) {
    throw new Error("Modul Blog ist nicht eingetragen (defineConfig({ modules: [blogModule()] })).");
  }
  const conditions: Record<string, unknown>[] = [{ date: { lte: todayIn(query.timeZone ?? "Europe/Zurich") } }];
  if (query.category) {
    const [category] = (await categories.find({ where: { slug: { equals: query.category } }, limit: 1 })).docs;
    if (!category) {
      return { docs: [], totalDocs: 0, page: 1, totalPages: 0 };
    }
    conditions.push({ category: { equals: category.id } });
  }
  const result = await posts.find({
    where: { and: conditions },
    sort: ["-date", "-createdAt"],
    limit: query.limit ?? 10,
    page: query.page ?? 1,
    ...(query.locale ? { locale: query.locale } : {}),
  } as never);
  return result;
}

/** Ein veröffentlichter Beitrag nach Adresse (Datum in der Zukunft: noch nicht). */
export async function postBySlug(api: Api, slug: string, options: { locale?: string; timeZone?: string } = {}) {
  const posts = api.collections[POSTS];
  if (!posts) {
    throw new Error("Modul Blog ist nicht eingetragen (defineConfig({ modules: [blogModule()] })).");
  }
  const result = await posts.find({
    where: { and: [{ slug: { equals: slug } }, { date: { lte: todayIn(options.timeZone ?? "Europe/Zurich") } }] },
    limit: 1,
    ...(options.locale ? { locale: options.locale } : {}),
  } as never);
  return result.docs[0] ?? null;
}
