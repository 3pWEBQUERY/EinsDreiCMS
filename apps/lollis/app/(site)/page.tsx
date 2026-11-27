import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Blocks } from "../../blocks/render";
import { getPage, getSite } from "../../src/site/data";

export async function generateMetadata(): Promise<Metadata> {
  const page = await getPage("start");
  if (!page) {
    return {};
  }
  const title = page.seo.title ?? page.title ?? "Lollis";
  const image = page.seo.image?.sources.filter((source) => source.format === "webp").at(-2) ?? page.seo.image?.sources.at(-1);
  return {
    title: { absolute: title },
    description: page.seo.description ?? undefined,
    openGraph: { title, description: page.seo.description ?? undefined, type: "website", locale: "de_CH", ...(image ? { images: [{ url: image.url, width: image.width, height: image.height }] } : {}) },
  };
}

export default async function StartPage() {
  const [page, site] = await Promise.all([getPage("start"), getSite()]);
  if (!page) {
    notFound();
  }
  return <Blocks page={page} site={site} />;
}
