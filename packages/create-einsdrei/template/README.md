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

## Kern aktualisieren

Ein Update ist ein Versionssprung: in `package.json` die Versionen der `@einsdrei/*`-Pakete erhöhen (oder `pnpm update`),
`pnpm install`, deployen. Migrationen des Kerns laufen mit `pnpm migrate` (auf Railway im Schritt vor dem Start).

## Railway

- Dienst aus diesem Repository, Root Directory = Ordner dieses Projekts
- Variablen: `NPM_TOKEN`, `DATABASE_URL` (Postgres-Dienst), `EINSDREI_SECRET`, `PUBLIC_URL`
- Build: `pnpm install && pnpm build` · Pre-Deploy: `pnpm migrate` · Start: `pnpm start`
