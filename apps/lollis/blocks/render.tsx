/**
 * Darstellung der Blöcke von lollis.ch. Jeder Block ist ein Server-Komponent und lädt,
 * was er braucht (Profile, Kundenstimmen …), mit den Rechten eines Besuchers.
 */
import type { BlockItem } from "@einsdrei/cms";
import type { DocRef, MarkAttributes, Marker } from "@einsdrei/cms-editor";
import { ArrowRight, Clock, MapPin, Phone } from "lucide-react";
import type { ReactNode } from "react";
import { Address, OpeningHours } from "../src/site/Footer";
import { Picture } from "../src/site/Picture";
import { RichText } from "../src/site/RichText";
import {
  getFaqs,
  getJobs,
  getMarker,
  getProfiles,
  getServices,
  getTestimonials,
  presenceLabel,
  telHref,
  type Page,
  type Profile,
  type Site,
} from "../src/site/data";
import type { pageBlocks } from "./definitions";

export type PageBlock = BlockItem<(typeof pageBlocks)[number]>;
type Of<T extends PageBlock["type"]> = Extract<PageBlock, { type: T }>;

interface Context {
  site: Site;
  page: Page;
  /** Erster Block der Seite: trägt die Hauptüberschrift. */
  first: boolean;
  /** Markierungen für den Live-Editor (für Besucher leer). */
  mark: Marker;
  ref: DocRef;
  /** Pfad des Blocks, z. B. `content.2`. */
  path: string;
}

/** Markierung eines Blockfelds; im Bearbeiten-Modus erscheinen leere Felder mit Platzhalter. */
function field(ctx: Context, name: string, placeholder?: string): MarkAttributes {
  return ctx.mark.field(ctx.ref, `${ctx.path}.${name}`, placeholder ? { placeholder } : undefined);
}

function Heading({
  text,
  first,
  className = "l-section__title",
  mark,
  editable = false,
}: {
  text: string | null;
  first: boolean;
  className?: string;
  mark?: MarkAttributes;
  editable?: boolean;
}) {
  if (!text && !editable) {
    return null;
  }
  return first ? (
    <h1 className={className} {...mark}>
      {text}
    </h1>
  ) : (
    <h2 className={className} {...mark}>
      {text}
    </h2>
  );
}

function Action({
  action,
  variant = "secondary",
  mark,
}: {
  action: { label: string | null; href: string | null };
  variant?: "primary" | "secondary" | "link";
  mark?: MarkAttributes;
}) {
  if (!action.label || !action.href) {
    return null;
  }
  if (variant === "link") {
    return (
      <a className="l-more" href={action.href}>
        <span {...mark}>{action.label}</span>
        <ArrowRight className="l-icon l-icon--sm" aria-hidden />
      </a>
    );
  }
  return (
    <a className={`l-button l-button--${variant}`} href={action.href} {...mark}>
      {action.label}
    </a>
  );
}

function Section({ children, className = "", label, ctx }: { children: ReactNode; className?: string; label?: string | undefined; ctx: Context }) {
  return (
    <section className={`l-section ${className}`} data-reveal aria-label={label} {...ctx.mark.block(ctx.ref, ctx.path)}>
      {children}
    </section>
  );
}

/**
 * Block ohne sichtbaren Inhalt: Besucher sehen nichts, Bearbeitende einen Hinweis mit dem Grund,
 * damit der Block auf der Seite auswählbar bleibt (verschieben, entfernen) und klar ist, wo es weitergeht.
 */
function Hidden({ ctx, label, reason, entry }: { ctx: Context; label: string; reason: string; entry?: MarkAttributes }) {
  if (!ctx.mark.on) {
    return null;
  }
  return (
    <Section className="l-section--text" label={label} ctx={ctx}>
      <p className="l-empty" {...entry}>
        {reason}
      </p>
    </Section>
  );
}

function Hero({ block, ctx }: { block: Of<"hero">; ctx: Context }) {
  return (
    <section className="l-hero" {...ctx.mark.block(ctx.ref, ctx.path)}>
      {block.image ? <Picture image={block.image} sizes="100vw" className="l-hero__image" priority decorative /> : null}
      <div className="l-hero__content">
        {block.eyebrow || ctx.mark.on ? (
          <p className="l-label l-hero__eyebrow" {...field(ctx, "eyebrow", "Etikett")}>
            {block.eyebrow}
          </p>
        ) : null}
        <Heading text={block.heading} first={ctx.first} className="l-hero__title" mark={field(ctx, "heading", "Überschrift")} editable={ctx.mark.on} />
        {block.text || ctx.mark.on ? (
          <p className="l-hero__text" {...field(ctx, "text", "Kurzer Text")}>
            {block.text}
          </p>
        ) : null}
        <div className="l-actions">
          <Action action={block.primary} variant="primary" mark={field(ctx, "primary.label")} />
          <Action action={block.secondary} mark={field(ctx, "secondary.label")} />
        </div>
      </div>
    </section>
  );
}

export function ProfileCard({ profile, eager = false, mark }: { profile: Profile; eager?: boolean; mark: Marker }) {
  return (
    <li className="l-card" {...mark.entry({ collection: "profiles", id: profile.id }, { label: profile.name ?? "Profil", status: profile.status })}>
      <a className="l-card__link" href={`/girls/${profile.slug}`}>
        <span className="l-card__media">
          {profile.portrait ? (
            <Picture image={profile.portrait} sizes="(min-width: 1280px) 280px, (min-width: 768px) 30vw, 46vw" className="l-card__image" priority={eager} decorative />
          ) : null}
        </span>
        <span className="l-card__caption">
          <span className="l-card__name">{profile.name}</span>
          {presenceLabel(profile) ? <span className="l-label l-card__status">{presenceLabel(profile)}</span> : null}
        </span>
      </a>
    </li>
  );
}

async function Profiles({ block, ctx }: { block: Of<"profiles">; ctx: Context }) {
  const profiles = await getProfiles(block.show ?? "current", block.limit);
  return (
    <Section className="l-section--wide" ctx={ctx}>
      <div className="l-section__head">
        <Heading text={block.heading} first={ctx.first} mark={field(ctx, "heading", "Überschrift")} editable={ctx.mark.on} />
        {block.intro || ctx.mark.on ? (
          <p className="l-section__intro" {...field(ctx, "intro", "Einleitung")}>
            {block.intro}
          </p>
        ) : null}
      </div>
      {profiles.length === 0 ? (
        <p className="l-empty">
          {block.show === "upcoming" ? "Neue Girls werden hier angekündigt, sobald die Termine feststehen." : "Diese Woche sind die Profile noch nicht eingetragen. Ruf an – wir sagen dir gerne, wer da ist."}
        </p>
      ) : (
        <ul className="l-cards">
          {profiles.map((profile) => (
            <ProfileCard key={profile.id} profile={profile} mark={ctx.mark} />
          ))}
        </ul>
      )}
      <Action action={block.action} variant="link" mark={field(ctx, "action.label")} />
    </Section>
  );
}

function HappyHour({ block, ctx }: { block: Of<"happyHour">; ctx: Context }) {
  const happy = ctx.site.promotions.happyHour;
  if (!happy.active || happy.offers.length === 0) {
    return (
      <Hidden
        ctx={ctx}
        label="Happy Hour"
        reason={happy.active ? "Happy Hour: Noch keine Angebote – erfassen unter «Aktionen». Für Besucher unsichtbar." : "Happy Hour ist ausgeschaltet – einschalten unter «Aktionen». Für Besucher unsichtbar."}
        entry={ctx.mark.entry({ global: "promotions" }, { label: "Aktionen" })}
      />
    );
  }
  return (
    <Section className="l-happy" label={happy.title ?? "Happy Hour"} ctx={ctx}>
      <div className="l-happy__inner" {...ctx.mark.entry({ global: "promotions" }, { label: "Aktionen" })}>
        <p className="l-label l-happy__label">
          <Clock className="l-icon l-icon--sm" aria-hidden />
          {`${happy.title ?? "Happy Hour"}${happy.hours ? ` · ${happy.hours}` : ""}`}
        </p>
        <p className="l-happy__offers">
          {happy.offers.map((offer, index) => (
            <span key={offer.id}>
              {index > 0 ? <span className="l-happy__sep" aria-hidden /> : null}
              {`${offer.duration ?? ""} `}
              <strong>{`${String(offer.price ?? "")} CHF`}</strong>
            </span>
          ))}
        </p>
        {block.note ? (
          <p className="l-muted" {...field(ctx, "note")}>
            {block.note}
          </p>
        ) : null}
      </div>
    </Section>
  );
}

function Text({ block, ctx }: { block: Of<"text">; ctx: Context }) {
  return (
    <Section className="l-section--text" ctx={ctx}>
      <Heading text={block.heading} first={ctx.first} mark={field(ctx, "heading", "Überschrift (optional)")} editable={ctx.mark.on} />
      <RichText value={block.body} mark={field(ctx, "body", "Text")} editable={ctx.mark.on} />
    </Section>
  );
}

function ImageText({ block, ctx }: { block: Of<"imageText">; ctx: Context }) {
  return (
    <Section className={`l-split l-split--${block.imagePosition ?? "left"}`} ctx={ctx}>
      <div className="l-split__media" {...field(ctx, "image", "Bild wählen")}>
        {block.image ? <Picture image={block.image} sizes="(min-width: 960px) 50vw, 100vw" className="l-split__image" /> : null}
      </div>
      <div className="l-split__text">
        <Heading text={block.heading} first={ctx.first} mark={field(ctx, "heading", "Überschrift")} editable={ctx.mark.on} />
        <RichText value={block.body} mark={field(ctx, "body", "Text")} editable={ctx.mark.on} />
        <Action action={block.action} variant="link" mark={field(ctx, "action.label")} />
      </div>
    </Section>
  );
}

function Gallery({ block, ctx }: { block: Of<"gallery">; ctx: Context }) {
  return (
    <Section className="l-section--wide" ctx={ctx}>
      {block.heading || block.intro || ctx.mark.on ? (
        <div className="l-section__head">
          <Heading text={block.heading} first={ctx.first} mark={field(ctx, "heading", "Überschrift (optional)")} editable={ctx.mark.on} />
          {block.intro || ctx.mark.on ? (
            <p className="l-section__intro" {...field(ctx, "intro", "Einleitung (optional)")}>
              {block.intro}
            </p>
          ) : null}
        </div>
      ) : null}
      <ul className="l-gallery">
        {block.images.map((item, index) =>
          item.image ? (
            <li key={item.id} className="l-gallery__item" {...field(ctx, `images.${String(index)}.image`)}>
              {/* Jedes dritte Bild (ab dem ersten) läuft ab 768 px über die ganze Breite. */}
              <Picture image={item.image} sizes={index % 3 === 0 ? "(min-width: 1280px) 1200px, 100vw" : "(min-width: 1280px) 600px, (min-width: 768px) 50vw, 100vw"} className="l-gallery__image" />
            </li>
          ) : null,
        )}
      </ul>
      <Action action={block.action} variant="link" mark={field(ctx, "action.label")} />
    </Section>
  );
}

async function Testimonials({ block, ctx }: { block: Of<"testimonials">; ctx: Context }) {
  const items = await getTestimonials(block.limit);
  if (items.length === 0) {
    return <Hidden ctx={ctx} label={block.heading ?? "Kundenstimmen"} reason="Kundenstimmen: Noch keine veröffentlicht – erfassen in der Verwaltung. Für Besucher unsichtbar." />;
  }
  return (
    <Section className="l-section--wide l-quotes" label={block.heading ?? "Kundenstimmen"} ctx={ctx}>
      <span id="kundenstimmen" className="l-anchor" />
      <Heading text={block.heading} first={ctx.first} mark={field(ctx, "heading", "Überschrift")} editable={ctx.mark.on} />
      <ul className="l-quotes__list">
        {items.map((item) => (
          <li key={item.id} className="l-quote" {...ctx.mark.entry({ collection: "testimonials", id: item.id }, { label: "Kundenstimme", status: item.status })}>
            <figure>
              <blockquote className="l-quote__text">
                <p {...ctx.mark.field({ collection: "testimonials", id: item.id }, "quote")}>{item.quote}</p>
              </blockquote>
              <figcaption className="l-quote__author" {...ctx.mark.field({ collection: "testimonials", id: item.id }, "author")}>
                {item.author}
              </figcaption>
            </figure>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Visit({ block, ctx }: { block: Of<"visit">; ctx: Context }) {
  const { company } = ctx.site;
  // Ohne Blocktitel direkt unter dem Seitentitel: Untertitel eine Ebene höher.
  const Sub = block.heading ? "h3" : "h2";
  return (
    <Section className="l-visit" ctx={ctx}>
      <div className="l-visit__text">
        <Heading text={block.heading} first={ctx.first} mark={field(ctx, "heading", "Überschrift (optional)")} editable={ctx.mark.on} />
        {block.text || ctx.mark.on ? (
          <p className="l-section__intro" {...field(ctx, "text", "Kurzer Text (optional)")}>
            {block.text}
          </p>
        ) : null}
        <div className="l-visit__grid" {...ctx.mark.entry({ global: "company" }, { label: "Firmendaten" })}>
          <div>
            <Sub className="l-label">
              <Clock className="l-icon l-icon--sm" aria-hidden />
              Öffnungszeiten
            </Sub>
            <OpeningHours hours={company.openingHours} />
          </div>
          <div>
            <Sub className="l-label">
              <MapPin className="l-icon l-icon--sm" aria-hidden />
              Adresse
            </Sub>
            <Address company={company} />
            {company.mapLink ? (
              <a className="l-more" href={company.mapLink} rel="noopener noreferrer">
                Route planen
                <ArrowRight className="l-icon l-icon--sm" aria-hidden />
              </a>
            ) : null}
          </div>
        </div>
        {company.phone ? (
          <a className="l-button l-button--primary" href={telHref(company.phone)}>
            <Phone className="l-icon" aria-hidden />
            {`Anrufen ${company.phone}`}
          </a>
        ) : null}
        {company.phoneNote ? <p className="l-muted">{company.phoneNote}</p> : null}
      </div>
      {company.mapImage ? (
        <div className="l-visit__map">
          <Picture image={company.mapImage} sizes="(min-width: 960px) 50vw, 100vw" className="l-visit__image" />
        </div>
      ) : null}
    </Section>
  );
}

const CHF = new Intl.NumberFormat("de-CH");

const PRICE_GROUPS = [
  { key: "visit", title: "Preise im Haus", column: "Dauer" },
  { key: "escort", title: "Escort", column: "Dauer" },
  { key: "travel", title: "Anfahrt", column: "Distanz" },
] as const;

async function Prices({ block, ctx }: { block: Of<"prices">; ctx: Context }) {
  const services = await getServices();
  const included = services.filter((service) => service.category === "included");
  const notes = ctx.site.promotions.priceNotes;
  const notice = ctx.site.promotions.notice;
  // Ohne eigenen Blocktitel stehen die Untertitel direkt unter dem Seitentitel (h1).
  const Sub = block.heading ? "h3" : "h2";
  return (
    <Section className="l-prices" ctx={ctx}>
      <Heading text={block.heading} first={ctx.first} mark={field(ctx, "heading", "Überschrift (optional)")} editable={ctx.mark.on} />
      {notice ? <p className="l-label l-prices__notice">{notice}</p> : null}
      <div className="l-prices__tables">
        {PRICE_GROUPS.map((group) => {
          const rows = services.filter((service) => service.category === group.key);
          if (rows.length === 0) {
            return null;
          }
          return (
            <table key={group.key} className="l-table">
              <caption>{group.title}</caption>
              <thead>
                <tr>
                  <th scope="col">{group.column}</th>
                  <th scope="col" className="l-table__price">
                    Preis
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} {...ctx.mark.entry({ collection: "services", id: row.id }, { label: row.name ?? "Preis", status: row.status })}>
                    <th scope="row">
                      {row.name}
                      {row.note ? <span className="l-table__note">{row.note}</span> : null}
                    </th>
                    <td className="l-table__price">{row.price === null ? "–" : `${CHF.format(row.price)} CHF`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          );
        })}
      </div>
      {included.length > 0 ? (
        <div className="l-prices__included">
          <Sub className="l-label">Ab 30 Minuten inklusive</Sub>
          <ul className="l-tags">
            {included.map((service) => (
              <li key={service.id}>{service.name}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {notes.length > 0 ? (
        <div className="l-prices__notes">
          <Sub className="l-label">Gut zu wissen</Sub>
          <ul className="l-notes">
            {notes.map((note) => (
              <li key={note.id}>{note.text}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </Section>
  );
}

async function Faqs({ block, ctx }: { block: Of<"faqs">; ctx: Context }) {
  const faqs = await getFaqs();
  if (faqs.length === 0) {
    return <Hidden ctx={ctx} label={block.heading ?? "FAQ"} reason="FAQ: Noch keine Fragen veröffentlicht – erfassen in der Verwaltung. Für Besucher unsichtbar." />;
  }
  return (
    <Section className="l-section--text l-faqs" ctx={ctx}>
      <Heading text={block.heading} first={ctx.first} mark={field(ctx, "heading", "Überschrift (optional)")} editable={ctx.mark.on} />
      <div className="l-faqs__list">
        {faqs.map((faq) => (
          <details key={faq.id} className="l-faq" {...ctx.mark.entry({ collection: "faqs", id: faq.id }, { label: faq.question ?? "Frage", status: faq.status })}>
            <summary className="l-faq__question">{faq.question}</summary>
            <RichText value={faq.answer} className="l-prose l-faq__answer" />
          </details>
        ))}
      </div>
    </Section>
  );
}

async function Jobs({ block, ctx }: { block: Of<"jobs">; ctx: Context }) {
  const jobs = await getJobs();
  const phone = ctx.site.company.phone;
  return (
    <Section className="l-section--text l-jobs" ctx={ctx}>
      <Heading text={block.heading} first={ctx.first} mark={field(ctx, "heading", "Überschrift (optional)")} editable={ctx.mark.on} />
      {jobs.length === 0 ? <p className="l-empty">Zurzeit gibt es keine offenen Stellen.</p> : null}
      {jobs.map((job) => {
        const Title = block.heading ? "h3" : "h2";
        return (
          <article key={job.id} className="l-job" {...ctx.mark.entry({ collection: "jobs", id: job.id }, { label: job.title ?? "Stelle", status: job.status })}>
            <Title className="l-job__title">{job.title}</Title>
            <RichText value={job.body} headingOffset={block.heading ? 1 : 0} />
          </article>
        );
      })}
      {phone ? (
        <a className="l-button l-button--primary" href={telHref(phone)}>
          <Phone className="l-icon" aria-hidden />
          {`Anrufen ${phone}`}
        </a>
      ) : null}
    </Section>
  );
}

export async function Blocks({ page, site, hasTitle = false }: { page: Page; site: Site; hasTitle?: boolean }) {
  const mark = await getMarker();
  const ref: DocRef = { collection: "pages", id: page.id };
  return (
    <>
      {/* Haupteintrag der Seite für den Live-Editor (Versionen, Seiteneinstellungen). */}
      {mark.on ? <span hidden {...mark.entry(ref, { primary: true, label: page.title ?? "Seite" })} /> : null}
      {page.content.map((block, index) => {
        // Steht der Seitentitel schon als h1 darüber, trägt kein Block die Hauptüberschrift.
        const ctx: Context = { site, page, first: index === 0 && !hasTitle, mark, ref, path: `content.${String(index)}` };
        switch (block.type) {
          case "hero":
            return <Hero key={block.id} block={block} ctx={ctx} />;
          case "profiles":
            return <Profiles key={block.id} block={block} ctx={ctx} />;
          case "happyHour":
            return <HappyHour key={block.id} block={block} ctx={ctx} />;
          case "text":
            return <Text key={block.id} block={block} ctx={ctx} />;
          case "imageText":
            return <ImageText key={block.id} block={block} ctx={ctx} />;
          case "gallery":
            return <Gallery key={block.id} block={block} ctx={ctx} />;
          case "testimonials":
            return <Testimonials key={block.id} block={block} ctx={ctx} />;
          case "visit":
            return <Visit key={block.id} block={block} ctx={ctx} />;
          case "prices":
            return <Prices key={block.id} block={block} ctx={ctx} />;
          case "faqs":
            return <Faqs key={block.id} block={block} ctx={ctx} />;
          case "jobs":
            return <Jobs key={block.id} block={block} ctx={ctx} />;
        }
      })}
    </>
  );
}
