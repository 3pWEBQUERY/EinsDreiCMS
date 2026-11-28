import {
  BUILT_IN_ROLES,
  type CollectionAccess,
  DEFAULT_MEDIA_ACCESS,
  type GlobalAccess,
  type MediaAccess,
  type RoleConfig,
} from "../auth/access.js";
import { ConfigError } from "../errors.js";
import type { LocalizedText } from "../i18n/ui.js";
import type { ModuleCollections, ModuleConfig, ModuleGlobals } from "../modules/define.js";
import { buildSchemaModel, type BuiltModel } from "../model/build.js";
import type { CustomTypeDefinition } from "../custom/definition.js";
import type { FieldIssue } from "../errors.js";
import { siteSettingsGlobal, type SiteSettingsConfig } from "../settings/define.js";
import { optionValue, RESERVED_BLOCK_FIELDS, type BlockConfig, type BlocksField, type Field, type Fields } from "./fields.js";

export interface CollectionLabels {
  readonly singular: LocalizedText;
  readonly plural: LocalizedText;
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
  /**
   * Adresse eines veröffentlichten Eintrags auf der Website, mit Sprachpräfix (z. B. `/fr/prix`);
   * `null`, wenn der Eintrag keine eigene Seite hat. Ändert sich die Adresse beim Veröffentlichen,
   * legt der Kern eine Weiterleitung an (siehe `redirects` in `defineConfig`).
   */
  readonly url?: (doc: Readonly<Record<string, unknown>>, context: { readonly locale: string | undefined }) => string | null;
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
  readonly label?: LocalizedText;
  readonly fields: F;
  readonly drafts?: boolean;
  readonly access?: GlobalAccess;
  /** Zusätzliche Prüfung auf dem Server nach der Prüfung der Felder (z. B. Kontrast von Farben). */
  readonly validate?: (data: Readonly<Record<string, unknown>>) => FieldIssue[];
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

export interface MediaConfig {
  /** Rechte in der Mediathek. Standard: Administratoren und Redakteure laden hoch und bearbeiten, nur Administratoren löschen. */
  readonly access?: MediaAccess;
}

export interface CmsConfigInput<
  C extends readonly CollectionConfig[] = readonly CollectionConfig[],
  G extends readonly GlobalConfig[] = readonly GlobalConfig[],
> {
  readonly collections: C;
  readonly globals?: G;
  readonly localization?: LocalizationConfig;
  readonly auth?: AuthConfig;
  readonly media?: MediaConfig;
  /** Inhaltstyp für Weiterleitungen: Ändert sich die Adresse eines Eintrags, entsteht dort automatisch eine. */
  readonly redirects?: RedirectsConfig;
  /** Eigene Inhaltstypen und Einzeleinträge, die Administratoren in der Verwaltung anlegen. */
  readonly customTypes?: CustomTypesConfig;
  /**
   * Einstellungen der Website (Marke, Suchmaschinen, Social-Links, Farben) als Einzeleintrag «site-settings»,
   * in der Verwaltung unter «Einstellungen». Mit `false` ohne Einstellungen.
   */
  readonly settings?: SiteSettingsConfig | false;
}

export interface CustomTypesConfig {
  /**
   * Adresse auf der Website aus einem Pfad ohne Sprache (z. B. `/team/anna`) und der Sprache, etwa mit
   * Sprachpräfix: `(path, locale) => localePath(locale, path)`. Standard: der Pfad unverändert.
   */
  readonly url?: (path: string, locale: string | undefined) => string;
}

/** Module (z. B. Blog, Formulare): ihre Inhaltstypen kommen zu denen des Projekts dazu. */
export interface CmsModulesInput<M extends readonly ModuleConfig[] = readonly ModuleConfig[]> {
  readonly modules?: M;
}

type WithModuleCollections<C extends readonly CollectionConfig[], M extends readonly ModuleConfig[]> = [ModuleCollections<M>] extends [never]
  ? C
  : readonly (C[number] | ModuleCollections<M>)[];
type WithModuleGlobals<G extends readonly GlobalConfig[], M extends readonly ModuleConfig[]> = [ModuleGlobals<M>] extends [never]
  ? G
  : readonly (G[number] | ModuleGlobals<M>)[];

export interface RedirectsConfig {
  /** Slug des Inhaltstyps, z. B. `redirects`. */
  readonly collection: string;
  /** Textfeld mit der alten Adresse (eindeutig). Standard: `from`. */
  readonly from?: string;
  /** Textfeld mit dem Ziel. Standard: `to`. */
  readonly to?: string;
  /** Ja/Nein-Feld «dauerhaft» (optional). Standard: `permanent`, falls vorhanden. */
  readonly permanent?: string;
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
  readonly media: { readonly access: Required<MediaAccess> };
  readonly redirects: RedirectsConfig | undefined;
  /** Eingetragene Module (Endpunkte, Hooks). Ihre Inhaltstypen stehen schon in `collections` und `globals`. */
  readonly modules: readonly ModuleConfig[];
  readonly customTypes: { readonly url: (path: string, locale: string | undefined) => string };
  /** Einstellungen der Website vorhanden (Einzeleintrag `site-settings`). */
  readonly siteSettings: boolean;
  /**
   * Eigene Inhaltstypen und Einzeleinträge aus der Verwaltung, die im aktuellen Stand geladen sind
   * (sie stehen auch in `collections` und `globals`). Leer, bis `cms.ready()` sie geladen hat.
   */
  readonly custom: readonly CustomTypeDefinition[];
  /** Slugs aus dem Code (Projekt und Module); eigene Typen dürfen sie nicht verwenden. */
  readonly codeSlugs: ReadonlySet<string>;
  /** Abgeleitetes Datenbankmodell (Tabellen, Spalten, Speicherplan pro Feld). */
  readonly model: BuiltModel;
}

export function defineCollection<const Slug extends string, const F extends Fields>(
  config: Omit<CollectionConfig<Slug, F>, "kind" | "admin"> & { readonly admin?: CollectionAdmin<Extract<keyof F, string>> },
): CollectionConfig<Slug, F> {
  return { ...config, kind: "collection" };
}

/**
 * Block: Felddefinition plus Versionsnummer. Die React-Komponente dazu liegt im Projekt.
 * Ändert sich die Definition, steigt `version`, und `migrations` wandelt alte Daten um.
 */
export function defineBlock<const Slug extends string, const F extends Fields>(
  config: Omit<BlockConfig<Slug, F>, "version"> & { readonly version?: number },
): BlockConfig<Slug, F> {
  return { ...config, version: config.version ?? 1 };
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
  const M extends readonly ModuleConfig[] = readonly [],
>(input: CmsConfigInput<C, G> & CmsModulesInput<M>): CmsConfig<WithModuleCollections<C, M>, WithModuleGlobals<G, M>> {
  const modules: readonly ModuleConfig[] = input.modules ?? [];
  validateModules(modules);
  // Module markieren Texte als übersetzbar; ohne Mehrsprachigkeit im Projekt gelten sie einfach einsprachig.
  const adapt = <E extends CollectionConfig | GlobalConfig>(entity: E): E => (input.localization ? entity : { ...entity, fields: withoutLocalized(entity.fields) });
  const collections = [...input.collections, ...modules.flatMap((module) => (module.collections ?? []).map(adapt))] as unknown as WithModuleCollections<C, M>;
  const settingsGlobal = input.settings === false ? [] : [siteSettingsGlobal(input.settings ?? {}, input.localization !== undefined)];
  const globals = [...(input.globals ?? []), ...modules.flatMap((module) => (module.globals ?? []).map(adapt)), ...settingsGlobal] as unknown as WithModuleGlobals<G, M>;
  validateConfig(collections, globals, input.localization);
  validateRedirects(collections, input.redirects);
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
  const resolved = resolveOptionsFrom(collections, globals, []);
  const model = buildSchemaModel(resolved.collections, resolved.globals, Object.keys(roles));
  return {
    collections: resolved.collections as unknown as typeof collections,
    globals: resolved.globals as unknown as typeof globals,
    localization: input.localization,
    roles,
    session,
    media: { access: { ...DEFAULT_MEDIA_ACCESS, ...input.media?.access } },
    redirects: input.redirects,
    modules,
    customTypes: { url: input.customTypes?.url ?? ((path) => path) },
    siteSettings: input.settings !== false,
    custom: [],
    codeSlugs: new Set([...collections, ...globals].map((entity) => entity.slug)),
    model,
  };
}

/**
 * Stand aus dem Code plus eigene Inhaltstypen (aus der Verwaltung): prüft alles zusammen und leitet das
 * Datenbankmodell neu ab. `config` ist der Stand aus `defineConfig` (ohne eigene Typen).
 */
export function extendConfig<C extends CmsConfig>(
  config: C,
  custom: readonly { definition: CustomTypeDefinition; entity: CollectionConfig | GlobalConfig }[],
): C {
  const codeCollections = config.collections.filter((entity) => config.codeSlugs.has(entity.slug));
  const codeGlobals = config.globals.filter((entity) => config.codeSlugs.has(entity.slug));
  const extraCollections = custom.flatMap((entry) => (entry.entity.kind === "collection" ? [entry.entity] : []));
  const extraGlobals = custom.flatMap((entry) => (entry.entity.kind === "global" ? [entry.entity] : []));
  const definitions = custom.map((entry) => entry.definition);
  const resolved = resolveOptionsFrom([...codeCollections, ...extraCollections], [...codeGlobals, ...extraGlobals], definitions);
  validateConfig(resolved.collections, resolved.globals, config.localization);
  validateRedirects(resolved.collections, config.redirects);
  const model = buildSchemaModel(resolved.collections, resolved.globals, Object.keys(config.roles));
  return { ...config, collections: resolved.collections, globals: resolved.globals, custom: definitions, model };
}

/** Auswahlfelder mit `optionsFrom` erhalten die eigenen Inhaltstypen bzw. Einzeleinträge als Optionen. */
function resolveOptionsFrom(
  collections: readonly CollectionConfig[],
  globals: readonly GlobalConfig[],
  custom: readonly CustomTypeDefinition[],
): { collections: CollectionConfig[]; globals: GlobalConfig[] } {
  const optionsFor = (source: "collections" | "globals") =>
    custom
      .filter((definition) => definition.kind === (source === "collections" ? "collection" : "global"))
      .map((definition) => ({ value: definition.slug, label: source === "collections" ? definition.labels.plural : definition.labels.singular }));
  const patch = (fields: Fields): Fields => {
    let changed = false;
    const result: Record<string, Field> = {};
    for (const [name, definition] of Object.entries(fields)) {
      let next: Field = definition;
      if (definition.type === "select" && definition.optionsFrom) {
        next = { ...definition, options: optionsFor(definition.optionsFrom) };
      } else if (definition.type === "group" || definition.type === "list") {
        const inner = patch(definition.fields);
        next = inner === definition.fields ? definition : { ...definition, fields: inner };
      } else if (definition.type === "blocks") {
        const blocks = definition.blocks.map((block) => {
          const inner = patch(block.fields);
          return inner === block.fields ? block : { ...block, fields: inner };
        });
        next = blocks.every((block, index) => block === definition.blocks[index]) ? definition : { ...definition, blocks };
      }
      changed ||= next !== definition;
      result[name] = next;
    }
    return changed ? result : fields;
  };
  return {
    collections: collections.map((entity) => {
      const fields = patch(entity.fields);
      return fields === entity.fields ? entity : { ...entity, fields };
    }),
    globals: globals.map((entity) => {
      const fields = patch(entity.fields);
      return fields === entity.fields ? entity : { ...entity, fields };
    }),
  };
}

/** Felder ohne «übersetzbar» (für Module in einsprachigen Projekten), auch in Gruppen, Listen und Blöcken. */
function withoutLocalized(fields: Fields): Fields {
  const result: Record<string, Field> = {};
  for (const [name, definition] of Object.entries(fields)) {
    const copy = { ...definition } as Field & { localized?: boolean; fields?: Fields; blocks?: readonly BlockConfig[] };
    delete copy.localized;
    if (copy.fields) {
      copy.fields = withoutLocalized(copy.fields);
    }
    if (copy.blocks) {
      copy.blocks = copy.blocks.map((block) => ({ ...block, fields: withoutLocalized(block.fields) }));
    }
    result[name] = copy;
  }
  return result;
}

const MODULE_NAME_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

function validateModules(modules: readonly ModuleConfig[]): void {
  const names = new Set<string>();
  for (const module of modules) {
    if (!MODULE_NAME_PATTERN.test(module.name)) {
      throw new ConfigError(`Modul «${module.name}»: Name aus Kleinbuchstaben, Ziffern und Bindestrichen (z. B. «forms»).`);
    }
    if (names.has(module.name)) {
      throw new ConfigError(`Modul «${module.name}» ist doppelt eingetragen.`);
    }
    names.add(module.name);
    const routes = new Set<string>();
    for (const route of module.routes ?? []) {
      const key = `${route.method} ${route.path.split("/").filter(Boolean).map((part) => (part.startsWith(":") ? ":" : part)).join("/")}`;
      if (routes.has(key)) {
        throw new ConfigError(`Modul «${module.name}»: Endpunkt «${route.method} ${route.path}» ist doppelt.`);
      }
      routes.add(key);
    }
  }
}

const SLUG_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const FIELD_NAME_PATTERN = /^[a-z][a-zA-Z0-9]*$/;
const LOCALE_PATTERN = /^[a-z]{2,3}(?:-[A-Z]{2})?$/;
const ROLE_PATTERN = /^[a-z][a-z0-9_]*$/;

/** Slugs, die als Pfade der REST-Schnittstelle belegt sind. */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set(["auth", "users", "globals", "openapi", "tokens", "login-events", "media", "modules", "files", "schema", "audit"]);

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

function validateRedirects(collections: readonly CollectionConfig[], redirects: RedirectsConfig | undefined): void {
  if (!redirects) {
    return;
  }
  const target = collections.find((collection) => collection.slug === redirects.collection);
  if (!target) {
    throw new ConfigError(`Weiterleitungen: Inhaltstyp «${redirects.collection}» gibt es nicht.`);
  }
  for (const [role, name] of [
    ["from", redirects.from ?? "from"],
    ["to", redirects.to ?? "to"],
  ] as const) {
    const definition = target.fields[name];
    if (definition?.type !== "text" || definition.localized) {
      throw new ConfigError(`Weiterleitungen: «${name}» (${role}) muss ein nicht übersetzbares Textfeld in «${target.slug}» sein.`);
    }
  }
  if (redirects.permanent !== undefined && target.fields[redirects.permanent]?.type !== "checkbox") {
    throw new ConfigError(`Weiterleitungen: «${redirects.permanent}» muss ein Ja/Nein-Feld in «${target.slug}» sein.`);
  }
}

function validateAdmin(collection: CollectionConfig): void {
  const { titleField, columns } = collection.admin ?? {};
  if (titleField !== undefined && collection.fields[titleField]?.type !== "text") {
    throw new ConfigError(`Inhaltstyp «${collection.slug}»: titleField «${titleField}» muss ein Textfeld auf oberster Ebene sein.`);
  }
  for (const column of columns ?? []) {
    const definition = collection.fields[column];
    if (!definition || ["group", "list", "richText", "blocks", "image"].includes(definition.type)) {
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
  /** Felder eines Blocks: liegen als JSON vor, ohne eigene Spalten. */
  insideBlock?: boolean;
  collectionSlugs: ReadonlySet<string>;
  localization: LocalizationConfig | undefined;
}

function validateFields(fields: Fields, ctx: FieldContext): void {
  for (const [name, definition] of Object.entries(fields)) {
    const path = `${ctx.owner}.${ctx.pathPrefix}${name}`;
    if (!FIELD_NAME_PATTERN.test(name)) {
      throw new ConfigError(`Feld «${path}»: Name muss in camelCase sein (Buchstaben und Ziffern, Beginn mit Kleinbuchstabe).`);
    }
    if (RESERVED_FIELD_NAMES.has(name) && !ctx.insideBlock) {
      throw new ConfigError(`Feld «${path}»: Der Name «${name}» ist für Systemspalten reserviert.`);
    }
    if (ctx.insideBlock && RESERVED_BLOCK_FIELDS.has(name)) {
      throw new ConfigError(`Feld «${path}»: Der Name «${name}» ist in Blöcken reserviert.`);
    }
    validateField(definition, path, ctx);
  }
}

function validateField(definition: Field, path: string, ctx: FieldContext): void {
  if (ctx.insideBlock) {
    if (definition.localized) {
      throw new ConfigError(`Feld «${path}»: Felder in Blöcken sind nicht einzeln übersetzbar; markiere den Blockbereich als übersetzbar.`);
    }
    if (("unique" in definition && definition.unique) || ("index" in definition && definition.index)) {
      throw new ConfigError(`Feld «${path}»: «unique» und «index» sind in Blöcken nicht möglich.`);
    }
    if (definition.type === "blocks") {
      throw new ConfigError(`Feld «${path}»: Blockbereiche lassen sich nicht in Blöcke verschachteln.`);
    }
  }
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
      if (definition.optionsFrom) {
        if (!ctx.insideBlock) {
          throw new ConfigError(`Feld «${path}»: «optionsFrom» ist nur in Blöcken möglich.`);
        }
        if (definition.defaultValue !== undefined) {
          throw new ConfigError(`Feld «${path}»: Mit «optionsFrom» gibt es keinen Standardwert.`);
        }
        return;
      }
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
    case "blocks":
      validateBlocks(definition, path, ctx);
      return;
    case "image":
      if (definition.deleteWithEntry && ctx.insideBlock) {
        throw new ConfigError(`Feld «${path}»: «deleteWithEntry» ist in Blöcken nicht möglich.`);
      }
      return;
    case "richText":
    case "date":
    case "checkbox":
      return;
  }
}

const BLOCK_SLUG_PATTERN = /^[a-z][a-zA-Z0-9]*$/;

function validateBlocks(definition: BlocksField, path: string, ctx: FieldContext): void {
  if (definition.blocks.length === 0) {
    throw new ConfigError(`Feld «${path}»: Blockbereich braucht mindestens einen Block.`);
  }
  checkRange(path, definition.minBlocks, definition.maxBlocks, "minBlocks", "maxBlocks");
  const slugs = new Set<string>();
  for (const block of definition.blocks) {
    const where = `Feld «${path}», Block «${block.slug}»`;
    if (!BLOCK_SLUG_PATTERN.test(block.slug)) {
      throw new ConfigError(`${where}: Slug in camelCase (z. B. «hero» oder «textColumns»).`);
    }
    if (slugs.has(block.slug)) {
      throw new ConfigError(`${where}: Slug ist im Blockbereich doppelt vergeben.`);
    }
    slugs.add(block.slug);
    if (!Number.isInteger(block.version) || block.version < 1) {
      throw new ConfigError(`${where}: version muss eine ganze Zahl ab 1 sein.`);
    }
    for (let from = 1; from < block.version; from++) {
      if (typeof block.migrations?.[from] !== "function") {
        throw new ConfigError(`${where}: Umwandlung von Version ${String(from)} nach ${String(from + 1)} fehlt (migrations[${String(from)}]).`);
      }
    }
    if (Object.keys(block.fields).length === 0) {
      throw new ConfigError(`${where}: Block hat keine Felder.`);
    }
    validateFields(block.fields, {
      ...ctx,
      pathPrefix: `${ctx.pathPrefix}${path.slice(path.lastIndexOf(".") + 1)}.${block.slug}.`,
      insideList: false,
      insideBlock: true,
    });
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
