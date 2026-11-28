import { localizedText, type AuthUser, type CollectionApi, type CustomTypeDefinition, type Fields } from "@einsdrei/cms";
import { ChevronLeft, History, Plus } from "lucide-react";
import { notFound } from "next/navigation";
import { SchemaEditor } from "../client/SchemaEditor.js";
import { changeText } from "../schema-text.js";
import type { AdminContext } from "../context.js";
import type { Query } from "./CollectionList.js";
import type { PanelSection } from "./Shell.js";

const DATE_TIME: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Zurich" };

/** Seitenpanel im Inhaltsmodell: Übersicht, Protokoll und die eigenen Typen. */
export async function schemaSections(ctx: AdminContext, user: AuthUser, current: string | null): Promise<PanelSection[]> {
  const { t, label } = ctx.i18n;
  const types = ctx.cms.schema.available ? (await ctx.cms.schema.list(user)).filter((entry) => entry.source === "custom") : [];
  const base = `${ctx.basePath}/inhaltsmodell`;
  const sections: PanelSection[] = [
    {
      title: t("schema.title"),
      entries: [
        { href: base, label: t("schema.overview"), current: current === "" },
        { href: `${base}/protokoll`, label: t("schema.log"), current: current === "protokoll" },
      ],
    },
  ];
  if (types.length > 0) {
    sections.push({
      title: t("schema.custom"),
      entries: types.map((entry) => ({ href: `${base}/${entry.slug}`, label: label(entry.labels.plural), current: entry.slug === current })),
    });
  }
  return sections;
}

function MissingMigration({ ctx }: { ctx: AdminContext }) {
  return <p className="ed-alert ed-alert--info">{ctx.i18n.t("schema.unavailable")}</p>;
}

export async function SchemaListPage({ ctx, user, query }: { ctx: AdminContext; user: AuthUser; query: Query }) {
  const { t, label } = ctx.i18n;
  const base = `${ctx.basePath}/inhaltsmodell`;
  const types = await ctx.cms.schema.list(user);
  const custom = types.filter((entry) => entry.source === "custom");
  const code = types.filter((entry) => entry.source !== "custom");
  const removed = typeof query.geloescht === "string" ? query.geloescht : undefined;
  const problems = ctx.cms.schema.problems;
  const countFor = async (slug: string) => {
    const api = (ctx.cms.as(user).collections as Record<string, CollectionApi<Fields> | undefined>)[slug];
    return api ? api.count({ trash: "include" }).catch(() => undefined) : undefined;
  };
  const counts = new Map(await Promise.all(custom.filter((entry) => entry.kind === "collection").map(async (entry) => [entry.slug, await countFor(entry.slug)] as const)));
  const available = ctx.cms.schema.available;
  return (
    <>
      <div className="ed-page-head">
        <h1 className="ed-page-title">{t("schema.title")}</h1>
        {available ? (
          <div className="ed-button-row ed-page-head__action">
            <a className="ed-button" href={`${base}/neu?art=einzeleintrag`}>
              <Plus className="ed-icon" aria-hidden />
              {t("schema.newGlobal")}
            </a>
            <a className="ed-button ed-button--primary" href={`${base}/neu?art=inhaltstyp`}>
              <Plus className="ed-icon" aria-hidden />
              {t("schema.newCollection")}
            </a>
          </div>
        ) : null}
      </div>
      <p className="ed-hint">{t("schema.intro")}</p>
      <div role="status">{removed ? <p className="ed-alert ed-alert--success">{t("schema.deleted", { name: removed })}</p> : null}</div>
      {!available ? <MissingMigration ctx={ctx} /> : null}
      {problems.length > 0 ? (
        <div className="ed-alert" role="alert">
          <p>{t("schema.problems")}</p>
          <ul>
            {problems.map((problem) => (
              <li key={problem.slug}>{`${problem.slug}: ${problem.message}`}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <section className="ed-stack" aria-labelledby="ct-custom-title">
        <h2 className="ed-section-heading" id="ct-custom-title">
          {t("schema.custom")}
        </h2>
        {custom.length === 0 ? (
          <div className="ed-empty">
            <p>{t("schema.emptyCustom")}</p>
          </div>
        ) : (
          <table className="ed-table">
            <caption className="ed-sr-only">{t("schema.custom")}</caption>
            <thead>
              <tr>
                <th scope="col">{t("common.name")}</th>
                <th scope="col">{t("schema.kind")}</th>
                <th scope="col" className="ed-col-secondary">{t("schema.slug")}</th>
                <th scope="col" className="ed-cell-number">{t("schema.fields")}</th>
                <th scope="col" className="ed-cell-number ed-col-secondary">{t("schema.entries")}</th>
                <th scope="col" className="ed-cell-number ed-col-tertiary">{t("schema.changed")}</th>
              </tr>
            </thead>
            <tbody>
              {custom.map((entry) => (
                <tr key={entry.slug}>
                  <th scope="row" className="ed-cell-title">
                    <a className="ed-row-link" href={`${base}/${entry.slug}`}>
                      {label(entry.labels.plural)}
                    </a>
                  </th>
                  <td>{entry.kind === "collection" ? t("schema.collection") : t("schema.global")}</td>
                  <td className="ed-col-secondary">
                    <code>{entry.slug}</code>
                  </td>
                  <td className="ed-cell-number">{entry.fieldCount}</td>
                  <td className="ed-cell-number ed-col-secondary">{entry.kind === "collection" ? (counts.get(entry.slug) ?? "–") : "–"}</td>
                  <td className="ed-cell-number ed-col-tertiary">{entry.updatedAt ? ctx.i18n.formatDate(entry.updatedAt, DATE_TIME) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="ed-stack" aria-labelledby="ct-code-title">
        <h2 className="ed-section-heading" id="ct-code-title">
          {t("schema.fromCode")}
        </h2>
        <p className="ed-hint">{t("schema.fromCodeText")}</p>
        <table className="ed-table">
          <caption className="ed-sr-only">{t("schema.fromCode")}</caption>
          <thead>
            <tr>
              <th scope="col">{t("common.name")}</th>
              <th scope="col">{t("schema.kind")}</th>
              <th scope="col" className="ed-col-secondary">{t("schema.slug")}</th>
              <th scope="col">{t("schema.source")}</th>
              <th scope="col" className="ed-cell-number">{t("schema.fields")}</th>
            </tr>
          </thead>
          <tbody>
            {code.map((entry) => (
              <tr key={entry.slug}>
                <th scope="row" className="ed-cell-title">
                  {localizedText(entry.labels.plural, ctx.i18n.locale)}
                </th>
                <td>{entry.kind === "collection" ? t("schema.collection") : t("schema.global")}</td>
                <td className="ed-col-secondary">
                  <code>{entry.slug}</code>
                </td>
                <td>{entry.source === "module" ? t("schema.sourceModule") : t("schema.sourceCode")}</td>
                <td className="ed-cell-number">{entry.fieldCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}

function blank(kind: "collection" | "global"): CustomTypeDefinition {
  return { kind, slug: "", labels: { singular: { de: "" }, plural: { de: "" } }, drafts: true, fields: [] };
}

export async function SchemaEditPage({ ctx, user, slug, query }: { ctx: AdminContext; user: AuthUser; slug: string | null; query: Query }) {
  const { t, label } = ctx.i18n;
  const base = `${ctx.basePath}/inhaltsmodell`;
  if (!ctx.cms.schema.available) {
    return (
      <>
        <h1 className="ed-page-title">{t("schema.title")}</h1>
        <MissingMigration ctx={ctx} />
      </>
    );
  }
  const kind = query.art === "einzeleintrag" ? "global" : "collection";
  let definition: CustomTypeDefinition;
  let updatedAt: string | null = null;
  if (slug) {
    const loaded = await ctx.cms.schema.get(user, slug).catch(() => null);
    if (!loaded) {
      notFound();
    }
    definition = loaded.definition;
    updatedAt = loaded.updatedAt.toISOString();
  } else {
    definition = blank(kind);
  }
  const types = await ctx.cms.schema.list(user);
  const collections = types
    .filter((entry) => entry.kind === "collection")
    .map((entry) => ({ slug: entry.slug, label: `${localizedText(entry.labels.plural, ctx.i18n.locale)} (${entry.slug})` }));
  let entryCount: number | null = null;
  if (slug && definition.kind === "collection") {
    const api = ctx.cms.system.collection(slug);
    entryCount = api ? await api.count({ trash: "include" }) : null;
  }
  const contentHref = slug ? (definition.kind === "collection" ? `${ctx.basePath}/inhalte/${slug}` : `${ctx.basePath}/einzeleintraege/${slug}`) : null;
  const title = slug ? label(definition.labels.plural) : kind === "collection" ? t("schema.newCollection") : t("schema.newGlobal");
  return (
    <>
      <a className="ed-back" href={base}>
        <ChevronLeft className="ed-icon" aria-hidden />
        {t("schema.title")}
      </a>
      <div className="ed-page-head">
        <h1 className="ed-page-title">{title}</h1>
        {contentHref ? (
          <div className="ed-button-row ed-page-head__action">
            <a className="ed-button" href={`${base}/${slug ?? ""}/protokoll`}>
              <History className="ed-icon" aria-hidden />
              {t("schema.log")}
            </a>
            <a className="ed-button" href={contentHref}>
              {definition.kind === "collection" ? t("schema.toEntries") : t("schema.toGlobal")}
            </a>
          </div>
        ) : null}
      </div>
      <div role="status">{query.angelegt ? <p className="ed-alert ed-alert--success">{t("schema.created")}</p> : null}</div>
      <SchemaEditor
        apiPath={ctx.apiPath}
        basePath={ctx.basePath}
        initial={definition}
        isNew={slug === null}
        updatedAt={updatedAt}
        localized={(ctx.cms.config.localization?.locales.length ?? 0) > 1}
        siteLocales={(ctx.cms.config.localization?.locales ?? []).filter((locale) => locale.code !== "de" && locale.code !== "en").map((locale) => ({ code: locale.code, label: locale.label }))}
        collections={collections}
        entryCount={entryCount}
        contentHref={contentHref}
      />
    </>
  );
}

export async function SchemaLogPage({ ctx, user, slug }: { ctx: AdminContext; user: AuthUser; slug: string | null }) {
  const { t } = ctx.i18n;
  const base = `${ctx.basePath}/inhaltsmodell`;
  const entries = ctx.cms.schema.available ? await ctx.cms.schema.log(user, { ...(slug ? { slug } : {}), limit: 100 }) : [];
  const actions = { create: t("schema.logCreate"), update: t("schema.logUpdate"), delete: t("schema.logDelete") } as const;
  return (
    <>
      <a className="ed-back" href={slug ? `${base}/${slug}` : base}>
        <ChevronLeft className="ed-icon" aria-hidden />
        {slug ?? t("schema.title")}
      </a>
      <h1 className="ed-page-title">{slug ? t("schema.logFor", { slug }) : t("schema.log")}</h1>
      <p className="ed-hint">{t("schema.logText")}</p>
      {entries.length === 0 ? (
        <div className="ed-empty">
          <p>{t("schema.logEmpty")}</p>
        </div>
      ) : (
        <ol className="ed-versions__list ed-log">
          {entries.map((entry) => (
            <li key={entry.id} className="ed-versions__item">
              <p className="ed-versions__meta">
                <strong>{`${actions[entry.action]}: ${entry.slug}`}</strong>
                {` · ${ctx.i18n.formatDate(entry.createdAt, DATE_TIME)} · ${entry.author ? (entry.author.name ?? entry.author.email) : t("schema.system")}`}
              </p>
              {entry.changes.length > 0 ? (
                <ul className="ed-changes">
                  {entry.changes.map((change, index) => (
                    <li key={index}>{changeText(change, ctx.i18n)}</li>
                  ))}
                </ul>
              ) : null}
              {entry.statements.length > 0 ? (
                <details className="ed-details">
                  <summary>{t("schema.sqlDetails", { n: entry.statements.length })}</summary>
                  <pre className="ed-code" tabIndex={0} aria-label={t("schema.sqlLabel")}>{entry.statements.join("\n")}</pre>
                </details>
              ) : null}
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
