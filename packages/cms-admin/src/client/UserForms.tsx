"use client";

import { useRef, useState, type SubmitEvent } from "react";
import { apiRequest, issueFor, type FieldIssue } from "./api.js";
import { ConfirmDialog } from "./ConfirmDialog.js";
import { TextField } from "./TextField.js";

export interface RoleOption {
  key: string;
  label: string;
}

function RoleSelect({ id, roles, value, disabled, error, onChange }: { id: string; roles: RoleOption[]; value: string; disabled?: boolean; error?: string | undefined; onChange: (value: string) => void }) {
  return (
    <div className="ed-field ed-field--narrow">
      <label className="ed-label" htmlFor={id}>
        Rolle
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
      setMessage(result.issues.length > 0 ? "Bitte die markierten Felder prüfen." : result.message);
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
      <TextField label="E-Mail" name="email" type="email" autoComplete="off" required error={issueFor(issues, "email")} />
      <TextField label="Name (optional)" name="name" autoComplete="off" error={issueFor(issues, "name")} />
      <RoleSelect id="ed-invite-role" roles={roles} value={role} onChange={setRole} error={issueFor(issues, "role")} />
      <p className="ed-hint">Die Person erhält eine E-Mail mit einem Link, der 7 Tage gültig ist, und legt ihr Passwort selbst fest.</p>
      <div>
        <button className="ed-button ed-button--primary" type="submit" disabled={pending}>
          {pending ? "Wird eingeladen …" : "Einladung senden"}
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
      setMessage({ kind: "error", text: result.issues.length > 0 ? "Bitte die markierten Felder prüfen." : result.message });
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
      {self ? <p className="ed-alert ed-alert--info">Das ist dein eigenes Konto. Rolle und Zugang ändert eine andere Person mit der Rolle Administrator.</p> : null}

      <form
        className="ed-form ed-form--narrow"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void run("save", "PATCH", `${apiPath}/users/${user.id}`, { name, ...(self ? {} : { role }) }, "Gespeichert.");
        }}
      >
        <TextField
          label="Name (optional)"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
          }}
          error={issueFor(issues, "name")}
        />
        <RoleSelect id="ed-user-role" roles={roles} value={role} disabled={self} onChange={setRole} error={issueFor(issues, "role")} />
        {self ? <p className="ed-hint">Die eigene Rolle lässt sich nicht selbst ändern.</p> : null}
        <div>
          <button className="ed-button ed-button--primary" type="submit" disabled={pending !== null}>
            {pending === "save" ? "Wird gespeichert …" : "Speichern"}
          </button>
        </div>
      </form>

      {self ? null : (
        <section className="ed-section" aria-labelledby="ed-access-title">
          <h2 className="ed-section-heading" id="ed-access-title">
            Zugang
          </h2>
          <p className="ed-hint">
            {current.pending
              ? "Die Einladung ist noch nicht angenommen."
              : current.disabled
                ? "Das Konto ist gesperrt. Die Person kann sich nicht anmelden."
                : "Das Konto ist aktiv."}
          </p>
          <div className="ed-button-row">
            {current.pending ? (
              <button
                type="button"
                className="ed-button"
                disabled={pending !== null}
                onClick={() => void run("resend", "POST", `${apiPath}/users/${user.id}/invitation`, undefined, "Einladung erneut gesendet.")}
              >
                {pending === "resend" ? "Wird gesendet …" : "Einladung erneut senden"}
              </button>
            ) : current.disabled ? (
              <button
                type="button"
                className="ed-button"
                disabled={pending !== null}
                onClick={() => void run("enable", "PATCH", `${apiPath}/users/${user.id}`, { disabled: false }, "Konto entsperrt.")}
              >
                Konto entsperren
              </button>
            ) : (
              <button type="button" className="ed-button" disabled={pending !== null} onClick={() => { setDialog("disable"); }}>
                Konto sperren
              </button>
            )}
            <button type="button" className="ed-button ed-button--danger" disabled={pending !== null} onClick={() => { setDialog("delete"); }}>
              Konto löschen
            </button>
          </div>
        </section>
      )}

      <ConfirmDialog
        open={dialog === "disable"}
        title="Konto sperren?"
        confirmLabel="Konto sperren"
        pending={pending === "disable"}
        onCancel={() => { setDialog(null); }}
        onConfirm={() => void run("disable", "PATCH", `${apiPath}/users/${user.id}`, { disabled: true }, "Konto gesperrt. Alle Sitzungen wurden beendet.")}
      >
        <p>{`${user.name ?? user.email} wird sofort abgemeldet und kann sich nicht mehr anmelden, bis das Konto entsperrt wird.`}</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === "delete"}
        title="Konto löschen?"
        confirmLabel="Konto löschen"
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
        <p>{`Das Konto von ${user.name ?? user.email} wird mit Sitzungen und Zugriffstoken gelöscht. Inhalte bleiben erhalten. Das lässt sich nicht rückgängig machen.`}</p>
      </ConfirmDialog>
    </div>
  );
}
