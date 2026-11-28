"use client";

import { useId, useRef, useState } from "react";
import { apiRequest, issueFor } from "./api.js";
import { useAdminI18n } from "./i18n.js";
import { useFocusAfterRender } from "./useFocusAfterRender.js";

export interface ScheduleState {
  publishAt: string;
  error: string | null;
}

interface Props {
  /** Endpunkt des Eintrags bzw. Einzeleintrags (ohne `/schedule`). */
  endpoint: string;
  /** Sprache, die veröffentlicht wird (mehrsprachige Projekte). */
  locale: string | undefined;
  initial: ScheduleState | null;
  /** Ungespeicherte Änderungen im Formular: Geplant wird nur der gespeicherte Stand. */
  dirty: boolean;
  /** Vor dem Planen alles sichern (Live-Editor); `false`: nicht gesichert. */
  beforeSubmit?: (() => Promise<boolean>) | undefined;
  /** Eigene Überschrift zeigen (im Live-Editor steht sie schon in der Seitenleiste). */
  heading?: boolean | undefined;
}

const DATE_TIME: Intl.DateTimeFormatOptions = { dateStyle: "full", timeStyle: "short" };

/** Wert für `datetime-local` in der Zeitzone des Browsers. */
function localInput(iso: string): string {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Veröffentlichung zu einem Zeitpunkt planen, ändern oder aufheben (Recht «Veröffentlichen»). */
export function SchedulePanel({ endpoint, locale, initial, dirty, beforeSubmit, heading = true }: Props) {
  const { t, formatDate } = useAdminI18n();
  const id = useId();
  const [schedule, setSchedule] = useState(initial);
  const [value, setValue] = useState(initial ? localInput(initial.publishAt) : "");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState<"schedule" | "cancel" | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const focusAfterRender = useFocusAfterRender();
  const query = locale ? `?${new URLSearchParams({ locale }).toString()}` : "";

  async function submit() {
    setNotice(null);
    if (dirty || (beforeSubmit && !(await beforeSubmit()))) {
      setError(t("schedule.saveFirst"));
      focusAfterRender(inputRef);
      return;
    }
    const date = value ? new Date(value) : null;
    setPending("schedule");
    const result = await apiRequest<{ publishAt: string; error: string | null }>(`${endpoint}/schedule`, "POST", {
      publishAt: date && !Number.isNaN(date.getTime()) ? date.toISOString() : null,
      ...(locale ? { locale } : {}),
    });
    setPending(null);
    if (!result.ok) {
      setError(issueFor(result.issues, "publishAt") ?? result.message);
      focusAfterRender(inputRef);
      return;
    }
    setError(null);
    setSchedule({ publishAt: result.data.publishAt, error: result.data.error });
    setNotice(t("schedule.done"));
  }

  async function cancel() {
    setNotice(null);
    setPending("cancel");
    const result = await apiRequest<null>(`${endpoint}/schedule${query}`, "DELETE");
    setPending(null);
    if (!result.ok && result.status !== 404) {
      setError(result.message);
      focusAfterRender(inputRef);
      return;
    }
    setError(null);
    setSchedule(null);
    setValue("");
    setNotice(t("schedule.cancelled"));
  }

  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  return (
    <section className="ed-section ed-schedule" aria-labelledby={heading ? `${id}-title` : undefined} aria-label={heading ? undefined : t("schedule.title")}>
      {heading ? (
        <h2 className="ed-section-heading" id={`${id}-title`}>
          {t("schedule.title")}
        </h2>
      ) : null}
      <div role="status" aria-live="polite">
        {schedule && !schedule.error ? <p className="ed-schedule__state">{t("schedule.planned", { time: formatDate(schedule.publishAt, DATE_TIME) })}</p> : null}
        {notice ? <p className="ed-saved">{notice}</p> : null}
      </div>
      {schedule?.error ? (
        <p className="ed-alert">{t("schedule.failed", { time: formatDate(schedule.publishAt, DATE_TIME), error: schedule.error })}</p>
      ) : null}
      <div className="ed-field">
        <label className="ed-label" htmlFor={id}>
          {t("schedule.label")}
        </label>
        <input
          ref={inputRef}
          id={id}
          className="ed-input ed-schedule__input"
          type="datetime-local"
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${errorId} ${hintId}` : hintId}
          onChange={(event) => {
            setValue(event.target.value);
            setError(null);
          }}
        />
        {error ? (
          <p className="ed-error" id={errorId}>
            {error}
          </p>
        ) : null}
        <p className="ed-hint" id={hintId}>
          {t("schedule.hint")}
        </p>
      </div>
      <div className="ed-schedule__actions">
        <button type="button" className="ed-button" onClick={() => void submit()} disabled={pending !== null}>
          {pending === "schedule" ? t("common.saving") : schedule ? t("schedule.change") : t("schedule.submit")}
        </button>
        {schedule ? (
          <button type="button" className="ed-button ed-button--ghost" onClick={() => void cancel()} disabled={pending !== null}>
            {t("schedule.cancel")}
          </button>
        ) : null}
      </div>
    </section>
  );
}
