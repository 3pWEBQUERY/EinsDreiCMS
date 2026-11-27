# Entscheide

Ergänzt die «Getroffenen Entscheide» im PRD. Neueste zuoberst.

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
