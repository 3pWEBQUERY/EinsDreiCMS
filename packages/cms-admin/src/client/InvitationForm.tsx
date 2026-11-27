"use client";

import { useRef, useState, type SubmitEvent } from "react";
import { apiRequest, issueFor, type FieldIssue } from "./api.js";
import { TextField } from "./TextField.js";

interface Props {
  apiPath: string;
  basePath: string;
  token: string;
  minLength: number;
}

/** Einladung annehmen: Name und eigenes Passwort festlegen, danach angemeldet. */
export function InvitationForm({ apiPath, basePath, token, minLength }: Props) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | undefined>();
  const [issues, setIssues] = useState<FieldIssue[]>([]);
  const alertRef = useRef<HTMLParagraphElement>(null);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setMessage(undefined);
    const result = await apiRequest(`${apiPath}/auth/invitations/accept`, "POST", {
      token,
      name: form.get("name"),
      password: form.get("password"),
    });
    setPending(false);
    if (!result.ok) {
      const tokenIssue = issueFor(result.issues, "token");
      setMessage(tokenIssue ?? (result.issues.length > 0 ? "Bitte die markierten Felder prüfen." : result.message));
      setIssues(result.issues);
      requestAnimationFrame(() => alertRef.current?.focus());
      return;
    }
    window.location.assign(basePath);
  }

  return (
    <form className="ed-form" onSubmit={(event) => void submit(event)} noValidate>
      {message ? (
        <p className="ed-alert" role="alert" tabIndex={-1} ref={alertRef}>
          {message}
        </p>
      ) : null}
      <TextField label="Name" name="name" autoComplete="name" hint="So erscheinst du für andere im Team." error={issueFor(issues, "name")} />
      <TextField
        label="Passwort"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        minLength={minLength}
        revealable
        hint={`Mindestens ${String(minLength)} Zeichen. Ein Satz aus mehreren Wörtern ist sicher und gut zu merken.`}
        error={issueFor(issues, "password")}
      />
      <button className="ed-button ed-button--primary ed-button--block" type="submit" disabled={pending}>
        {pending ? "Wird gespeichert …" : "Passwort festlegen und anmelden"}
      </button>
    </form>
  );
}
