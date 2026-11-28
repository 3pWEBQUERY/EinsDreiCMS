import {
  ADMIN_ROLE,
  clientFields,
  emptyEntry,
  localizedText,
  titleFieldOf,
  type AuthUser,
  type CollectionApi,
  type CollectionConfig,
  type Fields,
  type GlobalApi,
  type GlobalConfig,
} from "@einsdrei/cms";
import { ChevronLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { EntryEditor, type EntryState, type LocaleSwitch } from "../client/EntryEditor.js";
import type { Data, RelationOption } from "../client/FieldEditor.js";
import type { ScheduleState } from "../client/SchedulePanel.js";
import type { AdminContext } from "../context.js";
import type { Query } from "./CollectionList.js";

function relationTargets(fields: Fields, into = new Set<string>()): Set<string> {
  for (const field of Object.values(fields)) {
    if (field.type === "relationship") {
      into.add(field.to);
    } else if (field.type === "group" || field.type === "list") {
      relationTargets(field.fields, into);
    } else if (field.type === "blocks") {
      for (const block of field.blocks) {
        relationTargets(block.fields, into);
      }
    }
  }
  return into;
}

/** Auswahl für Verknüpfungen: Titel aller lesbaren Einträge des Ziel-Inhaltstyps. */
async function relationOptions(ctx: AdminContext, user: AuthUser, fields: Fields): Promise<Record<string, RelationOption[]>> {
  const result: Record<string, RelationOption[]> = {};
  const scoped = ctx.cms.as(user).collections as Record<string, CollectionApi<Fields> | undefined>;
  for (const slug of relationTargets(fields)) {
    const target = ctx.cms.config.collections.find((collection) => collection.slug === slug);
    const api = scoped[slug];
    if (!target || !api) {
      continue;
    }
    const titleField = titleFieldOf(target);
    const found = await api.find({ pagination: false, ...(titleField ? { sort: titleField as never } : {}) }).catch(() => undefined);
    result[slug] = (found?.docs ?? []).map((doc) => {
      const title = titleField ? (doc as Record<string, unknown>)[titleField] : undefined;
      return { id: doc.id, label: typeof title === "string" && title ? title : ctx.i18n.t("relation.untitled", { id: doc.id.slice(0, 8) }) };
    });
  }
  return result;
}

/** Namen für den Versionsverlauf. Nur Administratoren sehen die Benutzerliste; sonst bleibt der Verlauf ohne Namen. */
async function people(ctx: AdminContext, user: AuthUser): Promise<Record<string, string>> {
  if (user.role !== ADMIN_ROLE) {
    return { [user.id]: user.name ?? user.email };
  }
  const users = await ctx.cms.auth.listUsers(user);
  return Object.fromEntries(users.map((record) => [record.id, record.name ?? record.email]));
}

function localeSwitch(ctx: AdminContext, query: Query, href: string): { locale: string | undefined; switcher: LocaleSwitch | undefined } {
  const localization = ctx.cms.config.localization;
  if (!localization) {
    return { locale: undefined, switcher: undefined };
  }
  const requested = typeof query.sprache === "string" ? query.sprache : undefined;
  const current = localization.locales.some((locale) => locale.code === requested) ? (requested ?? localization.defaultLocale) : localization.defaultLocale;
  return {
    locale: current,
    switcher: {
      current,
      options: localization.locales.map((locale) => ({
        code: locale.code,
        label: locale.label,
        href: locale.code === localization.defaultLocale ? href : `${href}?sprache=${locale.code}`,
      })),
    },
  };
}

function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <a className="ed-back" href={href}>
      <ChevronLeft className="ed-icon" aria-hidden />
      {label}
    </a>
  );
}

export async function CollectionEntryPage({
  ctx,
  user,
  collection,
  id,
  query,
}: {
  ctx: AdminContext;
  user: AuthUser;
  collection: CollectionConfig;
  id: string | null;
  query: Query;
}) {
  const api = (ctx.cms.as(user).collections as Record<string, CollectionApi<Fields> | undefined>)[collection.slug];
  if (!api) {
    notFound();
  }
  const listHref = `${ctx.basePath}/inhalte/${collection.slug}`;
  const permissions = ctx.cms.permissions(user)[collection.slug];
  if (!permissions) {
    notFound();
  }
  const { locale, switcher } = localeSwitch(ctx, query, id ? `${listHref}/${id}` : `${listHref}/neu`);
  const { t, locale: uiLocale } = ctx.i18n;
  const noun = localizedText(collection.labels?.singular, uiLocale) ?? t("common.entry");
  let initial: EntryState;
  if (id === null) {
    if (!permissions.create) {
      notFound();
    }
    initial = { id: null, status: "draft", deletedAt: null, updatedAt: null, hasDraft: false, draftUpdatedAt: null, data: emptyEntry(collection.fields) };
  } else {
    // Bearbeitet wird der Arbeitsstand: offener Entwurf, sonst der gespeicherte Stand.
    const doc = await api.findById(id, { includeTrash: true, fallback: false, draft: true, ...(locale ? { locale } : {}) });
    if (!doc) {
      notFound();
    }
    const record = doc as Record<string, unknown>;
    initial = {
      id: doc.id,
      status: doc.status,
      deletedAt: doc.deletedAt ? doc.deletedAt.toISOString() : null,
      updatedAt: doc.updatedAt.toISOString(),
      hasDraft: doc.hasDraft,
      draftUpdatedAt: doc.draftUpdatedAt ? doc.draftUpdatedAt.toISOString() : null,
      data: JSON.parse(JSON.stringify(Object.fromEntries(Object.keys(collection.fields).map((name) => [name, record[name]])))) as Data,
    };
  }
  const titleField = titleFieldOf(collection);
  const titleValue = titleField ? initial.data[titleField] : undefined;
  const title = id === null ? t("common.create", { noun }) : typeof titleValue === "string" && titleValue !== "" ? titleValue : noun;

  return (
    <>
      <BackLink href={listHref} label={localizedText(collection.labels?.plural, uiLocale) ?? collection.slug} />
      <div className="ed-page-head">
        <h1 className="ed-page-title">{title}</h1>
      </div>
      <EntryEditor
        kind="collection"
        slug={collection.slug}
        noun={noun}
        fields={clientFields(collection.fields, uiLocale)}
        drafts={collection.drafts ?? true}
        initial={initial}
        permissions={permissions}
        apiPath={ctx.apiPath}
        basePath={ctx.basePath}
        listHref={listHref}
        relationOptions={await relationOptions(ctx, user, collection.fields)}
        locale={switcher}
        canUpload={ctx.cms.mediaPermissions(user).create}
        people={await people(ctx, user)}
        schedule={id !== null && permissions.publish ? await scheduleOf(ctx, { slug: collection.slug, id, locale }) : undefined}
        historyHref={id !== null && user.role === ADMIN_ROLE ? `${ctx.basePath}/aenderungen?bereich=${collection.slug}&eintrag=${id}` : undefined}
      />
    </>
  );
}

/** Geplante Veröffentlichung für das Formular (Zeitpunkt als ISO-Text). */
async function scheduleOf(ctx: AdminContext, target: { slug: string; id?: string; locale: string | undefined }): Promise<ScheduleState | null> {
  const planned = await ctx.cms.schedule.get(target);
  return planned ? { publishAt: planned.publishAt.toISOString(), error: planned.error } : null;
}

export async function GlobalEntryPage({ ctx, user, global, query, href: pageHref, intro }: { ctx: AdminContext; user: AuthUser; global: GlobalConfig; query: Query; href?: string; intro?: string }) {
  const api = (ctx.cms.as(user).globals as Record<string, GlobalApi<Fields> | undefined>)[global.slug];
  const permissions = ctx.cms.permissions(user)[global.slug];
  if (!api || permissions?.read !== true) {
    notFound();
  }
  const href = pageHref ?? `${ctx.basePath}/einzeleintraege/${global.slug}`;
  const { locale, switcher } = localeSwitch(ctx, query, href);
  const doc = await api.get({ fallback: false, draft: true, ...(locale ? { locale } : {}) });
  const record = doc as Record<string, unknown>;
  const initial: EntryState = {
    id: null,
    status: doc.status,
    deletedAt: null,
    updatedAt: doc.updatedAt ? doc.updatedAt.toISOString() : null,
    hasDraft: doc.hasDraft,
    draftUpdatedAt: doc.draftUpdatedAt ? doc.draftUpdatedAt.toISOString() : null,
    data: JSON.parse(JSON.stringify(Object.fromEntries(Object.keys(global.fields).map((name) => [name, record[name]])))) as Data,
  };
  const label = localizedText(global.label, ctx.i18n.locale) ?? global.slug;
  return (
    <>
      <div className="ed-page-head">
        <h1 className="ed-page-title">{label}</h1>
      </div>
      {intro ? <p className="ed-hint">{intro}</p> : null}
      <EntryEditor
        kind="global"
        slug={global.slug}
        noun={label}
        fields={clientFields(global.fields, ctx.i18n.locale)}
        drafts={global.drafts ?? true}
        initial={initial}
        permissions={permissions}
        apiPath={ctx.apiPath}
        basePath={ctx.basePath}
        listHref={href}
        relationOptions={await relationOptions(ctx, user, global.fields)}
        locale={switcher}
        canUpload={ctx.cms.mediaPermissions(user).create}
        people={await people(ctx, user)}
        schedule={permissions.publish ? await scheduleOf(ctx, { slug: global.slug, locale }) : undefined}
        historyHref={user.role === ADMIN_ROLE ? `${ctx.basePath}/aenderungen?bereich=${global.slug}` : undefined}
      />
    </>
  );
}
