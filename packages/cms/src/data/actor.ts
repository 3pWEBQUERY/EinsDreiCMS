import type { Action, AuthUser } from "../auth/access.js";
import { ForbiddenError } from "../errors.js";
import type { EntityPlan } from "../model/build.js";

/**
 * Wer handelt: das System (Skripte, Importe, Hooks – volle Rechte) oder ein
 * Benutzer bzw. ein nicht angemeldeter Besucher (`user: null`).
 */
export type Actor = { readonly kind: "system" } | { readonly kind: "user"; readonly user: AuthUser | null };

export const SYSTEM_ACTOR: Actor = { kind: "system" };

const ACTION_LABELS: Record<Action, string> = {
  read: "Lesen",
  create: "Anlegen",
  update: "Ändern",
  publish: "Veröffentlichen",
  delete: "Löschen",
};

/** Lesemodus: `true` alles, `"published"` nur Veröffentlichtes. */
export function readMode(actor: Actor, entity: EntityPlan): boolean | "published" {
  return actor.kind === "system" ? true : entity.access.read({ user: actor.user });
}

export function can(actor: Actor, entity: EntityPlan, action: Exclude<Action, "read">): boolean {
  return actor.kind === "system" || entity.access[action]({ user: actor.user });
}

export function requireAccess(actor: Actor, entity: EntityPlan, action: Exclude<Action, "read">): void {
  if (!can(actor, entity, action)) {
    throw new ForbiddenError(`Keine Berechtigung: ${ACTION_LABELS[action]} in «${entity.slug}».`);
  }
}

export function requireRead(actor: Actor, entity: EntityPlan): boolean | "published" {
  const mode = readMode(actor, entity);
  if (mode === false) {
    throw new ForbiddenError(`Keine Berechtigung: Lesen in «${entity.slug}».`);
  }
  return mode;
}
