/**
 * Daten und Darstellung der öffentlichen Seite. Besucher lesen nur Veröffentlichtes; angemeldete
 * Bearbeitende sehen den Arbeitsstand und erhalten den Live-Editor (Markierungen über `mark`).
 */
import type { Marker } from "@einsdrei/cms-editor";
import { createMarker, getEditorUser } from "@einsdrei/cms-editor";
import { latestPosts, postBySlug } from "@einsdrei/cms-module-blog";
import { cache, type ReactNode } from "react";
import { cms } from "./cms";

export const getEditor = cache(() => getEditorUser(cms));
export const getMarker = cache(async () => createMarker((await getEditor()) !== null));

async function reader() {
  const user = await getEditor();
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

/** Blöcke einer Seite; erster Block ohne Seitentitel trägt keine eigene Hauptüberschrift. */
export function Blocks({ page, mark }: { page: Page; mark: Marker }) {
  const ref = { collection: "pages", id: page.id };
  return (
    <>
      {page.content.map((block, index) => (
        <section key={block.id} className="section" {...mark.block(ref, `content.${String(index)}`)}>
          {block.heading || mark.on ? (
            <h2 {...mark.field(ref, `content.${String(index)}.heading`, { placeholder: "Überschrift (optional)" })}>{block.heading}</h2>
          ) : null}
          <div {...mark.field(ref, `content.${String(index)}.body`, { placeholder: "Text" })}>
            <RichText value={block.body} />
          </div>
        </section>
      ))}
    </>
  );
}
