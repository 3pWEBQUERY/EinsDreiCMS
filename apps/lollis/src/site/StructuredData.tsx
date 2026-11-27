import type { Site } from "./data";

const DAYS: Record<string, string> = { mo: "Mo", di: "Tu", mi: "We", do: "Th", fr: "Fr", sa: "Sa", so: "Su" };

/**
 * Öffnungszeiten im Format von schema.org («Mo-Th 10:00-24:00»). Die Tage stehen in den Firmendaten als
 * Text («Mo–Do», «Fr, Sa», «Mo–So»); was sich so nicht lesen lässt, wird weggelassen statt geraten.
 */
export function openingHoursSpec(rows: Site["company"]["openingHours"]): string[] {
  const result: string[] = [];
  for (const row of rows) {
    const time = /^\d{2}:\d{2}$/;
    if (!row.days || !row.from || !row.until || !time.test(row.from) || !time.test(row.until)) {
      continue;
    }
    const parts = row.days.toLowerCase().split(/\s*,\s*/);
    const days: string[] = [];
    for (const part of parts) {
      const range = /^([a-z]{2})\.?\s*[–-]\s*([a-z]{2})\.?$/.exec(part);
      const single = /^([a-z]{2})\.?$/.exec(part);
      if (range?.[1] && range[2] && DAYS[range[1]] && DAYS[range[2]]) {
        days.push(`${DAYS[range[1]] ?? ""}-${DAYS[range[2]] ?? ""}`);
      } else if (single?.[1] && DAYS[single[1]]) {
        days.push(DAYS[single[1]] ?? "");
      } else {
        days.length = 0;
        break;
      }
    }
    if (days.length > 0) {
      result.push(`${days.join(",")} ${row.from}-${row.until === "00:00" ? "24:00" : row.until}`);
    }
  }
  return result;
}

/** Angaben zum Betrieb für Suchmaschinen (schema.org LocalBusiness), aus den Firmendaten. */
export function StructuredData({ company, url }: { company: Site["company"]; url: string }) {
  if (!company.name) {
    return null;
  }
  const data = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: company.name,
    url,
    ...(company.phone ? { telephone: company.phone } : {}),
    ...(company.email ? { email: company.email } : {}),
    address: {
      "@type": "PostalAddress",
      ...(company.street ? { streetAddress: company.street } : {}),
      ...(company.postalCode ? { postalCode: company.postalCode } : {}),
      ...(company.city ? { addressLocality: company.city } : {}),
      addressCountry: "CH",
    },
    ...(company.openingHours.length > 0 ? { openingHours: openingHoursSpec(company.openingHours) } : {}),
    ...(company.mapLink ? { hasMap: company.mapLink } : {}),
  };
  // «<» maskieren: der Inhalt kommt aus dem CMS und steht in einem <script>.
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
