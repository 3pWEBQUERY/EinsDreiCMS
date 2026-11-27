/**
 * Inhaltsmodell von {{NAME}}. Struktur im Code, Inhalte in der Verwaltung (/admin) oder direkt auf der Seite.
 * Nach Änderungen: pnpm migrate:generate --name <was> und die Datei in migrations/ einchecken.
 */
import { defineBlock, defineCollection, defineConfig, field } from "@einsdrei/cms";
import { blogModule } from "@einsdrei/cms-module-blog";

export const text = defineBlock({
  slug: "text",
  label: { de: "Text", en: "Text" },
  fields: {
    heading: field.text({ label: { de: "Überschrift", en: "Heading" }, maxLength: 120 }),
    body: field.richText({ label: { de: "Text", en: "Text" }, required: true }),
  },
});

const pages = defineCollection({
  slug: "pages",
  labels: { singular: { de: "Seite", en: "Page" }, plural: { de: "Seiten", en: "Pages" } },
  fields: {
    title: field.text({ label: { de: "Titel", en: "Title" }, required: true, maxLength: 120 }),
    slug: field.text({ label: { de: "Adresse (start = Startseite)", en: "Address (start = home)" }, required: true, unique: true, maxLength: 120 }),
    description: field.text({ label: { de: "Beschreibung (Suchmaschinen)", en: "Description (search engines)" }, maxLength: 170 }),
    content: field.blocks({ label: { de: "Inhalt", en: "Content" }, blocks: [text] }),
  },
  admin: { titleField: "title", columns: ["slug"] },
  url: (doc) => (typeof doc.slug === "string" ? (doc.slug === "start" ? "/" : `/${doc.slug}`) : null),
});

const redirects = defineCollection({
  slug: "redirects",
  labels: { singular: { de: "Weiterleitung", en: "Redirect" }, plural: { de: "Weiterleitungen", en: "Redirects" } },
  drafts: false,
  fields: {
    from: field.text({ label: { de: "Alte Adresse", en: "Old address" }, required: true, unique: true, maxLength: 300 }),
    to: field.text({ label: { de: "Neue Adresse", en: "New address" }, required: true, maxLength: 300 }),
    permanent: field.checkbox({ label: { de: "Dauerhaft", en: "Permanent" }, defaultValue: true }),
  },
  admin: { titleField: "from", columns: ["to"] },
});

export default defineConfig({
  collections: [pages, redirects],
  modules: [blogModule({ url: (slug) => `/blog/${slug}` })],
  redirects: { collection: "redirects" },
});
