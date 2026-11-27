"use client";

import { useRef, useState } from "react";

interface Props {
  confirmLabel: string;
  leaveLabel: string;
  leaveUrl: string;
}

/**
 * Bestätigen setzt das Cookie über /altersbestaetigung. Ohne JavaScript lädt die Seite danach neu;
 * mit JavaScript verschwindet der Hinweis sofort, und der Inhalt wird bedienbar.
 */
export function AgeGateForm({ confirmLabel, leaveLabel, leaveUrl }: Props) {
  const [pending, setPending] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <form
      ref={formRef}
      className="l-gate__actions"
      method="post"
      action="/altersbestaetigung"
      onSubmit={(event) => {
        event.preventDefault();
        setPending(true);
        void fetch("/altersbestaetigung", { method: "POST", headers: { accept: "application/json" }, credentials: "same-origin" })
          .then((response) => {
            if (!response.ok) {
              throw new Error(String(response.status));
            }
            const gate = formRef.current?.closest<HTMLElement>(".l-gate");
            const content = document.querySelector<HTMLElement>("[data-gate-content]");
            content?.removeAttribute("inert");
            content?.classList.remove("l-gated");
            gate?.remove();
            document.querySelector<HTMLElement>("main")?.focus({ preventScroll: true });
          })
          .catch(() => {
            // Ohne Antwort per Formular weiter (Seite lädt neu).
            formRef.current?.submit();
          });
      }}
    >
      <button type="submit" className="l-button l-button--primary" autoFocus disabled={pending}>
        {confirmLabel}
      </button>
      <a className="l-button l-button--secondary" href={leaveUrl} rel="noreferrer">
        {leaveLabel}
      </a>
    </form>
  );
}
