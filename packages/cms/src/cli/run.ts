import { existsSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { createJiti } from "jiti";
import pg from "pg";
import type { CmsConfig, CollectionConfig, GlobalConfig } from "../config/define.js";
import { createCms, type Cms } from "../data/client.js";

type AnyCms = Cms<readonly CollectionConfig[], readonly GlobalConfig[]>;
import { CmsError, isCmsError } from "../errors.js";
import { createSmtpMailer, OutboxMailer } from "../mail/mailer.js";
import type { RenameHints } from "../migrations/diff.js";
import { checkMigrations, generateMigration } from "../migrations/files.js";
import { migrationStatus, runMigrations } from "../migrations/runner.js";

export interface CliIo {
  out: (text: string) => void;
  err: (text: string) => void;
  cwd: string;
  env: Readonly<Record<string, string | undefined>>;
}

const HELP = `EinsDrei-CMS

Befehle:
  migrate:generate   SQL-Migration aus der Konfiguration erzeugen
  migrate            ausstehende Migrationen ausführen (DATABASE_URL)
  migrate:status     ausgeführte und ausstehende Migrationen anzeigen (DATABASE_URL)
  migrate:check      prüfen, ob die Migrationen zur Konfiguration passen (für CI)
  user:invite        Person einladen und den Einladungslink ausgeben (z. B. den ersten Administrator)
                     braucht DATABASE_URL, EINSDREI_SECRET, PUBLIC_URL; mit SMTP_URL und MAIL_FROM
                     wird die Einladung zusätzlich per E-Mail verschickt
  publish:scheduled  fällige geplante Veröffentlichungen ausführen (z. B. als Cron; die App macht das jede Minute)
  cleanup            Aufbewahrung: Anmeldeprotokoll älter als 90 Tage, abgelaufene Sitzungen und Token löschen
                     beide brauchen DATABASE_URL, EINSDREI_SECRET, PUBLIC_URL

Optionen:
  --config <datei>      Konfigurationsdatei (Standard: einsdrei.config.ts)
  --dir <ordner>        Migrationsordner (Standard: migrations neben der Konfiguration)
  --name <name>         Name der neuen Migration (migrate:generate)
  --rename <alt=neu>    Umbenennung statt Löschen + Anlegen, mehrfach möglich:
                        Tabelle: --rename alte_tabelle=neue_tabelle
                        Spalte:  --rename tabelle.alte_spalte=neue_spalte
  --allow-data-loss     Löschen von Tabellen/Spalten ausdrücklich erlauben
  --email <adresse>     E-Mail der eingeladenen Person (user:invite)
  --role <rolle>        Rolle, z. B. admin oder editor (user:invite)
`;

export async function runCli(argv: readonly string[], io: CliIo): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...argv],
      allowPositionals: true,
      options: {
        config: { type: "string" },
        dir: { type: "string" },
        name: { type: "string" },
        rename: { type: "string", multiple: true },
        "allow-data-loss": { type: "boolean" },
        email: { type: "string" },
        role: { type: "string" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (error) {
    io.err(`${error instanceof Error ? error.message : String(error)}\n\n${HELP}`);
    return 2;
  }
  const command = parsed.positionals[0];
  if (parsed.values.help || !command) {
    io.out(HELP);
    return command || parsed.values.help ? 0 : 2;
  }

  try {
    const configFile = path.resolve(io.cwd, parsed.values.config ?? "einsdrei.config.ts");
    const dir = path.resolve(io.cwd, parsed.values.dir ?? path.join(path.dirname(configFile), "migrations"));
    switch (command) {
      case "migrate:generate": {
        const config = await loadConfig(configFile);
        const result = await generateMigration(config, dir, {
          ...(parsed.values.name ? { name: parsed.values.name } : {}),
          renames: parseRenames(parsed.values.rename ?? []),
          allowDataLoss: parsed.values["allow-data-loss"] ?? false,
        });
        if (!result.file) {
          io.out("Keine Änderungen: Die Konfiguration entspricht dem letzten Stand.\n");
          return 0;
        }
        io.out(`Migration erzeugt: ${path.relative(io.cwd, result.file)}\n`);
        for (const warning of result.diff.warnings) {
          io.out(`ACHTUNG: ${warning}\n`);
        }
        io.out("Bitte prüfen und einchecken.\n");
        return 0;
      }
      case "migrate:check": {
        const config = await loadConfig(configFile);
        const diff = await checkMigrations(config, dir);
        if (diff.statements.length === 0) {
          io.out("Migrationen sind aktuell.\n");
          return 0;
        }
        io.err("Die Konfiguration weicht von den Migrationen ab. Bitte «einsdrei migrate:generate» ausführen.\n");
        return 1;
      }
      case "user:invite": {
        if (!parsed.values.email || !parsed.values.role) {
          io.err("Bitte --email und --role angeben.\n");
          return 2;
        }
        return await withCms(io, configFile, async (cms) => {
          const result = await cms.auth.inviteUser("system", {
            email: parsed.values.email,
            name: parsed.values.name,
            role: parsed.values.role,
          });
          io.out(`Eingeladen: ${result.user.email} (${result.user.role})\n`);
          io.out(`Einladungslink (7 Tage gültig):\n${result.url}\n`);
        });
      }
      case "publish:scheduled": {
        return await withCms(io, configFile, async (cms) => {
          await cms.ready();
          const result = await cms.schedule.runDue();
          io.out(`Veröffentlicht: ${String(result.published)}, fehlgeschlagen: ${String(result.failed)}\n`);
          if (result.failed > 0) {
            throw new CmsError("Mindestens eine geplante Veröffentlichung ist fehlgeschlagen (Grund in der Verwaltung beim Eintrag).");
          }
        });
      }
      case "cleanup": {
        return await withCms(io, configFile, async (cms) => {
          const result = await cms.auth.cleanup();
          io.out(
            `Gelöscht: ${String(result.loginEvents)} Anmeldungen (älter als 90 Tage), ${String(result.sessions)} Sitzungen, ` +
              `${String(result.tokens)} Einmal-Token, ${String(result.rateLimits)} Zähler\n`,
          );
        });
      }
      case "migrate":
      case "migrate:status": {
        const url = io.env.DATABASE_URL;
        if (!url) {
          io.err("DATABASE_URL ist nicht gesetzt.\n");
          return 2;
        }
        const pool = new pg.Pool({ connectionString: url, max: 1 });
        try {
          if (command === "migrate") {
            const result = await runMigrations(pool, dir);
            io.out(
              result.applied.length === 0
                ? "Keine ausstehenden Migrationen.\n"
                : `Ausgeführt:\n${result.applied.map((name) => `  ${name}\n`).join("")}`,
            );
          } else {
            const status = await migrationStatus(pool, dir);
            io.out(`Ausgeführt: ${String(status.applied.length)}\n`);
            for (const migration of status.applied) {
              io.out(`  ✓ ${migration.name} (${migration.appliedAt.toISOString()})\n`);
            }
            io.out(`Ausstehend: ${String(status.pending.length)}\n`);
            for (const name of status.pending) {
              io.out(`  • ${name}\n`);
            }
          }
        } finally {
          await pool.end();
        }
        return 0;
      }
      default:
        io.err(`Unbekannter Befehl «${command}».\n\n${HELP}`);
        return 2;
    }
  } catch (error) {
    if (isCmsError(error)) {
      io.err(`${error.message}\n`);
      return 1;
    }
    throw error;
  }
}

export function parseRenames(values: readonly string[]): RenameHints {
  const tables: Record<string, string> = {};
  const columns: Record<string, string> = {};
  for (const value of values) {
    const match = /^([a-z0-9_]+)(?:\.([a-z0-9_]+))?=([a-z0-9_]+)$/.exec(value);
    if (!match) {
      throw new CmsError(`Ungültige Umbenennung «${value}» (erwartet «tabelle=neu» oder «tabelle.spalte=neu»).`);
    }
    const [, table = "", column, to = ""] = match;
    if (column) {
      columns[`${table}.${column}`] = to;
    } else {
      tables[table] = to;
    }
  }
  return { tables, columns };
}

/** Kern mit Datenbank, Schlüssel und Adresse aus der Umgebung öffnen, Aufgabe ausführen, schliessen. */
async function withCms(io: CliIo, configFile: string, task: (cms: AnyCms) => Promise<void>): Promise<number> {
  const { DATABASE_URL: url, EINSDREI_SECRET: secret, PUBLIC_URL: publicUrl } = io.env;
  if (!url || !secret || !publicUrl) {
    io.err("DATABASE_URL, EINSDREI_SECRET und PUBLIC_URL müssen gesetzt sein.\n");
    return 2;
  }
  const config = await loadConfig(configFile);
  const smtp = io.env.SMTP_URL;
  const from = io.env.MAIL_FROM;
  const cms = createCms(config, {
    connectionString: url,
    secret,
    publicUrl,
    siteName: io.env.SITE_NAME ?? new URL(publicUrl).host,
    mailer: smtp && from ? createSmtpMailer({ url: smtp, from }) : new OutboxMailer(),
    onChangeError: (error) => {
      io.err(`${error instanceof Error ? error.message : String(error)}\n`);
    },
  });
  try {
    await task(cms);
  } finally {
    await cms.close();
  }
  return 0;
}

async function loadConfig(file: string): Promise<CmsConfig> {
  if (!existsSync(file)) {
    throw new CmsError(`Konfigurationsdatei «${file}» nicht gefunden.`);
  }
  // Ohne Zwischenspeicher, damit eine geänderte Konfiguration immer neu gelesen wird.
  const jiti = createJiti(import.meta.url, { moduleCache: false, fsCache: false });
  const config = await jiti.import<CmsConfig | undefined>(file, { default: true });
  if (!config || typeof config !== "object" || !("model" in config)) {
    throw new CmsError(`«${file}» muss die Konfiguration als Standard-Export liefern: export default defineConfig({ … }).`);
  }
  return config;
}
