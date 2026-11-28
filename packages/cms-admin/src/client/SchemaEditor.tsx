"use client";

import type { CustomField, CustomFieldType, CustomLabel, CustomTypeDefinition, SchemaPlan } from "@einsdrei/cms";
import {
  AlignLeft,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Group,
  Hash,
  ImageIcon,
  Link2,
  List,
  ListChecks,
  Plus,
  Settings2,
  SquareCheckBig,
  Trash2,
  Type,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { AdminI18n, AdminMessageKey } from "../i18n.js";
import { apiRequest, type FieldIssue } from "./api.js";
import { ConfirmDialog } from "./ConfirmDialog.js";
import { useAdminI18n } from "./i18n.js";
import { changeText } from "../schema-text.js";

export interface SchemaEditorProps {
  apiPath: string;
  basePath: string;
  initial: CustomTypeDefinition;
  isNew: boolean;
  /** Stand beim Laden (Konflikterkennung). */
  updatedAt: string | null;
  /** Das Projekt hat weitere Sprachen (Felder lassen sich übersetzbar machen). */
  localized: boolean;
  /** Mögliche Ziele für Verknüpfungen. */
  collections: { slug: string; label: string }[];
  /** Weitere Sprachen der Website (ohne Deutsch und Englisch) für Beschriftungen, die Besucher sehen. */
  siteLocales: { code: string; label: string }[];
  /** Anzahl Einträge (für den Löschdialog). */
  entryCount: number | null;
  /** Link zu den Einträgen (nach dem Speichern). */
  contentHref: string | null;
}

const TYPE_ICONS: Record<CustomFieldType, LucideIcon> = {
  text: Type,
  richText: AlignLeft,
  number: Hash,
  date: CalendarDays,
  select: ListChecks,
  checkbox: SquareCheckBig,
  relationship: Link2,
  image: ImageIcon,
  group: Group,
  list: List,
};

const FIELD_TYPES = Object.keys(TYPE_ICONS) as CustomFieldType[];

/** Kennung aus einer Bezeichnung: «Über uns» → «ueber-uns». */
export function toSlug(text: string): string {
  return text
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/^[0-9-]+/, "")
    .slice(0, 40)
    .replace(/-+$/, "");
}

/** Feldname aus einer Beschriftung: «Über mich» → «ueberMich». */
export function toCamel(text: string): string {
  const parts = toSlug(text).split("-").filter(Boolean);
  return parts.map((part, index) => (index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1))).join("").slice(0, 40);
}

function newId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(36).padStart(2, "0")).join("").slice(0, 12);
}

function mapFields(fields: readonly CustomField[], visit: (field: CustomField) => CustomField | null): CustomField[] {
  return fields.flatMap((field) => {
    const next = visit(field);
    if (!next) {
      return [];
    }
    return [next.fields ? { ...next, fields: mapFields(next.fields, visit) } : next];
  });
}

function findField(fields: readonly CustomField[], id: string): CustomField | undefined {
  for (const field of fields) {
    if (field.id === id) {
      return field;
    }
    const inner = field.fields ? findField(field.fields, id) : undefined;
    if (inner) {
      return inner;
    }
  }
  return undefined;
}

function allIds(fields: readonly CustomField[]): string[] {
  return fields.flatMap((field) => [field.id, ...allIds(field.fields ?? [])]);
}

/** Element-ID eines Fehlers: `fields.<id>.name` → `ct-<id>-name`. */
function targetId(path: string): string {
  const parts = path.split(".");
  if (parts[0] === "fields" && parts[1]) {
    return `ct-${parts[1]}-${parts[2] ?? "toggle"}`;
  }
  return `ct-${parts.join("-") || "general"}`;
}

const PROPERTY_KEYS: Partial<Record<string, AdminMessageKey>> = {
  name: "schema.field.name",
  label: "schema.field.labelDe",
  type: "schema.field.type",
  options: "schema.field.options",
  to: "schema.field.to",
  localized: "schema.field.localized",
  required: "schema.field.required",
  unique: "schema.field.unique",
  maxLength: "schema.field.maxLength",
  min: "schema.field.min",
  max: "schema.field.max",
  maxRows: "schema.field.maxRows",
  fields: "schema.field.subfields",
  hasMany: "schema.field.hasMany",
};

const PATH_KEYS: Partial<Record<string, AdminMessageKey>> = {
  slug: "schema.slug",
  "labels.singular.de": "schema.singularDe",
  "labels.plural.de": "schema.pluralDe",
  fields: "schema.fields",
  titleField: "schema.titleField",
  columns: "schema.columns",
  site: "schema.site",
  "site.path": "schema.sitePath",
  "site.slugField": "schema.siteSlugField",
  "site.imageField": "schema.siteImage",
  "site.summaryField": "schema.siteSummary",
};

function issueLabel(path: string, definition: CustomTypeDefinition, i18n: AdminI18n): string {
  const parts = path.split(".");
  if (parts[0] === "fields" && parts[1]) {
    const field = findField(definition.fields, parts[1]);
    const name = field ? i18n.label(field.label) || field.name || i18n.t("schema.unnamedField") : i18n.t("schema.fields");
    const key = parts[2] ? PROPERTY_KEYS[parts[2]] : undefined;
    return key ? `${name} – ${i18n.t(key)}` : name;
  }
  const key = PATH_KEYS[path];
  return key ? i18n.t(key) : i18n.t("schema.general");
}

/** Änderung an einem Feld; `undefined` entfernt eine Einstellung. */
type FieldPatch = { [K in keyof CustomField]?: CustomField[K] | undefined };

interface EditorContext {
  i18n: AdminI18n;
  issues: readonly FieldIssue[];
  localized: boolean;
  siteLocales: { code: string; label: string }[];
  collections: { slug: string; label: string }[];
  /** Felder, die schon gespeichert sind (Typ und manche Einstellungen bleiben fest). */
  savedIds: ReadonlySet<string>;
  open: ReadonlySet<string>;
  toggle: (id: string) => void;
  update: (id: string, patch: FieldPatch) => void;
  remove: (id: string) => void;
  move: (id: string, direction: -1 | 1) => void;
  add: (parent: string | null) => void;
}

function issueOf(issues: readonly FieldIssue[], path: string): string | undefined {
  const found = issues.filter((issue) => issue.path === path);
  return found.length > 0 ? found.map((issue) => issue.message).join(" ") : undefined;
}

function Described({ id, hint, error }: { id: string; hint?: string | undefined; error?: string | undefined }) {
  return (
    <>
      {hint ? (
        <p className="ed-hint" id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p className="ed-error" id={`${id}-error`}>
          {error}
        </p>
      ) : null}
    </>
  );
}

function describedBy(id: string, hint: string | undefined, error: string | undefined): string | undefined {
  return [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;
}

function Input(props: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  optional?: boolean;
  hint?: string | undefined;
  error?: string | undefined;
  readOnly?: boolean;
  type?: "text" | "number";
  narrow?: boolean;
  lang?: string;
  prefix?: string;
}) {
  const { t } = useAdminI18n();
  const { id, label, value, onChange, optional, hint, error, readOnly, type = "text", narrow, lang, prefix } = props;
  const input = (
    <input
      id={id}
      className={`ed-input${type === "number" ? " ed-input--number" : ""}`}
      type={type}
      inputMode={type === "number" ? "decimal" : undefined}
      value={value}
      readOnly={readOnly}
      lang={lang}
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy(id, hint, error)}
      onChange={(event) => {
        onChange(event.target.value);
      }}
    />
  );
  return (
    <div className={`ed-field${narrow ? " ed-field--narrow" : ""}`}>
      <label className="ed-label" htmlFor={id}>
        {label}
        {optional ? <span className="ed-label__suffix">{t("common.optional")}</span> : null}
      </label>
      {prefix ? (
        <div className="ed-input-prefix">
          <span aria-hidden>{prefix}</span>
          {input}
        </div>
      ) : (
        input
      )}
      <Described id={id} hint={hint} error={error} />
    </div>
  );
}

function Check({ id, label, checked, onChange, hint, error, disabled }: { id: string; label: string; checked: boolean; onChange: (value: boolean) => void; hint?: string | undefined; error?: string | undefined; disabled?: boolean }) {
  return (
    <div className="ed-field">
      <label className="ed-checkbox" htmlFor={id}>
        <input
          id={id}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, hint, error)}
          onChange={(event) => {
            onChange(event.target.checked);
          }}
        />
        {label}
      </label>
      <Described id={id} hint={hint} error={error} />
    </div>
  );
}

function Select({ id, label, value, options, onChange, optional, hint, error, disabled }: { id: string; label: string; value: string; options: { value: string; label: string }[]; onChange: (value: string) => void; optional?: boolean; hint?: string | undefined; error?: string | undefined; disabled?: boolean }) {
  const { t } = useAdminI18n();
  return (
    <div className="ed-field ed-field--narrow">
      <label className="ed-label" htmlFor={id}>
        {label}
        {optional ? <span className="ed-label__suffix">{t("common.optional")}</span> : null}
      </label>
      <select
        id={id}
        className="ed-input ed-select"
        value={value}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <Described id={id} hint={hint} error={error} />
    </div>
  );
}

/** Beschriftung mit Wert für eine Sprache (leer entfernt die Sprache; Deutsch bleibt immer). */
function withLabel(label: CustomLabel, code: string, value: string): CustomLabel {
  const next: CustomLabel = { ...label };
  if (code === "de") {
    next.de = value;
  } else if (value) {
    next[code] = value;
  } else {
    // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- Sprache ohne Text entfernen
    delete next[code];
  }
  return next;
}

const numberValue = (value: number | undefined) => (value === undefined ? "" : String(value));
const parseNumber = (value: string): number | undefined => {
  if (value.trim() === "") {
    return undefined;
  }
  const parsed = Number(value.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : undefined;
};

function OptionsEditor({ field, ctx }: { field: CustomField; ctx: EditorContext }) {
  const { t } = ctx.i18n;
  const options = field.options ?? [];
  const error = issueOf(ctx.issues, `fields.${field.id}.options`);
  const set = (next: CustomField["options"]) => {
    ctx.update(field.id, { options: next ?? [] });
  };
  return (
    <fieldset className="ed-fieldset" id={`ct-${field.id}-options`} tabIndex={-1} aria-describedby={error ? `ct-${field.id}-options-error` : undefined}>
      <legend className="ed-label">{t("schema.field.options")}</legend>
      {options.length > 0 ? (
        <table className="ed-table ed-table--compact">
          <thead>
            <tr>
              <th scope="col">{t("schema.option.labelDe")}</th>
              <th scope="col">{t("schema.option.labelEn")}</th>
              {ctx.siteLocales.map((locale) => (
                <th scope="col" key={locale.code}>
                  {t("schema.labelIn", { language: locale.label })}
                </th>
              ))}
              <th scope="col">{t("schema.option.value")}</th>
              <th scope="col">
                <span className="ed-sr-only">{t("schema.actions")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {options.map((option, index) => {
              const rowLabel = option.label.de || t("schema.option.number", { n: index + 1 });
              return (
                <tr key={index}>
                  <td>
                    <input
                      className="ed-input"
                      aria-label={t("schema.option.labelDeOf", { n: index + 1 })}
                      value={option.label.de}
                      onChange={(event) => {
                        const de = event.target.value;
                        const previousAuto = toSlug(option.label.de);
                        set(options.map((entry, i) => (i === index ? { label: { ...entry.label, de }, value: !entry.value || entry.value === previousAuto ? toSlug(de) : entry.value } : entry)));
                      }}
                    />
                  </td>
                  <td>
                    <input
                      className="ed-input"
                      lang="en"
                      aria-label={t("schema.option.labelEnOf", { n: index + 1 })}
                      value={option.label.en ?? ""}
                      onChange={(event) => {
                        const en = event.target.value;
                        set(options.map((entry, i) => (i === index ? { ...entry, label: en ? { de: entry.label.de, en } : { de: entry.label.de } } : entry)));
                      }}
                    />
                  </td>
                  {ctx.siteLocales.map((locale) => (
                    <td key={locale.code}>
                      <input
                        className="ed-input"
                        lang={locale.code}
                        aria-label={t("schema.option.labelInOf", { language: locale.label, n: index + 1 })}
                        value={option.label[locale.code] ?? ""}
                        onChange={(event) => {
                          const value = event.target.value;
                          set(options.map((entry, i) => (i === index ? { ...entry, label: withLabel(entry.label, locale.code, value) } : entry)));
                        }}
                      />
                    </td>
                  ))}
                  <td>
                    <input
                      className="ed-input"
                      aria-label={t("schema.option.valueOf", { n: index + 1 })}
                      value={option.value}
                      onChange={(event) => {
                        set(options.map((entry, i) => (i === index ? { ...entry, value: event.target.value } : entry)));
                      }}
                    />
                  </td>
                  <td className="ed-cell-actions">
                    <button
                      type="button"
                      className="ed-icon-button"
                      aria-label={t("schema.option.remove", { option: rowLabel })}
                      onClick={() => {
                        set(options.filter((_, i) => i !== index));
                      }}
                    >
                      <Trash2 className="ed-icon" aria-hidden />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : null}
      <p className="ed-hint">{t("schema.option.hint")}</p>
      {error ? (
        <p className="ed-error" id={`ct-${field.id}-options-error`}>
          {error}
        </p>
      ) : null}
      <div>
        <button
          type="button"
          className="ed-button"
          onClick={() => {
            set([...options, { value: "", label: { de: "" } }]);
          }}
        >
          <Plus className="ed-icon" aria-hidden />
          {t("schema.option.add")}
        </button>
      </div>
    </fieldset>
  );
}

function FieldSettings({ field, ctx, insideList }: { field: CustomField; ctx: EditorContext; insideList: boolean }) {
  const { t } = ctx.i18n;
  const saved = ctx.savedIds.has(field.id);
  const issue = (property: string) => issueOf(ctx.issues, `fields.${field.id}.${property}`);
  const id = (property: string) => `ct-${field.id}-${property}`;
  const update = (patch: FieldPatch) => {
    ctx.update(field.id, patch);
  };
  const fixedHint = saved ? t("schema.field.fixedAfterSave") : undefined;
  return (
    <div className="ed-fieldcard__body">
      <div className="ed-grid-2">
        <Input
          id={id("label")}
          label={t("schema.field.labelDe")}
          value={field.label.de}
          error={issue("label")}
          onChange={(de) => {
            update({ label: withLabel(field.label, "de", de) });
          }}
        />
        <Input
          id={id("labelEn")}
          label={t("schema.field.labelEn")}
          optional
          lang="en"
          value={field.label.en ?? ""}
          onChange={(en) => {
            update({ label: withLabel(field.label, "en", en) });
          }}
        />
        {ctx.siteLocales.map((locale) => (
          <Input
            key={locale.code}
            id={id(`label-${locale.code}`)}
            label={t("schema.labelIn", { language: locale.label })}
            optional
            lang={locale.code}
            value={field.label[locale.code] ?? ""}
            onChange={(value) => {
              update({ label: withLabel(field.label, locale.code, value) });
            }}
          />
        ))}
      </div>
      <Input id={id("name")} label={t("schema.field.name")} value={field.name} hint={t("schema.field.nameHint")} error={issue("name")} narrow onChange={(name) => { update({ name }); }} />
      <div className="ed-check-row">
        {field.type !== "group" && field.type !== "checkbox" ? (
          <Check id={id("required")} label={t("schema.field.required")} checked={field.required === true} error={issue("required")} onChange={(required) => { update({ required }); }} />
        ) : null}
        {ctx.localized && !insideList ? (
          <Check
            id={id("localized")}
            label={t("schema.field.localized")}
            checked={field.localized === true}
            hint={t("schema.field.localizedHint")}
            error={issue("localized")}
            onChange={(localized) => {
              update({ localized });
            }}
          />
        ) : null}
      </div>

      {field.type === "text" ? (
        <>
          <div className="ed-check-row">
            {!insideList ? (
              <Check id={id("unique")} label={t("schema.field.unique")} checked={field.unique === true} hint={t("schema.field.uniqueHint")} error={issue("unique")} onChange={(unique) => { update({ unique }); }} />
            ) : null}
            <Check id={id("index")} label={t("schema.field.index")} checked={field.index === true} hint={t("schema.field.indexHint")} onChange={(index) => { update({ index }); }} />
          </div>
          <div className="ed-grid-2">
            <Input id={id("minLength")} type="number" narrow optional label={t("schema.field.minLength")} value={numberValue(field.minLength)} onChange={(value) => { update({ minLength: parseNumber(value) }); }} />
            <Input id={id("maxLength")} type="number" narrow optional label={t("schema.field.maxLength")} value={numberValue(field.maxLength)} error={issue("maxLength")} onChange={(value) => { update({ maxLength: parseNumber(value) }); }} />
          </div>
        </>
      ) : null}

      {field.type === "number" ? (
        <>
          <div className="ed-check-row">
            <Check id={id("integer")} label={t("schema.field.integer")} checked={field.integer === true} disabled={saved} hint={fixedHint} error={issue("integer")} onChange={(integer) => { update({ integer }); }} />
            <Check id={id("index")} label={t("schema.field.index")} checked={field.index === true} hint={t("schema.field.indexHint")} onChange={(index) => { update({ index }); }} />
          </div>
          <div className="ed-grid-2">
            <Input id={id("min")} type="number" narrow optional label={t("schema.field.min")} value={numberValue(field.min)} error={issue("min")} onChange={(value) => { update({ min: parseNumber(value) }); }} />
            <Input id={id("max")} type="number" narrow optional label={t("schema.field.max")} value={numberValue(field.max)} error={issue("max")} onChange={(value) => { update({ max: parseNumber(value) }); }} />
          </div>
        </>
      ) : null}

      {field.type === "date" ? (
        <Select
          id={id("mode")}
          label={t("schema.field.mode")}
          value={field.mode ?? "datetime"}
          disabled={saved}
          hint={fixedHint}
          error={issue("mode")}
          options={[
            { value: "date", label: t("schema.field.modeDate") },
            { value: "datetime", label: t("schema.field.modeDateTime") },
          ]}
          onChange={(mode) => {
            update({ mode: mode === "date" ? "date" : "datetime" });
          }}
        />
      ) : null}

      {field.type === "select" ? (
        <>
          <OptionsEditor field={field} ctx={ctx} />
          <Check id={id("hasMany")} label={t("schema.field.hasManySelect")} checked={field.hasMany === true} disabled={saved} hint={fixedHint} error={issue("hasMany")} onChange={(hasMany) => { update({ hasMany }); }} />
        </>
      ) : null}

      {field.type === "relationship" ? (
        <>
          <Select
            id={id("to")}
            label={t("schema.field.to")}
            value={field.to ?? ""}
            disabled={saved}
            hint={fixedHint}
            error={issue("to")}
            options={[{ value: "", label: t("schema.field.toChoose") }, ...ctx.collections.map((collection) => ({ value: collection.slug, label: collection.label }))]}
            onChange={(to) => {
              update({ to });
            }}
          />
          <Check id={id("hasMany")} label={t("schema.field.hasManyRelation")} checked={field.hasMany === true} disabled={saved} hint={fixedHint} error={issue("hasMany")} onChange={(hasMany) => { update({ hasMany }); }} />
        </>
      ) : null}

      {field.type === "list" ? (
        <div className="ed-grid-2">
          <Input id={id("minRows")} type="number" narrow optional label={t("schema.field.minRows")} value={numberValue(field.minRows)} onChange={(value) => { update({ minRows: parseNumber(value) }); }} />
          <Input id={id("maxRows")} type="number" narrow optional label={t("schema.field.maxRows")} value={numberValue(field.maxRows)} error={issue("maxRows")} onChange={(value) => { update({ maxRows: parseNumber(value) }); }} />
        </div>
      ) : null}

      {field.type === "group" || field.type === "list" ? (
        <div className="ed-subfields" id={id("fields")} tabIndex={-1}>
          <h4 className="ed-label">{t("schema.field.subfields")}</h4>
          <FieldCards fields={field.fields ?? []} parent={field.id} ctx={ctx} insideList={insideList || field.type === "list"} />
          {issue("fields") ? <p className="ed-error">{issue("fields")}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

function FieldCards({ fields, parent, ctx, insideList }: { fields: readonly CustomField[]; parent: string | null; ctx: EditorContext; insideList: boolean }) {
  const { t, label } = ctx.i18n;
  return (
    <>
      {fields.length > 0 ? (
        <ol className="ed-fieldcards">
          {fields.map((field, index) => {
            const Icon = TYPE_ICONS[field.type];
            const open = ctx.open.has(field.id);
            const name = label(field.label) || t("schema.unnamedField");
            const hasIssue = ctx.issues.some((issue) => issue.path.startsWith(`fields.${field.id}`));
            const flags = [
              field.required ? t("schema.flag.required") : null,
              field.localized ? t("schema.flag.localized") : null,
              field.unique ? t("schema.flag.unique") : null,
              field.hasMany ? t("schema.flag.many") : null,
            ].filter(Boolean);
            return (
              <li key={field.id} className={`ed-fieldcard${hasIssue ? " ed-fieldcard--invalid" : ""}`}>
                <div className="ed-fieldcard__head">
                  <Icon className="ed-icon ed-fieldcard__icon" aria-hidden />
                  <button
                    type="button"
                    className="ed-fieldcard__toggle"
                    id={`ct-${field.id}-toggle`}
                    aria-expanded={open}
                    aria-controls={`ct-${field.id}-body`}
                    onClick={() => {
                      ctx.toggle(field.id);
                    }}
                  >
                    <span className="ed-fieldcard__title">{name}</span>
                    <span className="ed-fieldcard__meta">
                      {t(`schema.type.${field.type}`)}
                      {field.name ? ` · ${field.name}` : ""}
                      {flags.length > 0 ? ` · ${flags.join(", ")}` : ""}
                    </span>
                    {hasIssue ? <span className="ed-sr-only">{`, ${t("schema.hasIssues")}`}</span> : null}
                  </button>
                  <div className="ed-fieldcard__actions">
                    <button type="button" className="ed-icon-button" aria-label={t("schema.moveUp", { field: name })} disabled={index === 0} onClick={() => { ctx.move(field.id, -1); }}>
                      <ChevronUp className="ed-icon" aria-hidden />
                    </button>
                    <button type="button" className="ed-icon-button" aria-label={t("schema.moveDown", { field: name })} disabled={index === fields.length - 1} onClick={() => { ctx.move(field.id, 1); }}>
                      <ChevronDown className="ed-icon" aria-hidden />
                    </button>
                    <button type="button" className="ed-icon-button" aria-label={t(open ? "schema.closeSettings" : "schema.openSettings", { field: name })} aria-expanded={open} aria-controls={`ct-${field.id}-body`} onClick={() => { ctx.toggle(field.id); }}>
                      <Settings2 className="ed-icon" aria-hidden />
                    </button>
                    <button type="button" className="ed-icon-button" aria-label={t("schema.removeField", { field: name })} onClick={() => { ctx.remove(field.id); }}>
                      <Trash2 className="ed-icon" aria-hidden />
                    </button>
                  </div>
                </div>
                <div id={`ct-${field.id}-body`} hidden={!open}>
                  {open ? <FieldSettings field={field} ctx={ctx} insideList={insideList} /> : null}
                </div>
              </li>
            );
          })}
        </ol>
      ) : null}
      <div>
        <button
          type="button"
          className="ed-button"
          id={parent ? `ct-${parent}-add` : "ct-add-field"}
          onClick={() => {
            ctx.add(parent);
          }}
        >
          <Plus className="ed-icon" aria-hidden />
          {parent ? t("schema.addSubfield") : t("schema.addField")}
        </button>
      </div>
    </>
  );
}

/** Auswahl des Feldtyps: Dialog mit Beschreibung pro Typ. */
function TypeDialog({ open, onPick, onCancel }: { open: boolean; onPick: (type: CustomFieldType) => void; onCancel: () => void }) {
  const { t } = useAdminI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const returnFocus = useRef<Element | null>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) {
      return;
    }
    if (open && !dialog.open) {
      returnFocus.current = document.activeElement;
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
      (returnFocus.current as HTMLElement | null)?.focus();
    }
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="ed-dialog ed-dialog--wide"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      <h2 className="ed-dialog__title" id={titleId}>
        {t("schema.pickType")}
      </h2>
      <ul className="ed-typegrid">
        {FIELD_TYPES.map((type) => {
          const Icon = TYPE_ICONS[type];
          return (
            <li key={type}>
              <button
                type="button"
                className="ed-typeoption"
                onClick={() => {
                  onPick(type);
                }}
              >
                <Icon className="ed-icon" aria-hidden />
                <span className="ed-typeoption__title">{t(`schema.type.${type}`)}</span>
                <span className="ed-typeoption__text">{t(`schema.typeText.${type}`)}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="ed-dialog__actions">
        <button type="button" className="ed-button" onClick={onCancel}>
          {t("common.cancel")}
        </button>
      </div>
    </dialog>
  );
}

function Section({ title, id, children, text }: { title: string; id: string; children: ReactNode; text?: string }) {
  return (
    <section className="ed-section" aria-labelledby={id}>
      <h2 className="ed-section-heading" id={id}>
        {title}
      </h2>
      {text ? <p className="ed-hint">{text}</p> : null}
      {children}
    </section>
  );
}

type Pending = "plan" | "save" | "delete" | null;

/** Inhaltstyp oder Einzeleintrag anlegen und ändern: Bezeichnung, Felder, Liste, Website. */
export function SchemaEditor(props: SchemaEditorProps) {
  const { apiPath, basePath, initial, localized, collections, siteLocales, entryCount, contentHref } = props;
  const i18n = useAdminI18n();
  const { t, label } = i18n;
  const [definition, setDefinition] = useState(initial);
  const [isNew, setIsNew] = useState(props.isNew);
  const [updatedAt, setUpdatedAt] = useState(props.updatedAt);
  const [saved, setSaved] = useState(() => JSON.stringify(initial));
  const [savedIds, setSavedIds] = useState<ReadonlySet<string>>(() => new Set(props.isNew ? [] : allIds(initial.fields)));
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const [autoNames, setAutoNames] = useState<ReadonlySet<string>>(() => new Set());
  const [autoSlug, setAutoSlug] = useState(props.isNew);
  const [issues, setIssues] = useState<FieldIssue[]>([]);
  const [message, setMessage] = useState<{ kind: "error" | "success"; text: string } | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [plan, setPlan] = useState<SchemaPlan | null>(null);
  const [confirmLoss, setConfirmLoss] = useState(false);
  const [lossError, setLossError] = useState<string | null>(null);
  const [typeFor, setTypeFor] = useState<string | null | undefined>(undefined);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const alertRef = useRef<HTMLParagraphElement>(null);
  // Fokus erst nach dem Zeichnen setzen (Zusammenfassung bzw. Meldung ist dann sicher da).
  const pendingFocus = useRef<"summary" | "alert" | null>(null);
  useEffect(() => {
    const target = pendingFocus.current;
    if (target) {
      pendingFocus.current = null;
      (target === "summary" ? summaryRef.current : alertRef.current)?.focus();
    }
  });
  const isCollection = definition.kind === "collection";
  const dirty = JSON.stringify(definition) !== saved;
  const endpoint = isNew ? `${apiPath}/schema` : `${apiPath}/schema/${encodeURIComponent(definition.slug)}`;

  useEffect(() => {
    if (!dirty) {
      return;
    }
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
    };
  }, [dirty]);

  const change = (next: CustomTypeDefinition) => {
    setDefinition(next);
    setMessage(null);
  };
  const setFields = (fields: CustomField[]) => {
    change({ ...definition, fields });
  };

  const ctx: EditorContext = {
    i18n,
    issues,
    localized,
    siteLocales,
    collections,
    savedIds,
    open,
    toggle: (id) => {
      const next = new Set(open);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      setOpen(next);
    },
    update: (id, patch) => {
      const auto = autoNames.has(id);
      if (patch.name !== undefined && auto) {
        const next = new Set(autoNames);
        next.delete(id);
        setAutoNames(next);
      }
      setFields(
        mapFields(definition.fields, (field) => {
          if (field.id !== id) {
            return field;
          }
          const merged = { ...field, ...patch } as CustomField;
          for (const key of Object.keys(patch) as (keyof CustomField)[]) {
            if (patch[key] === undefined || patch[key] === false) {
              // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- Einstellung entfernen (exactOptionalPropertyTypes)
              delete merged[key];
            }
          }
          if (patch.label && auto && patch.name === undefined) {
            merged.name = toCamel(patch.label.de);
          }
          return merged;
        }),
      );
      if (issues.some((issue) => issue.path.startsWith(`fields.${id}.`))) {
        setIssues(issues.filter((issue) => !Object.keys(patch).some((key) => issue.path === `fields.${id}.${key}` || (key === "label" && issue.path === `fields.${id}.name`))));
      }
    },
    remove: (id) => {
      const next: CustomTypeDefinition = { ...definition, fields: mapFields(definition.fields, (field) => (field.id === id ? null : field)) };
      if (next.sort?.field === id) {
        delete next.sort;
      }
      if (next.titleField === id) {
        delete next.titleField;
      }
      if (next.columns) {
        next.columns = next.columns.filter((column) => column !== id);
      }
      change(next);
      requestAnimationFrame(() => document.getElementById("ct-add-field")?.focus());
    },
    move: (id, direction) => {
      const reorder = (fields: readonly CustomField[]): CustomField[] => {
        const index = fields.findIndex((field) => field.id === id);
        if (index < 0) {
          return fields.map((field) => (field.fields ? { ...field, fields: reorder(field.fields) } : field));
        }
        const target = index + direction;
        if (target < 0 || target >= fields.length) {
          return [...fields];
        }
        const next = [...fields];
        const [moved] = next.splice(index, 1);
        if (moved) {
          next.splice(target, 0, moved);
        }
        return next;
      };
      setFields(reorder(definition.fields));
      requestAnimationFrame(() => document.getElementById(`ct-${id}-toggle`)?.focus());
    },
    add: (parent) => {
      setTypeFor(parent);
    },
  };

  const pickType = (type: CustomFieldType) => {
    const id = newId();
    const field: CustomField = { id, name: "", label: { de: "" }, type };
    if (type === "select") {
      field.options = [];
    }
    if (type === "date") {
      field.mode = "date";
    }
    if (type === "group" || type === "list") {
      field.fields = [];
    }
    if (typeFor === null) {
      setFields([...definition.fields, field]);
    } else if (typeFor !== undefined) {
      setFields(mapFields(definition.fields, (entry) => (entry.id === typeFor ? { ...entry, fields: [...(entry.fields ?? []), field] } : entry)));
    }
    setTypeFor(undefined);
    setAutoNames(new Set([...autoNames, id]));
    setOpen(new Set([...open, id]));
    requestAnimationFrame(() => document.getElementById(`ct-${id}-label`)?.focus());
  };

  const fail = (result: { issues: FieldIssue[]; message: string; code: string | undefined }) => {
    const generalIssues = result.issues.filter((issue) => issue.path === "" || issue.path === "allowDataLoss" || issue.path === "confirm");
    const fieldIssues = result.issues.filter((issue) => !generalIssues.includes(issue));
    setIssues(fieldIssues);
    if (fieldIssues.length > 0) {
      // Felder mit Fehlern aufklappen, damit die Meldung am Feld sichtbar ist.
      const ids = fieldIssues.flatMap((issue) => {
        const [head, id] = issue.path.split(".");
        if (head !== "fields" || !id) {
          return [];
        }
        const chain: string[] = [];
        const find = (fields: readonly CustomField[], trail: string[]): boolean =>
          fields.some((field) => (field.id === id ? (chain.push(...trail, field.id), true) : find(field.fields ?? [], [...trail, field.id])));
        find(definition.fields, []);
        return chain;
      });
      setOpen(new Set([...open, ...ids]));
    }
    setMessage(
      fieldIssues.length > 0 && generalIssues.length === 0
        ? null
        : { kind: "error", text: generalIssues.map((issue) => issue.message).join(" ") || (result.code === "edit_conflict" ? result.message : result.message) },
    );
    pendingFocus.current = fieldIssues.length > 0 ? "summary" : "alert";
  };

  async function review() {
    setPending("plan");
    setMessage(null);
    const result = await apiRequest<SchemaPlan>(isNew ? `${apiPath}/schema/plan` : `${endpoint}/plan`, "POST", { definition });
    setPending(null);
    if (!result.ok) {
      fail(result);
      return;
    }
    setIssues([]);
    setConfirmLoss(false);
    setLossError(null);
    setPlan(result.data);
  }

  async function save() {
    if (!plan) {
      return;
    }
    if (plan.dataLoss && !confirmLoss) {
      setLossError(t("schema.lossRequired"));
      requestAnimationFrame(() => document.getElementById("ct-confirm-loss")?.focus());
      return;
    }
    setPending("save");
    const result = await apiRequest<{ definition: CustomTypeDefinition; updatedAt: string }>(endpoint, isNew ? "POST" : "PATCH", {
      definition,
      allowDataLoss: confirmLoss,
      ...(updatedAt ? { expectedUpdatedAt: updatedAt } : {}),
    });
    setPending(null);
    setPlan(null);
    if (!result.ok) {
      fail(result);
      return;
    }
    if (isNew) {
      // Neue Adresse: die Bearbeitungsseite des angelegten Typs.
      setSaved(JSON.stringify(definition));
      window.location.assign(`${basePath}/inhaltsmodell/${encodeURIComponent(result.data.definition.slug)}?angelegt=1`);
      return;
    }
    setDefinition(result.data.definition);
    setSaved(JSON.stringify(result.data.definition));
    setSavedIds(new Set(allIds(result.data.definition.fields)));
    setUpdatedAt(result.data.updatedAt);
    setIsNew(false);
    setAutoNames(new Set());
    setMessage({ kind: "success", text: t("schema.saved") });
  }

  async function remove() {
    if (!confirmDelete) {
      setDeleteError(t("schema.deleteRequired"));
      requestAnimationFrame(() => document.getElementById("ct-confirm-delete")?.focus());
      return;
    }
    setPending("delete");
    const result = await apiRequest(`${endpoint}?confirm=1`, "DELETE");
    setPending(null);
    if (!result.ok) {
      setDeleting(false);
      fail(result);
      return;
    }
    setSaved(JSON.stringify(definition));
    window.location.assign(`${basePath}/inhaltsmodell?geloescht=${encodeURIComponent(label(definition.labels.singular))}`);
  }

  const topText = definition.fields.filter((field) => field.type === "text");
  const manualField = definition.fields.find((field) => field.type === "number" && field.name === "reihenfolge");
  const sort = definition.sort;
  const sortChoice = !sort
    ? "title"
    : sort.field === "createdAt"
      ? sort.direction === "desc"
        ? "newest"
        : "oldest"
      : sort.field === manualField?.id && sort.direction === "asc"
        ? "manual"
        : sort.field === definition.titleField && sort.direction === "asc"
          ? "title"
          : "field";
  const chooseSort = (choice: string) => {
    const next = { ...definition };
    if (choice === "title") {
      delete next.sort;
    } else if (choice === "newest" || choice === "oldest") {
      next.sort = { field: "createdAt", direction: choice === "newest" ? "desc" : "asc" };
    } else if (choice === "manual") {
      // Eigene Reihenfolge: Zahlenfeld «Reihenfolge», kleinere Zahlen zuerst.
      let target = manualField;
      if (!target) {
        target = { id: newId(), name: "reihenfolge", label: { de: "Reihenfolge", en: "Order" }, type: "number", integer: true };
        next.fields = [...next.fields, target];
      }
      next.sort = { field: target.id, direction: "asc" };
    } else {
      const first = definition.fields.find((field) => ["text", "number", "date"].includes(field.type));
      next.sort = { field: first?.id ?? "createdAt", direction: "asc" };
    }
    change(next);
  };
  const fieldOptions = (filter: (field: CustomField) => boolean, empty: string) => [
    { value: "", label: empty },
    ...definition.fields.filter(filter).map((field) => ({ value: field.id, label: label(field.label) || field.name || t("schema.unnamedField") })),
  ];
  const slugCandidates = definition.fields.filter((field) => field.type === "text" && field.unique && field.required && !field.localized);
  const site = definition.site;
  const slugFieldName = site ? definition.fields.find((field) => field.id === site.slugField)?.name : undefined;
  const noun = isCollection ? t("schema.collection") : t("schema.global");
  const busy = pending !== null;

  const updateLabels = (key: "singular" | "plural", lang: string, value: string) => {
    const nextLabel = withLabel(definition.labels[key], lang, value);
    const labels = { ...definition.labels, [key]: nextLabel };
    if (!isCollection && key === "singular") {
      labels.plural = nextLabel;
    }
    const slugSource = isCollection ? labels.plural.de : labels.singular.de;
    change({ ...definition, labels, ...(autoSlug && isNew ? { slug: toSlug(slugSource) } : {}) });
  };

  return (
    <form
      className="ed-editor ed-schema"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void review();
      }}
    >
      <div className="ed-editor__bar">
        <div className="ed-editor__state" role="status" aria-live="polite">
          {dirty ? <span className="ed-dirty">{t("common.unsavedChanges")}</span> : null}
          {message?.kind === "success" ? <span className="ed-saved">{message.text}</span> : null}
        </div>
        <div className="ed-editor__actions">
          {!isNew ? (
            <button type="button" className="ed-button ed-button--ghost" disabled={busy} onClick={() => { setDeleting(true); setConfirmDelete(false); setDeleteError(null); }}>
              <Trash2 className="ed-icon" aria-hidden />
              {t("schema.delete")}
            </button>
          ) : null}
          <button type="submit" className="ed-button ed-button--primary" disabled={busy}>
            {pending === "plan" ? t("common.checking") : isNew ? t("schema.reviewCreate") : t("schema.review")}
          </button>
        </div>
      </div>

      {message?.kind === "error" ? (
        <p className="ed-alert" role="alert" tabIndex={-1} ref={alertRef} id="ct-general">
          {message.text}
        </p>
      ) : null}
      {message?.kind === "success" && contentHref ? (
        <p className="ed-alert ed-alert--success">
          <a className="ed-link" href={contentHref}>
            {t("schema.toEntries")}
          </a>
        </p>
      ) : null}

      {issues.length > 0 ? (
        <div className="ed-alert ed-summary" role="alert" tabIndex={-1} ref={summaryRef} aria-labelledby="ct-summary-title">
          <p id="ct-summary-title" className="ed-summary__title">
            {issues.length === 1 ? t("entry.summaryOne") : t("entry.summaryMany", { n: issues.length })}
          </p>
          <ul>
            {issues.map((issue, index) => (
              <li key={`${issue.path}-${String(index)}`}>
                <a
                  href={`#${targetId(issue.path)}`}
                  onClick={(event) => {
                    event.preventDefault();
                    const target = document.getElementById(targetId(issue.path)) ?? document.getElementById(targetId(issue.path.split(".").slice(0, 2).join(".")));
                    target?.focus();
                    target?.scrollIntoView({ block: "center" });
                  }}
                >
                  {issueLabel(issue.path, definition, i18n)}
                </a>
                {`: ${issue.message}`}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <Section title={t("schema.general")} id="ct-section-general">
        <div className="ed-grid-2">
          <Input id="ct-labels-singular-de" label={isCollection ? t("schema.singularDe") : t("schema.globalLabelDe")} value={definition.labels.singular.de} hint={isCollection ? t("schema.singularHint") : undefined} error={issueOf(issues, "labels.singular.de")} onChange={(value) => { updateLabels("singular", "de", value); }} />
          <Input id="ct-labels-singular-en" label={isCollection ? t("schema.singularEn") : t("schema.globalLabelEn")} optional lang="en" value={definition.labels.singular.en ?? ""} onChange={(value) => { updateLabels("singular", "en", value); }} />
        </div>
        {siteLocales.length > 0 ? (
          <div className="ed-grid-2">
            {siteLocales.map((locale) => (
              <Input
                key={`singular-${locale.code}`}
                id={`ct-labels-singular-${locale.code}`}
                label={isCollection ? t("schema.singularIn", { language: locale.label }) : t("schema.labelIn", { language: locale.label })}
                optional
                lang={locale.code}
                value={definition.labels.singular[locale.code] ?? ""}
                onChange={(value) => {
                  updateLabels("singular", locale.code, value);
                }}
              />
            ))}
          </div>
        ) : null}
        {isCollection ? (
          <div className="ed-grid-2">
            <Input id="ct-labels-plural-de" label={t("schema.pluralDe")} value={definition.labels.plural.de} hint={t("schema.pluralHint")} error={issueOf(issues, "labels.plural.de")} onChange={(value) => { updateLabels("plural", "de", value); }} />
            <Input id="ct-labels-plural-en" label={t("schema.pluralEn")} optional lang="en" value={definition.labels.plural.en ?? ""} onChange={(value) => { updateLabels("plural", "en", value); }} />
            {siteLocales.map((locale) => (
              <Input
                key={`plural-${locale.code}`}
                id={`ct-labels-plural-${locale.code}`}
                label={t("schema.pluralIn", { language: locale.label })}
                optional
                lang={locale.code}
                value={definition.labels.plural[locale.code] ?? ""}
                onChange={(value) => {
                  updateLabels("plural", locale.code, value);
                }}
              />
            ))}
          </div>
        ) : null}
        <Input
          id="ct-slug"
          label={t("schema.slug")}
          value={definition.slug}
          readOnly={!isNew}
          narrow
          hint={isNew ? t("schema.slugHint") : t("schema.slugFixed")}
          error={issueOf(issues, "slug")}
          onChange={(slug) => {
            setAutoSlug(false);
            change({ ...definition, slug });
          }}
        />
        <Check
          id="ct-drafts"
          label={t("schema.drafts")}
          checked={definition.drafts}
          hint={t("schema.draftsHint")}
          onChange={(drafts) => {
            change({ ...definition, drafts });
          }}
        />
      </Section>

      <Section title={t("schema.fields")} id="ct-section-fields" text={t("schema.fieldsText", { noun })}>
        <div id="ct-fields" tabIndex={-1}>
          <FieldCards fields={definition.fields} parent={null} ctx={ctx} insideList={false} />
        </div>
        {issueOf(issues, "fields") ? <p className="ed-error">{issueOf(issues, "fields")}</p> : null}
      </Section>

      {isCollection ? (
        <Section title={t("schema.listSection")} id="ct-section-list" text={t("schema.listText")}>
          <Select
            id="ct-titleField"
            label={t("schema.titleField")}
            value={definition.titleField ?? ""}
            options={fieldOptions((field) => field.type === "text", t("schema.firstTextField"))}
            error={issueOf(issues, "titleField")}
            onChange={(value) => {
              const next = { ...definition };
              if (value) {
                next.titleField = value;
              } else {
                delete next.titleField;
              }
              change(next);
            }}
          />
          <fieldset className="ed-fieldset" id="ct-columns" tabIndex={-1}>
            <legend className="ed-label">
              {t("schema.columns")}
              <span className="ed-label__suffix">{t("common.optional")}</span>
            </legend>
            {definition.fields
              .filter((field) => !["group", "list", "richText", "image"].includes(field.type))
              .map((field) => (
                <Check
                  key={field.id}
                  id={`ct-column-${field.id}`}
                  label={label(field.label) || field.name || t("schema.unnamedField")}
                  checked={(definition.columns ?? []).includes(field.id)}
                  onChange={(checked) => {
                    const columns = (definition.columns ?? []).filter((column) => column !== field.id);
                    change({ ...definition, columns: checked ? [...columns, field.id] : columns });
                  }}
                />
              ))}
            {issueOf(issues, "columns") ? <p className="ed-error">{issueOf(issues, "columns")}</p> : null}
          </fieldset>
        </Section>
      ) : null}

      {isCollection ? (
        <Section title={t("schema.sortSection")} id="ct-section-sort" text={t("schema.sortText")}>
          <Select
            id="ct-sort"
            label={t("schema.sortBy")}
            value={sortChoice}
            options={[
              { value: "title", label: t("schema.sortTitle") },
              { value: "newest", label: t("schema.sortNewest") },
              { value: "oldest", label: t("schema.sortOldest") },
              { value: "manual", label: t("schema.sortManual") },
              { value: "field", label: t("schema.sortField") },
            ]}
            hint={sortChoice === "manual" ? t("schema.sortManualHint") : undefined}
            error={issueOf(issues, "sort")}
            onChange={(choice) => {
              chooseSort(choice);
            }}
          />
          {sortChoice === "field" && definition.sort ? (
            <div className="ed-grid-2">
              <Select
                id="ct-sort-field"
                label={t("schema.sortFieldLabel")}
                value={definition.sort.field}
                options={fieldOptions((field) => ["text", "number", "date", "checkbox", "select"].includes(field.type) && !field.hasMany, t("schema.choose"))}
                onChange={(value) => {
                  change({ ...definition, sort: { field: value, direction: definition.sort?.direction ?? "asc" } });
                }}
              />
              <Select
                id="ct-sort-direction"
                label={t("schema.sortDirection")}
                value={definition.sort.direction}
                options={[
                  { value: "asc", label: t("schema.sortAsc") },
                  { value: "desc", label: t("schema.sortDesc") },
                ]}
                onChange={(value) => {
                  change({ ...definition, sort: { field: definition.sort?.field ?? "", direction: value === "desc" ? "desc" : "asc" } });
                }}
              />
            </div>
          ) : null}
        </Section>
      ) : null}

      {isCollection ? (
        <Section title={t("schema.site")} id="ct-section-site" text={t("schema.siteText")}>
          <Check
            id="ct-site"
            label={t("schema.siteEnable")}
            checked={site !== undefined}
            error={issueOf(issues, "site")}
            onChange={(enabled) => {
              if (!enabled) {
                const next = { ...definition };
                delete next.site;
                change(next);
                return;
              }
              let fields = definition.fields;
              let slugField = slugCandidates[0]?.id;
              if (!slugField) {
                // Adressfeld gleich mit anlegen: Pflicht, eindeutig, aus dem Titel vorbelegt im Editor.
                slugField = newId();
                fields = [...fields, { id: slugField, name: "adresse", label: { de: "Adresse", en: "Address" }, type: "text", required: true, unique: true, maxLength: 120 }];
              }
              change({ ...definition, fields, site: { path: definition.slug || toSlug(definition.labels.plural.de), slugField } });
            }}
          />
          {site ? (
            <>
              <Input
                id="ct-site-path"
                label={t("schema.sitePath")}
                value={site.path}
                prefix="/"
                narrow
                hint={t("schema.sitePathHint", { example: `/${site.path || "…"}/${slugFieldName ? `<${slugFieldName}>` : "…"}` })}
                error={issueOf(issues, "site.path")}
                onChange={(path) => {
                  change({ ...definition, site: { ...site, path } });
                }}
              />
              <Select
                id="ct-site-slugField"
                label={t("schema.siteSlugField")}
                value={site.slugField}
                options={fieldOptions((field) => field.type === "text" && field.unique === true && field.required === true && !field.localized, t("schema.choose"))}
                hint={t("schema.siteSlugHint")}
                error={issueOf(issues, "site.slugField")}
                onChange={(slugField) => {
                  change({ ...definition, site: { ...site, slugField } });
                }}
              />
              <Select
                id="ct-site-imageField"
                label={t("schema.siteImage")}
                optional
                value={site.imageField ?? ""}
                options={fieldOptions((field) => field.type === "image", t("schema.none"))}
                error={issueOf(issues, "site.imageField")}
                onChange={(value) => {
                  const next = { ...site };
                  if (value) {
                    next.imageField = value;
                  } else {
                    delete next.imageField;
                  }
                  change({ ...definition, site: next });
                }}
              />
              <Select
                id="ct-site-summaryField"
                label={t("schema.siteSummary")}
                optional
                value={site.summaryField ?? ""}
                options={fieldOptions((field) => field.type === "text" || field.type === "richText", t("schema.none"))}
                hint={t("schema.siteSummaryHint")}
                error={issueOf(issues, "site.summaryField")}
                onChange={(value) => {
                  const next = { ...site };
                  if (value) {
                    next.summaryField = value;
                  } else {
                    delete next.summaryField;
                  }
                  change({ ...definition, site: next });
                }}
              />
              {topText.length === 0 ? <p className="ed-hint">{t("schema.siteNeedsTitle")}</p> : null}
            </>
          ) : null}
        </Section>
      ) : (
        <p className="ed-hint">{t("schema.globalSiteText")}</p>
      )}

      <TypeDialog
        open={typeFor !== undefined}
        onPick={pickType}
        onCancel={() => {
          setTypeFor(undefined);
        }}
      />

      <ConfirmDialog
        open={plan !== null}
        wide
        title={isNew ? t("schema.planTitleCreate", { name: label(definition.labels.singular) || noun }) : t("schema.planTitle", { name: label(definition.labels.singular) || noun })}
        confirmLabel={plan?.dataLoss ? t("schema.applyWithLoss") : isNew ? t("schema.create") : t("schema.apply")}
        danger={plan?.dataLoss === true}
        pending={pending === "save"}
        onConfirm={() => void save()}
        onCancel={() => {
          setPlan(null);
        }}
      >
        {plan ? (
          <div className="ed-stack">
            {plan.changes.length === 0 ? (
              <p>{t("schema.noChanges")}</p>
            ) : (
              <ul className="ed-changes">
                {plan.changes.map((entry, index) => (
                  <li key={index} className={entry.kind === "removeField" || entry.kind === "unlocalize" ? "ed-changes__loss" : undefined}>
                    {changeText(entry, i18n)}
                  </li>
                ))}
              </ul>
            )}
            {plan.changes.some((entry) => entry.kind === "unique") ? <p className="ed-alert ed-alert--info">{t("schema.warnUnique")}</p> : null}
            {plan.changes.some((entry) => entry.kind === "removeOptions") ? <p className="ed-alert ed-alert--info">{t("schema.warnOptions")}</p> : null}
            {plan.dataLoss ? (
              <div className="ed-alert">
                <p>{t("schema.lossText")}</p>
                <Check
                  id="ct-confirm-loss"
                  label={t("schema.lossConfirm")}
                  checked={confirmLoss}
                  error={lossError ?? undefined}
                  onChange={(value) => {
                    setConfirmLoss(value);
                    setLossError(null);
                  }}
                />
              </div>
            ) : null}
            {plan.statements.length > 0 ? (
              <details className="ed-details">
                <summary>{t("schema.sqlDetails", { n: plan.statements.length })}</summary>
                <pre className="ed-code" tabIndex={0} aria-label={t("schema.sqlLabel")}>{plan.statements.join("\n")}</pre>
              </details>
            ) : null}
          </div>
        ) : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={deleting}
        title={t("schema.deleteTitle", { name: label(definition.labels.singular) || noun })}
        confirmLabel={t("schema.deleteConfirmButton")}
        danger
        pending={pending === "delete"}
        onConfirm={() => void remove()}
        onCancel={() => {
          setDeleting(false);
        }}
      >
        <p>{isCollection ? t("schema.deleteText", { n: entryCount ?? 0 }) : t("schema.deleteGlobalText")}</p>
        <Check
          id="ct-confirm-delete"
          label={t("schema.deleteConfirm")}
          checked={confirmDelete}
          error={deleteError ?? undefined}
          onChange={(value) => {
            setConfirmDelete(value);
            setDeleteError(null);
          }}
        />
      </ConfirmDialog>
    </form>
  );
}
