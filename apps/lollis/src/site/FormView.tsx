"use client";

import { useEffect, useId, useRef, useState, type SyntheticEvent } from "react";

export interface FormViewField {
  id: string;
  label: string;
  type: "text" | "email" | "tel" | "textarea" | "checkbox" | "select";
  required: boolean;
  hint: string | null;
  options: string[];
}

export interface FormViewTexts {
  optional: string;
  send: string;
  sending: string;
  /** Mit Platzhalter {n}. */
  errors: string;
  error: string;
  offline: string;
  tooMany: string;
  failed: string;
  choose: string;
}

interface Props {
  slug: string;
  locale: string;
  fields: FormViewField[];
  submitLabel: string | null;
  texts: FormViewTexts;
}

type Values = Record<string, string | boolean>;

const AUTOCOMPLETE: Partial<Record<FormViewField["type"], string>> = { email: "email", tel: "tel" };

/**
 * Formular aus dem Modul Formulare. Geprüft wird auf dem Server; Fehler erscheinen am Feld und in einer
 * Zusammenfassung mit Links. Die Schaltfläche bleibt bedienbar (ausser während des Sendens), Eingaben
 * bleiben bei Fehlern und ohne Verbindung erhalten.
 */
export function FormView({ slug, locale, fields, submitLabel, texts }: Props) {
  const baseId = useId();
  const startedAt = useRef<number | null>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const [values, setValues] = useState<Values>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [website, setWebsite] = useState("");
  const dirty = Object.values(values).some((value) => value !== "" && value !== false);

  useEffect(() => {
    startedAt.current = Date.now();
  }, []);

  // Angefangenes Formular: beim Verlassen der Seite nachfragen.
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

  const id = (field: FormViewField, part = "") => `${baseId}-${field.id}${part}`;
  const errorCount = Object.keys(errors).length;

  async function onSubmit(event: SyntheticEvent<HTMLFormElement, SubmitEvent>) {
    event.preventDefault();
    setSending(true);
    setProblem(null);
    setSuccess(null);
    let response: Response;
    try {
      response = await fetch(`/api/v1/modules/forms/${encodeURIComponent(slug)}`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ values, locale, website, startedAt: startedAt.current }),
      });
    } catch {
      setSending(false);
      setProblem(texts.offline);
      return;
    }
    setSending(false);
    const body = (await response.json().catch(() => null)) as { message?: string; error?: { issues?: { path: string; message: string }[] } } | null;
    if (response.status === 201) {
      setErrors({});
      setValues({});
      setSuccess(body?.message ?? null);
      return;
    }
    if (response.status === 422 && body?.error?.issues) {
      const next: Record<string, string> = {};
      for (const issue of body.error.issues) {
        next[issue.path.replace(/^values\./, "")] = issue.message;
      }
      setErrors(next);
      requestAnimationFrame(() => summaryRef.current?.focus());
      return;
    }
    setProblem(response.status === 429 ? texts.tooMany : texts.failed);
  }

  const set = (field: FormViewField, value: string | boolean) => {
    setValues((current) => ({ ...current, [field.id]: value }));
    setSuccess(null);
  };

  return (
    <form className="l-form" noValidate onSubmit={(event) => void onSubmit(event)}>
      {errorCount > 0 ? (
        <div className="l-form__summary" role="alert" tabIndex={-1} ref={summaryRef}>
          <p>{errorCount === 1 ? texts.error : texts.errors.replace("{n}", String(errorCount))}</p>
          <ul>
            {fields
              .filter((field) => errors[field.id])
              .map((field) => (
                <li key={field.id}>
                  <a href={`#${id(field)}`}>{`${field.label}: ${errors[field.id] ?? ""}`}</a>
                </li>
              ))}
          </ul>
        </div>
      ) : null}
      {fields.map((field) => {
        const error = errors[field.id];
        const described = [field.hint ? id(field, "-hint") : null, error ? id(field, "-error") : null].filter(Boolean).join(" ") || undefined;
        const common = {
          id: id(field),
          name: field.id,
          "aria-invalid": error ? ("true" as const) : undefined,
          "aria-describedby": described,
          "aria-required": field.required || undefined,
        };
        const label = (
          <>
            {field.label}
            {field.required ? null : <span className="l-field__optional">{` ${texts.optional}`}</span>}
          </>
        );
        const extra = (
          <>
            {field.hint ? (
              <p className="l-field__hint" id={id(field, "-hint")}>
                {field.hint}
              </p>
            ) : null}
            {error ? (
              <p className="l-field__error" id={id(field, "-error")}>
                {error}
              </p>
            ) : null}
          </>
        );
        if (field.type === "checkbox") {
          return (
            <div key={field.id} className="l-field l-field--check">
              <input
                {...common}
                type="checkbox"
                className="l-check"
                checked={values[field.id] === true}
                onChange={(event) => {
                  set(field, event.target.checked);
                }}
              />
              <label htmlFor={id(field)}>{label}</label>
              {extra}
            </div>
          );
        }
        return (
          <div key={field.id} className="l-field">
            <label className="l-field__label" htmlFor={id(field)}>
              {label}
            </label>
            {field.type === "textarea" ? (
              <textarea
                {...common}
                className="l-input l-input--area"
                rows={6}
                value={typeof values[field.id] === "string" ? (values[field.id] as string) : ""}
                onChange={(event) => {
                  set(field, event.target.value);
                }}
              />
            ) : field.type === "select" ? (
              <select
                {...common}
                className="l-input"
                value={typeof values[field.id] === "string" ? (values[field.id] as string) : ""}
                onChange={(event) => {
                  set(field, event.target.value);
                }}
              >
                <option value="">{texts.choose}</option>
                {field.options.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            ) : (
              <input
                {...common}
                className="l-input"
                type={field.type}
                autoComplete={AUTOCOMPLETE[field.type] ?? (field.type === "text" && /name/i.test(field.label) ? "name" : undefined)}
                inputMode={field.type === "tel" ? "tel" : field.type === "email" ? "email" : undefined}
                value={typeof values[field.id] === "string" ? (values[field.id] as string) : ""}
                onChange={(event) => {
                  set(field, event.target.value);
                }}
              />
            )}
            {extra}
          </div>
        );
      })}
      {/* Für Menschen unsichtbar; Programme füllen es aus und werden so erkannt. */}
      <div hidden>
        <label htmlFor={`${baseId}-website`}>Website</label>
        <input
          id={`${baseId}-website`}
          name="website"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(event) => {
            setWebsite(event.target.value);
          }}
        />
      </div>
      <p className="l-form__status" role="status">
        {success}
      </p>
      {problem ? (
        <p className="l-form__problem" role="alert">
          {problem}
        </p>
      ) : null}
      <button type="submit" className="l-button l-button--primary" disabled={sending}>
        {sending ? texts.sending : (submitLabel ?? texts.send)}
      </button>
    </form>
  );
}
