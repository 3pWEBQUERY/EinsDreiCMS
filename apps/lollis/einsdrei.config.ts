/**
 * Inhaltsmodell von lollis.ch. Etappe 2: Seiten (für Verwaltungsbereich und Rechte).
 * Die weiteren Inhaltstypen (Profile, Leistungen, FAQ …) folgen in Etappe 3.
 */
import { defineCollection, defineConfig, field } from "@einsdrei/cms";

const pages = defineCollection({
  slug: "pages",
  labels: { singular: "Seite", plural: "Seiten" },
  fields: {
    title: field.text({ label: "Titel", required: true, maxLength: 120 }),
    slug: field.text({ label: "Adresse", required: true, unique: true, maxLength: 120 }),
  },
  admin: { titleField: "title", columns: ["slug"] },
});

export default defineConfig({
  collections: [pages],
});
