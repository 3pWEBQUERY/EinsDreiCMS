import { hash, verify } from "@node-rs/argon2";
import { ValidationError } from "../errors.js";

/** Argon2id mit den Mindestwerten der OWASP-Empfehlung (19 MiB, 2 Durchläufe, 1 Thread). */
const OPTIONS = { algorithm: 2, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 256;

export function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

let dummyHash: Promise<string> | undefined;

/**
 * Prüft gegen einen Platzhalter-Hash, wenn es den Benutzer nicht gibt, damit die
 * Antwortzeit nicht verrät, ob eine E-Mail-Adresse registriert ist.
 */
export async function verifyAgainstDummy(password: string): Promise<false> {
  dummyHash ??= hashPassword("einsdrei-platzhalter-passwort");
  await verifyPassword(await dummyHash, password);
  return false;
}

/** Passwortregeln: Länge zählt mehr als Sonderzeichen (NIST SP 800-63B). */
export function assertPasswordAllowed(password: unknown, email?: string, path = "password"): asserts password is string {
  if (typeof password !== "string" || password.length < PASSWORD_MIN_LENGTH) {
    throw new ValidationError([{ path, message: `Mindestens ${String(PASSWORD_MIN_LENGTH)} Zeichen` }]);
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    throw new ValidationError([{ path, message: `Höchstens ${String(PASSWORD_MAX_LENGTH)} Zeichen` }]);
  }
  const local = email?.toLowerCase().split("@")[0] ?? "";
  if (local.length >= 4 && password.toLowerCase().includes(local)) {
    throw new ValidationError([{ path, message: "Das Passwort darf die E-Mail-Adresse nicht enthalten" }]);
  }
}
