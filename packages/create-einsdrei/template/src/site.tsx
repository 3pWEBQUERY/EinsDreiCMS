/**
 * Daten und Darstellung der öffentlichen Seite. Besucher lesen nur Veröffentlichtes; angemeldete
 * Bearbeitende sehen den Arbeitsstand und erhalten den Live-Editor (Markierungen über `mark`).
 */
import { topFieldName, type CustomField, type CustomTypeDefinition, type MediaRef } from "@einsdrei/cms";
import type { DocRef, Marker } from "@einsdrei/cms-editor";
import { createMarker, getEditorUser } from "@einsdrei/cms-editor";
import { latestPosts, postBySlug } from "@einsdrei/cms-module-blog";
import { cache, type ReactNode } from "react";
import { cms } from "./cms";

export const getEditor = cache(() => getEditorUser(cms));
export const getMarker = cache(async () => createMarker((await getEditor()) !== null));

/** Eigene Inhaltstypen aus der Verwaltung: aktuellen Stand laden, einmal pro Anfrage. */
const ready = cache(() => cms.ready());

async function reader() {
  const [user] = await Promise.all([getEditor(), ready()]);
  return { api: user ? cms.as(user) : cms.as(null), staff: user !== null };
}

export const getPage = cache(async (slug: string) => {
  const { api, staff } = await reader();
  const [found] = (await api.collections.pages.find({ where: { slug: { equals: slug } }, limit: 1 })).docs;
  if (!found) {
    return null;
  }
  return staff ? ((await api.collections.pages.findById(found.id, { draft: true })) ?? found) : found;
});

export type Page = NonNullable<Awaited<ReturnType<typeof getPage>>>;
export type Post = NonNullable<Awaited<ReturnType<typeof cms.system.collections.posts.findById>>>;

export async function getPosts(limit = 20) {
  const { api } = await reader();
  return (await latestPosts(api, { limit })).docs as unknown as Post[];
}

export async function getPost(slug: string) {
  const { api } = await reader();
  return (await postBySlug(api, slug)) as unknown as Post | null;
}

// ---------------------------------------------------------------------------------------------
// Eigene Inhaltstypen und Einzeleinträge (in der Verwaltung unter «Inhaltsmodell» angelegt)
// ---------------------------------------------------------------------------------------------

export type CustomDoc = Record<string, unknown> & { id: string; updatedAt: Date };

export async function getCustomTypes(): Promise<readonly CustomTypeDefinition[]> {
  await ready();
  return cms.config.custom;
}

/** Inhaltstyp mit eigenen Seiten unter `/<path>`. */
export async function getCustomTypeByPath(path: string) {
  return (await getCustomTypes()).find((definition) => definition.kind === "collection" && definition.site?.path === path) ?? null;
}

export async function getCustomType(slug: string) {
  return (await getCustomTypes()).find((definition) => definition.slug === slug) ?? null;
}

export function customTitle(definition: CustomTypeDefinition, doc: Record<string, unknown>): string | null {
  const name = topFieldName(definition, definition.titleField) ?? definition.fields.find((field) => field.type === "text")?.name;
  const value = name ? doc[name] : undefined;
  return typeof value === "string" && value ? value : null;
}

export function customHref(definition: CustomTypeDefinition, doc: Record<string, unknown>): string | null {
  const name = definition.site ? topFieldName(definition, definition.site.slugField) : undefined;
  const value = name ? doc[name] : undefined;
  return definition.site && typeof value === "string" && value ? `/${definition.site.path}/${value}` : null;
}

export async function getCustomEntries(definition: CustomTypeDefinition, limit = 50) {
  const { api, staff } = await reader();
  const collection = api.collection(definition.slug);
  if (!collection) {
    return [];
  }
  // Reihenfolge aus dem Inhaltsmodell (Verwaltung → Inhaltsmodell → «Reihenfolge auf der Website»).
  const sortName = definition.sort ? (definition.sort.field === "createdAt" ? "createdAt" : topFieldName(definition, definition.sort.field)) : (topFieldName(definition, definition.titleField) ?? definition.fields.find((field) => field.type === "text")?.name);
  const sort = sortName ? [definition.sort?.direction === "desc" ? `-${sortName}` : sortName] : ["-createdAt"];
  const docs = (await collection.find({ limit, sort })).docs as CustomDoc[];
  return staff ? Promise.all(docs.map(async (doc) => ((await collection.findById(doc.id, { draft: true })) as CustomDoc | null) ?? doc)) : docs;
}

export async function getCustomEntry(definition: CustomTypeDefinition, address: string) {
  const { api, staff } = await reader();
  const collection = api.collection(definition.slug);
  const slugName = definition.site ? topFieldName(definition, definition.site.slugField) : undefined;
  if (!collection || !slugName) {
    return null;
  }
  const [found] = (await collection.find({ where: { [slugName]: { equals: address } }, limit: 1 })).docs;
  if (!found) {
    return null;
  }
  return ((staff ? await collection.findById(found.id, { draft: true }) : null) ?? found) as CustomDoc;
}

export async function getCustomGlobal(definition: CustomTypeDefinition) {
  const { api, staff } = await reader();
  return ((await api.global(definition.slug)?.get({ draft: staff })) ?? null) as Record<string, unknown> | null;
}

type RichNode = { type: string; text?: string; marks?: { type: string }[]; attrs?: Record<string, unknown>; content?: RichNode[] };

/** Rich-Text (Tiptap-JSON) als HTML-Elemente. */
export function RichText({ value }: { value: unknown }): ReactNode {
  const doc = value as RichNode | null;
  if (!doc?.content) {
    return null;
  }
  const render = (node: RichNode, key: number): ReactNode => {
    const children = node.content?.map(render);
    switch (node.type) {
      case "paragraph":
        return <p key={key}>{children}</p>;
      case "heading":
        return node.attrs?.level === 3 ? <h3 key={key}>{children}</h3> : <h2 key={key}>{children}</h2>;
      case "bulletList":
        return <ul key={key}>{children}</ul>;
      case "orderedList":
        return <ol key={key}>{children}</ol>;
      case "listItem":
        return <li key={key}>{children}</li>;
      case "hardBreak":
        return <br key={key} />;
      case "text": {
        let text: ReactNode = node.text ?? "";
        for (const mark of node.marks ?? []) {
          text = mark.type === "bold" ? <strong>{text}</strong> : mark.type === "italic" ? <em>{text}</em> : text;
        }
        return <span key={key}>{text}</span>;
      }
      default:
        return <span key={key}>{children}</span>;
    }
  };
  return <div className="prose">{doc.content.map(render)}</div>;
}

function isImage(value: unknown): value is MediaRef {
  return typeof value === "object" && value !== null && Array.isArray((value as { sources?: unknown }).sources);
}

/** Wert eines einfachen Felds als Text. */
function valueText(field: CustomField, value: unknown): string | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  switch (field.type) {
    case "checkbox":
      return value === true ? "Ja" : "Nein";
    case "select":
      return (Array.isArray(value) ? value : [value]).map((entry) => field.options?.find((option) => option.value === entry)?.label.de ?? String(entry)).join(", ");
    case "number":
      return new Intl.NumberFormat("de-CH").format(Number(value));
    case "date":
      return field.mode === "date" ? new Intl.DateTimeFormat("de-CH", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${String(value)}T00:00:00Z`)) : new Intl.DateTimeFormat("de-CH", { dateStyle: "long", timeStyle: "short" }).format(new Date(String(value)));
    case "relationship":
      return null;
    default:
      return typeof value === "string" ? value : null;
  }
}

/** Alle Felder eines Eintrags in der Reihenfolge der Definition. Texte lassen sich live bearbeiten. */
export function CustomFields({ fields, doc, docRef: ref, mark, prefix = "", skip = [] }: { fields: readonly CustomField[]; doc: Record<string, unknown>; docRef: DocRef; mark: Marker; prefix?: string; skip?: readonly string[] }) {
  return (
    <>
      {fields
        .filter((field) => !skip.includes(field.id))
        .map((field) => {
          const value = doc[field.name];
          const path = `${prefix}${field.name}`;
          switch (field.type) {
            case "richText":
              return value || mark.on ? (
                <section key={field.id}>
                  <h2>{field.label.de}</h2>
                  <div {...mark.field(ref, path, { placeholder: field.label.de })}>
                    <RichText value={value} />
                  </div>
                </section>
              ) : null;
            case "image":
              return isImage(value) ? <img key={field.id} src={value.url} alt={value.alt} width={value.width} height={value.height} {...mark.field(ref, path)} /> : null;
            case "group":
              return (
                <section key={field.id}>
                  <h2>{field.label.de}</h2>
                  <CustomFields fields={field.fields ?? []} doc={(value ?? {}) as Record<string, unknown>} docRef={ref} mark={mark} prefix={`${path}.`} />
                </section>
              );
            case "list":
              return Array.isArray(value) && value.length > 0 ? (
                <section key={field.id}>
                  <h2>{field.label.de}</h2>
                  <ul>
                    {(value as Record<string, unknown>[]).map((item, index) => (
                      <li key={typeof item.id === "string" ? item.id : String(index)}>
                        <CustomFields fields={field.fields ?? []} doc={item} docRef={ref} mark={mark} prefix={`${path}.${String(index)}.`} />
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null;
            default: {
              const text = valueText(field, value);
              if (text === null && !(mark.on && field.type === "text")) {
                return null;
              }
              return (
                <p key={field.id}>
                  <strong>{`${field.label.de}: `}</strong>
                  <span {...(field.type === "text" ? mark.field(ref, path, { placeholder: field.label.de }) : {})}>{text}</span>
                </p>
              );
            }
          }
        })}
    </>
  );
}

/** Karte eines Eintrags (Übersicht und Block «Einträge»). */
export function CustomCard({ definition, doc, mark }: { definition: CustomTypeDefinition; doc: CustomDoc; mark: Marker }) {
  const title = customTitle(definition, doc) ?? definition.labels.singular.de;
  const href = customHref(definition, doc);
  return (
    <article className="card" {...mark.entry({ collection: definition.slug, id: doc.id }, { label: title })}>
      <h2>{href ? <a href={href}>{title}</a> : title}</h2>
    </article>
  );
}

async function EntriesBlock({ heading, slug, limit, mark }: { heading: string | null; slug: string | null; limit: number | null; mark: Marker }) {
  const definition = slug ? await getCustomType(slug) : null;
  if (definition?.kind !== "collection") {
    return mark.on ? <p className="meta">Einträge: Inhaltstyp wählen (Verwaltung, «Inhaltsmodell»). Für Besucher unsichtbar.</p> : null;
  }
  const docs = await getCustomEntries(definition, limit ?? 6);
  return (
    <>
      {docs.map((doc) => (
        <CustomCard key={doc.id} definition={definition} doc={doc} mark={mark} />
      ))}
      {docs.length === 0 && mark.on ? <p className="meta">Noch keine Einträge veröffentlicht. Für Besucher unsichtbar.</p> : null}
      {heading === null && definition.site ? <a href={`/${definition.site.path}`}>Alle anzeigen</a> : null}
    </>
  );
}

async function SingleBlock({ slug, mark }: { slug: string | null; mark: Marker }) {
  const definition = slug ? await getCustomType(slug) : null;
  const doc = definition?.kind === "global" ? await getCustomGlobal(definition) : null;
  if (!definition || !doc) {
    return mark.on ? <p className="meta">Einzeleintrag wählen (Verwaltung, «Inhaltsmodell»). Für Besucher unsichtbar.</p> : null;
  }
  return <CustomFields fields={definition.fields} doc={doc} docRef={{ global: definition.slug }} mark={mark} />;
}

/** Blöcke einer Seite. */
export function Blocks({ page, mark }: { page: Page; mark: Marker }) {
  const ref = { collection: "pages", id: page.id };
  return (
    <>
      {page.content.map((block, index) => (
        <section key={block.id} className="section" {...mark.block(ref, `content.${String(index)}`)}>
          {block.heading || mark.on ? (
            <h2 {...mark.field(ref, `content.${String(index)}.heading`, { placeholder: "Überschrift (optional)" })}>{block.heading}</h2>
          ) : null}
          {block.type === "text" ? (
            <div {...mark.field(ref, `content.${String(index)}.body`, { placeholder: "Text" })}>
              <RichText value={block.body} />
            </div>
          ) : block.type === "entries" ? (
            <EntriesBlock heading={block.heading} slug={(block as { contentType?: string | null }).contentType ?? null} limit={block.limit} mark={mark} />
          ) : (
            <SingleBlock slug={(block as { contentType?: string | null }).contentType ?? null} mark={mark} />
          )}
        </section>
      ))}
    </>
  );
}
