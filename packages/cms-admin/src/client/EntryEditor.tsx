"use client";

import type { BlockConfig, EntityPermissions, Fields } from "@einsdrei/cms";
import { useEffect, useMemo, useRef, useState } from "react";
import type { AdminI18n } from "../i18n.js";
import { apiRequest, type FieldIssue } from "./api.js";
import { ConfirmDialog } from "./ConfirmDialog.js";
import { blockLabel, fieldId, FieldList, type Data, type RelationOption } from "./FieldEditor.js";
import { useAdminI18n } from "./i18n.js";
import { useFocusAfterRender } from "./useFocusAfterRender.js";
import { SchedulePanel, type ScheduleState } from "./SchedulePanel.js";
import { VersionHistory } from "./VersionHistory.js";

type Status = "draft" | "published";

export interface EntryState {
  id: string | null;
  status: Status;
  deletedAt: string | null;
  updatedAt: string | null;
  /** Es gibt Änderungen neben dem veröffentlichten Stand. */
  hasDraft: boolean;
  draftUpdatedAt: string | null;
  data: Data;
}

export interface LocaleSwitch {
  current: string;
  options: { code: string; label: string; href: string }[];
}

export interface EntryEditorProps {
  kind: "collection" | "global";
  slug: string;
  /** Anzeigename in Meldungen, z. B. «Seite». */
  noun: string;
  fields: Fields;
  drafts: boolean;
  initial: EntryState;
  permissions: EntityPermissions;
  apiPath: string;
  basePath: string;
  listHref: string;
  relationOptions: Record<string, RelationOption[]>;
  locale?: LocaleSwitch | undefined;
  /** Darf Bilder hochladen. */
  canUpload: boolean;
  /** Namen der Personen für den Versionsverlauf (nur, wenn bekannt). */
  people: Record<string, string>;
  /** Geplante Veröffentlichung; `undefined`: Planen nicht möglich (kein Recht, keine Entwürfe). */
  schedule?: ScheduleState | null | undefined;
  /** Änderungsprotokoll dieses Eintrags (nur Administratoren). */
  historyHref?: string | undefined;
}

type Pending = "save" | "publish" | "unpublish" | "discard" | "trash" | "restore" | "purge" | null;
type Dialog = "trash" | "purge" | "discard" | "unpublish" | null;

const TIME: Intl.DateTimeFormatOptions = { timeStyle: "short" };
const DATE_TIME: Intl.DateTimeFormatOptions = { dateStyle: "short", timeStyle: "short" };

function pickFields(fields: Fields, source: Data): Data {
  return Object.fromEntries(Object.keys(fields).map((name) => [name, source[name]]));
}

/** Formular zum Anlegen und Bearbeiten eines Eintrags oder Einzeleintrags. */
export function EntryEditor(props: EntryEditorProps) {
  const { kind, slug, noun, fields, drafts, initial, permissions, apiPath, basePath, listHref, relationOptions, locale, canUpload, people, schedule, historyHref } = props;
  const i18n = useAdminI18n();
  const { t, formatDate } = i18n;
  const [entry, setEntry] = useState(initial);
  const [data, setData] = useState<Data>(initial.data);
  const [saved, setSaved] = useState(() => JSON.stringify(initial.data));
  const [pending, setPending] = useState<Pending>(null);
  const [issues, setIssues] = useState<FieldIssue[]>([]);
  const [message, setMessage] = useState<{ kind: "error" | "success" | "session"; text: string } | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const alertRef = useRef<HTMLParagraphElement>(null);
  const focusAfterRender = useFocusAfterRender();

  const isNew = entry.id === null && kind === "collection";
  const trashed = entry.deletedAt !== null;
  const dirty = JSON.stringify(data) !== saved;
  const localeQuery = locale ? { locale: locale.current } : {};

  const readOnlyReason = useMemo(() => {
    if (trashed) {
      return t("entry.trashedReadOnly");
    }
    if (isNew ? !permissions.create : !permissions.update) {
      return t("entry.noPermission");
    }
    if (!drafts && !permissions.publish) {
      return t("entry.publishOnly");
    }
    return null;
  }, [trashed, isNew, permissions, drafts, t]);

  // Ungespeicherte Änderungen beim Verlassen der Seite nachfragen.
  useEffect(() => {
    if (!dirty) {
      return;
    }
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
    };
  }, [dirty]);

  const endpoint = kind === "global" ? `${apiPath}/globals/${slug}` : isNew ? `${apiPath}/${slug}` : `${apiPath}/${slug}/${entry.id ?? ""}`;

  function fail(status: number, text: string, fieldIssues: FieldIssue[]) {
    if (status === 401) {
      setMessage({ kind: "session", text });
      focusAfterRender(alertRef);
      return;
    }
    if (status === 422 && fieldIssues.length > 0) {
      setIssues(fieldIssues);
      setMessage(null);
      focusAfterRender(summaryRef);
      return;
    }
    setMessage({ kind: "error", text });
    focusAfterRender(alertRef);
  }

  async function save(status: Status, action: Exclude<Pending, null>) {
    setPending(action);
    setMessage(null);
    const result = await apiRequest<Record<string, unknown>>(endpoint, isNew ? "POST" : "PATCH", {
      data,
      ...(drafts ? { status } : {}),
      ...localeQuery,
    });
    setPending(null);
    if (!result.ok) {
      fail(result.status, result.message, result.issues);
      return;
    }
    setIssues([]);
    const next = pickFields(fields, result.data);
    const id = typeof result.data.id === "string" ? result.data.id : null;
    if (isNew && id) {
      setSaved(JSON.stringify(data));
      window.location.assign(`${listHref}/${id}`);
      return;
    }
    applyResult(result.data, next);
    const time = formatDate(new Date(), TIME);
    const live = result.data.status === "published";
    const text =
      action === "publish" || !drafts
        ? t("entry.publishedAt", { time })
        : live
          ? t("entry.draftSavedLive", { time })
          : t("entry.savedAt", { time });
    setMessage({ kind: "success", text });
  }

  function applyResult(doc: Record<string, unknown>, next: Data) {
    setData(next);
    setSaved(JSON.stringify(next));
    setEntry({
      ...entry,
      status: (doc.status as Status | undefined) ?? entry.status,
      updatedAt: (doc.updatedAt as string | null | undefined) ?? null,
      hasDraft: doc.hasDraft === true,
      draftUpdatedAt: (doc.draftUpdatedAt as string | null | undefined) ?? null,
      data: next,
    });
  }

  /** Zurückziehen oder Entwurf verwerfen. */
  async function draftAction(action: "unpublish" | "discard") {
    setPending(action);
    setMessage(null);
    const result = await apiRequest<Record<string, unknown>>(action === "unpublish" ? `${endpoint}/unpublish` : `${endpoint}/draft`, action === "unpublish" ? "POST" : "DELETE");
    setPending(null);
    setDialog(null);
    if (!result.ok) {
      fail(result.status, result.message, []);
      return;
    }
    // Die Antwort zeigt die Standardsprache; in einer anderen Sprache den Arbeitsstand neu laden.
    const doc = locale ? await reload() : result.data;
    if (!doc) {
      return;
    }
    applyResult(doc, pickFields(fields, doc));
    setIssues([]);
    setMessage({
      kind: "success",
      text: action === "unpublish" ? t("entry.unpublishedAt", { time: formatDate(new Date(), TIME) }) : t("entry.draftDiscarded"),
    });
  }

  async function reload(): Promise<Record<string, unknown> | null> {
    const params = new URLSearchParams({ draft: "true", fallback: "false" });
    if (locale) {
      params.set("locale", locale.current);
    }
    const result = await apiRequest<Record<string, unknown>>(`${endpoint}?${params.toString()}`, "GET");
    if (!result.ok) {
      fail(result.status, result.message, []);
      return null;
    }
    return result.data;
  }

  async function lifecycle(action: "trash" | "restore" | "purge") {
    setPending(action);
    const url = action === "restore" ? `${endpoint}/restore` : action === "purge" ? `${endpoint}?permanent=true` : endpoint;
    const result = await apiRequest(url, action === "restore" ? "POST" : "DELETE");
    setPending(null);
    setDialog(null);
    if (!result.ok) {
      fail(result.status, result.message, []);
      return;
    }
    if (action === "restore") {
      setEntry({ ...entry, deletedAt: null });
      setMessage({ kind: "success", text: t("entry.restored", { noun }) });
      return;
    }
    window.location.assign(action === "trash" ? `${listHref}?filter=trash` : listHref);
  }

  const statusLabel = trashed ? t("status.trash") : entry.status === "published" ? t("status.published") : t("status.draft");
  const busy = pending !== null;
  const canEdit = readOnlyReason === null;
  const live = !isNew && entry.status === "published";

  return (
    <form
      className="ed-editor"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save(drafts ? "draft" : "published", "save");
      }}
    >
      <div className="ed-editor__bar">
        <div className="ed-editor__state" role="status" aria-live="polite">
          {isNew ? null : <span className={`ed-status ed-status--${trashed ? "trash" : entry.status}`}>{statusLabel}</span>}
          {live && entry.hasDraft && !trashed ? (
            <span className="ed-draft-note">
              {entry.draftUpdatedAt ? t("entry.draftNoteDate", { date: formatDate(entry.draftUpdatedAt, DATE_TIME) }) : t("entry.draftNote")}
            </span>
          ) : null}
          {dirty ? <span className="ed-dirty">{t("common.unsavedChanges")}</span> : null}
          {message?.kind === "success" ? <span className="ed-saved">{message.text}</span> : null}
        </div>
        <div className="ed-editor__actions">
          {trashed ? (
            <>
              {permissions.delete ? (
                <button type="button" className="ed-button ed-button--danger" onClick={() => { setDialog("purge"); }} disabled={busy}>
                  {t("common.deletePermanently")}
                </button>
              ) : null}
              {permissions.delete ? (
                <button type="button" className="ed-button ed-button--primary" onClick={() => void lifecycle("restore")} disabled={busy}>
                  {pending === "restore" ? t("entry.restoring") : t("entry.restore")}
                </button>
              ) : null}
            </>
          ) : (
            <>
              {!isNew && kind === "collection" && permissions.delete ? (
                <button type="button" className="ed-button ed-button--ghost" onClick={() => { setDialog("trash"); }} disabled={busy}>
                  {t("entry.trash")}
                </button>
              ) : null}
              {canEdit && drafts && live && kind === "collection" && permissions.publish ? (
                <button type="button" className="ed-button ed-button--ghost" onClick={() => { setDialog("unpublish"); }} disabled={busy}>
                  {t("entry.unpublish")}
                </button>
              ) : null}
              {canEdit && drafts && live && entry.hasDraft ? (
                <button type="button" className="ed-button ed-button--ghost" onClick={() => { setDialog("discard"); }} disabled={busy}>
                  {t("entry.discard")}
                </button>
              ) : null}
              {canEdit && drafts ? (
                <button type="submit" className={`ed-button${permissions.publish ? "" : " ed-button--primary"}`} disabled={busy}>
                  {pending === "save" ? t("common.saving") : live ? t("entry.saveAsDraft") : t("entry.saveDraft")}
                </button>
              ) : null}
              {canEdit && permissions.publish ? (
                <button
                  type="button"
                  className="ed-button ed-button--primary"
                  onClick={() => void save("published", "publish")}
                  disabled={busy}
                >
                  {pending === "publish"
                    ? t("entry.publishing")
                    : !drafts
                      ? t("common.save")
                      : live
                        ? t("entry.publishChanges")
                        : t("entry.publish")}
                </button>
              ) : null}
            </>
          )}
        </div>
      </div>

      {locale ? (
        <nav aria-label={t("entry.localeNav")} className="ed-locales">
          <ul className="ed-tabs">
            {locale.options.map((option) => (
              <li key={option.code}>
                <a className="ed-tab" href={option.href} aria-current={option.code === locale.current ? "page" : undefined}>
                  {option.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}

      {readOnlyReason ? <p className="ed-alert ed-alert--info">{readOnlyReason}</p> : null}
      {canEdit && live && drafts && !permissions.publish ? (
        <p className="ed-alert ed-alert--info">{t("entry.draftOnlyInfo")}</p>
      ) : null}

      {message && message.kind !== "success" ? (
        <p className="ed-alert" role="alert" tabIndex={-1} ref={alertRef}>
          {message.text}
          {message.kind === "session" ? (
            <>
              {t("entry.sessionKeep")}
              <a href={`${basePath}/anmelden`} target="_blank" rel="noopener">
                {t("entry.sessionLink")}
              </a>
              {t("entry.sessionAfter")}
            </>
          ) : null}
        </p>
      ) : null}

      {issues.length > 0 ? (
        <div className="ed-alert ed-summary" role="alert" tabIndex={-1} ref={summaryRef} aria-labelledby="ed-summary-title">
          <p id="ed-summary-title" className="ed-summary__title">
            {issues.length === 1 ? t("entry.summaryOne") : t("entry.summaryMany", { n: issues.length })}
          </p>
          <ul>
            {issues.map((issue) => (
              <li key={`${issue.path}-${issue.message}`}>
                <a
                  href={`#${fieldId(issue.path)}`}
                  onClick={(event) => {
                    event.preventDefault();
                    const target = document.getElementById(fieldId(issue.path));
                    const focusable = target?.matches("input, select, textarea, [contenteditable]")
                      ? target
                      : target?.querySelector<HTMLElement>("input, select, textarea, [contenteditable=true]");
                    (focusable ?? target)?.focus();
                    target?.scrollIntoView({ block: "center" });
                  }}
                >
                  {labelForPath(fields, issue.path, data, i18n) ?? noun}
                </a>
                {`: ${issue.message}`}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <FieldList
        fields={fields}
        data={data}
        pathPrefix=""
        ctx={{ issues, readOnly: !canEdit, relationOptions, drafts, apiPath, canUpload }}
        onChange={(next) => {
          setData(next);
          if (issues.length > 0) {
            // Fehler eines geänderten Felds verschwinden, sobald es angepasst wird.
            setIssues(issues.filter((issue) => JSON.stringify(readPath(next, issue.path)) === JSON.stringify(readPath(data, issue.path))));
          }
        }}
      />

      {!isNew && drafts ? (
        <VersionHistory
          endpoint={endpoint}
          people={people}
          canRestore={canEdit}
          dirty={dirty}
          onRestored={async (number, doc) => {
            const current = locale ? await reload() : doc;
            if (!current) {
              return;
            }
            applyResult(current, pickFields(fields, current));
            setIssues([]);
            setMessage({
              kind: "success",
              text: live ? t("entry.versionRestoredLive", { n: number }) : t("entry.versionRestored", { n: number }),
            });
          }}
        />
      ) : null}

      {!isNew && !trashed && drafts && permissions.publish && schedule !== undefined ? (
        <SchedulePanel endpoint={endpoint} locale={locale?.current} initial={schedule} dirty={dirty} />
      ) : null}

      {!isNew && historyHref ? (
        <p className="ed-history-link">
          <a className="ed-link" href={historyHref}>
            {t("audit.entryHistory")}
          </a>
        </p>
      ) : null}

      <ConfirmDialog
        open={dialog === "discard"}
        title={t("entry.discardTitle")}
        confirmLabel={t("entry.discard")}
        danger
        pending={pending === "discard"}
        onConfirm={() => void draftAction("discard")}
        onCancel={() => { setDialog(null); }}
      >
        <p>{t("entry.discardText")}</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === "unpublish"}
        title={t("entry.unpublishTitle", { noun })}
        confirmLabel={t("entry.unpublish")}
        pending={pending === "unpublish"}
        onConfirm={() => void draftAction("unpublish")}
        onCancel={() => { setDialog(null); }}
      >
        <p>{t("entry.unpublishText")}</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === "trash"}
        title={t("entry.trashTitle", { noun })}
        confirmLabel={t("entry.trash")}
        pending={pending === "trash"}
        onConfirm={() => void lifecycle("trash")}
        onCancel={() => { setDialog(null); }}
      >
        <p>{t("entry.trashText")}</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === "purge"}
        title={t("entry.purgeTitle", { noun })}
        confirmLabel={t("common.deletePermanently")}
        danger
        pending={pending === "purge"}
        onConfirm={() => void lifecycle("purge")}
        onCancel={() => { setDialog(null); }}
      >
        <p>{t("entry.purgeText")}</p>
      </ConfirmDialog>
    </form>
  );
}

/** Lesbarer Name eines Feldpfads, z. B. «Preise 2 › Preis» für «prices.1.price» oder «Inhalt › Block 3: Galerie › Bild». */
function labelForPath(fields: Fields, path: string, data: Data, i18n: AdminI18n): string | undefined {
  const { t, label } = i18n;
  if (!path) {
    return undefined;
  }
  const parts: string[] = [];
  let current: Fields | undefined = fields;
  let value: unknown = data;
  const segments = path.split(".");
  for (let index = 0; index < segments.length; index++) {
    const name = segments[index] ?? "";
    const field: Fields[string] | undefined = current?.[name];
    if (!field) {
      return parts.length > 0 ? parts.join(" › ") : path;
    }
    value = value && typeof value === "object" ? (value as Data)[name] : undefined;
    parts.push(label(field.label) ?? name);
    const next = segments[index + 1] ?? "";
    if ((field.type === "list" || field.type === "blocks") && /^\d+$/.test(next)) {
      const item = Array.isArray(value) ? (value[Number(next)] as Data | undefined) : undefined;
      value = item;
      index++;
      if (field.type === "blocks") {
        const block: BlockConfig | undefined = field.blocks.find((candidate) => candidate.slug === item?.type);
        const n = Number(next) + 1;
        parts.push(block ? t("field.blockItemLabel", { n, label: blockLabel(block, label) }) : t("field.blockItem", { n }));
        current = block?.fields;
        continue;
      }
      parts[parts.length - 1] = `${label(field.label) ?? name} ${String(Number(next) + 1)}`;
    }
    current = field.type === "group" || field.type === "list" ? field.fields : undefined;
  }
  return parts.join(" › ");
}

function readPath(data: Data, path: string): unknown {
  let current: unknown = data;
  for (const part of path.split(".")) {
    if (current === null || typeof current !== "object") {
      return undefined;
    }
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}
