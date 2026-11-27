import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { clientFields, field, localizedText, translateMessage, uiLocaleFromHeader } from "../src/index.js";

const SRC = path.resolve(import.meta.dirname, "../src");
/** Aus Teilen zusammengesetzt; jede mögliche Fassung steht einzeln in der Tabelle (siehe Test unten). */
const ASSEMBLED = new Set([
  'Unbekannter Blocktyp${typeof type === "string" ? ',
  "Keine Berechtigung: X in der Mediathek.",
  "Keine Berechtigung: X in «X».",
  "Eintrag «X» nicht gefundenX.",
]);

/** Nur für Entwickler (Konfiguration, Migrationen, Modell): bleiben deutsch. */
const DEVELOPER_ONLY = ["config/", "migrations/", "model/", "cli/", "db/", "auth/crypto.ts", "data/executor.ts", "media/storage.ts"];

async function sources(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  return entries.filter((entry) => entry.isFile() && entry.name.endsWith(".ts")).map((entry) => path.join(entry.parentPath, entry.name));
}

/** Meldungen in `throw new …Error("…")`, `HttpError(…, "…")` und `message: "…"`; Werte in `${…}` werden zu «X». */
function messagesIn(code: string): string[] {
  const found: string[] = [];
  const pattern = /(?:Error\((?:\d+,\s*"[a-z_]+",\s*)?|message:\s*)(["`])((?:(?!\1)[^\\]|\\.)*?)\1/g;
  for (const match of code.matchAll(pattern)) {
    const text = (match[2] ?? "").replace(/\$\{[^}]*\}/g, "X");
    if (/[A-Za-zÄÖÜäöü]{3,}/.test(text) && !/^[a-z_]+$/.test(text)) {
      found.push(text);
    }
  }
  return found;
}

describe("Oberfläche auf Deutsch und Englisch", () => {
  it("übersetzt jede Meldung des Kerns, die Bearbeitende sehen können, ins Englische", async () => {
    const missing: string[] = [];
    for (const file of await sources(SRC)) {
      const relative = path.relative(SRC, file).replaceAll(path.sep, "/");
      if (DEVELOPER_ONLY.some((prefix) => relative.startsWith(prefix)) || relative.startsWith("i18n/")) {
        continue;
      }
      for (const line of (await readFile(file, "utf8")).split("\n")) {
        if (/ConfigError|MigrationError|Interne (Spalte|Tabelle)/.test(line)) {
          continue;
        }
        for (const message of messagesIn(line)) {
          if (!ASSEMBLED.has(message) && translateMessage(message, "en") === message) {
            missing.push(`${relative}: ${message}`);
          }
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it("übernimmt Werte aus Platzhaltern und lässt Deutsch unverändert", () => {
    expect(translateMessage("Höchstens 120 Zeichen", "en")).toBe("At most 120 characters");
    expect(translateMessage("Keine Berechtigung: Ändern in «pages».", "en")).toBe("Not allowed: editing in «pages».");
    expect(translateMessage("Höchstens 120 Zeichen", "de")).toBe("Höchstens 120 Zeichen");
    expect(translateMessage("Etwas Unbekanntes", "en")).toBe("Etwas Unbekanntes");
    // Zusammengesetzte Meldungen: jede Fassung.
    for (const action of ["Lesen", "Anlegen", "Ändern", "Veröffentlichen", "Löschen"]) {
      expect(translateMessage(`Keine Berechtigung: ${action} in «faqs».`, "en")).toMatch(/^Not allowed: \w+ in «faqs»\.$/);
    }
    for (const action of ["Lesen", "Hochladen", "Ändern", "Löschen"]) {
      expect(translateMessage(`Keine Berechtigung: ${action} in der Mediathek.`, "en")).toMatch(/^Not allowed: /);
    }
    expect(translateMessage("Eintrag «1» nicht gefunden (liegt im Papierkorb).", "en")).toBe("Entry «1» not found (it is in the trash).");
    expect(translateMessage("Unbekannter Blocktyp «hero2»", "en")).toBe("Unknown block type «hero2»");
  });

  it("wählt die Sprache vor der Anmeldung nach dem Browser; Beschriftungen fallen auf Deutsch zurück", () => {
    expect(uiLocaleFromHeader("en-GB,en;q=0.9,de;q=0.8")).toBe("en");
    expect(uiLocaleFromHeader("fr-CH,fr;q=0.9,en;q=0.5")).toBe("en");
    expect(uiLocaleFromHeader("fr-CH")).toBe("de");
    expect(uiLocaleFromHeader(null)).toBe("de");
    expect(localizedText({ de: "Titel", en: "Title" }, "en")).toBe("Title");
    expect(localizedText({ de: "Titel" }, "en")).toBe("Titel");
    expect(localizedText("Titel", "en")).toBe("Titel");
    // Ein Feld, das «label» heisst, bleibt ein Feld.
    const fields = clientFields(
      { action: field.group({ label: { de: "Aktion", en: "Action" }, fields: { label: field.text({ label: { de: "Beschriftung", en: "Label" } }) } }) },
      "en",
    );
    expect(fields).toEqual({ action: { type: "group", label: "Action", fields: { label: { type: "text", label: "Label" } } } });
  });
});
