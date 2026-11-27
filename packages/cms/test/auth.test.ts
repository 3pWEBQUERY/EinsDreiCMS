import { Secret, TOTP } from "otpauth";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ForbiddenError,
  OutboxMailer,
  RateLimitError,
  StateError,
  UnauthorizedError,
  ValidationError,
  defineCollection,
  defineConfig,
  field,
  type AuthUser,
} from "../src/index.js";
import { createTestDatabase, migrate, tempDir, testCms, type TestDatabase } from "./helpers/db.js";

const config = defineConfig({ collections: [defineCollection({ slug: "pages", fields: { title: field.text() } })] });
const PASSWORD = "Korrekt-Pferd-Batterie-42";

function tokenFrom(url: string): string {
  return new URL(url).searchParams.get("token") ?? "";
}

function linkIn(text: string): string {
  const match = /https?:\/\/\S+/.exec(text);
  return match?.[0] ?? "";
}

describe("Anmeldung", () => {
  let database: TestDatabase;
  let migrations: { dir: string; remove: () => Promise<void> };
  let outbox: OutboxMailer;
  let cms: ReturnType<typeof testCms<typeof config.collections, typeof config.globals>>;
  let admin: AuthUser;

  /** Legt eine Person per Einladung an und meldet sie an. */
  async function onboard(email: string, role: string): Promise<AuthUser> {
    await cms.auth.inviteUser(admin, { email, role });
    const mail = outbox.lastTo(email);
    const session = await cms.auth.acceptInvitation({ token: tokenFrom(linkIn(mail?.text ?? "")), password: PASSWORD });
    return session.user;
  }

  beforeAll(async () => {
    database = await createTestDatabase();
    migrations = await tempDir();
    await migrate(config, database.pool, migrations.dir);
    outbox = new OutboxMailer();
    cms = testCms(config, database.pool, outbox);
    const invited = await cms.auth.inviteUser("system", { email: "Chefin@Example.ch", name: "Chefin", role: "admin" });
    const session = await cms.auth.acceptInvitation({ token: tokenFrom(invited.url), password: PASSWORD });
    admin = session.user;
  });

  afterAll(async () => {
    await migrations.remove();
    await database.drop();
  });

  it("lädt per E-Mail ein; das Konto wird erst mit dem Passwort aktiv", async () => {
    await cms.auth.inviteUser(admin, { email: "neu@example.ch", name: "Neu", role: "editor" });
    const mail = outbox.lastTo("neu@example.ch");
    expect(mail?.subject).toContain("Einladung");
    expect(mail?.html).toContain("Passwort festlegen");
    const link = linkIn(mail?.text ?? "");
    expect(link).toMatch(/^http:\/\/localhost:3000\/admin\/einladung\?token=/);

    await expect(cms.auth.login({ email: "neu@example.ch", password: PASSWORD })).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(cms.auth.acceptInvitation({ token: tokenFrom(link), password: "kurz" })).rejects.toMatchObject({
      issues: [{ path: "password" }],
    });
    const session = await cms.auth.acceptInvitation({ token: tokenFrom(link), password: PASSWORD });
    expect(session.user).toMatchObject({ email: "neu@example.ch", role: "editor" });
    await expect(cms.auth.acceptInvitation({ token: tokenFrom(link), password: PASSWORD })).rejects.toBeInstanceOf(ValidationError);
  });

  it("speichert Passwörter mit Argon2id und E-Mail-Adressen in Kleinbuchstaben", async () => {
    const row = await database.pool.query<{ email: string; password_hash: string }>(
      "SELECT email, password_hash FROM einsdrei_users WHERE id = $1",
      [admin.id],
    );
    expect(row.rows[0]?.email).toBe("chefin@example.ch");
    expect(row.rows[0]?.password_hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  });

  it("meldet an, prüft die Sitzung und meldet ab", async () => {
    const result = await cms.auth.login({ email: " CHEFIN@example.ch ", password: PASSWORD, ip: "10.0.0.1", userAgent: "Test" });
    if (result.kind !== "session") {
      throw new Error("Sitzung erwartet");
    }
    const session = await cms.auth.authenticateSession(result.token);
    expect(session?.user.id).toBe(admin.id);
    const stored = await database.pool.query<{ token_hash: string }>("SELECT token_hash FROM einsdrei_sessions");
    expect(stored.rows.map((row) => row.token_hash)).not.toContain(result.token);

    await cms.auth.logout(result.token);
    expect(await cms.auth.authenticateSession(result.token)).toBeNull();
    expect(await cms.auth.authenticateSession("erfunden-erfunden-erfunden")).toBeNull();
  });

  it("verrät nicht, ob eine E-Mail-Adresse existiert", async () => {
    // Beide gleichzeitig abwarten: sonst gilt die zweite Ablehnung kurz als unbehandelt.
    const [unknown, wrong] = await Promise.allSettled([
      cms.auth.login({ email: "niemand@example.ch", password: PASSWORD }),
      cms.auth.login({ email: "chefin@example.ch", password: "falsches-passwort-123" }),
    ]);
    for (const result of [unknown, wrong]) {
      expect(result.status).toBe("rejected");
      expect(result.status === "rejected" ? (result.reason as Error).message : "").toBe("E-Mail oder Passwort ist falsch.");
    }
  });

  it("begrenzt Anmeldeversuche pro E-Mail und protokolliert sie", async () => {
    const victim = await onboard("ziel@example.ch", "editor");
    for (let attempt = 0; attempt < 5; attempt++) {
      await expect(cms.auth.login({ email: victim.email, password: "falsch-falsch-falsch", ip: `10.1.0.${String(attempt)}` })).rejects.toBeInstanceOf(
        UnauthorizedError,
      );
    }
    // Auch das richtige Passwort hilft während der Sperre nicht.
    await expect(cms.auth.login({ email: victim.email, password: PASSWORD, ip: "10.1.0.99" })).rejects.toBeInstanceOf(RateLimitError);

    const events = await cms.auth.listLoginEvents(admin, { userId: victim.id });
    expect(events.filter((event) => event.reason === "invalid_credentials")).toHaveLength(5);
    expect(events[0]).toMatchObject({ success: false, reason: "rate_limited" });
    await expect(cms.auth.listLoginEvents(victim)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("begrenzt Anmeldeversuche pro IP-Adresse", async () => {
    let limited = false;
    for (let attempt = 0; attempt < 31; attempt++) {
      try {
        await cms.auth.login({ email: `probe${String(attempt)}@example.ch`, password: "x", ip: "10.9.9.9" });
      } catch (error) {
        limited = error instanceof RateLimitError;
      }
    }
    expect(limited).toBe(true);
  });

  it("setzt das Passwort per E-Mail-Link zurück und beendet alle Sitzungen", async () => {
    const user = await onboard("vergesslich@example.ch", "editor");
    const before = await cms.auth.login({ email: user.email, password: PASSWORD });
    await cms.auth.requestPasswordReset({ email: user.email, ip: "10.2.0.1" });
    await cms.auth.requestPasswordReset({ email: "gibtsnicht@example.ch", ip: "10.2.0.1" });
    expect(outbox.lastTo("gibtsnicht@example.ch")).toBeUndefined();

    const link = linkIn(outbox.lastTo(user.email)?.text ?? "");
    expect(link).toContain("/admin/passwort-zuruecksetzen?token=");
    await cms.auth.resetPassword({ token: tokenFrom(link), password: "Ganz-neues-Passwort-7" });
    if (before.kind === "session") {
      expect(await cms.auth.authenticateSession(before.token)).toBeNull();
    }
    await expect(cms.auth.login({ email: user.email, password: PASSWORD })).rejects.toBeInstanceOf(UnauthorizedError);
    expect((await cms.auth.login({ email: user.email, password: "Ganz-neues-Passwort-7" })).kind).toBe("session");
    await expect(cms.auth.resetPassword({ token: tokenFrom(link), password: "Noch-ein-Passwort-8" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("richtet Zwei-Faktor ein und verlangt danach einen Code", async () => {
    const user = await onboard("sicher@example.ch", "editor");
    const setup = await cms.auth.beginTwoFactorSetup(user);
    expect(setup.uri).toMatch(/^otpauth:\/\/totp\/Testseite:sicher%40example\.ch\?/);
    const totp = new TOTP({ secret: Secret.fromBase32(setup.secret) });
    await expect(cms.auth.enableTwoFactor(user, "000000")).rejects.toBeInstanceOf(ValidationError);
    const { recoveryCodes } = await cms.auth.enableTwoFactor(user, totp.generate());
    expect(recoveryCodes).toHaveLength(10);
    expect(recoveryCodes[0]).toMatch(/^[a-z0-9]{5}-[a-z0-9]{5}$/);

    const stored = await database.pool.query<{ totp_secret: string }>("SELECT totp_secret FROM einsdrei_users WHERE id = $1", [user.id]);
    expect(stored.rows[0]?.totp_secret).toMatch(/^v1:/);
    expect(stored.rows[0]?.totp_secret).not.toContain(setup.secret);

    const first = await cms.auth.login({ email: user.email, password: PASSWORD });
    if (first.kind !== "twoFactor") {
      throw new Error("Zweiter Schritt erwartet");
    }
    await expect(cms.auth.completeTwoFactor({ challenge: first.challenge, code: "123456" })).rejects.toBeInstanceOf(ValidationError);
    // Code aus dem nächsten Zeitfenster, damit er sich vom Einrichtungscode unterscheidet.
    const nextCode = totp.generate({ timestamp: Date.now() + 30_000 });
    const session = await cms.auth.completeTwoFactor({ challenge: first.challenge, code: nextCode });
    expect(session.user.id).toBe(user.id);

    // Derselbe Code ist kein zweites Mal gültig.
    const second = await cms.auth.login({ email: user.email, password: PASSWORD });
    if (second.kind !== "twoFactor") {
      throw new Error("Zweiter Schritt erwartet");
    }
    await expect(cms.auth.completeTwoFactor({ challenge: second.challenge, code: nextCode })).rejects.toBeInstanceOf(ValidationError);

    // Wiederherstellungscode funktioniert genau einmal.
    const recovery = recoveryCodes[0] ?? "";
    await cms.auth.completeTwoFactor({ challenge: second.challenge, code: recovery.toUpperCase() });
    expect(await cms.auth.remainingRecoveryCodes(user)).toBe(9);
    const third = await cms.auth.login({ email: user.email, password: PASSWORD });
    if (third.kind === "twoFactor") {
      await expect(cms.auth.completeTwoFactor({ challenge: third.challenge, code: recovery })).rejects.toBeInstanceOf(ValidationError);
    }

    await expect(cms.auth.disableTwoFactor(user, "falsch-falsch-falsch")).rejects.toBeInstanceOf(ValidationError);
    await cms.auth.disableTwoFactor(user, PASSWORD);
    expect((await cms.auth.login({ email: user.email, password: PASSWORD })).kind).toBe("session");
  });

  it("gibt App-Token einmal heraus, speichert nur den Hash und kann sie widerrufen", async () => {
    const { token, record } = await cms.auth.createApiToken(admin, { name: "iOS-App", expiresInDays: 30 });
    expect(token).toMatch(/^ed_/);
    expect(record).toMatchObject({ name: "iOS-App", prefix: token.slice(0, 10), revokedAt: null });
    expect((await cms.auth.authenticateApiToken(token))?.user.id).toBe(admin.id);
    const stored = await database.pool.query<{ token_hash: string }>("SELECT token_hash FROM einsdrei_api_tokens");
    expect(stored.rows.map((row) => row.token_hash)).not.toContain(token);

    await cms.auth.revokeApiToken(admin, record.id);
    expect(await cms.auth.authenticateApiToken(token)).toBeNull();
    await expect(cms.auth.createApiToken(admin, { name: "x", expiresInDays: 9999 })).rejects.toBeInstanceOf(ValidationError);
  });

  it("verwaltet Benutzer nur als Administrator und schützt den letzten Administrator", async () => {
    const editor = await onboard("team@example.ch", "editor");
    await expect(cms.auth.listUsers(editor)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(cms.auth.inviteUser(editor, { email: "x@example.ch", role: "admin" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(cms.auth.inviteUser(admin, { email: "team@example.ch", role: "editor" })).rejects.toMatchObject({
      issues: [{ path: "email" }],
    });
    await expect(cms.auth.inviteUser(admin, { email: "y@example.ch", role: "chef" })).rejects.toMatchObject({ issues: [{ path: "role" }] });

    await expect(cms.auth.updateUser(admin, admin.id, { role: "editor" })).rejects.toBeInstanceOf(StateError);
    await expect(cms.auth.deleteUser(admin, admin.id)).rejects.toBeInstanceOf(StateError);

    const login = await cms.auth.login({ email: editor.email, password: PASSWORD });
    await cms.auth.updateUser(admin, editor.id, { disabled: true });
    if (login.kind === "session") {
      expect(await cms.auth.authenticateSession(login.token)).toBeNull();
    }
    await expect(cms.auth.login({ email: editor.email, password: PASSWORD })).rejects.toThrow("gesperrt");

    const promoted = await cms.auth.updateUser(admin, editor.id, { disabled: false, role: "admin" });
    expect(promoted.role).toBe("admin");
    // Jetzt gibt es zwei Administratoren; der eine darf den anderen herabstufen.
    await cms.auth.updateUser(admin, editor.id, { role: "editor" });
    const users = await cms.auth.listUsers(admin);
    expect(users.map((user) => user.email)).toContain("team@example.ch");
  });

  it("ändert das eigene Passwort und beendet die anderen Sitzungen", async () => {
    const user = await onboard("wechsel@example.ch", "editor");
    const a = await cms.auth.login({ email: user.email, password: PASSWORD });
    const b = await cms.auth.login({ email: user.email, password: PASSWORD });
    if (a.kind !== "session" || b.kind !== "session") {
      throw new Error("Sitzungen erwartet");
    }
    const current = await cms.auth.authenticateSession(a.token);
    if (!current) {
      throw new Error("Sitzung erwartet");
    }
    await expect(
      cms.auth.changePassword(user, { currentPassword: "falsch", newPassword: "Neues-Passwort-123" }, current.sessionId),
    ).rejects.toMatchObject({ issues: [{ path: "currentPassword" }] });
    await cms.auth.changePassword(user, { currentPassword: PASSWORD, newPassword: "Neues-Passwort-123" }, current.sessionId);
    expect(await cms.auth.authenticateSession(a.token)).not.toBeNull();
    expect(await cms.auth.authenticateSession(b.token)).toBeNull();
  });
});
