import { siteSettings } from "@einsdrei/cms";
import type { MetadataRoute } from "next";
import { cms } from "../src/cms";

export const dynamic = "force-dynamic";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const base = (process.env.PUBLIC_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  // Verwaltung → Einstellungen → «Website für Suchmaschinen sperren».
  if ((await siteSettings(cms.as(null))).seo.noIndex) {
    return { rules: [{ userAgent: "*", disallow: ["/"] }] };
  }
  return {
    rules: [{ userAgent: "*", allow: ["/", "/api/v1/files/"], disallow: ["/admin", "/api/", "/altersbestaetigung"] }],
    sitemap: `${base}/sitemap.xml`,
  };
}
