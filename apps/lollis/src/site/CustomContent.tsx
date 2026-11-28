/**
 * Darstellung eigener Inhaltstypen und Einzeleinträge (in der Verwaltung angelegt) im Design von lollis.ch:
 * Übersicht, Seite pro Eintrag, Karten und Felder. Felder erscheinen in der Reihenfolge der Definition;
 * Bearbeitende ändern Texte und Bilder direkt auf der Seite, alles andere in der Seitenleiste des Editors.
 */
import { topFieldName, type CustomField, type CustomTypeDefinition, type MediaRef, type RichTextDocument } from "@einsdrei/cms";
import type { DocRef, Marker } from "@einsdrei/cms-editor";
import { ArrowLeft, ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import type { Locale } from "../../einsdrei.config";
import { customHref, customTitle, type CustomDoc, type RelationLabels } from "./data";
import { localizeHref, REGION, type Translate } from "./i18n";
import { Picture } from "./Picture";
import { RichText } from "./RichText";
import { alternates } from "./seo";

type Doc = Record<string, unknown>;

/** Beschriftung aus der Definition in der Sprache der Seite (z. B. Französisch auf /fr), sonst Deutsch. */
export function labelIn(label: CustomField["label"], locale: Locale): string {
  return label[locale] ?? label.de;
}

function isImage(value: unknown): value is MediaRef {
  return typeof value === "object" && value !== null && Array.isArray((value as { sources?: unknown }).sources);
}

function isRichText(value: unknown): value is RichTextDocument {
  return typeof value === "object" && value !== null && (value as { type?: unknown }).type === "doc";
}

/** Reiner Text eines Rich-Texts (Kurztext in Karten und für Suchmaschinen). */
function plainText(value: unknown, max = 220): string | null {
  if (typeof value === "string") {
    return value || null;
  }
  if (!isRichText(value)) {
    return null;
  }
  const parts: string[] = [];
  const walk = (nodes: readonly unknown[] | undefined) => {
    for (const node of nodes ?? []) {
      const entry = node as { text?: string; content?: unknown[] };
      if (entry.text) {
        parts.push(entry.text);
      }
      walk(entry.content);
      if (parts.join(" ").length > max) {
        return;
      }
    }
  };
  walk(value.content);
  const text = parts.join(" ").replace(/\s+/g, " ").trim();
  return text ? (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text) : null;
}

function isEmpty(value: unknown): boolean {
  return value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0);
}

interface FieldContext {
  ref: DocRef;
  mark: Marker;
  locale: Locale;
  t: Translate;
  relations: RelationLabels;
}

/** Wert eines einfachen Felds als Text oder Element. */
function SimpleValue({ field, value, ctx, path }: { field: CustomField; value: unknown; ctx: FieldContext; path: string }): ReactNode {
  const intl = REGION[ctx.locale].intl;
  switch (field.type) {
    case "text":
      return <span {...ctx.mark.field(ctx.ref, path, { placeholder: labelIn(field.label, "de") })}>{typeof value === "string" ? value : null}</span>;
    case "number":
      return typeof value === "number" ? new Intl.NumberFormat(intl).format(value) : null;
    case "date": {
      if (typeof value !== "string" && !(value instanceof Date)) {
        return null;
      }
      const date = field.mode === "date" ? new Date(`${String(value)}T00:00:00Z`) : new Date(value);
      const options: Intl.DateTimeFormatOptions =
        field.mode === "date" ? { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" } : { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Zurich" };
      return <time dateTime={field.mode === "date" ? String(value) : date.toISOString()}>{new Intl.DateTimeFormat(intl, options).format(date)}</time>;
    }
    case "select": {
      const values = (Array.isArray(value) ? value : [value]).filter((entry): entry is string => typeof entry === "string");
      return values.map((entry) => labelIn(field.options?.find((option) => option.value === entry)?.label ?? { de: entry }, ctx.locale)).join(", ") || null;
    }
    case "checkbox":
      return value === true ? ctx.t("yes") : ctx.t("no");
    case "relationship": {
      const ids = (Array.isArray(value) ? value : [value]).filter((entry): entry is string => typeof entry === "string");
      const items = ids.flatMap((id) => (ctx.relations[id] ? [{ id, ...ctx.relations[id] }] : []));
      if (items.length === 0) {
        return null;
      }
      return (
        <span className="l-facts__links">
          {items.map((item, index) => (
            <span key={item.id}>
              {item.href ? <a href={item.href}>{item.label}</a> : item.label}
              {index < items.length - 1 ? ", " : null}
            </span>
          ))}
        </span>
      );
    }
    default:
      return null;
  }
}

/** Felder eines Eintrags: einfache Felder als Liste, Texte, Bilder, Gruppen und Listen als eigene Abschnitte. */
export function CustomFields({ fields, doc, ctx, prefix = "", skip = new Set<string>(), level = 2 }: { fields: readonly CustomField[]; doc: Doc; ctx: FieldContext; prefix?: string; skip?: ReadonlySet<string>; level?: 2 | 3 | 4 }) {
  const Heading = level === 2 ? "h2" : level === 3 ? "h3" : "h4";
  const blocks: ReactNode[] = [];
  let facts: ReactNode[] = [];
  const flush = () => {
    if (facts.length > 0) {
      blocks.push(
        <dl key={`facts-${String(blocks.length)}`} className="l-facts">
          {facts}
        </dl>,
      );
      facts = [];
    }
  };
  for (const field of fields) {
    if (skip.has(field.id)) {
      continue;
    }
    const value = doc[field.name];
    const path = `${prefix}${field.name}`;
    const label = labelIn(field.label, ctx.locale);
    const editable = ctx.mark.on;
    if (field.type === "richText") {
      if (isEmpty(value) && !editable) {
        continue;
      }
      flush();
      blocks.push(
        <section key={field.id} className="l-custom__section">
          <Heading className="l-custom__heading">{label}</Heading>
          <RichText value={isRichText(value) ? value : null} headingOffset={level} mark={ctx.mark.field(ctx.ref, path, { placeholder: labelIn(field.label, "de") })} editable={editable} />
        </section>,
      );
    } else if (field.type === "image") {
      if (!isImage(value)) {
        continue;
      }
      flush();
      blocks.push(
        <figure key={field.id} className="l-custom__figure" {...ctx.mark.field(ctx.ref, path)}>
          <Picture image={value} sizes="(min-width: 960px) 760px, 100vw" className="l-custom__image" />
        </figure>,
      );
    } else if (field.type === "group") {
      const group = (value && typeof value === "object" ? value : {}) as Doc;
      flush();
      blocks.push(
        <section key={field.id} className="l-custom__section">
          <Heading className="l-custom__heading">{label}</Heading>
          <CustomFields fields={field.fields ?? []} doc={group} ctx={ctx} prefix={`${path}.`} level={level === 4 ? 4 : ((level + 1) as 3 | 4)} />
        </section>,
      );
    } else if (field.type === "list") {
      const items = Array.isArray(value) ? (value as Doc[]) : [];
      if (items.length === 0) {
        continue;
      }
      flush();
      const single = (field.fields ?? []).length === 1 ? field.fields?.[0] : undefined;
      blocks.push(
        <section key={field.id} className="l-custom__section">
          <Heading className="l-custom__heading">{label}</Heading>
          {single && single.type !== "group" && single.type !== "list" && single.type !== "richText" && single.type !== "image" ? (
            <ul className="l-custom__list">
              {items.map((item, index) => (
                <li key={typeof item.id === "string" ? item.id : String(index)}>
                  <SimpleValue field={single} value={item[single.name]} ctx={ctx} path={`${path}.${String(index)}.${single.name}`} />
                </li>
              ))}
            </ul>
          ) : (
            <ol className="l-custom__items">
              {items.map((item, index) => (
                <li key={typeof item.id === "string" ? item.id : String(index)} className="l-custom__item">
                  <CustomFields fields={field.fields ?? []} doc={item} ctx={ctx} prefix={`${path}.${String(index)}.`} level={level === 4 ? 4 : ((level + 1) as 3 | 4)} />
                </li>
              ))}
            </ol>
          )}
        </section>,
      );
    } else {
      if (isEmpty(value) && !(editable && field.type === "text") && field.type !== "checkbox") {
        continue;
      }
      facts.push(
        <div key={field.id} className="l-facts__row">
          <dt>{label}</dt>
          <dd>
            <SimpleValue field={field} value={value} ctx={ctx} path={path} />
          </dd>
        </div>,
      );
    }
  }
  flush();
  return <>{blocks}</>;
}

function summaryOf(definition: CustomTypeDefinition, doc: Doc): string | null {
  const name = topFieldName(definition, definition.site?.summaryField);
  return name ? plainText(doc[name]) : null;
}

function imageOf(definition: CustomTypeDefinition, doc: Doc): MediaRef | null {
  const name = topFieldName(definition, definition.site?.imageField) ?? definition.fields.find((field) => field.type === "image")?.name;
  const value = name ? doc[name] : undefined;
  return isImage(value) ? value : null;
}

/** Karte eines Eintrags (Übersicht und Block «Einträge»). */
export function CustomCard({ definition, doc, locale, t, mark, headingLevel = 3 }: { definition: CustomTypeDefinition; doc: CustomDoc; locale: Locale; t: Translate; mark: Marker; headingLevel?: 2 | 3 }) {
  const Title = headingLevel === 2 ? "h2" : "h3";
  const title = customTitle(definition, doc) ?? labelIn(definition.labels.singular, locale);
  const path = customHref(definition, doc);
  const href = path ? localizeHref(path, locale) : null;
  const image = imageOf(definition, doc);
  const summary = summaryOf(definition, doc);
  return (
    <article className="l-post-card" {...mark.entry({ collection: definition.slug, id: doc.id }, { label: title, status: doc.status })}>
      {image ? <Picture image={image} sizes="(min-width: 960px) 360px, 100vw" className="l-post-card__image" decorative /> : null}
      <div className="l-post-card__body">
        <Title className="l-post-card__title">{href ? <a href={href}>{title}</a> : title}</Title>
        {summary ? <p className="l-post-card__excerpt">{summary}</p> : null}
        {href ? (
          <a className="l-more" href={href} aria-label={`${t("readMore")}: ${title}`}>
            {t("readMore")}
            <ArrowRight className="l-icon l-icon--sm" aria-hidden />
          </a>
        ) : null}
      </div>
    </article>
  );
}

/** Übersicht unter /<adresse> (seitenweise mit ?seite=2). */
export function CustomIndex({ definition, result, page, locale, t, mark }: { definition: CustomTypeDefinition; result: { docs: CustomDoc[]; totalPages: number }; page: number; locale: Locale; t: Translate; mark: Marker }) {
  const title = labelIn(definition.labels.plural, locale);
  const base = `/${definition.site?.path ?? definition.slug}`;
  const href = (number: number) => localizeHref(number > 1 ? `${base}?seite=${String(number)}` : base, locale);
  return (
    <>
      <header className="l-page-head">
        <h1 className="l-page-head__title">{title}</h1>
      </header>
      <section className="l-section l-section--wide" aria-label={title}>
        {result.docs.length === 0 ? (
          <p className="l-empty">{t("noEntries")}</p>
        ) : (
          <div className="l-posts">
            {result.docs.map((doc) => (
              <CustomCard key={doc.id} definition={definition} doc={doc} locale={locale} t={t} mark={mark} headingLevel={2} />
            ))}
          </div>
        )}
        {result.totalPages > 1 ? (
          <nav className="l-pager" aria-label={t("entriesNav", { list: title })}>
            {page > 1 ? (
              <a className="l-button l-button--secondary" href={href(page - 1)}>
                {t("previousPage")}
              </a>
            ) : null}
            {page < result.totalPages ? (
              <a className="l-button l-button--secondary" href={href(page + 1)}>
                {t("nextPage")}
              </a>
            ) : null}
          </nav>
        ) : null}
      </section>
    </>
  );
}

export function customIndexMetadata(definition: CustomTypeDefinition, locale: Locale): Metadata {
  return { title: labelIn(definition.labels.plural, locale), alternates: alternates(`/${definition.site?.path ?? definition.slug}`, locale, "all") };
}

export function customEntryMetadata(definition: CustomTypeDefinition, doc: CustomDoc, locale: Locale, translations: readonly Locale[]): Metadata {
  const title = customTitle(definition, doc) ?? labelIn(definition.labels.singular, locale);
  const description = summaryOf(definition, doc) ?? undefined;
  const image = imageOf(definition, doc)?.sources.filter((source) => source.format === "webp").find((source) => source.width >= 1200);
  return {
    title,
    description,
    alternates: alternates(customHref(definition, doc) ?? "/", locale, translations),
    openGraph: { title, description, type: "article", locale: REGION[locale].og, ...(image ? { images: [{ url: image.url, width: image.width, height: image.height }] } : {}) },
  };
}

/** Seite eines Eintrags: Titel, Kurztext und Bild oben, danach alle übrigen Felder. */
export function CustomEntryView({ definition, doc, relations, locale, t, mark }: { definition: CustomTypeDefinition; doc: CustomDoc; relations: RelationLabels; locale: Locale; t: Translate; mark: Marker }) {
  const ref: DocRef = { collection: definition.slug, id: doc.id };
  const titleName = topFieldName(definition, definition.titleField) ?? definition.fields.find((field) => field.type === "text")?.name;
  const titleField = definition.fields.find((field) => field.name === titleName);
  const summaryField = definition.fields.find((field) => field.id === definition.site?.summaryField);
  const imageField = definition.fields.find((field) => field.id === definition.site?.imageField);
  const title = customTitle(definition, doc);
  const image = imageField ? doc[imageField.name] : undefined;
  const skip = new Set([titleField?.id, definition.site?.slugField, imageField?.id, summaryField?.type === "text" ? summaryField.id : undefined].filter((id): id is string => id !== undefined));
  const list = labelIn(definition.labels.plural, locale);
  return (
    <article className="l-post l-custom" {...mark.entry(ref, { primary: true, label: title ?? labelIn(definition.labels.singular, "de") })}>
      <a className="l-back" href={localizeHref(`/${definition.site?.path ?? definition.slug}`, locale)}>
        <ArrowLeft className="l-icon l-icon--sm" aria-hidden />
        {t("backToList", { list })}
      </a>
      <header className="l-page-head l-post__head">
        <h1 className="l-page-head__title" {...(titleName ? mark.field(ref, titleName, { placeholder: titleField ? labelIn(titleField.label, "de") : "Titel" }) : {})}>
          {title ?? labelIn(definition.labels.singular, locale)}
        </h1>
        {summaryField?.type === "text" && (doc[summaryField.name] || mark.on) ? (
          <p className="l-page-head__intro" {...mark.field(ref, summaryField.name, { placeholder: labelIn(summaryField.label, "de") })}>
            {typeof doc[summaryField.name] === "string" ? (doc[summaryField.name] as string) : null}
          </p>
        ) : null}
      </header>
      {imageField && isImage(image) ? (
        <div className="l-post__cover" {...mark.field(ref, imageField.name)}>
          <Picture image={image} sizes="(min-width: 960px) 900px, 100vw" className="l-post__image" priority />
        </div>
      ) : null}
      <div className="l-section l-section--text l-custom__body">
        <CustomFields fields={definition.fields} doc={doc} ctx={{ ref, mark, locale, t, relations }} skip={skip} />
      </div>
    </article>
  );
}

/** Inhalt eines eigenen Einzeleintrags (Block «Einzeleintrag»). */
export function CustomGlobalView({ definition, doc, relations, locale, t, mark, level }: { definition: CustomTypeDefinition; doc: Doc; relations: RelationLabels; locale: Locale; t: Translate; mark: Marker; level: 2 | 3 }) {
  const ref: DocRef = { global: definition.slug };
  return (
    <div className="l-custom" {...mark.entry(ref, { label: labelIn(definition.labels.singular, "de") })}>
      <CustomFields fields={definition.fields} doc={doc} ctx={{ ref, mark, locale, t, relations }} level={level === 2 ? 3 : 4} />
    </div>
  );
}
