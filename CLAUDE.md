# EinsDrei-CMS

Persönliches CMS von Alexander: Kern als Paket, jedes Projekt als Konfiguration. Erstes Projekt: Redesign von lollis.ch.
Die vollständige Spezifikation steht in `docs/PRD.md`. **Bei Widersprüchen gilt das PRD. Fehlt etwas, nachfragen statt raten.**
Getroffene Entscheide stehen in `docs/entscheide.md`, Bauberichte in `docs/berichte/etappe-N.md`.

## Stack

- TypeScript (strict, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`), ESM, Node ≥ 22.12
- pnpm-Monorepo (pnpm 10)
- PostgreSQL (eine Datenbank pro Projekt; produktiv auf Railway, Image `postgres-ssl:18`)
- Drizzle ORM (Abfragen), eigener Migrations-Generator (SQL-Dateien), `pg` als Treiber
- Zod 4 (Validierung), Vitest 5 (Tests), ESLint 10 + typescript-eslint (strict-type-checked)
- Später: Next.js (App Router), Tiptap, S3-kompatibler Bucket, Playwright

TypeScript bleibt auf 6.0.x, weil typescript-eslint TypeScript 7 noch nicht unterstützt.

## Befehle

```bash
pnpm install
docker compose up -d          # lokale Postgres-Instanz (Port 5432, Benutzer/Passwort einsdrei)
pnpm check                    # typecheck + lint + test (muss vor jedem Etappen-Abschluss grün sein)
pnpm typecheck
pnpm lint
pnpm test                     # Tests gegen echte Postgres-Instanz (TEST_DATABASE_URL oder DATABASE_URL)
pnpm build                    # Pakete nach dist/
```

Im Projekt (ab Etappe 3: `apps/lollis`):

```bash
einsdrei migrate:generate --name <name>     # SQL-Migration aus der Konfiguration erzeugen
einsdrei migrate:generate --rename tabelle.alt=neu   # Umbenennung statt Löschen + Anlegen
einsdrei migrate:generate --allow-data-loss # Löschen ausdrücklich erlauben
einsdrei migrate                            # ausstehende Migrationen ausführen (DATABASE_URL)
einsdrei migrate:status
einsdrei migrate:check                      # CI: weicht die Konfiguration von den Migrationen ab?
```

## Ordnerstruktur

```
packages/
  cms/                    @einsdrei/cms – Kern
    src/config/           Feld-Definitionen, defineCollection/defineGlobal/defineConfig, Typableitung
    src/model/            Konfiguration → physisches Datenbankmodell (Tabellen, Spalten, Speicherplan)
    src/migrations/       Modellvergleich → SQL, Migrationsdateien, Ausführung
    src/validation/       Zod-Schemas (Entwurf/Veröffentlichen), deutsche Meldungen
    src/data/             Lesen, Schreiben, Filtern, Papierkorb, Einzeleinträge
    src/db/               Drizzle-Tabellen aus dem Modell
    src/cli/              Befehl `einsdrei`
    src/index.ts          Öffentliche Schnittstelle – das Einzige, was Projekte importieren
    test/                 Vitest gegen echte Postgres-Instanz
  cms-editor/             @einsdrei/cms-editor (Etappe 4)
  cms-admin/              @einsdrei/cms-admin (Etappe 2)
  cms-module-*/           Module (Etappe 6)
apps/
  lollis/                 Kundenprojekt: nur Konfiguration, Blöcke, Design (ab Etappe 3)
docs/                     PRD, Entscheide, Design, Bauberichte
```

Pakete werden erst angelegt, wenn ihre Etappe beginnt (keine leeren Hüllen).

## Regeln

- **Etappen strikt nach PRD (1–6).** Nach jeder Etappe anhalten, bis Alexander sie abgenommen hat.
- **Keine Attrappen:** keine Platzhalter-Funktionen, keine erfundenen Daten, keine Schaltflächen ohne Funktion, kein TODO statt Code. Was nicht gebaut ist, erscheint nicht in der Oberfläche.
- **Jede Etappe endet mit:** Typprüfung ohne Fehler, Lint ohne Fehler, Tests grün. Datenbanktests gegen echte Postgres-Instanz, nie gegen Mocks. Ab Etappe 4 zusätzlich Playwright.
- **Schemaänderungen nur über erzeugte, eingecheckte SQL-Migrationen.** Ausgeführte Migrationen nie ändern.
- **Rechte und Validierung immer serverseitig.** Der Browser entscheidet nie.
- **Projekte und Module nur über die öffentliche Schnittstelle** (`@einsdrei/cms` → `src/index.ts`), nie über interne Dateien.
- **Aktuelle Versionen und Doku prüfen**, bevor eine Bibliothek eingesetzt wird; nicht aus dem Gedächtnis.
- **Baubericht** am Ende jeder Etappe: `docs/berichte/etappe-N.md` (was gebaut, Start/Prüfung, erfüllte Abnahmekriterien mit Testnamen, Offenes).
- **Design-Tokens:** Farb-, Abstands- und Schriftwerte nur als CSS-Variablen, keine festen Werte in Komponenten.
- **Barrierefreiheit WCAG 2.2 AA** in Admin und öffentlicher Seite: Kontraste, sichtbarer Fokus, Tastatur, Alternativtexte.
- **Admin-Design:** dunkel, ruhig, Inter; gemeinsame Komponenten in `packages/cms-admin`, der Editor nutzt sie mit. Werte in `docs/design-admin.md`. Keine Funktionen aus den Referenzbildern nachbauen, die nicht im PRD stehen.
- **lollis.ch-Design:** eigene Tokens (hell/dunkel), Werte in `docs/design-lollis.md`; Schriften selbst ausliefern.
- Code privat, keine Veröffentlichung auf npm. Texte in der Oberfläche auf Deutsch (Schweizer Schreibweise, «ss» statt «ß»).

## Datenmodell (Kurzfassung)

- Einfache Felder = typisierte Spalten; Rich-Text = JSONB; Einfachverknüpfung = Fremdschlüssel (`ON DELETE SET NULL`); Mehrfachverknüpfung = Zwischentabelle `<tabelle>_<feld>`; Liste = Untertabelle `<tabelle>_<feld>` mit `parent_id`, `position`; Gruppe = Spalten mit Präfix.
- Übersetzbare Felder in `<tabelle>_locales` (eine Zeile pro Sprache); übersetzbare Listen/Verknüpfungen mit Spalte `locale`.
- Systemspalten: `id` (UUIDv7), `status` (draft/published), `author_id`, `created_at`, `updated_at`, `deleted_at` (Papierkorb).
- Pflichtfelder werden erst beim Veröffentlichen erzwungen; Entwürfe dürfen unvollständig sein.
- Eindeutige Felder gelten über alle Einträge, auch im Papierkorb (sonst scheitert das Wiederherstellen).
