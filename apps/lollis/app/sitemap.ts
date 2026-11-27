import type { MetadataRoute } from "next";
import { DEFAULT_LOCALE, localePath } from "../einsdrei.config";
import { getSitemapEntries } from "../src/site/data";
import { REGION } from "../src/site/i18n";

export const dynamic = "force-dynamic";

/**
 * Veröffentlichte Seiten (pro übersetzter Sprache) und Profile (alle Sprachen) für Suchmaschinen,
 * mit den Sprachfassungen als hreflang-Alternativen.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = (process.env.PUBLIC_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  const entries = await getSitemapEntries();
  return entries.flatMap((entry) => {
    const languages: Record<string, string> = { "x-default": `${base}${localePath(DEFAULT_LOCALE, entry.path)}` };
    for (const version of entry.versions) {
      languages[REGION[version.locale].lang] = `${base}${version.url}`;
    }
    return entry.versions.map((version) => ({ url: `${base}${version.url}`, lastModified: entry.lastModified, alternates: { languages } }));
  });
}
