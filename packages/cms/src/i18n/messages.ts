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
  // Eigene Inhaltstypen (Inhaltsmodell in der Verwaltung)
  ["Adresse aus Kleinbuchstaben, Ziffern und Bindestrichen, z. B. «team»", "Address made of lowercase letters, digits and hyphens, e.g. «team»"],
  ["Adresse eines Eintrags: ein eindeutiges Pflicht-Textfeld (nicht übersetzbar) auf oberster Ebene", "Entry address: a unique, required text field (not translatable) at the top level"],
  ["Art fehlt (Inhaltstyp oder Einzeleintrag)", "Kind missing (content type or single entry)"],
  ["Bild: ein Bildfeld auf oberster Ebene wählen", "Image: choose an image field at the top level"],
  ["Das Minimum ist grösser als das Maximum", "The minimum is greater than the maximum"],
  ["Das Projekt hat keine weiteren Sprachen", "The project has no other languages"],
  ["Der Feldtyp lässt sich nach dem Speichern nicht ändern; ein neues Feld anlegen", "The field type cannot be changed after saving; add a new field instead"],
  ["Der Name «{name}» ist auf dieser Ebene doppelt", "The name «{name}» is used twice on this level"],
  ["Der Name «{name}» ist für das System reserviert", "The name «{name}» is reserved for the system"],
  ["Die Art lässt sich nach dem Anlegen nicht ändern", "The kind cannot be changed after creation"],
  ["Die Gruppe ist schon übersetzbar", "The group is already translatable"],
  ["Die Kennung lässt sich nach dem Anlegen nicht ändern", "The identifier cannot be changed after creation"],
  ["Diese Adresse hat schon ein anderer Inhaltstyp", "Another content type already uses this address"],
  ["Diese Einstellung lässt sich nach dem Speichern nicht ändern; ein neues Feld anlegen", "This setting cannot be changed after saving; add a new field instead"],
  ["Diese Kennung hat schon ein Inhaltstyp aus dem Code", "A content type defined in code already uses this identifier"],
  ["Diese Kennung ist für das System reserviert", "This identifier is reserved for the system"],
  ["Diese Kennung ist schon vergeben", "This identifier is already taken"],
  ["Eigene Seiten gibt es nur für Inhaltstypen", "Own pages are only available for content types"],
  ["Feld-ID ist doppelt", "Field ID is used twice"],
  ["Felder lassen sich nicht in eine andere Gruppe oder Liste verschieben", "Fields cannot be moved into another group or list"],
  ["Gruppen sind nie Pflicht; die einzelnen Felder markieren", "Groups are never required; mark the individual fields instead"],
  ["Gruppen und Listen lassen sich höchstens {n} Ebenen tief verschachteln", "Groups and lists can be nested at most {n} levels deep"],
  ["In einer Liste nicht eindeutig möglich", "Not possible as unique inside a list"],
  ["In einer Liste nicht einzeln übersetzbar; die Liste selbst als übersetzbar markieren", "Not translatable individually inside a list; mark the list itself as translatable"],
  ["Inhaltstyp für die Verknüpfung wählen", "Choose the content type to link to"],
  ["Jede Option braucht eine Beschriftung", "Every option needs a label"],
  ["Kennung aus Kleinbuchstaben, Ziffern und Bindestrichen, z. B. «team» oder «faq-themen»", "Identifier made of lowercase letters, digits and hyphens, e.g. «team» or «faq-topics»"],
  ["Kurztext: ein Text- oder Rich-Text-Feld auf oberster Ebene wählen", "Summary: choose a text or rich text field at the top level"],
  ["Name in camelCase: Buchstaben und Ziffern, Beginn mit Kleinbuchstabe, z. B. «telefon» oder «startDatum»", "Name in camelCase: letters and digits, starting with a lowercase letter, e.g. «phone» or «startDate»"],
  ["Name und Übersetzbarkeit nicht gleichzeitig ändern; zuerst das eine speichern", "Do not change the name and translatability at once; save one change first"],
  ["Spalten: nur einfache Felder auf oberster Ebene", "Columns: only simple fields at the top level"],
  ["Titel: ein Textfeld auf oberster Ebene wählen", "Title: choose a text field at the top level"],
  ["Unbekannter Feldtyp", "Unknown field type"],
  ["Ungültige Definition (erwartet: Objekt)", "Invalid definition (expected: object)"],
  ["Ungültige Feld-ID", "Invalid field ID"],
  ["Ungültige Felder (erwartet: Liste)", "Invalid fields (expected: list)"],
  ["Ungültiges Feld (erwartet: Objekt)", "Invalid field (expected: object)"],
  ["Wert «{value}» ist doppelt", "Value «{value}» is used twice"],
  ["Wert «{value}»: Kleinbuchstaben, Ziffern, Bindestrich oder Unterstrich", "Value «{value}»: lowercase letters, digits, hyphen or underscore"],
  ["Mindestens ein Feld anlegen", "Add at least one field"],
  ["Sortieren nach einem einfachen Feld auf oberster Ebene (Text, Zahl, Datum, Auswahl, Ja/Nein)", "Sort by a simple field at the top level (text, number, date, choice, yes/no)"],
  ["Die Planung konnte nicht gespeichert werden.", "The schedule could not be saved."],
  ["Für diesen Eintrag ist keine Veröffentlichung geplant.", "No publication is scheduled for this entry."],
  ["Inhaltstyp «{slug}» nicht gefunden.", "Content type «{slug}» not found."],
  ["Planen darf nur, wer veröffentlichen darf.", "Only people who may publish can schedule."],
  ["Bitte Datum und Uhrzeit angeben.", "Please enter a date and time."],
  ["Der Zeitpunkt muss in der Zukunft liegen.", "The time must be in the future."],
  ["Höchstens {years} Jahre im Voraus.", "At most {years} years ahead."],
  ["Pflichtfelder fehlen oder sind ungültig.", "Required fields are missing or invalid."],
  ["Inhaltstyp «{slug}» gibt es nicht mehr.", "Content type «{slug}» no longer exists."],
  ["Einzeleintrag «{slug}» gibt es nicht mehr.", "Single entry «{slug}» no longer exists."],
  ["Das Änderungsprotokoll sehen nur Administratoren.", "Only administrators can see the change log."],
  ["Sicherung «{id}»: Daten der Tabelle «{table}» fehlen.", "Backup «{id}»: data of table «{table}» is missing."],
  ["Sicherung «{id}» nicht gefunden.", "Backup «{id}» not found."],
  ["Sicherung «{id}» hat ein unbekanntes Format ({format}).", "Backup «{id}» has an unknown format ({format})."],
  ["Zuerst die Migrationen ausführen («einsdrei migrate»); es fehlen: {names}.", "Run the migrations first («einsdrei migrate»); missing: {names}."],
  ["Die Datenbank ist nicht leer (Tabelle «{table}»). Zum Überschreiben --force angeben.", "The database is not empty (table «{table}»). Pass --force to overwrite."],
  [
    "Zurückspielen braucht die Rechte des Datenbank-Eigentümers (Fremdschlüssel während des Einfügens aussetzen).",
    "Restoring needs the rights of the database owner (to suspend foreign keys while inserting).",
  ],
  ["Mindestens ein Unterfeld anlegen", "Add at least one subfield"],
  ["Mindestens eine Option anlegen", "Add at least one option"],
  ["Höchstens {n} Felder", "At most {n} fields"],
  ["Andere Inhaltstypen verknüpfen darauf: {types}. Zuerst diese Felder entfernen.", "Other content types link to it: {types}. Remove those fields first."],
  ["Das Inhaltsmodell wurde inzwischen von jemand anderem geändert. Bitte neu laden.", "Someone else changed the content model in the meantime. Please reload."],
  ["Die Definition passt nicht zum Inhaltsmodell: {detail}", "The definition does not fit the content model: {detail}"],
  ["Die Änderung passt nicht zu den vorhandenen Einträgen: Es fehlen Werte.", "The change does not fit the existing entries: values are missing."],
  ["Die Änderung passt nicht zu den vorhandenen Einträgen: Mehrere Einträge haben denselben Wert.", "The change does not fit the existing entries: several entries have the same value."],
  ["Die Änderung passt nicht zu den vorhandenen Einträgen: Sie verwenden einen Wert, den es danach nicht mehr gibt.", "The change does not fit the existing entries: they use a value that would no longer exist."],
  ["Diese Änderung löscht gespeicherte Werte. Bitte ausdrücklich bestätigen.", "This change deletes saved values. Please confirm explicitly."],
  ["Eigene Inhaltstypen sind noch nicht eingerichtet: Die Migration dafür fehlt (einsdrei migrate:generate, dann einsdrei migrate).", "Custom content types are not set up yet: their migration is missing (einsdrei migrate:generate, then einsdrei migrate)."],
  ["Eigener Inhaltstyp «{slug}» nicht gefunden.", "Custom content type «{slug}» not found."],
  ["Keine Berechtigung: Nur Administratoren ändern das Inhaltsmodell.", "Not allowed: only administrators change the content model."],
  ["Löschen entfernt alle Einträge dieses Typs. Bitte ausdrücklich bestätigen.", "Deleting removes all entries of this type. Please confirm explicitly."],
  ["Eindeutig: Gibt es schon Einträge mit gleichem Wert, schlägt das Speichern fehl.", "Unique: if entries with the same value exist, saving fails."],
  ["Entfernte Optionen: Verwenden Einträge sie noch, schlägt das Speichern fehl.", "Removed options: if entries still use them, saving fails."],
  // Einstellungen der Website
  ["Adresse mit https:// beginnen, z. B. https://instagram.com/lollis", "Start the address with https://, e.g. https://instagram.com/lollis"],
  ["Farbe als Hex-Wert mit sechs Stellen, z. B. #9e1b45", "Colour as a six-digit hex value, e.g. #9e1b45"],
  ["Zu wenig Kontrast zum Hintergrund: {ratio}:1, nötig sind 4.5:1", "Not enough contrast to the background: {ratio}:1, 4.5:1 is required"],
  ["Zu wenig Kontrast zur Schrift auf der Farbe: {ratio}:1, nötig sind 4.5:1", "Not enough contrast to the text on the colour: {ratio}:1, 4.5:1 is required"],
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
