"use client";

import { useRef, useState, type SubmitEvent } from "react";
import { apiRequest, issueFor, type FieldIssue } from "./api.js";
import { TextField } from "./TextField.js";

/** «Passwort vergessen»: antwortet immer gleich, damit niemand erfährt, welche Adressen ein Konto haben. */
export function ForgotPasswordForm({ apiPath, loginHref }: { apiPath: string; loginHref: string }) {
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [message, setMessage] = useState<string | undefined>();
  const alertRef = useRef<HTMLParagraphElement>(null);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = new FormData(event.currentTarget).get("email");
    setPending(true);
    const result = await apiRequest(`${apiPath}/auth/password/forgot`, "POST", { email });
    setPending(false);
    if (!result.ok) {
      setMessage(result.message);
      requestAnimationFrame(() => alertRef.current?.focus());
      return;
    }
    setSent(true);
  }

  if (sent) {
    return (
      <div className="ed-form" role="status">
        <p className="ed-alert ed-alert--success">Wenn es zu dieser Adresse ein Konto gibt, ist eine E-Mail mit einem Link unterwegs. Der Link ist 1 Stunde gültig.</p>
        <a className="ed-button ed-button--block" href={loginHref}>
          Zur Anmeldung
        </a>
      </div>
    );
  }
  return (
    <form className="ed-form" onSubmit={(event) => void submit(event)} noValidate>
      {message ? (
        <p className="ed-alert" role="alert" tabIndex={-1} ref={alertRef}>
          {message}
        </p>
      ) : null}
      <TextField label="E-Mail" name="email" type="email" autoComplete="username" required autoFocus />
      <button className="ed-button ed-button--primary ed-button--block" type="submit" disabled={pending}>
        {pending ? "Wird gesendet …" : "Link senden"}
      </button>
      <a className="ed-link" href={loginHref}>
        Zurück zur Anmeldung
      </a>
    </form>
  );
}

export function ResetPasswordForm({ apiPath, loginHref, token, minLength }: { apiPath: string; loginHref: string; token: string; minLength: number }) {
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [issues, setIssues] = useState<FieldIssue[]>([]);
  const [message, setMessage] = useState<string | undefined>();
  const alertRef = useRef<HTMLParagraphElement>(null);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = new FormData(event.currentTarget).get("password");
    setPending(true);
    const result = await apiRequest(`${apiPath}/auth/password/reset`, "POST", { token, password });
    setPending(false);
    if (!result.ok) {
      setIssues(result.issues);
      setMessage(issueFor(result.issues, "token") ?? (result.issues.length > 0 ? "Bitte das Passwort prüfen." : result.message));
      requestAnimationFrame(() => alertRef.current?.focus());
      return;
    }
    setDone(true);
  }

  if (done) {
    return (
      <div className="ed-form" role="status">
        <p className="ed-alert ed-alert--success">Das Passwort ist geändert. Alle Geräte wurden abgemeldet.</p>
        <a className="ed-button ed-button--primary ed-button--block" href={loginHref}>
          Jetzt anmelden
        </a>
      </div>
    );
  }
  return (
    <form className="ed-form" onSubmit={(event) => void submit(event)} noValidate>
      {message ? (
        <p className="ed-alert" role="alert" tabIndex={-1} ref={alertRef}>
          {message}
        </p>
      ) : null}
      <TextField
        label="Neues Passwort"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        revealable
        autoFocus
        hint={`Mindestens ${String(minLength)} Zeichen.`}
        error={issueFor(issues, "password")}
      />
      <button className="ed-button ed-button--primary ed-button--block" type="submit" disabled={pending}>
        {pending ? "Wird gespeichert …" : "Passwort speichern"}
      </button>
    </form>
  );
}
