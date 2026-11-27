# Baubericht Etappe 4: Live-Bearbeitung

Stand: 27.11.2026 · `@einsdrei/cms`, neues Paket `@einsdrei/cms-editor`, `@einsdrei/cms-admin`, App `apps/lollis`

## Was gebaut wurde

### Kern (`@einsdrei/cms`)

- **Konflikterkennung:**
  - Speichern nimmt den zuletzt gesehenen Stand mit (`expectedUpdatedAt`), bei Einträgen und Einzeleinträgen.
  - Weicht er ab, meldet der Server `edit_conflict` (HTTP 409) und nennt, wer zuletzt gespeichert hat.
  - Die OpenAPI-Beschreibung ist ergänzt.
- **Sitzung abgelaufen:** Schreiben ohne gültige Anmeldung ergibt 401 statt 403, auch wenn der Browser das abgelaufene Cookie schon verworfen hat.
- **Schema für den Browser:** `clientSchema(config)` beschreibt Inhaltstypen und Felder als reines JSON, ohne Funktionen.

### Live-Editor (`@einsdrei/cms-editor`)

- **Markierungen:**
  - `createMarker(on)` liefert `data-ed-*`-Attribute für Felder, Blöcke und Einträge; für Besucher liefert er nichts.
  - `getEditorUser(cms)` prüft die Sitzung serverseitig.
  - `EditorMount` lädt den Editor nur für Bearbeitende, als eigenen Chunk samt CSS.
- **Leiste** am oberen Rand:
  - Status: gespeichert um …, wird gespeichert, ungespeichert, keine Verbindung, Eingabe prüfen, Sitzung abgelaufen, Konflikt.
  - Schaltflächen: Bearbeiten, Eintrag, Versionen, Werkzeuge des Projekts, Speichern, Veröffentlichen, Verwaltung.
  - «Veröffentlichen» erscheint nur, wenn die Person das Recht dazu hat.
- **Bearbeiten-Modus:**
  - Bearbeitbare Bereiche werden beim Überfahren markiert.
  - **Text** wird direkt an Ort und Stelle getippt; **Rich-Text** über einen eingeblendeten Editor an derselben Stelle (Fett, Kursiv, Zwischentitel, Listen).
  - **Bild:** Klick öffnet die Medienauswahl, mit Hochladen.
  - **Block:** Klick zeigt eine Werkzeugleiste mit Einstellungen (Seitenleiste mit den übrigen Feldern), nach oben, nach unten, duplizieren, entfernen (mit Rückfrage) und Block danach hinzufügen.
- **Sichern:**
  - Automatisch als Entwurf, kurz nach der letzten Eingabe; Besucher sehen weiter den veröffentlichten Stand.
  - «Veröffentlichen» macht die Änderung live und legt eine Version an.
- **Die fünf Zustände aus dem PRD:**
  - **Verlassen der Seite** mit ungesicherten Änderungen: Der Browser fragt nach.
  - **Verbindung weg:** Die Änderungen bleiben und werden erneut gesendet, sobald die Verbindung zurück ist (oder per «Erneut versuchen»).
  - **Ungültige Eingabe:** Die Meldung erscheint am Feld (`aria-invalid`, `aria-errormessage`); «Zum Feld» springt hin.
  - **Sitzung abgelaufen:** Die Anmeldung erscheint im Dialog, die E-Mail ist vorausgefüllt; danach gehen die Änderungen raus.
  - **Frühere Version:** Sie wird in der Seitenleiste «Versionen» als Entwurf zurückgeholt.
- **Konflikt:** Ein Dialog «Gleichzeitig bearbeitet» zeigt, wer gespeichert hat. Wahl: neu laden (eigene Änderungen verwerfen) oder eigene Fassung übernehmen.
- **Tastatur:**
  - Markierte Bereiche sind per Tab erreichbar.
  - Enter bearbeitet, Escape beendet.
  - Dialoge halten den Fokus.
- **Verwaltungsbereich:** Feld-Editoren, Medienauswahl, Bestätigungsdialog und Anmeldung werden aus `@einsdrei/cms-admin` mitgenutzt. Die Anmeldung kann jetzt auch im Dialog erscheinen.

### lollis.ch

- **Bearbeitbar auf der Seite:**
  - Alle Blöcke und Seitentitel.
  - Profile: Name, Untertitel, Beschreibung, Porträt und Galerie.
  - Kundenstimmen, Preise, FAQ und Stellen als einzelne Einträge.
  - Firmendaten (Fusszeile) und der Hinweis in der Kopfzeile.
- **Arbeitsstand:** Bearbeitende sehen ihn (Entwürfe), Besucher den veröffentlichten Stand. Für Bearbeitende entfällt der Altershinweis.
- **Leere Blöcke:** Blöcke, die für Besucher nichts zeigen (z. B. Happy Hour ausgeschaltet), erscheinen für Bearbeitende als Hinweis mit dem Grund. So lassen sie sich auf der Seite auswählen und entfernen.
- **Wochenplan** (Werkzeug in der Leiste): pro Profil «Diese Woche», «Nächste Woche», «Demnächst (ohne Datum)» oder «Nicht eingeplant», mit einem Klick.
  - Wer veröffentlichen darf, bringt die Änderung sofort auf die Seite; die Redaktion speichert einen Entwurf.
  - Damit ist der wöchentliche Profilwechsel aus dem Auftrag gelöst.

## Starten und prüfen

```bash
docker compose up -d
pnpm install
pnpm check                      # Build, Typen, Lint, 128 Tests gegen Postgres
pnpm --filter lollis e2e        # 38 Browser-Tests, davon 12 für die Live-Bearbeitung
pnpm --filter lollis dev        # anmelden unter /admin, dann eine Seite öffnen
```

**Railway:** https://lollis-production.up.railway.app

So geht's:
1. Unter `/admin` anmelden.
2. Eine Seite öffnen, zum Beispiel `/` oder `/preise`. Die Leiste erscheint oben.
3. «Bearbeiten» ist eingeschaltet. Auf einen Text, ein Bild oder einen Block klicken; «Wochenplan» öffnet den Profilwechsel.

## Abnahmekriterien (PRD Etappe 4)

| Kriterium | Beleg (`apps/lollis/e2e/editor.spec.ts`) |
| --- | --- |
| Im HTML für Besucher steckt kein Editor-Code | «Besucher erhalten keinen Editor-Code und keine Markierungen» (HTML und alle ausgelieferten Skripte) |
| Ungespeicherte Änderungen beim Verlassen der Seite | «Zustand: ungespeicherte Änderungen beim Verlassen der Seite werden nachgefragt» |
| Verbindung unterbrochen während des Speicherns | «Zustand: Verbindung unterbrochen während des Speicherns – Änderungen bleiben und gehen danach raus» |
| Ungültige Eingabe am Feld | «Zustand: ungültige Eingabe zeigt den Fehler am Feld, nicht als allgemeine Meldung» |
| Sitzung abgelaufen, ohne Eingaben zu verlieren | «Zustand: Sitzung abgelaufen während des Bearbeitens – erneut anmelden, nichts geht verloren» |
| Zurück zu einer früheren Version | «Zustand: zurück zu einer früheren Version» |
| Laufend als Entwurf, Besucher sehen den veröffentlichten Stand; Veröffentlichen legt Version an | «Text an Ort und Stelle: läuft als Entwurf, …; Veröffentlichen macht ihn live» |
| Konflikt beim gleichzeitigen Bearbeiten | «Konflikt: Zwei Personen bearbeiten gleichzeitig – der Konflikt wird angezeigt statt überschrieben»; Kern: `conflicts.test.ts` |
| Blöcke hinzufügen, verschieben, duplizieren, entfernen; Seitenleiste | «Blöcke: hinzufügen, verschieben, duplizieren, entfernen; Seitenleiste mit den übrigen Feldern» (mit axe) |
| Rechte serverseitig | «Redakteur: speichert Entwürfe, sieht aber kein «Veröffentlichen»»; Kern: `rest.test.ts` «meldet Schreiben ohne Anmeldung mit 401 …» |
| Tastatur | «Tastatur: markierte Felder sind erreichbar, Enter bearbeitet, Escape beendet» |
| lollis.ch: wöchentlicher Profilwechsel in wenigen Klicks | «Wochenplan: Profil mit einem Klick dieser Woche zuordnen – sofort auf der Seite» (mit axe) |

## Offen und Fragen

- **Bildbearbeitung im Editor:** Das Bild wird über die Mediathek gewählt. Zuschneiden oder den Fokuspunkt ändern geht weiterhin in der Verwaltung unter «Medien».
- **Sprachen:** lollis.ch hat nur Deutsch; der Editor bearbeitet die Standardsprache. Mehrsprachige Bearbeitung auf der Seite wird gebaut, wenn ein Projekt sie braucht.
- **Wochenplan:** Er setzt Montag bis Sonntag. Abweichende Tage (z. B. nur Mittwoch–Samstag) gehen weiterhin über das Profil (Seitenleiste oder Verwaltung). Soll der Plan das auch können?
- **Offene Punkte aus Etappe 3** (Stimmungsbild, Firmendaten, Datenschutztext, Impressum) bleiben offen.
