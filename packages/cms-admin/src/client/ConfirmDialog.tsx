"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { useAdminT } from "./i18n.js";

interface Props {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  /** Standard: «Abbrechen» in der Sprache der Oberfläche. */
  cancelLabel?: string;
  danger?: boolean;
  pending?: boolean;
  /** Breiter Dialog (z. B. Vorschau mit Liste und Details). */
  wide?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Bestätigungsdialog auf Basis von <dialog>: Fokus bleibt im Dialog, Escape bricht ab,
 * danach kehrt der Fokus zum auslösenden Knopf zurück. Der sichere Weg ist vorausgewählt.
 */
export function ConfirmDialog({ open, title, children, confirmLabel, cancelLabel, danger, pending, wide, onConfirm, onCancel }: Props) {
  const t = useAdminT();
  const ref = useRef<HTMLDialogElement>(null);
  // Eigene ID pro Dialog: Mehrere Dialoge auf einer Seite brauchen eindeutige Namen.
  const titleId = useId();
  const returnFocus = useRef<Element | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) {
      return;
    }
    if (open && !dialog.open) {
      returnFocus.current = document.activeElement;
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
      (returnFocus.current as HTMLElement | null)?.focus();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={wide ? "ed-dialog ed-dialog--wide" : "ed-dialog"}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      <h2 className="ed-dialog__title" id={titleId}>
        {title}
      </h2>
      <div className="ed-dialog__body">{children}</div>
      <div className="ed-dialog__actions">
        <button type="button" className="ed-button" onClick={onCancel} autoFocus>
          {cancelLabel ?? t("common.cancel")}
        </button>
        <button type="button" className={`ed-button ${danger ? "ed-button--danger" : "ed-button--primary"}`} onClick={onConfirm} disabled={pending}>
          {pending ? t("common.pleaseWait") : confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
