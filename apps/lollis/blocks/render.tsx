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
import type { Locale } from "../einsdrei.config";
import { choiceOptions } from "@einsdrei/cms-module-forms";
import { FormView } from "../src/site/FormView";
import { CustomCard, CustomGlobalView, labelIn } from "../src/site/CustomContent";
import {
  getCustomEntries,
  getCustomGlobal,
  getCustomType,
  getForm,
  getPosts,
  getFaqs,
  getJobs,
  getLocale,
  getMarker,
  getProfiles,
  getStaffLocale,
  getServices,
  getTestimonials,
  presenceLabel,
  telHref,
  type Page,
  type Post,
  type Profile,
  type Site,
} from "../src/site/data";
import { localizeHref, REGION, translator, type Translate } from "../src/site/i18n";
import { staffText, type StaffLocale } from "../src/site/staff-i18n";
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
  locale: Locale;
  t: Translate;
  /** Sprache der Verwaltung (Hinweise nur für Bearbeitende). */
  staffLocale: StaffLocale;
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
  locale,
}: {
  action: { label: string | null; href: string | null };
  variant?: "primary" | "secondary" | "link";
  mark?: MarkAttributes;
  locale: Locale;
}) {
  if (!action.label || !action.href) {
    return null;
  }
  const href = localizeHref(action.href, locale);
  if (variant === "link") {
    return (
      <a className="l-more" href={href}>
        <span {...mark}>{action.label}</span>
        <ArrowRight className="l-icon l-icon--sm" aria-hidden />
      </a>
    );
  }
  return (
    <a className={`l-button l-button--${variant}`} href={href} {...mark}>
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
      <p className="l-empty" lang={ctx.staffLocale === "en" ? "en" : "de-CH"} {...entry}>
        {staffText(reason, ctx.staffLocale)}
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
          <Action action={block.primary} variant="primary" mark={field(ctx, "primary.label")} locale={ctx.locale} />
          <Action action={block.secondary} mark={field(ctx, "secondary.label")} locale={ctx.locale} />
        </div>
      </div>
    </section>
  );
}

export function ProfileCard({ profile, eager = false, mark, locale }: { profile: Profile; eager?: boolean; mark: Marker; locale: Locale }) {
  const status = presenceLabel(profile, locale);
  return (
    <li className="l-card" {...mark.entry({ collection: "profiles", id: profile.id }, { label: profile.name ?? "Profil", status: profile.status })}>
      <a className="l-card__link" href={localizeHref(`/girls/${profile.slug ?? ""}`, locale)}>
        <span className="l-card__media">
          {profile.portrait ? (
            <Picture image={profile.portrait} sizes="(min-width: 1280px) 280px, (min-width: 768px) 30vw, 46vw" className="l-card__image" priority={eager} decorative />
          ) : null}
        </span>
        <span className="l-card__caption">
          <span className="l-card__name">{profile.name}</span>
          {status ? <span className="l-label l-card__status">{status}</span> : null}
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
          {block.show === "upcoming" ? ctx.t("noProfilesUpcoming") : ctx.t("noProfilesCurrent")}
        </p>
      ) : (
        <ul className="l-cards">
          {profiles.map((profile) => (
            <ProfileCard key={profile.id} profile={profile} mark={ctx.mark} locale={ctx.locale} />
          ))}
        </ul>
      )}
      <Action action={block.action} variant="link" mark={field(ctx, "action.label")} locale={ctx.locale} />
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
    <Section className="l-happy" label={happy.title ?? ctx.t("happyHour")} ctx={ctx}>
      <div className="l-happy__inner" {...ctx.mark.entry({ global: "promotions" }, { label: "Aktionen" })}>
        <p className="l-label l-happy__label">
          <Clock className="l-icon l-icon--sm" aria-hidden />
          {`${happy.title ?? ctx.t("happyHour")}${happy.hours ? ` · ${happy.hours}` : ""}`}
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
        <Action action={block.action} variant="link" mark={field(ctx, "action.label")} locale={ctx.locale} />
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
      <Action action={block.action} variant="link" mark={field(ctx, "action.label")} locale={ctx.locale} />
    </Section>
  );
}

async function Testimonials({ block, ctx }: { block: Of<"testimonials">; ctx: Context }) {
  const items = await getTestimonials(block.limit);
  if (items.length === 0) {
    return <Hidden ctx={ctx} label={block.heading ?? ctx.t("testimonials")} reason="Kundenstimmen: Noch keine veröffentlicht – erfassen in der Verwaltung. Für Besucher unsichtbar." />;
  }
  return (
    <Section className="l-section--wide l-quotes" label={block.heading ?? ctx.t("testimonials")} ctx={ctx}>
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
              {ctx.t("openingHours")}
            </Sub>
            <OpeningHours hours={company.openingHours} suffix={ctx.t("hoursSuffix")} />
          </div>
          <div>
            <Sub className="l-label">
              <MapPin className="l-icon l-icon--sm" aria-hidden />
              {ctx.t("address")}
            </Sub>
            <Address company={company} />
            {company.mapLink ? (
              <a className="l-more" href={company.mapLink} rel="noopener noreferrer">
                {ctx.t("route")}
                <ArrowRight className="l-icon l-icon--sm" aria-hidden />
              </a>
            ) : null}
          </div>
        </div>
        {company.phone ? (
          <a className="l-button l-button--primary" href={telHref(company.phone)}>
            <Phone className="l-icon" aria-hidden />
            {`${ctx.t("call")} ${company.phone}`}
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

const PRICE_GROUPS = [
  { key: "visit", title: "pricesVisit", column: "duration" },
  { key: "escort", title: "pricesEscort", column: "duration" },
  { key: "travel", title: "pricesTravel", column: "distance" },
] as const;

async function Prices({ block, ctx }: { block: Of<"prices">; ctx: Context }) {
  const services = await getServices();
  const CHF = new Intl.NumberFormat(REGION[ctx.locale].intl);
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
              <caption>{ctx.t(group.title)}</caption>
              <thead>
                <tr>
                  <th scope="col">{ctx.t(group.column)}</th>
                  <th scope="col" className="l-table__price">
                    {ctx.t("price")}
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
          <Sub className="l-label">{ctx.t("included")}</Sub>
          <ul className="l-tags">
            {included.map((service) => (
              <li key={service.id}>{service.name}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {notes.length > 0 ? (
        <div className="l-prices__notes">
          <Sub className="l-label">{ctx.t("goodToKnow")}</Sub>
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
      {jobs.length === 0 ? <p className="l-empty">{ctx.t("noJobs")}</p> : null}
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
          {`${ctx.t("call")} ${phone}`}
        </a>
      ) : null}
    </Section>
  );
}

async function FormBlock({ block, ctx }: { block: Of<"form">; ctx: Context }) {
  const formId = block.form;
  const form = formId ? await getForm(formId) : null;
  if (!form) {
    return null;
  }
  const ref = { collection: "forms", id: form.id };
  return (
    <Section className="l-section--text l-form-section" ctx={ctx}>
      <Heading text={block.heading ?? form.title} first={ctx.first} mark={field(ctx, "heading", "Überschrift (optional)")} editable={ctx.mark.on} />
      <div {...ctx.mark.entry(ref, { label: form.title ?? "Formular", status: form.status })}>
        {form.intro ? <p className="l-section__intro">{form.intro}</p> : null}
        <FormView
          slug={form.slug ?? ""}
          locale={ctx.locale}
          submitLabel={form.submitLabel}
          fields={form.fields.map((row) => ({
            id: row.id,
            label: row.label ?? "",
            type: row.type ?? "text",
            required: row.required,
            hint: row.hint,
            options: choiceOptions(row.options),
          }))}
          texts={{
            optional: ctx.t("optional"),
            send: ctx.t("send"),
            sending: ctx.t("sending"),
            errors: ctx.t("formErrors"),
            error: ctx.t("formError"),
            offline: ctx.t("formOffline"),
            tooMany: ctx.t("formTooMany"),
            failed: ctx.t("formFailed"),
            choose: ctx.t("chooseOption"),
          }}
        />
      </div>
    </Section>
  );
}

/** Karte eines Beitrags (Liste und Block «Neueste Beiträge»). */
export function PostCard({ post, locale, t, mark, headingLevel = 3 }: { post: Post; locale: Locale; t: Translate; mark: Marker; headingLevel?: 2 | 3 }) {
  const Title = headingLevel === 2 ? "h2" : "h3";
  const date = post.date ? new Intl.DateTimeFormat(REGION[locale].intl, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${post.date}T00:00:00Z`)) : null;
  const href = localizeHref(`/blog/${post.slug ?? ""}`, locale);
  return (
    <article className="l-post-card" {...mark.entry({ collection: "posts", id: post.id }, { label: post.title ?? "Beitrag", status: post.status })}>
      {post.cover ? <Picture image={post.cover} sizes="(min-width: 960px) 360px, 100vw" className="l-post-card__image" decorative /> : null}
      <div className="l-post-card__body">
        {date ? <p className="l-label">{date}</p> : null}
        <Title className="l-post-card__title">
          <a href={href}>{post.title}</a>
        </Title>
        {post.excerpt ? <p className="l-post-card__excerpt">{post.excerpt}</p> : null}
        <a className="l-more" href={href} aria-label={`${t("readMore")}: ${post.title ?? ""}`}>
          {t("readMore")}
          <ArrowRight className="l-icon l-icon--sm" aria-hidden />
        </a>
      </div>
    </article>
  );
}

async function PostsBlock({ block, ctx }: { block: Of<"posts">; ctx: Context }) {
  const posts = await getPosts(block.limit ?? 3);
  if (posts.docs.length === 0) {
    return <Hidden ctx={ctx} label={block.heading ?? ctx.t("blog")} reason="Blog: Noch keine Beiträge veröffentlicht – erfassen in der Verwaltung unter «Blog». Für Besucher unsichtbar." />;
  }
  return (
    <Section className="l-section--wide" label={block.heading ?? ctx.t("blog")} ctx={ctx}>
      <Heading text={block.heading} first={ctx.first} mark={field(ctx, "heading", "Überschrift (optional)")} editable={ctx.mark.on} />
      <div className="l-posts">
        {posts.docs.map((post) => (
          <PostCard key={post.id} post={post} locale={ctx.locale} t={ctx.t} mark={ctx.mark} headingLevel={block.heading ? 3 : 2} />
        ))}
      </div>
      <a className="l-more" href={localizeHref("/blog", ctx.locale)}>
        {ctx.t("backToBlog")}
        <ArrowRight className="l-icon l-icon--sm" aria-hidden />
      </a>
    </Section>
  );
}

async function EntriesBlock({ block, ctx }: { block: Of<"entries">; ctx: Context }) {
  // Optionen kommen zur Laufzeit aus dem Inhaltsmodell; im Code ist der Wert daher nur ein Slug.
  const slug = (block as { contentType?: string | null }).contentType;
  const definition = slug ? await getCustomType(slug) : null;
  if (definition?.kind !== "collection") {
    return <Hidden ctx={ctx} label={block.heading ?? "Einträge"} reason="Einträge: Inhaltstyp wählen (angelegt in der Verwaltung unter «Inhaltsmodell»). Für Besucher unsichtbar." />;
  }
  const result = await getCustomEntries(definition, block.limit ?? 6);
  const label = block.heading ?? labelIn(definition.labels.plural, ctx.locale);
  if (result.docs.length === 0) {
    return <Hidden ctx={ctx} label={label} reason="Einträge: Noch keine veröffentlicht – erfassen in der Verwaltung unter «Inhalte». Für Besucher unsichtbar." />;
  }
  return (
    <Section className="l-section--wide" label={label} ctx={ctx}>
      <Heading text={block.heading} first={ctx.first} mark={field(ctx, "heading", "Überschrift (optional)")} editable={ctx.mark.on} />
      <div className="l-posts">
        {result.docs.map((doc) => (
          <CustomCard key={doc.id} definition={definition} doc={doc} locale={ctx.locale} t={ctx.t} mark={ctx.mark} headingLevel={block.heading ? 3 : 2} />
        ))}
      </div>
      {definition.site ? (
        <a className="l-more" href={localizeHref(`/${definition.site.path}`, ctx.locale)}>
          {ctx.t("showAll")}
          <ArrowRight className="l-icon l-icon--sm" aria-hidden />
        </a>
      ) : null}
    </Section>
  );
}

async function SingleBlock({ block, ctx }: { block: Of<"single">; ctx: Context }) {
  // Optionen kommen zur Laufzeit aus dem Inhaltsmodell; im Code ist der Wert daher nur ein Slug.
  const slug = (block as { contentType?: string | null }).contentType;
  const definition = slug ? await getCustomType(slug) : null;
  const loaded = definition?.kind === "global" ? await getCustomGlobal(definition) : null;
  if (!definition || !loaded) {
    return <Hidden ctx={ctx} label={block.heading ?? "Einzeleintrag"} reason="Einzeleintrag: Bitte wählen (angelegt in der Verwaltung unter «Inhaltsmodell»). Für Besucher unsichtbar." />;
  }
  const label = block.heading ?? labelIn(definition.labels.singular, ctx.locale);
  return (
    <Section label={label} ctx={ctx}>
      <Heading text={block.heading ?? label} first={ctx.first} mark={field(ctx, "heading", "Überschrift (optional)")} editable={ctx.mark.on} />
      <CustomGlobalView definition={definition} doc={loaded.doc} relations={loaded.relations} locale={ctx.locale} t={ctx.t} mark={ctx.mark} level={ctx.first ? 2 : 3} />
    </Section>
  );
}

export async function Blocks({ page, site, hasTitle = false }: { page: Page; site: Site; hasTitle?: boolean }) {
  const [mark, locale, staffLocale] = await Promise.all([getMarker(), getLocale(), getStaffLocale()]);
  const t = translator(locale);
  const ref: DocRef = { collection: "pages", id: page.id };
  return (
    <>
      {/* Haupteintrag der Seite für den Live-Editor (Versionen, Seiteneinstellungen). */}
      {mark.on ? <span hidden {...mark.entry(ref, { primary: true, label: page.title ?? "Seite" })} /> : null}
      {page.content.map((block, index) => {
        // Steht der Seitentitel schon als h1 darüber, trägt kein Block die Hauptüberschrift.
        const ctx: Context = { site, page, first: index === 0 && !hasTitle, mark, ref, path: `content.${String(index)}`, locale, t, staffLocale };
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
          case "form":
            return <FormBlock key={block.id} block={block} ctx={ctx} />;
          case "entries":
            return <EntriesBlock key={block.id} block={block} ctx={ctx} />;
          case "single":
            return <SingleBlock key={block.id} block={block} ctx={ctx} />;
          case "posts":
            return <PostsBlock key={block.id} block={block} ctx={ctx} />;
        }
      })}
    </>
  );
}
