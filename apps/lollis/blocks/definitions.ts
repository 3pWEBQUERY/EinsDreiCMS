/**
 * Blöcke von lollis.ch: Felddefinitionen (ohne React), damit Konfiguration und
 * Kommandozeile sie laden können. Die Darstellung liegt in blocks/render.tsx.
 */
import { defineBlock, field } from "@einsdrei/cms";

const action = field.group({
  label: { de: "Aktion", en: "Action" },
  fields: {
    label: field.text({ label: { de: "Beschriftung", en: "Label" }, maxLength: 40 }),
    href: field.text({ label: { de: "Ziel (z. B. /girls oder tel:+41…)", en: "Target (e.g. /girls or tel:+41…)" }, maxLength: 300 }),
  },
});

export const hero = defineBlock({
  slug: "hero",
  label: { de: "Stimmungsbild", en: "Hero" },
  fields: {
    eyebrow: field.text({ label: { de: "Etikett über dem Titel", en: "Label above the title" }, maxLength: 40 }),
    heading: field.text({ label: { de: "Überschrift", en: "Heading" }, required: true, maxLength: 120 }),
    text: field.text({ label: { de: "Kurzer Text", en: "Short text" }, maxLength: 300 }),
    image: field.image({ label: { de: "Bild", en: "Image" }, required: true }),
    primary: { ...action, label: { de: "Hauptaktion", en: "Main action" } },
    secondary: { ...action, label: { de: "Zweite Aktion", en: "Second action" } },
  },
});

export const text = defineBlock({
  slug: "text",
  label: { de: "Text", en: "Text" },
  fields: {
    heading: field.text({ label: { de: "Überschrift", en: "Heading" }, maxLength: 120 }),
    body: field.richText({ label: { de: "Text", en: "Text" }, required: true }),
  },
});

export const imageText = defineBlock({
  slug: "imageText",
  label: { de: "Bild und Text", en: "Image and text" },
  fields: {
    heading: field.text({ label: { de: "Überschrift", en: "Heading" }, required: true, maxLength: 120 }),
    body: field.richText({ label: { de: "Text", en: "Text" }, required: true }),
    image: field.image({ label: { de: "Bild", en: "Image" }, required: true }),
    imagePosition: field.select({
      label: { de: "Bild", en: "Image" },
      options: [
        { value: "left", label: { de: "links", en: "left" } },
        { value: "right", label: { de: "rechts", en: "right" } },
      ],
      defaultValue: "left",
    }),
    action,
  },
});

export const gallery = defineBlock({
  slug: "gallery",
  label: { de: "Galerie", en: "Gallery" },
  fields: {
    heading: field.text({ label: { de: "Überschrift", en: "Heading" }, maxLength: 120 }),
    intro: field.text({ label: { de: "Einleitung", en: "Introduction" }, maxLength: 300 }),
    images: field.list({ label: { de: "Bilder", en: "Images" }, minRows: 1, fields: { image: field.image({ label: { de: "Bild", en: "Image" }, required: true }) } }),
    action,
  },
});

export const profiles = defineBlock({
  slug: "profiles",
  label: { de: "Profile", en: "Profiles" },
  fields: {
    heading: field.text({ label: { de: "Überschrift", en: "Heading" }, maxLength: 120 }),
    intro: field.text({ label: { de: "Einleitung", en: "Introduction" }, maxLength: 300 }),
    show: field.select({
      label: { de: "Welche Profile", en: "Which profiles" },
      required: true,
      options: [
        { value: "current", label: { de: "Diese Woche", en: "This week" } },
        { value: "upcoming", label: { de: "Demnächst", en: "Coming soon" } },
      ],
      defaultValue: "current",
    }),
    limit: field.number({ label: { de: "Höchstens (leer = alle)", en: "At most (empty = all)" }, integer: true, min: 1, max: 48 }),
    action,
  },
});

export const happyHour = defineBlock({
  slug: "happyHour",
  label: { de: "Happy-Hour-Hinweis", en: "Happy hour notice" },
  fields: {
    note: field.text({ label: { de: "Hinweis (leer = Text aus «Aktionen»)", en: "Note (empty = text from «Promotions»)" }, maxLength: 200 }),
  },
});

export const testimonials = defineBlock({
  slug: "testimonials",
  label: { de: "Kundenstimmen", en: "Reviews" },
  fields: {
    heading: field.text({ label: { de: "Überschrift", en: "Heading" }, maxLength: 120 }),
    limit: field.number({ label: { de: "Höchstens (leer = alle)", en: "At most (empty = all)" }, integer: true, min: 1, max: 24 }),
  },
});

export const visit = defineBlock({
  slug: "visit",
  label: { de: "Öffnungszeiten und Anfahrt", en: "Opening hours and directions" },
  fields: {
    heading: field.text({ label: { de: "Überschrift", en: "Heading" }, maxLength: 120 }),
    text: field.text({ label: { de: "Kurzer Text", en: "Short text" }, maxLength: 300 }),
  },
});

export const prices = defineBlock({
  slug: "prices",
  label: { de: "Preistabelle", en: "Price table" },
  fields: { heading: field.text({ label: { de: "Überschrift", en: "Heading" }, maxLength: 120 }) },
});

export const faqs = defineBlock({
  slug: "faqs",
  label: { de: "Häufige Fragen", en: "Frequently asked questions" },
  fields: { heading: field.text({ label: { de: "Überschrift", en: "Heading" }, maxLength: 120 }) },
});

export const jobs = defineBlock({
  slug: "jobs",
  label: { de: "Stellenangebote", en: "Jobs" },
  fields: { heading: field.text({ label: { de: "Überschrift", en: "Heading" }, maxLength: 120 }) },
});

/** Formular aus dem Modul Formulare (z. B. Kontakt, Bewerbung). */
export const form = defineBlock({
  slug: "form",
  label: { de: "Formular", en: "Form" },
  fields: {
    heading: field.text({ label: { de: "Überschrift", en: "Heading" }, maxLength: 120 }),
    form: field.relationship({ label: { de: "Formular", en: "Form" }, to: "forms", required: true }),
  },
});

/** Neueste Beiträge aus dem Modul Blog. */
export const posts = defineBlock({
  slug: "posts",
  label: { de: "Neueste Beiträge", en: "Latest posts" },
  fields: {
    heading: field.text({ label: { de: "Überschrift", en: "Heading" }, maxLength: 120 }),
    limit: field.number({ label: { de: "Anzahl", en: "Number" }, integer: true, min: 1, max: 12, defaultValue: 3 }),
  },
});

/** Einträge eines eigenen Inhaltstyps (in der Verwaltung unter «Inhaltsmodell» angelegt). */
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

export const pageBlocks = [hero, text, imageText, gallery, profiles, happyHour, testimonials, visit, prices, faqs, jobs, form, posts, entries, single] as const;
