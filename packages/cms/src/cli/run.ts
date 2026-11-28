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
import { createBackup, listBackups, restoreBackup, type BackupManifest } from "../backup/backup.js";
import { localMediaStorage, s3MediaStorage, type MediaStorage } from "../media/storage.js";
import { quoteIdent } from "../model/naming.js";
import { MIGRATIONS_TABLE } from "../model/schema.js";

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
  backup             Datenbank und Mediendateien sichern (DATABASE_URL; Ziel BACKUP_DIR oder BACKUP_S3_*;
                     Medien aus S3_* oder MEDIA_DIR); --verify spielt die Sicherung probeweise in eine
                     leere Datenbank zurück und vergleicht alles; --keep <n> Sicherungen behalten (Standard 14)
  backup:list        vorhandene Sicherungen anzeigen
  restore            Sicherung zurückspielen: --id <sicherung> (führt vorher die Migrationen aus);
                     die Datenbank muss leer sein, sonst --force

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
        id: { type: "string" },
        keep: { type: "string" },
        verify: { type: "boolean" },
        force: { type: "boolean" },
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
      case "backup":
      case "backup:list":
      case "restore": {
        const url = io.env.DATABASE_URL;
        if (!url) {
          io.err("DATABASE_URL ist nicht gesetzt.\n");
          return 2;
        }
        const target = backupTarget(io);
        if (command === "backup:list") {
          const backups = await listBackups(target);
          io.out(backups.length === 0 ? "Keine Sicherungen.\n" : "");
          for (const backup of backups) {
            io.out(`  ${backup.id}  ${String(backup.tables)} Tabellen, ${String(backup.rows)} Zeilen, ${String(backup.files)} Dateien\n`);
          }
          return 0;
        }
        const pool = new pg.Pool({ connectionString: url });
        try {
          if (command === "backup") {
            const keep = parsed.values.keep === undefined ? Number(io.env.BACKUP_KEEP ?? 14) : Number(parsed.values.keep);
            if (!Number.isInteger(keep) || keep < 1) {
              throw new CmsError("--keep erwartet eine ganze Zahl ab 1.");
            }
            const manifest = await createBackup({ pool, media: mediaSource(io), target, keep });
            const rows = manifest.tables.reduce((sum, table) => sum + table.rows, 0);
            io.out(`Gesichert: ${manifest.id} (${String(manifest.tables.length)} Tabellen, ${String(rows)} Zeilen, ${String(manifest.files.length)} Dateien)\n`);
            if (manifest.missingFiles.length > 0) {
              io.err(`Im Medienspeicher fehlen ${String(manifest.missingFiles.length)} Dateien (nicht gesichert): ${manifest.missingFiles.slice(0, 5).join(", ")}\n`);
            }
            if (parsed.values.verify) {
              await verifyBackup(io, url, dir, await loadConfig(configFile), target, manifest);
            }
            return manifest.missingFiles.length > 0 ? 1 : 0;
          }
          if (!parsed.values.id) {
            io.err("Bitte --id <sicherung> angeben (siehe «einsdrei backup:list»).\n");
            return 2;
          }
          const migrated = await runMigrations(pool, dir);
          if (migrated.applied.length > 0) {
            io.out(`Migrationen ausgeführt: ${migrated.applied.join(", ")}\n`);
          }
          const result = await restoreBackup({
            pool,
            config: await loadConfig(configFile),
            target,
            id: parsed.values.id,
            media: mediaSource(io),
            force: parsed.values.force === true,
          });
          io.out(`Zurückgespielt: ${result.id} (${String(result.tables)} Tabellen, ${String(result.rows)} Zeilen, ${String(result.files)} Dateien)\n`);
          if (result.missingFiles.length > 0) {
            io.err(`In der Sicherung fehlen ${String(result.missingFiles.length)} Dateien.\n`);
            return 1;
          }
          return 0;
        } finally {
          await pool.end();
        }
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

/** Ziel der Sicherung: Ordner (BACKUP_DIR) oder eigener S3-Bucket (BACKUP_S3_*). */
function backupTarget(io: CliIo): MediaStorage {
  const env = io.env;
  if (env.BACKUP_S3_ENDPOINT) {
    const { BACKUP_S3_BUCKET: bucket, BACKUP_S3_ACCESS_KEY_ID: accessKeyId, BACKUP_S3_SECRET_ACCESS_KEY: secretAccessKey } = env;
    if (!bucket || !accessKeyId || !secretAccessKey) {
      throw new CmsError("BACKUP_S3_BUCKET, BACKUP_S3_ACCESS_KEY_ID und BACKUP_S3_SECRET_ACCESS_KEY müssen gesetzt sein.");
    }
    return s3MediaStorage({ endpoint: env.BACKUP_S3_ENDPOINT, bucket, accessKeyId, secretAccessKey, region: env.BACKUP_S3_REGION ?? "auto" });
  }
  if (env.BACKUP_DIR) {
    return localMediaStorage(path.resolve(io.cwd, env.BACKUP_DIR));
  }
  throw new CmsError("Kein Ziel für die Sicherung: BACKUP_DIR oder BACKUP_S3_ENDPOINT (mit BACKUP_S3_BUCKET, BACKUP_S3_ACCESS_KEY_ID, BACKUP_S3_SECRET_ACCESS_KEY) setzen.");
}

/** Medienspeicher des Projekts: S3_* wie in der App, sonst MEDIA_DIR bzw. `.media`, falls vorhanden. */
function mediaSource(io: CliIo): MediaStorage | undefined {
  const env = io.env;
  if (env.S3_ENDPOINT && env.S3_BUCKET && env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY) {
    return s3MediaStorage({ endpoint: env.S3_ENDPOINT, bucket: env.S3_BUCKET, accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY, region: env.S3_REGION ?? "auto" });
  }
  const dir = path.resolve(io.cwd, env.MEDIA_DIR ?? ".media");
  return env.MEDIA_DIR || existsSync(dir) ? localMediaStorage(dir) : undefined;
}

/**
 * Getestete Wiederherstellung: Sicherung in eine frische, temporäre Datenbank zurückspielen (Migrationen,
 * eigene Inhaltstypen, Daten), Zeilen pro Tabelle vergleichen, Dateien in der Sicherung prüfen, aufräumen.
 */
async function verifyBackup(io: CliIo, url: string, dir: string, config: CmsConfig, target: MediaStorage, manifest: BackupManifest): Promise<void> {
  const name = `einsdrei_check_${Date.now().toString(36)}`;
  const admin = new pg.Pool({ connectionString: url, max: 1 });
  const checkUrl = new URL(url);
  checkUrl.pathname = `/${name}`;
  try {
    await admin.query(`CREATE DATABASE ${quoteIdent(name)}`);
    const pool = new pg.Pool({ connectionString: checkUrl.toString(), max: 2 });
    try {
      await runMigrations(pool, dir);
      const result = await restoreBackup({ pool, config, target, id: manifest.id });
      const differences: string[] = [];
      for (const table of manifest.tables) {
        if (table.name === MIGRATIONS_TABLE) {
          continue;
        }
        const counted = await pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${quoteIdent(table.name)}`);
        if (counted.rows[0]?.n !== table.rows) {
          differences.push(`${table.name}: ${String(counted.rows[0]?.n ?? 0)} statt ${String(table.rows)}`);
        }
      }
      if (differences.length > 0 || result.missingFiles.length > 0) {
        throw new CmsError(
          `Probe-Wiederherstellung fehlgeschlagen: ${[...differences, ...(result.missingFiles.length > 0 ? [`${String(result.missingFiles.length)} Dateien fehlen in der Sicherung`] : [])].join("; ")}`,
        );
      }
      io.out(`Probe-Wiederherstellung erfolgreich: ${String(result.rows)} Zeilen in ${String(result.tables)} Tabellen, alle ${String(manifest.files.length)} Dateien vorhanden.\n`);
    } finally {
      await pool.end();
    }
  } finally {
    await admin.query(`DROP DATABASE IF EXISTS ${quoteIdent(name)} WITH (FORCE)`).catch(() => undefined);
    await admin.end();
  }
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
