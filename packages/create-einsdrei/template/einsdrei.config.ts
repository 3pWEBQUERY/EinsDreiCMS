/**
 * Inhaltsmodell von {{NAME}}. Struktur im Code, Inhalte in der Verwaltung (/admin) oder direkt auf der Seite.
 * Nach Änderungen: pnpm migrate:generate --name <was> und die Datei in migrations/ einchecken.
 * Eigene Inhaltstypen ohne Code legen Administratoren in der Verwaltung unter «Inhaltsmodell» an.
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

/** Einträge eines eigenen Inhaltstyps (angelegt in der Verwaltung unter «Inhaltsmodell»). */
export const entries = defineBlock({
  slug: "entries",
  label: { de: "Einträge", en: "Entries" },
  fields: {
    heading: field.text({ label: { de: "Überschrift", en: "Heading" }, maxLength: 120 }),
    contentType: field.select({ label: { de: "Inhaltstyp", en: "Content type" }, options: [], optionsFrom: "collections", required: true }),
    limit: field.number({ label: { de: "Anzahl", en: "Number" }, integer: true, min: 1, max: 24, defaultValue: 6 }),
  },
});

/** Inhalt eines eigenen Einzeleintrags. */
export const single = defineBlock({
  slug: "single",
  label: { de: "Einzeleintrag", en: "Single entry" },
  fields: {
    heading: field.text({ label: { de: "Überschrift", en: "Heading" }, maxLength: 120 }),
    contentType: field.select({ label: { de: "Einzeleintrag", en: "Single entry" }, options: [], optionsFrom: "globals", required: true }),
  },
});

const pages = defineCollection({
  slug: "pages",
  labels: { singular: { de: "Seite", en: "Page" }, plural: { de: "Seiten", en: "Pages" } },
  fields: {
    title: field.text({ label: { de: "Titel", en: "Title" }, required: true, maxLength: 120 }),
    slug: field.text({ label: { de: "Adresse (start = Startseite)", en: "Address (start = home)" }, required: true, unique: true, maxLength: 120 }),
    description: field.text({ label: { de: "Beschreibung (Suchmaschinen)", en: "Description (search engines)" }, maxLength: 170 }),
    content: field.blocks({ label: { de: "Inhalt", en: "Content" }, blocks: [text, entries, single] }),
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
  // Verwaltung → Einstellungen: Akzentfarben werden gegen Hintergrund und Schrift geprüft (siehe site.css).
  settings: {
    colors: {
      light: { surfaces: ["#ffffff"], onAccent: "#ffffff" },
      dark: { surfaces: ["#111111"], onAccent: "#111111" },
    },
  },
});
