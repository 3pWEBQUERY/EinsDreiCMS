/**
 * Fehler des Kerns. Erkannt werden sie über ein festes Kennzeichen und `code`, nicht
 * über `instanceof`: Bundler (z. B. Next.js) können ein Paket mehrfach einbinden, und
 * Klassennamen werden beim Bündeln verkürzt.
 */
const BRAND = Symbol.for("einsdrei.cms.error");

export type ErrorCode =
  | "cms"
  | "config"
  | "validation"
  | "not_found"
  | "unauthorized"
  | "forbidden"
  | "rate_limited"
  | "conflict"
  | "edit_conflict"
  | "migration";

/** Basisklasse aller Fehler des Kerns. */
export class CmsError extends Error {
  readonly code: ErrorCode = "cms";
  readonly [BRAND] = true;

  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
  }
}

/** Prüft, ob ein Wert ein Fehler des Kerns ist, auch aus einer anderen Kopie des Pakets. */
export function isCmsError(value: unknown): value is CmsError {
  return typeof value === "object" && value !== null && (value as Record<symbol, unknown>)[BRAND] === true;
}

export function hasErrorCode<C extends ErrorCode>(value: unknown, code: C): value is CmsError & { code: C } {
  return isCmsError(value) && value.code === code;
}

/** Die Konfiguration (Inhaltstypen, Felder) ist ungültig. Tritt beim Start auf, nie zur Laufzeit. */
export class ConfigError extends CmsError {
  override readonly code = "config";
}

export interface FieldIssue {
  /** Feldpfad mit Punkten, Listeneinträge mit Index, z. B. `seo.title` oder `links.0.url`. */
  path: string;
  message: string;
}

/** Eingabe verletzt Schema oder Regeln. Enthält Fehler pro Feld, damit der Editor sie am Feld zeigt. */
export class ValidationError extends CmsError {
  override readonly code = "validation";
  readonly issues: readonly FieldIssue[];

  constructor(issues: readonly FieldIssue[]) {
    super(
      `Ungültige Eingabe: ${issues.map((issue) => (issue.path ? `${issue.path}: ${issue.message}` : issue.message)).join("; ")}`,
    );
    this.issues = issues;
  }
}

/** Eintrag existiert nicht (oder liegt im Papierkorb, wo das nicht erlaubt ist). */
export class NotFoundError extends CmsError {
  override readonly code = "not_found";
}

/** Nicht angemeldet oder Sitzung abgelaufen. */
export class UnauthorizedError extends CmsError {
  override readonly code = "unauthorized";
}

/** Angemeldet, aber ohne Recht für diese Aktion. */
export class ForbiddenError extends CmsError {
  override readonly code = "forbidden";
}

/** Zu viele Versuche; `retryAfterSeconds` sagt, wann es wieder geht. */
export class RateLimitError extends CmsError {
  override readonly code = "rate_limited";

  constructor(
    message: string,
    readonly retryAfterSeconds: number,
  ) {
    super(message);
  }
}

/** Aktion ist im aktuellen Zustand nicht möglich (z. B. endgültig löschen, ohne im Papierkorb zu sein). */
export class StateError extends CmsError {
  override readonly code = "conflict";
}

/**
 * Der Eintrag wurde seit dem Laden von jemand anderem geändert (Versionsstand weicht ab).
 * Der Editor zeigt den Konflikt, statt fremde Änderungen still zu überschreiben.
 */
export class EditConflictError extends CmsError {
  override readonly code = "edit_conflict";

  constructor(
    message: string,
    readonly current: { updatedAt: Date; updatedBy: string | null },
  ) {
    super(message);
  }
}

/** Migrationen fehlen, wurden verändert oder enthalten ungewollten Datenverlust. */
export class MigrationError extends CmsError {
  override readonly code = "migration";
}
