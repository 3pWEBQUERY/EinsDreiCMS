import { localizedText, type AuthUser, type MediaFolder, type MediaItem } from "@einsdrei/cms";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { notFound } from "next/navigation";
import { CreateFolderForm, FolderActions, LibraryUpload, MediaDetailForm } from "../client/MediaForms.js";
import type { AdminContext } from "../context.js";
import type { AdminI18n, AdminMessageKey } from "../i18n.js";
import type { Query } from "./CollectionList.js";
import type { PanelSection } from "./Shell.js";

const PAGE_SIZE = 40;
const DATE_TIME: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Zurich" };

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Ordner mit vollem Pfad, z. B. «Ambiente / Bar», alphabetisch. */
export function folderLabels(folders: readonly MediaFolder[], i18n: AdminI18n): { id: string; label: string; depth: number }[] {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const path = (folder: MediaFolder): string[] => {
    const parent = folder.parentId ? byId.get(folder.parentId) : undefined;
    return parent ? [...path(parent), folder.name] : [folder.name];
  };
  return folders
    .map((folder) => {
      const parts = path(folder);
      return { id: folder.id, label: parts.join(" / "), depth: parts.length - 1 };
    })
    .sort((a, b) => a.label.localeCompare(b.label, i18n.intlLocale));
}

/** `current`: Ordner-ID, `null` (ohne Ordner), `ALL` (alle Bilder) oder `""` (keiner hervorgehoben). */
export async function mediaSections(ctx: AdminContext, user: AuthUser, current: string | null): Promise<PanelSection[]> {
  const media = ctx.cms.as(user).media;
  const [all, none, folders] = await Promise.all([media.find({ limit: 1 }), media.find({ limit: 1, folderId: null }), media.folders()]);
  const base = `${ctx.basePath}/medien`;
  const { t } = ctx.i18n;
  const sections: PanelSection[] = [
    {
      title: t("media.library"),
      entries: [
        { href: base, label: t("media.allImages"), count: all.totalDocs, current: current === ALL },
        { href: `${base}?ordner=ohne`, label: t("media.noFolder"), count: none.totalDocs, current: current === null },
      ],
    },
  ];
  if (folders.length > 0) {
    sections.push({
      title: t("media.folders"),
      entries: folderLabels(folders, ctx.i18n).map((folder) => ({ href: `${base}?ordner=${folder.id}`, label: folder.label, current: current === folder.id })),
    });
  }
  return sections;
}

export const ALL = "all";

/** Aktueller Ordner aus der URL: `ALL`, `null` (ohne Ordner) oder eine Ordner-ID. */
export function folderFromQuery(query: Query): string | null {
  const value = first(query.ordner);
  if (value === "ohne") {
    return null;
  }
  return value && /^[0-9a-f-]{36}$/i.test(value) ? value : ALL;
}

export async function MediaListPage({ ctx, user, query }: { ctx: AdminContext; user: AuthUser; query: Query }) {
  const media = ctx.cms.as(user).media;
  const { t } = ctx.i18n;
  const permissions = ctx.cms.mediaPermissions(user);
  const folder = folderFromQuery(query);
  const search = first(query.suche)?.trim() ?? "";
  const pageParam = Number(first(query.seite) ?? "1");
  const page = Number.isInteger(pageParam) && pageParam > 0 ? pageParam : 1;
  const folders = await media.folders();
  const currentFolder = typeof folder === "string" && folder !== ALL ? folders.find((candidate) => candidate.id === folder) : undefined;
  if (typeof folder === "string" && folder !== ALL && !currentFolder) {
    notFound();
  }
  const result = await media.find({
    limit: PAGE_SIZE,
    page,
    ...(search ? { search } : {}),
    ...(folder === ALL ? {} : { folderId: folder }),
  });
  const base = `${ctx.basePath}/medien`;
  const href = (params: Record<string, string | undefined>) => {
    const merged = new URLSearchParams();
    const values = { ordner: first(query.ordner), suche: search || undefined, ...params };
    for (const [key, value] of Object.entries(values)) {
      if (value) {
        merged.set(key, value);
      }
    }
    const text = merged.toString();
    return text ? `${base}?${text}` : base;
  };
  const title = currentFolder
    ? (folderLabels(folders, ctx.i18n).find((entry) => entry.id === currentFolder.id)?.label ?? currentFolder.name)
    : folder === null
      ? t("media.noFolder")
      : t("media.allImages");
  const from = result.totalDocs === 0 ? 0 : (result.page - 1) * result.limit + 1;
  const to = Math.min(result.page * result.limit, result.totalDocs);

  return (
    <>
      <div className="ed-page-head">
        <h1 className="ed-page-title">{title}</h1>
        <p className="ed-page-meta">{t("media.library")}</p>
      </div>
      {permissions.update ? (
        <div className="ed-folder-actions">
          {currentFolder ? <FolderActions apiPath={ctx.apiPath} folder={{ id: currentFolder.id, name: currentFolder.name }} listHref={base} /> : null}
          {folder !== null ? <CreateFolderForm apiPath={ctx.apiPath} parentId={currentFolder?.id ?? null} listHref={base} /> : null}
        </div>
      ) : null}
      <div className="ed-toolbar">
        <div className="ed-media-toolbar">
          <form className="ed-search" role="search" action={base} method="get">
            {first(query.ordner) ? <input type="hidden" name="ordner" value={first(query.ordner)} /> : null}
            <label className="ed-sr-only" htmlFor="ed-media-search">
              {t("media.searchLabel")}
            </label>
            <span className="ed-input-wrap">
              <Search className="ed-icon" aria-hidden />
              <input id="ed-media-search" className="ed-input" type="search" name="suche" defaultValue={search} placeholder={t("common.searchPlaceholder")} />
            </span>
            <button type="submit" className="ed-button">
              {t("common.search")}
            </button>
          </form>
          {permissions.create ? <LibraryUpload apiPath={ctx.apiPath} basePath={ctx.basePath} folderId={currentFolder?.id ?? null} /> : null}
        </div>
      </div>
      <p className="ed-page-meta" role="status">
        {result.totalDocs === 0 ? t("media.none") : t("media.range", { from, to, total: result.totalDocs })}
      </p>
      {result.totalDocs === 0 ? (
        <div className="ed-empty">
          {search ? (
            <>
              <p>{t("picker.noResults", { query: search })}</p>
              <a className="ed-button" href={href({ suche: undefined, seite: undefined })}>
                {t("media.resetSearch")}
              </a>
            </>
          ) : (
            <p>{permissions.create ? t("media.emptyUpload") : t("media.empty")}</p>
          )}
        </div>
      ) : (
        <ul className="ed-media-grid">
          {result.docs.map((item) => (
            <li key={item.id}>
              <a className="ed-media-tile" href={`${base}/${item.id}`}>
                <img src={thumbnailOf(item)} alt={item.alt} width={item.width} height={item.height} loading="lazy" />
                <span className="ed-media-tile__label">{item.filename}</span>
                <span className="ed-media-tile__meta">{formatBytes(ctx.i18n, item.size)}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {result.totalPages > 1 ? (
        <nav className="ed-pagination" aria-label={t("common.pages")}>
          <span>{t("common.pageOf", { page: result.page, total: result.totalPages })}</span>
          <span className="ed-pagination__links">
            {result.page > 1 ? (
              <a className="ed-button ed-button--ghost" href={href({ seite: String(result.page - 1) })}>
                <ChevronLeft className="ed-icon" aria-hidden />
                {t("media.prevPage")}
              </a>
            ) : null}
            {result.page < result.totalPages ? (
              <a className="ed-button ed-button--ghost" href={href({ seite: String(result.page + 1) })}>
                {t("media.nextPage")}
                <ChevronRight className="ed-icon" aria-hidden />
              </a>
            ) : null}
          </span>
        </nav>
      ) : null}
    </>
  );
}

function formatBytes({ formatNumber }: AdminI18n, bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${String(Math.max(1, Math.round(bytes / 1024)))} KB`;
  }
  return `${formatNumber(bytes / 1024 / 1024, { maximumFractionDigits: 1 })} MB`;
}

function thumbnailOf(item: MediaItem): string {
  const webp = item.sources.filter((source) => source.format === "webp");
  return (webp.find((source) => source.width >= 320) ?? webp.at(-1))?.url ?? item.url;
}

const PLACE_LABELS = { current: "place.current", draft: "place.draft", versions: "place.versions" } as const satisfies Record<string, AdminMessageKey>;

export async function MediaDetailPage({ ctx, user, id, query }: { ctx: AdminContext; user: AuthUser; id: string; query: Query }) {
  const media = ctx.cms.as(user).media;
  const item = await media.findById(id);
  if (!item) {
    notFound();
  }
  const { t, locale, formatDate } = ctx.i18n;
  const permissions = ctx.cms.mediaPermissions(user);
  const [usage, folders] = await Promise.all([media.usage(id), media.folders()]);
  const labels = new Map<string, string>();
  for (const collection of ctx.cms.config.collections) {
    labels.set(collection.slug, localizedText(collection.labels?.singular, locale) ?? collection.slug);
  }
  for (const global of ctx.cms.config.globals) {
    labels.set(global.slug, localizedText(global.label, locale) ?? global.slug);
  }
  const base = `${ctx.basePath}/medien`;
  return (
    <>
      <a className="ed-back" href={item.folderId ? `${base}?ordner=${item.folderId}` : base}>
        <ChevronLeft className="ed-icon" aria-hidden />
        {t("media.library")}
      </a>
      <div className="ed-page-head">
        <h1 className="ed-page-title">{item.filename}</h1>
        <p className="ed-page-meta">
          {t("media.meta", { width: item.width, height: item.height, size: formatBytes(ctx.i18n, item.size), date: formatDate(item.createdAt, DATE_TIME) })}
        </p>
      </div>
      <MediaDetailForm
        apiPath={ctx.apiPath}
        basePath={ctx.basePath}
        item={JSON.parse(JSON.stringify(item)) as MediaItem & { createdAt: string }}
        folders={folderLabels(folders, ctx.i18n)}
        canUpdate={permissions.update}
        canDelete={permissions.delete}
        usageCount={usage.length}
        uploaded={first(query.hochgeladen) === "1"}
      />
      <section className="ed-section" aria-labelledby="ed-usage-title">
        <h2 className="ed-section-heading" id="ed-usage-title">
          {t("media.usage")}
        </h2>
        {usage.length === 0 ? (
          <p className="ed-hint">{t("media.unused")}</p>
        ) : (
          <ul className="ed-usage">
            {usage.map((entry) => (
              <li key={`${entry.entity}-${entry.entryId}`}>
                <a
                  className="ed-link"
                  href={entry.kind === "global" ? `${ctx.basePath}/einzeleintraege/${entry.entity}` : `${ctx.basePath}/inhalte/${entry.entity}/${entry.entryId}`}
                >
                  {entry.title ?? labels.get(entry.entity) ?? entry.entity}
                </a>
                <span className="ed-hint">{` · ${labels.get(entry.entity) ?? entry.entity} · ${entry.places.map((place) => t(PLACE_LABELS[place])).join(", ")}`}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
