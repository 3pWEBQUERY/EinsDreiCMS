"use client";

import { useRef, useState, type SubmitEvent } from "react";
import { apiRequest, issueFor, type FieldIssue } from "./api.js";
import { useAdminT } from "./i18n.js";
import { TextField } from "./TextField.js";
import { useFocusAfterRender } from "./useFocusAfterRender.js";

interface Props {
  apiPath: string;
  basePath: string;
  token: string;
  minLength: number;
}

/** Einladung annehmen: Name und eigenes Passwort festlegen, danach angemeldet. */
export function InvitationForm({ apiPath, basePath, token, minLength }: Props) {
  const t = useAdminT();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | undefined>();
  const [issues, setIssues] = useState<FieldIssue[]>([]);
  const alertRef = useRef<HTMLParagraphElement>(null);
  const focusAfterRender = useFocusAfterRender();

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
      setMessage(tokenIssue ?? (result.issues.length > 0 ? t("common.checkMarkedFields") : result.message));
      setIssues(result.issues);
      focusAfterRender(alertRef);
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
      <TextField label={t("common.name")} name="name" autoComplete="name" hint={t("invitation.nameHint")} error={issueFor(issues, "name")} />
      <TextField
        label={t("common.password")}
        name="password"
        type="password"
        autoComplete="new-password"
        required
        minLength={minLength}
        revealable
        hint={t("invitation.passwordHint", { n: minLength })}
        error={issueFor(issues, "password")}
      />
      <button className="ed-button ed-button--primary ed-button--block" type="submit" disabled={pending}>
        {pending ? t("common.saving") : t("invitation.submit")}
      </button>
    </form>
  );
}
