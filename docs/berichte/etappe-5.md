# Baubericht Etappe 5: Mehrsprachigkeit, SEO, Zwischenspeicher

Stand: 27.11.2026 · `@einsdrei/cms`, `@einsdrei/cms-admin`, `@einsdrei/cms-editor`, App `apps/lollis`

Vorgabe Alexander: Die öffentliche Seite gibt es auf Deutsch, Englisch, Französisch und Italienisch, die Verwaltung auf Deutsch und Englisch. Eine Seite wird übersetzt und als Entwurf gespeichert.

## Was gebaut wurde

### Kern (`@einsdrei/cms`)

- **Felder nachträglich übersetzbar.** Der Migrations-Generator verschiebt die Werte in die Sprachtabelle und übernimmt sie als Standardsprache, statt sie zu löschen; Listen erhalten eine Spalte `locale`. Entwürfe und Versionen aus der Zeit ohne Sprachen gelten als Standardsprache und lassen sich weiter zurückholen.
- **Veröffentlichen pro Sprache.** Veröffentlicht wird nur der Entwurf der gewählten Sprache (dazu die gemeinsamen Felder); Entwürfe anderer Sprachen bleiben liegen. Etappe 3 hatte alle Sprachen zusammen veröffentlicht.
- **Weiterleitung bei Adressänderung:**
  - Inhaltstypen geben ihre Adresse an (`url`).
  - Ändert sich die veröffentlichte Adresse, entsteht im Inhaltstyp für Weiterleitungen automatisch eine (`redirects` in `defineConfig`), pro übersetzter Sprache.
  - Ketten werden abgekürzt, Schleifen entfernt.
- **Änderungsstand** (Tabelle `einsdrei_changes`):
  - Jede sichtbare Änderung zählt den Stand des Inhaltstyps hoch, aus jedem Prozess.
  - `cms.contentVersions()` liefert die Stände für den Zwischenspeicher.
  - Dazu `onChange`: eine Benachrichtigung nach jedem Speichern, für Module in Etappe 6.
- **Sprache der Oberfläche:**
  - Pro Person einstellbar (`ui_locale`); vor der Anmeldung gilt die Sprache des Browsers.
  - Beschriftungen der Konfiguration sind zweisprachig (`label: { de, en }`).
  - Meldungen der Schnittstelle kommen auf Englisch, wenn die Oberfläche englisch ist. Die Übersetzungen stehen in einer Tabelle, ein Test prüft, dass keine Meldung fehlt.

### Verwaltung und Live-Editor

- **Verwaltung auf Deutsch und Englisch:**
  - Alle Texte, Hinweise, Dialoge und Datumsformate, dazu `<html lang>`.
  - Neue Einstellung im Konto: «Sprache der Verwaltung» mit Deutsch, English oder «Wie im Browser».
- **Live-Editor auf Deutsch und Englisch.**
  - Die Leiste zeigt die Sprache der Seite, z. B. **FR**.
  - Änderungen werden in dieser Sprache gespeichert: Wer unter `/fr/…` bearbeitet, ändert den französischen Text; Deutsch bleibt unberührt.
- **Texte nur für Bearbeitende** in lollis.ch folgen der Sprache der Verwaltung: Platzhalter leerer Felder, Hinweise zu Blöcken ohne Inhalt und der Wochenplan.

### lollis.ch

- **Vier Sprachen:** Deutsch steht ohne Präfix (`/preise`), die anderen Sprachen mit (`/en/…`, `/fr/…`, `/it/…`). `/de/…` leitet dauerhaft auf die Adresse ohne Präfix weiter.
  - Sprachumschalter in der Kopfleiste.
  - Alle festen Texte (Navigation, Profile, Preise, Altershinweis, «nicht gefunden» usw.) stehen in vier Sprachen.
  - Datum und Zahlen erscheinen im Format der jeweiligen Sprache.
- **Übersetzbar:**
  - Seiten mit Blöcken, Profiltexte, Leistungen, FAQ und Stellen.
  - Navigation, Altershinweis, Öffnungszeiten, Aktionen und Preis-Hinweise.
  - Gemeinsam für alle Sprachen bleiben Namen, Adressen, Preise, Daten und Bilder. Kundenstimmen bleiben im Original.
- **Fehlende Übersetzung:**
  - Es erscheint der deutsche Text, als Deutsch ausgezeichnet, mit einem kurzen Hinweis in der Sprache der Seite.
  - Die kanonische Adresse zeigt dann auf die deutsche Seite; die Sprachfassung hat keinen hreflang-Eintrag und steht nicht in der Sitemap.
- **SEO:**
  - Titel, Beschreibung und Vorschaubild pro Seite und Sprache.
  - Kanonische Adressen und hreflang-Angaben mit `x-default`.
  - Sitemap mit allen Sprachfassungen.
  - Strukturierte Daten (schema.org `LocalBusiness`) aus den Firmendaten.
- **Zwischenspeicher:**
  - Besucher erhalten zwischengespeicherte Daten. Der Schlüssel enthält den Änderungsstand, deshalb ist eine Änderung ab der nächsten Anfrage nach dem Veröffentlichen live, auch wenn sie aus einem Skript kommt.
  - Bearbeitende lesen immer frisch.
- **Startseite übersetzt:** Sie liegt auf Englisch, Französisch und Italienisch als Entwurf vor, erstellt mit `scripts/uebersetzung-startseite.ts`; auf Railway lief das Skript einmal beim Deploy.

## Starten und prüfen

```bash
docker compose up -d
pnpm install
pnpm check                      # Build, Typen, Lint, 137 Tests gegen Postgres
pnpm --filter lollis e2e        # 46 Browser-Tests (u. a. Sprachen, Verwaltung auf Englisch)
pnpm --filter lollis exec einsdrei migrate
pnpm --filter lollis dev
```

**Railway:** https://lollis-production.up.railway.app

So geht's:
1. `/fr`, `/en`, `/it` öffnen. Noch ist die Startseite dort auf Deutsch, mit Hinweis, denn die Übersetzung ist ein Entwurf.
2. Unter `/admin` anmelden und `/fr` öffnen. Der Editor zeigt den französischen Entwurf.
3. Den Text prüfen, bei Bedarf anpassen und «Veröffentlichen» wählen. Danach ist die französische Startseite live, mit hreflang-Angaben für Deutsch und Französisch. Englisch und Italienisch gehen gleich unter `/en` und `/it`.
4. Unter «Mein Konto» → «Sprache der Verwaltung» lässt sich auf English umstellen.

## Abnahmekriterien (PRD Etappe 5)

| Kriterium | Beleg |
| --- | --- |
| Eine Seite in Deutsch und Französisch mit korrekten hreflang-Angaben | `e2e/sprachen.spec.ts` «Abnahme: Seite auf Deutsch und Französisch mit hreflang; ohne Übersetzung kanonisch auf Deutsch» (mit axe in allen drei Fällen) |
| Nach dem Veröffentlichen ist die Änderung innert Sekunden live | `e2e/sprachen.spec.ts` «Abnahme: Nach dem Veröffentlichen ist die Änderung innert Sekunden live (Zwischenspeicher wird erneuert)» (Zwischenspeicher vorher gefüllt, Prüfung unter 5 s); Kern `changes.test.ts` «zählt den Änderungsstand pro Inhaltstyp hoch – nur bei sichtbaren Änderungen, für alle Prozesse» |
| Übersetzbare Felder | `localization.test.ts`; `migrations.test.ts` «macht Felder nachträglich übersetzbar: Werte, Listen, Entwürfe und Versionen gelten danach als Standardsprache»; `localization.test.ts` «veröffentlicht nur die gewählte Sprache; Entwürfe anderer Sprachen bleiben liegen» |
| Sprachadressen | `e2e/sprachen.spec.ts` (Präfixe, `/de/…` → 308, Sprachumschalter) |
| Sitemap | `e2e/sprachen.spec.ts` «Sitemap mit Sprachfassungen, robots.txt, strukturierte Daten» |
| Weiterleitungen bei Adressänderung | `changes.test.ts` «legt beim Veröffentlichen einer neuen Adresse eine Weiterleitung an – pro Sprache, ohne Ketten und Schleifen»; `e2e/sprachen.spec.ts` «Neue Adresse beim Veröffentlichen: alte leitet automatisch weiter, in jeder übersetzten Sprache» |
| Live-Bearbeitung pro Sprache | `e2e/sprachen.spec.ts` «Live-Bearbeitung auf /fr speichert Französisch, Deutsch bleibt unberührt» |
| Verwaltung Deutsch und Englisch (Vorgabe Alexander) | `e2e/verwaltung-sprache.spec.ts` (Anmeldung nach Browser, Einstellung im Konto, Editor auf Englisch mit Meldung am Feld); `i18n.test.ts` «übersetzt jede Meldung des Kerns, die Bearbeitende sehen können, ins Englische» |

## Offen und Fragen

- **Übersetzung der Startseite prüfen und veröffentlichen.** Die Texte (Englisch, Französisch, Italienisch) sind sinngemäss übertragen und sollten von jemandem mit Sprachgefühl gelesen werden. Die Suchmaschinen-Beschreibung war auf der alten Seite mitten im Wort abgeschnitten; die Übersetzungen haben eine eigene, vollständige.
- **Übrige Seiten, Profile, Preise, Navigation und Altershinweis** sind noch nicht übersetzt; sie erscheinen auf Deutsch. Navigation und Altershinweis zuerst zu übersetzen, wirkt am meisten. Soll ich das wie bei der Startseite als Entwurf vorbereiten?
- **Adressen pro Sprache** (z. B. `/fr/tarifs` statt `/fr/preise`) sind nicht gebaut; alle Sprachen nutzen dieselbe Adresse.
- **Entwurf verwerfen** gilt für alle Sprachen eines Eintrags zusammen.
- **E-Mails** (Einladung, Passwort zurücksetzen) sind weiterhin deutsch.
- **Namen der Inhaltssprachen** im Editor («Deutsch», «Français» …) erscheinen in der jeweiligen Sprache selbst und werden nicht übersetzt.
