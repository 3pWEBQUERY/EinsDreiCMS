/**
 * Systemtabellen des Kerns: Benutzer, Sitzungen, Einmal-Token, App-Token,
 * Wiederherstellungscodes, Anmeldeprotokoll, Anfragebegrenzung, Änderungsstände,
 * eigene Inhaltstypen und das Protokoll ihrer Strukturänderungen.
 * Sie entstehen über dieselben Migrationen wie die Inhaltstypen.
 */
import { quoteIdent, quoteLiteral } from "./naming.js";
import type { ColumnModel, TableModel } from "./schema.js";
import { TableBuilder } from "./table-builder.js";

export const SYSTEM_TABLE_PREFIX = "einsdrei_";
export const USERS_TABLE = "einsdrei_users";
export const SESSIONS_TABLE = "einsdrei_sessions";
export const AUTH_TOKENS_TABLE = "einsdrei_auth_tokens";
export const API_TOKENS_TABLE = "einsdrei_api_tokens";
export const RECOVERY_CODES_TABLE = "einsdrei_recovery_codes";
export const LOGIN_EVENTS_TABLE = "einsdrei_login_events";
export const RATE_LIMITS_TABLE = "einsdrei_rate_limits";
export const MEDIA_FOLDERS_TABLE = "einsdrei_media_folders";
export const MEDIA_TABLE = "einsdrei_media";
/** Änderungszähler pro Inhaltstyp, Einzeleintrag und Mediathek (für Zwischenspeicher, prozessübergreifend). */
export const CHANGES_TABLE = "einsdrei_changes";
/** Eigene Inhaltstypen und Einzeleinträge, in der Verwaltung angelegt (Definition als JSON). */
export const CONTENT_TYPES_TABLE = "einsdrei_content_types";
/** Protokoll der Strukturänderungen an eigenen Inhaltstypen (ausgeführtes SQL, wer, wann). */
export const SCHEMA_LOG_TABLE = "einsdrei_schema_log";
/** Änderungsprotokoll: wer hat was wann geändert (Inhalte, Medien, Benutzer). */
export const AUDIT_TABLE = "einsdrei_audit_log";
/** Geplante Veröffentlichungen. */
export const SCHEDULE_TABLE = "einsdrei_scheduled";

export const SYSTEM_TABLES: ReadonlySet<string> = new Set([
  USERS_TABLE,
  SESSIONS_TABLE,
  AUTH_TOKENS_TABLE,
  API_TOKENS_TABLE,
  RECOVERY_CODES_TABLE,
  LOGIN_EVENTS_TABLE,
  RATE_LIMITS_TABLE,
  MEDIA_FOLDERS_TABLE,
  MEDIA_TABLE,
  CHANGES_TABLE,
  CONTENT_TYPES_TABLE,
  SCHEMA_LOG_TABLE,
  AUDIT_TABLE,
  SCHEDULE_TABLE,
]);

/** Arten von Einmal-Token (Einladung, Passwort zurücksetzen, zweiter Anmeldeschritt). */
export const AUTH_TOKEN_KINDS = ["invite", "reset", "two_factor"] as const;
export type AuthTokenKind = (typeof AUTH_TOKEN_KINDS)[number];

const id: ColumnModel = { name: "id", type: "uuid", notNull: true };
const createdAt: ColumnModel = { name: "created_at", type: "timestamptz", notNull: true, default: "now()" };

function table(name: string, columns: ColumnModel[]): TableBuilder {
  const builder = new TableBuilder(name, ["id"]);
  for (const column of [id, ...columns]) {
    builder.column(column, `${name}.${column.name}`);
  }
  return builder;
}

export function buildSystemTables(roles: readonly string[]): TableModel[] {
  const users = table(USERS_TABLE, [
    { name: "email", type: "text", notNull: true },
    { name: "name", type: "text", notNull: false },
    { name: "role", type: "text", notNull: true },
    { name: "password_hash", type: "text", notNull: false },
    { name: "totp_secret", type: "text", notNull: false },
    { name: "totp_enabled", type: "boolean", notNull: true, default: "false" },
    { name: "totp_last_step", type: "integer", notNull: false },
    { name: "disabled_at", type: "timestamptz", notNull: false },
    { name: "last_login_at", type: "timestamptz", notNull: false },
    // Sprache der Verwaltung (de, en); leer = nach Browser bzw. Deutsch.
    { name: "ui_locale", type: "text", notNull: false },
    createdAt,
    { name: "updated_at", type: "timestamptz", notNull: true, default: "now()" },
  ]);
  users.index(["email"], true);
  users.check("role", `${quoteIdent("role")} IN (${roles.map(quoteLiteral).join(", ")})`);
  users.check("email", `${quoteIdent("email")} = lower(${quoteIdent("email")})`);

  const sessions = table(SESSIONS_TABLE, [
    { name: "user_id", type: "uuid", notNull: true },
    { name: "token_hash", type: "text", notNull: true },
    createdAt,
    { name: "last_seen_at", type: "timestamptz", notNull: true, default: "now()" },
    { name: "expires_at", type: "timestamptz", notNull: true },
    { name: "ip", type: "text", notNull: false },
    { name: "user_agent", type: "text", notNull: false },
  ]);
  sessions.index(["token_hash"], true);
  sessions.index(["user_id"], false);
  sessions.foreignKey("user_id", USERS_TABLE, "cascade");

  const authTokens = table(AUTH_TOKENS_TABLE, [
    { name: "user_id", type: "uuid", notNull: true },
    { name: "kind", type: "text", notNull: true },
    { name: "token_hash", type: "text", notNull: true },
    createdAt,
    { name: "expires_at", type: "timestamptz", notNull: true },
    { name: "used_at", type: "timestamptz", notNull: false },
  ]);
  authTokens.index(["token_hash"], true);
  authTokens.index(["user_id"], false);
  authTokens.foreignKey("user_id", USERS_TABLE, "cascade");
  authTokens.check("kind", `${quoteIdent("kind")} IN (${AUTH_TOKEN_KINDS.map(quoteLiteral).join(", ")})`);

  const apiTokens = table(API_TOKENS_TABLE, [
    { name: "user_id", type: "uuid", notNull: true },
    { name: "name", type: "text", notNull: true },
    { name: "token_hash", type: "text", notNull: true },
    { name: "token_prefix", type: "text", notNull: true },
    createdAt,
    { name: "expires_at", type: "timestamptz", notNull: true },
    { name: "last_used_at", type: "timestamptz", notNull: false },
    { name: "revoked_at", type: "timestamptz", notNull: false },
  ]);
  apiTokens.index(["token_hash"], true);
  apiTokens.index(["user_id"], false);
  apiTokens.foreignKey("user_id", USERS_TABLE, "cascade");

  const recoveryCodes = table(RECOVERY_CODES_TABLE, [
    { name: "user_id", type: "uuid", notNull: true },
    { name: "code_hash", type: "text", notNull: true },
    createdAt,
    { name: "used_at", type: "timestamptz", notNull: false },
  ]);
  recoveryCodes.index(["user_id"], false);
  recoveryCodes.foreignKey("user_id", USERS_TABLE, "cascade");

  const loginEvents = table(LOGIN_EVENTS_TABLE, [
    { name: "user_id", type: "uuid", notNull: false },
    { name: "email", type: "text", notNull: true },
    { name: "success", type: "boolean", notNull: true },
    { name: "reason", type: "text", notNull: true },
    { name: "ip", type: "text", notNull: false },
    { name: "user_agent", type: "text", notNull: false },
    createdAt,
  ]);
  loginEvents.index(["created_at"], false);
  loginEvents.index(["user_id"], false);
  loginEvents.foreignKey("user_id", USERS_TABLE, "set null");

  const rateLimits = new TableBuilder(RATE_LIMITS_TABLE, ["key"]);
  for (const column of [
    { name: "key", type: "text", notNull: true },
    { name: "count", type: "integer", notNull: true },
    { name: "window_start", type: "timestamptz", notNull: true },
  ] satisfies ColumnModel[]) {
    rateLimits.column(column, `${RATE_LIMITS_TABLE}.${column.name}`);
  }

  const folders = table(MEDIA_FOLDERS_TABLE, [
    { name: "name", type: "text", notNull: true },
    { name: "parent_id", type: "uuid", notNull: false },
    createdAt,
  ]);
  folders.foreignKey("parent_id", MEDIA_FOLDERS_TABLE, "cascade");
  folders.index(["parent_id"], false);
  folders.check("name", `length(btrim(${quoteIdent("name")})) > 0`);

  const media = table(MEDIA_TABLE, [
    { name: "filename", type: "text", notNull: true },
    { name: "mime_type", type: "text", notNull: true },
    { name: "size", type: "integer", notNull: true },
    { name: "width", type: "integer", notNull: true },
    { name: "height", type: "integer", notNull: true },
    { name: "alt", type: "text", notNull: true },
    { name: "focal_x", type: "double precision", notNull: true, default: "0.5" },
    { name: "focal_y", type: "double precision", notNull: true, default: "0.5" },
    { name: "folder_id", type: "uuid", notNull: false },
    { name: "storage_key", type: "text", notNull: true },
    { name: "variants", type: "jsonb", notNull: true, default: "'[]'::jsonb" },
    { name: "author_id", type: "uuid", notNull: false },
    createdAt,
    { name: "updated_at", type: "timestamptz", notNull: true, default: "now()" },
  ]);
  media.index(["storage_key"], true);
  media.index(["folder_id"], false);
  media.index(["created_at"], false);
  media.foreignKey("folder_id", MEDIA_FOLDERS_TABLE, "set null");
  media.foreignKey("author_id", USERS_TABLE, "set null");
  media.check("focal_x", `${quoteIdent("focal_x")} BETWEEN 0 AND 1`);
  media.check("focal_y", `${quoteIdent("focal_y")} BETWEEN 0 AND 1`);

  const changes = new TableBuilder(CHANGES_TABLE, ["key"]);
  for (const column of [
    { name: "key", type: "text", notNull: true },
    { name: "version", type: "integer", notNull: true, default: "0" },
    { name: "changed_at", type: "timestamptz", notNull: true, default: "now()" },
  ] satisfies ColumnModel[]) {
    changes.column(column, `${CHANGES_TABLE}.${column.name}`);
  }

  const contentTypes = table(CONTENT_TYPES_TABLE, [
    { name: "slug", type: "text", notNull: true },
    { name: "kind", type: "text", notNull: true },
    { name: "definition", type: "jsonb", notNull: true },
    { name: "position", type: "integer", notNull: true, default: "0" },
    { name: "author_id", type: "uuid", notNull: false },
    createdAt,
    { name: "updated_at", type: "timestamptz", notNull: true, default: "now()" },
  ]);
  contentTypes.index(["slug"], true);
  contentTypes.foreignKey("author_id", USERS_TABLE, "set null");
  contentTypes.check("kind", `${quoteIdent("kind")} IN ('collection', 'global')`);

  const schemaLog = table(SCHEMA_LOG_TABLE, [
    { name: "slug", type: "text", notNull: true },
    { name: "action", type: "text", notNull: true },
    { name: "changes", type: "jsonb", notNull: true, default: "'[]'::jsonb" },
    { name: "statements", type: "jsonb", notNull: true, default: "'[]'::jsonb" },
    { name: "author_id", type: "uuid", notNull: false },
    createdAt,
  ]);
  schemaLog.index(["slug"], false);
  schemaLog.index(["created_at"], false);
  schemaLog.foreignKey("author_id", USERS_TABLE, "set null");
  schemaLog.check("action", `${quoteIdent("action")} IN ('create', 'update', 'delete')`);

  const audit = table(AUDIT_TABLE, [
    { name: "actor_id", type: "uuid", notNull: false },
    { name: "kind", type: "text", notNull: true },
    { name: "slug", type: "text", notNull: true },
    { name: "entry_id", type: "text", notNull: false },
    { name: "title", type: "text", notNull: false },
    { name: "action", type: "text", notNull: true },
    { name: "locale", type: "text", notNull: false },
    { name: "details", type: "jsonb", notNull: true, default: "'{}'::jsonb" },
    createdAt,
  ]);
  audit.index(["created_at"], false);
  audit.index(["slug", "entry_id"], false);
  audit.index(["actor_id"], false);
  audit.foreignKey("actor_id", USERS_TABLE, "set null");
  audit.check("kind", `${quoteIdent("kind")} IN ('collection', 'global', 'media', 'user')`);

  const scheduled = table(SCHEDULE_TABLE, [
    { name: "kind", type: "text", notNull: true },
    { name: "slug", type: "text", notNull: true },
    // Leer bei Einzeleinträgen bzw. ohne Sprache (eindeutig pro Eintrag und Sprache).
    { name: "entry_id", type: "text", notNull: true, default: "''" },
    { name: "locale", type: "text", notNull: true, default: "''" },
    { name: "publish_at", type: "timestamptz", notNull: true },
    { name: "author_id", type: "uuid", notNull: false },
    { name: "error", type: "text", notNull: false },
    { name: "failed_at", type: "timestamptz", notNull: false },
    createdAt,
  ]);
  scheduled.index(["slug", "entry_id", "locale"], true);
  scheduled.index(["publish_at"], false);
  scheduled.foreignKey("author_id", USERS_TABLE, "set null");
  scheduled.check("kind", `${quoteIdent("kind")} IN ('collection', 'global')`);

  return [users, sessions, authTokens, apiTokens, recoveryCodes, loginEvents, rateLimits, folders, media, changes, contentTypes, schemaLog, audit, scheduled].map(
    (builder) => builder.model,
  );
}
