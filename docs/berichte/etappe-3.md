# Baubericht Etappe 3: Blöcke, Rendering, Entwurf und Versionen, Medien – lollis.ch

Stand: 27.11.2026 · `@einsdrei/cms`, `@einsdrei/cms-admin`, App `apps/lollis`

## Was gebaut wurde

### Kern (`@einsdrei/cms`)

**Entwurf neben dem veröffentlichten Stand**
- Die Tabellen eines Eintrags halten, was Besucher sehen.
- Speichern ohne Veröffentlichen legt bei einem veröffentlichten Eintrag einen Entwurf daneben (Spalte `draft`, pro Sprache). Besucher sehen ihn nie.
- **Veröffentlichen** übernimmt den Entwurf und legt eine Version an.
- **Entwurf verwerfen** und **von der Website nehmen**.
- Lesen mit `draft: true` zeigt den Arbeitsstand, aber nur für Bearbeitende.

**Versionen**
- Tabelle `<tabelle>_versions` pro Inhaltstyp und Einzeleintrag. Jede Version ist der vollständige Stand aller Sprachen.
- Verlauf auflisten und eine Version zurückholen; sie kommt als Entwurf zurück und geht erst mit «Veröffentlichen» live.
- REST: `/versions`, `/versions/<id>/restore`, `/unpublish`, `DELETE /draft`; die OpenAPI-Beschreibung ist ergänzt.

**Blöcke**
- `field.blocks({ blocks: [...] })` und `defineBlock({ slug, version, fields, migrations })`.
- Gespeichert als JSONB `{ id, type, version, …Felder }`, geprüft gegen das Schema des jeweiligen Blocks. Pflichtfelder gelten erst beim Veröffentlichen.
- **Versionsnummer pro Block mit Umwandlungen** (offener Punkt im PRD): Alte Daten werden beim Lesen, beim Speichern und beim Zurückholen alter Versionen in die aktuelle Form gebracht.

**Medien**
- `field.image()` als Fremdschlüssel auf die Mediathek; beim Lesen kommt das Bild mit URL, Alternativtext, Grössen und Fokuspunkt.
- **Hochladen:**
  - Bildgrössen von 320 bis 2560 px, jeweils in AVIF und WebP (sharp).
  - Das Original wird ohne Metadaten gespeichert, also auch ohne GPS-Angaben.
  - Der Alternativtext ist Pflicht.
  - Fokuspunkt, Ordner und Suche.
- **Verwendung:** zeigt, wo ein Bild steckt – im aktuellen Stand, in Entwürfen und in früheren Versionen, auch in Blöcken und Listen.
- **Löschen** entfernt ein Bild überall: aus Einträgen, Entwürfen, Versionen und dem Speicher.
- `deleteWithEntry`: Profilfotos verschwinden mit dem endgültig gelöschten Profil, auch aus Versionen und dem Bucket.
- **Speicher:** lokal oder S3-kompatibel (Railway Bucket). Das Hochladen läuft gestreamt mit harten Grenzen; die Dateien werden öffentlich und dauerhaft zwischengespeichert ausgeliefert.
- **Umbenennen:** Abgeleitete Tabellen (Versionen, Listen, Übersetzungen) folgen der umbenannten Haupttabelle automatisch.

### Verwaltungsbereich (`@einsdrei/cms-admin`)

- **Formular:**
  - «Entwurf speichern», «Als Entwurf speichern», «Veröffentlichen» und «Änderungen veröffentlichen».
  - «Entwurf verwerfen» und «Von der Website nehmen», jeweils mit Bestätigung.
  - Ein Hinweis zeigt, dass ein unveröffentlichter Entwurf existiert.
- **Versionsverlauf** im Formular: Version zurückholen, mit Rückfrage bei ungespeicherten Änderungen.
- **Block-Editor:** Blocktyp wählen und hinzufügen, nach oben und unten schieben, entfernen. Die Felder pro Block nutzen dieselben Formularelemente.
- **Bildfeld** mit Vorschau und Auswahldialog: Mediathek durchsuchen oder direkt hochladen, mit Pflicht-Alternativtext.
- **Mediathek** (neuer Hauptbereich «Medien»):
  - Ordner im Panel, Suche und Hochladen.
  - Raster mit Dateiname und Grösse.
  - Detailseite mit Fokuspunkt (per Klick oder Eingabe in Prozent), Alternativtext, Name und Ordner.
  - Verwendung mit Links zu den Einträgen.
  - Löschen nur für Administratoren, mit Angabe der Verwendung.
- `ConfirmDialog` hat jetzt eine eigene Titel-ID pro Dialog. Vorher bekamen mehrere Dialoge auf einer Seite falsche Namen.

### lollis.ch (`apps/lollis`)

- **Inhaltsmodell:**
  - **Seiten** aus Blöcken: Stimmungsbild, Text, Bild und Text, Galerie, Profile, Happy Hour, Kundenstimmen, Öffnungszeiten und Anfahrt, Preise, FAQ, Stellen.
  - **Profile** mit Galerie, Anwesenheit (von/bis, «Demnächst» auch ohne Datum), Angaben, Service und Spezialservice.
  - **Leistungen & Preise, FAQ, Kundenstimmen, Stellenangebote, Weiterleitungen.**
  - **Globals:** Firmendaten, Aktionen, Navigation, Altershinweis.
- **Einmaliger Import** der bestehenden Seite (`scripts/import-wordpress.ts`):
  - 35 Profile; die 30 nicht mehr aufgeführten kommen als Entwurf.
  - 17 Preise und 31 Inklusivleistungen, 7 FAQ, 4 Kundenstimmen, 1 Stelle.
  - 10 Seiten, 42 Weiterleitungen, rund 230 Bilder.
  - Fehlende Bilder werden übersprungen und gemeldet.
  - `--probe` liest nur, `--falls-leer` ist für den Deploy, `--ab-seiten` setzt nach einem Abbruch fort.
- **Öffentliche Seite** nach `docs/design-lollis.md`:
  - Zwei Themen mit Umschalter; das Thema wird vor dem ersten Zeichnen gesetzt.
  - Fraunces und Inter werden selbst ausgeliefert.
  - Startseite, Girls diese Woche, Girls demnächst, Profil mit Galerie zum Wischen, Preise & Leistungen, Ambiente, Jobs, FAQ, Kontakt, Datenschutz.
  - Seite «nicht gefunden», Sitemap und `robots.txt`.
  - Die alten Adressen leiten dauerhaft weiter.
- **Altershinweis:**
  - Wird vom Server mitgeliefert; der Inhalt dahinter ist unscharf und `inert`.
  - Funktioniert auch ohne JavaScript.
  - Die Bestätigung gilt 30 Tage; die Dauer ist im CMS einstellbar.
  - Gilt auch bei direktem Aufruf eines Profils.

## Starten und prüfen

```bash
docker compose up -d
pnpm install
pnpm check                                # Build, Typen, Lint, 123 Tests gegen Postgres
pnpm --filter lollis e2e                  # 26 Browser-Tests (axe, beide Themen, 375/768/1280 px)
pnpm --filter lollis exec einsdrei migrate
NODE_USE_ENV_PROXY=1 pnpm --filter lollis import:wordpress   # einmalig, dauert 10–20 Minuten
pnpm --filter lollis dev
```

**Railway:** https://lollis-production.up.railway.app (Verwaltung unter `/admin`)
- Bilder liegen im Bucket «medien» (Amsterdam, EU).
- Der Import lief einmal beim Deploy (`--falls-leer`).

## Abnahmekriterien (PRD Etappe 3)

| Kriterium | Beleg |
| --- | --- |
| Eine Seite aus fünf Blöcken wird veröffentlicht, geändert und auf die vorherige Version zurückgesetzt | `acceptance-etappe3.test.ts`: «veröffentlicht eine Seite aus fünf Blöcken», «ändert die Seite als Entwurf …», «veröffentlicht die Änderung und legt Version 2 an», «setzt auf die vorherige Version zurück – erst als Entwurf, dann veröffentlicht»; im Browser `e2e/etappe3.spec.ts` «Block-Editor mit Bildauswahl; Abnahme: fünf Blöcke veröffentlichen, ändern, vorherige Version zurückholen» |
| Besucher sehen nie einen Entwurf | `acceptance-etappe3.test.ts` «Besucher sehen nie einen Entwurf – auch nicht bei einer nie veröffentlichten Seite»; `access.test.ts` «Redakteur ändert einen veröffentlichten Eintrag nur als Entwurf …»; `e2e/pages.spec.ts` «Alte Adressen leiten weiter; Entwürfe und Unbekanntes ergeben «nicht gefunden»» |
| Blöcke tragen eine Versionsnummer, Umwandlung alt → neu | `blocks.test.ts` «wandelt alte Blockdaten beim Lesen und Speichern in die neue Version um» |
| Profile samt Bildern vollständig löschbar, auch aus Versionen und Bucket | `media.test.ts` «löscht beim endgültigen Löschen eines Profils dessen Fotos – auch aus Versionen und dem Speicher», «löscht ein Bild überall …» |
| Bilder in AVIF/WebP mit passenden Grössen | `media.test.ts` «lädt ein Bild hoch: Bildgrössen in AVIF und WebP, ohne Standortangaben, mit Alternativtext» |
| Altershinweis (Auftrag Abschnitt 6) | `e2e/site.spec.ts` «Altershinweis: erster Besuch …», «Altershinweis: nach Ablauf wieder; ohne JavaScript …»; `e2e/pages.spec.ts` «Profil-Detail: … Altershinweis auch bei direktem Aufruf» |
| Jede Seite in beiden Themen, WCAG 2.2 AA | `e2e/site.spec.ts` (Startseite 375/768/1280 px), `e2e/pages.spec.ts` (alle übrigen Seiten), `e2e/etappe3.spec.ts` (Mediathek, Bildauswahl, Block-Editor) |

## Offen und Fragen

- **Stimmungsbild:** Das Ambiente-Foto (Dachzimmer) ersetzt das bisherige Aktfoto (1200 × 600 px). Das alte Bild liegt in der Mediathek. Entscheid Alexander offen.
- **Impressum:** Liegt als Entwurf vor, weil es nicht in der Seitenliste steht. Empfehlung: aufnehmen.
- **Widersprüchliche Firmendaten** auf der alten Seite:
  - **Telefon:** +41 76 211 11 88 oder 76 757 11 88.
  - **E-Mail:** info@, lollisgirls.1.1@gmail.com oder lollis@gmx.ch.
  - **Öffnungszeiten:** «Mo–So 10–24» oder die detaillierten Zeiten. Übernommen sind die Zeiten aus der Fusszeile.
- **Datenschutzerklärung:** Der alte Text spricht von Analyse-Werkzeugen, die die neue Seite nicht nutzt, und verweist aufs Impressum. Er sollte überarbeitet werden.
- **Kundenstimmen:** Sie sind teils sehr explizit. Auswahl in der Verwaltung möglich.
- **Karte:** Bisher Adresse und Link «Route planen». Ein Kartenbild lässt sich in den Firmendaten hochladen.
- **Kontaktformular:** Kommt mit dem Modul «Formulare» (Etappe 6).
- **Video:** Das Ambiente-Video der alten Seite ist nicht übernommen; die Mediathek kennt in dieser Etappe nur Bilder.
- **Wöchentlicher Profilwechsel in wenigen Klicks direkt auf der Seite:** kommt mit der Live-Bearbeitung (Etappe 4). Bis dahin: Anwesenheit im Profil in der Verwaltung setzen.
