/**
 * Einmalig (Etappe 5): Startseite auf Englisch, Französisch und Italienisch – als Entwurf.
 * Sichtbar wird eine Sprache erst, wenn jemand sie in der Verwaltung oder im Live-Editor
 * (z. B. unter /fr) prüft und veröffentlicht.
 *
 * Sicherheitsnetz: Das Skript übersetzt nur, wenn die deutschen Texte genau die erwarteten sind
 * (sonst bricht es ab), und lässt Sprachen aus, die schon eine eigene Fassung oder einen Entwurf haben.
 *
 *   pnpm --filter lollis exec node --import jiti/register scripts/uebersetzung-startseite.ts
 */
import { cms } from "../src/cms";

type Locale = "en" | "fr" | "it";

/** Deutsche Ausgangstexte pro Block (Typ, Feld → Text); weicht einer ab, wird nichts übersetzt. */
const GERMAN = {
  hero: { eyebrow: "Ein Bordell in Bad Zurzach", heading: "Tauchen Sie ein in ein Meer von Vergnügen" },
  profiles: { heading: "Diese Mädchen sind heute verfügbar" },
  text: { heading: "Willkommen bei Lollis" },
  imageText: { heading: "Lollis Zimmer" },
  gallery: { heading: "Ambiente" },
  testimonials: { heading: "Bewertungen" },
  visit: { heading: "Kontakte und Standort" },
} as const;

const paragraphs = (...texts: string[]) => ({ type: "doc", content: texts.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })) });

const TRANSLATIONS: Record<Locale, { seoTitle: string; seoDescription: string; blocks: Record<keyof typeof GERMAN, Record<string, unknown>> }> = {
  en: {
    seoTitle: "Lollis – Erotic pleasure in Bad Zurzach",
    seoDescription: "Lollis in Bad Zurzach is not an ordinary brothel, sauna or sex club – it is the address for sensual erotic pleasure, close to Zurich, Baden and Waldshut.",
    blocks: {
      hero: { eyebrow: "A brothel in Bad Zurzach", heading: "Dive into a sea of pleasure", primary: { label: "Girls this week" }, secondary: { label: "Prices" } },
      profiles: {
        heading: "These girls are available today",
        intro: "The girls in the gallery below are available this week. Each card has all the information you need, including the services offered.",
        action: { label: "All girls this week" },
      },
      text: {
        heading: "Welcome to Lollis",
        body: paragraphs(
          "Lollis in Bad Zurzach is not an ordinary brothel, FKK, sex or sauna club. Lollis is the address for sensual erotic pleasure. Our guests come from Waldshut-Tiengen, Freiburg, Laufenburg, Bad Säckingen, Rheinfelden, Koblenz, Winterthur, Brugg, Baden, Schaffhausen and Zurich.",
          "The modern, well-kept and cosy ambience whets your appetite for more and offers you space for your own personal erotic adventure.",
        ),
      },
      imageText: {
        heading: "Rooms at Lollis",
        body: paragraphs("Lollis has several cosy rooms with pleasant furnishings: lamps, beds and furniture.", "Everything is as comfortable as possible, and nothing distracts from your games."),
        action: { label: "View the ambience" },
      },
      gallery: { heading: "Ambience", action: { label: "All photos" } },
      testimonials: { heading: "Reviews" },
      visit: { heading: "Contact and location" },
    },
  },
  fr: {
    seoTitle: "Lollis – Érotisme à Bad Zurzach",
    seoDescription: "Lollis à Bad Zurzach n’est pas un bordel, un sauna ou un club comme les autres : c’est l’adresse de l’érotisme sensuel, près de Zurich, Baden et Waldshut.",
    blocks: {
      hero: { eyebrow: "Une maison close à Bad Zurzach", heading: "Plongez dans un océan de plaisir", primary: { label: "Girls cette semaine" }, secondary: { label: "Tarifs" } },
      profiles: {
        heading: "Ces filles sont disponibles aujourd’hui",
        intro: "Les filles de la galerie ci-dessous sont disponibles cette semaine. Chaque fiche contient toutes les informations utiles, y compris les services proposés.",
        action: { label: "Toutes les girls de la semaine" },
      },
      text: {
        heading: "Bienvenue chez Lollis",
        body: paragraphs(
          "Lollis à Bad Zurzach n’est pas un bordel, un club FKK, un sex-club ou un sauna-club ordinaire. Lollis est l’adresse de l’érotisme sensuel. Nos clients viennent de Waldshut-Tiengen, Fribourg-en-Brisgau, Laufenburg, Bad Säckingen, Rheinfelden, Koblenz, Winterthour, Brugg, Baden, Schaffhouse et Zurich.",
          "L’ambiance moderne, soignée et chaleureuse donne envie de plus et vous offre l’espace pour votre propre aventure érotique.",
        ),
      },
      imageText: {
        heading: "Les chambres de Lollis",
        body: paragraphs("La maison Lollis dispose de plusieurs chambres chaleureuses à l’aménagement agréable : lampes, lits, mobilier.", "Tout est aussi confortable que possible et rien ne vous distrait de vos jeux."),
        action: { label: "Découvrir l’ambiance" },
      },
      gallery: { heading: "Ambiance", action: { label: "Toutes les photos" } },
      testimonials: { heading: "Avis" },
      visit: { heading: "Contact et accès" },
    },
  },
  it: {
    seoTitle: "Lollis – Erotismo a Bad Zurzach",
    seoDescription: "Lollis a Bad Zurzach non è un bordello, una sauna o un club qualunque: è l’indirizzo per un erotismo sensuale, vicino a Zurigo, Baden e Waldshut.",
    blocks: {
      hero: { eyebrow: "Una casa di piacere a Bad Zurzach", heading: "Immergetevi in un mare di piacere", primary: { label: "Girls questa settimana" }, secondary: { label: "Prezzi" } },
      profiles: {
        heading: "Queste ragazze sono disponibili oggi",
        intro: "Le ragazze nella galleria qui sotto sono disponibili questa settimana. Ogni scheda contiene tutte le informazioni necessarie, compresi i servizi offerti.",
        action: { label: "Tutte le girls della settimana" },
      },
      text: {
        heading: "Benvenuti da Lollis",
        body: paragraphs(
          "Lollis a Bad Zurzach non è un comune bordello, club FKK, sex club o club con sauna. Lollis è l’indirizzo per un erotismo sensuale. I nostri ospiti arrivano da Waldshut-Tiengen, Friburgo, Laufenburg, Bad Säckingen, Rheinfelden, Koblenz, Winterthur, Brugg, Baden, Sciaffusa e Zurigo.",
          "L’ambiente moderno, curato e accogliente invoglia a volere di più e vi offre spazi per la vostra personale avventura erotica.",
        ),
      },
      imageText: {
        heading: "Le camere di Lollis",
        body: paragraphs("La casa Lollis dispone di diverse camere accoglienti, arredate con gusto: lampade, letti, mobili.", "Tutto è il più comodo possibile e nulla vi distrae dai vostri giochi."),
        action: { label: "Scopri l’ambiente" },
      },
      gallery: { heading: "Ambiente", action: { label: "Tutte le foto" } },
      testimonials: { heading: "Recensioni" },
      visit: { heading: "Contatti e posizione" },
    },
  },
};

/** Gelesene Bilder (mit URL und Grössen) zurück in ihre ID, wie sie gespeichert wird. */
function toStored(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(toStored);
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (typeof record.id === "string" && Array.isArray(record.sources)) {
      return record.id;
    }
    return Object.fromEntries(Object.entries(record).map(([key, entry]) => [key, toStored(entry)]));
  }
  return value;
}

function merge(base: Record<string, unknown>, patch: Record<string, unknown>): Record<string, unknown> {
  const result = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    const current = result[key];
    result[key] =
      value && typeof value === "object" && !Array.isArray(value) && current && typeof current === "object" && !("type" in value)
        ? merge(current as Record<string, unknown>, value as Record<string, unknown>)
        : value;
  }
  return result;
}

async function main(): Promise<void> {
  const pages = cms.system.collections.pages;
  const [start] = (await pages.find({ where: { slug: { equals: "start" } }, limit: 1 })).docs;
  if (!start) {
    process.stdout.write("Übersetzung Startseite: keine Startseite – nichts zu tun.\n");
    return;
  }
  const german = await pages.findById(start.id, { locale: "de" });
  if (!german) {
    return;
  }
  const blocks = german.content as Record<string, unknown>[];
  for (const [type, fields] of Object.entries(GERMAN)) {
    const block = blocks.find((candidate) => candidate.type === type);
    for (const [name, text] of Object.entries(fields)) {
      if (block?.[name] !== text) {
        throw new Error(`Deutscher Text weicht ab (${type}.${name}) – bitte Übersetzung prüfen, nichts geändert.`);
      }
    }
  }
  for (const locale of ["en", "fr", "it"] as const) {
    const own = await pages.findById(start.id, { locale, fallback: false });
    const working = await pages.findById(start.id, { locale, fallback: false, draft: true });
    if (own?.title || working?.title) {
      process.stdout.write(`Übersetzung Startseite (${locale}): schon vorhanden – ausgelassen.\n`);
      continue;
    }
    const translation = TRANSLATIONS[locale];
    const content = blocks.map((block) => {
      const patch = translation.blocks[block.type as keyof typeof GERMAN] as Record<string, unknown> | undefined;
      return toStored(patch ? merge(block, patch) : block);
    });
    await pages.update({
      id: start.id,
      locale,
      // Ohne «published»: Die Seite bleibt, wie sie ist; die Übersetzung liegt als Entwurf daneben.
      data: {
        title: german.title,
        content,
        seo: { title: translation.seoTitle, description: translation.seoDescription, image: german.seo.image?.id ?? null },
      } as never,
    });
    process.stdout.write(`Übersetzung Startseite (${locale}): als Entwurf gespeichert.\n`);
  }
}

main()
  .catch((error: unknown) => {
    process.stderr.write(`Übersetzung abgebrochen: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  })
  .finally(() => {
    void cms.close();
  });
