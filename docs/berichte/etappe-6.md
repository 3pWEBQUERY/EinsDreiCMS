# Baubericht Etappe 6: Pakete, Projekt-Generator, Module Formulare und Blog

Stand: 27.11.2026 · `@3pwebquery/einsdrei-*` 1.0.1 (im Code `@einsdrei/*`), `@3pwebquery/create-einsdrei`, App `apps/lollis`, Projekt `projects/beispiel`

Vorgaben Alexander:
- Pakete privat über GitHub Packages.
- Ein neues Projekt entsteht als Ordner im selben Repository.
- Blog und Formulare kommen beide auf lollis.ch.
- E-Mails erst ohne Versand: Der Versand ist gebaut, auf Railway fehlt noch SMTP.

## Was gebaut wurde

### Kern: Modul-Schnittstelle (Version 1, eingefroren)

- **`defineModule`** mit `name`, `collections`, `globals`, `routes` und `hooks`; eingetragen über `defineConfig({ modules: [...] })`. `MODULE_API_VERSION = 1`. Brechende Änderungen gibt es nur mit einer neuen Hauptversion.
- **Inhaltstypen eines Moduls** werden Teil der Konfiguration des Projekts. Ihre Tabellen entstehen über die Migrationen des Projekts (`einsdrei migrate:generate`), und der Zugriff ist typisiert wie bei eigenen Inhaltstypen.
- **Endpunkte** liegen unter `/api/v1/modules/<name>/<pfad>`.
  - Pfade mit Platzhaltern (`:slug`).
  - Jeder Endpunkt erhält `cms`, die angemeldete Person, die IP-Adresse, `readJson` und eine Anfragebegrenzung.
  - Unbekannte Methoden beantwortet der Kern mit 405.
- **Hooks:** `afterChange` nach jedem Speichern, auch für Inhaltstypen des Projekts.
- **E-Mail:** `cms.mailer` steht Modulen zur Verfügung (SMTP oder Postausgang im Protokoll).
- **Einsprachige Projekte:** Übersetzbare Felder eines Moduls werden dort zu normalen Feldern, deshalb läuft das Blog-Modul auch ohne Sprachen.
- **Änderungsstand eindeutig:** `cms.contentVersions()` liefert Zähler plus Zeitpunkt. Nach einer neu angelegten oder zurückgespielten Datenbank greift damit kein alter Zwischenspeicher mehr.
- **Veröffentlichen einer Übersetzung:** Eine leere Liste übernimmt die Liste der Standardsprache, wie fehlende Felder.

### Modul Formulare (`@3pwebquery/einsdrei-cms-module-forms`)

- **Inhaltstyp «Formulare»:**
  - Titel, Einleitung, Schaltfläche und Erfolgsmeldung sind übersetzbar.
  - Die Felder sind eine übersetzbare Liste: Text, E-Mail, Telefon, mehrzeiliger Text, Kontrollkästchen und Auswahl, je mit Pflicht und Hinweis.
  - Empfänger als Liste mit Kommas.
- **Eingangsliste «Anfragen»:**
  - Jede Anfrage enthält Betreff, Formular, Sprache, E-Mail der Person, die Werte und den Haken «erledigt».
  - Lesen und bearbeiten darf das Team, löschen nur die Administration.
  - Anlegen geht nur über das Formular, nicht über die Verwaltung oder REST.
- **Prüfung auf dem Server:** Fehler kommen pro Feld zurück, in der Sprache der Seite (de/en/fr/it).
- **Spam-Schutz:**
  - Ein Honigtopf-Feld und eine Mindestzeit von 3 Sekunden. Spam erhält «gesendet» als Antwort, gespeichert wird nichts.
  - Höchstens 5 Anfragen pro Adresse in 10 Minuten.
- **E-Mail an die Empfänger** bei jeder neuen Anfrage, mit Antwort-an-Adresse der Person.

### Modul Blog (`@3pwebquery/einsdrei-cms-module-blog`)

- **Beiträge:** Titel, Adresse, Datum, Kategorie, Titelbild, Kurztext und Text, übersetzbar. Dazu der Inhaltstyp «Kategorien».
- **Abfragen `latestPosts` und `postBySlug`:**
  - Nur veröffentlichte Beiträge, neueste zuerst, mit Seiten und Kategorie.
  - Beiträge mit einem Datum in der Zukunft erscheinen erst an diesem Tag (Zeitzone Europe/Zurich).
- **Neue Adresse:** Ändert sich die Adresse eines Beitrags, legt der Kern eine Weiterleitung an (aus Etappe 5).

### lollis.ch

- **Formulare:**
  - Block «Formular» mit Fehlern am Feld und einer Zusammenfassung mit Links; der Fokus springt in die Zusammenfassung.
  - Optionale Felder sind mit «(optional)» beschriftet.
  - Die Schaltfläche bleibt aktiv, ausser während des Sendens.
  - Beim Verlassen eines angefangenen Formulars fragt die Seite nach.
  - Ohne Verbindung bleiben die Eingaben erhalten, mit einer Meldung.
- **Einrichtung auf Railway** mit `scripts/einrichtung-formulare.ts` (einmal beim Deploy):
  - Die Formulare «Schreib uns» (Kontakt) und «Bewerbung» sind angelegt und veröffentlicht, beide mit Einverständnis-Kästchen.
  - Auf den Seiten «Kontakt» und «Jobs» liegen sie **als Entwurf** im Block «Formular». Sichtbar werden sie, wenn jemand die Seite prüft und veröffentlicht.
- **Blog:**
  - `/blog` mit Seiten (`?seite=2`) und Beitragsseiten `/blog/<adresse>`, in allen vier Sprachen, in der Sitemap.
  - Block «Neueste Beiträge» für beliebige Seiten.

### Pakete und Veröffentlichung

- **Sechs Pakete**, gemeinsam versioniert (1.0.0):
  - Kern, Verwaltung, Editor, die beiden Module und der Generator.
  - Veröffentlicht als `@3pwebquery/einsdrei-*` in GitHub Packages, privat.
  - Projekte importieren weiter `@einsdrei/*`, als pnpm-Alias (`"@einsdrei/cms": "npm:@3pwebquery/einsdrei-cms@^1.0.0"`).
- **`pnpm release <version>`** setzt die Version aller Pakete.
- **Veröffentlichung per Workflow:** Nach dem Push veröffentlicht `.github/workflows/release.yml`:
  1. Build, Typen, Lint und Tests gegen Postgres.
  2. Nur Versionen, die es noch nicht gibt.
  3. Danach wird **aus den veröffentlichten Paketen ein neues Projekt erzeugt**, installiert, migriert, typgeprüft und gebaut.
  - Der erste Lauf mit 1.0.0 war in allen Schritten grün.

### Projekt-Generator (`@3pwebquery/create-einsdrei`)

- **Ein Befehl:** `pnpm dlx @3pwebquery/create-einsdrei <ordner> --name "Name" --install`.
  - Der Generator legt das Projekt an, installiert es und erzeugt die erste Migration.
  - Ohne `--install` legt er nur die Dateien an.
  - Er überschreibt nie einen Ordner, der schon Inhalt hat.
- **Das neue Projekt enthält nur:**
  - Die Konfiguration: Seiten mit Textblock, Weiterleitungen, Blog.
  - Die Einbindung von Verwaltung, REST und Editor.
  - Eine schlichte öffentliche Seite mit Tokens hell/dunkel, Sitemap und robots.txt.
  - Den Zugriff auf GitHub Packages (`.npmrc` mit `NPM_TOKEN`) und eine README.
  - Kern-Code liegt nicht darin.
- **`projects/beispiel`** ist so erzeugt worden (`node packages/create-einsdrei/dist/index.js projects/beispiel --name "Beispiel"`).

### Korrektur nach der Umbenennung

- Der Editor band sein Stylesheet über den eigenen Paketnamen ein. Nach der Umbenennung liess sich der im Arbeitsbereich nicht mehr auflösen, und der Build von lollis.ch auf Railway scheiterte.
- Jetzt ist der Pfad relativ und gilt aus `src/` und `dist/` gleich. Die veröffentlichte Version 1.0.0 funktionierte in eigenständigen Projekten nur, weil pnpm den Alias zufällig mit ablegte.
- Diese Korrektur ist der Inhalt von **1.0.1**.

## Starten und prüfen

```bash
docker compose up -d
pnpm install
pnpm check                      # Build, Typen, Lint; Tests: Kern 143, Formulare 5, Blog 3, Generator 2
pnpm --filter lollis e2e        # 50 Browser-Tests (neu: e2e/module.spec.ts)
```

**Neues Projekt** (braucht ein GitHub-Token mit `read:packages` als `NPM_TOKEN`):

```bash
pnpm dlx @3pwebquery/create-einsdrei kunde --name "Kunde AG" --install
cd kunde && cp .env.example .env.local && pnpm migrate && pnpm dev
```

**Kern-Update in einem Projekt:** In `package.json` die Versionen von `@einsdrei/*` anheben, z. B. `^1.0.0` → `^1.0.1`. Auf Railway führt der Deploy die Migrationen vor dem Start aus (`pnpm migrate`).

**Railway lollis.ch:** https://lollis-production.up.railway.app
1. `/blog` öffnen. Der Blog ist noch leer; Beiträge entstehen in der Verwaltung unter «Blog».
2. In der Verwaltung «Formulare» öffnen. «kontakt» und «bewerbung» sind da; unter «Empfänger» eine Adresse eintragen.
3. Die Seite «Kontakt» öffnen. Der Entwurf enthält den Block «Formular»; prüfen und veröffentlichen. Dasselbe für «Jobs».
4. Gesendete Anfragen erscheinen unter «Anfragen». E-Mails gehen erst, wenn auf Railway `SMTP_URL` und `MAIL_FROM` gesetzt sind.

## Abnahmekriterien (PRD Etappe 6)

| Kriterium | Beleg |
| --- | --- |
| Kern als versionierte Pakete | Release-Workflow: Lauf 1 grün (alle sechs Pakete 1.0.0), Lauf 2 grün (1.0.1), beide in GitHub Packages |
| Ein neues Projekt entsteht mit einem Befehl | Release-Workflow, Schritt «Neues Projekt aus den veröffentlichten Paketen»: `pnpm dlx @3pwebquery/create-einsdrei@1.0.0 probe --install`, dann Migration, Typen, Build; `scaffold.test.ts` «legt ein Projekt an: Name und Kern-Version gesetzt, Dateien für npm umbenannt», «überschreibt nie einen Ordner mit Inhalt» |
| … und läuft auf Railway | Railway-Projekt «einsdrei-beispiel», https://beispiel-production.up.railway.app: eigene Postgres, Dienst aus `projects/beispiel` (erzeugt mit `create-einsdrei`, unverändert). Erster Deploy (Commit 750d446): Pakete `@3pwebquery/einsdrei-* 1.0.0` aus GitHub Packages, Migration `0001_initial` ausgeführt, Prüfung `/admin/anmelden` bestanden |
| Kern-Update per Versionssprung, ohne Projektcode anzufassen | 1.0.1 veröffentlicht (Release-Lauf 2: Prüfung, Veröffentlichung, neues Projekt aus 1.0.1). Commit 43b0922 ändert in `projects/beispiel` nur die vier Versionsangaben in `package.json` (`^1.0.0` → `^1.0.1`). Den Kern-Commit selbst hat Railway für das Beispiel übersprungen; den Versionssprung hat es gebaut: Pakete 1.0.1, «Keine ausstehenden Migrationen», Prüfung bestanden |
| Modul-Schnittstelle | `modules.test.ts`: «bringt Inhaltstypen mit: Tabellen über die Migrationen des Projekts, typisierter Zugriff», «stellt eigene Endpunkte bereit – mit Platzhaltern, Begrenzung und E-Mail über den Kern», «ruft Hooks nach dem Speichern auf, auch für Inhaltstypen des Projekts», «Module mit übersetzbaren Feldern laufen auch in einsprachigen Projekten», «lehnt doppelte Module und ungültige Namen ab» |
| Modul Formulare mit Eingangsliste und E-Mail | `forms.test.ts`: «speichert eine Anfrage in der Eingangsliste und schickt eine E-Mail an die Empfänger», «prüft auf dem Server und meldet Fehler pro Feld – in der Sprache der Seite», «nimmt Spam scheinbar an, speichert aber nichts (Honigtopf, zu schnell ausgefüllt)», «begrenzt Anfragen pro Adresse; Entwürfe und Unbekanntes gibt es nicht», «Anfragen lesen nur Angemeldete im Team; anlegen geht nur über das Formular»; `e2e/module.spec.ts` «Formular: Fehler am Feld und in der Zusammenfassung, dann gesendet; Anfrage in der Eingangsliste» (mit axe), «Formular auf Französisch …», «Eingangsliste: Anfragen erscheinen in der Verwaltung unter «Anfragen»» |
| Modul Blog | `blog.test.ts`: «listet veröffentlichte Beiträge, neueste zuerst – ohne Entwürfe und ohne Datum in der Zukunft», «liefert einen Beitrag nach Adresse; zukünftige und Entwürfe nicht», «neue Adresse eines Beitrags: Weiterleitung entsteht über den Kern, pro übersetzter Sprache»; `e2e/module.spec.ts` «Blog: Übersicht, Beitrag und Block «Neueste Beiträge»; Beiträge mit Datum in der Zukunft noch nicht» (mit axe) |

## Offen

- **Lockfile des Beispielprojekts:**
  - Ohne Token liess sich hier keines erzeugen, deshalb baut Railway mit `pnpm install --no-frozen-lockfile`.
  - Der Generator mit `--install` erzeugt das Lockfile. In einem echten Kundenprojekt gehört es eingecheckt; dann zieht ein Kern-Update über `pnpm update` auch das Lockfile nach.
- **Ein Administrator für das Beispiel** fehlt noch. Bei Bedarf: `einsdrei user:invite --email … --role admin` mit der `DATABASE_URL` des Beispiels.
- **NPM_TOKEN:** Gesetzt am Dienst «beispiel». Weitere Projekte brauchen es auch; bei Ablauf des Tokens scheitert der Build.
- **E-Mail-Versand auf Railway:** Erst mit `SMTP_URL` und `MAIL_FROM` (Vorgabe «erst ohne Versand»).
- **Formulare auf lollis.ch:** Sie liegen als Entwurf auf «Kontakt» und «Jobs»; prüfen und veröffentlichen macht Alexander. Empfänger eintragen.
