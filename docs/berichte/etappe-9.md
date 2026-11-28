# Baubericht Etappe 9: Betrieb und Datenschutz

Stand: 28.11.2026 · `@3pwebquery/einsdrei-*` 1.3.0 · App `apps/lollis` · Vorlage `create-einsdrei` · Projekt `projects/beispiel`

Auftrag Alexander: «Mach weiter mit dem CMS, oder ist schon alles aus der PRD fertig?» Die Etappen 1–6 der PRD waren gebaut. Aus dem Abschnitt «Kernfunktionen → Betrieb und Datenschutz» fehlten aber noch vier Punkte.

Seine Entscheide:
- alle vier Punkte bauen;
- Datensicherung mit eigenem Befehl;
- geplantes Veröffentlichen minutengenau;
- Anmeldeprotokoll 90 Tage aufbewahren.

Die Entscheide stehen in `docs/entscheide.md` (Abschnitt Etappe 9).

Dazu kamen seit Etappe 8 (Version 1.2.1):
- Live-Bearbeitung sofort sichtbar;
- Sprachwahl als Knopf mit Liste;
- Logo in der Fusszeile.

## Was gebaut wurde

### Kern (`@einsdrei/cms`)

- **Änderungsprotokoll** (`src/audit/log.ts`, Tabelle `einsdrei_audit_log`):
  - **Was erfasst wird:**
    - Inhalte: anlegen, ändern, veröffentlichen, zurückziehen, Entwurf verwerfen, Version zurückholen, Papierkorb, wiederherstellen, endgültig löschen.
    - Einzeleinträge, Medien (hochladen, ändern, löschen) und Benutzer (einladen, ändern, löschen, Export).
  - **Wo es entsteht:** an derselben Stelle wie die Benachrichtigung nach dem Speichern. So fehlt kein Weg: Verwaltung, Live-Editor, REST und Skripte.
  - **Entwürfe:** Speicherungen derselben Person innert 10 Minuten werden zu einer Zeile zusammengefasst, mit allen geänderten Feldern.
  - **Datenschutz:** Endgültig gelöschte Einträge verlieren ihren Titel im Protokoll. Gelöschte Personen erscheinen als «Gelöschte Person».
  - **Zugriff:** Lesen nur für Administratoren, seitenweise, filterbar nach Bereich, Eintrag und Person.
- **Geplantes Veröffentlichen** (`src/schedule/service.ts`, Tabelle `einsdrei_scheduled`):
  - **Planen und Aufheben** pro Eintrag und Sprache, nur mit dem Recht «Veröffentlichen». Der Zeitpunkt muss in der Zukunft liegen, höchstens 5 Jahre voraus.
  - **Ausführung:**
    - `cms.startJobs()` prüft jede Minute, eine Datenbank-Sperre lässt bei mehreren Prozessen genau einen arbeiten.
    - Veröffentlicht wird der dann gespeicherte Stand. Im Protokoll steht die Person, die geplant hat, mit «Automatisch (geplant)».
  - **Fehler:** Ein fehlendes Pflichtfeld bleibt als Meldung beim Eintrag stehen und wird nicht endlos wiederholt.
  - **Papierkorb:** Ein Eintrag im Papierkorb verliert seine Planung.
- **Personendaten:**
  - `cms.exportUserData` liefert Konto, Sitzungen, App-Token, Anmeldeprotokoll, verfasste Einträge, hochgeladene Bilder und Änderungen. Geheimnisse sind nicht enthalten, und der Export wird protokolliert.
  - `auth.deleteUser` entfernt jetzt auch das Anmeldeprotokoll (auch fehlgeschlagene Versuche mit der E-Mail-Adresse) und die Zähler der Anmeldeversuche.
- **Aufbewahrung:** `auth.cleanup()` läuft stündlich mit den Jobs. Es löscht das Anmeldeprotokoll nach 90 Tagen, abgelaufene Sitzungen und Einmal-Token sowie alte Zähler.
- **Datensicherung** (`src/backup/backup.ts`):
  - **Sichern:**
    - Alle Tabellen werden in einem einheitlichen Schnappschuss gelesen und als JSON-Zeilen (gzip) abgelegt.
    - Mediendateien liegen einmal unter `files/`; spätere Sicherungen kopieren nur Neues.
    - Alte Sicherungen werden samt nicht mehr gebrauchter Dateien entfernt.
  - **Zurückspielen:**
    - Zuerst die Migrationen, dann werden eigene Inhaltstypen angelegt und die Daten eingefügt.
    - Fehlende Dateien kommen zurück in den Medienspeicher.
    - Eine Datenbank mit Inhalten wird nur mit `--force` überschrieben.
  - **Probe-Wiederherstellung:** `--verify` spielt die Sicherung in eine temporäre Datenbank zurück. Dann vergleicht es die Zeilen jeder Tabelle, prüft alle Dateien und entfernt die Datenbank wieder.
- **Befehle:** `einsdrei publish:scheduled`, `cleanup`, `backup [--verify] [--keep n]`, `backup:list`, `restore --id <sicherung> [--force]`.
- **REST:**
  - `GET /api/v1/audit`
  - `GET|POST|DELETE /api/v1/<typ>/<id>/schedule` bzw. `/globals/<slug>/schedule`
  - `GET /api/v1/users/<id>/export`
- **Medienspeicher:** neue optionale Methode `has()` (lokal und S3).

### Verwaltung (`@einsdrei/cms-admin`) und Live-Editor (`@einsdrei/cms-editor`)

- **Bereich «Änderungen»** in der Kopfleiste (nur Administratoren):
  - Tabelle mit Zeitpunkt, Person, Aktion, Eintrag (Link), Bereich und Details (Felder, Sprache, geplant).
  - Filter nach Bereich und Person, ältere Einträge seitenweise.
- **Formular eines Eintrags bzw. Einzeleintrags:**
  - Abschnitt «Veröffentlichung planen» mit Datum und Uhrzeit, «Planen», «Zeitpunkt ändern» und «Planung aufheben».
  - Fehler erscheinen am Feld. Fehlgeschlagene Planungen sind mit Grund sichtbar.
  - Der Link «Änderungen an diesem Eintrag» führt ins Protokoll.
- **Benutzerseite:** Abschnitt «Datenschutz» mit «Personendaten exportieren» (Datei) und dem Link zu den Änderungen der Person. «Konto löschen» erklärt, dass alle Personendaten verschwinden.
- **Live-Editor:**
  - «Planen» in der Leiste; davor wird alles gesichert.
  - Die Leiste ist jetzt ein beschrifteter Bereich statt eines zweiten «banner».
- **Fokus auf Meldungen** erst nach dem Zeichnen (`useFocusAfterRender`), auch unter Last zuverlässig.

### lollis.ch, Vorlage und Beispiel

- **lollis.ch:**
  - Migration `0009_betrieb_und_datenschutz`; `startJobs()` in `src/cms.ts` (nicht während `next build`).
  - Auf Railway ist die Migration ausgeführt.
- **Datensicherung lollis.ch auf Railway:**
  - Neuer Bucket «sicherung» (Amsterdam, getrennt vom Medien-Bucket).
  - Neuer Dienst «sicherung-job»: täglich 01:17 UTC `einsdrei backup --verify`, 30 Sicherungen.
  - Die Zugangsdaten stehen nur als Railway-Verweise darin.
  - **Geprüft am 28.11.2026:** zwei Läufe auf Railway.
    - Gesichert wurden 70 Tabellen mit 2426 Zeilen und 1862 Bilddateien.
    - «Probe-Wiederherstellung erfolgreich: 2417 Zeilen in 70 Tabellen, alle 1862 Dateien vorhanden»; die übrigen 9 Zeilen sind die Liste der Migrationen.
    - Ein Lauf dauert gut 3 Minuten; beim ersten Mal kommen 3 Minuten fürs Kopieren der Bilder dazu.
- **Vorlage:** `startJobs()`, Fehlerausgabe nach dem Speichern, README-Abschnitte «Betrieb und Datenschutz» und «Datensicherung» auf Railway.
- **Beispielprojekt:** auf `^1.3.0` mit Migration `0004_betrieb_und_datenschutz` und `startJobs()`.

## Starten und prüfen

```bash
docker compose up -d
pnpm install
pnpm check                      # Build, Typen, Lint; Tests: Kern 166 (neu: operations.test.ts 5, backup.test.ts 2), Formulare 5, Blog 3, Generator 2
pnpm --filter lollis e2e        # 70 Browser-Tests (neu: e2e/betrieb.spec.ts 5, editor.spec.ts «Sofort sichtbar …», sprachen.spec.ts «Sprachwahl im Kopf …»)
cd apps/lollis && DATABASE_URL=… BACKUP_DIR=/tmp/sicherung pnpm exec einsdrei backup --verify
```

**Release:** GitHub Actions «Release» Lauf 6 (Version 1.3.0).

**Railway lollis.ch:** https://lollis-production.up.railway.app
1. Als Administratorin anmelden, in der Kopfleiste «Änderungen» öffnen.
2. Eine Seite öffnen, unter «Veröffentlichung planen» Datum und Uhrzeit wählen, «Planen».
3. Zum Zeitpunkt ist der gespeicherte Stand veröffentlicht. Unter «Änderungen» steht «Veröffentlicht … Automatisch (geplant)».
4. «Benutzer» → Person → «Personendaten exportieren».

## Abnahme (PRD «Betrieb und Datenschutz»)

| Anforderung | Beleg |
| --- | --- |
| Geplantes Veröffentlichen zu einem Zeitpunkt | `operations.test.ts` «Geplantes Veröffentlichen: nur mit Recht «Veröffentlichen», Zeitpunkt in der Zukunft, minutengenau durch runDue» (zwei Prozesse gleichzeitig: genau einer veröffentlicht), «… fehlende Pflichtfelder werden als Fehler festgehalten; Papierkorb hebt die Planung auf»; `e2e/betrieb.spec.ts` «Geplantes Veröffentlichen in der Verwaltung: Fehler am Feld, planen, automatisch veröffentlicht, im Protokoll», «Geplantes Veröffentlichen im Live-Editor …» |
| Änderungsprotokoll: wer hat was wann geändert | `operations.test.ts` «Änderungsprotokoll: wer hat was wann geändert – Entwürfe zusammengefasst, Papierkorb, endgültig gelöscht ohne Titel»; `e2e` «Änderungen: Administratorin sieht wer was wann geändert hat, filtert nach Bereich und Person (axe, Tastatur)» |
| Export und Löschung personenbezogener Daten (revDSG, DSGVO) | `operations.test.ts` «Personendaten: Export ohne Geheimnisse; Löschen entfernt Konto, Anmeldeprotokoll und Zähler – Inhalte bleiben ohne Autor»; `e2e` «Personendaten: Export als Datei und vollständiges Löschen einer Person (axe)» |
| Datensicherung von Datenbank und Bucket mit getesteter Wiederherstellung | `backup.test.ts` «sichert alle Tabellen und Dateien und spielt sie in eine frische Datenbank zurück – inklusive eigener Inhaltstypen, Entwürfe, Versionen und Benutzer», «kopiert Dateien nur einmal und behält die gewünschte Anzahl Sicherungen …»; `einsdrei backup --verify` lokal gegen die Datenbank der Browser-Tests (70 Tabellen, 14 Dateien) und auf Railway gegen lollis.ch (2426 Zeilen, 1862 Dateien, Probe-Wiederherstellung erfolgreich), danach täglich |
| Aufbewahrung Anmeldeprotokoll (offen seit Etappe 2) | `operations.test.ts` «Aufbewahrung: Anmeldeprotokoll nach 90 Tagen, abgelaufene Sitzungen und Zähler werden gelöscht» |
| Rechte nur serverseitig | `e2e` «Redaktion sieht weder Änderungen noch Export und kann über die Schnittstelle nichts davon abrufen» |

## Offen

- **E-Mail-Versand** auf Railway: Es ist noch kein SMTP-Anbieter eingerichtet (seit Etappe 2 offen). Einladungen und Passwort-Links erscheinen nur im Server-Protokoll.
- **Sicherung:**
  - Die Sicherung ist nicht zusätzlich verschlüsselt. Der Bucket ist privat; Passwörter sind gehasht, Zwei-Faktor-Schlüssel mit `EINSDREI_SECRET` verschlüsselt.
  - Wer zurückspielt, braucht dieselbe Projektversion (Migrationen) und denselben Schlüssel.
- **Kontaktdaten in den Einstellungen** (offen seit Etappe 8): Entscheid Alexander.
- **Formulareingänge** (Modul Formulare) sind Personendaten von Besuchern, nicht von Benutzern. Sie lassen sich in der Eingangsliste einzeln löschen; ein Export pro Besucher-E-Mail ist nicht gebaut.
- **Eigene Feldtypen, weitere Hooks** (vor dem Speichern, Lesen, Veröffentlichen, Löschen) und **Ansichten von Modulen** in der Verwaltung: bewusst zurückgestellt, bis ein Modul sie braucht (Entscheid Etappe 6).
