"use client";

/** Fehlerseite des Verwaltungsbereichs: sagt, was passiert ist, und bietet Neuladen an. */
export function AdminError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="ed-auth">
      <div className="ed-auth__card" role="alert">
        <h1 className="ed-auth__title">Das hat nicht geklappt</h1>
        <p className="ed-auth__text">Die Seite konnte nicht geladen werden. Eingaben auf anderen Seiten sind nicht betroffen.</p>
        <div className="ed-button-row">
          <button type="button" className="ed-button ed-button--primary" onClick={reset}>
            Erneut versuchen
          </button>
          <button
            type="button"
            className="ed-button"
            onClick={() => {
              window.location.reload();
            }}
          >
            Seite neu laden
          </button>
        </div>
      </div>
    </main>
  );
}
