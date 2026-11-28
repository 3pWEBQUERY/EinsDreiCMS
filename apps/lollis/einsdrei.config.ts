/**
 * Inhaltsmodell von lollis.ch: Deutsch (Standard, Adressen ohne Präfix), Englisch, Französisch, Italienisch.
 * Übersetzbar sind Texte, Blöcke, Navigation und Altershinweis; Namen, Adressen, Preise, Daten und Bilder
 * gelten für alle Sprachen. Fehlt eine Übersetzung, erscheint der deutsche Text.
 * Seiten bestehen aus Blöcken (blocks/definitions.ts); Profile, Preise, FAQ,
 * Kundenstimmen und Stellen sind eigene Inhaltstypen, die Blöcke darstellen.
 */
import { defineCollection, defineConfig, defineGlobal, field, type LocalizedText } from "@einsdrei/cms";
import { blogModule } from "@einsdrei/cms-module-blog";
import { formsModule } from "@einsdrei/cms-module-forms";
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
  label: { de: "Suchmaschinen und Link-Vorschau", en: "Search engines and link preview" },
  fields: {
    title: field.text({ label: { de: "Titel (leer = Seitentitel)", en: "Title (empty = page title)" }, maxLength: 70 }),
    description: field.text({ label: { de: "Beschreibung", en: "Description" }, maxLength: 170 }),
    image: field.image({ label: { de: "Vorschaubild", en: "Preview image" } }),
  },
});

const pages = defineCollection({
  slug: "pages",
  labels: { singular: { de: "Seite", en: "Page" }, plural: { de: "Seiten", en: "Pages" } },
  fields: {
    title: field.text({ localized: true, label: { de: "Titel", en: "Title" }, required: true, maxLength: 120 }),
    slug: field.text({ label: { de: "Adresse", en: "Address" }, required: true, unique: true, maxLength: 120 }),
    intro: field.text({ localized: true, label: { de: "Einleitung", en: "Introduction" }, maxLength: 400 }),
    content: field.blocks({ localized: true, label: { de: "Inhalt", en: "Content" }, blocks: pageBlocks }),
    seo,
  },
  admin: { titleField: "title", columns: ["slug"] },
  url: (doc, { locale }) => (typeof doc.slug === "string" ? localePath(locale, doc.slug === "start" ? "/" : `/${doc.slug}`) : null),
});

const yesNo = (label: LocalizedText) =>
  field.select({
    label,
    options: [
      { value: "ja", label: { de: "Ja", en: "Yes" } },
      { value: "nein", label: { de: "Nein", en: "No" } },
    ],
  });

const profiles = defineCollection({
  slug: "profiles",
  labels: { singular: { de: "Profil", en: "Profile" }, plural: { de: "Profile", en: "Profiles" } },
  fields: {
    name: field.text({ label: { de: "Name", en: "Name" }, required: true, maxLength: 60 }),
    slug: field.text({ label: { de: "Adresse", en: "Address" }, required: true, unique: true, maxLength: 80 }),
    tagline: field.text({ localized: true, label: { de: "Kurzbeschreibung", en: "Short description" }, maxLength: 160 }),
    // Fotos von Personen verschwinden mit dem endgültig gelöschten Profil – auch aus Versionen und dem Speicher.
    portrait: field.image({ label: { de: "Hauptbild (Hochformat 3:4)", en: "Main image (portrait 3:4)" }, required: true, deleteWithEntry: true }),
    gallery: field.list({ label: { de: "Galerie", en: "Gallery" }, fields: { image: field.image({ label: { de: "Bild", en: "Image" }, required: true, deleteWithEntry: true }) } }),
    description: field.richText({ localized: true, label: { de: "Text", en: "Text" } }),
    presence: field.group({
      label: { de: "Anwesenheit", en: "Presence" },
      fields: {
        from: field.date({ label: { de: "Von", en: "From" }, mode: "date", index: true }),
        until: field.date({ label: { de: "Bis", en: "Until" }, mode: "date", index: true }),
        announce: field.checkbox({ label: { de: "Unter «Demnächst» zeigen, auch ohne Datum", en: "Show under «Coming soon», even without a date" } }),
      },
    }),
    details: field.group({
      label: { de: "Angaben", en: "Details" },
      fields: {
        age: field.number({ label: { de: "Alter", en: "Age" }, integer: true, min: 18, max: 99 }),
        height: field.number({ label: { de: "Grösse (cm)", en: "Height (cm)" }, integer: true, min: 100, max: 230 }),
        dressSize: field.text({ label: { de: "Konfektion", en: "Dress size" }, maxLength: 20 }),
        bust: field.text({ label: { de: "Oberweite", en: "Bust" }, maxLength: 20 }),
        shoeSize: field.text({ label: { de: "Schuhgrösse", en: "Shoe size" }, maxLength: 10 }),
        origin: field.text({ localized: true, label: { de: "Herkunft", en: "Origin" }, maxLength: 60 }),
        languages: field.text({ localized: true, label: { de: "Sprachen", en: "Languages" }, maxLength: 160 }),
        tattoo: yesNo({ de: "Tattoo", en: "Tattoo" }),
        piercing: yesNo({ de: "Piercing", en: "Piercing" }),
        smoker: yesNo({ de: "Raucherin", en: "Smoker" }),
      },
    }),
    services: field.list({ localized: true, label: { de: "Service (inklusive)", en: "Services (included)" }, fields: { name: field.text({ label: { de: "Leistung", en: "Service" }, required: true, maxLength: 80 }) } }),
    extras: field.list({
      localized: true,
      label: { de: "Spezialservice (gegen Aufpreis)", en: "Special services (surcharge)" },
      fields: {
        name: field.text({ label: { de: "Leistung", en: "Service" }, required: true, maxLength: 80 }),
        price: field.number({ label: { de: "Aufpreis (CHF)", en: "Surcharge (CHF)" }, integer: true, min: 0 }),
      },
    }),
  },
  admin: { titleField: "name", columns: ["slug"] },
  url: (doc, { locale }) => (typeof doc.slug === "string" ? localePath(locale, `/girls/${doc.slug}`) : null),
});

const services = defineCollection({
  slug: "services",
  labels: { singular: { de: "Leistung/Preis", en: "Service/price" }, plural: { de: "Leistungen & Preise", en: "Services & prices" } },
  fields: {
    name: field.text({ localized: true, label: { de: "Bezeichnung", en: "Name" }, required: true, maxLength: 80 }),
    category: field.select({
      label: { de: "Bereich", en: "Section" },
      required: true,
      index: true,
      options: [
        { value: "visit", label: { de: "Preise im Haus", en: "Prices in-house" } },
        { value: "escort", label: { de: "Escort", en: "Escort" } },
        { value: "travel", label: { de: "Anfahrt", en: "Travel" } },
        { value: "included", label: { de: "Inklusive ab 30 Minuten", en: "Included from 30 minutes" } },
      ],
    }),
    price: field.number({ label: { de: "Preis (CHF)", en: "Price (CHF)" }, integer: true, min: 0 }),
    note: field.text({ localized: true, label: { de: "Hinweis", en: "Note" }, maxLength: 200 }),
    order: field.number({ label: { de: "Reihenfolge", en: "Order" }, integer: true, index: true }),
  },
  admin: { titleField: "name", columns: ["category", "price", "order"] },
});

const faqs = defineCollection({
  slug: "faqs",
  labels: { singular: { de: "Frage", en: "Question" }, plural: { de: "FAQ", en: "FAQ" } },
  fields: {
    question: field.text({ localized: true, label: { de: "Frage", en: "Question" }, required: true, maxLength: 200 }),
    answer: field.richText({ localized: true, label: { de: "Antwort", en: "Answer" }, required: true }),
    order: field.number({ label: { de: "Reihenfolge", en: "Order" }, integer: true, index: true }),
  },
  admin: { titleField: "question", columns: ["order"] },
});

const testimonials = defineCollection({
  slug: "testimonials",
  labels: { singular: { de: "Kundenstimme", en: "Review" }, plural: { de: "Kundenstimmen", en: "Reviews" } },
  fields: {
    author: field.text({ label: { de: "Name", en: "Name" }, required: true, maxLength: 60 }),
    quote: field.text({ label: { de: "Text", en: "Text" }, required: true, maxLength: 1200 }),
    order: field.number({ label: { de: "Reihenfolge", en: "Order" }, integer: true, index: true }),
  },
  admin: { titleField: "author", columns: ["order"] },
});

const jobs = defineCollection({
  slug: "jobs",
  labels: { singular: { de: "Stellenangebot", en: "Job" }, plural: { de: "Stellenangebote", en: "Jobs" } },
  fields: {
    title: field.text({ localized: true, label: { de: "Titel", en: "Title" }, required: true, maxLength: 120 }),
    body: field.richText({ localized: true, label: { de: "Beschreibung", en: "Description" }, required: true }),
    order: field.number({ label: { de: "Reihenfolge", en: "Order" }, integer: true, index: true }),
  },
  admin: { titleField: "title", columns: ["order"] },
});

const redirects = defineCollection({
  slug: "redirects",
  labels: { singular: { de: "Weiterleitung", en: "Redirect" }, plural: { de: "Weiterleitungen", en: "Redirects" } },
  drafts: false,
  fields: {
    from: field.text({ label: { de: "Alte Adresse (z. B. /girl/anka)", en: "Old address (e.g. /girl/anka)" }, required: true, unique: true, maxLength: 300 }),
    to: field.text({ label: { de: "Neue Adresse", en: "New address" }, required: true, maxLength: 300 }),
    permanent: field.checkbox({ label: { de: "Dauerhaft (für Suchmaschinen)", en: "Permanent (for search engines)" }, defaultValue: true }),
  },
  admin: { titleField: "from", columns: ["to"] },
});

const company = defineGlobal({
  slug: "company",
  label: { de: "Firmendaten", en: "Company details" },
  fields: {
    name: field.text({ label: { de: "Name", en: "Name" }, required: true, maxLength: 80 }),
    street: field.text({ label: { de: "Strasse", en: "Street" }, required: true, maxLength: 120 }),
    postalCode: field.text({ label: { de: "PLZ", en: "Postcode" }, required: true, maxLength: 10 }),
    city: field.text({ label: { de: "Ort", en: "City" }, required: true, maxLength: 80 }),
    country: field.text({ localized: true, label: { de: "Land", en: "Country" }, maxLength: 60 }),
    phone: field.text({ label: { de: "Telefon (international, z. B. +41 76 211 11 88)", en: "Phone (international, e.g. +41 76 211 11 88)" }, required: true, maxLength: 30 }),
    phoneNote: field.text({ localized: true, label: { de: "Hinweis zum Anruf", en: "Note about calling" }, maxLength: 120 }),
    email: field.text({ label: { de: "E-Mail", en: "Email" }, maxLength: 120 }),
    openingHours: field.list({
      localized: true,
      label: { de: "Öffnungszeiten", en: "Opening hours" },
      fields: {
        days: field.text({ label: { de: "Tage (z. B. Mo–Do)", en: "Days (e.g. Mo–Th)" }, required: true, maxLength: 40 }),
        from: field.text({ label: { de: "Von (HH:MM)", en: "From (HH:MM)" }, required: true, maxLength: 5 }),
        until: field.text({ label: { de: "Bis (HH:MM)", en: "Until (HH:MM)" }, required: true, maxLength: 5 }),
      },
    }),
    mapImage: field.image({ label: { de: "Kartenbild", en: "Map image" } }),
    mapLink: field.text({ label: { de: "Link zur Karte (Route planen)", en: "Map link (get directions)" }, maxLength: 500 }),
  },
});

const promotions = defineGlobal({
  slug: "promotions",
  label: { de: "Aktionen", en: "Promotions" },
  fields: {
    happyHour: field.group({
      label: { de: "Happy Hour", en: "Happy hour" },
      fields: {
        active: field.checkbox({ label: { de: "Happy Hour anzeigen", en: "Show happy hour" } }),
        title: field.text({ localized: true, label: { de: "Titel", en: "Title" }, maxLength: 60 }),
        hours: field.text({ localized: true, label: { de: "Zeit (z. B. 10–14 Uhr)", en: "Time (e.g. 10am–2pm)" }, maxLength: 40 }),
        offers: field.list({
          localized: true,
          label: { de: "Angebote", en: "Offers" },
          fields: {
            duration: field.text({ label: { de: "Dauer (z. B. 30 Minuten)", en: "Duration (e.g. 30 minutes)" }, required: true, maxLength: 40 }),
            price: field.number({ label: { de: "Preis (CHF)", en: "Price (CHF)" }, required: true, integer: true, min: 0 }),
          },
        }),
      },
    }),
    notice: field.text({ localized: true, label: { de: "Hinweis in der Kopfleiste (z. B. TWINT)", en: "Notice in the header (e.g. TWINT)" }, maxLength: 160 }),
    priceNotes: field.list({ localized: true, label: { de: "Hinweise zu den Preisen", en: "Notes on prices" }, fields: { text: field.text({ label: { de: "Hinweis", en: "Note" }, required: true, maxLength: 240 }) } }),
  },
});

const navigation = defineGlobal({
  slug: "navigation",
  label: { de: "Navigation", en: "Navigation" },
  fields: {
    main: field.list({
      localized: true,
      label: { de: "Hauptnavigation", en: "Main navigation" },
      fields: { label: field.text({ label: { de: "Beschriftung", en: "Label" }, required: true, maxLength: 40 }), href: field.text({ label: { de: "Ziel", en: "Target" }, required: true, maxLength: 200 }) },
    }),
    footer: field.list({
      localized: true,
      label: { de: "Fusszeile", en: "Footer" },
      fields: { label: field.text({ label: { de: "Beschriftung", en: "Label" }, required: true, maxLength: 40 }), href: field.text({ label: { de: "Ziel", en: "Target" }, required: true, maxLength: 200 }) },
    }),
  },
});

const ageGate = defineGlobal({
  slug: "age-gate",
  label: { de: "Altershinweis", en: "Age notice" },
  fields: {
    title: field.text({ localized: true, label: { de: "Titel", en: "Title" }, required: true, maxLength: 80 }),
    text: field.text({ localized: true, label: { de: "Text", en: "Text" }, required: true, maxLength: 600 }),
    confirmLabel: field.text({ localized: true, label: { de: "Beschriftung «Eintreten»", en: "Label «Enter»" }, required: true, maxLength: 40 }),
    leaveLabel: field.text({ localized: true, label: { de: "Beschriftung «Verlassen»", en: "Label «Leave»" }, required: true, maxLength: 40 }),
    leaveUrl: field.text({ label: { de: "Ziel von «Verlassen»", en: "Target of «Leave»" }, required: true, maxLength: 300 }),
    days: field.number({ label: { de: "Bestätigung gilt (Tage)", en: "Confirmation valid for (days)" }, required: true, integer: true, min: 1, max: 365, defaultValue: 30 }),
  },
});

export default defineConfig({
  collections: [pages, profiles, services, faqs, testimonials, jobs, redirects],
  globals: [company, promotions, navigation, ageGate],
  // Module: Formulare (Kontakt, Bewerbung, Eingangsliste «Anfragen») und Blog unter /blog.
  modules: [formsModule(), blogModule({ url: (slug, locale) => localePath(locale, `/blog/${slug}`) })],
  localization: { locales: LOCALES, defaultLocale: DEFAULT_LOCALE },
  // Ändert sich die Adresse einer Seite oder eines Profils, entsteht hier automatisch eine Weiterleitung.
  redirects: { collection: "redirects" },
  // Eigene Inhaltstypen (Verwaltung → Inhaltsmodell): Adressen mit Sprachpräfix wie die übrigen Seiten.
  customTypes: { url: (path, locale) => localePath(locale, path) },
  // Einstellungen: Akzentfarben werden gegen die Flächen und die Schrift auf der Farbe geprüft (tokens.css).
  settings: {
    colors: {
      light: { surfaces: ["#faf6f2", "#ffffff"], onAccent: "#ffffff" },
      dark: { surfaces: ["#121013", "#1c181d"], onAccent: "#121013" },
    },
  },
});
