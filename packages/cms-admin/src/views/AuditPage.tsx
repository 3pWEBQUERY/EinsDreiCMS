import { localizedText, SITE_SETTINGS, type AuditEntry, type AuthUser } from "@einsdrei/cms";
import { ChevronRight } from "lucide-react";
import type { AdminContext } from "../context.js";
import type { AdminMessageKey } from "../i18n.js";
import type { Query } from "./CollectionList.js";

const DATE_TIME: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Zurich" };
const PAGE_SIZE = 50;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

interface Area {
  slug: string;
  label: string;
}

/** Bereiche zum Filtern: Inhaltstypen, Einzeleinträge, Mediathek, Benutzer. */
export function auditAreas(ctx: AdminContext): Area[] {
  const { t, locale } = ctx.i18n;
  const { config } = ctx.cms;
  return [
    ...config.collections.map((collection) => ({ slug: collection.slug, label: localizedText(collection.labels?.plural, locale) ?? collection.slug })),
    ...config.globals.map((global) => ({ slug: global.slug, label: localizedText(global.label, locale) ?? global.slug })),
    { slug: "media", label: t("audit.media") },
    { slug: "users", label: t("audit.users") },
  ];
}

function actionLabel(ctx: AdminContext, entry: AuditEntry): string {
  // Bilder und Konten sind nach dem Löschen weg (kein Papierkorb).
  const action = entry.action === "delete" && (entry.kind === "media" || entry.kind === "user") ? "deleted" : entry.action;
  return ctx.i18n.t(`audit.action.${action}` as AdminMessageKey);
}

/** Link zum Eintrag, solange es ihn gibt. */
function entryHref(ctx: AdminContext, entry: AuditEntry): string | null {
  if (entry.title === null && entry.kind !== "global") {
    return null;
  }
  switch (entry.kind) {
    case "collection":
      return entry.entryId ? `${ctx.basePath}/inhalte/${entry.slug}/${entry.entryId}` : null;
    case "global":
      return entry.slug === SITE_SETTINGS ? `${ctx.basePath}/einstellungen` : `${ctx.basePath}/einzeleintraege/${entry.slug}`;
    case "media":
      return entry.action === "delete" || !entry.entryId ? null : `${ctx.basePath}/medien/${entry.entryId}`;
    case "user":
      return entry.action === "delete" || !entry.entryId ? null : `${ctx.basePath}/benutzer/${entry.entryId}`;
    default:
      return null;
  }
}

/** Änderungsprotokoll: wer hat was wann geändert (nur Administratoren). */
export async function AuditPage({ ctx, user, query }: { ctx: AdminContext; user: AuthUser; query: Query }) {
  const { t, formatDate } = ctx.i18n;
  const area = first(query.bereich) ?? "";
  const person = first(query.person) ?? "";
  const entryId = first(query.eintrag) ?? "";
  const before = first(query.vor) ?? "";
  const known = auditAreas(ctx);
  const people = await ctx.cms.auth.listUsers(user);
  const page = await ctx.cms.audit.list(user, {
    slug: known.some((candidate) => candidate.slug === area) ? area : undefined,
    actorId: people.some((candidate) => candidate.id === person) ? person : undefined,
    entryId: entryId || undefined,
    before: before || undefined,
    limit: PAGE_SIZE,
  });
  const base = `${ctx.basePath}/aenderungen`;
  const href = (extra: Record<string, string>) => {
    const params = new URLSearchParams({ ...(area ? { bereich: area } : {}), ...(person ? { person } : {}), ...(entryId ? { eintrag: entryId } : {}), ...extra });
    const text = params.toString();
    return text ? `${base}?${text}` : base;
  };
  const filtered = Boolean(area || person || entryId);
  const areaLabel = (slug: string) => known.find((candidate) => candidate.slug === slug)?.label ?? slug;

  return (
    <>
      <div className="ed-page-head">
        <h1 className="ed-page-title">{t("audit.title")}</h1>
      </div>
      <p className="ed-page-meta">{t("audit.intro")}</p>
      <div className="ed-toolbar">
        <form className="ed-audit-filter" action={base} method="get">
          {entryId ? <input type="hidden" name="eintrag" value={entryId} /> : null}
          <div className="ed-field">
            <label className="ed-label" htmlFor="ed-audit-area">
              {t("audit.area")}
            </label>
            <select id="ed-audit-area" name="bereich" className="ed-input ed-select" defaultValue={area}>
              <option value="">{t("audit.all")}</option>
              {known.map((candidate) => (
                <option key={candidate.slug} value={candidate.slug}>
                  {candidate.label}
                </option>
              ))}
            </select>
          </div>
          <div className="ed-field">
            <label className="ed-label" htmlFor="ed-audit-person">
              {t("audit.person")}
            </label>
            <select id="ed-audit-person" name="person" className="ed-input ed-select" defaultValue={person}>
              <option value="">{t("audit.all")}</option>
              {people.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {candidate.name ?? candidate.email}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="ed-button">
            {t("audit.show")}
          </button>
          {filtered ? (
            <a className="ed-button ed-button--ghost" href={base}>
              {t("audit.reset")}
            </a>
          ) : null}
        </form>
      </div>

      {page.entries.length === 0 ? (
        <p className="ed-empty">{filtered ? t("audit.noneFiltered") : t("audit.none")}</p>
      ) : (
        <table className="ed-table">
          <caption className="ed-sr-only">{t("audit.caption")}</caption>
          <thead>
            <tr>
              <th scope="col">{t("audit.time")}</th>
              <th scope="col">{t("audit.person")}</th>
              <th scope="col">{t("audit.action")}</th>
              <th scope="col">{t("audit.entry")}</th>
              <th scope="col" className="ed-col-secondary">{t("audit.area")}</th>
              <th scope="col" className="ed-col-tertiary">{t("audit.details")}</th>
            </tr>
          </thead>
          <tbody>
            {page.entries.map((entry) => {
              const link = entryHref(ctx, entry);
              const label = entry.kind === "global" ? areaLabel(entry.slug) : (entry.title ?? t("audit.removed"));
              const publishAt = typeof entry.extra.publishAt === "string" ? new Date(entry.extra.publishAt) : null;
              const details = [
                entry.fields.length > 0 ? t("audit.fields", { fields: entry.fields.join(", ") }) : null,
                entry.locale ? t("audit.locale", { locale: entry.locale.toUpperCase() }) : null,
                publishAt ? t("audit.publishAt", { time: formatDate(publishAt, DATE_TIME) }) : null,
                entry.extra.scheduled === true ? t("audit.scheduledRun") : null,
              ].filter((item): item is string => item !== null);
              return (
                <tr key={entry.id}>
                  <td>
                    <time dateTime={entry.createdAt.toISOString()}>{formatDate(entry.createdAt, DATE_TIME)}</time>
                  </td>
                  <td>
                    {entry.actor ? (entry.actor.name ?? entry.actor.email) : entry.actorDeleted ? t("audit.deletedPerson") : t("audit.system")}
                  </td>
                  <td>{actionLabel(ctx, entry)}</td>
                  <td>{link ? <a href={link}>{label}</a> : label}</td>
                  <td className="ed-col-secondary">{areaLabel(entry.slug)}</td>
                  <td className="ed-col-tertiary">{details.length > 0 ? details.join(" · ") : "–"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {page.next || before ? (
        <nav className="ed-pagination" aria-label={t("common.pages")}>
          <span className="ed-pagination__links">
            {before ? (
              <a className="ed-button ed-button--ghost" href={href({})}>
                {t("audit.newest")}
              </a>
            ) : null}
            {page.next ? (
              <a className="ed-button ed-button--ghost" href={href({ vor: page.next })}>
                {t("audit.older")}
                <ChevronRight className="ed-icon" aria-hidden />
              </a>
            ) : null}
          </span>
        </nav>
      ) : null}
    </>
  );
}
