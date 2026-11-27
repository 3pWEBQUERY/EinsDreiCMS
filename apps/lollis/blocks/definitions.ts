/**
 * Blöcke von lollis.ch: Felddefinitionen (ohne React), damit Konfiguration und
 * Kommandozeile sie laden können. Die Darstellung liegt in blocks/render.tsx.
 */
import { defineBlock, field } from "@einsdrei/cms";

const action = field.group({
  label: "Aktion",
  fields: {
    label: field.text({ label: "Beschriftung", maxLength: 40 }),
    href: field.text({ label: "Ziel (z. B. /girls oder tel:+41…)", maxLength: 300 }),
  },
});

export const hero = defineBlock({
  slug: "hero",
  label: "Stimmungsbild",
  fields: {
    eyebrow: field.text({ label: "Etikett über dem Titel", maxLength: 40 }),
    heading: field.text({ label: "Überschrift", required: true, maxLength: 120 }),
    text: field.text({ label: "Kurzer Text", maxLength: 300 }),
    image: field.image({ label: "Bild", required: true }),
    primary: { ...action, label: "Hauptaktion" },
    secondary: { ...action, label: "Zweite Aktion" },
  },
});

export const text = defineBlock({
  slug: "text",
  label: "Text",
  fields: {
    heading: field.text({ label: "Überschrift", maxLength: 120 }),
    body: field.richText({ label: "Text", required: true }),
  },
});

export const imageText = defineBlock({
  slug: "imageText",
  label: "Bild und Text",
  fields: {
    heading: field.text({ label: "Überschrift", required: true, maxLength: 120 }),
    body: field.richText({ label: "Text", required: true }),
    image: field.image({ label: "Bild", required: true }),
    imagePosition: field.select({
      label: "Bild",
      options: [
        { value: "left", label: "links" },
        { value: "right", label: "rechts" },
      ],
      defaultValue: "left",
    }),
    action,
  },
});

export const gallery = defineBlock({
  slug: "gallery",
  label: "Galerie",
  fields: {
    heading: field.text({ label: "Überschrift", maxLength: 120 }),
    intro: field.text({ label: "Einleitung", maxLength: 300 }),
    images: field.list({ label: "Bilder", minRows: 1, fields: { image: field.image({ label: "Bild", required: true }) } }),
    action,
  },
});

export const profiles = defineBlock({
  slug: "profiles",
  label: "Profile",
  fields: {
    heading: field.text({ label: "Überschrift", maxLength: 120 }),
    intro: field.text({ label: "Einleitung", maxLength: 300 }),
    show: field.select({
      label: "Welche Profile",
      required: true,
      options: [
        { value: "current", label: "Diese Woche" },
        { value: "upcoming", label: "Demnächst" },
      ],
      defaultValue: "current",
    }),
    limit: field.number({ label: "Höchstens (leer = alle)", integer: true, min: 1, max: 48 }),
    action,
  },
});

export const happyHour = defineBlock({
  slug: "happyHour",
  label: "Happy-Hour-Hinweis",
  fields: {
    note: field.text({ label: "Hinweis (leer = Text aus «Aktionen»)", maxLength: 200 }),
  },
});

export const testimonials = defineBlock({
  slug: "testimonials",
  label: "Kundenstimmen",
  fields: {
    heading: field.text({ label: "Überschrift", maxLength: 120 }),
    limit: field.number({ label: "Höchstens (leer = alle)", integer: true, min: 1, max: 24 }),
  },
});

export const visit = defineBlock({
  slug: "visit",
  label: "Öffnungszeiten und Anfahrt",
  fields: {
    heading: field.text({ label: "Überschrift", maxLength: 120 }),
    text: field.text({ label: "Kurzer Text", maxLength: 300 }),
  },
});

export const prices = defineBlock({
  slug: "prices",
  label: "Preistabelle",
  fields: { heading: field.text({ label: "Überschrift", maxLength: 120 }) },
});

export const faqs = defineBlock({
  slug: "faqs",
  label: "Häufige Fragen",
  fields: { heading: field.text({ label: "Überschrift", maxLength: 120 }) },
});

export const jobs = defineBlock({
  slug: "jobs",
  label: "Stellenangebote",
  fields: { heading: field.text({ label: "Überschrift", maxLength: 120 }) },
});

export const pageBlocks = [hero, text, imageText, gallery, profiles, happyHour, testimonials, visit, prices, faqs, jobs] as const;
