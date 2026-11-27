import type { MetadataRoute } from "next";
import { cms } from "../src/cms";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = (process.env.PUBLIC_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  const pages = (await cms.as(null).collections.pages.find({ pagination: false })).docs;
  return pages.map((page) => ({ url: page.slug === "start" ? `${base}/` : `${base}/${page.slug ?? ""}`, lastModified: page.updatedAt }));
}
