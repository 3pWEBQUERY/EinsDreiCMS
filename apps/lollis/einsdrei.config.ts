/**
 * Inhaltsmodell von lollis.ch: Deutsch (Standard, Adressen ohne Präfix), Englisch, Französisch, Italienisch.
 * Übersetzbar sind Texte, Blöcke, Navigation und Altershinweis; Namen, Adressen, Preise, Daten und Bilder
 * gelten für alle Sprachen. Fehlt eine Übersetzung, erscheint der deutsche Text.
 * Seiten bestehen aus Blöcken (blocks/definitions.ts); Profile, Preise, FAQ,
 * Kundenstimmen und Stellen sind eigene Inhaltstypen, die Blöcke darstellen.
 */
import { defineCollection, defineConfig, defineGlobal, field } from "@einsdrei/cms";
import { pageBlocks } from "./blocks/definitions";

/** Sprachen der öffentlichen Seite. Deutsch steht ohne Präfix (/preise), die anderen mit (/fr/preise). */
export const LOCALES = [
  { code: "de", label: "Deutsch" },
  { code: "en", label: "English" },
  { code: "fr", label: "Français" },
  { code: "it", label: "Italiano" },
] as const;
export type Locale = (typeof LOCALES)[number]["code"];
export const DEFAULT_LOCALE: Locale = "de";

/** Pfad mit Sprachpräfix: `localePath("fr", "/preise")` → `/fr/preise`, `localePath("fr", "/")` → `/fr`. */
export function localePath(locale: string | undefined, path: string): string {
  if (!locale || locale === DEFAULT_LOCALE) {
    return path;
  }
  return path === "/" ? `/${locale}` : `/${locale}${path}`;
}

const seo = field.group({
  localized: true,
  label: "Suchmaschinen und Link-Vorschau",
  fields: {
    title: field.text({ label: "Titel (leer = Seitentitel)", maxLength: 70 }),
    description: field.text({ label: "Beschreibung", maxLength: 170 }),
    image: field.image({ label: "Vorschaubild" }),
  },
});

const pages = defineCollection({
  slug: "pages",
  labels: { singular: "Seite", plural: "Seiten" },
  fields: {
    title: field.text({ localized: true, label: "Titel", required: true, maxLength: 120 }),
    slug: field.text({ label: "Adresse", required: true, unique: true, maxLength: 120 }),
    intro: field.text({ localized: true, label: "Einleitung", maxLength: 400 }),
    content: field.blocks({ localized: true, label: "Inhalt", blocks: pageBlocks }),
    seo,
  },
  admin: { titleField: "title", columns: ["slug"] },
  url: (doc, { locale }) => (typeof doc.slug === "string" ? localePath(locale, doc.slug === "start" ? "/" : `/${doc.slug}`) : null),
});

const yesNo = (label: string) =>
  field.select({
    label,
    options: [
      { value: "ja", label: "Ja" },
      { value: "nein", label: "Nein" },
    ],
  });

const profiles = defineCollection({
  slug: "profiles",
  labels: { singular: "Profil", plural: "Profile" },
  fields: {
    name: field.text({ label: "Name", required: true, maxLength: 60 }),
    slug: field.text({ label: "Adresse", required: true, unique: true, maxLength: 80 }),
    tagline: field.text({ localized: true, label: "Kurzbeschreibung", maxLength: 160 }),
    // Fotos von Personen verschwinden mit dem endgültig gelöschten Profil – auch aus Versionen und dem Speicher.
    portrait: field.image({ label: "Hauptbild (Hochformat 3:4)", required: true, deleteWithEntry: true }),
    gallery: field.list({ label: "Galerie", fields: { image: field.image({ label: "Bild", required: true, deleteWithEntry: true }) } }),
    description: field.richText({ localized: true, label: "Text" }),
    presence: field.group({
      label: "Anwesenheit",
      fields: {
        from: field.date({ label: "Von", mode: "date", index: true }),
        until: field.date({ label: "Bis", mode: "date", index: true }),
        announce: field.checkbox({ label: "Unter «Demnächst» zeigen, auch ohne Datum" }),
      },
    }),
    details: field.group({
      label: "Angaben",
      fields: {
        age: field.number({ label: "Alter", integer: true, min: 18, max: 99 }),
        height: field.number({ label: "Grösse (cm)", integer: true, min: 100, max: 230 }),
        dressSize: field.text({ label: "Konfektion", maxLength: 20 }),
        bust: field.text({ label: "Oberweite", maxLength: 20 }),
        shoeSize: field.text({ label: "Schuhgrösse", maxLength: 10 }),
        origin: field.text({ localized: true, label: "Herkunft", maxLength: 60 }),
        languages: field.text({ localized: true, label: "Sprachen", maxLength: 160 }),
        tattoo: yesNo("Tattoo"),
        piercing: yesNo("Piercing"),
        smoker: yesNo("Raucherin"),
      },
    }),
    services: field.list({ localized: true, label: "Service (inklusive)", fields: { name: field.text({ label: "Leistung", required: true, maxLength: 80 }) } }),
    extras: field.list({
      localized: true,
      label: "Spezialservice (gegen Aufpreis)",
      fields: {
        name: field.text({ label: "Leistung", required: true, maxLength: 80 }),
        price: field.number({ label: "Aufpreis (CHF)", integer: true, min: 0 }),
      },
    }),
  },
  admin: { titleField: "name", columns: ["slug"] },
  url: (doc, { locale }) => (typeof doc.slug === "string" ? localePath(locale, `/girls/${doc.slug}`) : null),
});

const services = defineCollection({
  slug: "services",
  labels: { singular: "Leistung/Preis", plural: "Leistungen & Preise" },
  fields: {
    name: field.text({ localized: true, label: "Bezeichnung", required: true, maxLength: 80 }),
    category: field.select({
      label: "Bereich",
      required: true,
      index: true,
      options: [
        { value: "visit", label: "Preise im Haus" },
        { value: "escort", label: "Escort" },
        { value: "travel", label: "Anfahrt" },
        { value: "included", label: "Inklusive ab 30 Minuten" },
      ],
    }),
    price: field.number({ label: "Preis (CHF)", integer: true, min: 0 }),
    note: field.text({ localized: true, label: "Hinweis", maxLength: 200 }),
    order: field.number({ label: "Reihenfolge", integer: true, index: true }),
  },
  admin: { titleField: "name", columns: ["category", "price", "order"] },
});

const faqs = defineCollection({
  slug: "faqs",
  labels: { singular: "Frage", plural: "FAQ" },
  fields: {
    question: field.text({ localized: true, label: "Frage", required: true, maxLength: 200 }),
    answer: field.richText({ localized: true, label: "Antwort", required: true }),
    order: field.number({ label: "Reihenfolge", integer: true, index: true }),
  },
  admin: { titleField: "question", columns: ["order"] },
});

const testimonials = defineCollection({
  slug: "testimonials",
  labels: { singular: "Kundenstimme", plural: "Kundenstimmen" },
  fields: {
    author: field.text({ label: "Name", required: true, maxLength: 60 }),
    quote: field.text({ label: "Text", required: true, maxLength: 1200 }),
    order: field.number({ label: "Reihenfolge", integer: true, index: true }),
  },
  admin: { titleField: "author", columns: ["order"] },
});

const jobs = defineCollection({
  slug: "jobs",
  labels: { singular: "Stellenangebot", plural: "Stellenangebote" },
  fields: {
    title: field.text({ localized: true, label: "Titel", required: true, maxLength: 120 }),
    body: field.richText({ localized: true, label: "Beschreibung", required: true }),
    order: field.number({ label: "Reihenfolge", integer: true, index: true }),
  },
  admin: { titleField: "title", columns: ["order"] },
});

const redirects = defineCollection({
  slug: "redirects",
  labels: { singular: "Weiterleitung", plural: "Weiterleitungen" },
  drafts: false,
  fields: {
    from: field.text({ label: "Alte Adresse (z. B. /girl/anka)", required: true, unique: true, maxLength: 300 }),
    to: field.text({ label: "Neue Adresse", required: true, maxLength: 300 }),
    permanent: field.checkbox({ label: "Dauerhaft (für Suchmaschinen)", defaultValue: true }),
  },
  admin: { titleField: "from", columns: ["to"] },
});

const company = defineGlobal({
  slug: "company",
  label: "Firmendaten",
  fields: {
    name: field.text({ label: "Name", required: true, maxLength: 80 }),
    street: field.text({ label: "Strasse", required: true, maxLength: 120 }),
    postalCode: field.text({ label: "PLZ", required: true, maxLength: 10 }),
    city: field.text({ label: "Ort", required: true, maxLength: 80 }),
    country: field.text({ localized: true, label: "Land", maxLength: 60 }),
    phone: field.text({ label: "Telefon (international, z. B. +41 76 211 11 88)", required: true, maxLength: 30 }),
    phoneNote: field.text({ localized: true, label: "Hinweis zum Anruf", maxLength: 120 }),
    email: field.text({ label: "E-Mail", maxLength: 120 }),
    openingHours: field.list({
      localized: true,
      label: "Öffnungszeiten",
      fields: {
        days: field.text({ label: "Tage (z. B. Mo–Do)", required: true, maxLength: 40 }),
        from: field.text({ label: "Von (HH:MM)", required: true, maxLength: 5 }),
        until: field.text({ label: "Bis (HH:MM)", required: true, maxLength: 5 }),
      },
    }),
    mapImage: field.image({ label: "Kartenbild" }),
    mapLink: field.text({ label: "Link zur Karte (Route planen)", maxLength: 500 }),
  },
});

const promotions = defineGlobal({
  slug: "promotions",
  label: "Aktionen",
  fields: {
    happyHour: field.group({
      label: "Happy Hour",
      fields: {
        active: field.checkbox({ label: "Happy Hour anzeigen" }),
        title: field.text({ localized: true, label: "Titel", maxLength: 60 }),
        hours: field.text({ localized: true, label: "Zeit (z. B. 10–14 Uhr)", maxLength: 40 }),
        offers: field.list({
          localized: true,
          label: "Angebote",
          fields: {
            duration: field.text({ label: "Dauer (z. B. 30 Minuten)", required: true, maxLength: 40 }),
            price: field.number({ label: "Preis (CHF)", required: true, integer: true, min: 0 }),
          },
        }),
      },
    }),
    notice: field.text({ localized: true, label: "Hinweis in der Kopfleiste (z. B. TWINT)", maxLength: 160 }),
    priceNotes: field.list({ localized: true, label: "Hinweise zu den Preisen", fields: { text: field.text({ label: "Hinweis", required: true, maxLength: 240 }) } }),
  },
});

const navigation = defineGlobal({
  slug: "navigation",
  label: "Navigation",
  fields: {
    main: field.list({
      localized: true,
      label: "Hauptnavigation",
      fields: { label: field.text({ label: "Beschriftung", required: true, maxLength: 40 }), href: field.text({ label: "Ziel", required: true, maxLength: 200 }) },
    }),
    footer: field.list({
      localized: true,
      label: "Fusszeile",
      fields: { label: field.text({ label: "Beschriftung", required: true, maxLength: 40 }), href: field.text({ label: "Ziel", required: true, maxLength: 200 }) },
    }),
  },
});

const ageGate = defineGlobal({
  slug: "age-gate",
  label: "Altershinweis",
  fields: {
    title: field.text({ localized: true, label: "Titel", required: true, maxLength: 80 }),
    text: field.text({ localized: true, label: "Text", required: true, maxLength: 600 }),
    confirmLabel: field.text({ localized: true, label: "Beschriftung «Eintreten»", required: true, maxLength: 40 }),
    leaveLabel: field.text({ localized: true, label: "Beschriftung «Verlassen»", required: true, maxLength: 40 }),
    leaveUrl: field.text({ label: "Ziel von «Verlassen»", required: true, maxLength: 300 }),
    days: field.number({ label: "Bestätigung gilt (Tage)", required: true, integer: true, min: 1, max: 365, defaultValue: 30 }),
  },
});

export default defineConfig({
  collections: [pages, profiles, services, faqs, testimonials, jobs, redirects],
  globals: [company, promotions, navigation, ageGate],
  localization: { locales: LOCALES, defaultLocale: DEFAULT_LOCALE },
  // Ändert sich die Adresse einer Seite oder eines Profils, entsteht hier automatisch eine Weiterleitung.
  redirects: { collection: "redirects" },
});
