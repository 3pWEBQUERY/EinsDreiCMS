/**
 * Meldungen des Kerns für die englische Oberfläche. Der Kern formuliert Meldungen auf Deutsch (so stehen
 * sie im Code und in Protokollen); an der Schnittstelle werden sie für Bearbeitende mit englischer
 * Oberfläche übersetzt. Platzhalter `{…}` stehen für Werte (Namen, Zahlen), die übernommen werden.
 * Meldungen ohne Eintrag bleiben deutsch – ein Test prüft, dass alle Meldungen des Kerns hier stehen.
 */
import type { UiLocale } from "./ui.js";

const EN: readonly (readonly [string, string])[] = [
  // Validierung
  ["Pflichtfeld", "Required"],
  ["Ungültige Eingabe", "Invalid input"],
  ["Ungültiger Wert (erwartet: Text)", "Invalid value (expected: text)"],
  ["Ungültiger Wert (erwartet: Zahl)", "Invalid value (expected: number)"],
  ["Ungültiger Wert (erwartet: ganze Zahl)", "Invalid value (expected: whole number)"],
  ["Ungültiger Wert (erwartet: Ja/Nein)", "Invalid value (expected: yes/no)"],
  ["Ungültiger Wert (erwartet: Datum)", "Invalid value (expected: date)"],
  ["Ungültiger Wert (erwartet: Liste)", "Invalid value (expected: list)"],
  ["Ungültiger Wert (erwartet: Objekt)", "Invalid value (expected: object)"],
  ["Ungültiger Wert (erwartet: {type})", "Invalid value (expected: {type})"],
  ["Ungültiger Wert", "Invalid value"],
  ["Höchstens {n} Zeichen", "At most {n} characters"],
  ["Höchstens {n} Einträge", "At most {n} entries"],
  ["Mindestens {n} Zeichen", "At least {n} characters"],
  ["Mindestens {n} Einträge", "At least {n} entries"],
  ["Muss kleiner als {n} sein", "Must be less than {n}"],
  ["Muss grösser als {n} sein", "Must be greater than {n}"],
  ["Höchstens {n}", "At most {n}"],
  ["Mindestens {n}", "At least {n}"],
  ["Ungültiges Datum (erwartet JJJJ-MM-TT)", "Invalid date (expected YYYY-MM-DD)"],
  ["Ungültiger Zeitpunkt (erwartet ISO 8601, z. B. 2026-11-27T10:00:00+01:00)", "Invalid timestamp (expected ISO 8601, e.g. 2026-11-27T10:00:00+01:00)"],
  ["Ungültiger Zeitpunkt", "Invalid timestamp"],
  ["Ungültige ID", "Invalid ID"],
  ["Ungültiges Format", "Invalid format"],
  ["Ungültige Auswahl (erlaubt: {values})", "Invalid choice (allowed: {values})"],
  ["Unbekanntes Feld: {name}", "Unknown field: {name}"],
  ["Dieser Wert ist bereits vergeben (Einträge im Papierkorb zählen mit)", "This value is already taken (entries in the trash count too)"],
  ["Der verknüpfte Eintrag existiert nicht", "The linked entry does not exist"],
  ["Unbekannter Blocktyp «{type}»", "Unknown block type «{type}»"],
  ["Unbekannter Blocktyp", "Unknown block type"],
  ["Ungültige E-Mail-Adresse", "Invalid email address"],
  ["Erwartet Ja oder Nein", "Expected yes or no"],
  ["Erwartet «draft» oder «published»", "Expected «draft» or «published»"],
  ["Erwartet «de» oder «en»", "Expected «de» or «en»"],
  ["Erwartet «exclude», «include» oder «only»", "Expected «exclude», «include» or «only»"],
  ["Erwartet eine ganze Zahl ab 1", "Expected a whole number from 1"],
  ["Erwartet eine ganze Zahl von 1 bis {n}", "Expected a whole number from 1 to {n}"],
  ["Erwartet ein Objekt", "Expected an object"],
  ["Erwartet eine Liste von Filtern", "Expected a list of filters"],
  ["Erwartet Operatoren wie { equals: … }", "Expected operators such as { equals: … }"],
  ["Filter muss ein Objekt sein", "Filter must be an object"],
  ["Ungültiger Filter", "Invalid filter"],
  ["Unbekannter Operator", "Unknown operator"],
  ["Unbekanntes Feld oder nicht filterbar", "Unknown field or not filterable"],
  ["Nach Rich-Text kann nicht gefiltert werden", "Rich text cannot be filtered"],
  ["Nach diesem Feld kann nicht sortiert werden", "This field cannot be sorted"],
  ["Bei Mehrfachwerten sind nur «contains» und «exists» möglich", "Fields with several values only support «contains» and «exists»"],
  ["Mehrsprachigkeit ist nicht eingerichtet", "Languages are not set up"],
  ["Unbekannte Sprache «{locale}»", "Unknown language «{locale}»"],
  ["Unbekannte Rolle (erlaubt: {roles})", "Unknown role (allowed: {roles})"],
  ["Name mit 1 bis 100 Zeichen angeben", "Enter a name with 1 to 100 characters"],
  ["Name mit höchstens 100 Zeichen angeben", "Enter a name with at most 100 characters"],
  ["Gültigkeit von 1 bis 365 Tagen angeben", "Enter a validity of 1 to 365 days"],
  ["Das Passwort darf die E-Mail-Adresse nicht enthalten", "The password must not contain the email address"],

  // Einträge
  ["Eintrag «{id}» nicht gefunden.", "Entry «{id}» not found."],
  ["Eintrag «{id}» nicht gefunden oder bereits im Papierkorb.", "Entry «{id}» not found or already in the trash."],
  ["Eintrag «{id}» nicht gefunden (liegt im Papierkorb).", "Entry «{id}» not found (it is in the trash)."],
  ["Eintrag «{id}» liegt nicht im Papierkorb.", "Entry «{id}» is not in the trash."],
  ["Eintrag «{id}» muss zuerst in den Papierkorb gelegt werden.", "Entry «{id}» must be moved to the trash first."],
  ["Eintrag nicht gefunden.", "Entry not found."],
  ["Der Eintrag ist nicht veröffentlicht.", "The entry is not published."],
  ["Dieser Inhaltstyp hat keine Entwürfe; Einträge sind immer veröffentlicht.", "This content type has no drafts; entries are always published."],
  ["Dieser Inhaltstyp hat keine Entwürfe", "This content type has no drafts"],
  ["Version nicht gefunden.", "Version not found."],
  [
    "Dieser Eintrag wurde inzwischen von jemand anderem geändert. Bitte neu laden oder deine Fassung bewusst übernehmen.",
    "Someone else has changed this entry in the meantime. Reload, or deliberately keep your version.",
  ],
  ["Unbekannter Inhaltstyp.", "Unknown content type."],
  ["Unbekannter Einzeleintrag.", "Unknown single entry."],

  // Rechte
  ["Keine Berechtigung: Lesen in «{slug}».", "Not allowed: reading in «{slug}»."],
  ["Keine Berechtigung: Anlegen in «{slug}».", "Not allowed: creating in «{slug}»."],
  ["Keine Berechtigung: Ändern in «{slug}».", "Not allowed: editing in «{slug}»."],
  ["Keine Berechtigung: Veröffentlichen in «{slug}».", "Not allowed: publishing in «{slug}»."],
  ["Keine Berechtigung: Löschen in «{slug}».", "Not allowed: deleting in «{slug}»."],
  ["Keine Berechtigung: Entwürfe in «{slug}».", "Not allowed: drafts in «{slug}»."],
  ["Keine Berechtigung: Papierkorb in «{slug}».", "Not allowed: trash in «{slug}»."],
  ["Keine Berechtigung: Versionen in «{slug}».", "Not allowed: versions in «{slug}»."],
  ["Keine Berechtigung: Versionen von «{slug}».", "Not allowed: versions of «{slug}»."],
  ["Keine Berechtigung: Lesen in der Mediathek.", "Not allowed: viewing the media library."],
  ["Keine Berechtigung: Hochladen in der Mediathek.", "Not allowed: uploading to the media library."],
  ["Keine Berechtigung: Ändern in der Mediathek.", "Not allowed: editing in the media library."],
  ["Keine Berechtigung: Löschen in der Mediathek.", "Not allowed: deleting in the media library."],
  ["Nur Administratoren dürfen Benutzer verwalten.", "Only administrators can manage users."],

  // Anmeldung, Sitzung, Konto
  ["E-Mail oder Passwort ist falsch.", "Email or password is incorrect."],
  ["Das Passwort ist falsch.", "The password is incorrect."],
  ["Dieses Konto ist gesperrt.", "This account is locked."],
  ["Der Code ist ungültig.", "The code is invalid."],
  ["Der Einladungslink ist ungültig oder abgelaufen.", "The invitation link is invalid or has expired."],
  ["Der Link ist ungültig oder abgelaufen.", "The link is invalid or has expired."],
  ["Die Anmeldung ist abgelaufen. Bitte erneut anmelden.", "Your sign-in has expired. Please sign in again."],
  ["Die Sitzung ist abgelaufen. Bitte erneut anmelden.", "Your session has expired. Please sign in again."],
  ["Nicht angemeldet. Bitte anmelden.", "Not signed in. Please sign in."],
  ["Bitte anmelden.", "Please sign in."],
  ["Bitte zuerst die Einrichtung starten.", "Please start the setup first."],
  ["Ungültiges oder abgelaufenes Zugriffstoken.", "Invalid or expired access token."],
  ["Token nicht gefunden oder bereits widerrufen.", "Token not found or already revoked."],
  ["Token nicht gefunden.", "Token not found."],
  ["Benutzer nicht gefunden.", "User not found."],
  ["Für diese E-Mail-Adresse gibt es bereits ein Konto", "An account already exists for this email address"],
  ["Diese Person hat die Einladung bereits angenommen.", "This person has already accepted the invitation."],
  ["Das eigene Konto kann man nicht selbst löschen.", "You cannot delete your own account."],
  ["Die eigene Rolle und den eigenen Zugang kann man nicht selbst ändern.", "You cannot change your own role or access."],
  ["Es muss mindestens ein aktiver Administrator bleiben.", "At least one active administrator must remain."],
  ["Zwei-Faktor-Anmeldung ist bereits eingerichtet.", "Two-factor sign-in is already set up."],
  ["Zwei-Faktor-Anmeldung ist nicht eingerichtet.", "Two-factor sign-in is not set up."],
  ["Zu viele Anmeldeversuche. Bitte später erneut versuchen.", "Too many sign-in attempts. Please try again later."],
  ["Zu viele falsche Codes. Bitte später erneut versuchen.", "Too many incorrect codes. Please try again later."],
  ["Zu viele Anfragen. Bitte später erneut versuchen.", "Too many requests. Please try again later."],
  ["Zu viele Anfragen. Bitte kurz warten.", "Too many requests. Please wait a moment."],

  // Medien
  ["Beschreibe das Bild für Menschen, die es nicht sehen (Alternativtext).", "Describe the image for people who cannot see it (alternative text)."],
  ["Bild nicht gefunden.", "Image not found."],
  ["Datei nicht gefunden.", "File not found."],
  ["Ordner nicht gefunden.", "Folder not found."],
  ["Unbekannter Ordner", "Unknown folder"],
  ["Hier gibt es bereits einen Ordner mit diesem Namen", "A folder with this name already exists here"],
  ["Die Datei ist leer.", "The file is empty."],
  ["Die Datei ist kein lesbares Bild.", "The file is not a readable image."],
  ["Die Datei ist zu gross (höchstens {n} MB).", "The file is too large (at most {n} MB)."],
  ["Die Datei ist zu gross.", "The file is too large."],
  ["Erlaubt sind JPEG, PNG, WebP und AVIF.", "Allowed formats: JPEG, PNG, WebP and AVIF."],
  ["Animierte Bilder werden nicht unterstützt.", "Animated images are not supported."],
  ["Bildgrösse unbekannt.", "Image size unknown."],
  ["Fokuspunkt: x und y zwischen 0 und 1", "Focal point: x and y between 0 and 1"],
  ["Keine Datei ausgewählt.", "No file selected."],
  ["Kein Medienspeicher eingerichtet (Option «media.storage» von createCms).", "No media storage set up (option «media.storage» of createCms)."],

  // Schnittstelle
  ["Anfrage von fremder Herkunft abgelehnt.", "Request from a foreign origin rejected."],
  ["Ungültige Formulardaten.", "Invalid form data."],
  ["Erwartet ein JSON-Objekt.", "Expected a JSON object."],
  ["Ungültiges JSON.", "Invalid JSON."],
  ["Parameter «where» ist kein gültiges JSON.", "Parameter «where» is not valid JSON."],
  ["Methode nicht erlaubt.", "Method not allowed."],
  ["Hochladen braucht die Kopfzeile x-einsdrei-upload: 1.", "Uploading requires the header x-einsdrei-upload: 1."],
  ["Unbekannter Pfad.", "Unknown path."],
  ["Die Anfrage ist zu gross.", "The request is too large."],
  ["Erwartet Content-Type application/json.", "Expected Content-Type application/json."],
  ["Erwartet multipart/form-data.", "Expected multipart/form-data."],
  ["Interner Fehler. Bitte später erneut versuchen.", "Internal error. Please try again later."],
  ["Zu viele Versuche.", "Too many attempts."],
  // Interne Fehler (sollten nicht vorkommen)
  ["Sprachtabelle fehlt", "Language table missing"],
  ["Spalte fehlt in der Sprachtabelle", "Column missing in the language table"],
  ["Übersetzbare Felder ohne Sprache geschrieben.", "Translatable fields written without a language."],
  ["Übersetzbare Liste ohne Sprache geschrieben.", "Translatable list written without a language."],
  ["Der geheime Schlüssel (secret) muss mindestens 32 Zeichen lang sein.", "The secret key must be at least 32 characters long."],
];

interface Pattern {
  regex: RegExp;
  names: string[];
  target: string;
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Vorlagen in reguläre Ausdrücke übersetzen; spezifische (längere) zuerst. */
const PATTERNS: Pattern[] = [...EN]
  .sort((a, b) => b[0].length - a[0].length)
  .map(([source, target]) => {
    const names: string[] = [];
    const regex = new RegExp(
      `^${source
        .split(/(\{\w+\})/)
        .map((part) => {
          const name = /^\{(\w+)\}$/.exec(part)?.[1];
          if (name) {
            names.push(name);
            return "(.+?)";
          }
          return escape(part);
        })
        .join("")}$`,
    );
    return { regex, names, target };
  });

/** Meldung des Kerns in der Sprache der Oberfläche. Unbekannte Meldungen bleiben, wie sie sind. */
export function translateMessage(message: string, locale: UiLocale): string {
  if (locale === "de") {
    return message;
  }
  for (const pattern of PATTERNS) {
    const match = pattern.regex.exec(message);
    if (match) {
      return pattern.target.replace(/\{(\w+)\}/g, (placeholder, name: string) => {
        const index = pattern.names.indexOf(name);
        return index >= 0 ? (match[index + 1] ?? placeholder) : placeholder;
      });
    }
  }
  return message;
}

/** Alle deutschen Vorlagen (für den Test, der prüft, dass jede Meldung des Kerns übersetzt ist). */
export const MESSAGE_TEMPLATES: readonly string[] = EN.map(([source]) => source);
