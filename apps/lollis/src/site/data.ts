/**
 * Daten für die öffentliche Seite. Besucher lesen mit `cms.as(null)`: nur Veröffentlichtes.
 * Angemeldete Bearbeitende sehen den Arbeitsstand (Entwürfe) und erhalten den Live-Editor.
 */
import { createMarker, getEditorUser } from "@einsdrei/cms-editor";
import { cache } from "react";
import { cms } from "../cms";

const visitor = () => cms.as(null);

/** Angemeldete Person mit Zugang zur Verwaltung, sonst `null` (Besucher). Einmal pro Anfrage. */
export const getEditor = cache(() => getEditorUser(cms));

/** Markierungen für den Live-Editor – für Besucher leer. */
export const getMarker = cache(async () => createMarker((await getEditor()) !== null));

async function reader() {
  const user = await getEditor();
  return { api: user ? cms.as(user) : visitor(), staff: user !== null };
}

/** Für Bearbeitende: Einträge mit offenem Entwurf im Arbeitsstand zeigen. */
async function working<D extends { id: string; hasDraft: boolean }>(docs: D[], load: (id: string) => Promise<D | null>): Promise<D[]> {
  return Promise.all(docs.map(async (doc) => (doc.hasDraft ? ((await load(doc.id)) ?? doc) : doc)));
}

/** Heutiges Datum in der Schweiz (YYYY-MM-DD) – massgebend für «Diese Woche». */
export function today(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export const getSite = cache(async () => {
  const { api, staff } = await reader();
  const globals = api.globals;
  const options = { draft: staff };
  const [company, promotions, navigation, ageGate] = await Promise.all([
    globals.company.get(options),
    globals.promotions.get(options),
    globals.navigation.get(options),
    globals["age-gate"].get(options),
  ]);
  return { company, promotions, navigation, ageGate };
});

export type Site = Awaited<ReturnType<typeof getSite>>;

export const getPage = cache(async (slug: string) => {
  const { api, staff } = await reader();
  const result = await api.collections.pages.find({ where: { slug: { equals: slug } }, limit: 1 });
  const doc = result.docs[0] ?? null;
  return doc && staff ? ((await api.collections.pages.findById(doc.id, { draft: true })) ?? doc) : doc;
});

export type Page = NonNullable<Awaited<ReturnType<typeof getPage>>>;

export async function getProfiles(show: "current" | "upcoming", limit: number | null) {
  const day = today();
  const where =
    show === "current"
      ? { and: [{ "presence.from": { lte: day } }, { "presence.until": { gte: day } }] }
      : { or: [{ "presence.from": { gt: day } }, { and: [{ "presence.announce": { equals: true } }, { "presence.from": { exists: false } }] }] };
  const { api, staff } = await reader();
  const result = await api.collections.profiles.find({
    where,
    sort: show === "current" ? ["name"] : ["presence.from", "name"],
    ...(limit ? { limit } : { pagination: false }),
  });
  return staff ? working(result.docs, (id) => api.collections.profiles.findById(id, { draft: true })) : result.docs;
}

export type Profile = Awaited<ReturnType<typeof getProfiles>>[number];

export async function getTestimonials(limit: number | null) {
  const { api, staff } = await reader();
  const result = await api.collections.testimonials.find({ sort: ["order", "createdAt"], ...(limit ? { limit } : { pagination: false }) });
  return staff ? working(result.docs, (id) => api.collections.testimonials.findById(id, { draft: true })) : result.docs;
}

/** Status einer Profilkarte: «Diese Woche», «Ab 2. Dezember», «Demnächst» – oder nichts (nicht eingeplant). */
export function presenceLabel(profile: Profile): string | null {
  const day = today();
  const { from, until } = profile.presence;
  if (from && until && from <= day && until >= day) {
    return "Diese Woche";
  }
  if (from && from > day) {
    return `Ab ${new Intl.DateTimeFormat("de-CH", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${from}T00:00:00Z`))}`;
  }
  return profile.presence.announce ? "Demnächst" : null;
}

/** Telefonnummer für tel:-Links (nur Ziffern und +). */
export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}

export async function getServices() {
  const { api, staff } = await reader();
  const result = await api.collections.services.find({ sort: ["order", "name"], pagination: false });
  return staff ? working(result.docs, (id) => api.collections.services.findById(id, { draft: true })) : result.docs;
}

export async function getFaqs() {
  const { api, staff } = await reader();
  const result = await api.collections.faqs.find({ sort: ["order", "createdAt"], pagination: false });
  return staff ? working(result.docs, (id) => api.collections.faqs.findById(id, { draft: true })) : result.docs;
}

export async function getJobs() {
  const { api, staff } = await reader();
  const result = await api.collections.jobs.find({ sort: ["order", "createdAt"], pagination: false });
  return staff ? working(result.docs, (id) => api.collections.jobs.findById(id, { draft: true })) : result.docs;
}

export const getProfile = cache(async (slug: string) => {
  const { api, staff } = await reader();
  const result = await api.collections.profiles.find({ where: { slug: { equals: slug } }, limit: 1 });
  const doc = result.docs[0] ?? null;
  return doc && staff ? ((await api.collections.profiles.findById(doc.id, { draft: true })) ?? doc) : doc;
});

/** Weiterleitung für eine alte Adresse (ohne Schrägstrich am Ende). */
export async function getRedirect(path: string) {
  const result = await visitor().collections.redirects.find({ where: { from: { equals: path } }, limit: 1 });
  return result.docs[0] ?? null;
}

/** Veröffentlichte Seiten und Profile für die Sitemap. */
export async function getSitemapEntries() {
  const [pages, profiles] = await Promise.all([
    visitor().collections.pages.find({ pagination: false }),
    visitor().collections.profiles.find({ pagination: false }),
  ]);
  return { pages: pages.docs, profiles: profiles.docs };
}
