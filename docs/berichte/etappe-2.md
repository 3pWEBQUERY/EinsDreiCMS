# Baubericht Etappe 2: Anmeldung, Rechte, Verwaltungsbereich

Stand: 27.11.2026 · Pakete `@einsdrei/cms` und `@einsdrei/cms-admin` 0.1.0, App `apps/lollis`

## Was gebaut wurde

### Kern (`@einsdrei/cms`)

**Rollen und Rechte**
- Eingebaute Rollen: `admin` (Administrator) und `editor` (Redakteur). Ein Projekt kann eigene Rollen ergänzen, mit oder ohne Zugang zum Verwaltungsbereich.
- Rechte gelten pro Inhaltstyp und Aktion (lesen, anlegen, ändern, veröffentlichen, löschen) und werden als Funktion im Code festgelegt.
- Standard: Administratoren dürfen alles. Redakteure dürfen lesen, anlegen und ändern, aber nicht veröffentlichen und nicht löschen. Besucher lesen nur Veröffentlichtes und sehen keinen Autor.
- Jeder Zugriff läuft über `cms.as(benutzer)` mit Prüfung auf dem Server oder ausdrücklich über `cms.system` (Skripte, Importe).
- `cms.permissions(benutzer)` liefert die Rechte für Oberflächen.
- Die Spalte `author_id` verweist jetzt auf die Benutzer, wie in Etappe 1 angekündigt.

**Anmeldung** (`cms.auth`)
- **Passwort:** E-Mail und Passwort, gehasht mit Argon2id (OWASP-Werte). Mindestens 12 Zeichen; das Passwort darf den Namensteil der E-Mail nicht enthalten.
- **Sitzung:** HttpOnly-Cookie. Das Token liegt in der Datenbank nur als Hash. 12 h ohne Aktivität, höchstens 7 Tage.
- **Einladung** per E-Mail, 7 Tage gültig. Das Konto wird erst mit dem selbst gesetzten Passwort aktiv.
- **Passwort zurücksetzen** über einen Link, 1 Stunde gültig. Die Antwort ist immer gleich, damit niemand erfährt, welche Adressen ein Konto haben. Danach sind alle Sitzungen beendet.
- **Zwei-Faktor** mit Authenticator-App (TOTP):
  - Das Geheimnis ist verschlüsselt gespeichert.
  - Ein Code gilt nur einmal.
  - Dazu kommen 10 Wiederherstellungscodes.
- **Begrenzung der Anmeldeversuche:**
  - pro E-Mail: 5 Fehlversuche in 15 Minuten
  - pro Adresse: 30 Versuche in 15 Minuten
  - pro Zwei-Faktor-Konto: 5 falsche Codes in 15 Minuten
  - für «Passwort vergessen» gelten eigene Grenzen
- **Anmeldeprotokoll** mit Ergebnis, Grund, Adresse und Gerät.
- **Benutzerverwaltung** (nur Administratoren): einladen, Rolle und Name ändern, sperren, löschen. Der letzte aktive Administrator ist geschützt.
- **Zugriffstoken für Apps:** Ablauf 1 bis 365 Tage, widerrufbar, nur als Hash gespeichert.

**E-Mail:** SMTP über nodemailer, in Entwicklung und Tests ein Postausgang. Vorlagen auf Deutsch.

**REST-Schnittstelle** (`createRestHandler`, Web-Standard Request/Response)
- Für jeden Inhaltstyp unter `/api/v1/<slug>`: auflisten (Filter als JSON, Sortierung, Seiten, Sprache, Papierkorb, Status), lesen, anlegen, ändern, in den Papierkorb, wiederherstellen, endgültig löschen.
- Einzeleinträge unter `/api/v1/globals/<slug>`.
- Anmeldung unter `/api/v1/auth/*`: anmelden (Cookie oder `mode: "token"` für Apps), zweiter Schritt, abmelden, `me`, Einladung, Passwort, Zwei-Faktor, Token.
- Benutzerverwaltung unter `/api/v1/users` und `/api/v1/login-events`.
- OpenAPI 3.1 unter `/api/v1/openapi.json`, aus dem Schema erzeugt und mit `operationId` (für Swift-Generatoren).
- **Schutz:**
  - CSRF-Prüfung für Anfragen mit Cookie
  - Anfragebegrenzung pro Token, Benutzer oder Adresse (Standard 300 pro Minute, in Postgres)
  - eine abgelaufene Sitzung beim Speichern meldet 401, nicht 403
  - unbekannte Fehler verraten keine Details

**Befehl** `einsdrei user:invite`: lädt eine Person ein und gibt den Link aus, zum Beispiel für den ersten Administrator.

### Verwaltungsbereich (`@einsdrei/cms-admin`)

Design nach `docs/design-admin.md`, von Alexander freigegeben. Alle Werte sind Design-Tokens in `src/styles/tokens.css`.

- **Anmeldung:** Anmelden mit zweitem Schritt bei Zwei-Faktor, Einladung annehmen, Passwort vergessen, Passwort zurücksetzen.
- **Rahmen:**
  - Kopfleiste mit Inhalte, Benutzer (nur Administratoren), Konto und Abmelden
  - Icon-Leiste und einklappbares Panel; der Zustand wird gemerkt
  - «Zum Inhalt springen» als erster Fokus
- **Inhaltsliste:** Suche, Statusfilter (Alle, Entwürfe, Veröffentlicht, Papierkorb) und sortierbare Spalten, alles in der Adresse. «1–25 von 57», Seiten, getrennte Zustände «leer» und «keine Treffer» (mit Zurücksetzen). Auf dem Handy fallen Nebenspalten weg.
- **Formular für Einträge und Einzeleinträge:**
  - Editoren für alle Feldtypen aus Etappe 1:
    - Text
    - Rich-Text (Tiptap, speichert JSON)
    - Zahl (liest «1'250,50»)
    - Datum und Zeitpunkt
    - Auswahl und Mehrfachauswahl
    - Ja/Nein
    - Verknüpfung (einfach und mehrfach)
    - Gruppe
    - Liste (hinzufügen, verschieben, entfernen)
  - Aktionen, je nach Rechten: Entwurf speichern, Veröffentlichen, Änderungen veröffentlichen, Zurückziehen, In den Papierkorb, Wiederherstellen, Endgültig löschen. Die Bestätigung läuft über `<dialog>`; der Fokus liegt zuerst auf «Abbrechen».
  - Fehler stehen am Feld, dazu eine Zusammenfassung mit Links zu den Feldern, die den Fokus erhält.
  - Ungespeicherte Änderungen sind sichtbar; beim Verlassen fragt der Browser nach.
  - Ist die Sitzung abgelaufen, bleiben die Eingaben erhalten, und es gibt einen Link zum Anmelden in einem neuen Tab.
  - Bei Mehrsprachigkeit gibt es einen Sprachumschalter.
- **Benutzer:** Liste mit Rolle, Zugang, Zwei-Faktor und letzter Anmeldung. Dazu Einladen, Bearbeiten (Rolle, Name, sperren, entsperren, Einladung erneut senden, löschen) und das Anmeldeprotokoll.
- **Mein Konto:** Name, Passwort ändern, Zwei-Faktor einrichten (QR-Code und Schlüssel zum Abtippen, Wiederherstellungscodes zum Speichern oder Kopieren), neue Codes erzeugen, Zwei-Faktor ausschalten, Zugriffstoken erstellen und widerrufen.
- **Fehlerseite** mit «Erneut versuchen» und «Seite neu laden».

### Projekt lollis.ch (`apps/lollis`)

- Next.js 16 mit dem Verwaltungsbereich unter `/admin`, der REST-Schnittstelle unter `/api/v1` und dem Inhaltstyp «Seite» (Titel, Adresse).
- Migration `0001_initial.sql`.
- Sicherheits-Header für `/admin` und `/api`: `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`.
- Die öffentliche Seite gibt es noch nicht (Etappe 3).

## Starten und prüfen

```bash
pnpm install
docker compose up -d
pnpm check                         # Build + Typprüfung + Lint + 103 Tests gegen Postgres
pnpm --filter lollis e2e           # 12 Browser-Tests (baut die App, Port 3100)
```

App lokal mit erstem Administrator:

```bash
cd apps/lollis
cp .env.example .env.local         # EINSDREI_SECRET setzen: openssl rand -base64 48
createdb lollis                    # oder über docker compose
pnpm exec einsdrei migrate
pnpm exec einsdrei user:invite --email du@example.ch --name Alexander --role admin
pnpm dev                           # Link aus der Ausgabe öffnen, Passwort festlegen
```

Ergebnis in der Build-Umgebung:
- Typprüfung und Lint ohne Fehler in allen drei Paketen
- **103 von 103** Tests gegen Postgres
- **12 von 12** Browser-Tests
- CI auf GitHub (Postgres 18, inklusive Browser-Tests): grün ab Commit `c25015a`. Die Läufe für die Zwischenstände «Teil 2» und «Teil 3» scheiterten, weil der Build-Befehl `--filter ./packages/**` ohne Anführungszeichen stand und die Shell die Ordnernamen einsetzte. Lokal fiel das wegen vorhandener `dist`-Ordner nicht auf; behoben in `c25015a`.

## Abnahmekriterien aus dem PRD

| Kriterium | Erfüllt | Beleg (Test) |
| --- | --- | --- |
| Ein Redakteur ohne Veröffentlichungsrecht kann **speichern** | ja | `packages/cms/test/acceptance-etappe2.test.ts` › Redakteur speichert einen Entwurf über die API; `apps/lollis/e2e/admin.spec.ts` › Abnahme Etappe 2: Redakteur speichert Entwürfe, kann aber nicht veröffentlichen – auch nicht per API |
| … aber **nicht veröffentlichen** | ja | `acceptance-etappe2.test.ts` › Server lehnt Veröffentlichen durch den Redakteur bei direktem API-Aufruf ab; `test/access.test.ts` › Redakteur speichert Entwürfe, darf aber nicht veröffentlichen |
| Der Server lehnt den Versuch auch bei **direktem API-Aufruf** ab | ja (403 «Keine Berechtigung: Veröffentlichen») | `acceptance-etappe2.test.ts` (REST-Handler); `e2e/admin.spec.ts` (echter Server, `PATCH /api/v1/pages/:id`) |
| Benutzer, Sitzungen, Rollen | ja | `test/auth.test.ts` (11 Tests), `test/access.test.ts` (7 Tests) |
| Listen- und Formularansicht pro Inhaltstyp | ja | `e2e/admin.spec.ts` › Liste: Suche, Statusfilter, Sortierung und leere Treffer; › Administrator veröffentlicht, zieht zurück, legt in den Papierkorb und stellt wieder her; › Pflichtfelder: Zusammenfassung mit Links zu den Feldern |
| PRD-Kernfunktionen Anmeldung (Argon2id, HttpOnly-Cookie, Einladung, Passwort zurücksetzen, Zwei-Faktor, Begrenzung, Protokoll) | ja | `test/auth.test.ts`, `test/rest.test.ts`, `e2e/admin.spec.ts` › Zwei-Faktor einrichten …; › Passwort vergessen …; › Benutzer einladen … |
| REST mit Rechteprüfung, Token mit Ablauf und Widerruf, OpenAPI, Begrenzung | ja | `test/rest.test.ts` (12 Tests) |
| WCAG 2.2 AA im Verwaltungsbereich | axe ohne Verstösse auf allen 10 Ansichten; Tastatur und Fokus geprüft | `e2e/admin.spec.ts` › Barrierefreiheit …; › Tastatur …; › Handy (375 px) … |

## Offen und Hinweise

- **E-Mail-Versand:** Es ist noch kein SMTP-Anbieter festgelegt. Ohne `SMTP_URL` erscheinen Einladungen und Links zum Zurücksetzen nur im Server-Protokoll. Vor dem Livegang von lollis.ch muss ein Anbieter gewählt und `SMTP_URL`/`MAIL_FROM` auf Railway gesetzt sein.
- **Feld-Editoren:** Die Browser-Tests decken die Felder von lollis.ch ab (Text). Alle anderen Feld-Editoren (Rich-Text, Zahl, Datum, Auswahl, Verknüpfung, Gruppe, Liste) habe ich mit einer vorübergehenden Testkonfiguration im Browser durchgespielt, einschliesslich Speichern, Lesen und axe. Sie sind aber noch nicht dauerhaft automatisiert getestet. Das folgt in Etappe 3, sobald lollis.ch diese Felder braucht.
- **Entwurf neben veröffentlichtem Stand:** Ein veröffentlichter Eintrag kann nur geändert werden, wer veröffentlichen darf. Mit Etappe 3 (Versionen) kann ein Redakteur an einem Entwurf arbeiten, während der veröffentlichte Stand sichtbar bleibt.
- **Konflikterkennung** bei gleichzeitigem Bearbeiten folgt in Etappe 4.
- **Datenschutz:** Anmeldeprotokoll und Begrenzungszähler werden noch nicht automatisch gelöscht. Eine Aufbewahrungsfrist (z. B. 90 Tage) gehört zu «Betrieb und Datenschutz» und sollte vor dem Livegang festgelegt werden.
- **Railway:** Die App ist noch nicht deployt. In Etappe 3 kommen App-Dienst, Bucket und Variablen (`EINSDREI_SECRET`, `PUBLIC_URL`, SMTP) dazu.
- **Rich-Text:** Links werden über den Browser-Dialog `prompt()` eingegeben. Er ist mit der Tastatur bedienbar, aber schlicht. Mit dem Live-Editor (Etappe 4) kommt ein eigenes Link-Feld.
