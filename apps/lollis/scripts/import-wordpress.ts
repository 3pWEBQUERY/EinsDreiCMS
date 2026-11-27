/**
 * Einmaliger Import der bisherigen WordPress-Seite lollis.ch: Texte, Bilder, Profile,
 * Preise, FAQ, Kundenstimmen, Stellen, Firmendaten und Weiterleitungen der alten Adressen.
 *
 *   pnpm --filter lollis import:wordpress            (DATABASE_URL, Medienspeicher wie die App)
 *   pnpm --filter lollis import:wordpress --probe    (nur lesen und zusammenfassen, nichts speichern)
 *   pnpm --filter lollis import:wordpress --falls-leer (nur, wenn noch nichts importiert ist; für den Deploy)
 *   pnpm --filter lollis import:wordpress --ab-seiten (nach einem Abbruch: Profile usw. sind da, nur Seiten und Weiterleitungen)
 *
 * Läuft nur in eine leere Datenbank (ohne Profile). Alles geht über die öffentliche Schnittstelle
 * des Kerns (cms.system), also mit derselben Validierung wie in der Verwaltung.
 */
import { generateJSON } from "@tiptap/html/server";
import StarterKit from "@tiptap/starter-kit";
import type { RichTextDocument } from "@einsdrei/cms";
import { cms } from "../src/cms";

const SOURCE = "https://lollis.ch";
const resumePages = process.argv.includes("--ab-seiten");
// Beim Fortsetzen werden die früheren Schritte nur gelesen (für Einleitungen und alte Adressen), nicht gespeichert.
let probe = process.argv.includes("--probe") || resumePages;

// ───────────── HTML-Hilfen ─────────────

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", laquo: "«", raquo: "»" };

function decode(text: string): string {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, code: string) => {
    if (code.startsWith("#x") || code.startsWith("#X")) {
      return String.fromCodePoint(Number.parseInt(code.slice(2), 16));
    }
    if (code.startsWith("#")) {
      return String.fromCodePoint(Number(code.slice(1)));
    }
    return ENTITIES[code.toLowerCase()] ?? match;
  });
}

function stripTags(html: string): string {
  return decode(html.replace(/<[^>]+>/g, " ")).replace(/[\s\u00a0]+/g, " ").trim();
}

/** Text in Zeilen, wie er im Browser erscheint (Absätze, Umbrüche, Listen). */
function lines(html: string): string[] {
  const cleaned = html
    // Ein abgeschnittener Ausschnitt kann mitten in einem Tag enden («<div id="copyright" class="»).
    .replace(/<[^>]*$/, "")
    .replace(/<(script|style|noscript|form)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|h\d|li|tr|div|td|th)>/gi, "\n");
  return cleaned
    .split("\n")
    .map(stripTags)
    .filter((line) => line.length > 0);
}

function between(html: string, start: string, end: string): string {
  const from = html.indexOf(start);
  if (from < 0) {
    throw new Error(`Abschnitt «${start}» nicht gefunden – hat sich die alte Seite geändert?`);
  }
  const to = html.indexOf(end, from + start.length);
  return html.slice(from + start.length, to < 0 ? undefined : to);
}

/** Inhaltsbereich einer Seite (ohne Kopf, Seitenleiste und Fusszeile). */
function contentArea(html: string): string {
  const start = html.indexOf("entry-page-wrapper");
  const candidates = [html.indexOf("footer-container", start), html.indexOf(">Dienstleistungen<", start)].filter((index) => index > start);
  if (start < 0 || candidates.length === 0) {
    throw new Error("Inhaltsbereich nicht gefunden.");
  }
  return html.slice(start, Math.min(...candidates));
}

const fullSize = (url: string) => !/-\d+x\d+\.(jpe?g|png|webp)$/i.test(url) && !url.endsWith("/logo.jpg");

function imageUrls(html: string): string[] {
  // Bilder stehen in src/data-src/href oder als CSS-Hintergrund (url(…)).
  const found = [...html.matchAll(/(?:(?:data-src|src|href)="|url\()(https:\/\/lollis\.ch\/wp-content\/uploads\/[^")]+\.(?:jpe?g|png|webp))/gi)].map((match) => match[1] ?? "");
  return [...new Set(found.filter(fullSize))];
}

const extensions = [StarterKit.configure({ heading: { levels: [2, 3] } })];

/** HTML → Rich-Text im Format des Editors (Überschriften auf Ebene 2 und 3). */
function richText(html: string): RichTextDocument | null {
  const cleaned = html
    .replace(/<(script|style|noscript|form|img|picture|iframe|video)[^>]*>([\s\S]*?<\/\1>)?/gi, "")
    .replace(/<h1([^>]*)>/gi, "<h2$1>")
    .replace(/<\/h1>/gi, "</h2>")
    .replace(/<h[4-6]([^>]*)>/gi, "<h3$1>")
    .replace(/<\/h[4-6]>/gi, "</h3>");
  const json = generateJSON(cleaned, extensions) as RichTextDocument;
  const content = json.content.filter((node) => !(node.type === "paragraph" && !node.content));
  return content.length > 0 ? { type: "doc", content } : null;
}

function paragraphs(texts: string[]): RichTextDocument {
  return { type: "doc", content: texts.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })) };
}

function bulletList(items: string[]) {
  return {
    type: "bulletList",
    content: items.map((text) => ({ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text }] }] })),
  };
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// ───────────── Abruf ─────────────

const cache = new Map<string, string>();

async function page(path: string): Promise<string> {
  const url = `${SOURCE}${path}`;
  const cached = cache.get(url);
  if (cached) {
    return cached;
  }
  const response = await fetch(url, { headers: { "user-agent": "EinsDrei-Import" } });
  if (!response.ok) {
    throw new Error(`${url}: HTTP ${String(response.status)}`);
  }
  const html = await response.text();
  cache.set(url, html);
  return html;
}

const uploaded = new Map<string, string>();
const folders = new Map<string, string>();

async function folder(name: string): Promise<string> {
  const known = folders.get(name);
  if (known) {
    return known;
  }
  const created = await cms.system.media.createFolder(name);
  folders.set(name, created.id);
  return created.id;
}

/**
 * Lädt ein Bild der alten Seite einmal in die Mediathek. Gibt es schon ein Bild mit diesem
 * Dateinamen (z. B. nach einem abgebrochenen Lauf), wird es wiederverwendet.
 * `null`, wenn die alte Seite das Bild nicht mehr hat (HTTP 404).
 */
async function image(url: string, alt: string, folderName: string): Promise<string | null> {
  const known = uploaded.get(url);
  if (known) {
    return known;
  }
  if (probe) {
    uploaded.set(url, url);
    return url;
  }
  const filename = decodeURIComponent(url.split("/").pop() ?? "bild.jpg");
  const existing = (await cms.system.media.find({ search: filename, limit: 20 })).docs.find((item) => item.filename === filename);
  if (existing) {
    uploaded.set(url, existing.id);
    return existing.id;
  }
  const response = await fetch(url, { headers: { "user-agent": "EinsDrei-Import" } });
  if (response.status === 404) {
    process.stdout.write(`\n  Fehlt auf der alten Seite (übersprungen): ${url}\n`);
    return null;
  }
  if (!response.ok) {
    throw new Error(`${url}: HTTP ${String(response.status)}`);
  }
  const item = await cms.system.media.upload({
    file: new Uint8Array(await response.arrayBuffer()),
    filename,
    alt,
    folderId: await folder(folderName),
  });
  uploaded.set(url, item.id);
  process.stdout.write(".");
  return item.id;
}

// ───────────── Wochenbeginn (Anwesenheit «Aktuelle Woche») ─────────────

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function currentWeek(): { from: string; until: string } {
  const now = new Date();
  const day = (now.getUTCDay() + 6) % 7; // Montag = 0
  const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - day));
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  return { from: isoDate(monday), until: isoDate(sunday) };
}

// ───────────── Profile ─────────────

interface ImportedProfile {
  oldPath: string;
  slug: string;
  name: string;
  status: "current" | "upcoming" | "inactive";
  images: number;
}

const DETAIL_KEYS: Record<string, string> = {
  Konfektion: "dressSize",
  Tattoo: "tattoo",
  Raucherin: "smoker",
  Alter: "age",
  Größe: "height",
  Oberweite: "bust",
  Piercing: "piercing",
  Schuhgrose: "shoeSize",
  Schuhgrösse: "shoeSize",
  Herkunft: "origin",
  Sprachen: "languages",
};

function section(html: string, title: string): string | undefined {
  const marker = `<h3 class="info_h3">${title}`;
  const start = html.indexOf(marker);
  if (start < 0) {
    return undefined;
  }
  const next = html.indexOf('<div class="info_wr">', start + marker.length);
  return html.slice(start, next < 0 ? undefined : next);
}

function listItems(html: string): string[] {
  return [...html.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].map((match) => stripTags(match[1] ?? "")).filter(Boolean);
}

async function importProfiles(usedSlugs: Set<string>): Promise<ImportedProfile[]> {
  const sitemap = await page("/mtheme_portfolio-sitemap.xml");
  const urls = [...sitemap.matchAll(/<loc><!\[CDATA\[(https:\/\/lollis\.ch\/girl\/[^\]]+)\]\]><\/loc>/g)].map((match) => match[1] ?? "");
  const week = currentWeek();
  const result: ImportedProfile[] = [];
  for (const url of urls) {
    const path = new URL(url).pathname;
    const html = await page(path);
    const post = /class="post-\d+ mtheme_portfolio[^"]*"/.exec(html)?.[0] ?? "";
    const status: ImportedProfile["status"] = post.includes("types-aktuelle-woche") ? "current" : post.includes("types-demnaechst") ? "upcoming" : "inactive";
    const title = stripTags(/<h1[^>]*class="[^"]*entry-title[^"]*"[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1] ?? /<title>([^<|–-]+)/i.exec(html)?.[1] ?? "");
    const dash = title.search(/\s*-\s*/);
    const name = (dash > 0 ? title.slice(0, dash) : title).trim();
    const tagline = dash > 0 ? title.slice(dash).replace(/^\s*-\s*/, "").trim() : "";
    if (!name) {
      throw new Error(`${url}: kein Name gefunden.`);
    }
    let slug = slugify(name);
    for (let counter = 2; usedSlugs.has(slug); counter++) {
      slug = `${slugify(name)}-${String(counter)}`;
    }
    usedSlugs.add(slug);

    const details: Record<string, unknown> = {};
    for (const match of (section(html, "Informationen") ?? "").matchAll(/<span class="col-6">([^<]*):\s*<\/span><span class="col-6">([\s\S]*?)<\/span>/g)) {
      const key = DETAIL_KEYS[stripTags(match[1] ?? "")];
      const value = stripTags(match[2] ?? "");
      if (!key || !value) {
        continue;
      }
      if (key === "age" || key === "height") {
        const number = Number.parseInt(value, 10);
        if (Number.isFinite(number) && (key !== "age" || number >= 18)) {
          details[key] = number;
        }
      } else if (key === "tattoo" || key === "smoker" || key === "piercing") {
        const lower = value.toLowerCase();
        if (lower === "ja" || lower === "nein") {
          details[key] = lower;
        }
      } else {
        details[key] = value;
      }
    }
    const services = listItems(section(html, "Service") ?? "").map((item) => ({ name: item.slice(0, 80) }));
    const extras = listItems(section(html, "Spezialservice") ?? "").flatMap((item) => {
      const match = /^(.*?)\s*[–-]\s*(\d+)\s*CHF\s*$/.exec(item);
      return match ? [{ name: (match[1] ?? "").slice(0, 80), price: Number(match[2]) }] : [];
    });

    const gallery = imageUrls(between(html, "girls_gallery_wr", 'class="info_wr"'));
    const featured = /<meta property="og:image" content="([^"]+)"/.exec(html)?.[1];
    const portraitUrl = featured && fullSize(featured) ? featured : gallery[0];
    if (!portraitUrl) {
      process.stdout.write(`\n  ${name}: ohne Bilder übersprungen (${url})\n`);
      continue;
    }
    const portrait = (await image(portraitUrl, `${name}, Porträt`, "Profile")) ?? (gallery[1] ? await image(gallery[1], `${name}, Porträt`, "Profile") : null);
    if (!portrait) {
      process.stdout.write(`\n  ${name}: Hauptbild fehlt, übersprungen (${url})\n`);
      continue;
    }
    const galleryIds: { image: string }[] = [];
    for (const [index, galleryUrl] of gallery.entries()) {
      const id = await image(galleryUrl, `${name}, Foto ${String(index + 1)}`, "Profile");
      if (id) {
        galleryIds.push({ image: id });
      }
    }
    result.push({ oldPath: path, slug, name, status, images: gallery.length });
    if (probe) {
      continue;
    }
    await cms.system.collections.profiles.create({
      // Nicht mehr aufgeführte Profile kommen als Entwurf: nicht öffentlich, aber vollständig löschbar.
      status: status === "inactive" ? "draft" : "published",
      data: {
        name,
        slug,
        tagline: tagline || null,
        portrait,
        gallery: galleryIds,
        presence: status === "current" ? { ...week, announce: false } : { from: null, until: null, announce: status === "upcoming" },
        details,
        services,
        extras,
      },
    });
  }
  return result;
}

// ───────────── Preise, FAQ, Kundenstimmen, Stellen ─────────────

function parsePrices(text: string[]) {
  const rows: { name: string; category: "visit" | "escort" | "travel" | "included"; price: number | null; note: string | null }[] = [];
  let mode: "visit" | "escort" | "travel" | null = "visit";
  for (const line of text) {
    if (/^Escort Preise/i.test(line)) {
      mode = "escort";
      continue;
    }
    if (/^Anfahrtskosten/i.test(line)) {
      mode = "travel";
      continue;
    }
    if (/^Wir bitten an/i.test(line)) {
      mode = null;
      continue;
    }
    const visit = /^(.+?)\s*\/\s*(\d+)\s*CHF\s*(?:\((.+?)\s*\))?$/.exec(line);
    if (mode === "visit" && visit) {
      rows.push({ name: (visit[1] ?? "").replace(/\bmin\.?$/i, "Minuten").trim(), category: "visit", price: Number(visit[2]), note: visit[3] ?? null });
      continue;
    }
    const equals = /^(.+?)\s*=\s*(\d+)\s*CHF\s*(?:\((.+?)\))?$/.exec(line) ?? /^(Jede weitere Stunde)\s+(\d+)\s*CHF$/.exec(line);
    if ((mode === "escort" || mode === "travel") && equals) {
      rows.push({ name: (equals[1] ?? "").trim(), category: mode, price: Number(equals[2]), note: equals[3] ?? null });
    }
  }
  return rows;
}

async function importServices(): Promise<{ notes: string[]; offer: string | null }> {
  const html = contentArea(await page("/preise-leistungen/"));
  const text = lines(html);
  const rows = parsePrices(text);
  const includedLine = text.findIndex((line) => line.startsWith("Ab 30 Minuten ist dieser Service inklusive"));
  const included = (text[includedLine + 1] ?? "").split(",").map((item) => item.trim()).filter(Boolean);
  const offer = text.find((line) => line.startsWith("AKTION!")) ?? null;
  const notesStart = text.findIndex((line) => line.startsWith("Wir bitten an"));
  const notes = text.slice(notesStart + 1).filter((line) => !line.startsWith("Dienstleistungen"));
  const infoStart = text.findIndex((line) => line === "Wichtige Informationen");
  const info = text.slice(infoStart + 1, includedLine).join(" ").replace(/\s+/g, " ").replace(/^Lieber Gast,\s*/, "Lieber Gast, ");
  if (rows.length === 0 || included.length === 0) {
    throw new Error("Preise: keine Zeilen erkannt.");
  }
  if (!probe) {
    for (const [index, row] of [...rows, ...included.map((name) => ({ name, category: "included" as const, price: null, note: null }))].entries()) {
      await cms.system.collections.services.create({ status: "published", data: { ...row, name: row.name.slice(0, 80), order: index + 1 } });
    }
  }
  process.stdout.write(`\n  Preise: ${String(rows.length)} Zeilen, ${String(included.length)} inklusive Leistungen\n`);
  return { notes: [info, ...notes].filter(Boolean), offer };
}

async function importFaqs(): Promise<string> {
  const text = lines(contentArea(await page("/faq/")));
  const start = text.findIndex((line) => line.startsWith("Auf dieser Seite finden Sie Antworten"));
  const end = text.findIndex((line) => line.startsWith("Sie können Ihre Frage nicht finden"));
  const intro = text[start] ?? "";
  const pairs = text.slice(start + 1, end);
  let order = 1;
  for (let index = 0; index + 1 < pairs.length; index += 2) {
    const question = pairs[index] ?? "";
    const answer = pairs[index + 1] ?? "";
    if (!question.endsWith("?")) {
      throw new Error(`FAQ: «${question}» ist keine Frage – Aufbau unerwartet.`);
    }
    if (!probe) {
      await cms.system.collections.faqs.create({ status: "published", data: { question, answer: paragraphs([answer]), order: order++ } });
    }
  }
  process.stdout.write(`  FAQ: ${String(Math.floor(pairs.length / 2))} Fragen\n`);
  return intro;
}

async function importTestimonials(startHtml: string): Promise<void> {
  const area = between(startHtml, "mtheme-block-em_testimonials", "mtheme-block-em_dividers");
  const items = [...area.matchAll(/<span class="client-say">([\s\S]*?)<\/span>[\s\S]*?<span class="client-name">([\s\S]*?)<\/span>/g)];
  for (const [index, match] of items.entries()) {
    const quote = lines(match[1] ?? "").join(" ");
    const author = stripTags(match[2] ?? "");
    if (!probe) {
      await cms.system.collections.testimonials.create({ status: "published", data: { author, quote: quote.slice(0, 1200), order: index + 1 } });
    }
  }
  process.stdout.write(`  Kundenstimmen: ${String(items.length)}\n`);
}

async function importJobs(): Promise<RichTextDocument> {
  const text = lines(contentArea(await page("/jobs/")));
  const intro = text.find((line) => line.startsWith("Exklusive und top gepflegte Zimmer")) ?? "";
  const seek = text.indexOf("Wir suchen für unser Team:");
  const offer = text.indexOf("Wir bieten:");
  const closing = text.findIndex((line) => line.startsWith("Du fühlst dich angesprochen"));
  if (seek < 0 || offer < 0 || closing < 0) {
    throw new Error("Jobs: Aufbau unerwartet.");
  }
  // «Jobformular» gibt es auf der neuen Seite (noch) nicht: Bewerbung per E-Mail oder Telefon.
  const contact = (text[closing] ?? "").replace(/fülle doch einfach das untenstehende Jobformular mit allen erforderlichen Angaben aus, damit wir dich bald kontaktieren und kennenlernen können oder /, "");
  const body: RichTextDocument = {
    type: "doc",
    content: [
      { type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: "Wir suchen für unser Team" }] },
      bulletList(text.slice(seek + 1, offer)),
      { type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: "Wir bieten" }] },
      bulletList(text.slice(offer + 1, closing)),
      { type: "paragraph", content: [{ type: "text", text: contact }] },
      ...(text[closing + 1]?.startsWith("Du kannst dich aber auch telefonisch") ? [{ type: "paragraph", content: [{ type: "text", text: text[closing + 1] ?? "" }] }] : []),
    ],
  };
  if (!probe) {
    await cms.system.collections.jobs.create({ status: "published", data: { title: "Girls für unser Team", body, order: 1 } });
  }
  return paragraphs([intro]);
}

// ───────────── Seiten, Globals, Weiterleitungen ─────────────

async function importPages(ctx: { faqIntro: string; jobsIntro: RichTextDocument; startHtml: string }): Promise<void> {
  const start = lines(contentArea(ctx.startHtml));
  const pick = (prefix: string) => {
    const line = start.find((candidate) => candidate.startsWith(prefix));
    if (!line) {
      throw new Error(`Startseite: «${prefix}» nicht gefunden.`);
    }
    return line;
  };
  const roomsUrl = imageUrls(ctx.startHtml).find((url) => url.endsWith("/2023/02/006.jpeg"));
  const ambienteUrls = imageUrls(contentArea(await page("/ambiente/")));
  // Stimmungsbild: das warm beleuchtete Dachzimmer aus dem Ambiente (passt zur Leitidee «Bar bei Nacht»).
  // Das bisherige Titelbild der Startseite kommt zusätzlich in die Mediathek und lässt sich dort wählen.
  const heroUrl = ambienteUrls.find((url) => url.endsWith("/2025/03/007.jpg"));
  const oldHeroUrl = imageUrls(ctx.startHtml).find((url) => url.endsWith("/Main-page.png"));
  if (!heroUrl || !roomsUrl || ambienteUrls.length === 0) {
    throw new Error("Startseite/Ambiente: Bilder nicht gefunden.");
  }
  const ambiente: { image: string }[] = [];
  for (const [index, url] of ambienteUrls.entries()) {
    const id = await image(url, `Ambiente bei Lollis, Bild ${String(index + 1)}`, "Ambiente");
    if (id) {
      ambiente.push({ image: id });
    }
  }
  const hero = await image(heroUrl, "Dachzimmer mit Holzbalken, rotem Bett und warmem Licht", "Ambiente");
  const rooms = await image(roomsUrl, "Eines der Zimmer bei Lollis", "Ambiente");
  if (oldHeroUrl) {
    await image(oldHeroUrl, "Silhouette einer Frau im Gegenlicht (bisheriges Titelbild der Startseite)", "Seiten");
  }

  const welcome = start.indexOf("Willkommen bei Lollis");
  const startPage = {
    title: "Lollis – Bad Zurzach",
    slug: "start",
    intro: null,
    seo: { title: "Lollis – Erotik in Bad Zurzach", description: pick("Lollis in Bad Zurzach ist kein").slice(0, 170), image: hero },
    content: [
      { type: "hero", eyebrow: pick("Ein Bordell in Bad Zurzach"), heading: pick("Tauchen Sie ein"), text: null, image: hero, primary: { label: "Girls diese Woche", href: "/girls" }, secondary: { label: "Preise", href: "/preise" } },
      { type: "profiles", heading: pick("Diese Mädchen sind heute verfügbar"), intro: pick("Die Mädchen in der untenstehenden Galerie").slice(0, 300), show: "current", limit: 8, action: { label: "Alle Girls dieser Woche", href: "/girls" } },
      { type: "happyHour", note: null },
      { type: "text", heading: start[welcome] ?? null, body: paragraphs([start[welcome + 1] ?? "", start[welcome + 2] ?? ""].filter(Boolean)) },
      { type: "imageText", heading: pick("Lollis Zimmer"), body: paragraphs([pick("Das Haus Lollis verfügt"), pick("Die Einrichtung ist so bequem")]), image: rooms, imagePosition: "left", action: { label: "Ambiente ansehen", href: "/ambiente" } },
      { type: "gallery", heading: "Ambiente", intro: null, images: ambiente.slice(0, 4), action: { label: "Alle Bilder", href: "/ambiente" } },
      { type: "testimonials", heading: pick("Bewertungen"), limit: 6 },
      { type: "visit", heading: pick("Kontakte und Standort"), text: null },
    ],
  };
  const datenschutz = richText(contentArea(await page("/datenschutz/")).replace(/^[\s\S]*?<\/h1>/, "").replace(/<a[^>]*>Home<\/a>[\s\S]*?»[\s\S]*?Datenschutz/, ""));
  const impressum = richText(contentArea(await page("/impressum/")).replace(/^[\s\S]*?<\/h1>/, "").replace(/<a[^>]*>Home<\/a>[\s\S]*?»[\s\S]*?Impressum/, ""));
  const pages = [
    { status: "published", data: startPage },
    { status: "published", data: { title: "Girls diese Woche", slug: "girls", intro: null, content: [{ type: "profiles", heading: null, intro: null, show: "current", limit: null, action: { label: null, href: null } }] } },
    { status: "published", data: { title: "Girls demnächst", slug: "demnaechst", intro: null, content: [{ type: "profiles", heading: null, intro: null, show: "upcoming", limit: null, action: { label: null, href: null } }] } },
    { status: "published", data: { title: "Preise & Leistungen", slug: "preise", intro: null, content: [{ type: "prices", heading: null }, { type: "happyHour", note: null }] } },
    { status: "published", data: { title: "Ambiente", slug: "ambiente", intro: null, content: [{ type: "gallery", heading: null, intro: null, images: ambiente, action: { label: null, href: null } }] } },
    { status: "published", data: { title: "Jobs", slug: "jobs", intro: null, content: [{ type: "text", heading: null, body: ctx.jobsIntro }, { type: "jobs", heading: null }] } },
    { status: "published", data: { title: "FAQ", slug: "faq", intro: ctx.faqIntro.slice(0, 400), content: [{ type: "faqs", heading: null }] } },
    { status: "published", data: { title: "Kontakt", slug: "kontakt", intro: null, content: [{ type: "visit", heading: null, text: null }] } },
    { status: "published", data: { title: "Datenschutz", slug: "datenschutz", intro: null, content: datenschutz ? [{ type: "text", heading: null, body: datenschutz }] : [] } },
    // Impressum steht nicht in der Seitenliste des Auftrags: als Entwurf übernommen, bis entschieden ist.
    { status: "draft", data: { title: "Impressum", slug: "impressum", intro: null, content: impressum ? [{ type: "text", heading: null, body: impressum }] : [] } },
  ] as const;
  if (!probe) {
    for (const entry of pages) {
      await cms.system.collections.pages.create(entry as never);
    }
  }
  process.stdout.write(`\n  Seiten: ${String(pages.length)}, Ambiente-Bilder: ${String(ambiente.length)}\n`);
}

async function importGlobals(prices: { notes: string[]; offer: string | null }): Promise<void> {
  const banner = lines(await page("/girls-2/")).find((line) => line.includes("TWINT") && line.includes("Happy hour")) ?? "";
  const happy = /Happy hour von (\d+) bis (\d+) Uhr\s*-\s*(\d+)\s*Minuten\s*-\s*(\d+)\s*CHF,\s*(\d+)\s*Minuten\s*-\s*(\d+)\s*CHF/i.exec(banner);
  if (!happy) {
    throw new Error("Happy Hour nicht gefunden.");
  }
  if (probe) {
    return;
  }
  await cms.system.globals.company.update({
    status: "published",
    data: {
      name: "Lollis",
      street: "Baslerstrasse 23",
      postalCode: "5330",
      city: "Bad Zurzach",
      country: "Schweiz",
      phone: "+41 76 211 11 88",
      phoneNote: "Keine anonymen Anrufe",
      email: "info@lollis.ch",
      openingHours: [
        { days: "Mo–Do", from: "10:00", until: "00:00" },
        { days: "Fr", from: "10:00", until: "01:00" },
        { days: "Sa", from: "11:00", until: "01:00" },
        { days: "So", from: "11:00", until: "00:00" },
      ],
      mapLink: "https://www.openstreetmap.org/search?query=Baslerstrasse%2023%2C%205330%20Bad%20Zurzach",
    },
  });
  await cms.system.globals.promotions.update({
    status: "published",
    data: {
      happyHour: {
        active: true,
        title: "Happy Hour",
        hours: `${happy[1] ?? ""}–${happy[2] ?? ""} Uhr`,
        offers: [
          { duration: `${happy[3] ?? ""} Minuten`, price: Number(happy[4]) },
          { duration: `${happy[5] ?? ""} Minuten`, price: Number(happy[6]) },
        ],
      },
      notice: "Neu: Bezahlen mit TWINT",
      priceNotes: [...(prices.offer ? [prices.offer] : []), ...prices.notes].map((text) => ({ text: text.slice(0, 240) })),
    },
  });
  await cms.system.globals.navigation.update({
    status: "published",
    data: {
      main: [
        { label: "Girls", href: "/girls" },
        { label: "Demnächst", href: "/demnaechst" },
        { label: "Preise", href: "/preise" },
        { label: "Ambiente", href: "/ambiente" },
        { label: "Jobs", href: "/jobs" },
        { label: "Kontakt", href: "/kontakt" },
      ],
      footer: [
        { label: "FAQ", href: "/faq" },
        { label: "Datenschutz", href: "/datenschutz" },
      ],
    },
  });
  await cms.system.globals["age-gate"].update({
    status: "published",
    data: {
      title: "Zutritt ab 18 Jahren",
      text: "Diese Website zeigt erotische Inhalte. Bitte bestätige, dass du mindestens 18 Jahre alt bist.",
      confirmLabel: "Ich bin 18 oder älter",
      leaveLabel: "Verlassen",
      leaveUrl: "https://www.google.ch",
      days: 30,
    },
  });
}

async function importRedirects(profiles: ImportedProfile[]): Promise<number> {
  const rules: { from: string; to: string }[] = [
    { from: "/home", to: "/" },
    { from: "/new-main-page", to: "/" },
    { from: "/girls-2", to: "/girls" },
    { from: "/girls-demnaechst", to: "/demnaechst" },
    { from: "/preise-leistungen", to: "/preise" },
    { from: "/services", to: "/preise" },
    { from: "/guess-book", to: "/#kundenstimmen" },
    ...profiles.map((profile) => ({ from: profile.oldPath.replace(/\/$/, ""), to: profile.status === "inactive" ? "/girls" : `/girls/${profile.slug}` })),
  ];
  if (!probe) {
    for (const rule of rules) {
      await cms.system.collections.redirects.create({ status: "published", data: { ...rule, permanent: true } });
    }
  }
  return rules.length;
}

async function main(): Promise<void> {
  if (resumePages && (await cms.system.collections.pages.count({ trash: "include" })) > 0) {
    throw new Error("Es gibt bereits Seiten – Fortsetzen ist nur nach einem Abbruch vor den Seiten möglich.");
  }
  if (!probe && process.argv.includes("--falls-leer") && (await cms.system.collections.profiles.count({ trash: "include" })) > 0) {
    // Für den Deploy: Ist schon importiert, gibt es nichts zu tun.
    process.stdout.write("Import übersprungen: Es gibt bereits Inhalte.\n");
    return;
  }
  if (!probe && (await cms.system.collections.profiles.count({ trash: "include" })) > 0) {
    throw new Error("Es gibt bereits Profile – der Import läuft nur einmal in eine leere Datenbank.");
  }
  process.stdout.write(resumePages ? "Fortsetzen ab den Seiten …\n" : probe ? "Probelauf: es wird nichts gespeichert.\n" : "Import von lollis.ch …\n");
  const startHtml = await page("/");
  const prices = await importServices();
  const faqIntro = await importFaqs();
  await importTestimonials(startHtml);
  const jobsIntro = await importJobs();
  await importGlobals(prices);
  process.stdout.write("  Profile ");
  const profiles = await importProfiles(new Set());
  process.stdout.write(
    `\n  Profile: ${String(profiles.length)} (diese Woche ${String(profiles.filter((p) => p.status === "current").length)}, demnächst ${String(profiles.filter((p) => p.status === "upcoming").length)}, als Entwurf ${String(profiles.filter((p) => p.status === "inactive").length)}), Bilder: ${String(profiles.reduce((sum, p) => sum + p.images, 0))}\n`,
  );
  process.stdout.write("  Seiten ");
  if (resumePages) {
    probe = false;
  }
  await importPages({ faqIntro, jobsIntro, startHtml });
  const redirects = await importRedirects(profiles);
  process.stdout.write(`  Weiterleitungen: ${String(redirects)}\n  Bilder in der Mediathek: ${String(uploaded.size)}\nFertig.\n`);
}

main()
  .catch((error: unknown) => {
    process.stderr.write(`\nImport abgebrochen: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  })
  .finally(() => {
    void cms.close();
  });
