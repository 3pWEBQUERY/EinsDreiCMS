"use client";

import { useRef, useState, type SubmitEvent } from "react";
import { apiRequest, issueFor, type FieldIssue } from "./api.js";
import { useAdminT } from "./i18n.js";
import { TextField } from "./TextField.js";
import { useFocusAfterRender } from "./useFocusAfterRender.js";

interface Props {
  apiPath: string;
  /** Ziel nach der Anmeldung (Seitenwechsel). */
  next?: string;
  /** Statt Seitenwechsel: z. B. erneute Anmeldung im Live-Editor, ohne Eingaben zu verlieren. */
  onSuccess?: () => void;
  /** E-Mail vorbelegen (erneute Anmeldung). */
  email?: string;
}

type Step = { kind: "password" } | { kind: "twoFactor"; challenge: string };

/** Anmeldung mit E-Mail und Passwort, bei Bedarf mit zweitem Schritt (Code aus der Authenticator-App). */
export function LoginForm({ apiPath, next = "/", onSuccess, email }: Props) {
  const t = useAdminT();
  const [step, setStep] = useState<Step>({ kind: "password" });
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | undefined>();
  const [issues, setIssues] = useState<FieldIssue[]>([]);
  const alertRef = useRef<HTMLParagraphElement>(null);
  const focusAfterRender = useFocusAfterRender();

  function fail(text: string, fieldIssues: FieldIssue[] = []) {
    setMessage(text);
    setIssues(fieldIssues);
    focusAfterRender(alertRef);
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setMessage(undefined);
    setIssues([]);
    if (step.kind === "password") {
      const result = await apiRequest<{ twoFactorRequired?: boolean; challenge?: string }>(`${apiPath}/auth/login`, "POST", {
        email: form.get("email"),
        password: form.get("password"),
      });
      setPending(false);
      if (!result.ok) {
        fail(result.message, result.issues);
        return;
      }
      if (result.data.twoFactorRequired && result.data.challenge) {
        setStep({ kind: "twoFactor", challenge: result.data.challenge });
        return;
      }
    } else {
      const result = await apiRequest(`${apiPath}/auth/login/2fa`, "POST", { challenge: step.challenge, code: form.get("code") });
      setPending(false);
      if (!result.ok) {
        if (result.status === 401) {
          setStep({ kind: "password" });
        }
        // Allgemeine Meldung «Ungültige Eingabe» durch eine verständliche ersetzen.
        fail(result.code === "validation" ? t("login.invalidCode") : result.message, result.issues);
        return;
      }
    }
    if (onSuccess) {
      setStep({ kind: "password" });
      onSuccess();
      return;
    }
    window.location.assign(next);
  }

  return (
    <form className="ed-form" onSubmit={(event) => void submit(event)} noValidate>
      {message ? (
        <p className="ed-alert" role="alert" tabIndex={-1} ref={alertRef}>
          {message}
        </p>
      ) : null}
      {step.kind === "password" ? (
        <>
          <TextField
            label={t("common.email")}
            name="email"
            type="email"
            autoComplete="username"
            required
            autoFocus={!email}
            defaultValue={email}
            error={issueFor(issues, "email")}
          />
          <TextField label={t("common.password")} name="password" type="password" autoComplete="current-password" required revealable />
        </>
      ) : (
        <TextField
          key="code"
          label={t("login.code")}
          hint={t("login.codeHint")}
          name="code"
          inputMode="text"
          autoComplete="one-time-code"
          required
          autoFocus
          error={issueFor(issues, "code")}
        />
      )}
      <button className="ed-button ed-button--primary ed-button--block" type="submit" disabled={pending}>
        {pending ? t("common.checking") : step.kind === "password" ? t("login.submit") : t("login.confirm")}
      </button>
    </form>
  );
}
