import { z } from "zod";

const TYPE_NAMES: Record<string, string> = {
  string: "Text",
  number: "Zahl",
  int: "ganze Zahl",
  boolean: "Ja/Nein",
  date: "Datum",
  array: "Liste",
  object: "Objekt",
};

const FORMAT_MESSAGES: Record<string, string> = {
  date: "Ungültiges Datum (erwartet JJJJ-MM-TT)",
  datetime: "Ungültiger Zeitpunkt (erwartet ISO 8601, z. B. 2026-11-27T10:00:00+01:00)",
  uuid: "Ungültige ID",
};

type Issue = Parameters<z.core.$ZodErrorMap>[0];

/** Verständliche Meldungen für Redakteure (Schweizer Schreibweise). */
function message(issue: Issue): string | undefined {
  switch (issue.code) {
    case "invalid_type":
      if (issue.input === null || issue.input === undefined) {
        return "Pflichtfeld";
      }
      return `Ungültiger Wert (erwartet: ${TYPE_NAMES[issue.expected] ?? issue.expected})`;
    case "too_big": {
      const limit = String(issue.maximum);
      if (issue.origin === "string") {
        return `Höchstens ${limit} Zeichen`;
      }
      if (issue.origin === "array") {
        return `Höchstens ${limit} Einträge`;
      }
      return issue.inclusive === false ? `Muss kleiner als ${limit} sein` : `Höchstens ${limit}`;
    }
    case "too_small": {
      const limit = String(issue.minimum);
      if (issue.origin === "string") {
        return `Mindestens ${limit} Zeichen`;
      }
      if (issue.origin === "array") {
        return `Mindestens ${limit} Einträge`;
      }
      return issue.inclusive === false ? `Muss grösser als ${limit} sein` : `Mindestens ${limit}`;
    }
    case "invalid_format":
      return FORMAT_MESSAGES[issue.format] ?? "Ungültiges Format";
    case "invalid_value":
      return `Ungültige Auswahl (erlaubt: ${issue.values.map(String).join(", ")})`;
    case "invalid_union":
      return "Ungültiger Wert";
    case "unrecognized_keys":
      return `Unbekanntes Feld: ${issue.keys.join(", ")}`;
    default:
      return undefined;
  }
}

const fallback = z.locales.de().localeError;

export const errorMap: z.core.$ZodErrorMap = (issue) => message(issue) ?? fallback(issue);
