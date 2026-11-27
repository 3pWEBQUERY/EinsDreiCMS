/**
 * Texte, die nur angemeldete Bearbeitende auf der Seite sehen (Platzhalter leerer Felder, Hinweise zu
 * Blöcken ohne Inhalt, Wochenplan). Sie folgen der Sprache der Verwaltung (Deutsch oder Englisch).
 */
export type StaffLocale = "de" | "en";

const EN: Record<string, string> = {
  Aktionen: "Promotions",
  Einleitung: "Introduction",
  "Einleitung (optional)": "Introduction (optional)",
  Etikett: "Label",
  Firmendaten: "Company details",
  Frage: "Question",
  "Hinweis (optional)": "Notice (optional)",
  "Kurzbeschreibung (optional)": "Short description (optional)",
  "Kurzer Text": "Short text",
  "Kurzer Text (optional)": "Short text (optional)",
  Kundenstimme: "Review",
  Name: "Name",
  Preis: "Price",
  Profil: "Profile",
  Seite: "Page",
  Stelle: "Job",
  Text: "Text",
  "Text (optional)": "Text (optional)",
  Titel: "Title",
  Überschrift: "Heading",
  "Überschrift (optional)": "Heading (optional)",
  Wochenplan: "Weekly plan",
  Formular: "Form",
  Beitrag: "Post",
  Einträge: "Entries",
  Einzeleintrag: "Single entry",
  "Einträge: Inhaltstyp wählen (angelegt in der Verwaltung unter «Inhaltsmodell»). Für Besucher unsichtbar.":
    "Entries: choose a content type (created in the admin under «Content model»). Not visible to visitors.",
  "Einträge: Noch keine veröffentlicht – erfassen in der Verwaltung unter «Inhalte». Für Besucher unsichtbar.":
    "Entries: none published yet – add them in the admin under «Content». Not visible to visitors.",
  "Einzeleintrag: Bitte wählen (angelegt in der Verwaltung unter «Inhaltsmodell»). Für Besucher unsichtbar.":
    "Single entry: please choose one (created in the admin under «Content model»). Not visible to visitors.",
  "Blog: Noch keine Beiträge veröffentlicht – erfassen in der Verwaltung unter «Blog». Für Besucher unsichtbar.":
    "Blog: no posts published yet – add them in the admin under «Blog». Not visible to visitors.",
  "Happy Hour: Noch keine Angebote – erfassen unter «Aktionen». Für Besucher unsichtbar.":
    "Happy hour: no offers yet – add them under «Promotions». Not visible to visitors.",
  "Happy Hour ist ausgeschaltet – einschalten unter «Aktionen». Für Besucher unsichtbar.":
    "Happy hour is switched off – switch it on under «Promotions». Not visible to visitors.",
  "Kundenstimmen: Noch keine veröffentlicht – erfassen in der Verwaltung. Für Besucher unsichtbar.":
    "Reviews: none published yet – add them in the admin. Not visible to visitors.",
  "FAQ: Noch keine Fragen veröffentlicht – erfassen in der Verwaltung. Für Besucher unsichtbar.":
    "FAQ: no questions published yet – add them in the admin. Not visible to visitors.",
};

/** Deutscher Text in der Sprache der Verwaltung (unbekannte Texte bleiben deutsch). */
export function staffText(text: string, locale: StaffLocale): string {
  return locale === "en" ? (EN[text] ?? text) : text;
}
