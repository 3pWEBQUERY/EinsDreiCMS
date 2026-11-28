import { isUiLocale } from "../i18n/ui.js";
import { sql, type SQL } from "drizzle-orm";
import { Secret, TOTP } from "otpauth";
import { z } from "zod";
import type { Database, Tables } from "../data/executor.js";
import {
  ForbiddenError,
  NotFoundError,
  RateLimitError,
  StateError,
  UnauthorizedError,
  ValidationError,
} from "../errors.js";
import { invitationMail, passwordResetMail } from "../mail/templates.js";
import type { Mailer } from "../mail/mailer.js";
import { quoteIdent } from "../model/naming.js";
import {
  API_TOKENS_TABLE,
  AUTH_TOKENS_TABLE,
  LOGIN_EVENTS_TABLE,
  RATE_LIMITS_TABLE,
  RECOVERY_CODES_TABLE,
  SESSIONS_TABLE,
  USERS_TABLE,
  type AuthTokenKind,
} from "../model/system.js";
import { uuidv7, isUuid } from "../uuid.js";
import { ADMIN_ROLE, type AuthUser, type RoleConfig } from "./access.js";
import { hashToken, randomToken, SecretBox } from "./crypto.js";
import { assertPasswordAllowed, hashPassword, verifyAgainstDummy, verifyPassword } from "./password.js";
import { RateLimiter } from "./rate-limit.js";
import type { AuditLog } from "../audit/log.js";

const t = (name: string): SQL => sql.raw(quoteIdent(name));
const USERS = t(USERS_TABLE);
const SESSIONS = t(SESSIONS_TABLE);
const AUTH_TOKENS = t(AUTH_TOKENS_TABLE);
const API_TOKENS = t(API_TOKENS_TABLE);
const RECOVERY = t(RECOVERY_CODES_TABLE);
const LOGIN_EVENTS = t(LOGIN_EVENTS_TABLE);
const RATE_LIMITS = t(RATE_LIMITS_TABLE);

/** Grenzen gegen das Durchprobieren von Passwörtern und Codes. */
const LIMITS = {
  loginPerIp: { limit: 30, window: 15 * 60 },
  loginFailuresPerEmail: { limit: 5, window: 15 * 60 },
  twoFactorFailures: { limit: 5, window: 15 * 60 },
  resetPerIp: { limit: 10, window: 60 * 60 },
  resetPerEmail: { limit: 3, window: 60 * 60 },
} as const;

const TOKEN_LIFETIME_SECONDS: Record<AuthTokenKind, number> = {
  invite: 7 * 24 * 60 * 60,
  reset: 60 * 60,
  two_factor: 5 * 60,
};

/** Sitzung wird höchstens alle 5 Minuten als «zuletzt gesehen» aktualisiert. */
const TOUCH_INTERVAL_SECONDS = 5 * 60;
const RECOVERY_CODE_COUNT = 10;
const API_TOKEN_PREFIX = "ed_";

export interface RequestInfo {
  ip?: string | undefined;
  userAgent?: string | undefined;
}

export interface SessionResult {
  /** Wert für das Sitzungs-Cookie; wird nur dieses eine Mal herausgegeben. */
  token: string;
  expiresAt: Date;
  user: AuthUser;
}

export type LoginResult =
  | ({ kind: "session" } & SessionResult)
  | { kind: "twoFactor"; challenge: string; expiresAt: Date };

export interface UserRecord extends AuthUser {
  totpEnabled: boolean;
  /** Einladung noch nicht angenommen. */
  pending: boolean;
  disabledAt: Date | null;
  lastLoginAt: Date | null;
  createdAt: Date;
}

export interface ApiTokenRecord {
  id: string;
  name: string;
  prefix: string;
  createdAt: Date;
  expiresAt: Date;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
}

export interface LoginEvent {
  id: string;
  userId: string | null;
  email: string;
  success: boolean;
  reason: string;
  ip: string | null;
  userAgent: string | null;
  createdAt: Date;
}

export interface AuthenticatedSession {
  user: AuthUser;
  sessionId: string;
  expiresAt: Date;
}

export interface AuthServiceOptions {
  db: Database;
  tables: Tables;
  roles: Readonly<Record<string, RoleConfig>>;
  session: { idleHours: number; maxDays: number };
  secret: string;
  publicUrl: string;
  siteName: string;
  mailer: Mailer;
  /** Pfad des Verwaltungsbereichs für Links in E-Mails. */
  adminPath?: string;
  /** Änderungsprotokoll (Benutzer einladen, ändern, löschen). */
  audit?: AuditLog;
}

interface UserRow extends Record<string, unknown> {
  id: string;
  email: string;
  name: string | null;
  role: string;
  password_hash: string | null;
  totp_secret: string | null;
  totp_enabled: boolean;
  totp_last_step: number | null;
  disabled_at: Date | null;
  last_login_at: Date | null;
  ui_locale: string | null;
  created_at: Date;
}

const emailSchema = z.email({ error: "Ungültige E-Mail-Adresse" }).max(254);

function normalizeEmail(value: unknown, path = "email"): string {
  const result = emailSchema.safeParse(typeof value === "string" ? value.trim().toLowerCase() : value);
  if (!result.success) {
    throw new ValidationError([{ path, message: "Ungültige E-Mail-Adresse" }]);
  }
  return result.data;
}

function toAuthUser(row: Pick<UserRow, "id" | "email" | "name" | "role"> & { ui_locale?: string | null }): AuthUser {
  return { id: row.id, email: row.email, name: row.name, role: row.role, uiLocale: isUiLocale(row.ui_locale) ? row.ui_locale : null };
}

function toUserRecord(row: UserRow): UserRecord {
  return {
    ...toAuthUser(row),
    totpEnabled: row.totp_enabled,
    pending: row.password_hash === null,
    disabledAt: row.disabled_at,
    lastLoginAt: row.last_login_at,
    createdAt: row.created_at,
  };
}

const INVALID_LOGIN = "E-Mail oder Passwort ist falsch.";

/** Anmeldeprotokoll: so lange aufbewahrt, danach gelöscht (Entscheid Alexander). */
export const LOGIN_EVENT_RETENTION_DAYS = 90;

export interface UserDataExport {
  account: {
    id: string;
    email: string;
    name: string | null;
    role: string;
    uiLocale: string | null;
    twoFactorEnabled: boolean;
    invitationPending: boolean;
    disabledAt: Date | null;
    lastLoginAt: Date | null;
    createdAt: Date;
  };
  sessions: { createdAt: Date; lastSeenAt: Date; expiresAt: Date; ip: string | null; userAgent: string | null }[];
  apiTokens: { name: string; prefix: string; createdAt: Date; expiresAt: Date; lastUsedAt: Date | null; revokedAt: Date | null }[];
  loginEvents: { createdAt: Date; success: boolean; reason: string; ip: string | null; userAgent: string | null }[];
}

export interface CleanupResult {
  loginEvents: number;
  sessions: number;
  tokens: number;
  rateLimits: number;
}

function requestInfo(info: RequestInfo): RequestInfo {
  return { ip: info.ip, userAgent: info.userAgent };
}

/**
 * Anmeldung, Sitzungen, Einladungen, Passwort zurücksetzen, Zwei-Faktor,
 * App-Token und Benutzerverwaltung. Alle Prüfungen geschehen hier, auf dem Server.
 */
export class AuthService {
  private readonly db: Database;
  private readonly limiter: RateLimiter;
  private readonly totpBox: SecretBox;
  private readonly adminPath: string;

  constructor(private readonly options: AuthServiceOptions) {
    this.db = options.db;
    this.limiter = new RateLimiter(options.db);
    this.totpBox = new SecretBox(options.secret, "totp");
    this.adminPath = options.adminPath ?? "/admin";
  }

  get publicUrl(): string {
    return this.options.publicUrl;
  }

  get siteName(): string {
    return this.options.siteName;
  }

  get roles(): Readonly<Record<string, RoleConfig>> {
    return this.options.roles;
  }

  get sessionMaxAgeSeconds(): number {
    return this.options.session.maxDays * 24 * 60 * 60;
  }

  // ───────────── Anmeldung ─────────────

  async login(args: { email: unknown; password: unknown } & RequestInfo): Promise<LoginResult> {
    const email = typeof args.email === "string" ? args.email.trim().toLowerCase() : "";
    const password = typeof args.password === "string" ? args.password : "";

    const perIp = await this.limiter.hit(`login:ip:${args.ip ?? "unbekannt"}`, LIMITS.loginPerIp.limit, LIMITS.loginPerIp.window);
    const failures = await this.limiter.peek(`login:fail:${email}`, LIMITS.loginFailuresPerEmail.window);
    if (!perIp.allowed || failures.count >= LIMITS.loginFailuresPerEmail.limit) {
      const known = email ? await this.userByEmail(email) : undefined;
      await this.logEvent({ email, userId: known?.id, success: false, reason: "rate_limited", ...requestInfo(args) });
      const retry = !perIp.allowed ? perIp.retryAfterSeconds : failures.retryAfterSeconds;
      throw new RateLimitError("Zu viele Anmeldeversuche. Bitte später erneut versuchen.", retry);
    }

    const user = email ? await this.userByEmail(email) : undefined;
    const valid =
      user?.password_hash && password
        ? await verifyPassword(user.password_hash, password)
        : await verifyAgainstDummy(password);
    if (!user || !valid) {
      await this.limiter.hit(`login:fail:${email}`, LIMITS.loginFailuresPerEmail.limit, LIMITS.loginFailuresPerEmail.window);
      await this.logEvent({ email, userId: user?.id, success: false, reason: "invalid_credentials", ...requestInfo(args) });
      throw new UnauthorizedError(INVALID_LOGIN);
    }
    if (user.disabled_at) {
      await this.logEvent({ email, userId: user.id, success: false, reason: "disabled", ...requestInfo(args) });
      throw new UnauthorizedError("Dieses Konto ist gesperrt.");
    }
    await this.limiter.reset(`login:fail:${email}`);

    if (user.totp_enabled) {
      const challenge = await this.issueAuthToken(user.id, "two_factor");
      return { kind: "twoFactor", challenge: challenge.token, expiresAt: challenge.expiresAt };
    }
    await this.logEvent({ email, userId: user.id, success: true, reason: "password", ...requestInfo(args) });
    return { kind: "session", ...(await this.startSession(user, args)) };
  }

  /** Zweiter Schritt: Code aus der Authenticator-App oder ein Wiederherstellungscode. */
  async completeTwoFactor(args: { challenge: unknown; code: unknown } & RequestInfo): Promise<SessionResult> {
    const record = await this.findAuthToken(args.challenge, "two_factor");
    if (!record) {
      throw new UnauthorizedError("Die Anmeldung ist abgelaufen. Bitte erneut anmelden.");
    }
    const user = await this.userById(record.user_id);
    if (!user || user.disabled_at || !user.totp_enabled || !user.totp_secret) {
      throw new UnauthorizedError("Die Anmeldung ist abgelaufen. Bitte erneut anmelden.");
    }
    const failKey = `2fa:fail:${user.id}`;
    const failures = await this.limiter.peek(failKey, LIMITS.twoFactorFailures.window);
    if (failures.count >= LIMITS.twoFactorFailures.limit) {
      await this.logEvent({ email: user.email, userId: user.id, success: false, reason: "rate_limited", ...requestInfo(args) });
      throw new RateLimitError("Zu viele falsche Codes. Bitte später erneut versuchen.", failures.retryAfterSeconds);
    }

    const code = typeof args.code === "string" ? args.code.replace(/\s+/g, "") : "";
    let method: string | undefined;
    if (/^\d{6}$/.test(code)) {
      const step = this.verifyTotp(user, code);
      if (step !== null) {
        await this.db.execute(sql`UPDATE ${USERS} SET "totp_last_step" = ${step} WHERE "id" = ${user.id}`);
        method = "totp";
      }
    } else if (code) {
      const used = await this.db.execute(sql`
        UPDATE ${RECOVERY} SET "used_at" = now()
        WHERE "user_id" = ${user.id} AND "code_hash" = ${hashToken(code.toLowerCase())} AND "used_at" IS NULL
        RETURNING "id"`);
      if (used.rows.length > 0) {
        method = "recovery_code";
      }
    }
    if (!method) {
      await this.limiter.hit(failKey, LIMITS.twoFactorFailures.limit, LIMITS.twoFactorFailures.window);
      await this.logEvent({ email: user.email, userId: user.id, success: false, reason: "invalid_two_factor", ...requestInfo(args) });
      throw new ValidationError([{ path: "code", message: "Der Code ist ungültig." }]);
    }
    await this.limiter.reset(failKey);
    await this.markAuthTokenUsed(record.id);
    await this.logEvent({ email: user.email, userId: user.id, success: true, reason: method, ...requestInfo(args) });
    return this.startSession(user, args);
  }

  /** Prüft ein Sitzungs-Cookie; verlängert die Sitzung bei Aktivität. */
  async authenticateSession(token: unknown): Promise<AuthenticatedSession | null> {
    if (typeof token !== "string" || token.length < 20) {
      return null;
    }
    const result = await this.db.execute<{
      session_id: string;
      expires_at: Date;
      last_seen_at: Date;
      id: string;
      email: string;
      name: string | null;
      role: string;
    }>(sql`
      SELECT s."id" AS session_id, s."expires_at", s."last_seen_at", u."id", u."email", u."name", u."role", u."ui_locale"
      FROM ${SESSIONS} s JOIN ${USERS} u ON u."id" = s."user_id"
      WHERE s."token_hash" = ${hashToken(token)}
        AND s."expires_at" > now()
        AND s."last_seen_at" > now() - make_interval(hours => ${this.options.session.idleHours})
        AND u."disabled_at" IS NULL`);
    const row = result.rows[0];
    if (!row) {
      return null;
    }
    if (Date.now() - new Date(row.last_seen_at).getTime() > TOUCH_INTERVAL_SECONDS * 1000) {
      await this.db.execute(sql`UPDATE ${SESSIONS} SET "last_seen_at" = now() WHERE "id" = ${row.session_id}`);
    }
    return { user: toAuthUser(row), sessionId: row.session_id, expiresAt: new Date(row.expires_at) };
  }

  async logout(token: unknown): Promise<void> {
    if (typeof token === "string" && token) {
      await this.db.execute(sql`DELETE FROM ${SESSIONS} WHERE "token_hash" = ${hashToken(token)}`);
    }
  }

  // ───────────── Einladung und Passwort ─────────────

  /** Lädt eine Person ein (nur Administratoren). Liefert den Einladungslink, z. B. für die Kommandozeile. */
  async inviteUser(
    actor: AuthUser | "system",
    args: { email: unknown; name?: unknown; role: unknown },
  ): Promise<{ user: UserRecord; url: string }> {
    this.requireAdmin(actor);
    const email = normalizeEmail(args.email);
    const role = this.parseRole(args.role);
    const name = this.parseName(args.name);
    if (await this.userByEmail(email)) {
      throw new ValidationError([{ path: "email", message: "Für diese E-Mail-Adresse gibt es bereits ein Konto" }]);
    }
    const id = uuidv7();
    await this.db.execute(sql`INSERT INTO ${USERS} ("id", "email", "name", "role") VALUES (${id}, ${email}, ${name}, ${role})`);
    const user = await this.mustUser(id);
    const url = await this.sendInvitation(user, actor === "system" ? null : actor);
    await this.auditUser(actor, user, "invite", ["email", "role", ...(name ? ["name"] : [])]);
    return { user: toUserRecord(user), url };
  }

  /** Neue Einladung für ein Konto, das noch kein Passwort hat. */
  async resendInvitation(actor: AuthUser, userId: string): Promise<void> {
    this.requireAdmin(actor);
    const user = await this.mustUser(userId);
    if (user.password_hash) {
      throw new StateError("Diese Person hat die Einladung bereits angenommen.");
    }
    await this.sendInvitation(user, actor);
  }

  async acceptInvitation(args: { token: unknown; password: unknown; name?: unknown } & RequestInfo): Promise<SessionResult> {
    const record = await this.findAuthToken(args.token, "invite");
    if (!record) {
      throw new ValidationError([{ path: "token", message: "Der Einladungslink ist ungültig oder abgelaufen." }]);
    }
    const user = await this.mustUser(record.user_id);
    assertPasswordAllowed(args.password, user.email);
    const name = args.name === undefined ? user.name : this.parseName(args.name);
    await this.db.execute(sql`
      UPDATE ${USERS} SET "password_hash" = ${await hashPassword(args.password)}, "name" = ${name}, "updated_at" = now()
      WHERE "id" = ${user.id}`);
    await this.db.execute(sql`UPDATE ${AUTH_TOKENS} SET "used_at" = now() WHERE "user_id" = ${user.id} AND "kind" = 'invite' AND "used_at" IS NULL`);
    await this.logEvent({ email: user.email, userId: user.id, success: true, reason: "invitation", ...requestInfo(args) });
    return this.startSession(await this.mustUser(user.id), args);
  }

  /** Antwortet immer gleich, damit niemand herausfindet, welche Adressen ein Konto haben. */
  async requestPasswordReset(args: { email: unknown } & RequestInfo): Promise<void> {
    const perIp = await this.limiter.hit(`reset:ip:${args.ip ?? "unbekannt"}`, LIMITS.resetPerIp.limit, LIMITS.resetPerIp.window);
    if (!perIp.allowed) {
      throw new RateLimitError("Zu viele Anfragen. Bitte später erneut versuchen.", perIp.retryAfterSeconds);
    }
    const parsed = emailSchema.safeParse(typeof args.email === "string" ? args.email.trim().toLowerCase() : "");
    if (!parsed.success) {
      return;
    }
    const perEmail = await this.limiter.hit(`reset:email:${parsed.data}`, LIMITS.resetPerEmail.limit, LIMITS.resetPerEmail.window);
    const user = await this.userByEmail(parsed.data);
    if (!perEmail.allowed || !user?.password_hash || user.disabled_at) {
      return;
    }
    const { token } = await this.issueAuthToken(user.id, "reset");
    const url = `${this.options.publicUrl}${this.adminPath}/passwort-zuruecksetzen?token=${encodeURIComponent(token)}`;
    await this.options.mailer.send(passwordResetMail({ to: user.email, siteName: this.options.siteName, url }));
  }

  async resetPassword(args: { token: unknown; password: unknown } & RequestInfo): Promise<void> {
    const record = await this.findAuthToken(args.token, "reset");
    if (!record) {
      throw new ValidationError([{ path: "token", message: "Der Link ist ungültig oder abgelaufen." }]);
    }
    const user = await this.mustUser(record.user_id);
    assertPasswordAllowed(args.password, user.email);
    await this.db.execute(sql`UPDATE ${USERS} SET "password_hash" = ${await hashPassword(args.password)}, "updated_at" = now() WHERE "id" = ${user.id}`);
    await this.db.execute(sql`UPDATE ${AUTH_TOKENS} SET "used_at" = now() WHERE "user_id" = ${user.id} AND "kind" = 'reset' AND "used_at" IS NULL`);
    // Alle bestehenden Sitzungen beenden: Wer das alte Passwort kannte, ist danach draussen.
    await this.db.execute(sql`DELETE FROM ${SESSIONS} WHERE "user_id" = ${user.id}`);
    await this.logEvent({ email: user.email, userId: user.id, success: true, reason: "password_reset", ...requestInfo(args) });
  }

  /** Ändert das eigene Passwort und beendet alle anderen Sitzungen (die angegebene bleibt bestehen). */
  async changePassword(
    actor: AuthUser,
    args: { currentPassword: unknown; newPassword: unknown },
    keepSessionId?: string,
  ): Promise<void> {
    const user = await this.mustUser(actor.id);
    await this.requirePassword(user, args.currentPassword, "currentPassword");
    assertPasswordAllowed(args.newPassword, user.email, "newPassword");
    await this.db.execute(sql`UPDATE ${USERS} SET "password_hash" = ${await hashPassword(args.newPassword)}, "updated_at" = now() WHERE "id" = ${user.id}`);
    await this.db.execute(
      keepSessionId && isUuid(keepSessionId)
        ? sql`DELETE FROM ${SESSIONS} WHERE "user_id" = ${user.id} AND "id" <> ${keepSessionId}`
        : sql`DELETE FROM ${SESSIONS} WHERE "user_id" = ${user.id}`,
    );
  }

  // ───────────── Zwei-Faktor ─────────────

  /** Erzeugt ein neues Geheimnis; aktiv wird es erst nach `enableTwoFactor` mit einem gültigen Code. */
  async beginTwoFactorSetup(actor: AuthUser): Promise<{ secret: string; uri: string }> {
    const user = await this.mustUser(actor.id);
    if (user.totp_enabled) {
      throw new StateError("Zwei-Faktor-Anmeldung ist bereits eingerichtet.");
    }
    const secret = new Secret({ size: 20 });
    await this.db.execute(sql`UPDATE ${USERS} SET "totp_secret" = ${this.totpBox.encrypt(secret.base32)}, "updated_at" = now() WHERE "id" = ${user.id}`);
    const totp = new TOTP({ issuer: this.options.siteName, label: user.email, secret });
    return { secret: secret.base32, uri: totp.toString() };
  }

  /** Aktiviert Zwei-Faktor und liefert die Wiederherstellungscodes (nur dieses eine Mal). */
  async enableTwoFactor(actor: AuthUser, code: unknown): Promise<{ recoveryCodes: string[] }> {
    const user = await this.mustUser(actor.id);
    if (user.totp_enabled) {
      throw new StateError("Zwei-Faktor-Anmeldung ist bereits eingerichtet.");
    }
    if (!user.totp_secret) {
      throw new StateError("Bitte zuerst die Einrichtung starten.");
    }
    const step = typeof code === "string" ? this.verifyTotp(user, code.replace(/\s+/g, "")) : null;
    if (step === null) {
      throw new ValidationError([{ path: "code", message: "Der Code ist ungültig." }]);
    }
    await this.db.execute(sql`UPDATE ${USERS} SET "totp_enabled" = true, "totp_last_step" = ${step}, "updated_at" = now() WHERE "id" = ${user.id}`);
    return { recoveryCodes: await this.replaceRecoveryCodes(user.id) };
  }

  async disableTwoFactor(actor: AuthUser, password: unknown): Promise<void> {
    const user = await this.mustUser(actor.id);
    await this.requirePassword(user, password);
    await this.db.execute(sql`UPDATE ${USERS} SET "totp_enabled" = false, "totp_secret" = NULL, "totp_last_step" = NULL, "updated_at" = now() WHERE "id" = ${user.id}`);
    await this.db.execute(sql`DELETE FROM ${RECOVERY} WHERE "user_id" = ${user.id}`);
  }

  async regenerateRecoveryCodes(actor: AuthUser, password: unknown): Promise<{ recoveryCodes: string[] }> {
    const user = await this.mustUser(actor.id);
    if (!user.totp_enabled) {
      throw new StateError("Zwei-Faktor-Anmeldung ist nicht eingerichtet.");
    }
    await this.requirePassword(user, password);
    return { recoveryCodes: await this.replaceRecoveryCodes(user.id) };
  }

  async remainingRecoveryCodes(actor: AuthUser): Promise<number> {
    const result = await this.db.execute<{ count: number }>(
      sql`SELECT count(*)::int AS count FROM ${RECOVERY} WHERE "user_id" = ${actor.id} AND "used_at" IS NULL`,
    );
    return result.rows[0]?.count ?? 0;
  }

  // ───────────── App-Token ─────────────

  async createApiToken(actor: AuthUser, args: { name: unknown; expiresInDays: unknown }): Promise<{ token: string; record: ApiTokenRecord }> {
    const name = typeof args.name === "string" ? args.name.trim() : "";
    if (!name || name.length > 100) {
      throw new ValidationError([{ path: "name", message: "Name mit 1 bis 100 Zeichen angeben" }]);
    }
    const days = args.expiresInDays;
    if (typeof days !== "number" || !Number.isInteger(days) || days < 1 || days > 365) {
      throw new ValidationError([{ path: "expiresInDays", message: "Gültigkeit von 1 bis 365 Tagen angeben" }]);
    }
    const token = `${API_TOKEN_PREFIX}${randomToken()}`;
    const id = uuidv7();
    await this.db.execute(sql`
      INSERT INTO ${API_TOKENS} ("id", "user_id", "name", "token_hash", "token_prefix", "expires_at")
      VALUES (${id}, ${actor.id}, ${name}, ${hashToken(token)}, ${token.slice(0, 10)}, now() + make_interval(days => ${days}))`);
    const [record] = (await this.listApiTokens(actor)).filter((item) => item.id === id);
    if (!record) {
      throw new NotFoundError("Token nicht gefunden.");
    }
    return { token, record };
  }

  async listApiTokens(actor: AuthUser): Promise<ApiTokenRecord[]> {
    const result = await this.db.execute<{
      id: string;
      name: string;
      token_prefix: string;
      created_at: Date;
      expires_at: Date;
      last_used_at: Date | null;
      revoked_at: Date | null;
    }>(sql`SELECT "id", "name", "token_prefix", "created_at", "expires_at", "last_used_at", "revoked_at"
      FROM ${API_TOKENS} WHERE "user_id" = ${actor.id} ORDER BY "created_at" DESC`);
    return result.rows.map((row) => ({
      id: row.id,
      name: row.name,
      prefix: row.token_prefix,
      createdAt: new Date(row.created_at),
      expiresAt: new Date(row.expires_at),
      lastUsedAt: row.last_used_at ? new Date(row.last_used_at) : null,
      revokedAt: row.revoked_at ? new Date(row.revoked_at) : null,
    }));
  }

  async revokeApiToken(actor: AuthUser, id: string): Promise<void> {
    const result = isUuid(id)
      ? await this.db.execute(sql`UPDATE ${API_TOKENS} SET "revoked_at" = now() WHERE "id" = ${id} AND "user_id" = ${actor.id} AND "revoked_at" IS NULL RETURNING "id"`)
      : { rows: [] };
    if (result.rows.length === 0) {
      throw new NotFoundError("Token nicht gefunden oder bereits widerrufen.");
    }
  }

  /** Prüft ein App-Token aus dem Header `Authorization: Bearer …`. */
  async authenticateApiToken(token: unknown): Promise<{ user: AuthUser; tokenId: string } | null> {
    if (typeof token !== "string" || !token.startsWith(API_TOKEN_PREFIX)) {
      return null;
    }
    const result = await this.db.execute<{ token_id: string; last_used_at: Date | null; id: string; email: string; name: string | null; role: string }>(sql`
      SELECT a."id" AS token_id, a."last_used_at", u."id", u."email", u."name", u."role", u."ui_locale"
      FROM ${API_TOKENS} a JOIN ${USERS} u ON u."id" = a."user_id"
      WHERE a."token_hash" = ${hashToken(token)} AND a."revoked_at" IS NULL AND a."expires_at" > now() AND u."disabled_at" IS NULL`);
    const row = result.rows[0];
    if (!row) {
      return null;
    }
    if (!row.last_used_at || Date.now() - new Date(row.last_used_at).getTime() > TOUCH_INTERVAL_SECONDS * 1000) {
      await this.db.execute(sql`UPDATE ${API_TOKENS} SET "last_used_at" = now() WHERE "id" = ${row.token_id}`);
    }
    return { user: toAuthUser(row), tokenId: row.token_id };
  }

  // ───────────── Benutzerverwaltung (Administratoren) ─────────────

  async me(actor: AuthUser): Promise<UserRecord> {
    return toUserRecord(await this.mustUser(actor.id));
  }

  /** Eigenes Profil ändern (zurzeit der Name). */
  /** Eigenes Profil: Name und Sprache der Verwaltung (`null` = nach Browser). Nicht Angegebenes bleibt. */
  async updateProfile(actor: AuthUser, args: { name?: unknown; uiLocale?: unknown }): Promise<UserRecord> {
    const current = await this.mustUser(actor.id);
    const name = args.name === undefined ? current.name : this.parseName(args.name);
    if (args.uiLocale !== undefined && args.uiLocale !== null && !isUiLocale(args.uiLocale)) {
      throw new ValidationError([{ path: "uiLocale", message: "Erwartet «de» oder «en»" }]);
    }
    const uiLocale = args.uiLocale === undefined ? current.ui_locale : args.uiLocale;
    await this.db.execute(sql`UPDATE ${USERS} SET "name" = ${name}, "ui_locale" = ${uiLocale}, "updated_at" = now() WHERE "id" = ${actor.id}`);
    return toUserRecord(await this.mustUser(actor.id));
  }

  async listUsers(actor: AuthUser): Promise<UserRecord[]> {
    this.requireAdmin(actor);
    const result = await this.db.execute<UserRow>(sql`SELECT * FROM ${USERS} ORDER BY lower(coalesce("name", "email"))`);
    return result.rows.map((row) => toUserRecord(normalizeRow(row)));
  }

  async updateUser(actor: AuthUser, id: string, args: { name?: unknown; role?: unknown; disabled?: unknown }): Promise<UserRecord> {
    this.requireAdmin(actor);
    const user = await this.mustUser(id);
    const name = args.name === undefined ? user.name : this.parseName(args.name);
    const role = args.role === undefined ? user.role : this.parseRole(args.role);
    if (args.disabled !== undefined && typeof args.disabled !== "boolean") {
      throw new ValidationError([{ path: "disabled", message: "Erwartet Ja oder Nein" }]);
    }
    const disable = args.disabled ?? user.disabled_at !== null;
    if (user.id === actor.id && (role !== user.role || disable)) {
      throw new StateError("Die eigene Rolle und den eigenen Zugang kann man nicht selbst ändern.");
    }
    if (user.role === ADMIN_ROLE && (role !== ADMIN_ROLE || disable)) {
      await this.requireAnotherAdmin(user.id);
    }
    await this.db.execute(sql`
      UPDATE ${USERS} SET "name" = ${name}, "role" = ${role},
        "disabled_at" = ${disable ? sql`coalesce("disabled_at", now())` : sql`NULL`}, "updated_at" = now()
      WHERE "id" = ${user.id}`);
    if (disable) {
      await this.db.execute(sql`DELETE FROM ${SESSIONS} WHERE "user_id" = ${user.id}`);
    }
    const changed = [
      ...(name !== user.name ? ["name"] : []),
      ...(role !== user.role ? ["role"] : []),
      ...(disable !== (user.disabled_at !== null) ? ["disabled"] : []),
    ];
    if (changed.length > 0) {
      await this.auditUser(actor, user, "update", changed);
    }
    return toUserRecord(await this.mustUser(user.id));
  }

  /**
   * Löscht ein Konto und alle Personendaten (revDSG, DSGVO): Sitzungen, Token, Wiederherstellungscodes,
   * Anmeldeprotokoll und Zähler der Anmeldeversuche. Inhalte bleiben erhalten; der Autor wird leer, und im
   * Änderungsprotokoll erscheint die Person nur noch als «gelöschte Person».
   */
  async deleteUser(actor: AuthUser, id: string): Promise<void> {
    this.requireAdmin(actor);
    const user = await this.mustUser(id);
    if (user.id === actor.id) {
      throw new StateError("Das eigene Konto kann man nicht selbst löschen.");
    }
    if (user.role === ADMIN_ROLE) {
      await this.requireAnotherAdmin(user.id);
    }
    await this.options.audit?.forgetUser(user.id);
    await this.db.transaction(async (tx) => {
      await tx.execute(sql`DELETE FROM ${LOGIN_EVENTS} WHERE "user_id" = ${user.id} OR "email" = ${user.email}`);
      await tx.execute(sql`DELETE FROM ${RATE_LIMITS} WHERE "key" IN (${`login:fail:${user.email}`}, ${`reset:email:${user.email}`}) OR "key" LIKE ${`%:${user.id}`}`);
      await tx.execute(sql`DELETE FROM ${USERS} WHERE "id" = ${user.id}`);
    });
    await this.auditUser(actor, { ...user, email: "" }, "delete", []);
  }

  /**
   * Personendaten eines Kontos (revDSG, DSGVO): Konto, Sitzungen, App-Token, Anmeldeprotokoll.
   * Ohne Geheimnisse (Passwort, Zwei-Faktor-Schlüssel, Token-Hashes). Nur Administratoren.
   */
  async exportUser(actor: AuthUser, id: string): Promise<UserDataExport> {
    this.requireAdmin(actor);
    const user = await this.mustUser(id);
    const sessions = await this.db.execute<{ created_at: Date; last_seen_at: Date; expires_at: Date; ip: string | null; user_agent: string | null }>(
      sql`SELECT "created_at", "last_seen_at", "expires_at", "ip", "user_agent" FROM ${SESSIONS} WHERE "user_id" = ${user.id} ORDER BY "created_at"`,
    );
    const tokens = await this.db.execute<{ name: string; token_prefix: string; created_at: Date; expires_at: Date; last_used_at: Date | null; revoked_at: Date | null }>(
      sql`SELECT "name", "token_prefix", "created_at", "expires_at", "last_used_at", "revoked_at" FROM ${API_TOKENS} WHERE "user_id" = ${user.id} ORDER BY "created_at"`,
    );
    const logins = await this.db.execute<{ created_at: Date; success: boolean; reason: string; ip: string | null; user_agent: string | null }>(
      sql`SELECT "created_at", "success", "reason", "ip", "user_agent" FROM ${LOGIN_EVENTS} WHERE "user_id" = ${user.id} OR "email" = ${user.email} ORDER BY "created_at"`,
    );
    await this.auditUser(actor, user, "export", []);
    return {
      account: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        uiLocale: user.ui_locale,
        twoFactorEnabled: user.totp_enabled,
        invitationPending: user.password_hash === null,
        disabledAt: user.disabled_at,
        lastLoginAt: user.last_login_at,
        createdAt: user.created_at,
      },
      sessions: sessions.rows.map((row) => ({ createdAt: row.created_at, lastSeenAt: row.last_seen_at, expiresAt: row.expires_at, ip: row.ip, userAgent: row.user_agent })),
      apiTokens: tokens.rows.map((row) => ({
        name: row.name,
        prefix: row.token_prefix,
        createdAt: row.created_at,
        expiresAt: row.expires_at,
        lastUsedAt: row.last_used_at,
        revokedAt: row.revoked_at,
      })),
      loginEvents: logins.rows.map((row) => ({ createdAt: row.created_at, success: row.success, reason: row.reason, ip: row.ip, userAgent: row.user_agent })),
    };
  }

  /** Protokolliert eine Änderung an einem Konto (Bezeichnung: E-Mail-Adresse; leer nach dem Löschen). */
  private async auditUser(actor: AuthUser | "system", user: Pick<UserRow, "id" | "email">, action: "invite" | "update" | "delete" | "export", fields: string[]): Promise<void> {
    await this.options.audit?.write({
      actorId: actor === "system" ? null : actor.id,
      kind: "user",
      slug: "users",
      entryId: user.id,
      title: user.email || null,
      action,
      fields,
    });
  }

  /**
   * Aufbewahrung (Datenschutz): Anmeldeprotokoll nach 90 Tagen, abgelaufene Sitzungen und Einmal-Token,
   * alte Zähler der Anmeldeversuche. Läuft stündlich mit `startJobs` oder über `einsdrei cleanup`.
   */
  async cleanup(): Promise<CleanupResult> {
    const count = async (query: SQL) => (await this.db.execute(query)).rowCount ?? 0;
    return {
      loginEvents: await count(sql`DELETE FROM ${LOGIN_EVENTS} WHERE "created_at" < now() - make_interval(days => ${LOGIN_EVENT_RETENTION_DAYS})`),
      sessions: await count(sql`DELETE FROM ${SESSIONS} WHERE "expires_at" < now()`),
      tokens: await count(sql`DELETE FROM ${AUTH_TOKENS} WHERE "expires_at" < now() - interval '1 day' OR "used_at" < now() - interval '1 day'`),
      rateLimits: await count(sql`DELETE FROM ${RATE_LIMITS} WHERE "window_start" < now() - interval '1 day'`),
    };
  }

  async listLoginEvents(actor: AuthUser, args: { limit?: number; userId?: string } = {}): Promise<LoginEvent[]> {
    this.requireAdmin(actor);
    const limit = Math.min(Math.max(args.limit ?? 100, 1), 500);
    const filter = args.userId && isUuid(args.userId) ? sql`WHERE "user_id" = ${args.userId}` : sql``;
    const result = await this.db.execute<{
      id: string;
      user_id: string | null;
      email: string;
      success: boolean;
      reason: string;
      ip: string | null;
      user_agent: string | null;
      created_at: Date;
    }>(sql`SELECT * FROM ${LOGIN_EVENTS} ${filter} ORDER BY "created_at" DESC, "id" DESC LIMIT ${limit}`);
    return result.rows.map((row) => ({
      id: row.id,
      userId: row.user_id,
      email: row.email,
      success: row.success,
      reason: row.reason,
      ip: row.ip,
      userAgent: row.user_agent,
      createdAt: new Date(row.created_at),
    }));
  }

  // ───────────── intern ─────────────

  private requireAdmin(actor: AuthUser | "system"): void {
    if (actor !== "system" && actor.role !== ADMIN_ROLE) {
      throw new ForbiddenError("Nur Administratoren dürfen Benutzer verwalten.");
    }
  }

  private async requireAnotherAdmin(exceptId: string): Promise<void> {
    const result = await this.db.execute<{ count: number }>(sql`
      SELECT count(*)::int AS count FROM ${USERS}
      WHERE "role" = ${ADMIN_ROLE} AND "disabled_at" IS NULL AND "password_hash" IS NOT NULL AND "id" <> ${exceptId}`);
    if ((result.rows[0]?.count ?? 0) === 0) {
      throw new StateError("Es muss mindestens ein aktiver Administrator bleiben.");
    }
  }

  private async requirePassword(user: UserRow, password: unknown, path = "password"): Promise<void> {
    if (!user.password_hash || typeof password !== "string" || !(await verifyPassword(user.password_hash, password))) {
      throw new ValidationError([{ path, message: "Das Passwort ist falsch." }]);
    }
  }

  private parseRole(value: unknown): string {
    if (typeof value !== "string" || !(value in this.options.roles)) {
      throw new ValidationError([{ path: "role", message: `Unbekannte Rolle (erlaubt: ${Object.keys(this.options.roles).join(", ")})` }]);
    }
    return value;
  }

  private parseName(value: unknown): string | null {
    if (value === null || value === undefined || value === "") {
      return null;
    }
    if (typeof value !== "string" || value.trim().length > 100) {
      throw new ValidationError([{ path: "name", message: "Name mit höchstens 100 Zeichen angeben" }]);
    }
    return value.trim() || null;
  }

  private verifyTotp(user: UserRow, code: string): number | null {
    if (!user.totp_secret || !/^\d{6}$/.test(code)) {
      return null;
    }
    const secret = Secret.fromBase32(this.totpBox.decrypt(user.totp_secret));
    const delta = TOTP.validate({
      token: code,
      secret,
      window: 1,
      // Bereits verwendete Codes werden abgelehnt (Schutz gegen Wiederverwendung).
      afterCounter: user.totp_last_step,
    });
    if (delta === null) {
      return null;
    }
    return TOTP.counter({ timestamp: Date.now() }) + delta;
  }

  private async replaceRecoveryCodes(userId: string): Promise<string[]> {
    await this.db.execute(sql`DELETE FROM ${RECOVERY} WHERE "user_id" = ${userId}`);
    const codes = Array.from({ length: RECOVERY_CODE_COUNT }, () => {
      const raw = randomToken(8).toLowerCase().replace(/[^a-z0-9]/g, "").padEnd(10, "x").slice(0, 10);
      return `${raw.slice(0, 5)}-${raw.slice(5)}`;
    });
    for (const code of codes) {
      await this.db.execute(sql`INSERT INTO ${RECOVERY} ("id", "user_id", "code_hash") VALUES (${uuidv7()}, ${userId}, ${hashToken(code)})`);
    }
    return codes;
  }

  private async sendInvitation(user: UserRow, inviter: AuthUser | null): Promise<string> {
    await this.db.execute(sql`UPDATE ${AUTH_TOKENS} SET "used_at" = now() WHERE "user_id" = ${user.id} AND "kind" = 'invite' AND "used_at" IS NULL`);
    const { token } = await this.issueAuthToken(user.id, "invite");
    const url = `${this.options.publicUrl}${this.adminPath}/einladung?token=${encodeURIComponent(token)}`;
    await this.options.mailer.send(
      invitationMail({ to: user.email, siteName: this.options.siteName, url, inviter: inviter ? (inviter.name ?? inviter.email) : null }),
    );
    return url;
  }

  private async issueAuthToken(userId: string, kind: AuthTokenKind): Promise<{ token: string; expiresAt: Date }> {
    const token = randomToken();
    const result = await this.db.execute<{ expires_at: Date }>(sql`
      INSERT INTO ${AUTH_TOKENS} ("id", "user_id", "kind", "token_hash", "expires_at")
      VALUES (${uuidv7()}, ${userId}, ${kind}, ${hashToken(token)}, now() + make_interval(secs => ${TOKEN_LIFETIME_SECONDS[kind]}))
      RETURNING "expires_at"`);
    return { token, expiresAt: new Date(result.rows[0]?.expires_at ?? Date.now()) };
  }

  private async findAuthToken(token: unknown, kind: AuthTokenKind): Promise<{ id: string; user_id: string } | undefined> {
    if (typeof token !== "string" || token.length < 20) {
      return undefined;
    }
    const result = await this.db.execute<{ id: string; user_id: string }>(sql`
      SELECT "id", "user_id" FROM ${AUTH_TOKENS}
      WHERE "token_hash" = ${hashToken(token)} AND "kind" = ${kind} AND "used_at" IS NULL AND "expires_at" > now()`);
    return result.rows[0];
  }

  private async markAuthTokenUsed(id: string): Promise<void> {
    await this.db.execute(sql`UPDATE ${AUTH_TOKENS} SET "used_at" = now() WHERE "id" = ${id}`);
  }

  private async startSession(user: UserRow, info: RequestInfo): Promise<SessionResult> {
    const token = randomToken();
    const result = await this.db.execute<{ expires_at: Date }>(sql`
      INSERT INTO ${SESSIONS} ("id", "user_id", "token_hash", "expires_at", "ip", "user_agent")
      VALUES (${uuidv7()}, ${user.id}, ${hashToken(token)}, now() + make_interval(days => ${this.options.session.maxDays}),
        ${info.ip ?? null}, ${info.userAgent?.slice(0, 500) ?? null})
      RETURNING "expires_at"`);
    await this.db.execute(sql`UPDATE ${USERS} SET "last_login_at" = now() WHERE "id" = ${user.id}`);
    return { token, expiresAt: new Date(result.rows[0]?.expires_at ?? Date.now()), user: toAuthUser(user) };
  }

  private async logEvent(event: { email: string; userId?: string | undefined; success: boolean; reason: string } & RequestInfo): Promise<void> {
    await this.db.execute(sql`
      INSERT INTO ${LOGIN_EVENTS} ("id", "user_id", "email", "success", "reason", "ip", "user_agent")
      VALUES (${uuidv7()}, ${event.userId ?? null}, ${event.email.slice(0, 254)}, ${event.success}, ${event.reason},
        ${event.ip ?? null}, ${event.userAgent?.slice(0, 500) ?? null})`);
  }

  private async userByEmail(email: string): Promise<UserRow | undefined> {
    const result = await this.db.execute<UserRow>(sql`SELECT * FROM ${USERS} WHERE "email" = ${email}`);
    const row = result.rows[0];
    return row ? normalizeRow(row) : undefined;
  }

  private async userById(id: string): Promise<UserRow | undefined> {
    if (!isUuid(id)) {
      return undefined;
    }
    const result = await this.db.execute<UserRow>(sql`SELECT * FROM ${USERS} WHERE "id" = ${id}`);
    const row = result.rows[0];
    return row ? normalizeRow(row) : undefined;
  }

  private async mustUser(id: string): Promise<UserRow> {
    const user = await this.userById(id);
    if (!user) {
      throw new NotFoundError("Benutzer nicht gefunden.");
    }
    return user;
  }
}

/** pg liefert Zeitstempel als Date, bei Rohabfragen aber nicht immer typisiert. */
function normalizeRow(row: UserRow): UserRow {
  return {
    ...row,
    disabled_at: row.disabled_at ? new Date(row.disabled_at) : null,
    last_login_at: row.last_login_at ? new Date(row.last_login_at) : null,
    created_at: new Date(row.created_at),
  };
}
