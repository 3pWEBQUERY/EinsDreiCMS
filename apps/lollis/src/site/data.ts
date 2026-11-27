/**
 * Daten für die öffentliche Seite. Gelesen wird immer mit den Rechten eines Besuchers
 * (cms.as(null)): nur Veröffentlichtes, nie Entwürfe.
 */
import { cache } from "react";
import { cms } from "../cms";

const visitor = () => cms.as(null);

/** Heutiges Datum in der Schweiz (YYYY-MM-DD) – massgebend für «Diese Woche». */
export function today(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export const getSite = cache(async () => {
  const globals = visitor().globals;
  const [company, promotions, navigation, ageGate] = await Promise.all([
    globals.company.get(),
    globals.promotions.get(),
    globals.navigation.get(),
    globals["age-gate"].get(),
  ]);
  return { company, promotions, navigation, ageGate };
});

export type Site = Awaited<ReturnType<typeof getSite>>;

export const getPage = cache(async (slug: string) => {
  const result = await visitor().collections.pages.find({ where: { slug: { equals: slug } }, limit: 1 });
  return result.docs[0] ?? null;
});

export type Page = NonNullable<Awaited<ReturnType<typeof getPage>>>;

export async function getProfiles(show: "current" | "upcoming", limit: number | null) {
  const day = today();
  const where =
    show === "current"
      ? { and: [{ "presence.from": { lte: day } }, { "presence.until": { gte: day } }] }
      : { or: [{ "presence.from": { gt: day } }, { and: [{ "presence.announce": { equals: true } }, { "presence.from": { exists: false } }] }] };
  const result = await visitor().collections.profiles.find({
    where,
    sort: show === "current" ? ["name"] : ["presence.from", "name"],
    ...(limit ? { limit } : { pagination: false }),
  });
  return result.docs;
}

export type Profile = Awaited<ReturnType<typeof getProfiles>>[number];

export async function getTestimonials(limit: number | null) {
  const result = await visitor().collections.testimonials.find({ sort: ["order", "createdAt"], ...(limit ? { limit } : { pagination: false }) });
  return result.docs;
}

/** Status einer Profilkarte: «Diese Woche», «Ab 2. Dezember» oder «Demnächst». */
export function presenceLabel(profile: Profile): string {
  const day = today();
  const { from, until } = profile.presence;
  if (from && until && from <= day && until >= day) {
    return "Diese Woche";
  }
  if (from && from > day) {
    return `Ab ${new Intl.DateTimeFormat("de-CH", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${from}T00:00:00Z`))}`;
  }
  return "Demnächst";
}

/** Telefonnummer für tel:-Links (nur Ziffern und +). */
export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}
