"use client";

import { Eye, EyeOff } from "lucide-react";
import { useId, useState, type InputHTMLAttributes, type Ref } from "react";

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "id"> {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
  /** Passwortfeld mit Knopf zum Ein- und Ausblenden. */
  revealable?: boolean;
  ref?: Ref<HTMLInputElement>;
}

/** Eingabefeld mit Beschriftung, Hinweis und Fehler am Feld (verbunden über aria-describedby). */
export function TextField({ label, hint, error, revealable, type, ref, ...input }: TextFieldProps) {
  const id = useId();
  const [revealed, setRevealed] = useState(false);
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;
  return (
    <div className="ed-field">
      <label className="ed-label" htmlFor={id}>
        {label}
      </label>
      <div className="ed-input-wrap">
        <input
          {...input}
          ref={ref}
          id={id}
          type={revealable && revealed ? "text" : type}
          className={`ed-input${revealable ? " ed-input--with-action" : ""}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
        />
        {revealable ? (
          <button
            type="button"
            className="ed-icon-button"
            onClick={() => {
              setRevealed((value) => !value);
            }}
            aria-pressed={revealed}
            aria-label={revealed ? "Passwort verbergen" : "Passwort anzeigen"}
            title={revealed ? "Passwort verbergen" : "Passwort anzeigen"}
          >
            {revealed ? <EyeOff className="ed-icon" aria-hidden /> : <Eye className="ed-icon" aria-hidden />}
          </button>
        ) : null}
      </div>
      {hint ? (
        <p className="ed-hint" id={hintId}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p className="ed-error" id={errorId}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
