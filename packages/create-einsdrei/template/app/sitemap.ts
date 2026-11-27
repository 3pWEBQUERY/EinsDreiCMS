import type { MetadataRoute } from "next";
import { cms } from "../src/cms";
import { customHref, getCustomTypes, type CustomDoc } from "../src/site";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = (process.env.PUBLIC_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  const pages = (await cms.as(null).collections.pages.find({ pagination: false })).docs;
  const entries: MetadataRoute.Sitemap = [];
  // Eigene Inhaltstypen mit eigenen Seiten (angelegt in der Verwaltung).
  for (const definition of await getCustomTypes()) {
    const api = definition.site ? cms.as(null).collection(definition.slug) : undefined;
    for (const doc of api ? ((await api.find({ pagination: false })).docs as CustomDoc[]) : []) {
      const href = customHref(definition, doc);
      if (href) {
        entries.push({ url: `${base}${href}`, lastModified: doc.updatedAt });
      }
    }
  }
  return [...pages.map((page) => ({ url: page.slug === "start" ? `${base}/` : `${base}/${page.slug ?? ""}`, lastModified: page.updatedAt })), ...entries];
}
