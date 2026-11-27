"use client";

import { ImageIcon, Search, Upload } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { apiRequest, type FieldIssue } from "./api.js";
import { useAdminT } from "./i18n.js";
import { thumbnail, uploadImage, type MediaDto, type MediaListDto } from "./media.js";

interface Props {
  id: string;
  label: ReactNode;
  value: unknown;
  onChange: (value: MediaDto | null) => void;
  readOnly: boolean;
  apiPath: string;
  canUpload: boolean;
  error: string | undefined;
  errorId: string;
}

function asMedia(value: unknown): MediaDto | null {
  return value && typeof value === "object" && "id" in value && "url" in value ? (value as MediaDto) : null;
}

/** Bildfeld: Vorschau mit Alternativtext, Auswahl aus der Mediathek oder neu hochladen. */
export function ImageInput({ id, label, value, onChange, readOnly, apiPath, canUpload, error, errorId }: Props) {
  const t = useAdminT();
  const media = asMedia(value);
  const [open, setOpen] = useState(false);
  const chooseRef = useRef<HTMLButtonElement>(null);
  return (
    <fieldset className="ed-fieldset ed-image-input" id={id} aria-describedby={error ? errorId : undefined} aria-invalid={error ? true : undefined}>
      {label}
      {media ? (
        <div className="ed-image-input__preview">
          <img className="ed-image-input__thumb" src={thumbnail(media)} alt={media.alt} width={media.width} height={media.height} />
          <div className="ed-image-input__meta">
            <span className="ed-image-input__alt">{media.alt}</span>
            <span className="ed-hint">{`${String(media.width)} × ${String(media.height)} px`}</span>
          </div>
        </div>
      ) : (
        <p className="ed-hint">{t("image.none")}</p>
      )}
      {readOnly ? null : (
        <div className="ed-button-row">
          <button ref={chooseRef} type="button" className="ed-button" onClick={() => { setOpen(true); }}>
            <ImageIcon className="ed-icon" aria-hidden />
            {media ? t("image.chooseOther") : t("image.choose")}
          </button>
          {media ? (
            <button
              type="button"
              className="ed-button ed-button--ghost"
              onClick={() => {
                onChange(null);
                chooseRef.current?.focus();
              }}
            >
              {t("image.remove")}
            </button>
          ) : null}
        </div>
      )}
      {error ? (
        <p className="ed-error" id={errorId}>
          {error}
        </p>
      ) : null}
      {open ? (
        <MediaPickerDialog
          apiPath={apiPath}
          canUpload={canUpload}
          onSelect={(item) => {
            onChange(item);
            setOpen(false);
            // Nach dem Schliessen des Dialogs zurück zum auslösenden Knopf.
            requestAnimationFrame(() => chooseRef.current?.focus());
          }}
          onClose={() => {
            setOpen(false);
            requestAnimationFrame(() => chooseRef.current?.focus());
          }}
        />
      ) : null}
    </fieldset>
  );
}

interface PickerProps {
  apiPath: string;
  canUpload: boolean;
  onSelect: (item: MediaDto) => void;
  onClose: () => void;
}

/** Dialog: Mediathek durchsuchen und ein Bild wählen, oder ein neues hochladen. */
export function MediaPickerDialog({ apiPath, canUpload, onSelect, onClose }: PickerProps) {
  const t = useAdminT();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<MediaDto[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  }, []);

  const fetchPage = useCallback(
    async (nextPage: number, term: string) => {
      const params = new URLSearchParams({ limit: "24", page: String(nextPage) });
      if (term) {
        params.set("search", term);
      }
      return apiRequest<MediaListDto>(`${apiPath}/media?${params.toString()}`, "GET");
    },
    [apiPath],
  );

  const apply = useCallback((nextPage: number, result: Awaited<ReturnType<typeof fetchPage>>) => {
    if (!result.ok) {
      setLoadError(result.message);
      setState("error");
      return;
    }
    setItems((current) => (nextPage === 1 ? result.data.docs : [...current, ...result.data.docs]));
    setPage(result.data.page);
    setTotalPages(result.data.totalPages);
    setState("ready");
  }, []);

  const load = (nextPage: number, term: string) => {
    setState("loading");
    void fetchPage(nextPage, term).then((result) => {
      apply(nextPage, result);
    });
  };

  useEffect(() => {
    let cancelled = false;
    void fetchPage(1, query).then((result) => {
      if (!cancelled) {
        apply(1, result);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [fetchPage, apply, query]);

  return (
    <dialog
      ref={ref}
      className="ed-dialog ed-dialog--wide"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <h2 className="ed-dialog__title" id={titleId}>
        {t("image.choose")}
      </h2>
      <div className="ed-dialog__body">
        {canUpload ? <UploadForm apiPath={apiPath} onUploaded={onSelect} /> : null}
        <form
          className="ed-search"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            setState("loading");
            setQuery(search.trim());
          }}
        >
          <label className="ed-sr-only" htmlFor={`${titleId}-search`}>
            {t("picker.searchLabel")}
          </label>
          <span className="ed-input-wrap">
            <Search className="ed-icon" aria-hidden />
            <input
              id={`${titleId}-search`}
              className="ed-input"
              type="search"
              placeholder={t("common.searchPlaceholder")}
              value={search}
              onChange={(event) => { setSearch(event.target.value); }}
            />
          </span>
          <button type="submit" className="ed-button">
            {t("common.search")}
          </button>
        </form>
        <div role="status" aria-live="polite" className="ed-sr-only">
          {state === "ready" ? t("picker.count", { n: items.length }) : ""}
        </div>
        {state === "error" ? (
          <p className="ed-alert" role="alert">
            {loadError}{" "}
            <button
              type="button"
              className="ed-link"
              onClick={() => {
                load(1, query);
              }}
            >
              {t("common.reload")}
            </button>
          </p>
        ) : null}
        {state === "loading" && items.length === 0 ? <p className="ed-hint">{t("picker.loading")}</p> : null}
        {state === "ready" && items.length === 0 ? (
          <p className="ed-hint">{query ? t("picker.noResults", { query }) : t("picker.empty")}</p>
        ) : null}
        {items.length > 0 ? (
          <ul className="ed-media-grid ed-media-grid--picker">
            {items.map((item) => (
              <li key={item.id}>
                <button type="button" className="ed-media-tile" onClick={() => { onSelect(item); }}>
                  <img src={thumbnail(item)} alt="" width={item.width} height={item.height} loading="lazy" />
                  <span className="ed-media-tile__label">{item.alt}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {page < totalPages ? (
          <button
            type="button"
            className="ed-button ed-button--ghost"
            onClick={() => {
              load(page + 1, query);
            }}
            disabled={state === "loading"}
          >
            {state === "loading" ? t("common.loading") : t("picker.more")}
          </button>
        ) : null}
      </div>
      <div className="ed-dialog__actions">
        <button type="button" className="ed-button" onClick={onClose}>
          {t("common.cancel")}
        </button>
      </div>
    </dialog>
  );
}

/** Hochladen mit Pflicht-Alternativtext. */
export function UploadForm({
  apiPath,
  folderId,
  onUploaded,
}: {
  apiPath: string;
  folderId?: string | null;
  onUploaded: (item: MediaDto) => void;
}) {
  const t = useAdminT();
  const formId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [alt, setAlt] = useState("");
  const [issues, setIssues] = useState<FieldIssue[]>([]);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const fileError = issues.find((issue) => issue.path === "file")?.message;
  const altError = issues.find((issue) => issue.path === "alt")?.message;

  return (
    <div className="ed-upload" role="group" aria-labelledby={`${formId}-title`}>
      <h3 className="ed-upload__title" id={`${formId}-title`}>
        <Upload className="ed-icon" aria-hidden />
        {t("upload.title")}
      </h3>
      <div className="ed-field">
        <label className="ed-label" htmlFor={`${formId}-file`}>
          {t("upload.file")} <span className="ed-label__suffix">{t("upload.fileTypes")}</span>
        </label>
        <input
          ref={fileRef}
          id={`${formId}-file`}
          className="ed-file"
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif"
          aria-invalid={fileError ? true : undefined}
          aria-describedby={fileError ? `${formId}-file-error` : undefined}
          onChange={(event) => {
            setFile(event.target.files?.[0] ?? null);
            setIssues(issues.filter((issue) => issue.path !== "file"));
          }}
        />
        {fileError ? (
          <p className="ed-error" id={`${formId}-file-error`}>
            {fileError}
          </p>
        ) : null}
      </div>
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
          rows={2}
          maxLength={500}
          value={alt}
          aria-invalid={altError ? true : undefined}
          aria-describedby={`${formId}-alt-hint${altError ? ` ${formId}-alt-error` : ""}`}
          onChange={(event) => {
            setAlt(event.target.value);
            setIssues(issues.filter((issue) => issue.path !== "alt"));
          }}
        />
        {altError ? (
          <p className="ed-error" id={`${formId}-alt-error`}>
            {altError}
          </p>
        ) : null}
      </div>
      {message ? (
        <p className="ed-alert" role="alert">
          {message}
        </p>
      ) : null}
      <div>
        <button
          type="button"
          className="ed-button ed-button--primary"
          disabled={pending}
          onClick={() => {
            const missing: FieldIssue[] = [];
            if (!file) {
              missing.push({ path: "file", message: t("upload.fileMissing") });
            }
            if (!alt.trim()) {
              missing.push({ path: "alt", message: t("upload.altMissing") });
            }
            if (missing.length > 0 || !file) {
              setIssues(missing);
              document.getElementById(`${formId}-${missing[0]?.path ?? "file"}`)?.focus();
              return;
            }
            setPending(true);
            setMessage("");
            void uploadImage(apiPath, file, alt, folderId).then((result) => {
              setPending(false);
              if (!result.ok) {
                setIssues(result.issues);
                setMessage(result.issues.length > 0 ? "" : result.message);
                return;
              }
              setFile(null);
              setAlt("");
              setIssues([]);
              if (fileRef.current) {
                fileRef.current.value = "";
              }
              onUploaded(result.item);
            });
          }}
        >
          {pending ? t("upload.uploading") : t("upload.submit")}
        </button>
      </div>
    </div>
  );
}
