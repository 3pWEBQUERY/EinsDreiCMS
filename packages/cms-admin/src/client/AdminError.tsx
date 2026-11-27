"use client";

import { useAdminI18nOrDocument } from "./i18n.js";

/** Fehlerseite des Verwaltungsbereichs: sagt, was passiert ist, und bietet Neuladen an. */
export function AdminError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t } = useAdminI18nOrDocument();
  return (
    <main className="ed-auth">
      <div className="ed-auth__card" role="alert">
        <h1 className="ed-auth__title">{t("error.title")}</h1>
        <p className="ed-auth__text">{t("error.text")}</p>
        <div className="ed-button-row">
          <button type="button" className="ed-button ed-button--primary" onClick={reset}>
            {t("error.retry")}
          </button>
          <button
            type="button"
            className="ed-button"
            onClick={() => {
              window.location.reload();
            }}
          >
            {t("error.reload")}
          </button>
        </div>
      </div>
    </main>
  );
}
