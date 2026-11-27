import { localizedText, titleFieldOf, type AuthUser, type CollectionApi, type CollectionConfig, type Field, type Fields } from "@einsdrei/cms";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Plus, Search } from "lucide-react";
import type { AdminContext } from "../context.js";
import type { AdminI18n, AdminMessageKey } from "../i18n.js";

export type Query = Record<string, string | string[] | undefined>;

const PAGE_SIZE = 25;

type Filter = "all" | "draft" | "published" | "trash";

const FILTERS: { key: Filter; label: AdminMessageKey }[] = [
  { key: "all", label: "filter.all" },
  { key: "draft", label: "filter.draft" },
  { key: "published", label: "filter.published" },
  { key: "trash", label: "filter.trash" },
];

const DATE_TIME: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Zurich" };
const DATE: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeZone: "Europe/Zurich" };

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

interface Column {
  key: string;
  label: string;
  sortable: boolean;
  numeric: boolean;
  priority: "primary" | "secondary" | "tertiary";
}

function formatValue({ t, formatDate, formatNumber, label }: AdminI18n, definition: Field | undefined, value: unknown): string {
  if (value === null || value === undefined || (Array.isArray(value) && value.length === 0)) {
    return "–";
  }
  switch (definition?.type) {
    case "checkbox":
      return value === true ? t("common.yes") : t("common.no");
    case "number":
      return formatNumber(value as number);
    case "date":
      return definition.mode === "date" ? formatDate(`${value as string}T00:00:00`, DATE) : formatDate(value as string, DATE_TIME);
    case "select": {
      const labels = new Map(definition.options.map((option) => (typeof option === "string" ? [option, option] : [option.value, label(option.label)])));
      const values = Array.isArray(value) ? (value as string[]) : [value as string];
      return values.map((item) => labels.get(item) ?? item).join(", ");
    }
    case "relationship":
      return Array.isArray(value) ? t("list.linkedCount", { n: value.length }) : t("list.linked");
    default:
      return typeof value === "string" ? value : JSON.stringify(value);
  }
}

interface Props {
  ctx: AdminContext;
  user: AuthUser;
  collection: CollectionConfig;
  query: Query;
}

/** Liste der Einträge eines Inhaltstyps mit Suche, Statusfilter, Sortierung und Seiten. Alles steht in der URL. */
export async function CollectionList({ ctx, user, collection, query }: Props) {
  const api = (ctx.cms.as(user).collections as Record<string, CollectionApi<Fields> | undefined>)[collection.slug];
  if (!api) {
    return null;
  }
  const { t, locale, formatDate } = ctx.i18n;
  const label = localizedText(collection.labels?.plural, locale) ?? collection.slug;
  const singular = localizedText(collection.labels?.singular, locale) ?? t("common.entry");
  const titleField = titleFieldOf(collection);
  const titleLabel = titleField ? (localizedText(collection.fields[titleField]?.label, locale) ?? t("list.titleColumn")) : t("common.entry");

  const search = first(query.q)?.trim() ?? "";
  const filterParam = first(query.filter);
  const filter: Filter = FILTERS.some((item) => item.key === filterParam) ? (filterParam as Filter) : "all";
  const extraColumns = (collection.admin?.columns ?? []).filter((key) => key !== titleField);
  const columns: Column[] = [
    ...(titleField ? [{ key: titleField, label: titleLabel, sortable: true, numeric: false, priority: "primary" as const }] : []),
    ...extraColumns.map((key) => ({
      key,
      label: localizedText(collection.fields[key]?.label, locale) ?? key,
      sortable: !(collection.fields[key]?.type === "select" && collection.fields[key].hasMany) && collection.fields[key]?.type !== "relationship",
      numeric: collection.fields[key]?.type === "number",
      priority: "tertiary" as const,
    })),
    { key: "status", label: t("list.statusColumn"), sortable: true, numeric: false, priority: "primary" },
    { key: "updatedAt", label: t("list.updatedColumn"), sortable: true, numeric: true, priority: "secondary" },
  ];
  const sortParam = first(query.sort) ?? "-updatedAt";
  const sortKey = sortParam.replace(/^-/, "");
  const sort = columns.some((column) => column.key === sortKey && column.sortable) ? sortParam : "-updatedAt";
  const descending = sort.startsWith("-");
  const activeSort = sort.replace(/^-/, "");
  const pageParam = Number(first(query.page) ?? "1");
  const page = Number.isInteger(pageParam) && pageParam > 0 ? pageParam : 1;

  const result = await api.find({
    ...(search && titleField ? { where: { [titleField]: { contains: search } } } : {}),
    ...(filter === "draft" || filter === "published" ? { status: filter } : {}),
    ...(filter === "trash" ? { trash: "only" as const } : {}),
    sort: sort as never,
    limit: PAGE_SIZE,
    page,
  });
  const listPath = `${ctx.basePath}/inhalte/${collection.slug}`;
  const canCreate = ctx.cms.permissions(user)[collection.slug]?.create === true;
  const href = (changes: Record<string, string | undefined>) => {
    const params = new URLSearchParams();
    const merged = { q: search || undefined, filter: filter === "all" ? undefined : filter, sort: sort === "-updatedAt" ? undefined : sort, ...changes };
    for (const [key, value] of Object.entries(merged)) {
      if (value) {
        params.set(key, value);
      }
    }
    const text = params.toString();
    return text ? `${listPath}?${text}` : listPath;
  };
  const from = result.totalDocs === 0 ? 0 : (result.page - 1) * result.limit + 1;
  const to = Math.min(result.page * result.limit, result.totalDocs);
  const filterLabel = t(FILTERS.find((item) => item.key === filter)?.label ?? "filter.all");
  const sortLabel = columns.find((column) => column.key === activeSort)?.label ?? t("list.updatedColumn");
  const direction = descending ? t("list.descending") : t("list.ascending");

  return (
    <>
      <div className="ed-page-head">
        <h1 className="ed-page-title">{label}</h1>
        {canCreate ? (
          <a className="ed-button ed-button--primary ed-page-head__action" href={`${listPath}/neu`}>
            <Plus className="ed-icon" aria-hidden />
            {t("common.create", { noun: singular })}
          </a>
        ) : null}
      </div>

      <div className="ed-toolbar">
        <form className="ed-search" role="search" action={listPath} method="get">
          {filter === "all" ? null : <input type="hidden" name="filter" value={filter} />}
          {sort === "-updatedAt" ? null : <input type="hidden" name="sort" value={sort} />}
          <div className="ed-input-wrap">
            <Search className="ed-icon" aria-hidden />
            <label className="ed-sr-only" htmlFor="ed-search">
              {t("list.searchLabel", { label })}
            </label>
            <input
              id="ed-search"
              className="ed-input ed-input--with-icon"
              type="search"
              name="q"
              defaultValue={search}
              placeholder={t("list.searchPlaceholder", { label: titleLabel })}
              autoComplete="off"
            />
          </div>
          <button className="ed-button" type="submit">
            {t("common.search")}
          </button>
        </form>
        <nav aria-label={t("list.filterNav")}>
          <ul className="ed-tabs">
            {FILTERS.map((item) => (
              <li key={item.key}>
                <a className="ed-tab" href={href({ filter: item.key === "all" ? undefined : item.key, page: undefined })} aria-current={item.key === filter ? "page" : undefined}>
                  {t(item.label)}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>

      <p className="ed-page-meta" role="status">
        {result.totalDocs === 0
          ? t("list.none")
          : t(result.totalDocs === 1 ? "list.rangeOne" : "list.rangeMany", { from, to, total: result.totalDocs })}
        {search ? t("list.forSearch", { search }) : ""}
        {filter === "all" ? "" : ` · ${filterLabel}`}
      </p>

      {result.totalDocs === 0 ? (
        search || filter !== "all" ? (
          <div className="ed-empty">
            <p>
              {search ? t("list.noHits", { search }) : t("list.noneInFilter", { filter: filterLabel })}
              {search && filter !== "all" ? t("list.inFilter", { filter: filterLabel }) : "."}
            </p>
            <a className="ed-button" href={listPath}>
              {t("list.reset")}
            </a>
          </div>
        ) : (
          <div className="ed-empty">
            <p>{t("list.empty", { label })}</p>
            {canCreate ? (
              <a className="ed-button ed-button--primary" href={`${listPath}/neu`}>
                {t("common.create", { noun: singular })}
              </a>
            ) : null}
          </div>
        )
      ) : (
        <table className="ed-table">
          <caption className="ed-sr-only">{t("list.caption", { label, column: sortLabel, direction })}</caption>
          <thead>
            <tr>
              {columns.map((column) => {
                const isActive = column.key === activeSort;
                const nextSort = isActive && !descending ? `-${column.key}` : column.key;
                const className = [column.numeric ? "ed-cell-number" : "", column.priority === "primary" ? "" : `ed-col-${column.priority}`]
                  .filter(Boolean)
                  .join(" ");
                return (
                  <th
                    key={column.key}
                    scope="col"
                    className={className || undefined}
                    aria-sort={isActive ? (descending ? "descending" : "ascending") : undefined}
                  >
                    {column.sortable ? (
                      <a
                        className="ed-sort"
                        href={href({ sort: nextSort === "-updatedAt" ? undefined : nextSort, page: undefined })}
                        aria-label={isActive ? t("list.sortedAria", { column: column.label, direction }) : t("list.sortAria", { column: column.label })}
                      >
                        {column.label}
                        {isActive ? (
                          descending ? (
                            <ArrowDown className="ed-icon" aria-hidden />
                          ) : (
                            <ArrowUp className="ed-icon" aria-hidden />
                          )
                        ) : (
                          <ArrowUpDown className="ed-icon" aria-hidden />
                        )}
                      </a>
                    ) : (
                      column.label
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {result.docs.map((doc) => {
              const record = doc as Record<string, unknown>;
              return (
                <tr key={doc.id}>
                  {columns.map((column) => {
                    if (column.key === titleField) {
                      const title = record[column.key];
                      return (
                        <th key={column.key} scope="row" className="ed-cell-title">
                          <a className="ed-row-link" href={`${listPath}/${doc.id}`}>
                            {typeof title === "string" && title ? title : t("common.untitled")}
                          </a>
                        </th>
                      );
                    }
                    if (column.key === "status") {
                      const state = doc.deletedAt ? "trash" : doc.status;
                      return (
                        <td key={column.key}>
                          <span className={`ed-status ed-status--${state}`}>
                            {state === "trash" ? t("status.trash") : state === "published" ? t("status.published") : t("status.draft")}
                          </span>
                        </td>
                      );
                    }
                    if (column.key === "updatedAt") {
                      return (
                        <td key={column.key} className="ed-cell-number ed-col-secondary">
                          <time dateTime={doc.updatedAt.toISOString()}>{formatDate(doc.updatedAt, DATE_TIME)}</time>
                        </td>
                      );
                    }
                    return (
                      <td key={column.key} className={`${column.numeric ? "ed-cell-number " : ""}ed-col-${column.priority}`}>
                        {formatValue(ctx.i18n, collection.fields[column.key], record[column.key])}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {result.totalPages > 1 ? (
        <nav className="ed-pagination" aria-label={t("common.pages")}>
          <span>{t("common.pageOf", { page: result.page, total: result.totalPages })}</span>
          <span className="ed-pagination__links">
            {result.hasPrevPage ? (
              <a className="ed-button" href={href({ page: String(result.page - 1) })} rel="prev">
                <ChevronLeft className="ed-icon" aria-hidden />
                {t("list.prev")}
              </a>
            ) : null}
            {result.hasNextPage ? (
              <a className="ed-button" href={href({ page: String(result.page + 1) })} rel="next">
                {t("list.next")}
                <ChevronRight className="ed-icon" aria-hidden />
              </a>
            ) : null}
          </span>
        </nav>
      ) : null}
    </>
  );
}
