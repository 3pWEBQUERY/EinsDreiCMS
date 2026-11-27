# PRD – EinsDrei-CMS

Nov 27, 2026 · @Alexander

## Ziel und Abgrenzung

Das CMS ist Alexanders persönliches Fundament: Jedes eigene Projekt und jede Kundenseite startet darauf und wird pro Projekt erweitert. Es läuft unter eigenem Namen und gehört vollständig ihm.

**Gehört dazu**

- Ein Kern, der Inhalte, Benutzer, Medien und Live-Bearbeitung liefert
- Erweiterung pro Projekt durch eigene Inhaltstypen, Blöcke und Module
- Ein Update-Weg, der Verbesserungen am Kern in alle Projekte bringt

**Gehört bewusst nicht dazu (Zukunft)**

- Öffentliches Produkt für fremde Entwickler oder Laien
- Plugin-Marktplatz, Sandbox für fremden Code, Theme-Shop
- Baukasten ohne Code (Drag-and-drop-Seitenbau von null)
- Unterstützung anderer Datenbanken als Postgres

Das System heisst EinsDrei-CMS. Der Code bleibt vorerst privat, die Pakete liegen im privaten npm-Scope `@einsdrei`.

## Nutzer und Rollen

Zwei Gruppen arbeiten mit dem System, und sie brauchen Gegensätzliches: Der Entwickler will alles im Code, der Kunde will nie Code sehen.

| Rolle | Wer | Arbeitet in | Darf |
| --- | --- | --- | --- |
| Entwickler | Alexander | Code-Editor, Terminal | Inhaltstypen, Blöcke und Module definieren, deployen |
| Administrator | Kunde (Inhaber) | Website, eingeloggt | Alles bearbeiten und veröffentlichen, Benutzer verwalten |
| Redakteur | Mitarbeitende des Kunden | Website, eingeloggt | Inhalte bearbeiten, Entwürfe speichern, je nach Projekt veröffentlichen |
| Besucher | Öffentlichkeit | Website | Veröffentlichte Inhalte lesen |

Weitere Rollen (z. B. Mitglied, Kunde eines Shops) definiert ein Projekt selbst über das Rechte-System des Kerns.

## Kernprinzipien

Das CMS verbindet zwei Ansätze: Struktur wird im Code definiert (wie bei Payload), Inhalt wird direkt auf der Seite bearbeitet (wie bei Instatic).

1. **Eine Quelle der Wahrheit.** Eine TypeScript-Definition pro Inhaltstyp und Block erzeugt Datenbankschema, Typen, Validierung und Editor-Felder. Nichts wird doppelt gepflegt.
2. **Der Editor ist die Seite.** Bearbeitet wird auf der echten, gerenderten Seite mit denselben Komponenten wie live. Es gibt keine nachgebaute Vorschau.
3. **Kunden ändern Inhalt, nicht Struktur.** Sie füllen, ordnen und veröffentlichen Blöcke, die der Entwickler bereitgestellt hat. Layout und Design bleiben im Code.
4. **Kern als Paket, Projekt als Konfiguration.** Der Kern wird nie pro Projekt kopiert, sondern als versionierte Abhängigkeit installiert.
5. **Postgres ist die einzige Abhängigkeit.** Kein Redis, kein Suchdienst, kein externer Auth-Anbieter als Voraussetzung. Was ein Projekt zusätzlich braucht, kommt als Modul.
6. **Nichts ist Attrappe.** Jede Etappe endet mit lauffähigem, getestetem Code. Funktionen, die noch nicht gebaut sind, erscheinen nicht in der Oberfläche.

## Architektur und Stack

Das System ist ein Monorepo mit einem Kern-Paket, das jedes Projekt als Abhängigkeit installiert. Das Framework ist Next.js: Seite, Live-Editor und Verwaltungsbereich nutzen dieselben React-Komponenten, und genau davon lebt die Live-Bearbeitung. Astro wäre für reine Inhaltsseiten schlanker, bräuchte für den Editor aber ohnehin React obendrauf.

| Schicht | Entscheid | Grund |
| --- | --- | --- |
| Sprache | TypeScript, strict | Vorgabe |
| Datenbank | PostgreSQL, eine Instanz pro Projekt | Vorgabe; saubere Trennung der Kundendaten, JSONB für Blöcke, Volltextsuche eingebaut |
| Datenzugriff | Drizzle ORM | Schema in TypeScript, Migrationen als SQL-Dateien nachvollziehbar |
| Framework | Next.js (App Router) | Serverseitiges Rendern und React-Komponenten für Seite und Editor in einem |
| Schnittstelle | REST, aus dem Schema erzeugt | Bedient Website, Live-Editor und iOS-Apps mit denselben Regeln |
| Rich-Text | Tiptap | Erweiterbar, speichert strukturiertes JSON statt HTML |
| Validierung | Zod | Dieselben Regeln in Editor, API und Datenbankzugriff |
| Medien | S3-kompatibler Bucket | Läuft bei Railway und jedem anderen Anbieter |
| Hosting | Railway | Postgres, Bucket und App an einem Ort |

**Pakete im Monorepo**

- `@einsdrei/cms` – Kern: Schema-Definition, Datenzugriff, REST-Schnittstelle, Auth, Rechte, Medien, Versionen
- `@einsdrei/cms-editor` – Live-Bearbeitung: Overlay, Feld-Editoren, Block-Verwaltung
- `@einsdrei/cms-admin` – Verwaltungsbereich für Listen, Benutzer, Medien, Einstellungen
- `@einsdrei/cms-module-*` – zuschaltbare Module (Blog, Formulare, Shop)
- `create-einsdrei` – Befehl, der ein neues Projekt anlegt

Ein Kundenprojekt enthält nur: Konfigurationsdatei, eigene Blöcke, eigene Module, Design. Ein Kern-Update ist ein Versionssprung in `package.json` plus automatisch ausgeführte Migrationen.

## Inhaltsmodell

Inhalte bestehen aus drei Bausteinen, die alle im Code definiert werden: Inhaltstypen, Felder und Blöcke.

- **Inhaltstyp (Collection):** eine Sorte von Einträgen, z. B. Seite, Beitrag, Produkt. Jeder Typ wird eine eigene Postgres-Tabelle mit echten Spalten.
- **Einzeleintrag (Global):** Inhalte, die es einmal gibt, z. B. Navigation, Fusszeile, Firmendaten.
- **Feld:** Text, Rich-Text, Zahl, Datum, Auswahl, Bild, Verknüpfung zu anderen Einträgen, Gruppe, Liste, Blockbereich.
- **Block:** eine React-Komponente plus Felddefinition, z. B. Hero, Textspalten, Galerie. Ein Blockbereich ist eine geordnete Liste von Blöcken.

**Speicherung**

- Einfache Felder werden typisierte Spalten, damit Filtern, Sortieren und Indizes normal funktionieren.
- Blockbereiche und Rich-Text werden als JSONB gespeichert, validiert gegen das Schema des jeweiligen Blocks.
- Verknüpfungen sind Fremdschlüssel, bei Mehrfachverknüpfung eine Zwischentabelle.
- Jeder Eintrag hat Status (Entwurf, veröffentlicht), Zeitstempel und Autor.
- Versionen liegen in einer eigenen Tabelle pro Inhaltstyp als vollständiger Stand des Eintrags.

**Schemaänderungen**

Ändert der Entwickler eine Definition, erzeugt ein Befehl die SQL-Migration als Datei. Sie wird geprüft, eingecheckt und beim Deploy ausgeführt. Es gibt keine stillen Änderungen an der Produktionsdatenbank.

**Offener Punkt:** Blöcke in JSONB brauchen eigene Migrationen, wenn sich ein Block ändert (Feld umbenannt oder entfernt). Dafür trägt jeder gespeicherte Block eine Versionsnummer, und Blöcke können eine Umwandlungsfunktion von alt nach neu mitliefern.

## Live-Bearbeitung im Frontend

Ein eingeloggter Redakteur bearbeitet Inhalte direkt auf der Seite, die Besucher sehen. Das ist das Hauptmerkmal des Systems und der technisch anspruchsvollste Teil.

**Ablauf**

1. Der Redakteur meldet sich an und öffnet eine beliebige Seite. Eine schmale Leiste zeigt Status und die Schaltflächen Bearbeiten, Speichern, Veröffentlichen.
2. Im Bearbeiten-Modus werden bearbeitbare Bereiche beim Überfahren markiert.
3. Klick auf Text: direkt an Ort und Stelle tippen. Klick auf ein Bild: Medienauswahl öffnet sich. Klick auf einen Block: Seitenleiste mit den übrigen Feldern.
4. Blöcke lassen sich hinzufügen, verschieben, duplizieren und entfernen.
5. Änderungen werden laufend als Entwurf gesichert. Besucher sehen weiterhin den veröffentlichten Stand.
6. Veröffentlichen macht den Entwurf live und legt eine Version an.

**Technik**

- Jede Komponente markiert ihre Felder über einen Helfer, der Eintrag, Feldpfad und Feldtyp kennt. Besucher erhalten davon nichts ausgeliefert, auch keinen Editor-Code.
- Der Editor hält den Entwurf im Browser und rendert die betroffenen Komponenten sofort neu. Gespeichert wird im Hintergrund.
- Jede Speicherung wird serverseitig gegen Schema und Rechte geprüft. Der Browser ist nie die Instanz, die entscheidet.
- Bearbeiten zwei Personen denselben Eintrag, wird beim Speichern der Versionsstand verglichen und der Konflikt angezeigt. Gleichzeitiges Bearbeiten in Echtzeit ist kein Ziel der ersten Version.

**Zustände, die abgedeckt sein müssen**

- Ungespeicherte Änderungen beim Verlassen der Seite
- Verbindung unterbrochen während des Speicherns
- Ungültige Eingabe (Fehler am Feld, nicht als allgemeine Meldung)
- Sitzung abgelaufen während des Bearbeitens, ohne dass Eingaben verloren gehen
- Zurück zu einer früheren Version

## Erweiterbarkeit

Jedes Projekt erweitert den Kern an fünf festen Stellen, ohne den Kern zu verändern. Ein Modul ist ein Paket, das mehrere dieser Erweiterungen bündelt.

| Erweiterungspunkt | Was ein Projekt oder Modul liefert | Beispiel |
| --- | --- | --- |
| Inhaltstypen | Neue Collections und Globals | Produkte, Termine, Stellenangebote |
| Blöcke | Komponente plus Felddefinition | Preistabelle, Karte, Buchungsformular |
| Feldtypen | Eigener Editor und eigene Validierung | Farbwahl, Adresse mit Kartensuche |
| Hooks | Code vor oder nach Lesen, Speichern, Veröffentlichen, Löschen | E-Mail bei neuer Anfrage, Preis berechnen |
| Routen und Ansichten | Eigene API-Endpunkte und Seiten im Verwaltungsbereich | Zahlungs-Webhook, Bestellübersicht |

**Regeln für Module**

- Ein Modul wird in der Konfigurationsdatei eingetragen und bringt seine Tabellen als Migrationen mit.
- Module greifen nur über die öffentliche Schnittstelle des Kerns zu, nie direkt auf interne Dateien. Nur so bleiben Kern-Updates gefahrlos.
- Die öffentliche Schnittstelle folgt semantischer Versionierung: Brechende Änderungen nur in Hauptversionen, mit Migrationshinweis.
- Module laufen mit vollen Rechten, weil sie eigener Code sind. Eine Sandbox für fremden Code ist bewusst nicht Teil dieses Dokuments.

**Erste Module nach dem Kern:** Blog, Formulare (mit Eingangsliste und E-Mail-Versand), SEO-Weiterleitungen. Shop und Buchung folgen, sobald ein Projekt sie braucht.

## Kernfunktionen für Kundenprojekte

Diese Funktionen braucht praktisch jede Kundenseite, deshalb gehören sie in den Kern und nicht in Module.

**Anmeldung und Rechte**

- Anmeldung mit E-Mail und Passwort, Passwörter mit Argon2id gehasht, Sitzungen als HttpOnly-Cookie
- Einladung per E-Mail, Passwort zurücksetzen, Zwei-Faktor-Anmeldung per Authenticator-App
- Rechte pro Inhaltstyp und Aktion (lesen, anlegen, ändern, veröffentlichen, löschen), als Funktion im Code definierbar
- Begrenzung von Anmeldeversuchen und Protokoll der Anmeldungen

**Medien**

- Upload in den Bucket, automatische Bildgrössen und moderne Formate (WebP, AVIF)
- Pflichtfeld für Alternativtext, Fokuspunkt für Bildausschnitte
- Ordner, Suche und Anzeige, wo ein Bild verwendet wird

**SEO und Auslieferung**

- Titel, Beschreibung und Vorschaubild pro Eintrag, mit sinnvollen Standardwerten
- Sitemap, robots.txt, kanonische Adressen, strukturierte Daten
- Weiterleitung wird automatisch angelegt, wenn sich die Adresse einer Seite ändert
- Veröffentlichte Seiten werden zwischengespeichert und beim Veröffentlichen gezielt erneuert

**Mehrsprachigkeit**

- Sprachen pro Projekt konfigurierbar, Felder einzeln als übersetzbar markiert
- Adressen mit Sprachpräfix, hreflang-Angaben, Rückfall auf die Standardsprache
- Von Anfang an im Datenmodell, weil sich das nachträglich nur mit grossem Aufwand einbauen lässt

**Betrieb und Datenschutz**

- Geplantes Veröffentlichen zu einem Zeitpunkt
- Papierkorb statt sofortigem Löschen
- Änderungsprotokoll: wer hat was wann geändert
- Export und Löschung personenbezogener Daten eines Benutzers (revDSG, DSGVO)
- Datensicherung der Datenbank und des Buckets, mit getesteter Wiederherstellung

**REST-Schnittstelle**

- Jeder Inhaltstyp erhält automatisch Endpunkte zum Auflisten, Lesen, Anlegen, Ändern und Löschen, mit Filtern, Sortierung und Seitenweise-Abruf
- Dieselbe Rechteprüfung und Validierung wie im Editor; es gibt keinen zweiten Weg an den Regeln vorbei
- Anmeldung für Apps über Zugriffstoken mit Ablaufzeit und Widerruf, für den Browser über das Sitzungs-Cookie
- Versioniert unter `/api/v1`, mit erzeugter OpenAPI-Beschreibung, aus der sich Swift-Typen für iOS ableiten lassen
- Begrenzung der Anfragen pro Token und Adresse

## Etappen

Sechs Etappen, jede endet mit einem lauffähigen Stand und einer prüfbaren Abnahme. Ab Etappe 3 ist das System für eine einfache Kundenseite einsetzbar.

1. **Schema und Datenzugriff.** Inhaltstypen und Felder im Code definieren, Migrationen erzeugen, typisierte Lese- und Schreibfunktionen.
   - Abnahme: Ein Inhaltstyp «Seite» mit fünf Feldtypen lässt sich definieren, migrieren, anlegen, lesen, ändern und löschen. Tests laufen gegen eine echte Postgres-Instanz.
2. **Anmeldung, Rechte, Verwaltungsbereich.** Benutzer, Sitzungen, Rollen, Listen- und Formularansicht pro Inhaltstyp.
   - Abnahme: Ein Redakteur ohne Veröffentlichungsrecht kann speichern, aber nicht veröffentlichen. Der Server lehnt den Versuch auch bei direktem API-Aufruf ab.
3. **Blöcke, Rendering, Entwurf und Versionen.** Blockbereiche, Auslieferung der Seiten, Entwurf gegenüber veröffentlichtem Stand, Versionsverlauf, Medien.
   - Abnahme: Eine Seite aus fünf Blöcken wird veröffentlicht, geändert und auf die vorherige Version zurückgesetzt. Besucher sehen nie einen Entwurf.
4. **Live-Bearbeitung.** Overlay, Bearbeiten an Ort und Stelle, Blockverwaltung, automatisches Sichern, Konflikterkennung.
   - Abnahme: Alle fünf Zustände aus dem Abschnitt Live-Bearbeitung sind als automatisierte Browser-Tests abgedeckt. Im HTML für Besucher steckt kein Editor-Code.
5. **Mehrsprachigkeit, SEO, Cache.** Übersetzbare Felder, Sprachadressen, Sitemap, Weiterleitungen, gezielte Cache-Erneuerung.
   - Abnahme: Eine Seite in Deutsch und Französisch mit korrekten hreflang-Angaben. Nach dem Veröffentlichen ist die Änderung innert Sekunden live.
6. **Paketierung und erstes echtes Projekt.** Kern als versionierte Pakete, Projekt-Generator, Modul-Schnittstelle, Module Blog und Formulare.
   - Abnahme: Ein neues Projekt entsteht mit einem Befehl und läuft auf Railway. Ein Kern-Update wird per Versionssprung eingespielt, ohne Projektcode anzufassen.

Die Modul-Schnittstelle wird erst in Etappe 6 eingefroren. Vorher entsteht sie aus dem, was Blog und Formulare tatsächlich brauchen, statt aus Vermutungen.

## Erstes Projekt: lollis.ch

Das Redesign von [lollis.ch](https://lollis.ch) löst die bestehende WordPress-Seite ab und ist ab Etappe 3 der Prüfstein für das CMS. Die Seite ist einsprachig Deutsch und hat weder Shop noch Buchung, passt also gut als erster Einsatz.

| Bestehender Inhalt | Umsetzung im CMS | Prüft im Kern |
| --- | --- | --- |
| Profile mit Galerie, «Aktuelle Woche» und «Demnächst» | Inhaltstyp Profil mit Anwesenheitszeitraum | Verknüpfungen, Medien, zeitgesteuerte Anzeige |
| Preise und Leistungen, Happy Hour | Inhaltstyp Leistung plus Global für Aktionen | Listen, Gruppenfelder |
| Ambiente | Seite aus Blöcken (Galerie, Text) | Blockbereiche, Bildgrössen |
| FAQ, Kundenstimmen | Zwei kleine Inhaltstypen, als Blöcke einbindbar | Wiederverwendung von Einträgen in Blöcken |
| Jobs, Kontakt mit Formular | Modul Formulare mit Eingangsliste | Modul-Schnittstelle, E-Mail-Versand |
| Öffnungszeiten, Adresse, Karte | Global Firmendaten | Einzeleinträge, strukturierte Daten für SEO |

**Zusätzlich für die Ablösung von WordPress**

- Einmaliger Import der bestehenden Texte und Bilder
- Weiterleitungen von allen alten Adressen auf die neuen, damit die Auffindbarkeit bei Suchmaschinen erhalten bleibt
- Wöchentlicher Wechsel der Profile muss für das Personal ohne Schulung in wenigen Klicks gehen; das ist der wichtigste Praxistest für die Live-Bearbeitung
- Datenschutz: Bilder und Angaben der dargestellten Personen müssen sich vollständig entfernen lassen, auch aus Versionen und Bucket

**Design und Altershinweis**

- Die öffentliche Seite gibt es in einem hellen und einem dunklen Thema mit Umschalter in der Kopfleiste.
- Beim ersten Besuch erscheint ein Hinweis «Zutritt ab 18 Jahren», der bestätigt werden muss. Text und Schaltflächen sind als Global im CMS bearbeitbar.

## Risiken und Entscheide

Das grösste Risiko ist der Umfang: Anmeldung, Rechte, Medien und Versionen sind Monate Arbeit, bevor das eigentliche Merkmal (Live-Bearbeitung) beginnt.

**Risiken**

| Risiko | Folge | Gegenmassnahme |
| --- | --- | --- |
| Umfang des Kerns | Kein einsetzbarer Stand über lange Zeit | Etappen strikt einhalten, ab Etappe 3 an einem echten Projekt einsetzen |
| Sicherheit im Eigenbau | Lücken in Anmeldung oder Rechten betreffen alle Kundenprojekte | Bewährte Bibliotheken für Hashing und Sitzungen, Rechteprüfung nur serverseitig, Tests pro Rolle |
| Blöcke in JSONB veralten | Alte Seiten brechen nach Blockänderung | Versionsnummer pro Block und Umwandlungsfunktionen ab Etappe 3 |
| Kern und Projekte driften | Updates werden riskant und bleiben liegen | Kern nur als Paket, öffentliche Schnittstelle klar begrenzt |
| Pflege als Einzelperson | Sicherheitsupdates für alle Kundenseiten liegen bei einer Person | Wenige Abhängigkeiten, automatische Abhängigkeits-Updates, einheitliches Hosting |
| Bindung an das Framework | Grosse Framework-Version erzwingt Umbau | Datenzugriff und Schema unabhängig vom Framework halten |

**Getroffene Entscheide (27.11.2026)**

- Name: EinsDrei-CMS, npm-Scope `@einsdrei`
- Framework: Next.js
- Lizenz: vorerst privat
- Eine Datenbank pro Kunde und Projekt
- Erstes Projekt: Redesign von lollis.ch, weg von WordPress
- REST-Schnittstelle von Anfang an im Kern
