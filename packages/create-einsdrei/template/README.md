# {{NAME}}

Website mit [EinsDrei-CMS](https://github.com/3pWEBQUERY/EinsDreiCMS) {{VERSION}}: Inhaltsmodell in `einsdrei.config.ts`,
Verwaltung unter `/admin`, Live-Bearbeitung direkt auf der Seite, REST-Schnittstelle unter `/api/v1`, Blog unter `/blog`.

## Start

```bash
export NPM_TOKEN=…          # GitHub-Token mit «read:packages» (Pakete liegen privat in GitHub Packages)
cp .env.example .env.local  # DATABASE_URL, EINSDREI_SECRET (mind. 32 Zeichen), PUBLIC_URL
pnpm install
pnpm migrate                # Tabellen anlegen (Migrationen in migrations/)
pnpm exec einsdrei user:invite --email du@example.ch --role admin   # Link zum ersten Konto
pnpm dev
```

## Inhaltsmodell ändern

```bash
pnpm migrate:generate --name <was>   # erzeugt eine SQL-Datei in migrations/ – prüfen und einchecken
pnpm migrate
```

## Eigene Inhaltstypen ohne Code

Administratoren legen in der Verwaltung unter «Inhaltsmodell» eigene Inhaltstypen (z. B. Team, Angebote) und
Einzeleinträge an. Die Felder werden echte Spalten; jede Änderung zeigt vorher die Auswirkungen und das SQL und wird
protokolliert. Mit «Eigene Seiten auf der Website» erscheinen eine Übersicht und eine Seite pro Eintrag; auf
beliebigen Seiten zeigen die Blöcke «Einträge» und «Einzeleintrag» die Inhalte. Die Darstellung steht in `src/site.tsx`.

## Einstellungen der Website

Unter «Einstellungen» (nur Administratoren) stehen Name, Logo für helles und dunkles Design, Favicon, Zusatz im Titel,
Standard-Beschreibung, Vorschaubild beim Teilen, Sperre für Suchmaschinen, Social-Links und Akzentfarben. Nach dem
Speichern gelten sie sofort; `app/(site)/layout.tsx` liest sie mit `siteSettings()`. Die Akzentfarben prüft der Kern auf
genügend Kontrast zu den Hintergründen aus `settings.colors` in `einsdrei.config.ts` – wer dort die Hintergründe
ändert, passt diese Angaben mit an.

## Kern aktualisieren

Ein Update ist ein Versionssprung: in `package.json` die Versionen der `@einsdrei/*`-Pakete erhöhen (oder `pnpm update`),
`pnpm install`, deployen. Migrationen laufen mit `pnpm migrate` (auf Railway im Schritt vor dem Start). Bringt eine neue
Version eigene Tabellen mit (z. B. 1.1.0 für das Inhaltsmodell), meldet `pnpm exec einsdrei migrate:check` das; dann
`pnpm migrate:generate --name kern-<version>` ausführen und die Datei einchecken.

## Railway

- Dienst aus diesem Repository, Root Directory = Ordner dieses Projekts
- Variablen: `NPM_TOKEN`, `DATABASE_URL` (Postgres-Dienst), `EINSDREI_SECRET`, `PUBLIC_URL`
- Build: `pnpm install && pnpm build` · Pre-Deploy: `pnpm migrate` · Start: `pnpm start`
