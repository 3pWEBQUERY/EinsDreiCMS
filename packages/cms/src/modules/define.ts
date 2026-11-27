/**
 * Modul-Schnittstelle (eingefroren mit Version 1.0 des Kerns; brechende Änderungen nur in Hauptversionen).
 *
 * Ein Modul bündelt Erweiterungen, die ein Projekt in `defineConfig({ modules: [...] })` einträgt:
 * - Inhaltstypen und Einzeleinträge (ihre Tabellen entstehen über die Migrationen des Projekts),
 * - eigene Endpunkte der Schnittstelle unter `/api/v1/modules/<name>/…`,
 * - Hooks nach dem Speichern.
 * Module nutzen nur die öffentliche Schnittstelle des Kerns und laufen mit vollen Rechten (eigener Code).
 */
import type { AuthUser } from "../auth/access.js";
import type { CollectionConfig, GlobalConfig } from "../config/define.js";
import type { ContentChange } from "../data/changes.js";
import type { Cms } from "../data/client.js";

type AnyCms = Cms<readonly CollectionConfig[], readonly GlobalConfig[]>;

export type ModuleRouteMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface ModuleRouteContext {
  readonly request: Request;
  readonly url: URL;
  /** Werte der Platzhalter im Pfad, z. B. `{ slug: "kontakt" }` für `forms/:slug/submissions`. */
  readonly params: Readonly<Record<string, string>>;
  readonly cms: AnyCms;
  /** Angemeldete Person (Sitzung oder Zugriffstoken), sonst `null`. Rechte prüft der Endpunkt selbst, z. B. mit `cms.as(user)`. */
  readonly user: AuthUser | null;
  /** Adresse des Clients (für Begrenzungen). */
  readonly ip: string | undefined;
  /** JSON-Körper der Anfrage (verlangt `Content-Type: application/json`). */
  readJson(): Promise<Record<string, unknown>>;
  /** Zählt einen Versuch; zu viele im Zeitfenster ergeben die Antwort 429. */
  rateLimit(key: string, limit: number, windowSeconds: number): Promise<void>;
}

export interface ModuleRoute {
  readonly method: ModuleRouteMethod;
  /** Pfad unter `/api/v1/modules/<name>/`, mit Platzhaltern wie `:slug`. */
  readonly path: string;
  readonly handler: (context: ModuleRouteContext) => Promise<Response> | Response;
}

export interface ModuleHooks {
  /** Nach jeder gespeicherten Änderung an Inhalten (auch anderer Inhaltstypen). Fehler brechen das Speichern nicht ab. */
  readonly afterChange?: (change: ContentChange, context: { readonly cms: AnyCms }) => void | Promise<void>;
}

export interface ModuleConfig<
  C extends readonly CollectionConfig[] = readonly CollectionConfig[],
  G extends readonly GlobalConfig[] = readonly GlobalConfig[],
> {
  /** Kennung in Kleinbuchstaben, z. B. `forms` oder `blog`. */
  readonly name: string;
  readonly collections?: C;
  readonly globals?: G;
  readonly routes?: readonly ModuleRoute[];
  readonly hooks?: ModuleHooks;
}

/** Version der Modul-Schnittstelle. Steigt nur mit einer Hauptversion des Kerns. */
export const MODULE_API_VERSION = 1;

export function defineModule<const C extends readonly CollectionConfig[] = readonly [], const G extends readonly GlobalConfig[] = readonly []>(
  config: ModuleConfig<C, G>,
): ModuleConfig<C, G> {
  return config;
}

/** Inhaltstypen aller Module (für die Typen von `cms.system.collections`). */
export type ModuleCollections<M extends readonly ModuleConfig[]> = M[number] extends infer Module
  ? Module extends ModuleConfig<infer C, readonly GlobalConfig[]>
    ? C[number]
    : never
  : never;

export type ModuleGlobals<M extends readonly ModuleConfig[]> = M[number] extends infer Module
  ? Module extends ModuleConfig<readonly CollectionConfig[], infer G>
    ? G[number]
    : never
  : never;

/** Passt `rest` (Pfadteile nach dem Modulnamen) auf `pattern`? Liefert die Platzhalter. */
export function matchRoute(pattern: string, rest: readonly string[]): Record<string, string> | null {
  const parts = pattern.split("/").filter(Boolean);
  if (parts.length !== rest.length) {
    return null;
  }
  const params: Record<string, string> = {};
  for (const [index, part] of parts.entries()) {
    const value = rest[index] ?? "";
    if (part.startsWith(":")) {
      params[part.slice(1)] = value;
    } else if (part !== value) {
      return null;
    }
  }
  return params;
}
