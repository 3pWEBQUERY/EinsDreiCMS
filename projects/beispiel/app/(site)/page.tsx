import type { Metadata } from "next";
import { Blocks, getMarker, getPage } from "../../src/site";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const page = await getPage("start");
  return page ? { title: { absolute: page.title ?? "Beispiel" }, description: page.description ?? undefined } : {};
}

export default async function Home() {
  const [page, mark] = await Promise.all([getPage("start"), getMarker()]);
  if (!page) {
    return (
      <section className="section">
        <h1>{"Beispiel"}</h1>
        <p>
          Noch keine Startseite. In der <a href="/admin">Verwaltung</a> eine Seite mit der Adresse «start» anlegen und veröffentlichen.
        </p>
      </section>
    );
  }
  return (
    <>
      <h1 className="title" {...mark.field({ collection: "pages", id: page.id }, "title", { placeholder: "Titel" })}>
        {page.title}
      </h1>
      <Blocks page={page} mark={mark} />
    </>
  );
}
