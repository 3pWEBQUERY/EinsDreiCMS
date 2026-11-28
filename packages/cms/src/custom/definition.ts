/**
 * Eigene Inhaltstypen und Einzeleinträge: in der Verwaltung angelegt, als JSON in der Datenbank
 * gespeichert und beim Laden in dieselbe Konfiguration umgewandelt, die Projekte im Code schreiben.
 *
 * Jedes Feld trägt eine feste `id`. Daran erkennt der Kern Umbenennungen (Spalte umbenennen statt
 * löschen und neu anlegen) und beschreibt Änderungen verständlich, bevor er sie ausführt.
 */
import type { CollectionConfig, GlobalConfig, LocalizationConfig } from "../config/define.js";
import type { Field, Fields } from "../config/fields.js";
import type { StorageNode, TablePlan } from "../model/build.js";

export const CUSTOM_FIELD_TYPES = ["text", "richText", "number", "date", "select", "checkbox", "relationship", "image", "group", "list"] as const;
export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number];

/**
 * Beschriftung: Deutsch ist Pflicht, Englisch für die Verwaltung; weitere Sprachen der Website
 * (z. B. `fr`, `it`) zeigen Besucher in ihrer Sprache.
 */
export interface CustomLabel {
  de: string;
  en?: string;
  [locale: string]: string | undefined;
}

/** Sortierung der Einträge auf der Website: Feld-ID (oder `createdAt`) und Richtung. */
export interface CustomSort {
  field: string;
  direction: "asc" | "desc";
}

export interface CustomSelectOption {
  value: string;
  label: CustomLabel;
}

export interface CustomField {
  /** Feste Kennung (bleibt beim Umbenennen gleich). */
  id: string;
  /** Name in camelCase, z. B. `telefon` oder `startDatum`. Wird Spaltenname und Schlüssel in der Schnittstelle. */
  name: string;
  label: CustomLabel;
  type: CustomFieldType;
  required?: boolean;
  localized?: boolean;
  /** Text: eindeutig. */
  unique?: boolean;
  /** Text, Zahl, Datum, Auswahl: Index für schnelles Filtern und Sortieren. */
  index?: boolean;
  minLength?: number;
  maxLength?: number;
  /** Zahl: nur ganze Zahlen. */
  integer?: boolean;
  min?: number;
  max?: number;
  /** Datum: nur Tag oder Zeitpunkt. */
  mode?: "date" | "datetime";
  /** Auswahl: Optionen. */
  options?: CustomSelectOption[];
  /** Auswahl und Verknüpfung: mehrere Werte. */
  hasMany?: boolean;
  /** Verknüpfung: Slug des Inhaltstyps. */
  to?: string;
  /** Liste: Anzahl Einträge. */
  minRows?: number;
  maxRows?: number;
  /** Gruppe und Liste: Unterfelder. */
  fields?: CustomField[];
}

/** Eigene Seiten auf der Website (nur Inhaltstypen): Übersicht unter `/<path>`, Einträge unter `/<path>/<adresse>`. */
export interface CustomSite {
  /** Erster Teil der Adresse, z. B. `team`. */
  path: string;
  /** Textfeld mit der Adresse eines Eintrags (eindeutig, Pflicht). */
  slugField: string;
  /** Bild in Übersicht und Vorschau (optional). */
  imageField?: string;
  /** Kurztext in Übersicht und als Beschreibung für Suchmaschinen (optional). */
  summaryField?: string;
}

export interface CustomTypeDefinition {
  kind: "collection" | "global";
  /** Kennung in Kleinbuchstaben mit Bindestrichen, z. B. `team`. Wird Tabellenname und Pfad der Schnittstelle. */
  slug: string;
  labels: { singular: CustomLabel; plural: CustomLabel };
  /** Entwürfe neben dem veröffentlichten Stand. */
  drafts: boolean;
  fields: CustomField[];
  /** Feld-ID des Textfelds, das einen Eintrag benennt (nur Inhaltstypen). */
  titleField?: string;
  /** Feld-IDs weiterer Spalten der Liste in der Verwaltung. */
  columns?: string[];
  site?: CustomSite;
  /** Reihenfolge der Einträge auf der Website (Übersicht und Block «Einträge»). Standard: nach Titel. */
  sort?: CustomSort;
}

export interface DefinitionIssue {
  /** Z. B. `slug`, `labels.singular.de`, `fields.<id>.name`, `site.path`. */
  path: string;
  message: string;
}

/** Was beim Prüfen über das übrige Inhaltsmodell bekannt sein muss. */
export interface DefinitionContext {
  localization: LocalizationConfig | undefined;
  /** Slugs aller Inhaltstypen und Einzeleinträge aus dem Code (inkl. Module). */
  codeSlugs: ReadonlySet<string>;
  /** Slugs aller Inhaltstypen (Code und eigene), auf die Verknüpfungen zeigen dürfen. */
  collectionSlugs: ReadonlySet<string>;
  /** Übrige eigene Typen (ohne den geprüften). */
  others: readonly CustomTypeDefinition[];
  /** Bisheriger Stand des geprüften Typs (beim Ändern). */
  previous: CustomTypeDefinition | undefined;
  /** Belegte Slugs der Schnittstelle. */
  reservedSlugs: ReadonlySet<string>;
}

const SLUG_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const FIELD_NAME_PATTERN = /^[a-z][a-zA-Z0-9]*$/;
const FIELD_ID_PATTERN = /^[a-z0-9]{6,32}$/;
const OPTION_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;
const PATH_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** Systemspalten und Schlüssel der Schnittstelle. */
const RESERVED_NAMES = new Set(["id", "status", "createdAt", "updatedAt", "authorId", "deletedAt", "locale", "parentId", "position", "draft", "publishedAt", "singleton"]);
const MAX_FIELDS = 80;
const MAX_DEPTH = 3;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isInt = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value);
const isNum = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

const LABEL_LOCALE = /^[a-z]{2,3}(?:-[A-Z]{2})?$/;

function readLabel(value: unknown): CustomLabel | undefined {
  if (typeof value === "string") {
    return { de: value.trim() };
  }
  if (!isRecord(value) || typeof value.de !== "string") {
    return undefined;
  }
  const label: CustomLabel = { de: value.de.trim() };
  for (const [key, entry] of Object.entries(value)) {
    if (key !== "de" && LABEL_LOCALE.test(key) && typeof entry === "string" && entry.trim()) {
      label[key] = entry.trim();
    }
  }
  return label;
}

/** Alle Felder (auch in Gruppen und Listen), mit ihrer Tiefe. */
export function walkFields(fields: readonly CustomField[], visit: (field: CustomField, parents: readonly CustomField[]) => void, parents: readonly CustomField[] = []): void {
  for (const field of fields) {
    visit(field, parents);
    if (field.fields) {
      walkFields(field.fields, visit, [...parents, field]);
    }
  }
}

function fieldById(definition: CustomTypeDefinition): Map<string, { field: CustomField; parents: readonly CustomField[] }> {
  const result = new Map<string, { field: CustomField; parents: readonly CustomField[] }>();
  walkFields(definition.fields, (field, parents) => result.set(field.id, { field, parents }));
  return result;
}

/** Eingabe (z. B. aus der Schnittstelle) in eine Definition übernehmen und vollständig prüfen. */
export function parseDefinition(input: unknown, ctx: DefinitionContext): { definition: CustomTypeDefinition | undefined; issues: DefinitionIssue[] } {
  const issues: DefinitionIssue[] = [];
  if (!isRecord(input)) {
    issues.push({ path: "", message: "Ungültige Definition (erwartet: Objekt)" });
    return { definition: undefined, issues };
  }
  const kind = input.kind === "global" ? "global" : input.kind === "collection" ? "collection" : undefined;
  if (!kind) {
    issues.push({ path: "kind", message: "Art fehlt (Inhaltstyp oder Einzeleintrag)" });
  }
  const slug = typeof input.slug === "string" ? input.slug.trim() : "";
  const labelsInput = isRecord(input.labels) ? input.labels : {};
  const singular = readLabel(labelsInput.singular) ?? { de: "" };
  const plural = readLabel(labelsInput.plural) ?? (kind === "global" ? singular : { de: "" });
  const definition: CustomTypeDefinition = {
    kind: kind ?? "collection",
    slug,
    labels: { singular, plural },
    drafts: input.drafts !== false,
    fields: readFields(input.fields, "fields", issues, 1),
  };
  if (kind === "collection") {
    if (typeof input.titleField === "string" && input.titleField) {
      definition.titleField = input.titleField;
    }
    if (Array.isArray(input.columns)) {
      definition.columns = input.columns.filter((column): column is string => typeof column === "string");
    }
    if (isRecord(input.sort) && typeof input.sort.field === "string") {
      definition.sort = { field: input.sort.field, direction: input.sort.direction === "desc" ? "desc" : "asc" };
    }
    if (isRecord(input.site)) {
      const site: CustomSite = {
        path: typeof input.site.path === "string" ? input.site.path.trim().replace(/^\/+|\/+$/g, "") : "",
        slugField: typeof input.site.slugField === "string" ? input.site.slugField : "",
      };
      if (typeof input.site.imageField === "string" && input.site.imageField) {
        site.imageField = input.site.imageField;
      }
      if (typeof input.site.summaryField === "string" && input.site.summaryField) {
        site.summaryField = input.site.summaryField;
      }
      definition.site = site;
    }
  }
  checkDefinition(definition, ctx, issues);
  return { definition: issues.length === 0 ? definition : undefined, issues };
}

function readFields(input: unknown, path: string, issues: DefinitionIssue[], depth: number): CustomField[] {
  if (!Array.isArray(input)) {
    issues.push({ path, message: "Ungültige Felder (erwartet: Liste)" });
    return [];
  }
  const result: CustomField[] = [];
  input.forEach((raw: unknown, index) => {
    if (!isRecord(raw)) {
      issues.push({ path, message: "Ungültiges Feld (erwartet: Objekt)" });
      return;
    }
    const id = typeof raw.id === "string" && FIELD_ID_PATTERN.test(raw.id) ? raw.id : `ungueltig${String(index)}`;
    const where = `fields.${id}`;
    if (id !== raw.id) {
      issues.push({ path: where, message: "Ungültige Feld-ID" });
    }
    const type = (CUSTOM_FIELD_TYPES as readonly unknown[]).includes(raw.type) ? (raw.type as CustomFieldType) : undefined;
    if (!type) {
      issues.push({ path: `${where}.type`, message: "Unbekannter Feldtyp" });
      return;
    }
    const field: CustomField = {
      id,
      name: typeof raw.name === "string" ? raw.name.trim() : "",
      label: readLabel(raw.label) ?? { de: "" },
      type,
    };
    for (const flag of ["required", "localized", "unique", "index", "integer", "hasMany"] as const) {
      if (raw[flag] === true) {
        field[flag] = true;
      }
    }
    for (const limit of ["minLength", "maxLength", "min", "max", "minRows", "maxRows"] as const) {
      const value = raw[limit];
      if (value === undefined || value === null || value === "") {
        continue;
      }
      if (!isNum(value)) {
        issues.push({ path: `${where}.${limit}`, message: "Ungültiger Wert (erwartet: Zahl)" });
        continue;
      }
      field[limit] = value;
    }
    if (type === "date") {
      field.mode = raw.mode === "date" ? "date" : "datetime";
    }
    if (type === "select") {
      field.options = Array.isArray(raw.options)
        ? raw.options.flatMap((option: unknown): CustomSelectOption[] => {
            if (!isRecord(option) || typeof option.value !== "string") {
              return [];
            }
            return [{ value: option.value.trim(), label: readLabel(option.label) ?? { de: option.value.trim() } }];
          })
        : [];
    }
    if (type === "relationship" && typeof raw.to === "string") {
      field.to = raw.to;
    }
    if (type === "group" || type === "list") {
      if (depth >= MAX_DEPTH) {
        issues.push({ path: `${where}.fields`, message: `Gruppen und Listen lassen sich höchstens ${String(MAX_DEPTH)} Ebenen tief verschachteln` });
        field.fields = [];
      } else {
        field.fields = readFields(raw.fields, `${where}.fields`, issues, depth + 1);
      }
    }
    result.push(field);
  });
  return result;
}

function checkDefinition(definition: CustomTypeDefinition, ctx: DefinitionContext, issues: DefinitionIssue[]): void {
  const { previous } = ctx;
  const isCollection = definition.kind === "collection";
  if (previous && previous.kind !== definition.kind) {
    issues.push({ path: "kind", message: "Die Art lässt sich nach dem Anlegen nicht ändern" });
  }
  if (previous && previous.slug !== definition.slug) {
    issues.push({ path: "slug", message: "Die Kennung lässt sich nach dem Anlegen nicht ändern" });
  } else if (!previous) {
    if (!SLUG_PATTERN.test(definition.slug)) {
      issues.push({ path: "slug", message: "Kennung aus Kleinbuchstaben, Ziffern und Bindestrichen, z. B. «team» oder «faq-themen»" });
    } else if (definition.slug.length > 40) {
      issues.push({ path: "slug", message: "Höchstens 40 Zeichen" });
    } else if (ctx.reservedSlugs.has(definition.slug) || definition.slug.startsWith("einsdrei")) {
      issues.push({ path: "slug", message: "Diese Kennung ist für das System reserviert" });
    } else if (ctx.codeSlugs.has(definition.slug)) {
      issues.push({ path: "slug", message: "Diese Kennung hat schon ein Inhaltstyp aus dem Code" });
    } else if (ctx.others.some((other) => other.slug === definition.slug)) {
      issues.push({ path: "slug", message: "Diese Kennung ist schon vergeben" });
    }
  }
  if (!definition.labels.singular.de) {
    issues.push({ path: "labels.singular.de", message: "Pflichtfeld" });
  }
  if (isCollection && !definition.labels.plural.de) {
    issues.push({ path: "labels.plural.de", message: "Pflichtfeld" });
  }
  if (definition.fields.length === 0) {
    issues.push({ path: "fields", message: "Mindestens ein Feld anlegen" });
  }

  let count = 0;
  const ids = new Set<string>();
  const previousFields = previous ? fieldById(previous) : new Map<string, { field: CustomField; parents: readonly CustomField[] }>();
  const checkLevel = (fields: readonly CustomField[], insideList: boolean, insideLocalized: boolean) => {
    const names = new Set<string>();
    for (const field of fields) {
      count++;
      const where = `fields.${field.id}`;
      if (ids.has(field.id)) {
        issues.push({ path: where, message: "Feld-ID ist doppelt" });
      }
      ids.add(field.id);
      if (!FIELD_NAME_PATTERN.test(field.name)) {
        issues.push({ path: `${where}.name`, message: "Name in camelCase: Buchstaben und Ziffern, Beginn mit Kleinbuchstabe, z. B. «telefon» oder «startDatum»" });
      } else if (field.name.length > 40) {
        issues.push({ path: `${where}.name`, message: "Höchstens 40 Zeichen" });
      } else if (RESERVED_NAMES.has(field.name)) {
        issues.push({ path: `${where}.name`, message: `Der Name «${field.name}» ist für das System reserviert` });
      } else if (names.has(field.name)) {
        issues.push({ path: `${where}.name`, message: `Der Name «${field.name}» ist auf dieser Ebene doppelt` });
      }
      names.add(field.name);
      if (!field.label.de) {
        issues.push({ path: `${where}.label`, message: "Pflichtfeld" });
      }
      if (field.localized) {
        if (!ctx.localization) {
          issues.push({ path: `${where}.localized`, message: "Das Projekt hat keine weiteren Sprachen" });
        } else if (insideList) {
          issues.push({ path: `${where}.localized`, message: "In einer Liste nicht einzeln übersetzbar; die Liste selbst als übersetzbar markieren" });
        } else if (insideLocalized) {
          issues.push({ path: `${where}.localized`, message: "Die Gruppe ist schon übersetzbar" });
        }
      }
      checkField(field, where, insideList, issues, ctx);
      const before = previousFields.get(field.id)?.field;
      if (before) {
        if (before.type !== field.type) {
          issues.push({ path: `${where}.type`, message: "Der Feldtyp lässt sich nach dem Speichern nicht ändern; ein neues Feld anlegen" });
        }
        for (const fixed of ["hasMany", "to", "mode", "integer"] as const) {
          if ((before[fixed] ?? false) !== (field[fixed] ?? false)) {
            issues.push({ path: `${where}.${fixed}`, message: "Diese Einstellung lässt sich nach dem Speichern nicht ändern; ein neues Feld anlegen" });
          }
        }
        if (before.name !== field.name && (before.localized ?? false) !== (field.localized ?? false)) {
          issues.push({ path: `${where}.localized`, message: "Name und Übersetzbarkeit nicht gleichzeitig ändern; zuerst das eine speichern" });
        }
      }
      if (field.fields) {
        if (field.fields.length === 0) {
          issues.push({ path: `${where}.fields`, message: "Mindestens ein Unterfeld anlegen" });
        }
        checkLevel(field.fields, insideList || field.type === "list", insideLocalized || (field.type === "group" && field.localized === true));
      }
    }
  };
  checkLevel(definition.fields, false, false);
  if (count > MAX_FIELDS) {
    issues.push({ path: "fields", message: `Höchstens ${String(MAX_FIELDS)} Felder` });
  }
  // Ein Feld darf nicht in eine andere Gruppe oder Liste wandern (die Daten liegen dort in anderen Spalten).
  if (previous) {
    const now = fieldById(definition);
    for (const [id, before] of previousFields) {
      const after = now.get(id);
      if (after && before.parents.map((parent) => parent.id).join("/") !== after.parents.map((parent) => parent.id).join("/")) {
        issues.push({ path: `fields.${id}`, message: "Felder lassen sich nicht in eine andere Gruppe oder Liste verschieben" });
      }
    }
  }

  const top = new Map(definition.fields.map((field) => [field.id, field]));
  if (isCollection) {
    if (definition.titleField !== undefined && top.get(definition.titleField)?.type !== "text") {
      issues.push({ path: "titleField", message: "Titel: ein Textfeld auf oberster Ebene wählen" });
    }
    for (const column of definition.columns ?? []) {
      const field = top.get(column);
      if (!field || ["group", "list", "richText", "image"].includes(field.type)) {
        issues.push({ path: "columns", message: "Spalten: nur einfache Felder auf oberster Ebene" });
        break;
      }
    }
  }
  if (definition.sort && definition.sort.field !== "createdAt") {
    const field = top.get(definition.sort.field);
    if (!field || !["text", "number", "date", "checkbox", "select"].includes(field.type) || field.hasMany) {
      issues.push({ path: "sort", message: "Sortieren nach einem einfachen Feld auf oberster Ebene (Text, Zahl, Datum, Auswahl, Ja/Nein)" });
    }
  }
  if (definition.site) {
    const { site } = definition;
    if (!isCollection) {
      issues.push({ path: "site", message: "Eigene Seiten gibt es nur für Inhaltstypen" });
    }
    if (!PATH_PATTERN.test(site.path)) {
      issues.push({ path: "site.path", message: "Adresse aus Kleinbuchstaben, Ziffern und Bindestrichen, z. B. «team»" });
    } else if (ctx.others.some((other) => other.site?.path === site.path)) {
      issues.push({ path: "site.path", message: "Diese Adresse hat schon ein anderer Inhaltstyp" });
    }
    const slugField = top.get(site.slugField);
    if (slugField?.type !== "text" || !slugField.unique || !slugField.required || slugField.localized) {
      issues.push({ path: "site.slugField", message: "Adresse eines Eintrags: ein eindeutiges Pflicht-Textfeld (nicht übersetzbar) auf oberster Ebene" });
    }
    if (site.imageField !== undefined && top.get(site.imageField)?.type !== "image") {
      issues.push({ path: "site.imageField", message: "Bild: ein Bildfeld auf oberster Ebene wählen" });
    }
    if (site.summaryField !== undefined && !["text", "richText"].includes(top.get(site.summaryField)?.type ?? "")) {
      issues.push({ path: "site.summaryField", message: "Kurztext: ein Text- oder Rich-Text-Feld auf oberster Ebene wählen" });
    }
  }
}

function checkField(field: CustomField, where: string, insideList: boolean, issues: DefinitionIssue[], ctx: DefinitionContext): void {
  const range = (min: number | undefined, max: number | undefined, path: string) => {
    if (min !== undefined && max !== undefined && min > max) {
      issues.push({ path: `${where}.${path}`, message: "Das Minimum ist grösser als das Maximum" });
    }
  };
  switch (field.type) {
    case "text":
      range(field.minLength, field.maxLength, "maxLength");
      for (const limit of [field.minLength, field.maxLength]) {
        if (limit !== undefined && (!isInt(limit) || limit < 0)) {
          issues.push({ path: `${where}.maxLength`, message: "Ungültiger Wert (erwartet: ganze Zahl)" });
        }
      }
      if (field.unique && insideList) {
        issues.push({ path: `${where}.unique`, message: "In einer Liste nicht eindeutig möglich" });
      }
      return;
    case "number":
      range(field.min, field.max, "max");
      if (field.integer && [field.min, field.max].some((value) => value !== undefined && !isInt(value))) {
        issues.push({ path: `${where}.min`, message: "Ungültiger Wert (erwartet: ganze Zahl)" });
      }
      return;
    case "select": {
      const options = field.options ?? [];
      if (options.length === 0) {
        issues.push({ path: `${where}.options`, message: "Mindestens eine Option anlegen" });
      }
      const values = new Set<string>();
      for (const option of options) {
        if (!OPTION_PATTERN.test(option.value)) {
          issues.push({ path: `${where}.options`, message: `Wert «${option.value}»: Kleinbuchstaben, Ziffern, Bindestrich oder Unterstrich` });
        } else if (values.has(option.value)) {
          issues.push({ path: `${where}.options`, message: `Wert «${option.value}» ist doppelt` });
        }
        if (!option.label.de) {
          issues.push({ path: `${where}.options`, message: "Jede Option braucht eine Beschriftung" });
        }
        values.add(option.value);
      }
      return;
    }
    case "relationship":
      if (!field.to || !ctx.collectionSlugs.has(field.to)) {
        issues.push({ path: `${where}.to`, message: "Inhaltstyp für die Verknüpfung wählen" });
      }
      return;
    case "list":
      range(field.minRows, field.maxRows, "maxRows");
      return;
    case "group":
      if (field.required) {
        issues.push({ path: `${where}.required`, message: "Gruppen sind nie Pflicht; die einzelnen Felder markieren" });
      }
      return;
    default:
      return;
  }
}

// ---------------------------------------------------------------------------------------------
// Umwandlung in die Konfiguration
// ---------------------------------------------------------------------------------------------

function compact<T extends Record<string, unknown>>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined && entry !== false)) as T;
}

function toField(field: CustomField): Field {
  const base = { label: field.label, required: field.required, localized: field.localized };
  switch (field.type) {
    case "text":
      return compact({ ...base, type: "text", unique: field.unique, index: field.index, minLength: field.minLength, maxLength: field.maxLength }) as Field;
    case "richText":
      return compact({ ...base, type: "richText" }) as Field;
    case "number":
      return compact({ ...base, type: "number", integer: field.integer, min: field.min, max: field.max, index: field.index }) as Field;
    case "date":
      return compact({ ...base, type: "date", mode: field.mode ?? "datetime", index: field.index }) as Field;
    case "select":
      return compact({ ...base, type: "select", options: (field.options ?? []).map((option) => ({ value: option.value, label: option.label })), hasMany: field.hasMany, index: field.index }) as Field;
    case "checkbox":
      return compact({ label: field.label, localized: field.localized, type: "checkbox" }) as Field;
    case "relationship":
      return compact({ ...base, type: "relationship", to: field.to ?? "", hasMany: field.hasMany }) as Field;
    case "image":
      return compact({ ...base, type: "image" }) as Field;
    case "group":
      return compact({ label: field.label, localized: field.localized, type: "group", fields: toFields(field.fields ?? []) }) as Field;
    case "list":
      return compact({ ...base, type: "list", fields: toFields(field.fields ?? []), minRows: field.minRows ?? (field.required ? 1 : undefined), maxRows: field.maxRows }) as Field;
  }
}

export function toFields(fields: readonly CustomField[]): Fields {
  return Object.fromEntries(fields.map((field) => [field.name, toField(field)]));
}

export interface CustomEntityOptions {
  /** Adresse auf der Website aus Pfad (`/team/anna`) und Sprache, z. B. mit Sprachpräfix. */
  url: (path: string, locale: string | undefined) => string;
}

/** Name eines Felds auf oberster Ebene aus seiner ID. */
export function topFieldName(definition: CustomTypeDefinition, id: string | undefined): string | undefined {
  return id === undefined ? undefined : definition.fields.find((field) => field.id === id)?.name;
}

/** Definition → Konfiguration, wie sie Projekte im Code schreiben. */
export function toEntityConfig(definition: CustomTypeDefinition, options: CustomEntityOptions): CollectionConfig | GlobalConfig {
  const fields = toFields(definition.fields);
  if (definition.kind === "global") {
    return { kind: "global", slug: definition.slug, label: definition.labels.singular, drafts: definition.drafts, fields };
  }
  const titleField = topFieldName(definition, definition.titleField);
  const columns = (definition.columns ?? []).flatMap((id) => topFieldName(definition, id) ?? []);
  const site = definition.site;
  const slugName = site ? topFieldName(definition, site.slugField) : undefined;
  const collection: CollectionConfig = {
    kind: "collection",
    slug: definition.slug,
    labels: definition.labels,
    drafts: definition.drafts,
    fields,
    admin: compact({ titleField, columns: columns.length > 0 ? columns : undefined }) as CollectionConfig["admin"] & object,
    ...(site && slugName
      ? {
          url: (doc: Readonly<Record<string, unknown>>, { locale }: { readonly locale: string | undefined }) => {
            const value = doc[slugName];
            return typeof value === "string" && value ? options.url(`/${site.path}/${value}`, locale) : null;
          },
        }
      : {}),
  };
  return collection;
}

// ---------------------------------------------------------------------------------------------
// Umbenennungen und Beschreibung der Änderungen
// ---------------------------------------------------------------------------------------------

interface StoragePlace {
  /** Tabelle und Spalte eines einfachen Felds. */
  table?: string;
  column?: string;
  /** Eigene Tabelle (Liste, Mehrfachverknüpfung). */
  ownTable?: string;
}

function collectPlaces(fields: readonly CustomField[], nodes: readonly StorageNode[], plan: TablePlan, table: string, out: Map<string, StoragePlace>): void {
  fields.forEach((field, index) => {
    const node = nodes[index];
    if (!node) {
      return;
    }
    switch (node.kind) {
      case "column":
        out.set(field.id, { table: node.localized ? (plan.localesTable ?? table) : table, column: node.column });
        return;
      case "group":
        out.set(field.id, {});
        collectPlaces(field.fields ?? [], node.children, plan, table, out);
        return;
      case "list":
        out.set(field.id, { ownTable: node.table.table });
        collectPlaces(field.fields ?? [], node.table.nodes, node.table, node.table.table, out);
        return;
      case "relationMany":
        out.set(field.id, { ownTable: node.table });
        return;
    }
  });
}

/** Umbenennungen für den Modellvergleich aus den Feld-IDs (bisheriger und neuer Stand). */
export function renameHints(
  previous: CustomTypeDefinition,
  next: CustomTypeDefinition,
  previousPlan: TablePlan,
  nextPlan: TablePlan,
): { tables: Record<string, string>; columns: Record<string, string> } {
  const before = new Map<string, StoragePlace>();
  const after = new Map<string, StoragePlace>();
  collectPlaces(previous.fields, previousPlan.nodes, previousPlan, previousPlan.table, before);
  collectPlaces(next.fields, nextPlan.nodes, nextPlan, nextPlan.table, after);
  const tables: Record<string, string> = {};
  for (const [id, place] of before) {
    const target = after.get(id);
    if (place.ownTable && target?.ownTable && place.ownTable !== target.ownTable) {
      tables[place.ownTable] = target.ownTable;
    }
  }
  const mapTable = (name: string): string => {
    // Tabellen in umbenannten Listen folgen ihrer Liste (gleiche Endung).
    for (const [from, to] of Object.entries(tables)) {
      if (name === from) {
        return to;
      }
      if (name.startsWith(`${from}_`)) {
        return `${to}${name.slice(from.length)}`;
      }
    }
    return name;
  };
  const columns: Record<string, string> = {};
  for (const [id, place] of before) {
    const target = after.get(id);
    if (place.column && place.table && target?.column && target.table === mapTable(place.table) && target.column !== place.column) {
      columns[`${target.table}.${place.column}`] = target.column;
    }
  }
  return { tables, columns };
}

export type SchemaChange =
  | { kind: "createType" }
  | { kind: "deleteType" }
  | { kind: "labels" }
  | { kind: "settings" }
  | { kind: "site" }
  | { kind: "addField"; field: CustomLabel[] }
  | { kind: "removeField"; field: CustomLabel[] }
  | { kind: "renameField"; field: CustomLabel[]; from: string; to: string }
  | { kind: "localize"; field: CustomLabel[] }
  | { kind: "unlocalize"; field: CustomLabel[] }
  | { kind: "required"; field: CustomLabel[]; required: boolean }
  | { kind: "unique"; field: CustomLabel[] }
  | { kind: "removeOptions"; field: CustomLabel[]; values: string[] }
  | { kind: "fieldSettings"; field: CustomLabel[] };

/** JSON mit sortierten Schlüsseln: Postgres speichert JSONB-Schlüssel in eigener Reihenfolge. */
function stable(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stable).join(",")}]`;
  }
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .filter((key) => (value as Record<string, unknown>)[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}:${stable((value as Record<string, unknown>)[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

/** Verständliche Liste der Änderungen (für die Vorschau in der Verwaltung und das Protokoll). */
export function describeChanges(previous: CustomTypeDefinition | undefined, next: CustomTypeDefinition | undefined): SchemaChange[] {
  if (!previous) {
    return next ? [{ kind: "createType" }] : [];
  }
  if (!next) {
    return [{ kind: "deleteType" }];
  }
  const changes: SchemaChange[] = [];
  const label = (entry: { field: CustomField; parents: readonly CustomField[] }) => [...entry.parents.map((parent) => parent.label), entry.field.label];
  if (stable(previous.labels) !== stable(next.labels)) {
    changes.push({ kind: "labels" });
  }
  if (previous.drafts !== next.drafts || previous.titleField !== next.titleField || stable(previous.columns ?? []) !== stable(next.columns ?? []) || stable(previous.sort ?? null) !== stable(next.sort ?? null)) {
    changes.push({ kind: "settings" });
  }
  if (stable(previous.site ?? null) !== stable(next.site ?? null)) {
    changes.push({ kind: "site" });
  }
  const before = fieldById(previous);
  const after = fieldById(next);
  for (const [id, entry] of after) {
    const old = before.get(id);
    if (!old) {
      changes.push({ kind: "addField", field: label(entry) });
      continue;
    }
    const a = old.field;
    const b = entry.field;
    if (a.name !== b.name) {
      changes.push({ kind: "renameField", field: label(entry), from: a.name, to: b.name });
    }
    if ((a.localized ?? false) !== (b.localized ?? false)) {
      changes.push({ kind: b.localized ? "localize" : "unlocalize", field: label(entry) });
    }
    if ((a.required ?? false) !== (b.required ?? false)) {
      changes.push({ kind: "required", field: label(entry), required: b.required === true });
    }
    if (!a.unique && b.unique) {
      changes.push({ kind: "unique", field: label(entry) });
    }
    const removed = (a.options ?? []).map((option) => option.value).filter((value) => !(b.options ?? []).some((option) => option.value === value));
    if (removed.length > 0) {
      changes.push({ kind: "removeOptions", field: label(entry), values: removed });
    }
    const settings = (field: CustomField) =>
      stable({ l: field.label, o: field.options?.map((option) => option.label), i: field.index, n: [field.minLength, field.maxLength, field.min, field.max, field.minRows, field.maxRows], u: field.unique });
    if (settings(a) !== settings(b) && a.name === b.name) {
      changes.push({ kind: "fieldSettings", field: label(entry) });
    }
  }
  for (const [id, entry] of before) {
    if (!after.has(id)) {
      changes.push({ kind: "removeField", field: label(entry) });
    }
  }
  return changes;
}
