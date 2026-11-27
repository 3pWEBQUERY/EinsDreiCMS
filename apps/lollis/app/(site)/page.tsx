import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Blocks } from "../../blocks/render";
import { getLocale, getPage, getSite } from "../../src/site/data";
import { REGION } from "../../src/site/i18n";
import { alternates } from "../../src/site/seo";
import { Untranslated } from "../../src/site/Untranslated";

export async function generateMetadata(): Promise<Metadata> {
  const [found, locale] = await Promise.all([getPage("start"), getLocale()]);
  if (!found) {
    return {};
  }
  const page = found.doc;
  const title = page.seo.title ?? page.title ?? "Lollis";
  const image = page.seo.image?.sources.filter((source) => source.format === "webp").at(-2) ?? page.seo.image?.sources.at(-1);
  return {
    title: { absolute: title },
    description: page.seo.description ?? undefined,
    alternates: alternates("/", locale, found.translations),
    openGraph: {
      title,
      description: page.seo.description ?? undefined,
      type: "website",
      locale: REGION[locale].og,
      ...(image ? { images: [{ url: image.url, width: image.width, height: image.height }] } : {}),
    },
  };
}

export default async function StartPage() {
  const [found, site, locale] = await Promise.all([getPage("start"), getSite(), getLocale()]);
  if (!found) {
    notFound();
  }
  return (
    <Untranslated locale={locale} translations={found.translations}>
      <Blocks page={found.doc} site={site} />
    </Untranslated>
  );
}
