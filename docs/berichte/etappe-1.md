# Baubericht Etappe 1: Schema und Datenzugriff

Stand: 27.11.2026 · Paket `@einsdrei/cms` 0.1.0

## Was gebaut wurde

**Monorepo:** pnpm-Workspace mit TypeScript strict, ESLint (strict-type-checked), Vitest, `docker-compose.yml` für Postgres 18 und CI-Workflow (`.github/workflows/ci.yml`: Typprüfung, Lint, Tests gegen Postgres, Build). Es gibt nur `packages/cms`, die übrigen Pakete entstehen mit ihren Etappen.

**Definitionen im Code** (`src/config`)
- `defineCollection`, `defineGlobal`, `defineConfig` und Feld-Hilfen `field.*`
- Feldtypen: Text, Rich-Text (Tiptap-JSON), Zahl (ganz oder dezimal), Datum (Tag oder Zeitpunkt), Auswahl (einfach oder mehrfach), Ja/Nein, Verknüpfung (einfach oder mehrfach), Gruppe, Liste
- Bild und Blockbereich fehlen noch, sie brauchen Medien und Blöcke (Etappe 3).
- Die Konfiguration wird beim Start vollständig geprüft. Ungültige Slugs, reservierte Namen, unbekannte Verknüpfungsziele, Namenskollisionen, übersetzbare Felder ohne eingerichtete Sprachen usw. führen zu `ConfigError` mit deutscher Meldung.
- TypeScript-Typen der Einträge, der Eingaben und der Filterpfade werden direkt aus der Definition abgeleitet, ohne Code-Generierung.

**Datenbankmodell** (`src/model`): Aus der Konfiguration entsteht ein physisches Modell.
- Einfache Felder werden zu typisierten Spalten, Gruppen zu Spalten mit Präfix.
- Rich-Text wird als JSONB gespeichert.
- Eine Einfachverknüpfung ist ein Fremdschlüssel (`ON DELETE SET NULL`), eine Mehrfachverknüpfung eine Zwischentabelle mit Reihenfolge.
- Listen liegen in Untertabellen und lassen sich verschachteln.
- Übersetzbare Felder liegen in `<tabelle>_locales`.
- Systemspalten: `id` (UUIDv7), `status`, `author_id`, `created_at`, `updated_at`, `deleted_at`.
- Prüfregeln für Auswahlwerte, Indizes und eindeutige Felder werden mit angelegt. Zu lange Namen werden eindeutig auf 63 Zeichen gekürzt.

**Migrationen** (`src/migrations`, Befehl `einsdrei`)
- `migrate:generate` vergleicht die Konfiguration mit dem eingecheckten Modellstand (`migrations/_snapshot.json`) und schreibt eine nummerierte SQL-Datei.
- Umbenennungen werden ausdrücklich angegeben (`--rename`). Datenverlust bricht ab, ausser mit `--allow-data-loss`; er wird in der Datei als `-- DATENVERLUST` vermerkt.
- `migrate` führt jede Migration in einer eigenen Transaktion aus. Eine Sperre verhindert parallele Deploys, eine Prüfsumme erkennt nachträglich veränderte Dateien, und die Reihenfolge wird geprüft.
- `migrate:status` zeigt ausgeführte und ausstehende Migrationen, `migrate:check` ist für CI gedacht.

**Datenzugriff** (`src/data`), über `createCms(config, { pool | connectionString })`
- Inhaltstypen: `find` (Filter mit und/oder, Sortierung, Seiten), `findById`, `count`, `create`, `update` (Teiländerung), `delete` (Papierkorb), `restore` und `purge` (endgültig, nur aus dem Papierkorb)
- Einzeleinträge: `get` und `update`, immer genau eine Zeile, auch bei gleichzeitigen Speicherungen
- Mehrsprachigkeit pro Aufruf (`locale`) mit Rückfall auf die Standardsprache
- Jede Speicherung wird serverseitig mit Zod geprüft. Entwürfe dürfen unvollständig sein; beim Veröffentlichen sind Pflichtfelder nötig.
- Datenbankfehler zu eindeutigen Werten und fehlenden Verknüpfungen erscheinen als Fehler am Feld.
- Fehlermeldungen sind auf Deutsch (Schweizer Schreibweise).

## Starten und prüfen

```bash
pnpm install
docker compose up -d
cp .env.example .env    # DATABASE_URL für lokale Postgres
pnpm check              # Typprüfung + Lint + 64 Tests gegen Postgres
pnpm build
```

Die Tests legen pro Testdatei eine frische Datenbank `einsdrei_test_*` an und löschen sie danach. Verbindung: `TEST_DATABASE_URL`, sonst `DATABASE_URL`, sonst `postgres://einsdrei:einsdrei@localhost:5432/einsdrei`.

Ergebnis in der Build-Umgebung (Postgres 16.15, Node 22.23): Typprüfung 0 Fehler, Lint 0 Fehler, **64 von 64 Tests grün**, Build erfolgreich.

## Abnahmekriterien aus dem PRD

| Kriterium | Erfüllt | Beleg (Test) |
| --- | --- | --- |
| Ein Inhaltstyp «Seite» mit fünf Feldtypen lässt sich **definieren** | ja (Text, Rich-Text, Zahl, Datum, Auswahl) | `test/acceptance.test.ts` › Abnahme Etappe 1: Inhaltstyp «Seite» |
| … **migrieren** | ja | › erzeugt aus der Definition eine SQL-Migration mit echten Spalten und führt sie aus |
| … **anlegen, lesen** | ja | › legt eine Seite an und liest sie typisiert zurück |
| … **ändern** | ja | › ändert eine Seite teilweise und veröffentlicht sie |
| … **löschen** | ja (Papierkorb, Wiederherstellen, endgültig) | › löscht eine Seite in den Papierkorb, stellt sie wieder her und löscht sie endgültig |
| Tests laufen gegen eine **echte Postgres-Instanz** | ja | `test/helpers/db.ts` (keine Mocks); alle Datenbanktests |
| Typisierte Lese- und Schreibfunktionen | ja | `test/types.test.ts` › leitet die Typen gelesener Einträge aus der Definition ab |
| Migrationen als nachvollziehbare SQL-Dateien, keine stillen Änderungen | ja | `test/migrations.test.ts` › entwickelt ein Schema weiter, ohne vorhandene Daten zu verlieren; › löscht Spalten und Tabellen nur mit ausdrücklicher Erlaubnis |
| Mehrsprachigkeit von Anfang an im Datenmodell | ja (Speicherung, Rückfall, Filter) | `test/localization.test.ts` › speichert pro Sprache und fällt bei fehlender Übersetzung auf die Standardsprache zurück |
| Serverseitige Validierung | ja | › weist ungültige Eingaben serverseitig mit Fehler am Feld ab; `test/validation.test.ts` |

## Offen und bewusst nicht in Etappe 1

- **Fremdschlüssel `author_id` → Benutzer:** Etappe 2, per Migration (Entscheid).
- **Feldtypen Bild und Blockbereich**, Versionen, Trennung von Entwurf und veröffentlichtem Stand: Etappe 3.
- **Erlaubte Knoten im Rich-Text:** Etappe 1 prüft nur die Struktur des Tiptap-JSON. Welche Knoten pro Feld erlaubt sind, folgt mit dem Editor.
- **Filter auf Felder innerhalb von Listen** (z. B. `prices.minutes`) werden mit klarer Meldung abgelehnt. Sie kommen, sobald ein Projekt sie braucht.
- **Ein Feld nachträglich übersetzbar machen** verschiebt die Spalte in eine andere Tabelle. Der Generator meldet das als Datenverlust; das Kopieren der Werte muss in der Migration von Hand ergänzt werden. Ein automatischer Weg ist möglich, wenn das in Etappe 5 nötig wird.
- **Postgres-Version:** Lokal und in CI ist Postgres 18 vorgesehen. In dieser Build-Umgebung ist nur Postgres 16 installiert, die Tests liefen deshalb gegen 16. Der Code nutzt keine versionsspezifischen Funktionen.
- **TypeScript 7:** sobald typescript-eslint es unterstützt.
