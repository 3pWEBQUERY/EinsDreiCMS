"use client";

import { History } from "lucide-react";
import { useId, useState } from "react";
import { apiRequest } from "./api.js";
import { ConfirmDialog } from "./ConfirmDialog.js";

interface Version {
  id: string;
  number: number;
  authorId: string | null;
  createdAt: string;
}

interface Props {
  /** REST-Pfad des Eintrags, z. B. `/api/v1/pages/<id>`. */
  endpoint: string;
  people: Record<string, string>;
  canRestore: boolean;
  /** Ungespeicherte Änderungen im Formular gehen beim Zurückholen verloren. */
  dirty: boolean;
  onRestored: (number: number, doc: Record<string, unknown>) => Promise<void>;
}

const DATE_TIME = new Intl.DateTimeFormat("de-CH", { dateStyle: "medium", timeStyle: "short" });

/** Versionsverlauf: jede Veröffentlichung als Version, zurückholbar als Entwurf. */
export function VersionHistory({ endpoint, people, canRestore, dirty, onRestored }: Props) {
  const headingId = useId();
  const [open, setOpen] = useState(false);
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Version | null>(null);

  async function load() {
    setError("");
    const result = await apiRequest<{ docs: Version[] }>(`${endpoint}/versions`, "GET");
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setVersions(result.data.docs);
  }

  async function restore(version: Version) {
    setPending(version.id);
    setError("");
    const result = await apiRequest<Record<string, unknown>>(`${endpoint}/versions/${version.id}/restore`, "POST");
    setPending(null);
    setConfirm(null);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    await onRestored(version.number, result.data);
  }

  return (
    <section className="ed-section ed-versions" aria-labelledby={headingId}>
      <h2 className="ed-section-heading" id={headingId}>
        <History className="ed-icon" aria-hidden />
        Versionen
      </h2>
      <p className="ed-hint">Jedes Veröffentlichen legt eine Version an. Eine frühere Version lässt sich als Entwurf zurückholen und prüfen, bevor sie live geht.</p>
      {open ? null : (
        <div>
          <button
            type="button"
            className="ed-button ed-button--ghost"
            aria-expanded={false}
            onClick={() => {
              setOpen(true);
              void load();
            }}
          >
            Versionen anzeigen
          </button>
        </div>
      )}
      {error ? (
        <p className="ed-alert" role="alert">
          {error}{" "}
          <button type="button" className="ed-link" onClick={() => void load()}>
            Erneut laden
          </button>
        </p>
      ) : null}
      {open && versions === null && !error ? <p className="ed-hint">Versionen werden geladen …</p> : null}
      {versions?.length === 0 ? <p className="ed-hint">Noch keine Version: Der Eintrag wurde noch nie veröffentlicht.</p> : null}
      {versions && versions.length > 0 ? (
        <ol className="ed-versions__list">
          {versions.map((version, index) => (
            <li key={version.id} className="ed-versions__item">
              <span className="ed-versions__number">{`Version ${String(version.number)}`}</span>
              <span className="ed-versions__meta">
                {DATE_TIME.format(new Date(version.createdAt))}
                {people[version.authorId ?? ""] ? ` · ${people[version.authorId ?? ""] ?? ""}` : ""}
                {index === 0 ? " · zuletzt veröffentlicht" : ""}
              </span>
              {canRestore && index > 0 ? (
                <button
                  type="button"
                  className="ed-button ed-button--ghost"
                  disabled={pending !== null}
                  onClick={() => {
                    if (dirty) {
                      setConfirm(version);
                    } else {
                      void restore(version);
                    }
                  }}
                >
                  {pending === version.id ? "Wird zurückgeholt …" : `Version ${String(version.number)} zurückholen`}
                </button>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
      <ConfirmDialog
        open={confirm !== null}
        title={`Version ${String(confirm?.number ?? "")} zurückholen?`}
        confirmLabel="Zurückholen"
        danger
        pending={pending !== null}
        onConfirm={() => {
          if (confirm) {
            void restore(confirm);
          }
        }}
        onCancel={() => { setConfirm(null); }}
      >
        <p>Deine ungespeicherten Änderungen im Formular gehen dabei verloren.</p>
      </ConfirmDialog>
    </section>
  );
}
