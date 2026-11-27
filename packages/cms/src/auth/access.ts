import type { LocalizedText, UiLocale } from "../i18n/ui.js";

/**
 * Rollen und Rechte. Rechte werden pro Inhaltstyp und Aktion als Funktion im
 * Code festgelegt und ausschliesslich auf dem Server geprüft.
 */

export interface RoleConfig {
  /** Anzeigename, z. B. `{ de: "Redakteur", en: "Editor" }`. */
  readonly label: LocalizedText;
  /** Darf den Verwaltungsbereich und die Live-Bearbeitung nutzen. */
  readonly adminPanel: boolean;
}

/** Angemeldeter Benutzer, wie ihn Rechte-Funktionen sehen. */
export interface AuthUser {
  readonly id: string;
  readonly email: string;
  readonly name: string | null;
  readonly role: string;
  /** Gewählte Sprache der Verwaltung; `null` oder fehlend = nicht gewählt (Browser bzw. Deutsch). */
  readonly uiLocale?: UiLocale | null;
}

export interface AccessArgs {
  /** `null` für nicht angemeldete Besucher. */
  readonly user: AuthUser | null;
}

/** `true`: alles lesen (auch Entwürfe), `"published"`: nur Veröffentlichtes, `false`: nichts. */
export type ReadAccess = (args: AccessArgs) => boolean | "published";
export type Access = (args: AccessArgs) => boolean;

export interface CollectionAccess {
  readonly read?: ReadAccess;
  readonly create?: Access;
  readonly update?: Access;
  readonly publish?: Access;
  /** Papierkorb, Wiederherstellen und endgültiges Löschen. */
  readonly delete?: Access;
}

export interface GlobalAccess {
  readonly read?: ReadAccess;
  readonly update?: Access;
  readonly publish?: Access;
}

export type Action = "read" | "create" | "update" | "publish" | "delete";

export const ADMIN_ROLE = "admin";
export const EDITOR_ROLE = "editor";

/** Rollen, die jedes Projekt hat. Projekte können Anzeigenamen ändern und weitere Rollen ergänzen. */
export const BUILT_IN_ROLES: Readonly<Record<string, RoleConfig>> = {
  [ADMIN_ROLE]: { label: { de: "Administrator", en: "Administrator" }, adminPanel: true },
  [EDITOR_ROLE]: { label: { de: "Redakteur", en: "Editor" }, adminPanel: true },
};

export function hasRole(user: AuthUser | null, ...roles: string[]): boolean {
  return user !== null && roles.includes(user.role);
}

/**
 * Standardrechte, wenn ein Inhaltstyp nichts festlegt:
 * Administratoren dürfen alles, Redakteure anlegen und ändern (ohne Veröffentlichen und Löschen),
 * Besucher lesen Veröffentlichtes.
 */
export const DEFAULT_ACCESS: Required<CollectionAccess> = {
  read: ({ user }) => (hasRole(user, ADMIN_ROLE, EDITOR_ROLE) ? true : "published"),
  create: ({ user }) => hasRole(user, ADMIN_ROLE, EDITOR_ROLE),
  update: ({ user }) => hasRole(user, ADMIN_ROLE, EDITOR_ROLE),
  publish: ({ user }) => hasRole(user, ADMIN_ROLE),
  delete: ({ user }) => hasRole(user, ADMIN_ROLE),
};

export interface MediaAccess {
  /** Mediathek in der Verwaltung durchsuchen. Die Bilddateien selbst sind öffentlich abrufbar. */
  readonly read?: Access;
  readonly create?: Access;
  /** Alternativtext, Fokuspunkt, Ordner, Ordner verwalten. */
  readonly update?: Access;
  readonly delete?: Access;
}

export const DEFAULT_MEDIA_ACCESS: Required<MediaAccess> = {
  read: ({ user }) => hasRole(user, ADMIN_ROLE, EDITOR_ROLE),
  create: ({ user }) => hasRole(user, ADMIN_ROLE, EDITOR_ROLE),
  update: ({ user }) => hasRole(user, ADMIN_ROLE, EDITOR_ROLE),
  delete: ({ user }) => hasRole(user, ADMIN_ROLE),
};
