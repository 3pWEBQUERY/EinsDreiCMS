import type { Metadata } from "next";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { cms } from "../../../src/cms";
import { Blocks, getMarker, getPage, getPost, getPosts, RichText } from "../../../src/site";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ path: string[] }>;
}

async function resolve(path: string[]) {
  const [first, second] = path;
  if (first === "blog" && path.length === 1) {
    return { kind: "blog" } as const;
  }
  if (first === "blog" && second && path.length === 2) {
    const post = await getPost(second);
    return post ? ({ kind: "post", post } as const) : null;
  }
  if (first && path.length === 1 && first !== "start") {
    const page = await getPage(first);
    return page ? ({ kind: "page", page } as const) : null;
  }
  return null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await resolve((await params).path);
  if (!found) {
    return { title: "Seite nicht gefunden", robots: { index: false } };
  }
  if (found.kind === "blog") {
    return { title: "Blog" };
  }
  return found.kind === "post"
    ? { title: found.post.title ?? "Blog", description: found.post.excerpt ?? undefined }
    : { title: found.page.title ?? "", description: found.page.description ?? undefined };
}

export default async function SitePage({ params }: Props) {
  const path = (await params).path.map((part) => decodeURIComponent(part));
  const found = await resolve(path);
  if (!found) {
    // Alte Adressen leiten weiter (Weiterleitungen entstehen auch automatisch beim Ändern einer Adresse).
    const [target] = (await cms.as(null).collections.redirects.find({ where: { from: { equals: `/${path.join("/")}` } }, limit: 1 })).docs;
    if (target?.to) {
      if (target.permanent) {
        permanentRedirect(target.to);
      }
      redirect(target.to);
    }
    notFound();
  }
  const mark = await getMarker();
  if (found.kind === "blog") {
    const posts = await getPosts();
    return (
      <section className="section">
        <h1>Blog</h1>
        {posts.length === 0 ? <p>Noch keine Beiträge.</p> : null}
        {posts.map((post) => (
          <article key={post.id} className="card">
            <h2>
              <a href={`/blog/${post.slug ?? ""}`}>{post.title}</a>
            </h2>
            {post.excerpt ? <p>{post.excerpt}</p> : null}
          </article>
        ))}
      </section>
    );
  }
  if (found.kind === "post") {
    const ref = { collection: "posts", id: found.post.id };
    return (
      <article className="section" {...mark.entry(ref, { primary: true, label: found.post.title ?? "Beitrag" })}>
        <p className="meta">{found.post.date}</p>
        <h1 {...mark.field(ref, "title")}>{found.post.title}</h1>
        <div {...mark.field(ref, "body")}>
          <RichText value={found.post.body} />
        </div>
      </article>
    );
  }
  return (
    <>
      <h1 className="title" {...mark.field({ collection: "pages", id: found.page.id }, "title", { placeholder: "Titel" })}>
        {found.page.title}
      </h1>
      <Blocks page={found.page} mark={mark} />
    </>
  );
}
