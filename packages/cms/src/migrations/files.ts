import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { CmsConfig } from "../config/define.js";
import { MigrationError } from "../errors.js";
import type { SchemaModel } from "../model/schema.js";
import { diffSchemas, type MigrationDiff, type RenameHints } from "./diff.js";

/** Stand des Modells nach der letzten erzeugten Migration (wird mit eingecheckt). */
export const SNAPSHOT_FILE = "_snapshot.json";
const FILE_PATTERN = /^(\d{4})_([a-z0-9_]+)\.sql$/;

export interface MigrationFile {
  /** Dateiname ohne Endung, z. B. `0001_initial`. */
  name: string;
  file: string;
  sql: string;
  checksum: string;
}

export function checksum(content: string): string {
  return createHash("sha256").update(content.replace(/\r\n/g, "\n")).digest("hex");
}

export async function readMigrations(dir: string): Promise<MigrationFile[]> {
  let entries: string[];
  try {
    entries = await readdir(dir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw error;
  }
  const files: MigrationFile[] = [];
  for (const entry of entries.sort()) {
    if (!entry.endsWith(".sql")) {
      continue;
    }
    if (!FILE_PATTERN.test(entry)) {
      throw new MigrationError(`Migrationsdatei «${entry}» hat keinen gültigen Namen (erwartet z. B. «0001_initial.sql»).`);
    }
    const file = path.join(dir, entry);
    const content = await readFile(file, "utf8");
    files.push({ name: entry.slice(0, -4), file, sql: content, checksum: checksum(content) });
  }
  const numbers = files.map((file) => file.name.slice(0, 4));
  if (new Set(numbers).size !== numbers.length) {
    throw new MigrationError("Zwei Migrationsdateien haben dieselbe Nummer.");
  }
  return files;
}

export async function readSnapshot(dir: string): Promise<SchemaModel | undefined> {
  try {
    const content = await readFile(path.join(dir, SNAPSHOT_FILE), "utf8");
    const parsed = JSON.parse(content) as { version?: unknown };
    if (parsed.version !== 1) {
      throw new MigrationError(`Unbekannte Version des Modellstands in ${SNAPSHOT_FILE}.`);
    }
    return parsed as SchemaModel;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

export interface GenerateOptions {
  /** Kurzer Name der Migration, z. B. `add_seo_fields`. */
  name?: string;
  renames?: RenameHints;
  /** Datenverlust (gelöschte Tabellen/Spalten, Typänderungen) ausdrücklich erlauben. */
  allowDataLoss?: boolean;
  /** Zeitpunkt für die Kopfzeile (für reproduzierbare Tests). */
  now?: Date;
}

export interface GenerateResult {
  /** Pfad der neuen Datei; `undefined`, wenn das Modell unverändert ist. */
  file: string | undefined;
  diff: MigrationDiff;
}

/** Vergleicht die Konfiguration mit dem letzten Modellstand und schreibt eine SQL-Migration. */
export async function generateMigration(
  config: CmsConfig,
  dir: string,
  options: GenerateOptions = {},
): Promise<GenerateResult> {
  const previous = await readSnapshot(dir);
  const existing = await readMigrations(dir);
  if (!previous && existing.length > 0) {
    throw new MigrationError(`Im Ordner «${dir}» liegen Migrationen, aber ${SNAPSHOT_FILE} fehlt.`);
  }
  const diff = diffSchemas(previous, config.model.schema, options.renames, { defaultLocale: config.localization?.defaultLocale });
  if (diff.statements.length === 0) {
    return { file: undefined, diff };
  }
  if (diff.dataLoss.length > 0 && !options.allowDataLoss) {
    throw new MigrationError(
      [
        "Die Änderung würde Daten löschen:",
        ...diff.dataLoss.map((line) => `  - ${line}`),
        "Wurde etwas umbenannt, gib die Umbenennung an (z. B. --rename pages.title=headline).",
        "Ist das Löschen gewollt, bestätige es mit --allow-data-loss.",
      ].join("\n"),
    );
  }

  const lastNumber = existing.reduce((max, file) => Math.max(max, Number(file.name.slice(0, 4))), 0);
  const number = String(lastNumber + 1).padStart(4, "0");
  const slug = sanitizeName(options.name ?? (previous ? "change" : "initial"));
  const name = `${number}_${slug}`;
  const header = [
    `-- EinsDrei-CMS Migration ${name}`,
    `-- Erzeugt am ${(options.now ?? new Date()).toISOString()} aus der Konfiguration. Vor dem Einchecken prüfen.`,
    ...diff.dataLoss.map((line) => `-- DATENVERLUST: ${line}`),
    ...diff.warnings.map((line) => `-- ACHTUNG: ${line}`),
  ];
  const content = `${header.join("\n")}\n\n${diff.statements.join("\n\n")}\n`;

  await mkdir(dir, { recursive: true });
  const file = path.join(dir, `${name}.sql`);
  await writeFile(file, content, { flag: "wx" });
  await writeFile(path.join(dir, SNAPSHOT_FILE), `${JSON.stringify(config.model.schema, null, 2)}\n`);
  return { file, diff };
}

/** Prüft, ob die eingecheckten Migrationen zur Konfiguration passen (für CI). */
export async function checkMigrations(config: CmsConfig, dir: string): Promise<MigrationDiff> {
  const previous = await readSnapshot(dir);
  return diffSchemas(previous, config.model.schema, {}, { defaultLocale: config.localization?.defaultLocale });
}

function sanitizeName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
  if (!slug) {
    throw new MigrationError(`Ungültiger Migrationsname «${name}».`);
  }
  return slug;
}
