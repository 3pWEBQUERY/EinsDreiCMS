/**
 * Nach dem Schreiben: Projekte benachrichtigen (z. B. Zwischenspeicher gezielt erneuern) und
 * Weiterleitungen anlegen, wenn sich die Adresse eines veröffentlichten Eintrags ändert.
 */
import type { AuditRecord } from "../audit/log.js";
import { titleFieldOf, type CmsConfig, type CollectionConfig } from "../config/define.js";
import type { MediaApi } from "../media/service.js";
import type { CollectionApi, GlobalApi } from "./types.js";

/** Eine Änderung an Inhalten, nachdem sie gespeichert ist. */
export interface ContentChange {
  kind: "collection" | "global" | "media";
  /** Slug des Inhaltstyps oder Einzeleintrags; bei Medien `media`. */
  slug: string;
  /** Eintrag oder Bild; bei Einzeleinträgen `null`. */
  id: string | null;
  action: "create" | "update" | "publish" | "unpublish" | "discardDraft" | "restoreVersion" | "delete" | "restore" | "purge";
  /** Kann sich geändert haben, was Besucher sehen? (Entwürfe nicht.) */
  visible: boolean;
  /** Adressen, die vorher oder nachher zum Eintrag gehörten (für gezieltes Erneuern). */
  urls: string[];
}

/** Für `createCms`: Benachrichtigung, Weiterleitungen und Fehlermeldung zusammen. */
export type { ChangeContext };

/** Schlüssel des Änderungsstands: `collection:<slug>`, `global:<slug>` oder `media`. */
export function changeKey(change: Pick<ContentChange, "kind" | "slug">): string {
  return change.kind === "media" ? "media" : `${change.kind}:${change.slug}`;
}

export type ChangeListener = (change: ContentChange) => void | Promise<void>;

type AnyCollection = CollectionApi<never>;
type AnyGlobal = GlobalApi<never>;
type Doc = Readonly<Record<string, unknown>> & { id: string; status?: string };

interface ChangeContext {
  config: CmsConfig;
  /** Zugriff mit vollen Rechten (Adressen lesen, Weiterleitungen schreiben). */
  system: () => Record<string, AnyCollection>;
  notify: (change: ContentChange) => Promise<void>;
  /** Änderungsprotokoll (Fehler werden gemeldet, nicht geworfen). */
  audit: (record: AuditRecord) => Promise<void>;
  report: (error: unknown) => void;
}

/** Wer ändert: Person oder System (`null`). */
export type ChangeActorId = string | null;

function titleOf(collection: CollectionConfig, doc: Doc | null | undefined): string | null {
  const field = titleFieldOf(collection);
  const value = field && doc ? doc[field] : undefined;
  return typeof value === "string" && value.trim() ? value.trim().slice(0, 200) : null;
}

function labelOf(label: unknown, fallback: string): string {
  if (typeof label === "string") {
    return label;
  }
  if (typeof label === "object" && label !== null) {
    const values = label as Record<string, unknown>;
    const value: unknown = values.de ?? Object.values(values)[0];
    if (typeof value === "string") {
      return value;
    }
  }
  return fallback;
}

/** Veröffentlichte Adressen eines Eintrags pro Sprache (nur Sprachen mit eigener Übersetzung). */
async function publishedUrls(collection: CollectionConfig, store: AnyCollection, id: string, locales: readonly (string | undefined)[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  if (!collection.url) {
    return result;
  }
  for (const locale of locales) {
    // Ohne Rückfall: Eine noch nicht übersetzte Sprache hat keine eigene Adresse.
    const doc = (await store.findById(id, locale ? { locale, fallback: false } : {})) as Doc | null;
    if (doc?.status !== "published" || doc.deletedAt) {
      continue;
    }
    const url = collection.url(doc, { locale });
    if (url) {
      result.set(locale ?? "", url);
    }
  }
  return result;
}

/** Legt `from → to` an (oder aktualisiert sie), kürzt Ketten ab und vermeidet Schleifen. */
async function addRedirect(ctx: ChangeContext, from: string, to: string): Promise<void> {
  const settings = ctx.config.redirects;
  if (!settings) {
    return;
  }
  const store = ctx.system()[settings.collection];
  if (!store) {
    return;
  }
  const fromField = settings.from ?? "from";
  const toField = settings.to ?? "to";
  const permanentField = settings.permanent ?? (ctx.config.collections.find((c) => c.slug === settings.collection)?.fields.permanent?.type === "checkbox" ? "permanent" : undefined);
  const where = (name: string, value: string) => ({ where: { [name]: { equals: value } }, trash: "include", limit: 100 }) as never;
  const status = { status: "published" } as const;

  // Eine Weiterleitung von der neuen Adresse weg wäre eine Schleife (endgültig löschen geht über den Papierkorb).
  for (const doc of (await store.find(where(fromField, to))).docs as Doc[]) {
    if (!doc.deletedAt) {
      await store.delete(doc.id);
    }
    await store.purge(doc.id);
  }
  // Wer auf die alte Adresse zeigte, zeigt jetzt direkt aufs neue Ziel.
  for (const doc of (await store.find(where(toField, from))).docs as Doc[]) {
    await store.update({ id: doc.id, ...status, data: { [toField]: to } } as never);
  }
  const data: Record<string, unknown> = { [fromField]: from, [toField]: to };
  if (permanentField) {
    data[permanentField] = true;
  }
  const [existing] = (await store.find(where(fromField, from))).docs as Doc[];
  if (existing) {
    if (existing.deletedAt) {
      await store.restore(existing.id);
    }
    await store.update({ id: existing.id, ...status, data } as never);
  } else {
    await store.create({ ...status, data } as never);
  }
  await ctx.notify({ kind: "collection", slug: settings.collection, id: null, action: "update", visible: true, urls: [from] });
}

const COLLECTION_ACTIONS = ["create", "update", "unpublish", "discardDraft", "restoreVersion", "delete", "restore", "purge"] as const;

/** Umhüllt einen Inhaltstyp: Benachrichtigung und Weiterleitungen nach dem Schreiben. */
export function watchCollection(
  store: AnyCollection,
  collection: CollectionConfig,
  ctx: ChangeContext,
  actorId: ChangeActorId = null,
  auditExtra?: Readonly<Record<string, unknown>>,
): AnyCollection {
  const locales = ctx.config.localization ? ctx.config.localization.locales.map((locale) => locale.code) : [undefined];
  const wrapped: Record<string, unknown> = Object.create(store) as Record<string, unknown>;
  for (const action of COLLECTION_ACTIONS) {
    const original = ((store as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>)[action] as (...args: unknown[]) => Promise<unknown>).bind(store);
    wrapped[action] = async (...args: unknown[]) => {
      const first = args[0] as { id?: string; status?: string; locale?: string; data?: Record<string, unknown> } | string | undefined;
      const id = typeof first === "string" ? first : first?.id;
      const publishing = action === "update" && typeof first === "object" && first.status === "published";
      const system = ctx.system()[collection.slug];
      const before = id && system && collection.url ? await publishedUrls(collection, system, id, locales) : new Map<string, string>();
      // Titel für das Protokoll, bevor ein Eintrag verschwindet.
      const previous = id && system && (action === "delete" || action === "purge") ? ((await system.findById(id, { trash: "include" } as never).catch(() => null)) as Doc | null) : null;
      const result = (await original(...args)) as Doc | undefined;
      const targetId = id ?? result?.id ?? null;
      const after = targetId && system && collection.url && action !== "purge" ? await publishedUrls(collection, system, targetId, locales) : new Map<string, string>();
      if (publishing) {
        for (const [locale, url] of before) {
          const next = after.get(locale);
          if (next && next !== url) {
            // Der Eintrag ist gespeichert; scheitert die Weiterleitung, wird das gemeldet, nicht geworfen.
            await addRedirect(ctx, url, next).catch(ctx.report);
          }
        }
      }
      const created = action === "create" && result?.status === "published";
      if (targetId) {
        await ctx
          .audit({
            actorId,
            kind: "collection",
            slug: collection.slug,
            entryId: targetId,
            title: action === "purge" ? null : titleOf(collection, result ?? previous),
            action: publishing ? "publish" : action,
            locale: typeof first === "object" ? first.locale : undefined,
            fields: typeof first === "object" && first.data ? Object.keys(first.data) : undefined,
            extra: auditExtra,
          })
          .catch(ctx.report);
      }
      await ctx.notify({
        kind: "collection",
        slug: collection.slug,
        id: targetId,
        action: publishing ? "publish" : action,
        // Speichern als Entwurf ändert nichts für Besucher; ohne Entwürfe ist alles sofort sichtbar.
        visible: publishing || created || (action === "update" && collection.drafts === false) || !["create", "update", "discardDraft", "restoreVersion"].includes(action),
        urls: [...new Set([...before.values(), ...after.values()])],
      });
      return result;
    };
  }
  return wrapped as unknown as AnyCollection;
}

const GLOBAL_ACTIONS = ["update", "discardDraft", "restoreVersion"] as const;

export function watchGlobal(
  store: AnyGlobal,
  slug: string,
  drafts: boolean,
  ctx: ChangeContext,
  actorId: ChangeActorId = null,
  label?: unknown,
  auditExtra?: Readonly<Record<string, unknown>>,
): AnyGlobal {
  const wrapped: Record<string, unknown> = Object.create(store) as Record<string, unknown>;
  for (const action of GLOBAL_ACTIONS) {
    const original = ((store as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>)[action] as (...args: unknown[]) => Promise<unknown>).bind(store);
    wrapped[action] = async (...args: unknown[]) => {
      const result = await original(...args);
      const first = args[0] as { status?: string; locale?: string; data?: Record<string, unknown> } | undefined;
      const publishing = action === "update" && (first?.status === "published" || !drafts);
      await ctx
        .audit({
          actorId,
          kind: "global",
          slug,
          entryId: null,
          title: labelOf(label, slug),
          action: publishing ? "publish" : action,
          locale: first?.locale,
          fields: first?.data ? Object.keys(first.data) : undefined,
          extra: auditExtra,
        })
        .catch(ctx.report);
      await ctx.notify({ kind: "global", slug, id: null, action: publishing ? "publish" : action, visible: publishing, urls: [] });
      return result;
    };
  }
  return wrapped as unknown as AnyGlobal;
}

/** Bilder: Alternativtext, Fokuspunkt und Löschen ändern, was Besucher sehen. */
export function watchMedia(api: MediaApi, ctx: ChangeContext, actorId: ChangeActorId = null): MediaApi {
  // Die Mediathek ist eine Klasse: Methoden über den Prototyp erben, nur drei ersetzen.
  const wrapped = Object.create(api) as MediaApi;
  const audit = (record: Pick<AuditRecord, "entryId" | "title" | "action" | "fields">) =>
    ctx.audit({ actorId, kind: "media", slug: "media", ...record }).catch(ctx.report);
  wrapped.upload = async (args) => {
    const result = await api.upload(args);
    await audit({ entryId: result.id, title: result.filename, action: "upload" });
    return result;
  };
  wrapped.update = async (id, args) => {
    const result = await api.update(id, args);
    await audit({ entryId: id, title: result.filename, action: "update", fields: Object.keys(args) });
    await ctx.notify({ kind: "media", slug: "media", id, action: "update", visible: true, urls: [] });
    return result;
  };
  wrapped.delete = async (id) => {
    const previous = await api.findById(id).catch(() => null);
    await api.delete(id);
    await audit({ entryId: id, title: previous?.filename ?? null, action: "delete" });
    await ctx.notify({ kind: "media", slug: "media", id, action: "delete", visible: true, urls: [] });
  };
  return wrapped;
}
