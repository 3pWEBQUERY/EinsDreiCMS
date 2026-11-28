/**
 * Daten für die öffentliche Seite. Besucher lesen mit `cms.as(null)`: nur Veröffentlichtes, zwischengespeichert
 * und beim Veröffentlichen gezielt erneuert (siehe `src/cms.ts`). Angemeldete Bearbeitende sehen den
 * Arbeitsstand (Entwürfe), ungespeichert, und erhalten den Live-Editor.
 */
import { siteSettings, topFieldName, uiLocaleFromHeader, walkFields, type CustomTypeDefinition, type MediaRef, type Status } from "@einsdrei/cms";
import { latestPosts, postBySlug } from "@einsdrei/cms-module-blog";
import { createMarker, getEditorUser } from "@einsdrei/cms-editor";
import { unstable_cache } from "next/cache";
import { headers } from "next/headers";
import { cache } from "react";
import { DEFAULT_LOCALE, LOCALES, localePath, type Locale } from "../../einsdrei.config";
import { cms } from "../cms";
import { REGION, translator, type Translate } from "./i18n";
import { staffText, type StaffLocale } from "./staff-i18n";

const visitor = () => cms.as(null);

/** Sprache der Anfrage (gesetzt von `proxy.ts` anhand des Präfixes). */
export const getLocale = cache(async (): Promise<Locale> => {
  const value = (await headers()).get("x-lollis-locale");
  return LOCALES.some((locale) => locale.code === value) ? (value as Locale) : DEFAULT_LOCALE;
});

/** Pfad der Anfrage ohne Sprachpräfix (z. B. `/preise` auch unter `/fr/preise`). */
export const getPath = cache(async (): Promise<string> => (await headers()).get("x-lollis-path") ?? "/");

/** Texte der Oberfläche in der Sprache der Anfrage. */
export const getT = cache(async (): Promise<Translate> => translator(await getLocale()));

/** Status einer Profilkarte: «Diese Woche», «Ab 2. Dezember», «Demnächst» – oder nichts (nicht eingeplant). */
export function presenceLabel(profile: { presence: { from: string | null; until: string | null; announce: boolean } }, locale: Locale): string | null {
  const t = translator(locale);
  const day = today();
  const { from, until } = profile.presence;
  if (from && until && from <= day && until >= day) {
    return t("thisWeek");
  }
  if (from && from > day) {
    const date = new Intl.DateTimeFormat(REGION[locale].intl, { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${from}T00:00:00Z`));
    return t("from", { date });
  }
  return profile.presence.announce ? t("upcoming") : null;
}

/** Angemeldete Person mit Zugang zur Verwaltung, sonst `null` (Besucher). Einmal pro Anfrage. */
export const getEditor = cache(() => getEditorUser(cms));

/** Sprache der Verwaltung der angemeldeten Person (Einstellung im Konto, sonst Browser). */
export const getStaffLocale = cache(async (): Promise<StaffLocale> => {
  const user = await getEditor();
  return user?.uiLocale ?? uiLocaleFromHeader((await headers()).get("accept-language"));
});

/** Markierungen für den Live-Editor – für Besucher leer. Platzhalter in der Sprache der Verwaltung. */
export const getMarker = cache(async () => {
  const [user, locale] = await Promise.all([getEditor(), getStaffLocale()]);
  return createMarker(user !== null, { translate: (text) => staffText(text, locale) });
});

/** Zeitpunkte kommen aus dem Zwischenspeicher als Text zurück. */
function revive<T>(value: T): T {
  return JSON.parse(JSON.stringify(value), (key, item: unknown) =>
    key.endsWith("At") && typeof item === "string" && /^\d{4}-\d{2}-\d{2}T/.test(item) ? new Date(item) : item,
  ) as T;
}

/** Eigene Inhaltstypen aus der Verwaltung: aktuellen Stand laden, einmal pro Anfrage. */
const ready = cache(() => cms.ready());

/** Änderungsstände aller Inhalte, einmal pro Anfrage (eine kleine Abfrage). */
const getVersions = cache(async () => {
  await ready();
  return cms.contentVersions();
});

/**
 * Für Besucher: Ergebnis zwischenspeichern. Der Schlüssel enthält den Änderungsstand der Inhalte, aus denen
 * es stammt (und der Mediathek): Wird etwas davon veröffentlicht – über Verwaltung, Editor, Schnittstelle oder
 * ein Skript –, gilt ab der nächsten Anfrage ein neuer Schlüssel. Bearbeitende lesen immer frisch.
 */
function cached<A extends unknown[], R>(name: string, sources: string[] | ((first: NoInfer<A>[0]) => string[]), load: (...args: A) => Promise<R>): (...args: A) => Promise<R> {
  const stored = unstable_cache((_version: string, ...args: A) => load(...args), ["lollis", name], { revalidate: 86_400 });
  return async (...args: A) => {
    const versions = await getVersions();
    const keys = [...(typeof sources === "function" ? sources(args[0]) : sources), "media"];
    const version = keys.map((key) => `${key}=${versions[key] ?? "0"}`).join(",");
    return revive(await stored(version, ...args));
  };
}

async function reader() {
  const [user, locale] = await Promise.all([getEditor(), getLocale(), ready()]);
  return { api: user ? cms.as(user) : visitor(), staff: user !== null, locale };
}

/** Für Bearbeitende: Einträge mit offenem Entwurf im Arbeitsstand zeigen. */
async function working<D extends { id: string; hasDraft: boolean }>(docs: D[], load: (id: string) => Promise<D | null>): Promise<D[]> {
  return Promise.all(docs.map(async (doc) => (doc.hasDraft ? ((await load(doc.id)) ?? doc) : doc)));
}

/** Heutiges Datum in der Schweiz (YYYY-MM-DD) – massgebend für «Diese Woche». */
export function today(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

const loadSite = async (locale: Locale, draft: boolean, api = visitor()) => {
  const globals = api.globals;
  const options = { draft, locale };
  const [company, promotions, navigation, ageGate] = await Promise.all([
    globals.company.get(options),
    globals.promotions.get(options),
    globals.navigation.get(options),
    globals["age-gate"].get(options),
  ]);
  return { company, promotions, navigation, ageGate };
};
const siteForVisitors = cached("site", ["global:company", "global:promotions", "global:navigation", "global:age-gate"], (locale: Locale) =>
  loadSite(locale, false),
);

const settingsForVisitors = cached("settings", ["global:site-settings"], (locale: Locale) => siteSettings(visitor(), { locale }));

/** Einstellungen der Website (Verwaltung → Einstellungen): Marke, Suchmaschinen, Social-Links, Farben. */
export const getSettings = cache(async () => {
  const { api, staff, locale } = await reader();
  return staff ? siteSettings(api, { locale }) : settingsForVisitors(locale);
});

export type Settings = Awaited<ReturnType<typeof getSettings>>;

/** Bildgrösse (WebP) mit mindestens `width` Pixeln Breite, sonst die grösste. */
export function imageVariant(image: MediaRef, width: number): string {
  const webp = image.sources.filter((source) => source.format === "webp");
  return (webp.find((source) => source.width >= width) ?? webp.at(-1))?.url ?? image.url;
}

/** Name der Website: aus den Einstellungen, sonst aus den Firmendaten. */
export function siteName(settings: Settings, site: Site): string {
  return settings.brand.siteName ?? site.company.name ?? "Lollis";
}

/** Firmendaten in der Standardsprache (strukturierte Daten für Suchmaschinen). */
export const getCompanyForSearch = cache(async () => (await siteForVisitors(DEFAULT_LOCALE)).company);

export const getSite = cache(async () => {
  const { api, staff, locale } = await reader();
  return staff ? loadSite(locale, true, api) : siteForVisitors(locale);
});

export type Site = Awaited<ReturnType<typeof loadSite>>;

/** Sprachen, in die ein Eintrag übersetzt ist (eigener Wert in `field`, ohne Rückfall); Deutsch immer. */
async function translatedLocales(collection: "pages" | "posts", id: string, field: "title"): Promise<Locale[]> {
  const result: Locale[] = [DEFAULT_LOCALE];
  for (const { code } of LOCALES) {
    if (code === DEFAULT_LOCALE) {
      continue;
    }
    const doc = await visitor().collections[collection].findById(id, { locale: code, fallback: false });
    if (doc?.[field]) {
      result.push(code);
    }
  }
  return result;
}

const pageForVisitors = cached("page", ["collection:pages"], async (slug: string, locale: Locale) => {
  const result = await visitor().collections.pages.find({ where: { slug: { equals: slug } }, limit: 1, locale });
  const doc = result.docs[0] ?? null;
  return doc ? { doc, translations: await translatedLocales("pages", doc.id, "title") } : null;
});

/** Seite mit den Sprachen, in die sie übersetzt ist (für hreflang, Sprachumschalter, kanonische Adresse). */
export const getPage = cache(async (slug: string) => {
  const { api, staff, locale } = await reader();
  if (!staff) {
    return pageForVisitors(slug, locale);
  }
  const result = await api.collections.pages.find({ where: { slug: { equals: slug } }, limit: 1, locale });
  const found = result.docs[0];
  if (!found) {
    return null;
  }
  const doc = (await api.collections.pages.findById(found.id, { draft: true, locale })) ?? found;
  return { doc, translations: await translatedLocales("pages", doc.id, "title") };
});

export type Page = NonNullable<Awaited<ReturnType<typeof getPage>>>["doc"];

const profilesForVisitors = cached("profiles", ["collection:profiles"], async (show: "current" | "upcoming", limit: number | null, day: string, locale: Locale) => {
  const result = await visitor().collections.profiles.find(profileQuery(show, limit, day, locale));
  return result.docs;
});

function profileQuery(show: "current" | "upcoming", limit: number | null, day: string, locale: Locale) {
  const where =
    show === "current"
      ? { and: [{ "presence.from": { lte: day } }, { "presence.until": { gte: day } }] }
      : { or: [{ "presence.from": { gt: day } }, { and: [{ "presence.announce": { equals: true } }, { "presence.from": { exists: false } }] }] };
  return {
    where,
    locale,
    sort: show === "current" ? (["name"] as const) : (["presence.from", "name"] as const),
    ...(limit ? { limit } : { pagination: false as const }),
  } as const;
}

export async function getProfiles(show: "current" | "upcoming", limit: number | null) {
  const { api, staff, locale } = await reader();
  // Das Datum gehört zum Schlüssel: Um Mitternacht wechselt «Diese Woche» ohne Veröffentlichen.
  if (!staff) {
    return profilesForVisitors(show, limit, today(), locale);
  }
  const result = await api.collections.profiles.find(profileQuery(show, limit, today(), locale));
  return working(result.docs, (id) => api.collections.profiles.findById(id, { draft: true, locale }));
}

export type Profile = Awaited<ReturnType<typeof getProfiles>>[number];

const testimonialsForVisitors = cached("testimonials", ["collection:testimonials"], async (limit: number | null, locale: Locale) =>
  (await visitor().collections.testimonials.find({ sort: ["order", "createdAt"], locale, ...(limit ? { limit } : { pagination: false }) })).docs,
);

export async function getTestimonials(limit: number | null) {
  const { api, staff, locale } = await reader();
  if (!staff) {
    return testimonialsForVisitors(limit, locale);
  }
  const result = await api.collections.testimonials.find({ sort: ["order", "createdAt"], locale, ...(limit ? { limit } : { pagination: false }) });
  return working(result.docs, (id) => api.collections.testimonials.findById(id, { draft: true, locale }));
}

const servicesForVisitors = cached("services", ["collection:services"], async (locale: Locale) =>
  (await visitor().collections.services.find({ sort: ["order", "name"], locale, pagination: false })).docs,
);

export async function getServices() {
  const { api, staff, locale } = await reader();
  if (!staff) {
    return servicesForVisitors(locale);
  }
  const result = await api.collections.services.find({ sort: ["order", "name"], locale, pagination: false });
  return working(result.docs, (id) => api.collections.services.findById(id, { draft: true, locale }));
}

const faqsForVisitors = cached("faqs", ["collection:faqs"], async (locale: Locale) =>
  (await visitor().collections.faqs.find({ sort: ["order", "createdAt"], locale, pagination: false })).docs,
);

export async function getFaqs() {
  const { api, staff, locale } = await reader();
  if (!staff) {
    return faqsForVisitors(locale);
  }
  const result = await api.collections.faqs.find({ sort: ["order", "createdAt"], locale, pagination: false });
  return working(result.docs, (id) => api.collections.faqs.findById(id, { draft: true, locale }));
}

const jobsForVisitors = cached("jobs", ["collection:jobs"], async (locale: Locale) =>
  (await visitor().collections.jobs.find({ sort: ["order", "createdAt"], locale, pagination: false })).docs,
);

export async function getJobs() {
  const { api, staff, locale } = await reader();
  if (!staff) {
    return jobsForVisitors(locale);
  }
  const result = await api.collections.jobs.find({ sort: ["order", "createdAt"], locale, pagination: false });
  return working(result.docs, (id) => api.collections.jobs.findById(id, { draft: true, locale }));
}

const profileForVisitors = cached("profile", ["collection:profiles"], async (slug: string, locale: Locale) => {
  const result = await visitor().collections.profiles.find({ where: { slug: { equals: slug } }, limit: 1, locale });
  return result.docs[0] ?? null;
});

export const getProfile = cache(async (slug: string) => {
  const { api, staff, locale } = await reader();
  if (!staff) {
    return profileForVisitors(slug, locale);
  }
  const result = await api.collections.profiles.find({ where: { slug: { equals: slug } }, limit: 1, locale });
  const doc = result.docs[0] ?? null;
  return doc ? ((await api.collections.profiles.findById(doc.id, { draft: true, locale })) ?? doc) : doc;
});

/** Telefonnummer für tel:-Links (nur Ziffern und +). */
export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}

const formForVisitors = cached("form", ["collection:forms"], async (id: string, locale: Locale) => visitor().collections.forms.findById(id, { locale }));

/** Formular (Modul Formulare) für einen Formular-Block; Bearbeitende sehen den Arbeitsstand. */
export const getForm = cache(async (id: string) => {
  const { api, staff, locale } = await reader();
  return staff ? ((await api.collections.forms.findById(id, { draft: true, locale })) ?? null) : formForVisitors(id, locale);
});

export type Form = NonNullable<Awaited<ReturnType<typeof getForm>>>;

const postsForVisitors = cached("posts", ["collection:posts", "collection:post-categories"], async (limit: number, page: number, _day: string, locale: Locale) => {
  // `_day` gehört zum Schlüssel: Beiträge mit Datum «heute» erscheinen um Mitternacht.
  return latestPosts(visitor(), { limit, page, locale });
});

/** Beitrag, wie ihn der Inhaltstyp des Moduls liefert. */
export type Post = NonNullable<Awaited<ReturnType<typeof cms.system.collections.posts.findById>>>;

/** Neueste veröffentlichte Beiträge (Modul Blog). */
export async function getPosts(limit: number, page = 1): Promise<{ docs: Post[]; totalPages: number; page: number }> {
  const { api, staff, locale } = await reader();
  const result = staff ? await latestPosts(api, { limit, page, locale }) : await postsForVisitors(limit, page, today(), locale);
  return result as unknown as { docs: Post[]; totalPages: number; page: number };
}

const postForVisitors = cached("post", ["collection:posts", "collection:post-categories"], async (slug: string, _day: string, locale: Locale) => {
  const post = (await postBySlug(visitor(), slug, { locale })) as Post | null;
  return post ? { post, translations: await translatedLocales("posts", post.id, "title") } : null;
});

/** Ein Beitrag mit den Sprachen, in die er übersetzt ist. */
export const getPost = cache(async (slug: string) => {
  const { api, staff, locale } = await reader();
  if (!staff) {
    return postForVisitors(slug, today(), locale);
  }
  const found = (await postBySlug(api, slug, { locale })) as Post | null;
  if (!found) {
    return null;
  }
  const post = (await api.collections.posts.findById(found.id, { draft: true, locale })) ?? found;
  return { post, translations: await translatedLocales("posts", post.id, "title") };
});

/** Weiterleitung für eine alte Adresse (ohne Schrägstrich am Ende). */
export const getRedirect = cached("redirect", ["collection:redirects"], async (path: string) => {
  const result = await visitor().collections.redirects.find({ where: { from: { equals: path } }, limit: 1 });
  return result.docs[0] ?? null;
});

// ---------------------------------------------------------------------------------------------
// Eigene Inhaltstypen und Einzeleinträge (in der Verwaltung angelegt)
// ---------------------------------------------------------------------------------------------

/** Eintrag eines eigenen Inhaltstyps: Felder je nach Definition. */
export type CustomDoc = Record<string, unknown> & { id: string; status: Status; hasDraft: boolean; updatedAt: Date; createdAt: Date };

/** Verknüpfte Einträge zur Anzeige: Titel und (falls der Typ eigene Seiten hat) Adresse. */
export type RelationLabels = Record<string, { label: string; href: string | null }>;

/** Alle eigenen Typen im aktuellen Stand. */
export const getCustomTypes = cache(async (): Promise<readonly CustomTypeDefinition[]> => {
  await ready();
  return cms.config.custom;
});

/** Eigener Inhaltstyp mit eigenen Seiten unter `/<path>`. */
export async function getCustomTypeByPath(path: string): Promise<CustomTypeDefinition | null> {
  return (await getCustomTypes()).find((definition) => definition.kind === "collection" && definition.site?.path === path) ?? null;
}

export async function getCustomType(slug: string): Promise<CustomTypeDefinition | null> {
  return (await getCustomTypes()).find((definition) => definition.slug === slug) ?? null;
}

/** Titel eines Eintrags: Titelfeld, sonst erstes Textfeld. */
export function customTitle(definition: CustomTypeDefinition, doc: Record<string, unknown>): string | null {
  const name = topFieldName(definition, definition.titleField) ?? definition.fields.find((field) => field.type === "text")?.name;
  const value = name ? doc[name] : undefined;
  return typeof value === "string" && value ? value : null;
}

/** Adresse eines Eintrags auf der Website (ohne Sprache), falls der Typ eigene Seiten hat. */
export function customHref(definition: CustomTypeDefinition, doc: Record<string, unknown>): string | null {
  const name = definition.site ? topFieldName(definition, definition.site.slugField) : undefined;
  const value = name ? doc[name] : undefined;
  return definition.site && typeof value === "string" && value ? `/${definition.site.path}/${value}` : null;
}

/** Änderungsstände, von denen die Darstellung eines Typs abhängt (Struktur, Einträge, verknüpfte Typen). */
function customSources(definition: CustomTypeDefinition): string[] {
  const keys = new Set(["schema", `${definition.kind}:${definition.slug}`]);
  walkFields(definition.fields, (field) => {
    if (field.type === "relationship" && field.to) {
      keys.add(`collection:${field.to}`);
    }
  });
  return [...keys];
}

/** Sprachen mit eigener Übersetzung: übersetzbarer Titel (oder erstes übersetzbares Feld); ohne solche Felder alle. */
async function customTranslations(definition: CustomTypeDefinition, id: string): Promise<Locale[]> {
  const titleName = topFieldName(definition, definition.titleField);
  const probe = definition.fields.find((field) => field.name === titleName && field.localized) ?? definition.fields.find((field) => field.localized);
  if (!probe) {
    return LOCALES.map((locale) => locale.code);
  }
  const api = visitor().collection(definition.slug);
  const result: Locale[] = [DEFAULT_LOCALE];
  for (const { code } of LOCALES) {
    if (code !== DEFAULT_LOCALE) {
      const doc = await api?.findById(id, { locale: code, fallback: false });
      const value = doc?.[probe.name];
      if (value !== null && value !== undefined && value !== "") {
        result.push(code);
      }
    }
  }
  return result;
}

/** Titel und Adressen verknüpfter Einträge (für alle Verknüpfungsfelder, auch in Gruppen und Listen). */
async function relationLabels(definition: CustomTypeDefinition, docs: readonly Record<string, unknown>[], api: ReturnType<typeof visitor>, locale: Locale): Promise<RelationLabels> {
  const wanted = new Map<string, Set<string>>();
  const collect = (fields: CustomTypeDefinition["fields"], value: Record<string, unknown>) => {
    for (const field of fields) {
      const entry = value[field.name];
      if (field.type === "relationship" && field.to) {
        const ids = (Array.isArray(entry) ? entry : [entry]).filter((id): id is string => typeof id === "string");
        const set = wanted.get(field.to) ?? new Set<string>();
        ids.forEach((id) => set.add(id));
        wanted.set(field.to, set);
      } else if (field.type === "group" && entry && typeof entry === "object") {
        collect(field.fields ?? [], entry as Record<string, unknown>);
      } else if (field.type === "list" && Array.isArray(entry)) {
        for (const item of entry) {
          collect(field.fields ?? [], item as Record<string, unknown>);
        }
      }
    }
  };
  docs.forEach((doc) => {
    collect(definition.fields, doc);
  });
  const result: RelationLabels = {};
  const types = await getCustomTypes();
  for (const [slug, ids] of wanted) {
    const target = api.collection(slug);
    if (!target || ids.size === 0) {
      continue;
    }
    const targetDefinition = types.find((candidate) => candidate.slug === slug);
    const found = await target.find({ where: { id: { in: [...ids] } }, locale, pagination: false });
    for (const doc of found.docs) {
      const label = targetDefinition ? customTitle(targetDefinition, doc) : typeof doc.title === "string" ? doc.title : typeof doc.name === "string" ? doc.name : null;
      const href = targetDefinition ? customHref(targetDefinition, doc) : null;
      result[doc.id] = { label: label ?? slug, href: href ? localePath(locale, href) : null };
    }
  }
  return result;
}

/** Sortierung aus dem Inhaltsmodell (Feld und Richtung), sonst nach Titel; bei Gleichstand neueste zuerst. */
function customSort(definition: CustomTypeDefinition): string[] {
  const sort = definition.sort;
  if (sort) {
    const name = sort.field === "createdAt" ? "createdAt" : topFieldName(definition, sort.field);
    if (name) {
      return [sort.direction === "desc" ? `-${name}` : name, ...(name === "createdAt" ? [] : ["-createdAt"])];
    }
  }
  const title = topFieldName(definition, definition.titleField) ?? definition.fields.find((field) => field.type === "text")?.name;
  return title ? [title, "-createdAt"] : ["-createdAt"];
}

async function loadCustomEntries(definition: CustomTypeDefinition, limit: number, page: number, locale: Locale, api: ReturnType<typeof visitor>, staff: boolean) {
  const collection = api.collection(definition.slug);
  if (!collection) {
    return { docs: [] as CustomDoc[], totalPages: 0, page: 1, relations: {} as RelationLabels };
  }
  const result = await collection.find({ sort: customSort(definition), limit, page, locale });
  const docs = (staff ? await working(result.docs as CustomDoc[], (id) => collection.findById(id, { draft: true, locale }) as Promise<CustomDoc | null>) : result.docs);
  return { docs, totalPages: result.totalPages, page: result.page, relations: await relationLabels(definition, docs, api, locale) };
}

const customEntriesForVisitors = cached(
  "custom-entries",
  (definition: CustomTypeDefinition) => customSources(definition),
  (definition: CustomTypeDefinition, limit: number, page: number, locale: Locale) => loadCustomEntries(definition, limit, page, locale, visitor(), false),
);

/** Einträge eines eigenen Inhaltstyps (Übersicht und Block «Einträge»). */
export async function getCustomEntries(definition: CustomTypeDefinition, limit: number, page = 1) {
  const { api, staff, locale } = await reader();
  return staff ? loadCustomEntries(definition, limit, page, locale, api, true) : customEntriesForVisitors(definition, limit, page, locale);
}

async function loadCustomEntry(definition: CustomTypeDefinition, address: string, locale: Locale, api: ReturnType<typeof visitor>, staff: boolean) {
  const collection = api.collection(definition.slug);
  const slugName = definition.site ? topFieldName(definition, definition.site.slugField) : undefined;
  if (!collection || !slugName) {
    return null;
  }
  const [found] = (await collection.find({ where: { [slugName]: { equals: address } }, limit: 1, locale })).docs;
  if (!found) {
    return null;
  }
  const doc = ((staff ? await collection.findById(found.id, { draft: true, locale }) : null) ?? found) as CustomDoc;
  return { doc, translations: await customTranslations(definition, doc.id), relations: await relationLabels(definition, [doc], api, locale) };
}

const customEntryForVisitors = cached(
  "custom-entry",
  (definition: CustomTypeDefinition) => customSources(definition),
  (definition: CustomTypeDefinition, address: string, locale: Locale) => loadCustomEntry(definition, address, locale, visitor(), false),
);

/** Ein Eintrag eines eigenen Inhaltstyps nach seiner Adresse. */
export async function getCustomEntry(definition: CustomTypeDefinition, address: string) {
  const { api, staff, locale } = await reader();
  return staff ? loadCustomEntry(definition, address, locale, api, true) : customEntryForVisitors(definition, address, locale);
}

async function loadCustomGlobal(definition: CustomTypeDefinition, locale: Locale, api: ReturnType<typeof visitor>, staff: boolean) {
  const global = api.global(definition.slug);
  if (!global) {
    return null;
  }
  const doc = (await global.get({ locale, draft: staff })) as unknown as Record<string, unknown> & { updatedAt: Date | null };
  return { doc, relations: await relationLabels(definition, [doc], api, locale) };
}

const customGlobalForVisitors = cached(
  "custom-global",
  (definition: CustomTypeDefinition) => customSources(definition),
  (definition: CustomTypeDefinition, locale: Locale) => loadCustomGlobal(definition, locale, visitor(), false),
);

/** Eigener Einzeleintrag (Block «Einzeleintrag»). */
export async function getCustomGlobal(definition: CustomTypeDefinition) {
  const { api, staff, locale } = await reader();
  return staff ? loadCustomGlobal(definition, locale, api, true) : customGlobalForVisitors(definition, locale);
}

/** Veröffentlichte Seiten (pro übersetzter Sprache) und Profile (in allen Sprachen) für die Sitemap. */
export async function getSitemapEntries() {
  const [pages, profiles, posts] = await Promise.all([
    visitor().collections.pages.find({ pagination: false }),
    visitor().collections.profiles.find({ pagination: false }),
    latestPosts(visitor(), { limit: 100 }),
  ]);
  const pageEntries = await Promise.all(
    pages.docs.map(async (page) => {
      const path = page.slug === "start" ? "/" : `/${page.slug ?? ""}`;
      const locales = await translatedLocales("pages", page.id, "title");
      return { path, locales, lastModified: page.updatedAt };
    }),
  );
  const postEntries = await Promise.all(
    (posts.docs as unknown as Post[]).map(async (post) => ({ path: `/blog/${post.slug ?? ""}`, locales: await translatedLocales("posts", post.id, "title"), lastModified: post.updatedAt })),
  );
  const all = LOCALES.map((locale) => locale.code);
  const customEntries: { path: string; locales: Locale[]; lastModified: Date }[] = [];
  for (const definition of await getCustomTypes()) {
    const api = definition.site ? visitor().collection(definition.slug) : undefined;
    if (!definition.site || !api) {
      continue;
    }
    const entries = (await api.find({ pagination: false })).docs as CustomDoc[];
    if (entries.length > 0) {
      customEntries.push({ path: `/${definition.site.path}`, locales: all, lastModified: entries.reduce((latest, doc) => (doc.updatedAt > latest ? doc.updatedAt : latest), entries[0]?.updatedAt ?? new Date()) });
    }
    for (const doc of entries) {
      const href = customHref(definition, doc);
      if (href) {
        customEntries.push({ path: href, locales: await customTranslations(definition, doc.id), lastModified: doc.updatedAt });
      }
    }
  }
  return [
    ...pageEntries,
    ...customEntries,
    ...postEntries,
    ...(posts.docs.length > 0 ? [{ path: "/blog", locales: all, lastModified: posts.docs[0]?.updatedAt ?? new Date() }] : []),
    ...profiles.docs.map((profile) => ({ path: `/girls/${profile.slug ?? ""}`, locales: all, lastModified: profile.updatedAt })),
  ].map((entry) => ({ ...entry, versions: entry.locales.map((code) => ({ locale: code, url: localePath(code, entry.path) })) }));
}
