"use client";

import { useEditorTexts } from "./i18n.js";
import { apiRequest } from "@einsdrei/cms-admin/client";
import { useEffect, useState } from "react";

interface Version {
  id: string;
  number: number;
  createdAt: string;
}


/** Frühere Versionen des Haupteintrags; Zurückholen legt sie als Entwurf an. */
export function Versions({
  endpoint,
  canRestore,
  onRestored,
  beforeRestore,
}: {
  endpoint: string;
  canRestore: boolean;
  onRestored: (number: number) => Promise<void>;
  beforeRestore: () => Promise<boolean>;
}) {
  const tx = useEditorTexts();
  const DATE_TIME = new Intl.DateTimeFormat(tx.timeLocale, { dateStyle: "medium", timeStyle: "short" });
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void apiRequest<{ docs: Version[] }>(`${endpoint}/versions`, "GET").then((result) => {
      if (!active) {
        return;
      }
      if (result.ok) {
        setVersions(result.data.docs);
      } else {
        setError(result.message);
      }
    });
    return () => {
      active = false;
    };
  }, [endpoint]);

  if (error) {
    return (
      <p className="ed-alert" role="alert">
        {error}
      </p>
    );
  }
  if (!versions) {
    return <p className="ed-hint">{tx.versionsLoading}</p>;
  }
  if (versions.length === 0) {
    return <p className="ed-hint">{tx.versionsNone}</p>;
  }
  return (
    <>
      <p className="ed-hint">{tx.versionsHint}</p>
      <ol className="ed-versions__list">
        {versions.map((version, index) => (
          <li key={version.id} className="ed-versions__item">
            <span className="ed-versions__number">{tx.version(version.number)}</span>
            <span className="ed-versions__meta">
              {DATE_TIME.format(new Date(version.createdAt))}
              {index === 0 ? " · zuletzt veröffentlicht" : ""}
            </span>
            {canRestore && index > 0 ? (
              <button
                type="button"
                className="ed-button ed-button--ghost"
                disabled={pending !== null}
                onClick={() => {
                  setPending(version.id);
                  void (async () => {
                    const saved = await beforeRestore();
                    if (!saved) {
                      setPending(null);
                      setError(tx.saveFirst);
                      return;
                    }
                    const result = await apiRequest(`${endpoint}/versions/${version.id}/restore`, "POST");
                    setPending(null);
                    if (!result.ok) {
                      setError(result.message);
                      return;
                    }
                    await onRestored(version.number);
                  })();
                }}
              >
                {pending === version.id ? tx.restoring : tx.restore(version.number)}
              </button>
            ) : null}
          </li>
        ))}
      </ol>
    </>
  );
}
