"use client";

import type { BlockConfig, Field, Fields, RichTextDocument } from "@einsdrei/cms";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import type { AdminI18n } from "../i18n.js";
import type { FieldIssue } from "./api.js";
import { useAdminI18n, useAdminT } from "./i18n.js";
import { ImageInput } from "./ImageInput.js";
import { RichTextEditor } from "./RichTextEditor.js";

export type Data = Record<string, unknown>;

export interface RelationOption {
  id: string;
  label: string;
}

export interface FieldContext {
  issues: readonly FieldIssue[];
  readOnly: boolean;
  relationOptions: Readonly<Record<string, readonly RelationOption[]>>;
  /** Ob Pflichtfelder erst beim Veröffentlichen gelten (Inhaltstypen mit Entwürfen). */
  drafts: boolean;
  /** REST-Pfad, z. B. für die Mediathek. */
  apiPath: string;
  /** Darf Bilder hochladen. */
  canUpload: boolean;
}

/** Stabile DOM-ID pro Feldpfad, damit die Fehlerzusammenfassung zum Feld springen kann. */
export function fieldId(path: string): string {
  return `ed-field-${path.replace(/[^a-zA-Z0-9]+/g, "-")}`;
}

function issueAt(issues: readonly FieldIssue[], path: string): string | undefined {
  return issues.find((issue) => issue.path === path)?.message;
}

function labelOf(name: string, field: Field, label: AdminI18n["label"]): string {
  return label(field.label) ?? name;
}

/** Leerer Wert eines Felds (wie im Kern), für neue Listeneinträge. */
export function emptyValue(field: Field): unknown {
  switch (field.type) {
    case "group":
      return emptyFields(field.fields);
    case "list":
      return [];
    case "checkbox":
      return field.defaultValue ?? false;
    case "select":
      return field.defaultValue ?? (field.hasMany ? [] : null);
    case "relationship":
      return field.hasMany ? [] : null;
    case "blocks":
      return [];
    case "image":
      return null;
    case "text":
    case "number":
      return field.defaultValue ?? null;
    case "richText":
    case "date":
      return null;
  }
}

export function emptyFields(fields: Fields): Data {
  return Object.fromEntries(Object.entries(fields).map(([name, field]) => [name, emptyValue(field)]));
}

function optionList(field: Extract<Field, { type: "select" }>, label: AdminI18n["label"]): RelationOption[] {
  return field.options.map((option) => (typeof option === "string" ? { id: option, label: option } : { id: option.value, label: label(option.label) }));
}

/** Zeitpunkt für <input type="datetime-local"> in der Zeitzone des Browsers. */
function toLocalDateTime(value: unknown): string {
  if (value === null || value === undefined || value === "") {
    return "";
  }
  const date = value instanceof Date ? value : new Date(value as string);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const pad = (number: number) => String(number).padStart(2, "0");
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Zahlen tolerant lesen: Leerzeichen, Apostroph und Komma sind erlaubt (z. B. «1'250,50»). */
function parseNumber(raw: string): number | string | null {
  const cleaned = raw.trim().replace(/[\s'’]/g, "").replace(",", ".");
  if (cleaned === "") {
    return null;
  }
  const number = Number(cleaned);
  return Number.isFinite(number) ? number : raw;
}

interface LabelProps {
  id: string;
  label: string;
  field: Field;
  ctx: FieldContext;
  as?: "label" | "legend" | "span";
  labelId?: string;
}

function FieldLabel({ id, label, field, ctx, as = "label", labelId }: LabelProps) {
  const t = useAdminT();
  const suffix = field.required ? (ctx.drafts ? t("field.requiredToPublish") : "") : t("field.optional");
  const content = (
    <>
      {label}
      {suffix ? <span className="ed-label__suffix">{suffix}</span> : null}
    </>
  );
  if (as === "legend") {
    return <legend className="ed-label">{content}</legend>;
  }
  if (as === "span") {
    return (
      <span className="ed-label" id={labelId}>
        {content}
      </span>
    );
  }
  return (
    <label className="ed-label" htmlFor={id} id={labelId}>
      {content}
    </label>
  );
}

function Message({ id, text }: { id: string; text: string | undefined }) {
  return text ? (
    <p className="ed-error" id={id}>
      {text}
    </p>
  ) : null;
}

interface Props {
  name: string;
  field: Field;
  path: string;
  value: unknown;
  onChange: (value: unknown) => void;
  ctx: FieldContext;
}

export function FieldEditor({ name, field, path, value, onChange, ctx }: Props) {
  const i18n = useAdminI18n();
  const { t } = i18n;
  const id = fieldId(path);
  const errorId = `${id}-error`;
  const error = issueAt(ctx.issues, path);
  const label = labelOf(name, field, i18n.label);
  const common = {
    id,
    disabled: ctx.readOnly,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? errorId : undefined,
  } as const;

  switch (field.type) {
    case "text":
      return (
        <div className="ed-field">
          <FieldLabel id={id} label={label} field={field} ctx={ctx} />
          <input
            {...common}
            className="ed-input"
            type="text"
            value={typeof value === "string" ? value : ""}
            maxLength={field.maxLength}
            onChange={(event) => {
              onChange(event.target.value === "" ? null : event.target.value);
            }}
          />
          <Message id={errorId} text={error} />
        </div>
      );

    case "number":
      return <NumberInput {...{ id, label, field, ctx, value, onChange, error, errorId, common }} />;

    case "date":
      return (
        <div className="ed-field ed-field--narrow">
          <FieldLabel id={id} label={label} field={field} ctx={ctx} />
          <input
            {...common}
            className="ed-input"
            type={field.mode === "date" ? "date" : "datetime-local"}
            value={field.mode === "date" ? (typeof value === "string" ? value : "") : toLocalDateTime(value)}
            onChange={(event) => {
              const raw = event.target.value;
              if (!raw) {
                onChange(null);
              } else {
                onChange(field.mode === "date" ? raw : new Date(raw).toISOString());
              }
            }}
          />
          <Message id={errorId} text={error} />
        </div>
      );

    case "checkbox":
      return (
        <div className="ed-field">
          <label className="ed-checkbox" htmlFor={id}>
            <input
              {...common}
              type="checkbox"
              checked={value === true}
              onChange={(event) => {
                onChange(event.target.checked);
              }}
            />
            <span>{label}</span>
          </label>
          <Message id={errorId} text={error} />
        </div>
      );

    case "select":
    case "relationship": {
      const options = field.type === "select" ? optionList(field, i18n.label) : (ctx.relationOptions[field.to] ?? []);
      if (field.hasMany) {
        const selected = Array.isArray(value) ? (value as string[]) : [];
        return (
          <fieldset className="ed-fieldset ed-choices" id={id} aria-describedby={error ? errorId : undefined}>
            <FieldLabel id={id} label={label} field={field} ctx={ctx} as="legend" />
            {options.length === 0 ? <p className="ed-hint">{t("field.noOptions")}</p> : null}
            {options.map((option) => (
              <label key={option.id} className="ed-checkbox">
                <input
                  type="checkbox"
                  disabled={ctx.readOnly}
                  checked={selected.includes(option.id)}
                  onChange={(event) => {
                    onChange(event.target.checked ? [...selected, option.id] : selected.filter((item) => item !== option.id));
                  }}
                />
                <span>{option.label}</span>
              </label>
            ))}
            <Message id={errorId} text={error} />
          </fieldset>
        );
      }
      return (
        <div className="ed-field ed-field--narrow">
          <FieldLabel id={id} label={label} field={field} ctx={ctx} />
          <select
            {...common}
            className="ed-input ed-select"
            value={typeof value === "string" ? value : ""}
            onChange={(event) => {
              onChange(event.target.value === "" ? null : event.target.value);
            }}
          >
            <option value="">{t("field.noSelection")}</option>
            {options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
          <Message id={errorId} text={error} />
        </div>
      );
    }

    case "richText": {
      const labelId = `${id}-label`;
      return (
        <div className="ed-field">
          <FieldLabel id={id} label={label} field={field} ctx={ctx} as="span" labelId={labelId} />
          <RichTextEditor
            id={id}
            labelId={labelId}
            describedBy={error ? errorId : undefined}
            value={(value as RichTextDocument | null) ?? null}
            readOnly={ctx.readOnly}
            invalid={Boolean(error)}
            onChange={onChange}
          />
          <Message id={errorId} text={error} />
        </div>
      );
    }

    case "group": {
      const data = (value ?? {}) as Data;
      return (
        <fieldset className="ed-fieldset ed-group" id={id}>
          <legend className="ed-label ed-group__legend">{label}</legend>
          <FieldList
            fields={field.fields}
            data={data}
            pathPrefix={`${path}.`}
            ctx={ctx}
            onChange={(next) => {
              onChange(next);
            }}
          />
        </fieldset>
      );
    }

    case "list":
      return <ListEditor {...{ name, field, path, value, onChange, ctx, id, label, error, errorId }} />;

    case "image":
      return (
        <ImageInput
          id={id}
          label={<FieldLabel id={id} label={label} field={field} ctx={ctx} as="legend" />}
          value={value}
          onChange={onChange}
          readOnly={ctx.readOnly}
          apiPath={ctx.apiPath}
          canUpload={ctx.canUpload}
          error={error}
          errorId={errorId}
        />
      );

    case "blocks":
      return <BlocksEditor {...{ field, path, value, onChange, ctx, id, label, error, errorId }} />;
  }
}

export function blockLabel(block: BlockConfig, label: AdminI18n["label"]): string {
  return label(block.label) ?? block.slug;
}

/** Blockbereich: Blöcke hinzufügen, ordnen, entfernen und bearbeiten. */
function BlocksEditor({
  field,
  path,
  value,
  onChange,
  ctx,
  id,
  label,
  error,
  errorId,
}: {
  field: Extract<Field, { type: "blocks" }>;
  path: string;
  value: unknown;
  onChange: (value: unknown) => void;
  ctx: FieldContext;
  id: string;
  label: string;
  error: string | undefined;
  errorId: string;
}) {
  const i18n = useAdminI18n();
  const { t } = i18n;
  const items = Array.isArray(value) ? (value as Data[]) : [];
  const [choice, setChoice] = useState(field.blocks[0]?.slug ?? "");
  const addRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const full = field.maxBlocks !== undefined && items.length >= field.maxBlocks;
  const bySlug = new Map(field.blocks.map((block) => [block.slug, block]));

  const focusItem = (index: number) => {
    requestAnimationFrame(() => {
      listRef.current?.querySelectorAll<HTMLElement>(":scope > li")[index]?.querySelector<HTMLElement>("input, select, textarea, [contenteditable=true], button")?.focus();
    });
  };
  const move = (from: number, to: number) => {
    const next = [...items];
    const [item] = next.splice(from, 1);
    if (item) {
      next.splice(to, 0, item);
    }
    onChange(next);
    focusItem(to);
  };

  return (
    <fieldset className="ed-fieldset ed-list ed-blocks" id={id} aria-describedby={error ? errorId : undefined}>
      <FieldLabel id={id} label={label} field={field} ctx={ctx} as="legend" />
      {items.length === 0 ? <p className="ed-hint">{t("field.noBlocks")}</p> : null}
      <ol className="ed-list__items" ref={listRef}>
        {items.map((item, index) => {
          const block = bySlug.get(String(item.type));
          const itemLabel = t("field.blockItemLabel", { n: index + 1, label: block ? blockLabel(block, i18n.label) : String(item.type) });
          return (
            <li key={typeof item.id === "string" ? item.id : index} className="ed-list__item ed-block">
              <div className="ed-list__head">
                <span className="ed-list__title">{itemLabel}</span>
                {ctx.readOnly ? null : (
                  <span className="ed-list__actions">
                    <IconButton label={t("field.moveUp", { item: itemLabel })} disabled={index === 0} onClick={() => { move(index, index - 1); }}>
                      <ArrowUp className="ed-icon" aria-hidden />
                    </IconButton>
                    <IconButton label={t("field.moveDown", { item: itemLabel })} disabled={index === items.length - 1} onClick={() => { move(index, index + 1); }}>
                      <ArrowDown className="ed-icon" aria-hidden />
                    </IconButton>
                    <IconButton
                      label={t("field.remove", { item: itemLabel })}
                      onClick={() => {
                        onChange(items.filter((_, position) => position !== index));
                        requestAnimationFrame(() => addRef.current?.focus());
                      }}
                    >
                      <Trash2 className="ed-icon" aria-hidden />
                    </IconButton>
                  </span>
                )}
              </div>
              {block ? (
                <FieldList
                  fields={block.fields}
                  data={item}
                  pathPrefix={`${path}.${String(index)}.`}
                  ctx={ctx}
                  onChange={(next) => {
                    onChange(items.map((current, position) => (position === index ? next : current)));
                  }}
                />
              ) : (
                <p className="ed-alert">{t("field.unknownBlock")}</p>
              )}
            </li>
          );
        })}
      </ol>
      {ctx.readOnly ? null : (
        <div className="ed-blocks__add">
          {field.blocks.length > 1 ? (
            <div className="ed-field ed-field--narrow">
              <label className="ed-label" htmlFor={`${id}-type`}>
                {t("field.blockType")}
              </label>
              <select id={`${id}-type`} className="ed-input ed-select" value={choice} onChange={(event) => { setChoice(event.target.value); }}>
                {field.blocks.map((block) => (
                  <option key={block.slug} value={block.slug}>
                    {blockLabel(block, i18n.label)}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <button
            ref={addRef}
            type="button"
            className="ed-button ed-button--ghost"
            aria-disabled={full ? true : undefined}
            onClick={() => {
              const block = bySlug.get(choice);
              if (full || !block) {
                return;
              }
              onChange([...items, { id: crypto.randomUUID(), type: block.slug, version: block.version, ...emptyFields(block.fields) }]);
              focusItem(items.length);
            }}
          >
            <Plus className="ed-icon" aria-hidden />
            {field.blocks.length === 1 && field.blocks[0] ? t("field.addNamedBlock", { label: blockLabel(field.blocks[0], i18n.label) }) : t("field.addBlock")}
          </button>
          {full ? <p className="ed-hint">{t("field.maxBlocks", { n: field.maxBlocks ?? 0 })}</p> : null}
        </div>
      )}
      <Message id={errorId} text={error} />
    </fieldset>
  );
}

function NumberInput({
  id,
  label,
  field,
  ctx,
  value,
  onChange,
  error,
  errorId,
  common,
}: {
  id: string;
  label: string;
  field: Extract<Field, { type: "number" }>;
  ctx: FieldContext;
  value: unknown;
  onChange: (value: unknown) => void;
  error: string | undefined;
  errorId: string;
  common: Record<string, unknown>;
}) {
  const [raw, setRaw] = useState(() => (value === null || value === undefined ? "" : String(value as number | string)));
  return (
    <div className="ed-field ed-field--narrow">
      <FieldLabel id={id} label={label} field={field} ctx={ctx} />
      <input
        {...common}
        className="ed-input ed-input--number"
        type="text"
        inputMode={field.integer ? "numeric" : "decimal"}
        value={raw}
        onChange={(event) => {
          setRaw(event.target.value);
          onChange(parseNumber(event.target.value));
        }}
      />
      <Message id={errorId} text={error} />
    </div>
  );
}

function ListEditor({
  field,
  path,
  value,
  onChange,
  ctx,
  id,
  label,
  error,
  errorId,
}: {
  field: Extract<Field, { type: "list" }>;
  path: string;
  value: unknown;
  onChange: (value: unknown) => void;
  ctx: FieldContext;
  id: string;
  label: string;
  error: string | undefined;
  errorId: string;
}) {
  const t = useAdminT();
  const items = Array.isArray(value) ? (value as Data[]) : [];
  const addRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const full = field.maxRows !== undefined && items.length >= field.maxRows;

  const focusItem = (index: number) => {
    requestAnimationFrame(() => {
      listRef.current?.querySelectorAll<HTMLElement>(":scope > li")[index]?.querySelector<HTMLElement>("input, select, [contenteditable=true], button")?.focus();
    });
  };

  const move = (from: number, to: number) => {
    const next = [...items];
    const [item] = next.splice(from, 1);
    if (item) {
      next.splice(to, 0, item);
    }
    onChange(next);
    focusItem(to);
  };

  return (
    <fieldset className="ed-fieldset ed-list" id={id} aria-describedby={error ? errorId : undefined}>
      <FieldLabel id={id} label={label} field={field} ctx={ctx} as="legend" />
      {items.length === 0 ? <p className="ed-hint">{t("field.noItems")}</p> : null}
      <ol className="ed-list__items" ref={listRef}>
        {items.map((item, index) => {
          const itemLabel = `${label} ${String(index + 1)}`;
          return (
            <li key={typeof item.id === "string" ? item.id : index} className="ed-list__item">
              <div className="ed-list__head">
                <span className="ed-list__title">{itemLabel}</span>
                {ctx.readOnly ? null : (
                  <span className="ed-list__actions">
                    <IconButton label={t("field.moveUp", { item: itemLabel })} disabled={index === 0} onClick={() => { move(index, index - 1); }}>
                      <ArrowUp className="ed-icon" aria-hidden />
                    </IconButton>
                    <IconButton label={t("field.moveDown", { item: itemLabel })} disabled={index === items.length - 1} onClick={() => { move(index, index + 1); }}>
                      <ArrowDown className="ed-icon" aria-hidden />
                    </IconButton>
                    <IconButton
                      label={t("field.remove", { item: itemLabel })}
                      onClick={() => {
                        onChange(items.filter((_, position) => position !== index));
                        requestAnimationFrame(() => addRef.current?.focus());
                      }}
                    >
                      <Trash2 className="ed-icon" aria-hidden />
                    </IconButton>
                  </span>
                )}
              </div>
              <FieldList
                fields={field.fields}
                data={item}
                pathPrefix={`${path}.${String(index)}.`}
                ctx={ctx}
                onChange={(next) => {
                  onChange(items.map((current, position) => (position === index ? next : current)));
                }}
              />
            </li>
          );
        })}
      </ol>
      {ctx.readOnly ? null : (
        <div>
          <button
            ref={addRef}
            type="button"
            className="ed-button ed-button--ghost"
            onClick={() => {
              if (full) {
                return;
              }
              onChange([...items, { id: crypto.randomUUID(), ...emptyFields(field.fields) }]);
              focusItem(items.length);
            }}
            aria-disabled={full ? true : undefined}
          >
            <Plus className="ed-icon" aria-hidden />
            {t("field.addItem", { label })}
          </button>
          {full ? <p className="ed-hint">{t("field.maxItems", { n: field.maxRows ?? 0 })}</p> : null}
        </div>
      )}
      <Message id={errorId} text={error} />
    </fieldset>
  );
}

function IconButton({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="ed-icon-button" aria-label={label} title={label} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}

/** Felder einer Ebene (Eintrag, Gruppe oder Listeneintrag) in Reihenfolge der Definition. */
export function FieldList({
  fields,
  data,
  pathPrefix,
  ctx,
  onChange,
}: {
  fields: Fields;
  data: Data;
  pathPrefix: string;
  ctx: FieldContext;
  onChange: (data: Data) => void;
}) {
  return (
    <div className="ed-fields">
      {Object.entries(fields).map(([name, field]) => (
        <FieldEditor
          key={name}
          name={name}
          field={field}
          path={`${pathPrefix}${name}`}
          value={data[name]}
          ctx={ctx}
          onChange={(next) => {
            onChange({ ...data, [name]: next });
          }}
        />
      ))}
    </div>
  );
}
