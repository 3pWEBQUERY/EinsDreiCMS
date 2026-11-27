"use client";

import { useRef, useState, type SubmitEvent } from "react";
import { apiRequest, issueFor, type FieldIssue } from "./api.js";
import { ConfirmDialog } from "./ConfirmDialog.js";
import { useAdminT } from "./i18n.js";
import { TextField } from "./TextField.js";

export interface RoleOption {
  key: string;
  label: string;
}

function RoleSelect({ id, roles, value, disabled, error, onChange }: { id: string; roles: RoleOption[]; value: string; disabled?: boolean; error?: string | undefined; onChange: (value: string) => void }) {
  const t = useAdminT();
  return (
    <div className="ed-field ed-field--narrow">
      <label className="ed-label" htmlFor={id}>
        {t("users.role")}
      </label>
      <select
        id={id}
        className="ed-input ed-select"
        value={value}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      >
        {roles.map((role) => (
          <option key={role.key} value={role.key}>
            {role.label}
          </option>
        ))}
      </select>
      {error ? (
        <p className="ed-error" id={`${id}-error`}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Person einladen: Sie erhält eine E-Mail und legt ihr Passwort selbst fest. */
export function InviteForm({ apiPath, usersHref, roles }: { apiPath: string; usersHref: string; roles: RoleOption[] }) {
  const t = useAdminT();
  const [role, setRole] = useState(roles.find((item) => item.key === "editor")?.key ?? roles[0]?.key ?? "");
  const [pending, setPending] = useState(false);
  const [issues, setIssues] = useState<FieldIssue[]>([]);
  const [message, setMessage] = useState<string | undefined>();
  const alertRef = useRef<HTMLParagraphElement>(null);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    const result = await apiRequest<{ email: string }>(`${apiPath}/users`, "POST", { email: form.get("email"), name: form.get("name"), role });
    setPending(false);
    if (!result.ok) {
      setIssues(result.issues);
      setMessage(result.issues.length > 0 ? t("common.checkMarkedFields") : result.message);
      requestAnimationFrame(() => alertRef.current?.focus());
      return;
    }
    window.location.assign(`${usersHref}?eingeladen=${encodeURIComponent(result.data.email)}`);
  }

  return (
    <form className="ed-form ed-form--narrow" onSubmit={(event) => void submit(event)} noValidate>
      {message ? (
        <p className="ed-alert" role="alert" tabIndex={-1} ref={alertRef}>
          {message}
        </p>
      ) : null}
      <TextField label={t("common.email")} name="email" type="email" autoComplete="off" required error={issueFor(issues, "email")} />
      <TextField label={t("common.nameOptional")} name="name" autoComplete="off" error={issueFor(issues, "name")} />
      <RoleSelect id="ed-invite-role" roles={roles} value={role} onChange={setRole} error={issueFor(issues, "role")} />
      <p className="ed-hint">{t("users.inviteHint")}</p>
      <div>
        <button className="ed-button ed-button--primary" type="submit" disabled={pending}>
          {pending ? t("users.inviting") : t("users.sendInvite")}
        </button>
      </div>
    </form>
  );
}

export interface UserSummary {
  id: string;
  email: string;
  name: string | null;
  role: string;
  pending: boolean;
  disabled: boolean;
}

type Dialog = "disable" | "delete" | null;

/** Rolle, Name und Zugang einer Person ändern (nur Administratoren). */
export function UserEditor({ apiPath, usersHref, user, roles, self }: { apiPath: string; usersHref: string; user: UserSummary; roles: RoleOption[]; self: boolean }) {
  const t = useAdminT();
  const [current, setCurrent] = useState(user);
  const [name, setName] = useState(user.name ?? "");
  const [role, setRole] = useState(user.role);
  const [pending, setPending] = useState<string | null>(null);
  const [issues, setIssues] = useState<FieldIssue[]>([]);
  const [message, setMessage] = useState<{ kind: "error" | "success"; text: string } | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const alertRef = useRef<HTMLParagraphElement>(null);

  async function run(action: string, method: string, url: string, body?: unknown, success?: string) {
    setPending(action);
    setMessage(null);
    const result = await apiRequest<UserSummary & { disabledAt: string | null }>(url, method, body);
    setPending(null);
    setDialog(null);
    if (!result.ok) {
      setIssues(result.issues);
      setMessage({ kind: "error", text: result.issues.length > 0 ? t("common.checkMarkedFields") : result.message });
      requestAnimationFrame(() => alertRef.current?.focus());
      return false;
    }
    setIssues([]);
    if (result.status !== 204) {
      setCurrent({ ...current, name: result.data.name, role: result.data.role, disabled: result.data.disabledAt !== null });
    }
    if (success) {
      setMessage({ kind: "success", text: success });
    }
    return true;
  }

  return (
    <div className="ed-stack">
      <div role="status" aria-live="polite">
        {message?.kind === "success" ? <p className="ed-alert ed-alert--success">{message.text}</p> : null}
      </div>
      {message?.kind === "error" ? (
        <p className="ed-alert" role="alert" tabIndex={-1} ref={alertRef}>
          {message.text}
        </p>
      ) : null}
      {self ? <p className="ed-alert ed-alert--info">{t("users.self")}</p> : null}

      <form
        className="ed-form ed-form--narrow"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void run("save", "PATCH", `${apiPath}/users/${user.id}`, { name, ...(self ? {} : { role }) }, t("common.saved"));
        }}
      >
        <TextField
          label={t("common.nameOptional")}
          value={name}
          onChange={(event) => {
            setName(event.target.value);
          }}
          error={issueFor(issues, "name")}
        />
        <RoleSelect id="ed-user-role" roles={roles} value={role} disabled={self} onChange={setRole} error={issueFor(issues, "role")} />
        {self ? <p className="ed-hint">{t("users.selfRole")}</p> : null}
        <div>
          <button className="ed-button ed-button--primary" type="submit" disabled={pending !== null}>
            {pending === "save" ? t("common.saving") : t("common.save")}
          </button>
        </div>
      </form>

      {self ? null : (
        <section className="ed-section" aria-labelledby="ed-access-title">
          <h2 className="ed-section-heading" id="ed-access-title">
            {t("users.access")}
          </h2>
          <p className="ed-hint">
            {current.pending
              ? t("users.pendingInfo")
              : current.disabled
                ? t("users.lockedInfo")
                : t("users.activeInfo")}
          </p>
          <div className="ed-button-row">
            {current.pending ? (
              <button
                type="button"
                className="ed-button"
                disabled={pending !== null}
                onClick={() => void run("resend", "POST", `${apiPath}/users/${user.id}/invitation`, undefined, t("users.resent"))}
              >
                {pending === "resend" ? t("common.sending") : t("users.resend")}
              </button>
            ) : current.disabled ? (
              <button
                type="button"
                className="ed-button"
                disabled={pending !== null}
                onClick={() => void run("enable", "PATCH", `${apiPath}/users/${user.id}`, { disabled: false }, t("users.unlocked"))}
              >
                {t("users.unlock")}
              </button>
            ) : (
              <button type="button" className="ed-button" disabled={pending !== null} onClick={() => { setDialog("disable"); }}>
                {t("users.lock")}
              </button>
            )}
            <button type="button" className="ed-button ed-button--danger" disabled={pending !== null} onClick={() => { setDialog("delete"); }}>
              {t("users.delete")}
            </button>
          </div>
        </section>
      )}

      <ConfirmDialog
        open={dialog === "disable"}
        title={t("users.lockTitle")}
        confirmLabel={t("users.lock")}
        pending={pending === "disable"}
        onCancel={() => { setDialog(null); }}
        onConfirm={() => void run("disable", "PATCH", `${apiPath}/users/${user.id}`, { disabled: true }, t("users.locked"))}
      >
        <p>{t("users.lockText", { name: user.name ?? user.email })}</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === "delete"}
        title={t("users.deleteTitle")}
        confirmLabel={t("users.delete")}
        danger
        pending={pending === "delete"}
        onCancel={() => { setDialog(null); }}
        onConfirm={() => {
          void run("delete", "DELETE", `${apiPath}/users/${user.id}`).then((ok) => {
            if (ok) {
              window.location.assign(usersHref);
            }
          });
        }}
      >
        <p>{t("users.deleteText", { name: user.name ?? user.email })}</p>
      </ConfirmDialog>
    </div>
  );
}
