"use client";

import type { EntityPermissions, Fields } from "@einsdrei/cms";
import { useEffect, useMemo, useRef, useState } from "react";
import { apiRequest, type FieldIssue } from "./api.js";
import { ConfirmDialog } from "./ConfirmDialog.js";
import { fieldId, FieldList, type Data, type RelationOption } from "./FieldEditor.js";

type Status = "draft" | "published";

export interface EntryState {
  id: string | null;
  status: Status;
  deletedAt: string | null;
  updatedAt: string | null;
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
}

type Pending = "save" | "publish" | "unpublish" | "trash" | "restore" | "purge" | null;
type Dialog = "trash" | "purge" | null;

const TIME = new Intl.DateTimeFormat("de-CH", { timeStyle: "short" });

function pickFields(fields: Fields, source: Data): Data {
  return Object.fromEntries(Object.keys(fields).map((name) => [name, source[name]]));
}

/** Formular zum Anlegen und Bearbeiten eines Eintrags oder Einzeleintrags. */
export function EntryEditor(props: EntryEditorProps) {
  const { kind, slug, noun, fields, drafts, initial, permissions, apiPath, basePath, listHref, relationOptions, locale } = props;
  const [entry, setEntry] = useState(initial);
  const [data, setData] = useState<Data>(initial.data);
  const [saved, setSaved] = useState(() => JSON.stringify(initial.data));
  const [pending, setPending] = useState<Pending>(null);
  const [issues, setIssues] = useState<FieldIssue[]>([]);
  const [message, setMessage] = useState<{ kind: "error" | "success" | "session"; text: string } | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const alertRef = useRef<HTMLParagraphElement>(null);

  const isNew = entry.id === null && kind === "collection";
  const trashed = entry.deletedAt !== null;
  const dirty = JSON.stringify(data) !== saved;
  const localeQuery = locale ? { locale: locale.current } : {};

  const readOnlyReason = useMemo(() => {
    if (trashed) {
      return "Dieser Eintrag liegt im Papierkorb. Zum Bearbeiten zuerst wiederherstellen.";
    }
    if (isNew ? !permissions.create : !permissions.update) {
      return "Du hast kein Recht, hier etwas zu ändern.";
    }
    if (!isNew && entry.status === "published" && !permissions.publish) {
      return "Veröffentlicht. Änderungen daran darf nur speichern, wer veröffentlichen darf.";
    }
    return null;
  }, [trashed, isNew, permissions, entry.status]);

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
      requestAnimationFrame(() => alertRef.current?.focus());
      return;
    }
    if (status === 422 && fieldIssues.length > 0) {
      setIssues(fieldIssues);
      setMessage(null);
      requestAnimationFrame(() => summaryRef.current?.focus());
      return;
    }
    setMessage({ kind: "error", text });
    requestAnimationFrame(() => alertRef.current?.focus());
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
    setData(next);
    setSaved(JSON.stringify(next));
    setEntry({ ...entry, status: (result.data.status as Status | undefined) ?? status, updatedAt: (result.data.updatedAt as string | null) ?? null, data: next });
    const time = TIME.format(new Date());
    const verb = action === "publish" ? "Veröffentlicht" : action === "unpublish" ? "Zurückgezogen und als Entwurf gespeichert" : "Gespeichert";
    setMessage({ kind: "success", text: `${verb} um ${time}.` });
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
      setMessage({ kind: "success", text: `${noun} wiederhergestellt.` });
      return;
    }
    window.location.assign(action === "trash" ? `${listHref}?filter=trash` : listHref);
  }

  const statusLabel = trashed ? "Im Papierkorb" : entry.status === "published" ? "Veröffentlicht" : "Entwurf";
  const busy = pending !== null;
  const canEdit = readOnlyReason === null;

  return (
    <form
      className="ed-editor"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save(entry.status === "published" ? "published" : "draft", "save");
      }}
    >
      <div className="ed-editor__bar">
        <div className="ed-editor__state" role="status" aria-live="polite">
          {isNew ? null : <span className={`ed-status ed-status--${trashed ? "trash" : entry.status}`}>{statusLabel}</span>}
          {dirty ? <span className="ed-dirty">Ungespeicherte Änderungen</span> : null}
          {message?.kind === "success" ? <span className="ed-saved">{message.text}</span> : null}
        </div>
        <div className="ed-editor__actions">
          {trashed ? (
            <>
              {permissions.delete ? (
                <button type="button" className="ed-button ed-button--danger" onClick={() => { setDialog("purge"); }} disabled={busy}>
                  Endgültig löschen
                </button>
              ) : null}
              {permissions.delete ? (
                <button type="button" className="ed-button ed-button--primary" onClick={() => void lifecycle("restore")} disabled={busy}>
                  {pending === "restore" ? "Wird wiederhergestellt …" : "Wiederherstellen"}
                </button>
              ) : null}
            </>
          ) : (
            <>
              {!isNew && kind === "collection" && permissions.delete ? (
                <button type="button" className="ed-button ed-button--ghost" onClick={() => { setDialog("trash"); }} disabled={busy}>
                  In den Papierkorb
                </button>
              ) : null}
              {canEdit && drafts && entry.status === "published" ? (
                <button type="button" className="ed-button" onClick={() => void save("draft", "unpublish")} disabled={busy}>
                  {pending === "unpublish" ? "Wird zurückgezogen …" : "Zurückziehen"}
                </button>
              ) : null}
              {canEdit && (entry.status === "draft" || isNew) && drafts ? (
                <button type="submit" className={`ed-button${permissions.publish ? "" : " ed-button--primary"}`} disabled={busy}>
                  {pending === "save" ? "Wird gespeichert …" : "Entwurf speichern"}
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
                    ? "Wird veröffentlicht …"
                    : entry.status === "published" && !isNew
                      ? "Änderungen veröffentlichen"
                      : drafts
                        ? "Veröffentlichen"
                        : "Speichern"}
                </button>
              ) : null}
            </>
          )}
        </div>
      </div>

      {locale ? (
        <nav aria-label="Sprache" className="ed-locales">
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

      {message && message.kind !== "success" ? (
        <p className="ed-alert" role="alert" tabIndex={-1} ref={alertRef}>
          {message.text}
          {message.kind === "session" ? (
            <>
              {" Deine Eingaben bleiben hier erhalten. "}
              <a href={`${basePath}/anmelden`} target="_blank" rel="noopener">
                In neuem Tab anmelden
              </a>
              {", danach hier erneut speichern."}
            </>
          ) : null}
        </p>
      ) : null}

      {issues.length > 0 ? (
        <div className="ed-alert ed-summary" role="alert" tabIndex={-1} ref={summaryRef} aria-labelledby="ed-summary-title">
          <p id="ed-summary-title" className="ed-summary__title">
            {issues.length === 1 ? "1 Feld braucht Aufmerksamkeit:" : `${String(issues.length)} Felder brauchen Aufmerksamkeit:`}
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
                  {labelForPath(fields, issue.path) ?? noun}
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
        ctx={{ issues, readOnly: !canEdit, relationOptions, drafts }}
        onChange={(next) => {
          setData(next);
          if (issues.length > 0) {
            // Fehler eines geänderten Felds verschwinden, sobald es angepasst wird.
            setIssues(issues.filter((issue) => JSON.stringify(readPath(next, issue.path)) === JSON.stringify(readPath(data, issue.path))));
          }
        }}
      />

      <ConfirmDialog
        open={dialog === "trash"}
        title={`${noun} in den Papierkorb legen?`}
        confirmLabel="In den Papierkorb"
        pending={pending === "trash"}
        onConfirm={() => void lifecycle("trash")}
        onCancel={() => { setDialog(null); }}
      >
        <p>Der Eintrag ist danach nicht mehr auf der Website sichtbar. Aus dem Papierkorb lässt er sich jederzeit wiederherstellen.</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === "purge"}
        title={`${noun} endgültig löschen?`}
        confirmLabel="Endgültig löschen"
        danger
        pending={pending === "purge"}
        onConfirm={() => void lifecycle("purge")}
        onCancel={() => { setDialog(null); }}
      >
        <p>Der Eintrag wird mit allen Übersetzungen und Listen gelöscht. Das lässt sich nicht rückgängig machen.</p>
      </ConfirmDialog>
    </form>
  );
}

/** Lesbarer Name eines Feldpfads, z. B. «Preise 2 › Preis» für «prices.1.price». */
function labelForPath(fields: Fields, path: string): string | undefined {
  if (!path) {
    return undefined;
  }
  const parts: string[] = [];
  let current: Fields | undefined = fields;
  const segments = path.split(".");
  for (let index = 0; index < segments.length; index++) {
    const name = segments[index] ?? "";
    const field: Fields[string] | undefined = current?.[name];
    if (!field) {
      return parts.length > 0 ? parts.join(" › ") : path;
    }
    let label = field.label ?? name;
    if (field.type === "list" && /^\d+$/.test(segments[index + 1] ?? "")) {
      label = `${label} ${String(Number(segments[index + 1]) + 1)}`;
      index++;
    }
    parts.push(label);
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
