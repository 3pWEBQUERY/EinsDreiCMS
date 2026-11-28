/**
 * Datensicherung von Datenbank und Medien in einen eigenen Speicher (Ordner oder S3-Bucket), ohne `pg_dump`:
 *
 * - Alle Tabellen werden in einem einheitlichen Schnappschuss gelesen (REPEATABLE READ) und als JSON-Zeilen
 *   (gzip) abgelegt, dazu eine Übersicht (`manifest.json`).
 * - Bilddateien landen einmal unter `files/<schlüssel>`; spätere Sicherungen kopieren nur Neues.
 * - Zurückspielen: Migrationen des Projekts ausführen, eigene Inhaltstypen anlegen, Daten einfügen, fehlende Dateien
 *   zurück in den Medienspeicher. `verify` spielt eine Sicherung probeweise in eine leere Datenbank zurück.
 */
import { gunzipSync, gzipSync } from "node:zlib";
import type pg from "pg";
import { extendConfig, type CmsConfig } from "../config/define.js";
import { toEntityConfig, type CustomTypeDefinition } from "../custom/definition.js";
import { CmsError } from "../errors.js";
import { storageHas, type MediaStorage, type StoredFile } from "../media/storage.js";
import { diffSchemas } from "../migrations/diff.js";
import { quoteIdent } from "../model/naming.js";
import { MIGRATIONS_TABLE } from "../model/schema.js";
import { CHANGES_TABLE, CONTENT_TYPES_TABLE, MEDIA_TABLE } from "../model/system.js";

export const BACKUP_FORMAT = 1;
const BATCH = 1000;
const INSERT_BATCH = 500;
const INDEX_KEY = "backups/index.json";

export interface BackupTable {
  name: string;
  columns: string[];
  rows: number;
}

export interface BackupManifest {
  format: number;
  id: string;
  createdAt: string;
  /** Ausgeführte Migrationen zum Zeitpunkt der Sicherung. */
  migrations: string[];
  tables: BackupTable[];
  /** Mediendateien (Schlüssel im Medienspeicher). */
  files: string[];
  /** Dateien, die im Medienspeicher fehlten (nicht gesichert). */
  missingFiles: string[];
}

export interface BackupSummary {
  id: string;
  createdAt: string;
  tables: number;
  rows: number;
  files: number;
}

export interface BackupOptions {
  pool: pg.Pool;
  /** Medienspeicher des Projekts (Quelle); ohne werden keine Dateien gesichert. */
  media?: MediaStorage | undefined;
  /** Ziel der Sicherung (eigener Bucket oder Ordner, nicht der Medienspeicher). */
  target: MediaStorage;
  /** So viele Sicherungen bleiben erhalten (älteste werden entfernt). Standard: 14. */
  keep?: number | undefined;
  now?: Date | undefined;
}

export interface RestoreOptions {
  pool: pg.Pool;
  /** Konfiguration des Projekts (aus dem Code), um eigene Inhaltstypen anzulegen. */
  config: CmsConfig;
  target: MediaStorage;
  id: string;
  /** Medienspeicher, in den fehlende Dateien zurückkommen; ohne nur Prüfung, ob sie in der Sicherung liegen. */
  media?: MediaStorage | undefined;
  /** Vorhandene Daten überschreiben. Ohne muss die Datenbank leer sein (nur Migrationen ausgeführt). */
  force?: boolean | undefined;
}

export interface RestoreResult {
  id: string;
  tables: number;
  rows: number;
  /** Zurückkopierte Dateien. */
  files: number;
  /** Dateien, die in der Sicherung fehlen. */
  missingFiles: string[];
}

const ident = (name: string) => quoteIdent(name);

async function readBytes(file: StoredFile): Promise<Uint8Array> {
  return file.body instanceof Uint8Array ? file.body : new Uint8Array(await new Response(file.body).arrayBuffer());
}

async function readJson<T>(storage: MediaStorage, key: string): Promise<T | null> {
  const file = await storage.get(key);
  return file ? (JSON.parse(new TextDecoder().decode(await readBytes(file))) as T) : null;
}

async function writeJson(storage: MediaStorage, key: string, value: unknown): Promise<void> {
  await storage.put(key, new TextEncoder().encode(JSON.stringify(value, null, 2)), "application/json");
}

/** Liste der Sicherungen, neueste zuerst. */
export async function listBackups(target: MediaStorage): Promise<BackupSummary[]> {
  const index = await readJson<{ backups: BackupSummary[] }>(target, INDEX_KEY);
  return [...(index?.backups ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Legt eine Sicherung an und entfernt die ältesten über `keep` hinaus. */
export async function createBackup(options: BackupOptions): Promise<BackupManifest> {
  const now = options.now ?? new Date();
  const id = now.toISOString().replace(/[:.]/g, "-");
  const prefix = `backups/${id}`;
  const client = await options.pool.connect();
  const tables: BackupTable[] = [];
  let migrations: string[] = [];
  let mediaKeys: string[] = [];
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const names = await client.query<{ name: string }>(
      `SELECT table_name AS name FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' ORDER BY table_name`,
    );
    for (const { name } of names.rows) {
      const columns = await client.query<{ name: string }>(
        `SELECT column_name AS name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1 ORDER BY ordinal_position`,
        [name],
      );
      const lines: string[] = [];
      for (let offset = 0; ; offset += BATCH) {
        const batch = await client.query<{ row: string }>(`SELECT row_to_json(t)::text AS "row" FROM ${ident(name)} t ORDER BY ctid LIMIT ${String(BATCH)} OFFSET ${String(offset)}`);
        lines.push(...batch.rows.map((row) => row.row));
        if (batch.rows.length < BATCH) {
          break;
        }
      }
      await options.target.put(`${prefix}/database/${name}.jsonl.gz`, gzipSync(lines.join("\n")), "application/gzip");
      tables.push({ name, columns: columns.rows.map((column) => column.name), rows: lines.length });
    }
    if (names.rows.some((row) => row.name === MIGRATIONS_TABLE)) {
      migrations = (await client.query<{ name: string }>(`SELECT "name" FROM ${ident(MIGRATIONS_TABLE)} ORDER BY "name"`)).rows.map((row) => row.name);
    }
    if (names.rows.some((row) => row.name === MEDIA_TABLE)) {
      const media = await client.query<{ storage_key: string; variants: { key?: string }[] | null }>(`SELECT "storage_key", "variants" FROM ${ident(MEDIA_TABLE)}`);
      mediaKeys = media.rows.flatMap((row) => [row.storage_key, ...(row.variants ?? []).flatMap((variant) => (variant.key ? [variant.key] : []))]);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }

  // Dateien: nur kopieren, was noch nicht in der Sicherung liegt.
  const files: string[] = [];
  const missingFiles: string[] = [];
  for (const key of [...new Set(mediaKeys)].sort()) {
    if (!options.media) {
      missingFiles.push(key);
      continue;
    }
    if (await storageHas(options.target, `files/${key}`)) {
      files.push(key);
      continue;
    }
    const file = await options.media.get(key);
    if (!file) {
      missingFiles.push(key);
      continue;
    }
    await options.target.put(`files/${key}`, await readBytes(file), file.contentType ?? "application/octet-stream");
    files.push(key);
  }

  const manifest: BackupManifest = { format: BACKUP_FORMAT, id, createdAt: now.toISOString(), migrations, tables, files, missingFiles };
  await writeJson(options.target, `${prefix}/manifest.json`, manifest);
  await prune(options.target, manifest, options.keep ?? 14);
  return manifest;
}

/** Übersicht ergänzen und alte Sicherungen samt nicht mehr gebrauchten Dateien entfernen. */
async function prune(target: MediaStorage, latest: BackupManifest, keep: number): Promise<void> {
  const summary: BackupSummary = {
    id: latest.id,
    createdAt: latest.createdAt,
    tables: latest.tables.length,
    rows: latest.tables.reduce((sum, table) => sum + table.rows, 0),
    files: latest.files.length,
  };
  const all = [summary, ...(await listBackups(target)).filter((backup) => backup.id !== latest.id)].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const kept = all.slice(0, Math.max(keep, 1));
  const removed = all.slice(kept.length);
  if (removed.length > 0) {
    const stillUsed = new Set<string>();
    for (const backup of kept) {
      const manifest = backup.id === latest.id ? latest : await readJson<BackupManifest>(target, `backups/${backup.id}/manifest.json`);
      manifest?.files.forEach((key) => stillUsed.add(key));
    }
    for (const backup of removed) {
      const manifest = await readJson<BackupManifest>(target, `backups/${backup.id}/manifest.json`);
      if (!manifest) {
        continue;
      }
      await target.delete([
        ...manifest.tables.map((table) => `backups/${backup.id}/database/${table.name}.jsonl.gz`),
        ...manifest.files.filter((key) => !stillUsed.has(key)).map((key) => `files/${key}`),
        `backups/${backup.id}/manifest.json`,
      ]);
    }
  }
  await writeJson(target, INDEX_KEY, { backups: kept });
}

async function readRows(target: MediaStorage, id: string, table: string): Promise<Record<string, unknown>[]> {
  const file = await target.get(`backups/${id}/database/${table}.jsonl.gz`);
  if (!file) {
    throw new CmsError(`Sicherung «${id}»: Daten der Tabelle «${table}» fehlen.`);
  }
  const text = gunzipSync(await readBytes(file)).toString("utf8");
  return text ? text.split("\n").map((line) => JSON.parse(line) as Record<string, unknown>) : [];
}

/**
 * Spielt eine Sicherung zurück. Die Migrationen des Projekts müssen ausgeführt sein (`einsdrei migrate`);
 * eigene Inhaltstypen legt die Wiederherstellung selbst an. Braucht das Recht, Fremdschlüssel während des
 * Einfügens auszusetzen (Eigentümer der Datenbank, z. B. `postgres` auf Railway).
 */
export async function restoreBackup(options: RestoreOptions): Promise<RestoreResult> {
  const manifest = await readJson<BackupManifest>(options.target, `backups/${options.id}/manifest.json`);
  if (!manifest) {
    throw new CmsError(`Sicherung «${options.id}» nicht gefunden.`);
  }
  if (manifest.format !== BACKUP_FORMAT) {
    throw new CmsError(`Sicherung «${options.id}» hat ein unbekanntes Format (${String(manifest.format)}).`);
  }
  const client = await options.pool.connect();
  let rows = 0;
  try {
    const applied = new Set(
      (await client.query<{ name: string }>(`SELECT "name" FROM ${ident(MIGRATIONS_TABLE)}`).catch(() => ({ rows: [] as { name: string }[] }))).rows.map((row) => row.name),
    );
    const missing = manifest.migrations.filter((name) => !applied.has(name));
    if (missing.length > 0) {
      throw new CmsError(`Zuerst die Migrationen ausführen («einsdrei migrate»); es fehlen: ${missing.join(", ")}.`);
    }
    await client.query("BEGIN");
    const existing = new Set(
      (await client.query<{ name: string }>(`SELECT table_name AS name FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'`)).rows.map(
        (row) => row.name,
      ),
    );
    if (!options.force) {
      for (const name of existing) {
        if (name === MIGRATIONS_TABLE) {
          continue;
        }
        const count = await client.query<{ any: boolean }>(`SELECT EXISTS (SELECT 1 FROM ${ident(name)}) AS "any"`);
        if (count.rows[0]?.any) {
          throw new CmsError(`Die Datenbank ist nicht leer (Tabelle «${name}»). Zum Überschreiben --force angeben.`);
        }
      }
    }

    // Eigene Inhaltstypen: Tabellen so anlegen bzw. anpassen, wie sie zur Zeit der Sicherung waren.
    const definitionsOf = (records: readonly Record<string, unknown>[]) =>
      records.map((record) => record.definition as CustomTypeDefinition).filter((definition) => typeof definition === "object");
    const current = existing.has(CONTENT_TYPES_TABLE)
      ? definitionsOf((await client.query<Record<string, unknown>>(`SELECT "definition" FROM ${ident(CONTENT_TYPES_TABLE)}`)).rows)
      : [];
    const saved = manifest.tables.some((table) => table.name === CONTENT_TYPES_TABLE) ? definitionsOf(await readRows(options.target, options.id, CONTENT_TYPES_TABLE)) : [];
    if (current.length > 0 || saved.length > 0) {
      const configWith = (definitions: readonly CustomTypeDefinition[]) =>
        extendConfig(
          options.config,
          definitions.map((definition) => ({ definition, entity: toEntityConfig(definition, { url: options.config.customTypes.url }) })),
        );
      const diff = diffSchemas(configWith(current).model.schema, configWith(saved).model.schema, {}, {});
      for (const statement of diff.statements) {
        await client.query(statement);
      }
    }

    try {
      await client.query("SET LOCAL session_replication_role = replica");
    } catch {
      throw new CmsError("Zurückspielen braucht die Rechte des Datenbank-Eigentümers (Fremdschlüssel während des Einfügens aussetzen).");
    }
    const tables = (
      await client.query<{ name: string }>(`SELECT table_name AS name FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'`)
    ).rows
      .map((row) => row.name)
      .filter((name) => name !== MIGRATIONS_TABLE);
    if (tables.length > 0) {
      await client.query(`TRUNCATE ${tables.map(ident).join(", ")} CASCADE`);
    }
    for (const table of manifest.tables) {
      if (table.name === MIGRATIONS_TABLE || !tables.includes(table.name)) {
        continue;
      }
      const columnsNow = new Set(
        (
          await client.query<{ name: string }>(`SELECT column_name AS name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1`, [
            table.name,
          ])
        ).rows.map((row) => row.name),
      );
      const columns = table.columns.filter((column) => columnsNow.has(column)).map(ident).join(", ");
      const data = await readRows(options.target, options.id, table.name);
      for (let start = 0; start < data.length; start += INSERT_BATCH) {
        const chunk = data.slice(start, start + INSERT_BATCH);
        await client.query(`INSERT INTO ${ident(table.name)} (${columns}) SELECT ${columns} FROM json_populate_recordset(NULL::${ident(table.name)}, $1::json)`, [
          JSON.stringify(chunk),
        ]);
      }
      rows += data.length;
    }
    // Zähler (falls vorhanden) hinter die höchsten Werte setzen.
    const serials = await client.query<{ table_name: string; column_name: string }>(
      `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = current_schema() AND column_default LIKE 'nextval(%'`,
    );
    for (const { table_name: table, column_name: column } of serials.rows) {
      await client.query(
        `SELECT setval(pg_get_serial_sequence($1, $2), coalesce((SELECT max(${ident(column)}) FROM ${ident(table)}), 1), (SELECT max(${ident(column)}) FROM ${ident(table)}) IS NOT NULL)`,
        [ident(table), column],
      );
    }
    // Alle Änderungsstände erneuern: Zwischenspeicher und andere Prozesse laden neu.
    if (tables.includes(CHANGES_TABLE)) {
      await client.query(`UPDATE ${ident(CHANGES_TABLE)} SET "version" = "version" + 1, "changed_at" = now()`);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }

  let restoredFiles = 0;
  const missingFiles: string[] = [];
  for (const key of manifest.files) {
    if (options.media && (await storageHas(options.media, key))) {
      continue;
    }
    if (!options.media) {
      if (!(await storageHas(options.target, `files/${key}`))) {
        missingFiles.push(key);
      }
      continue;
    }
    const file = await options.target.get(`files/${key}`);
    if (!file) {
      missingFiles.push(key);
      continue;
    }
    await options.media.put(key, await readBytes(file), file.contentType ?? "application/octet-stream");
    restoredFiles++;
  }
  return { id: options.id, tables: manifest.tables.length, rows, files: restoredFiles, missingFiles };
}
