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
- Next.js 16 (App Router, Turbopack), React 19, Tiptap 3 (Rich-Text), lucide-react (Icons), Inter (selbst ausgeliefert)
- Anmeldung: Argon2id (@node-rs/argon2), TOTP (otpauth), E-Mail über SMTP (nodemailer)
- Browser-Tests: Playwright 1.63 (passend zum vorinstallierten Chromium) mit axe-core
- Später: S3-kompatibler Bucket

TypeScript bleibt auf 6.0.x, weil typescript-eslint TypeScript 7 noch nicht unterstützt.

## Befehle

```bash
pnpm install
docker compose up -d          # lokale Postgres-Instanz (Port 5432, Benutzer/Passwort einsdrei)
pnpm check                    # typecheck + lint + test (muss vor jedem Etappen-Abschluss grün sein)
pnpm typecheck
pnpm lint
pnpm test                     # Tests gegen echte Postgres-Instanz (TEST_DATABASE_URL oder DATABASE_URL)
pnpm build                    # Pakete nach dist/ (vor typecheck nötig; pnpm check macht das)
pnpm --filter lollis e2e      # Browser-Tests (baut die App, Port 3100, Datenbank lollis_e2e)
pnpm --filter lollis dev      # App lokal (braucht apps/lollis/.env.local, siehe .env.example)
pnpm release 1.0.1            # neue Version aller Pakete setzen; Push veröffentlicht über .github/workflows/release.yml
node packages/create-einsdrei/dist/index.js projects/<name> --name "Name"   # neues Projekt (veröffentlicht: pnpm dlx @3pwebquery/create-einsdrei)
```

Pakete heissen veröffentlicht `@3pwebquery/einsdrei-*` (GitHub Packages), im Code `@einsdrei/*` (Alias). Filter im Arbeitsbereich: `pnpm --filter @3pwebquery/einsdrei-cms build`.

Im Projekt (ab Etappe 3: `apps/lollis`):

```bash
einsdrei migrate:generate --name <name>     # SQL-Migration aus der Konfiguration erzeugen
einsdrei migrate:generate --rename tabelle.alt=neu   # Umbenennung statt Löschen + Anlegen
einsdrei migrate:generate --allow-data-loss # Löschen ausdrücklich erlauben
einsdrei migrate                            # ausstehende Migrationen ausführen (DATABASE_URL)
einsdrei migrate:status
einsdrei migrate:check                      # CI: weicht die Konfiguration von den Migrationen ab?
einsdrei user:invite --email x --role admin # Person einladen, Link wird ausgegeben (erster Administrator)
einsdrei publish:scheduled                  # fällige geplante Veröffentlichungen (die App macht das jede Minute)
einsdrei cleanup                            # Aufbewahrung: Anmeldeprotokoll > 90 Tage, abgelaufene Sitzungen/Token
einsdrei backup --verify                    # Sicherung (BACKUP_DIR oder BACKUP_S3_*) + Probe-Wiederherstellung
einsdrei backup:list / einsdrei restore --id <sicherung> [--force]
pnpm --filter lollis import:wordpress --probe   # Import der alten Seite nur lesen (NODE_USE_ENV_PROXY=1 hinter Proxy)
pnpm --filter lollis import:wordpress           # einmaliger Import in eine leere Datenbank (--ab-seiten nach Abbruch)
pnpm --filter lollis exec node --import jiti/register scripts/uebersetzung-startseite.ts   # Startseite en/fr/it als Entwurf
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
    src/auth/             Rollen, Rechte, Anmeldung, Sitzungen, Zwei-Faktor, Token, Anfragebegrenzung
    src/mail/             E-Mail (SMTP, Postausgang) und Vorlagen
    src/media/            Mediathek: Speicher (lokal/S3), Bildgrössen (sharp), Verwendung, Löschen
    src/rest/             REST-Handler (Web-Request → Response), OpenAPI
    src/i18n/             Sprache der Oberfläche (de/en), Übersetzung der Meldungen
    src/custom/           Eigene Inhaltstypen aus der Verwaltung: Definition (JSON), Prüfung, Struktur-Dienst
    src/settings/         Einstellungen der Website (Einzeleintrag site-settings, Kontrastprüfung, siteSettings())
    src/audit/            Änderungsprotokoll (einsdrei_audit_log)
    src/schedule/         Geplantes Veröffentlichen (einsdrei_scheduled, runDue mit Datenbank-Sperre)
    src/backup/           Datensicherung und Wiederherstellung (einsdrei backup/restore)
    src/cli/              Befehl `einsdrei`
    src/index.ts          Öffentliche Schnittstelle – das Einzige, was Projekte importieren
    test/                 Vitest gegen echte Postgres-Instanz
  cms-admin/              @einsdrei/cms-admin – Verwaltungsbereich
    src/index.tsx         createAdmin(cms) → Page, generateMetadata; AdminDocument (Server)
    src/client-entry.ts   @einsdrei/cms-admin/client – nur Client-Code (z. B. error.tsx)
    src/client/           Client-Komponenten (Formulare, Feld-Editoren, Dialoge)
    src/views/            Server-Ansichten (Liste, Formular, Benutzer, Konto)
    src/styles/           tokens.css (Design-Tokens), admin.css
  cms-editor/             @einsdrei/cms-editor – Live-Bearbeitung
    src/mark.ts           createMarker(on): Markierungen data-ed-* (für Besucher leer)
    src/server.tsx        getEditorUser(cms), EditorMount (Server) – lädt den Editor nur für Bearbeitende
    src/client/           Editor (Leiste, Bearbeiten an Ort und Stelle, Seitenleiste), DocStore (Sichern, Konflikte)
  cms-module-forms/       Modul Formulare (Formulare, Anfragen, Spam-Schutz, E-Mail)
  cms-module-blog/        Modul Blog (Beiträge, Kategorien, Abfragen)
  create-einsdrei/        Projekt-Generator (template/ = Vorlage eines neuen Projekts)
projects/
  beispiel/               mit create-einsdrei erzeugtes Projekt (Pakete per Version, nicht aus dem Arbeitsbereich)
apps/
  lollis/                 Kundenprojekt: Konfiguration, Einbindung, Blöcke, Design
    einsdrei.config.ts    Inhaltsmodell
    migrations/           erzeugte SQL-Migrationen (eingecheckt)
    app/(admin)/          Verwaltungsbereich (eigenes Root-Layout)
    app/api/v1/           REST-Schnittstelle (inkl. /files für Bilder)
    app/(site)/           öffentliche Seite (eigenes Root-Layout, Tokens hell/dunkel, Altershinweis)
    blocks/               Blöcke: definitions.ts (Felder), render.tsx (Darstellung)
    src/site/             Daten und Komponenten der öffentlichen Seite
    scripts/              einmaliger WordPress-Import
    e2e/                  Playwright-Tests
docs/                     PRD, Entscheide, Design, Bauberichte
```

Pakete werden erst angelegt, wenn sie gebraucht werden (keine leeren Hüllen).

## Regeln

- **Etappen strikt nach PRD (1–6).** Nach jeder Etappe anhalten, bis Alexander sie abgenommen hat.
- **Keine Attrappen:** keine Platzhalter-Funktionen, keine erfundenen Daten, keine Schaltflächen ohne Funktion, kein TODO statt Code. Was nicht gebaut ist, erscheint nicht in der Oberfläche.
- **Jede Etappe endet mit:** Typprüfung ohne Fehler, Lint ohne Fehler, Tests grün. Datenbanktests gegen echte Postgres-Instanz, nie gegen Mocks. Ab Etappe 4 zusätzlich Playwright.
- **Schemaänderungen nur über erzeugte, eingecheckte SQL-Migrationen.** Ausgeführte Migrationen nie ändern.
- **Rechte und Validierung immer serverseitig.** Der Browser entscheidet nie.
- **Module** mit `defineModule` (Inhaltstypen, Endpunkte, Hooks); Schnittstelle Version 1, brechende Änderungen nur mit Hauptversion. Pakete immer gemeinsam versionieren (`pnpm release`).
- **Projekte und Module nur über die öffentliche Schnittstelle** (`@einsdrei/cms` → `src/index.ts`), nie über interne Dateien.
- **Aktuelle Versionen und Doku prüfen**, bevor eine Bibliothek eingesetzt wird; nicht aus dem Gedächtnis.
- **Baubericht** am Ende jeder Etappe: `docs/berichte/etappe-N.md` (was gebaut, Start/Prüfung, erfüllte Abnahmekriterien mit Testnamen, Offenes).
- **Design-Tokens:** Farb-, Abstands- und Schriftwerte nur als CSS-Variablen, keine festen Werte in Komponenten.
- **Barrierefreiheit WCAG 2.2 AA** in Admin und öffentlicher Seite: Kontraste, sichtbarer Fokus, Tastatur, Alternativtexte.
- **Admin-Design:** dunkel, ruhig, Inter; gemeinsame Komponenten in `packages/cms-admin`, der Editor nutzt sie mit. Werte in `docs/design-admin.md`. Keine Funktionen aus den Referenzbildern nachbauen, die nicht im PRD stehen.
- **lollis.ch-Design:** eigene Tokens (hell/dunkel), Werte in `docs/design-lollis.md`; Schriften selbst ausliefern.
- **Zugriff im Code:** `cms.as(benutzer)` für alles, was von aussen kommt (REST, Verwaltung, Editor); `cms.system` nur für Skripte, Importe, Hooks.
- **Fehler des Kerns** über `isCmsError`/`code` erkennen, nie über `instanceof` (Pakete können doppelt gebündelt sein).
- **Formulare:** Fehler am Feld plus Zusammenfassung mit Links; Knöpfe bleiben aktiv (ausser beim Senden); ungespeicherte Änderungen sichtbar und beim Verlassen nachfragen; optionale Felder mit «(optional)».
- **Sprachen:** Inhalte von lollis.ch in de (ohne Präfix), en, fr, it (`proxy.ts`, `getLocale()`); Oberflächentexte in `src/site/i18n.ts`. Verwaltung und Editor de/en: Texte nie fest im Code, sondern im Wörterbuch des Pakets; Beschriftungen der Konfiguration als `{ de, en }`; neue Meldungen des Kerns in `packages/cms/src/i18n/messages.ts` ergänzen (Test prüft das).
- **Zwischenspeicher:** Daten für Besucher nur über `cached(…)` in `src/site/data.ts` lesen; der Schlüssel enthält den Änderungsstand (`cms.contentVersions()`). Bearbeitende lesen nie aus dem Zwischenspeicher.
- **Betrieb (Etappe 9):** Jede Änderung läuft über die Wrapper in `data/changes.ts` und landet im Änderungsprotokoll; neue Schreibwege nie daran vorbei. Projekte starten `cms.startJobs()` im Server (nicht während `next build`). Personendaten nur über `auth.deleteUser`/`cms.exportUserData` löschen bzw. exportieren. Neue Systemtabellen brauchen eine Projekt-Migration und erscheinen in der Sicherung automatisch.
- **Einstellungen der Website (Etappe 8):** Name, Logos, Favicon, SEO, Social-Links und Akzentfarben kommen aus dem Einzeleintrag `site-settings` (nur Administratoren ändern ihn). Die Website liest sie über `getSettings()` (lollis) bzw. `siteSettings()` (Vorlage), nie fest im Code; Akzentfarben nur mit `settings.colors` und Kontrastprüfung im Kern.
- **Eigene Inhaltstypen (Etappe 7):** Administratoren legen sie in der Verwaltung an («Inhaltsmodell»); Strukturänderungen führt der Kern aus und protokolliert sie (`einsdrei_schema_log`), nicht über Migrationsdateien. Vor dem Lesen von `cms.config` in Anfragen `await cms.ready()`; Zugriff ohne Typen über `api.collection(slug)` / `api.global(slug)`. Darstellung in `src/site/CustomContent.tsx` (lollis) bzw. `src/site.tsx` (Vorlage).
- **Live-Bearbeitung:** Komponenten markieren Felder nur über `getMarker()` (`mark.field`, `mark.block`, `mark.entry`); Besucher erhalten keine Markierungen und keinen Editor-Code (Browser-Test `editor.spec.ts`).
- **Barrierefreiheit prüfen:** jede neue Ansicht in `apps/lollis/e2e` mit axe (keine Verstösse) und per Tastatur.
- Code privat, keine Veröffentlichung auf npm (Pakete nur privat in GitHub Packages). Texte in der Oberfläche auf Deutsch (Schweizer Schreibweise, «ss» statt «ß»).

## Datenmodell (Kurzfassung)

- Einfache Felder = typisierte Spalten; Rich-Text = JSONB; Einfachverknüpfung = Fremdschlüssel (`ON DELETE SET NULL`); Mehrfachverknüpfung = Zwischentabelle `<tabelle>_<feld>`; Liste = Untertabelle `<tabelle>_<feld>` mit `parent_id`, `position`; Gruppe = Spalten mit Präfix.
- Übersetzbare Felder in `<tabelle>_locales` (eine Zeile pro Sprache); übersetzbare Listen/Verknüpfungen mit Spalte `locale`.
- Systemspalten: `id` (UUIDv7), `status` (draft/published), `author_id`, `created_at`, `updated_at`, `deleted_at` (Papierkorb).
- Pflichtfelder werden erst beim Veröffentlichen erzwungen; Entwürfe dürfen unvollständig sein.
- Eindeutige Felder gelten über alle Einträge, auch im Papierkorb (sonst scheitert das Wiederherstellen).
