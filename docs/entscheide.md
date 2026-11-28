# Entscheide

Ergänzt die «Getroffenen Entscheide» im PRD. Neueste zuoberst.

## 28.11.2026 – Etappe 9: Betrieb und Datenschutz

Auftrag Alexander: mit dem CMS weitermachen; aus der PRD fehlten noch die Punkte unter «Betrieb und Datenschutz». Seine Entscheide: alle vier Punkte (geplantes Veröffentlichen, Änderungsprotokoll, Export und Löschung von Personendaten, Datensicherung), Sicherung mit eigenem Befehl, minutengenaues Veröffentlichen, Anmeldeprotokoll 90 Tage.

| Thema | Entscheid | Begründung |
| --- | --- | --- |
| Änderungsprotokoll | Systemtabelle `einsdrei_audit_log`, geschrieben nach jeder Änderung über dieselbe Stelle wie die Benachrichtigung (Verwaltung, Live-Editor, REST, Skripte). Inhalte, Einzeleinträge, Medien, Benutzer. Lesen nur Administratoren. | Ein Weg für alles, kein zweiter Pfad an den Regeln vorbei. |
| Entwürfe im Protokoll | Speicherungen desselben Eintrags durch dieselbe Person innert 10 Minuten werden zu einer Zeile zusammengefasst (Felder vereinigt). | Der Live-Editor sichert laufend; sonst entstünden Hunderte Zeilen pro Sitzung. |
| Datenschutz im Protokoll | Endgültig gelöschte Einträge verlieren ihren Titel im Protokoll; gelöschte Personen erscheinen als «Gelöschte Person», ihre E-Mail-Adresse verschwindet. | Bilder und Angaben dargestellter Personen müssen vollständig entfernbar sein (PRD lollis.ch). |
| Geplantes Veröffentlichen | Eigene Systemtabelle `einsdrei_scheduled` (pro Eintrag und Sprache), statt einer Spalte in jeder Inhaltstabelle. Planen/Aufheben nur mit Recht «Veröffentlichen». Veröffentlicht wird der dann gespeicherte Stand; im Protokoll steht die Person, die geplant hat, mit «Automatisch (geplant)». | Keine Migration jeder Inhaltstabelle; Rechte wie beim Veröffentlichen. |
| Ausführung | `cms.startJobs()` im laufenden Server: jede Minute fällige Veröffentlichungen, stündlich Aufbewahrung. Eine Datenbank-Sperre (Advisory Lock) lässt bei mehreren Prozessen nur einen arbeiten. Fehler (z. B. Pflichtfeld leer) bleiben beim Eintrag sichtbar und werden nicht wiederholt. Zusätzlich `einsdrei publish:scheduled` für Cron. | Entscheid Alexander: minutengenau, ohne zusätzlichen Dienst. |
| Papierkorb | Ein Eintrag im Papierkorb verliert seine Planung. | Aus dem Papierkorb wird nichts veröffentlicht. |
| Personendaten | Export (JSON) und Löschen nur durch Administratoren. Löschen entfernt Konto, Sitzungen, Token, Wiederherstellungscodes, Anmeldeprotokoll (auch fehlgeschlagene Versuche mit der E-Mail) und Zähler; Inhalte bleiben ohne Autor. Export wird protokolliert. | revDSG/DSGVO; Inhalte gehören dem Kunden, nicht der Person. |
| Aufbewahrung | Anmeldeprotokoll 90 Tage, abgelaufene Sitzungen und Einmal-Token, Zähler nach einem Tag. | Entscheid Alexander (90 Tage). |
| Datensicherung | Eigener Befehl `einsdrei backup` ohne `pg_dump`: alle Tabellen in einem Schnappschuss als JSON-Zeilen (gzip), Mediendateien einmalig unter `files/` (nur Neues kopieren), 30 Sicherungen behalten (lollis.ch). Ziel ist ein eigener Bucket («sicherung», Amsterdam), nicht der Medien-Bucket. | Entscheid Alexander; unabhängig vom Anbieter, kein Postgres-Werkzeug im Container nötig. |
| Getestete Wiederherstellung | `--verify` spielt jede Sicherung in eine temporäre Datenbank zurück (Migrationen, eigene Inhaltstypen, Daten), vergleicht die Zeilen pro Tabelle und prüft alle Dateien; danach wird die Datenbank entfernt. Läuft täglich auf Railway mit. | PRD: «mit getesteter Wiederherstellung» – nicht nur einmal im Test, sondern bei jeder Sicherung. |
| Leiste des Live-Editors | Eigener beschrifteter Bereich statt `<header>`. | Nur ein «banner» pro Seite (axe best-practice). |
| Version | 1.3.0 (neue Funktionen, keine brechende Änderung). Projekte brauchen eine Migration für die zwei neuen Systemtabellen. | Pakete gemeinsam versioniert. |

## 28.11.2026 – Etappe 8: Einstellungen der Website

Auftrag Alexander: eine Seite «Einstellungen» mit Logo-Upload usw., die sofort auf die Website wirkt. Seine Entscheide: Marke, Suchmaschinen, Kontakt und Social, Farben; im Kern für alle Projekte; nur Administratoren. Dazu die offenen Punkte aus Etappe 7: Beschriftungen fr/it, Sortierung der Einträge, Administrator im Beispielprojekt.

| Thema | Entscheid | Begründung |
| --- | --- | --- |
| Ort | Der Kern bringt den Einzeleintrag `site-settings` mit; `defineConfig` fügt ihn hinzu, `settings: false` schaltet ihn ab. Projekte erhalten die Tabellen über ihre Migration. | Wunsch Alexander: für alle Projekte. Als normaler Einzeleintrag gelten Entwurf/Veröffentlichen, Versionen, Sprachen und REST ohne Sonderweg. |
| Inhalt | Marke (Name, Logo hell und dunkel, Favicon), Suchmaschinen (Zusatz im Titel, Beschreibung, Teilen-Bild, Sperre), Social-Links (Netzwerk aus fester Liste, Adresse, Bezeichnung), Akzentfarben für helles und dunkles Design. | Auswahl Alexander. Vom Punkt «Kontakt und Social» sind nur die Social-Links gebaut; Telefon, E-Mail und Adresse stehen bei lollis.ch weiterhin in der Seite Kontakt. Ob sie zusätzlich in die Einstellungen sollen, muss Alexander bestätigen. |
| Farben | Nur die Akzentfarbe, und nur wenn das Projekt die Hintergründe und die Schriftfarbe auf dem Akzent angibt (`settings.colors`). Der Kern prüft WCAG 2.2 AA: mindestens 4.5:1 gegen jeden Hintergrund und gegen die Schrift auf dem Akzent. | Freie Farbwahl ohne Prüfung bricht die Barrierefreiheit. Nur der Akzent ist ohne Neugestaltung austauschbar. |
| Rechte | Lesen öffentlich (veröffentlichter Stand), Ändern und Veröffentlichen nur Administratoren, serverseitig. | Entscheid Alexander. |
| Prüfung | Neuer Hook `validate` für Einzeleinträge, läuft nach Zod im Kern; Meldungen am Feld. Social-Links nur mit `https://`. | Regeln, die mehrere Felder betreffen (Kontrast), gehören in den Kern, nicht in den Browser. |
| Anwendung auf der Website | Über `siteSettings(api, { locale })` bzw. `getSettings()` (lollis, Zwischenspeicher mit Änderungsstand). Fehlt die Tabelle noch, gelten leere Standardwerte. | Wirkt nach dem Speichern sofort; ältere Projekte brechen nicht vor ihrer Migration. |
| Beschriftungen fr/it | Bezeichnungen eigener Typen, Felder und Optionen nehmen weitere Sprachen der Website an; fehlt eine, gilt Deutsch. | Offener Punkt aus Etappe 7. |
| Sortierung | Eigene Typen haben eine Reihenfolge auf der Website: Titel, neueste, älteste, manuell (legt ein Zahlenfeld «Reihenfolge» an) oder nach einem einfachen Feld mit Richtung. | Offener Punkt aus Etappe 7. |
| Version | 1.2.0 (neue Funktionen, keine brechende Änderung). Projekte brauchen die Migration für die Einstellungen. | Pakete gemeinsam versioniert. |
| Live-Bearbeitung sofort sichtbar | Texte und Bilder aus der Seitenleiste erscheinen beim Tippen bzw. Wählen sofort auf der Seite, noch vor dem Sichern. Alles andere (Auswahl, Zahlen, Blöcke verschieben, hinzufügen, entfernen) wird ohne Wartezeit als Entwurf gesichert, und die Seite wird gleich danach neu dargestellt; ein entfernter Block verschwindet sofort. Besucher sehen weiterhin erst den veröffentlichten Stand. | Wunsch Alexander: Änderungen im Editor direkt sehen, nicht erst nach dem Speichern. Entwürfe erzeugen keine Versionen (nur Veröffentlichen), häufiges Sichern ist daher unbedenklich. |

## 27.11.2026 – Etappe 7: Eigene Inhaltstypen und Einzeleinträge in der Verwaltung

Erweiterung nach dem PRD (Etappe 6 abgenommen), Auftrag Alexander: «eigene Inhaltstypen und Einzeleinträge dynamisch und professionell erstellen, inklusive Anbindung an das Frontend und Live-Bearbeitung». Das PRD sieht Struktur im Code vor («Kunden ändern Inhalt, nicht Struktur»); die Abweichung ist bewusst und auf Administratoren begrenzt.

| Thema | Entscheid | Begründung |
| --- | --- | --- |
| Speicherung | Echte Tabellen und Spalten wie bei Typen aus dem Code (gleiches Datenmodell, Filtern, Sortieren, Eindeutigkeit, Verknüpfungen, Übersetzungen, Versionen). Die Definition liegt als JSON in `einsdrei_content_types`. | Entscheid Alexander («Echte Tabellen»). |
| Strukturänderungen | Nicht über Migrationsdateien, sondern vom Kern zur Laufzeit: Plan aus demselben Modellvergleich wie `migrate:generate`, Ausführung unter Sperre in einer Transaktion, jede Änderung mit SQL, Person und Zeitpunkt in `einsdrei_schema_log`. Datenverlust nur mit ausdrücklicher Bestätigung. | Die Regel «Schemaänderungen nur über eingecheckte Migrationen» gilt weiter für alles aus dem Code; eigene Typen sind Daten des Projekts und gehören in die Sicherung der Datenbank, nicht ins Repository. Nachvollziehbarkeit über das Protokoll. |
| Rechte | Nur Administratoren ändern das Inhaltsmodell (Verwaltung und REST `/api/v1/schema`). Einträge eigener Typen folgen den Standardrechten (Redaktion schreibt, Administration veröffentlicht). | Entscheid Alexander. |
| Feste Eigenschaften | Kennung (Slug), Art und Feldtyp sowie Mehrfachwerte, Ziel einer Verknüpfung, Datumsgenauigkeit und «ganze Zahl» bleiben nach dem Anlegen fest; Felder wandern nicht zwischen Gruppen. Umbenennen von Feldern behält die Werte (feste Feld-ID). | Diese Änderungen bräuchten Umwandlungen der Daten, die sich nicht sicher automatisch ableiten lassen. Neues Feld anlegen ist der klare Weg. |
| Code hat Vorrang | Kennungen aus dem Code sind für eigene Typen gesperrt. Kommt später ein Typ mit gleicher Kennung in den Code, wird der eigene Typ ausgeblendet und in der Verwaltung gemeldet (seine Tabellen bleiben). | Der Code ist die verbindliche Quelle; nichts wird still gelöscht. |
| Laufzeit | `cms.config` ist der aktuelle Stand (Code plus eigene Typen); `cms.ready()` lädt neue Strukturen, prüft höchstens einmal pro Sekunde. REST, Verwaltung, Editor und Website rufen es zu Beginn auf. | Mehrere Prozesse (Website, Skripte) übernehmen Änderungen ohne Neustart; im eigenen Prozess sofort. |
| Website | Pro Inhaltstyp wahlweise eigene Seiten: Übersicht `/<adresse>` und Eintrag `/<adresse>/<eintrag>` im Design des Projekts, dazu Blöcke «Einträge» und «Einzeleintrag» (Auswahl der Typen zur Laufzeit über `optionsFrom`). Eine Seite aus dem CMS mit gleicher Adresse hat Vorrang vor der Übersicht. | Entscheid Alexander («Seiten und Blöcke»). Vorrang der Seite erlaubt eine gestaltete Übersicht mit dem Block «Einträge». |
| Beschriftungen | Feldbeschriftungen eigener Typen gibt es auf Deutsch und Englisch (wie die Verwaltung); auf /fr und /it erscheinen sie deutsch. Inhalte übersetzbarer Felder gibt es in allen Sprachen. | Beschriftungen gehören zur Verwaltung (de/en); weitere Sprachen für Beschriftungen wären eine Erweiterung. |
| Version | Kern 1.1.0 (neue Funktion, keine brechende Änderung). Projekte brauchen eine Migration für die zwei neuen Systemtabellen (`migrate:generate`); ohne sie zeigt die Verwaltung einen Hinweis statt Fehler. | Semantische Versionierung; Modul-Schnittstelle unverändert (Version 1). |

## 27.11.2026 – Etappe 6: Paketierung, Module, Projekt-Generator

| Thema | Entscheid | Begründung |
| --- | --- | --- |
| Paketquelle | GitHub Packages (privat). Veröffentlicht unter `@3pwebquery/einsdrei-*`, weil GitHub den Namen des Kontos als Scope verlangt; im Code bleibt `@einsdrei/*` (pnpm-Alias `npm:@3pwebquery/einsdrei-cms@^1.0.0`). | Antwort Alexander; keine Veröffentlichung auf npm. Projekte und Module importieren unverändert `@einsdrei/cms`. |
| Versionen | Alle Pakete gemeinsam (Kern, Verwaltung, Editor, Module, Generator), semantische Versionierung ab 1.0.0. `pnpm release <version>` setzt die Version, der Workflow `release.yml` prüft (Build, Typen, Lint, Tests) und veröffentlicht nur neue Versionen; danach baut er ein neues Projekt aus den veröffentlichten Paketen. | Ein Kern-Update ist ein Versionssprung (PRD); keine Mischstände zwischen Paketen. |
| Modul-Schnittstelle (Version 1) | `defineModule({ name, collections, globals, routes, hooks })`, eingetragen in `defineConfig({ modules })`. Inhaltstypen der Module entstehen über die Migrationen des Projekts. Endpunkte unter `/api/v1/modules/<name>/…` mit Begrenzung und JSON-Körper; Hook `afterChange`; E-Mail über `cms.mailer`. Brechende Änderungen nur mit einer Hauptversion. | Entstanden aus dem, was Blog und Formulare brauchen (PRD). Eigene Feldtypen und Ansichten in der Verwaltung braucht noch kein Modul; sie kommen dazu, wenn ein Modul sie braucht. |
| Module in einsprachigen Projekten | Übersetzbare Felder eines Moduls gelten ohne Mehrsprachigkeit im Projekt als einsprachig. | Ein Modul soll in jedem Projekt laufen. |
| Modul Formulare | Formulare im CMS (Felder, Texte, Empfänger), Eingänge als «Anfragen» (nur das Team liest, Anlegen nur über das Formular). Prüfung auf dem Server mit Meldungen in der Sprache der Seite; Spam-Schutz ohne fremde Dienste (verstecktes Feld, Mindestzeit 3 s, 5 Anfragen pro Adresse und 10 Minuten). E-Mail an die Empfänger, sobald SMTP eingerichtet ist. | Antwort Alexander: «Erst ohne Versand». Keine Daten an Dritte (Captcha-Dienste). |
| Modul Blog | Beiträge (Titel, Adresse, Datum, Kategorie, Titelbild, Kurztext, Text), Kategorien; Beiträge mit Datum in der Zukunft erscheinen erst an diesem Tag. Darstellung im Projekt. | Antwort Alexander: Blog auf lollis.ch. |
| Neues Projekt | `create-einsdrei <ordner> --name "…"` legt ein eigenständiges Projekt an (Seiten aus Blöcken, Blog, Verwaltung, Live-Editor, Schnittstelle, Design-Tokens hell/dunkel). Für die Abnahme unter `projects/beispiel` in diesem Repository, mit Paketen per Version (nicht aus dem Arbeitsbereich). | Antwort Alexander: «Ordner im selben Repository». |
| Änderungsstand | Kennzeichen aus Zähler **und** Zeitpunkt der letzten Änderung. | Nach einer neu angelegten Datenbank (Tests) oder einer zurückgespielten Sicherung beginnen Zähler von vorn; der Zeitpunkt macht den Schlüssel eindeutig. |

## 27.11.2026 – Etappe 5: Mehrsprachigkeit, SEO, Zwischenspeicher

| Thema | Entscheid | Begründung |
| --- | --- | --- |
| Sprachen lollis.ch | Öffentliche Seite Deutsch, Englisch, Französisch, Italienisch; Verwaltung und Editor Deutsch und Englisch. | Vorgabe Alexander (statt «einsprachig Deutsch» im PRD). |
| Sprachadressen | Deutsch ohne Präfix (`/preise`), die anderen mit (`/fr/preise`). `/de/…` leitet dauerhaft auf die Adresse ohne Präfix. Umgesetzt mit `proxy.ts` (Next.js 16), der die Sprache als Kopfzeile weitergibt; die Seiten bleiben, wie sie sind. | Eine Adresse pro Inhalt und Sprache; kein Umbau aller Routen. |
| Adressen (Slugs) | Gelten für alle Sprachen (`/fr/preise`, `/it/girls/lena`). | Einfacher zu pflegen; Weiterleitungen und Wochenplan bleiben sprachunabhängig. Übersetzte Slugs lassen sich später ergänzen. |
| Was übersetzbar ist | Texte, Blöcke, Navigation, Altershinweis, Öffnungszeiten-Tage, Preis-Bezeichnungen, Profil-Texte und Listen. Gemeinsam: Namen, Adressen, Preise, Daten, Bilder. Kundenstimmen bleiben im Original. | Preise und Fotos dürfen sich nicht pro Sprache unterscheiden; Kundenstimmen sind Zitate. |
| Fehlende Übersetzung | Es erscheint der deutsche Text (Rückfall pro Feld, PRD). Eine Seite gilt als übersetzt, sobald sie in der Sprache einen eigenen Titel hat. Nicht übersetzte Seiten: deutscher Inhalt mit `lang="de-CH"`, kurzer Hinweis in der Sprache der Seite, kanonisch die deutsche Seite, kein hreflang-Eintrag, nicht in der Sitemap. | Keine Doppelinhalte für Suchmaschinen; Barrierefreiheit (Sprache des Inhalts ausgezeichnet). |
| Felder nachträglich übersetzbar | Der Migrations-Generator verschiebt die Werte in `<tabelle>_locales` (als Standardsprache), Listen erhalten `locale`. Entwürfe und Versionen aus der Zeit ohne Sprachen gelten als Standardsprache. | Vorhandene Inhalte (Import, Railway) bleiben erhalten. |
| Veröffentlichen pro Sprache | Veröffentlichen übernimmt nur den Entwurf der gewählten Sprache (plus gemeinsame Felder); Entwürfe anderer Sprachen bleiben liegen. Etappe 3 hatte alle Sprachen zusammen veröffentlicht. | Sonst ginge mit einer deutschen Änderung eine ungeprüfte Übersetzung live. |
| Weiterleitung bei Adressänderung | Inhaltstypen geben ihre Adresse an (`url` in `defineCollection`), das Projekt nennt den Inhaltstyp für Weiterleitungen (`redirects` in `defineConfig`). Ändert sich die veröffentlichte Adresse, legt der Kern eine Weiterleitung an, kürzt Ketten ab und vermeidet Schleifen – pro übersetzter Sprache. | PRD «Weiterleitung wird automatisch angelegt». |
| Zwischenspeicher | Daten für Besucher werden zwischengespeichert (`unstable_cache`, Next.js 16 ohne Cache Components). Der Schlüssel enthält den **Änderungsstand** pro Inhaltstyp aus der Tabelle `einsdrei_changes`, den der Kern bei jeder sichtbaren Änderung hochzählt – aus jedem Prozess. Erneuert wird also gezielt, was sich geändert hat, auch nach Skripten (Import) und mit mehreren Instanzen; Bearbeitende lesen immer frisch. | `revalidateTag` erneuert nur im eigenen Prozess und nur aus einer Anfrage heraus; Änderungen aus Skripten blieben unsichtbar. Cache Components hätten den Umbau aller Seiten verlangt (Cookies für Altershinweis, Thema, Bearbeitende). |
| Benachrichtigung nach dem Speichern | `createCms({ onChange })` meldet jede Änderung (Inhaltstyp, Eintrag, sichtbar ja/nein, Adressen davor und danach). | Für Module (Webhooks, Suchindex) in Etappe 6; heute ohne Verwendung in lollis.ch. |
| Strukturierte Daten | schema.org `LocalBusiness` aus den Firmendaten (Adresse, Telefon, Öffnungszeiten, Karte); Öffnungszeiten nur, wenn sie sich eindeutig lesen lassen. | PRD «strukturierte Daten»; nichts raten. |
| Sprache der Verwaltung | Pro Person im Konto wählbar (Deutsch, English, wie im Browser), Spalte `ui_locale`; vor der Anmeldung nach dem Browser. Beschriftungen der Konfiguration zweisprachig (`label: { de, en }`), Rückfall Deutsch. | Vorgabe «Backend Deutsch und Englisch». |
| Meldungen des Kerns | Bleiben im Code deutsch; die Schnittstelle übersetzt sie anhand einer Tabelle (Vorlage mit Platzhaltern) in die Sprache der Oberfläche (`x-einsdrei-locale`, sonst Einstellung, sonst Browser). Ein Test prüft, dass jede Meldung übersetzt ist. | Keine Umstellung der rund 60 Fehlerstellen; eine Stelle für alle Übersetzungen. |
| Übersetzung Startseite | Startseite auf Englisch, Französisch und Italienisch übersetzt und als **Entwurf** gespeichert (`scripts/uebersetzung-startseite.ts`); Veröffentlichen nach Prüfung durch Alexander oder den Kunden. | Antwort Alexander: «Du übersetzt eine Seite». |

## 27.11.2026 – Etappe 4: Live-Bearbeitung

| Thema | Entscheid | Begründung |
| --- | --- | --- |
| Kein Editor-Code für Besucher | Markierungen (`data-ed-*`) entstehen nur, wenn eine angemeldete Person mit Zugang zur Verwaltung die Seite aufruft (`createMarker(on)`). Der Editor steckt in einem eigenen Paket `@einsdrei/cms-editor` und wird erst im Browser von Bearbeitenden nachgeladen (eigener Chunk, auch das CSS). | PRD: Besucher erhalten nichts davon ausgeliefert. Browser-Test prüft HTML und alle ausgelieferten Skripte. |
| Bearbeiten an Ort und Stelle | Einfacher Text direkt im DOM (`contenteditable="plaintext-only"`), Rich-Text mit einem eingeblendeten Tiptap-Editor an derselben Stelle, Bilder über die Medienauswahl der Verwaltung. Nach Änderungen, die mehr als Text betreffen (Blöcke, Bilder, Seitenleiste), stellt der Server die Seite nach dem Sichern neu dar (`router.refresh()`). | Die Seite bleibt ein Server-Rendering; Blöcke laden ihre Daten selbst. Text erscheint sofort, alles Übrige nach dem Sichern im echten Design. |
| Sichern | Automatisch 0,7 s nach der letzten Eingabe als Entwurf, nur die geänderten Felder. Bei Verbindungsfehlern erneut nach 2/4/8/15 s und sobald der Browser wieder online ist. Eingaben bleiben im Browser, bis der Server sie angenommen hat. | PRD: laufend als Entwurf sichern; keine Eingabe geht verloren. |
| Konflikte | Jede Speicherung schickt den zuletzt gesehenen Stand (`expectedUpdatedAt`). Weicht er ab, antwortet der Server mit 409 `edit_conflict` und nennt, wer zuletzt gespeichert hat. Die Person wählt: neu laden (eigene Änderungen verwerfen) oder eigene Fassung übernehmen. | PRD: Versionsstand vergleichen, Konflikt anzeigen; kein Echtzeit-Mitbearbeiten. |
| Sitzung abgelaufen | Schreiben ohne gültige Anmeldung ergibt 401 (auch wenn der Browser das abgelaufene Cookie schon verworfen hat; vorher 403). Der Editor zeigt die Anmeldung im Dialog; danach gehen die gemerkten Änderungen raus. | PRD: Sitzung abgelaufen, ohne dass Eingaben verloren gehen. |
| Arbeitsstand für Bearbeitende | Angemeldete Bearbeitende sehen auf der Seite ihren Arbeitsstand (Entwürfe), Besucher den veröffentlichten. Bearbeitende sehen keinen Altershinweis. | Man bearbeitet, was man sieht. |
| Blöcke ohne Inhalt | Blöcke, die für Besucher nichts zeigen (Happy Hour ausgeschaltet, noch keine Kundenstimmen oder Fragen), erscheinen für Bearbeitende als Hinweis mit dem Grund. | Sonst lässt sich der Block auf der Seite weder auswählen noch entfernen. |
| Werkzeuge pro Projekt | `EditorMount` nimmt projekteigene Werkzeuge (`tools`), die als Seitenleiste erscheinen. lollis.ch: «Wochenplan» – Profil mit einem Klick dieser Woche, nächster Woche oder «Demnächst» zuordnen; wer veröffentlichen darf, bringt es sofort auf die Seite, sonst entsteht ein Entwurf. | Auftrag lollis.ch: wöchentlicher Profilwechsel in wenigen Klicks direkt auf der Seite. |

## 27.11.2026 – Etappe 3 (bis zum Checkpoint Startseite)

| Thema | Entscheid | Begründung |
| --- | --- | --- |
| Entwurf neben dem veröffentlichten Stand | Die Tabellen halten, was Besucher sehen. Änderungen an veröffentlichten Einträgen liegen als JSON in der Spalte `draft` (pro Sprache), bis veröffentlicht wird. Veröffentlichen schreibt den Entwurf in die Tabellen und legt eine Version an. | Besucher sehen nie einen Entwurf (PRD); Filtern und Sortieren laufen weiter über echte Spalten. |
| Rechte beim Ändern | «Speichern» an einem veröffentlichten Eintrag braucht nur das Recht «Ändern» (es entsteht ein Entwurf); sichtbar wird es nur mit dem Recht «Veröffentlichen». Etappe 2 hatte das Ändern veröffentlichter Einträge ganz gesperrt. | Live-Bearbeitung (Etappe 4) sichert laufend Entwürfe; die Redaktion soll Änderungen vorbereiten können. |
| Versionen | Tabelle `<tabelle>_versions` pro Inhaltstyp mit vollständigem Stand aller Sprachen (JSON). Zurückholen legt die Version als Entwurf an. | PRD: Versionen als vollständiger Stand in eigener Tabelle. |
| Blöcke | `field.blocks` mit `defineBlock` (Version + Umwandlungen), gespeichert als JSONB `{ id, type, version, …Felder }`. Umgewandelt wird beim Lesen und Speichern, auch beim Zurückholen alter Versionen. | PRD «Offener Punkt»: Versionsnummer pro Block und Umwandlungsfunktion. |
| Medien | Speicher lokal (Entwicklung, Tests) oder S3-kompatibel (Railway Bucket, aws4fetch). Bildgrössen 320–2560 px in AVIF und WebP (sharp, AVIF mit `effort: 2`), Original ohne Metadaten (keine GPS-Daten). Alternativtext Pflicht, Fokuspunkt, Ordner, Verwendung. | PRD Medien; `effort: 4` war beim Import 6-mal langsamer bei kaum besserer Qualität. |
| Löschen von Bildern | Ein Bild verschwindet überall: Bildspalten über den Fremdschlüssel, JSON (Blöcke, Entwürfe, Versionen) durch Ersetzen der ID, danach die Dateien im Speicher. Felder mit `deleteWithEntry` (Profilfotos) löschen ihre Bilder mit dem endgültig gelöschten Eintrag, auch aus Entwürfen und Versionen. | lollis.ch: Profile samt Bildern vollständig löschbar, auch aus Versionen und Bucket. |
| Hochladen | multipart mit Kopfzeile `x-einsdrei-upload: 1` (CSRF), gestreamt mit harten Grenzen (@fastify/busboy, 20 MB). Dateien unter `/api/v1/files/…`, öffentlich und dauerhaft zwischengespeichert. | Request.formData() puffert unbegrenzt und ist für Server als veraltet markiert. |
| Seitenadressen lollis.ch | `/` Start, `/girls`, `/demnaechst`, `/girls/<name>`, `/preise`, `/ambiente`, `/jobs`, `/faq`, `/kontakt`, `/datenschutz`. Alte Adressen als Inhaltstyp «Weiterleitungen» (42 Einträge aus dem Import). | Kurze deutsche Adressen; Weiterleitungen in der Verwaltung pflegbar. |
| Import | Einmaliges Skript liest die öffentliche Seite (kein WordPress-Zugang). Nicht mehr aufgeführte Profile (30) kommen als Entwurf. Fehlende Bilder auf der alten Seite werden übersprungen und gemeldet. | Keine erfundenen Daten; Personen, die nicht mehr da sind, nicht öffentlich. |
| Stimmungsbild Startseite | Ambiente-Foto (Dachzimmer, warmes Licht) statt des bisherigen Titelbilds (Aktfoto, 1200 × 600 px); das bisherige liegt in der Mediathek. | Leitidee «Boutique-Hotel, nicht plakativ», Auflösung. **Offen: Entscheid Alexander.** |

## 27.11.2026 – Etappe 2

| Thema | Entscheid | Begründung |
| --- | --- | --- |
| Host-App in Etappe 2 | `apps/lollis` vorgezogen, zunächst mit Verwaltungsbereich und Inhaltstyp «Seite». | Entscheid Alexander. |
| E-Mail | SMTP (nodemailer), Anbieter später. Ohne SMTP landen E-Mails im Server-Protokoll. | Entscheid Alexander. Vor dem Livegang muss SMTP_URL gesetzt sein. |
| Umfang Anmeldung | Vollständig in Etappe 2: Einladung, Passwort zurücksetzen, Zwei-Faktor (TOTP) mit Wiederherstellungscodes, Begrenzung, Protokoll. | Entscheid Alexander. |
| Umfang REST | Vollständig: CRUD aus dem Schema, OpenAPI, App-Token, Anfragebegrenzung. | Entscheid Alexander. |
| Rollen und Standardrechte | Eingebaut: `admin` (alles), `editor` (lesen, anlegen, ändern; nicht veröffentlichen, nicht löschen). Projekte überschreiben pro Inhaltstyp und Aktion. | PRD: «Redakteur … je nach Projekt veröffentlichen». |
| Veröffentlichte Einträge ändern | Braucht das Veröffentlichungsrecht (auch Zurückziehen). | Sonst könnte ein Redakteur ohne Recht den sichtbaren Stand ändern. Ab Etappe 3 kann man an einem Entwurf neben dem veröffentlichten Stand arbeiten. |
| Erster Administrator | Nur über `einsdrei user:invite`, keine offene Einrichtungsseite. | Auf einem frischen Server könnte sonst eine fremde Person zuerst zugreifen. |
| Sitzungen | Zufälliges Token im HttpOnly-Cookie (SameSite=Lax, Secure bei https), in der Datenbank nur als SHA-256. 12 h ohne Aktivität, höchstens 7 Tage. | PRD: Sitzungen als HttpOnly-Cookie. |
| CSRF | Schreibende Anfragen mit Cookie brauchen passende `Origin` (bzw. `Sec-Fetch-Site`) und JSON als Content-Type. App-Token sind ausgenommen. | Schutz gegen fremde Seiten ohne zusätzliches Token. |
| Zwei-Faktor-Geheimnis | AES-256-GCM-verschlüsselt mit Schlüssel aus `EINSDREI_SECRET`. Bereits benutzte Codes sind ungültig. | Ein Datenbank-Leck verrät keine Geheimnisse. |
| Anfragebegrenzung | In Postgres (Tabelle `einsdrei_rate_limits`), nicht im Speicher. | PRD: Postgres einzige Abhängigkeit; stimmt auch bei mehreren App-Instanzen. |
| Kern in Next.js | `serverExternalPackages: ["@einsdrei/cms"]`; Fehler werden über ein Kennzeichen erkannt. | Next.js hatte den Kern doppelt gebündelt (Fehlerklassen, Pool). |
| Lint für Barrierefreiheit | Statt `eslint-plugin-jsx-a11y` (unterstützt ESLint 10 nicht) prüft axe-core die gerenderten Seiten in den Browser-Tests. | Prüft das Ergebnis statt den Quelltext. |
| Browser-Tests schon in Etappe 2 | Playwright mit axe für alle Ansichten des Verwaltungsbereichs. | Nicht verlangt (ab Etappe 4), aber die Oberfläche ist da und soll geprüft sein. |

## 27.11.2026 – Railway-Projekt «lollis.ch»

Auf Wunsch von Alexander bereits nach Etappe 1 angelegt (statt erst in Etappe 3).

| Thema | Stand |
| --- | --- |
| Projekt | «lollis.ch» im Workspace «3pwebquery's Projects», Umgebung `production` |
| Datenbank | Dienst «Postgres», Image `ghcr.io/railwayapp-templates/postgres-ssl:18` (Hauptversion fest), Volume 50 GB |
| Region | `europe-west4` (Niederlande, EU) – Daten bleiben in der EU (revDSG/DSGVO) |
| Erreichbarkeit | Nur über das private Netz von Railway (`postgres.railway.internal`), kein öffentlicher Zugang. Die App greift später über die Variable `DATABASE_URL` des Dienstes zu. |
| Noch nicht angelegt | App-Dienst und Medien-Bucket: kommen in Etappe 3 mit `apps/lollis` und den Medien. |

## 27.11.2026 – Start Etappe 1

| Thema | Entscheid | Begründung |
| --- | --- | --- |
| Speicherung von Übersetzungen | Nebentabelle `<tabelle>_locales`, eine Zeile pro Sprache, echte Spalten. Übersetzbare Listen und Mehrfachverknüpfungen erhalten eine Spalte `locale`. | Filtern, Sortieren und Indizes funktionieren normal; von Anfang an im Datenmodell (PRD). Bestätigt von Alexander. |
| Löschen | Papierkorb (`deleted_at`); endgültiges Löschen nur aus dem Papierkorb. | PRD «Papierkorb statt sofortigem Löschen» und lollis.ch «vollständig entfernen». Bestätigt von Alexander. |
| Autor | Spalte `author_id` ab Etappe 1 ohne Fremdschlüssel; der Fremdschlüssel auf die Benutzer folgt in Etappe 2 per Migration. | Benutzer entstehen erst in Etappe 2. Bestätigt von Alexander. |
| IDs | UUID Version 7, in der Anwendung erzeugt. | Zeitlich sortierbar, nicht durchzählbar (API, iOS), unabhängig von der Postgres-Version. Bestätigt von Alexander. |
| Datenbank | Postgres auf Railway, wie das Hosting. Hauptversion fest auf 18 (`postgres-ssl:18`), lokal `postgres:18-alpine`. | Railway empfiehlt eine feste Hauptversion. Railway unterstützt 14–18. |
| Medienbibliothek als Muster-Ansicht | In Etappe 2 dient die Inhaltsliste als erste Muster-Ansicht zusammen mit `docs/design-admin.md`; die Medienbibliothek folgt in Etappe 3, wenn Medien gebaut werden. | PRD: Medien in Etappe 3; nicht Gebautes erscheint nicht in der Oberfläche. Von Alexander freigegeben («wie du denkst»). |
| Modul Blog | Wird in Etappe 6 gebaut (zusätzlich zu Formulare). | PRD Etappe 6. Bestätigt von Alexander. |
| Import lollis.ch | Kein WordPress-Zugang vorhanden; der Import in Etappe 3 liest die öffentliche Seite aus. | Auskunft Alexander. Zugriff auf lollis.ch aus der Build-Umgebung muss dafür freigeschaltet sein. |
| Migrations-Generator | Eigener Generator (Modellvergleich → SQL) statt `drizzle-kit generate`. Drizzle ORM bleibt für alle Abfragen. | `drizzle-kit` fragt Umbenennungen interaktiv ab und hängt in nicht interaktiven Abläufen. Der eigene Generator verlangt Umbenennungen ausdrücklich (`--rename`) und Datenverlust ausdrücklich (`--allow-data-loss`). |
| Pflichtfelder | Werden beim Veröffentlichen erzwungen; Entwürfe dürfen unvollständig sein. Typen, Längen und Grenzen werden immer geprüft. | Live-Bearbeitung sichert laufend Entwürfe (PRD). |
| Eindeutige Felder | Eindeutig über alle Einträge, auch im Papierkorb. | Ein Eintrag aus dem Papierkorb lässt sich sonst nicht wiederherstellen, wenn sein Wert inzwischen vergeben ist. |
| TypeScript-Version | 6.0.x statt 7.0 | typescript-eslint unterstützt TypeScript < 6.1. |
