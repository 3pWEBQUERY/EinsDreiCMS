"use client";

import { FolderPlus, Upload } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { apiRequest, type FieldIssue } from "./api.js";
import { ConfirmDialog } from "./ConfirmDialog.js";
import { useAdminT } from "./i18n.js";
import { UploadForm } from "./ImageInput.js";
import type { MediaDto } from "./media.js";

/** Hochladen in der Mediathek (aufklappbar); danach geht es zum Bild (Fokuspunkt prüfen). */
export function LibraryUpload({ apiPath, basePath, folderId }: { apiPath: string; basePath: string; folderId: string | null }) {
  const t = useAdminT();
  const [open, setOpen] = useState(false);
  const regionId = useId();
  return (
    <>
      <button
        type="button"
        className="ed-button ed-button--primary"
        aria-expanded={open}
        aria-controls={regionId}
        onClick={() => { setOpen(!open); }}
      >
        <Upload className="ed-icon" aria-hidden />
        {t("upload.submit")}
      </button>
      <div id={regionId} className="ed-upload-region" hidden={!open}>
        {open ? (
          <UploadForm
            apiPath={apiPath}
            folderId={folderId}
            onUploaded={(item) => {
              window.location.assign(`${basePath}/medien/${item.id}?hochgeladen=1`);
            }}
          />
        ) : null}
      </div>
    </>
  );
}

export function CreateFolderForm({ apiPath, parentId, listHref }: { apiPath: string; parentId: string | null; listHref: string }) {
  const t = useAdminT();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  if (!open) {
    return (
      <button
        ref={toggleRef}
        type="button"
        className="ed-button ed-button--ghost"
        aria-expanded={false}
        onClick={() => {
          setOpen(true);
          requestAnimationFrame(() => inputRef.current?.focus());
        }}
      >
        <FolderPlus className="ed-icon" aria-hidden />
        {parentId ? t("folder.createSub") : t("folder.create")}
      </button>
    );
  }
  return (
    <form
      className="ed-form ed-form--inline"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!name.trim()) {
          setError(t("folder.nameMissing"));
          inputRef.current?.focus();
          return;
        }
        setPending(true);
        void apiRequest<{ id: string }>(`${apiPath}/media/folders`, "POST", { name, parentId }).then((result) => {
          setPending(false);
          if (!result.ok) {
            setError(result.issues[0]?.message ?? result.message);
            inputRef.current?.focus();
            return;
          }
          window.location.assign(`${listHref}?ordner=${result.data.id}`);
        });
      }}
    >
      <div className="ed-field">
        <label className="ed-label" htmlFor={id}>
          {t("folder.name")}
        </label>
        <input
          ref={inputRef}
          id={id}
          className="ed-input"
          maxLength={100}
          value={name}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(event) => {
            setName(event.target.value);
            setError("");
          }}
        />
        {error ? (
          <p className="ed-error" id={`${id}-error`}>
            {error}
          </p>
        ) : null}
      </div>
      <div className="ed-button-row">
        <button type="submit" className="ed-button ed-button--primary" disabled={pending}>
          {pending ? t("folder.creating") : t("folder.createSubmit")}
        </button>
        <button
          type="button"
          className="ed-button"
          onClick={() => {
            setOpen(false);
            setName("");
            setError("");
            requestAnimationFrame(() => toggleRef.current?.focus());
          }}
        >
          {t("common.cancel")}
        </button>
      </div>
    </form>
  );
}

export function FolderActions({ apiPath, folder, listHref }: { apiPath: string; folder: { id: string; name: string }; listHref: string }) {
  const t = useAdminT();
  const id = useId();
  const [mode, setMode] = useState<"idle" | "rename" | "delete">("idle");
  const [name, setName] = useState(folder.name);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  return (
    <div className="ed-folder-actions">
      {mode === "rename" ? (
        <form
          className="ed-form ed-form--inline"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            setPending(true);
            void apiRequest(`${apiPath}/media/folders/${folder.id}`, "PATCH", { name }).then((result) => {
              setPending(false);
              if (!result.ok) {
                setError(result.issues[0]?.message ?? result.message);
                return;
              }
              window.location.reload();
            });
          }}
        >
          <div className="ed-field">
            <label className="ed-label" htmlFor={id}>
              {t("folder.newName")}
            </label>
            <input
              id={id}
              className="ed-input"
              autoFocus
              maxLength={100}
              value={name}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-error` : undefined}
              onChange={(event) => {
                setName(event.target.value);
                setError("");
              }}
            />
            {error ? (
              <p className="ed-error" id={`${id}-error`}>
                {error}
              </p>
            ) : null}
          </div>
          <div className="ed-button-row">
            <button type="submit" className="ed-button ed-button--primary" disabled={pending}>
              {pending ? t("common.saving") : t("folder.renameSubmit")}
            </button>
            <button type="button" className="ed-button" onClick={() => { setMode("idle"); }}>
              {t("common.cancel")}
            </button>
          </div>
        </form>
      ) : (
        <div className="ed-button-row">
          <button type="button" className="ed-button ed-button--ghost" onClick={() => { setMode("rename"); }}>
            {t("folder.rename")}
          </button>
          <button type="button" className="ed-button ed-button--ghost" onClick={() => { setMode("delete"); }}>
            {t("folder.delete")}
          </button>
        </div>
      )}
      <ConfirmDialog
        open={mode === "delete"}
        title={t("folder.deleteTitle", { name: folder.name })}
        confirmLabel={t("folder.delete")}
        danger
        pending={pending}
        onConfirm={() => {
          setPending(true);
          void apiRequest(`${apiPath}/media/folders/${folder.id}`, "DELETE").then((result) => {
            setPending(false);
            if (!result.ok) {
              setMode("idle");
              setError(result.message);
              return;
            }
            window.location.assign(listHref);
          });
        }}
        onCancel={() => { setMode("idle"); }}
      >
        <p>{t("folder.deleteText")}</p>
      </ConfirmDialog>
    </div>
  );
}

interface DetailProps {
  apiPath: string;
  basePath: string;
  item: MediaDto & { filename: string; folderId: string | null };
  folders: { id: string; label: string }[];
  canUpdate: boolean;
  canDelete: boolean;
  usageCount: number;
  uploaded: boolean;
}

/** Bild bearbeiten: Alternativtext, Name, Ordner und Fokuspunkt. */
export function MediaDetailForm({ apiPath, basePath, item, folders, canUpdate, canDelete, usageCount, uploaded }: DetailProps) {
  const t = useAdminT();
  const formId = useId();
  const initial = { alt: item.alt, filename: item.filename, folderId: item.folderId ?? "", focalPoint: item.focalPoint };
  const [values, setValues] = useState(initial);
  const [saved, setSaved] = useState(JSON.stringify(initial));
  const [issues, setIssues] = useState<FieldIssue[]>([]);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(
    uploaded ? { kind: "success", text: t("media.uploaded") } : null,
  );
  const [pending, setPending] = useState<"save" | "delete" | null>(null);
  const [confirm, setConfirm] = useState(false);
  const dirty = JSON.stringify(values) !== saved;
  const issue = (path: string) => issues.find((candidate) => candidate.path === path)?.message;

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

  return (
    <form
      className="ed-media-detail"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setPending("save");
        setMessage(null);
        void apiRequest<MediaDto>(`${apiPath}/media/${item.id}`, "PATCH", {
          alt: values.alt,
          filename: values.filename,
          folderId: values.folderId || null,
          focalPoint: values.focalPoint,
        }).then((result) => {
          setPending(null);
          if (!result.ok) {
            setIssues(result.issues);
            setMessage({ kind: "error", text: result.issues.length > 0 ? t("common.checkMarkedFields") : result.message });
            if (result.issues[0]) {
              document.getElementById(`${formId}-${result.issues[0].path}`)?.focus();
            }
            return;
          }
          setIssues([]);
          setSaved(JSON.stringify(values));
          setMessage({ kind: "success", text: t("common.saved") });
        });
      }}
    >
      <FocalPointPicker
        id={`${formId}-focalPoint`}
        src={item.url}
        width={item.width}
        height={item.height}
        alt={values.alt}
        value={values.focalPoint}
        disabled={!canUpdate}
        onChange={(focalPoint) => { setValues({ ...values, focalPoint }); }}
      />
      <div className="ed-fields">
        <div role="status" aria-live="polite" className="ed-editor__state">
          {dirty ? <span className="ed-dirty">{t("common.unsavedChanges")}</span> : null}
          {message?.kind === "success" ? <span className="ed-saved">{message.text}</span> : null}
        </div>
        {message?.kind === "error" ? (
          <p className="ed-alert" role="alert">
            {message.text}
          </p>
        ) : null}
        <div className="ed-field">
          <label className="ed-label" htmlFor={`${formId}-alt`}>
            {t("upload.alt")}
          </label>
          <p className="ed-hint" id={`${formId}-alt-hint`}>
            {t("upload.altHint")}
          </p>
          <textarea
            id={`${formId}-alt`}
            className="ed-input ed-textarea"
            rows={3}
            maxLength={500}
            disabled={!canUpdate}
            value={values.alt}
            aria-invalid={issue("alt") ? true : undefined}
            aria-describedby={`${formId}-alt-hint${issue("alt") ? ` ${formId}-alt-error` : ""}`}
            onChange={(event) => { setValues({ ...values, alt: event.target.value }); }}
          />
          {issue("alt") ? (
            <p className="ed-error" id={`${formId}-alt-error`}>
              {issue("alt")}
            </p>
          ) : null}
        </div>
        <div className="ed-field">
          <label className="ed-label" htmlFor={`${formId}-filename`}>
            {t("media.filename")}
          </label>
          <input
            id={`${formId}-filename`}
            className="ed-input"
            maxLength={255}
            disabled={!canUpdate}
            value={values.filename}
            aria-invalid={issue("filename") ? true : undefined}
            onChange={(event) => { setValues({ ...values, filename: event.target.value }); }}
          />
          {issue("filename") ? <p className="ed-error">{issue("filename")}</p> : null}
        </div>
        <div className="ed-field ed-field--narrow">
          <label className="ed-label" htmlFor={`${formId}-folderId`}>
            {t("media.folder")} <span className="ed-label__suffix">{t("common.optional")}</span>
          </label>
          <select
            id={`${formId}-folderId`}
            className="ed-input ed-select"
            disabled={!canUpdate}
            value={values.folderId}
            onChange={(event) => { setValues({ ...values, folderId: event.target.value }); }}
          >
            <option value="">{t("media.noFolder")}</option>
            {folders.map((folder) => (
              <option key={folder.id} value={folder.id}>
                {folder.label}
              </option>
            ))}
          </select>
        </div>
        <div className="ed-button-row">
          {canUpdate ? (
            <button type="submit" className="ed-button ed-button--primary" disabled={pending !== null}>
              {pending === "save" ? t("common.saving") : t("common.save")}
            </button>
          ) : null}
          {canDelete ? (
            <button type="button" className="ed-button ed-button--danger" onClick={() => { setConfirm(true); }} disabled={pending !== null}>
              {t("media.delete")}
            </button>
          ) : null}
        </div>
      </div>
      <ConfirmDialog
        open={confirm}
        title={t("media.deleteTitle")}
        confirmLabel={t("common.deletePermanently")}
        danger
        pending={pending === "delete"}
        onConfirm={() => {
          setPending("delete");
          void apiRequest(`${apiPath}/media/${item.id}`, "DELETE").then((result) => {
            setPending(null);
            setConfirm(false);
            if (!result.ok) {
              setMessage({ kind: "error", text: result.message });
              return;
            }
            setSaved(JSON.stringify(values));
            window.location.assign(`${basePath}/medien`);
          });
        }}
        onCancel={() => { setConfirm(false); }}
      >
        <p>
          {usageCount > 0 ? t(usageCount === 1 ? "media.usedOne" : "media.usedMany", { n: usageCount }) : t("media.usedNowhere")}{" "}
          {t("media.deleteText")}
        </p>
      </ConfirmDialog>
    </form>
  );
}

/**
 * Fokuspunkt: Klick ins Bild oder Eingabe in Prozent (Tastatur).
 * Der Punkt bestimmt, welcher Teil beim Zuschneiden sichtbar bleibt (object-position).
 */
function FocalPointPicker({
  id,
  src,
  width,
  height,
  alt,
  value,
  disabled,
  onChange,
}: {
  id: string;
  src: string;
  width: number;
  height: number;
  alt: string;
  value: { x: number; y: number };
  disabled: boolean;
  onChange: (value: { x: number; y: number }) => void;
}) {
  const t = useAdminT();
  const percent = (number: number) => Math.round(number * 100);
  const clamp = (number: number) => Math.min(1, Math.max(0, number));
  return (
    <fieldset className="ed-fieldset ed-focal" id={id}>
      <legend className="ed-label">{t("focal.legend")}</legend>
      <div className="ed-focal__stage">
        <img
          className="ed-focal__image"
          src={src}
          alt={alt}
          width={width}
          height={height}
          onClick={(event) => {
            if (disabled) {
              return;
            }
            const rect = event.currentTarget.getBoundingClientRect();
            onChange({
              x: Math.round(clamp((event.clientX - rect.left) / rect.width) * 100) / 100,
              y: Math.round(clamp((event.clientY - rect.top) / rect.height) * 100) / 100,
            });
          }}
        />
        <span className="ed-focal__marker" aria-hidden style={{ left: `${String(percent(value.x))}%`, top: `${String(percent(value.y))}%` }} />
      </div>
      <p className="ed-hint">{t("focal.hint")}</p>
      <div className="ed-focal__inputs">
        {(["x", "y"] as const).map((axis) => (
          <div className="ed-field" key={axis}>
            <label className="ed-label" htmlFor={`${id}-${axis}`}>
              {axis === "x" ? t("focal.x") : t("focal.y")}
            </label>
            <input
              id={`${id}-${axis}`}
              className="ed-input ed-input--number"
              type="number"
              min={0}
              max={100}
              step={1}
              disabled={disabled}
              value={percent(value[axis])}
              onChange={(event) => {
                const number = Number(event.target.value);
                if (Number.isFinite(number)) {
                  onChange({ ...value, [axis]: clamp(number / 100) });
                }
              }}
            />
          </div>
        ))}
      </div>
    </fieldset>
  );
}
