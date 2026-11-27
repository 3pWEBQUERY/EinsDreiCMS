/** Basisklasse aller Fehler des Kerns. */
export class CmsError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
  }
}

/** Die Konfiguration (Inhaltstypen, Felder) ist ungültig. Tritt beim Start auf, nie zur Laufzeit. */
export class ConfigError extends CmsError {}

export interface FieldIssue {
  /** Feldpfad mit Punkten, Listeneinträge mit Index, z. B. `seo.title` oder `links.0.url`. */
  path: string;
  message: string;
}

/** Eingabe verletzt Schema oder Regeln. Enthält Fehler pro Feld, damit der Editor sie am Feld zeigt. */
export class ValidationError extends CmsError {
  readonly issues: readonly FieldIssue[];

  constructor(issues: readonly FieldIssue[]) {
    super(
      `Ungültige Eingabe: ${issues.map((issue) => (issue.path ? `${issue.path}: ${issue.message}` : issue.message)).join("; ")}`,
    );
    this.issues = issues;
  }
}

/** Eintrag existiert nicht (oder liegt im Papierkorb, wo das nicht erlaubt ist). */
export class NotFoundError extends CmsError {}

/** Nicht angemeldet oder Sitzung abgelaufen. */
export class UnauthorizedError extends CmsError {}

/** Angemeldet, aber ohne Recht für diese Aktion. */
export class ForbiddenError extends CmsError {}

/** Zu viele Versuche; `retryAfterSeconds` sagt, wann es wieder geht. */
export class RateLimitError extends CmsError {
  constructor(
    message: string,
    readonly retryAfterSeconds: number,
  ) {
    super(message);
  }
}

/** Aktion ist im aktuellen Zustand nicht möglich (z. B. endgültig löschen, ohne im Papierkorb zu sein). */
export class StateError extends CmsError {}

/** Migrationen fehlen, wurden verändert oder enthalten ungewollten Datenverlust. */
export class MigrationError extends CmsError {}
