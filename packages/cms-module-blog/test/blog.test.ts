import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { defineCollection, defineConfig, field } from "@einsdrei/cms";
import { blogModule, latestPosts, postBySlug, todayIn } from "../src/index.js";
import { setup } from "./helpers.js";

const prefix = (locale: string | undefined) => (locale && locale !== "de" ? `/${locale}` : "");

const config = defineConfig({
  collections: [
    defineCollection({ slug: "redirects", drafts: false, fields: { from: field.text({ required: true, unique: true }), to: field.text({ required: true }), permanent: field.checkbox() } }),
  ],
  modules: [blogModule({ url: (slug, locale) => `${prefix(locale)}/blog/${slug}` })],
  localization: { locales: [{ code: "de", label: "Deutsch" }, { code: "fr", label: "Français" }], defaultLocale: "de" },
  redirects: { collection: "redirects" },
});

const paragraph = (text: string) => ({ type: "doc" as const, content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const shift = (days: number) => new Date(Date.parse(`${todayIn("Europe/Zurich")}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

describe("Modul Blog", () => {
  let env: Awaited<ReturnType<typeof setup<typeof config.collections, typeof config.globals>>>;

  beforeAll(async () => {
    env = await setup(config);
    const { posts, "post-categories": categories } = env.cms.system.collections;
    const news = await categories.create({ data: { name: "Neuigkeiten", slug: "neuigkeiten" } });
    await posts.create({ status: "published", data: { title: "Älterer Beitrag", slug: "aelter", date: shift(-10), body: paragraph("Alt.") } });
    const fresh = await posts.create({ status: "published", data: { title: "Neue Öffnungszeiten", slug: "oeffnungszeiten", date: shift(-1), category: news.id, excerpt: "Ab sofort länger.", body: paragraph("Neu.") } });
    await posts.update({ id: fresh.id, locale: "fr", status: "published", data: { title: "Nouveaux horaires" } });
    await posts.create({ status: "published", data: { title: "Morgen", slug: "morgen", date: shift(1), body: paragraph("Später.") } });
    await posts.create({ data: { title: "Entwurf", slug: "entwurf", date: shift(-2), body: paragraph("Geheim.") } });
  });

  afterAll(async () => {
    await env.teardown();
  });

  it("listet veröffentlichte Beiträge, neueste zuerst – ohne Entwürfe und ohne Datum in der Zukunft", async () => {
    const visitor = env.cms.as(null);
    const result = await latestPosts(visitor);
    expect(result.docs.map((post) => post.slug)).toEqual(["oeffnungszeiten", "aelter"]);
    expect((await latestPosts(visitor, { category: "neuigkeiten" })).docs.map((post) => post.slug)).toEqual(["oeffnungszeiten"]);
    expect((await latestPosts(visitor, { category: "gibt-es-nicht" })).docs).toEqual([]);
    expect((await latestPosts(visitor, { locale: "fr" })).docs.map((post) => post.title)).toEqual(["Nouveaux horaires", "Älterer Beitrag"]);
  });

  it("liefert einen Beitrag nach Adresse; zukünftige und Entwürfe nicht", async () => {
    const visitor = env.cms.as(null);
    expect((await postBySlug(visitor, "oeffnungszeiten"))?.excerpt).toBe("Ab sofort länger.");
    expect(await postBySlug(visitor, "morgen")).toBeNull();
    expect(await postBySlug(visitor, "entwurf")).toBeNull();
  });

  it("neue Adresse eines Beitrags: Weiterleitung entsteht über den Kern, pro übersetzter Sprache", async () => {
    const { posts, redirects } = env.cms.system.collections;
    const [post] = (await posts.find({ where: { slug: { equals: "oeffnungszeiten" } }, limit: 1 })).docs;
    await posts.update({ id: post?.id ?? "", status: "published", data: { slug: "neue-zeiten" } });
    const list = (await redirects.find({ sort: "from" })).docs.map((doc) => `${doc.from ?? ""} → ${doc.to ?? ""}`);
    expect(list).toEqual(["/blog/oeffnungszeiten → /blog/neue-zeiten", "/fr/blog/oeffnungszeiten → /fr/blog/neue-zeiten"]);
  });
});
