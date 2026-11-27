"use client";

import { useRef, useState, type SubmitEvent } from "react";
import { apiRequest, issueFor, type FieldIssue } from "./api.js";
import { useAdminT } from "./i18n.js";
import { TextField } from "./TextField.js";

/** «Passwort vergessen»: antwortet immer gleich, damit niemand erfährt, welche Adressen ein Konto haben. */
export function ForgotPasswordForm({ apiPath, loginHref }: { apiPath: string; loginHref: string }) {
  const t = useAdminT();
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
        <p className="ed-alert ed-alert--success">{t("forgot.sent")}</p>
        <a className="ed-button ed-button--block" href={loginHref}>
          {t("forgot.toLogin")}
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
      <TextField label={t("common.email")} name="email" type="email" autoComplete="username" required autoFocus />
      <button className="ed-button ed-button--primary ed-button--block" type="submit" disabled={pending}>
        {pending ? t("common.sending") : t("forgot.submit")}
      </button>
      <a className="ed-link" href={loginHref}>
        {t("forgot.back")}
      </a>
    </form>
  );
}

export function ResetPasswordForm({ apiPath, loginHref, token, minLength }: { apiPath: string; loginHref: string; token: string; minLength: number }) {
  const t = useAdminT();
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
      setMessage(issueFor(result.issues, "token") ?? (result.issues.length > 0 ? t("reset.checkPassword") : result.message));
      requestAnimationFrame(() => alertRef.current?.focus());
      return;
    }
    setDone(true);
  }

  if (done) {
    return (
      <div className="ed-form" role="status">
        <p className="ed-alert ed-alert--success">{t("reset.done")}</p>
        <a className="ed-button ed-button--primary ed-button--block" href={loginHref}>
          {t("reset.signIn")}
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
        label={t("common.newPassword")}
        name="password"
        type="password"
        autoComplete="new-password"
        required
        revealable
        autoFocus
        hint={t("common.minChars", { n: minLength })}
        error={issueFor(issues, "password")}
      />
      <button className="ed-button ed-button--primary ed-button--block" type="submit" disabled={pending}>
        {pending ? t("common.saving") : t("reset.submit")}
      </button>
    </form>
  );
}
