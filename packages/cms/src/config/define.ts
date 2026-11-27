import {
  BUILT_IN_ROLES,
  type CollectionAccess,
  type GlobalAccess,
  type RoleConfig,
} from "../auth/access.js";
import { ConfigError } from "../errors.js";
import { buildSchemaModel, type BuiltModel } from "../model/build.js";
import { optionValue, type Field, type Fields } from "./fields.js";

export interface CollectionLabels {
  readonly singular: string;
  readonly plural: string;
}

export interface CollectionConfig<Slug extends string = string, F extends Fields = Fields> {
  readonly kind: "collection";
  /** Kennung in Kleinbuchstaben, z. B. `pages` oder `faq-items`. Wird Tabellenname und API-Pfad. */
  readonly slug: Slug;
  readonly labels?: CollectionLabels;
  readonly fields: F;
  /**
   * Entwürfe: Pflichtfelder werden erst beim Veröffentlichen erzwungen. Standard: `true`.
   * Mit `false` gilt jeder gespeicherte Eintrag als veröffentlicht und vollständig.
   */
  readonly drafts?: boolean;
  /** Rechte pro Aktion. Nicht angegebene Aktionen folgen den Standardrechten. */
  readonly access?: CollectionAccess;
  /** Darstellung im Verwaltungsbereich. */
  readonly admin?: CollectionAdmin;
}

export interface CollectionAdmin<K extends string = string> {
  /** Textfeld, das einen Eintrag benennt (Listen, Verknüpfungen). Standard: erstes Textfeld. */
  readonly titleField?: K;
  /** Weitere Spalten der Liste (Felder auf oberster Ebene). Titel, Status und «Geändert» erscheinen immer. */
  readonly columns?: readonly K[];
}

export interface GlobalConfig<Slug extends string = string, F extends Fields = Fields> {
  readonly kind: "global";
  readonly slug: Slug;
  readonly label?: string;
  readonly fields: F;
  readonly drafts?: boolean;
  readonly access?: GlobalAccess;
}

export interface LocaleConfig {
  /** Sprachcode, z. B. `de` oder `fr`. */
  readonly code: string;
  readonly label: string;
}

export interface LocalizationConfig {
  readonly locales: readonly LocaleConfig[];
  readonly defaultLocale: string;
}

export interface AuthConfig {
  /**
   * Rollen des Projekts. «admin» und «editor» gibt es immer; ihre Anzeigenamen lassen sich hier ändern.
   * Weitere Rollen (z. B. «member») werden hier ergänzt.
   */
  readonly roles?: Readonly<Record<string, RoleConfig>>;
  /** Sitzungsdauer. Standard: 12 Stunden ohne Aktivität, höchstens 7 Tage. */
  readonly session?: { readonly idleHours?: number; readonly maxDays?: number };
}

export interface CmsConfigInput<
  C extends readonly CollectionConfig[] = readonly CollectionConfig[],
  G extends readonly GlobalConfig[] = readonly GlobalConfig[],
> {
  readonly collections: C;
  readonly globals?: G;
  readonly localization?: LocalizationConfig;
  readonly auth?: AuthConfig;
}

export interface CmsConfig<
  C extends readonly CollectionConfig[] = readonly CollectionConfig[],
  G extends readonly GlobalConfig[] = readonly GlobalConfig[],
> {
  readonly collections: C;
  readonly globals: G;
  readonly localization: LocalizationConfig | undefined;
  /** Alle Rollen des Projekts (eingebaute und eigene). */
  readonly roles: Readonly<Record<string, RoleConfig>>;
  readonly session: { readonly idleHours: number; readonly maxDays: number };
  /** Abgeleitetes Datenbankmodell (Tabellen, Spalten, Speicherplan pro Feld). */
  readonly model: BuiltModel;
}

export function defineCollection<const Slug extends string, const F extends Fields>(
  config: Omit<CollectionConfig<Slug, F>, "kind" | "admin"> & { readonly admin?: CollectionAdmin<Extract<keyof F, string>> },
): CollectionConfig<Slug, F> {
  return { ...config, kind: "collection" };
}

export function defineGlobal<const Slug extends string, const F extends Fields>(
  config: Omit<GlobalConfig<Slug, F>, "kind">,
): GlobalConfig<Slug, F> {
  return { ...config, kind: "global" };
}

/** Prüft die gesamte Konfiguration und leitet das Datenbankmodell ab. Fehler werfen `ConfigError`. */
export function defineConfig<
  const C extends readonly CollectionConfig[],
  const G extends readonly GlobalConfig[] = readonly [],
>(input: CmsConfigInput<C, G>): CmsConfig<C, G> {
  const globals = (input.globals ?? []) as G;
  validateConfig(input.collections, globals, input.localization);
  const roles = { ...BUILT_IN_ROLES, ...input.auth?.roles };
  for (const role of Object.keys(roles)) {
    if (!ROLE_PATTERN.test(role)) {
      throw new ConfigError(`Rolle «${role}»: Name aus Kleinbuchstaben, Ziffern und Unterstrichen (z. B. «member»).`);
    }
  }
  const session = { idleHours: input.auth?.session?.idleHours ?? 12, maxDays: input.auth?.session?.maxDays ?? 7 };
  if (!(session.idleHours > 0 && session.maxDays > 0 && session.idleHours <= session.maxDays * 24)) {
    throw new ConfigError("Sitzungsdauer: idleHours und maxDays müssen positiv sein, idleHours höchstens maxDays × 24.");
  }
  const model = buildSchemaModel(input.collections, globals, Object.keys(roles));
  return {
    collections: input.collections,
    globals,
    localization: input.localization,
    roles,
    session,
    model,
  };
}

const SLUG_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const FIELD_NAME_PATTERN = /^[a-z][a-zA-Z0-9]*$/;
const LOCALE_PATTERN = /^[a-z]{2,3}(?:-[A-Z]{2})?$/;
const ROLE_PATTERN = /^[a-z][a-z0-9_]*$/;

/** Slugs, die als Pfade der REST-Schnittstelle belegt sind. */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set(["auth", "users", "globals", "openapi", "tokens", "login-events"]);

/** Namen, die das System für eigene Spalten verwendet. */
export const RESERVED_FIELD_NAMES: ReadonlySet<string> = new Set([
  "id",
  "status",
  "createdAt",
  "updatedAt",
  "authorId",
  "deletedAt",
  "locale",
  "parentId",
  "position",
]);

function validateConfig(
  collections: readonly CollectionConfig[],
  globals: readonly GlobalConfig[],
  localization: LocalizationConfig | undefined,
): void {
  const slugs = new Set<string>();
  const collectionSlugs = new Set(collections.map((collection) => collection.slug));

  if (localization) {
    if (localization.locales.length === 0) {
      throw new ConfigError("Mehrsprachigkeit: mindestens eine Sprache angeben.");
    }
    const codes = new Set<string>();
    for (const locale of localization.locales) {
      if (!LOCALE_PATTERN.test(locale.code)) {
        throw new ConfigError(`Ungültiger Sprachcode «${locale.code}» (erwartet z. B. «de» oder «de-CH»).`);
      }
      if (codes.has(locale.code)) {
        throw new ConfigError(`Sprache «${locale.code}» ist doppelt angegeben.`);
      }
      codes.add(locale.code);
    }
    if (!codes.has(localization.defaultLocale)) {
      throw new ConfigError(`Standardsprache «${localization.defaultLocale}» ist nicht in der Sprachliste.`);
    }
  }

  const all = [...collections, ...globals];
  for (const entity of all) {
    const what = entity.kind === "collection" ? "Inhaltstyp" : "Einzeleintrag";
    if (!SLUG_PATTERN.test(entity.slug)) {
      throw new ConfigError(
        `${what} «${entity.slug}»: Slug muss aus Kleinbuchstaben, Ziffern und Bindestrichen bestehen (z. B. «faq-items»).`,
      );
    }
    if (RESERVED_SLUGS.has(entity.slug) || entity.slug.startsWith("einsdrei")) {
      throw new ConfigError(`${what} «${entity.slug}»: Dieser Slug ist für das System reserviert.`);
    }
    if (slugs.has(entity.slug)) {
      throw new ConfigError(`Slug «${entity.slug}» ist doppelt vergeben.`);
    }
    slugs.add(entity.slug);
    if (Object.keys(entity.fields).length === 0) {
      throw new ConfigError(`${what} «${entity.slug}» hat keine Felder.`);
    }
    if (entity.kind === "collection" && entity.admin) {
      validateAdmin(entity);
    }
    validateFields(entity.fields, {
      owner: entity.slug,
      pathPrefix: "",
      insideList: false,
      collectionSlugs,
      localization,
    });
  }
}

function validateAdmin(collection: CollectionConfig): void {
  const { titleField, columns } = collection.admin ?? {};
  if (titleField !== undefined && collection.fields[titleField]?.type !== "text") {
    throw new ConfigError(`Inhaltstyp «${collection.slug}»: titleField «${titleField}» muss ein Textfeld auf oberster Ebene sein.`);
  }
  for (const column of columns ?? []) {
    const definition = collection.fields[column];
    if (!definition || definition.type === "group" || definition.type === "list" || definition.type === "richText") {
      throw new ConfigError(`Inhaltstyp «${collection.slug}»: Spalte «${column}» muss ein einfaches Feld auf oberster Ebene sein.`);
    }
  }
}

/** Feld, das einen Eintrag benennt: Angabe in admin.titleField, sonst das erste Textfeld. */
export function titleFieldOf(collection: CollectionConfig): string | undefined {
  return collection.admin?.titleField ?? Object.entries(collection.fields).find(([, definition]) => definition.type === "text")?.[0];
}

interface FieldContext {
  owner: string;
  pathPrefix: string;
  insideList: boolean;
  collectionSlugs: ReadonlySet<string>;
  localization: LocalizationConfig | undefined;
}

function validateFields(fields: Fields, ctx: FieldContext): void {
  for (const [name, definition] of Object.entries(fields)) {
    const path = `${ctx.owner}.${ctx.pathPrefix}${name}`;
    if (!FIELD_NAME_PATTERN.test(name)) {
      throw new ConfigError(`Feld «${path}»: Name muss in camelCase sein (Buchstaben und Ziffern, Beginn mit Kleinbuchstabe).`);
    }
    if (RESERVED_FIELD_NAMES.has(name)) {
      throw new ConfigError(`Feld «${path}»: Der Name «${name}» ist für Systemspalten reserviert.`);
    }
    validateField(definition, path, ctx);
  }
}

function validateField(definition: Field, path: string, ctx: FieldContext): void {
  if (definition.localized) {
    if (!ctx.localization) {
      throw new ConfigError(
        `Feld «${path}» ist übersetzbar, aber in der Konfiguration ist keine Mehrsprachigkeit (localization) eingerichtet.`,
      );
    }
    if (ctx.insideList) {
      throw new ConfigError(
        `Feld «${path}»: Innerhalb einer Liste kann kein Feld einzeln übersetzbar sein. Markiere stattdessen die Liste selbst als übersetzbar.`,
      );
    }
  }

  switch (definition.type) {
    case "text":
      checkRange(path, definition.minLength, definition.maxLength, "minLength", "maxLength");
      if (definition.minLength !== undefined && definition.minLength < 0) {
        throw new ConfigError(`Feld «${path}»: minLength darf nicht negativ sein.`);
      }
      return;
    case "number":
      checkRange(path, definition.min, definition.max, "min", "max");
      if (definition.integer) {
        for (const value of [definition.min, definition.max, definition.defaultValue]) {
          if (value !== undefined && !Number.isInteger(value)) {
            throw new ConfigError(`Feld «${path}»: Bei ganzen Zahlen müssen min, max und Standardwert ganzzahlig sein.`);
          }
        }
      }
      return;
    case "select": {
      if (definition.options.length === 0) {
        throw new ConfigError(`Feld «${path}»: Auswahl braucht mindestens eine Option.`);
      }
      const values = definition.options.map(optionValue);
      if (new Set(values).size !== values.length) {
        throw new ConfigError(`Feld «${path}»: Optionen müssen eindeutige Werte haben.`);
      }
      const defaults: readonly unknown[] =
        definition.defaultValue === undefined
          ? []
          : Array.isArray(definition.defaultValue)
            ? (definition.defaultValue as readonly unknown[])
            : [definition.defaultValue];
      for (const value of defaults) {
        if (typeof value !== "string" || !values.includes(value)) {
          throw new ConfigError(`Feld «${path}»: Standardwert ist keine der Optionen.`);
        }
      }
      return;
    }
    case "relationship":
      if (!ctx.collectionSlugs.has(definition.to)) {
        throw new ConfigError(`Feld «${path}»: Verknüpfung auf unbekannten Inhaltstyp «${definition.to}».`);
      }
      return;
    case "group":
      if (Object.keys(definition.fields).length === 0) {
        throw new ConfigError(`Feld «${path}»: Gruppe hat keine Felder.`);
      }
      if (definition.required) {
        throw new ConfigError(`Feld «${path}»: Gruppen können nicht Pflichtfeld sein; markiere die einzelnen Felder.`);
      }
      validateFields(definition.fields, {
        ...ctx,
        pathPrefix: `${ctx.pathPrefix}${path.slice(path.lastIndexOf(".") + 1)}.`,
        // Ist die Gruppe übersetzbar, sind es alle Unterfelder bereits.
        localization: ctx.localization,
      });
      if (definition.localized) {
        assertNoNestedLocalized(definition.fields, path);
      }
      return;
    case "list":
      if (Object.keys(definition.fields).length === 0) {
        throw new ConfigError(`Feld «${path}»: Liste hat keine Felder.`);
      }
      checkRange(path, definition.minRows, definition.maxRows, "minRows", "maxRows");
      validateFields(definition.fields, {
        ...ctx,
        pathPrefix: `${ctx.pathPrefix}${path.slice(path.lastIndexOf(".") + 1)}.`,
        insideList: true,
      });
      return;
    case "richText":
    case "date":
    case "checkbox":
      return;
  }
}

function assertNoNestedLocalized(fields: Fields, path: string): void {
  for (const [name, definition] of Object.entries(fields)) {
    if (definition.localized) {
      throw new ConfigError(
        `Feld «${path}.${name}»: Die Gruppe ist bereits übersetzbar; Unterfelder nicht zusätzlich markieren.`,
      );
    }
    if (definition.type === "group") {
      assertNoNestedLocalized(definition.fields, `${path}.${name}`);
    }
  }
}

function checkRange(
  path: string,
  min: number | undefined,
  max: number | undefined,
  minName: string,
  maxName: string,
): void {
  if (min !== undefined && max !== undefined && min > max) {
    throw new ConfigError(`Feld «${path}»: ${minName} ist grösser als ${maxName}.`);
  }
}
