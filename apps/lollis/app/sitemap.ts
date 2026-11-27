import type { MetadataRoute } from "next";
import { getSitemapEntries } from "../src/site/data";

export const dynamic = "force-dynamic";

/** Veröffentlichte Seiten und Profile für Suchmaschinen. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = (process.env.PUBLIC_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  const { pages, profiles } = await getSitemapEntries();
  return [
    ...pages.map((page) => ({ url: page.slug === "start" ? `${base}/` : `${base}/${page.slug ?? ""}`, lastModified: page.updatedAt })),
    ...profiles.map((profile) => ({ url: `${base}/girls/${profile.slug ?? ""}`, lastModified: profile.updatedAt })),
  ];
}
