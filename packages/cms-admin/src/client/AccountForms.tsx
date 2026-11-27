"use client";

import QRCode from "qrcode";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { apiRequest, issueFor, type FieldIssue } from "./api.js";
import { ConfirmDialog } from "./ConfirmDialog.js";
import { TextField } from "./TextField.js";

const DATE = new Intl.DateTimeFormat("de-CH", { dateStyle: "medium", timeZone: "Europe/Zurich" });

interface FeedbackState {
  kind: "error" | "success";
  text: string;
}

/** Rückmeldung einer Formulargruppe: Erfolg höflich angesagt, Fehler als Alarm mit Fokus. */
function Feedback({ state, alertRef }: { state: FeedbackState | null; alertRef: React.RefObject<HTMLParagraphElement | null> }) {
  return (
    <>
      <div role="status" aria-live="polite">
        {state?.kind === "success" ? <p className="ed-alert ed-alert--success">{state.text}</p> : null}
      </div>
      {state?.kind === "error" ? (
        <p className="ed-alert" role="alert" tabIndex={-1} ref={alertRef}>
          {state.text}
        </p>
      ) : null}
    </>
  );
}

function useFeedback() {
  const [state, setState] = useState<FeedbackState | null>(null);
  const [issues, setIssues] = useState<FieldIssue[]>([]);
  const alertRef = useRef<HTMLParagraphElement>(null);
  return {
    state,
    issues,
    alertRef,
    success(text: string) {
      setIssues([]);
      setState({ kind: "success", text });
    },
    error(text: string, fieldIssues: FieldIssue[] = []) {
      setIssues(fieldIssues);
      setState({ kind: "error", text: fieldIssues.length > 0 ? "Bitte die markierten Felder prüfen." : text });
      requestAnimationFrame(() => alertRef.current?.focus());
    },
    reset() {
      setState(null);
    },
  };
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="ed-section" aria-labelledby={id}>
      <h2 className="ed-section-heading" id={id}>
        {title}
      </h2>
      {children}
    </section>
  );
}

export function ProfileForm({ apiPath, name: initialName, email }: { apiPath: string; name: string | null; email: string }) {
  const [name, setName] = useState(initialName ?? "");
  const [pending, setPending] = useState(false);
  const feedback = useFeedback();
  return (
    <Section id="ed-profile" title="Profil">
      <form
        className="ed-form ed-form--narrow"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setPending(true);
          void apiRequest(`${apiPath}/auth/me`, "PATCH", { name }).then((result) => {
            setPending(false);
            if (result.ok) {
              feedback.success("Name gespeichert.");
            } else {
              feedback.error(result.message, result.issues);
            }
          });
        }}
      >
        <Feedback state={feedback.state} alertRef={feedback.alertRef} />
        <TextField label="E-Mail" value={email} readOnly hint="Die E-Mail-Adresse ändert eine Person mit der Rolle Administrator." />
        <TextField
          label="Name (optional)"
          autoComplete="name"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
          }}
          error={issueFor(feedback.issues, "name")}
        />
        <div>
          <button className="ed-button" type="submit" disabled={pending}>
            {pending ? "Wird gespeichert …" : "Name speichern"}
          </button>
        </div>
      </form>
    </Section>
  );
}

export function PasswordForm({ apiPath, minLength }: { apiPath: string; minLength: number }) {
  const [pending, setPending] = useState(false);
  const feedback = useFeedback();
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <Section id="ed-password" title="Passwort ändern">
      <form
        ref={formRef}
        className="ed-form ed-form--narrow"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          setPending(true);
          void apiRequest(`${apiPath}/auth/password/change`, "POST", {
            currentPassword: form.get("currentPassword"),
            newPassword: form.get("newPassword"),
          }).then((result) => {
            setPending(false);
            if (result.ok) {
              formRef.current?.reset();
              feedback.success("Passwort geändert. Andere Geräte wurden abgemeldet.");
            } else {
              feedback.error(result.message, result.issues);
            }
          });
        }}
      >
        <Feedback state={feedback.state} alertRef={feedback.alertRef} />
        <TextField label="Aktuelles Passwort" name="currentPassword" type="password" autoComplete="current-password" revealable error={issueFor(feedback.issues, "currentPassword")} />
        <TextField
          label="Neues Passwort"
          name="newPassword"
          type="password"
          autoComplete="new-password"
          revealable
          hint={`Mindestens ${String(minLength)} Zeichen.`}
          error={issueFor(feedback.issues, "newPassword")}
        />
        <div>
          <button className="ed-button" type="submit" disabled={pending}>
            {pending ? "Wird geändert …" : "Passwort ändern"}
          </button>
        </div>
      </form>
    </Section>
  );
}

function RecoveryCodes({ codes }: { codes: string[] }) {
  const text = `Wiederherstellungscodes\n\n${codes.join("\n")}\n\nJeder Code gilt einmal.\n`;
  return (
    <div className="ed-codes">
      <p className="ed-alert ed-alert--info">
        Bewahre diese Codes sicher auf, z. B. im Passwort-Manager. Ohne Telefon meldest du dich mit einem davon an. Sie werden nur jetzt angezeigt.
      </p>
      <ol className="ed-codes__list">
        {codes.map((code) => (
          <li key={code}>
            <code>{code}</code>
          </li>
        ))}
      </ol>
      <div className="ed-button-row">
        <a className="ed-button" href={`data:text/plain;charset=utf-8,${encodeURIComponent(text)}`} download="wiederherstellungscodes.txt">
          Als Datei speichern
        </a>
        <button
          type="button"
          className="ed-button ed-button--ghost"
          onClick={() => {
            void navigator.clipboard.writeText(codes.join("\n"));
          }}
        >
          Kopieren
        </button>
      </div>
    </div>
  );
}

type TwoFactorStep = { kind: "idle" } | { kind: "setup"; secret: string; uri: string; qr: string } | { kind: "codes"; codes: string[] };

export function TwoFactorPanel({ apiPath, enabled: initiallyEnabled, remaining }: { apiPath: string; enabled: boolean; remaining: number }) {
  const [enabled, setEnabled] = useState(initiallyEnabled);
  const [step, setStep] = useState<TwoFactorStep>({ kind: "idle" });
  const [pending, setPending] = useState(false);
  const [dialog, setDialog] = useState<"disable" | "regenerate" | null>(null);
  const [password, setPassword] = useState("");
  const feedback = useFeedback();
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (step.kind === "setup") {
      codeRef.current?.focus();
    }
  }, [step.kind]);

  async function startSetup() {
    setPending(true);
    const result = await apiRequest<{ secret: string; uri: string }>(`${apiPath}/auth/2fa/setup`, "POST");
    setPending(false);
    if (!result.ok) {
      feedback.error(result.message);
      return;
    }
    const qr = await QRCode.toString(result.data.uri, { type: "svg", margin: 1, color: { dark: "#000000", light: "#ffffff" } });
    setStep({ kind: "setup", secret: result.data.secret, uri: result.data.uri, qr });
  }

  return (
    <Section id="ed-2fa" title="Zwei-Faktor-Anmeldung">
      <Feedback state={feedback.state} alertRef={feedback.alertRef} />
      {step.kind === "codes" ? <RecoveryCodes codes={step.codes} /> : null}
      {enabled && step.kind !== "codes" ? (
        <>
          <p className="ed-hint">{`Eingeschaltet. Bei der Anmeldung wird ein Code aus deiner Authenticator-App verlangt. Noch ${String(remaining)} Wiederherstellungscodes übrig.`}</p>
          <div className="ed-button-row">
            <button type="button" className="ed-button" onClick={() => { setPassword(""); setDialog("regenerate"); }}>
              Neue Wiederherstellungscodes
            </button>
            <button type="button" className="ed-button ed-button--danger" onClick={() => { setPassword(""); setDialog("disable"); }}>
              Ausschalten
            </button>
          </div>
        </>
      ) : null}
      {!enabled && step.kind === "idle" ? (
        <>
          <p className="ed-hint">Mit einer Authenticator-App (z. B. 1Password, Google Authenticator, Microsoft Authenticator) schützt ein zweiter Code dein Konto, auch wenn jemand dein Passwort kennt.</p>
          <div>
            <button type="button" className="ed-button ed-button--primary" disabled={pending} onClick={() => void startSetup()}>
              {pending ? "Wird vorbereitet …" : "Einrichten"}
            </button>
          </div>
        </>
      ) : null}
      {step.kind === "setup" ? (
        <form
          className="ed-form ed-form--narrow"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            const code = new FormData(event.currentTarget).get("code");
            setPending(true);
            void apiRequest<{ recoveryCodes: string[] }>(`${apiPath}/auth/2fa/enable`, "POST", { code }).then((result) => {
              setPending(false);
              if (!result.ok) {
                feedback.error(result.message === "Ungültige Eingabe" ? "Der Code ist ungültig. Bitte den aktuellen Code aus der App eingeben." : result.message, result.issues);
                return;
              }
              setEnabled(true);
              setStep({ kind: "codes", codes: result.data.recoveryCodes });
              feedback.success("Zwei-Faktor-Anmeldung ist eingeschaltet.");
            });
          }}
        >
          <ol className="ed-steps">
            <li>Scanne den QR-Code mit deiner Authenticator-App.</li>
            <li>Gib den sechsstelligen Code ein, den die App anzeigt.</li>
          </ol>
          <div className="ed-qr" role="img" aria-label="QR-Code für die Authenticator-App" dangerouslySetInnerHTML={{ __html: step.qr }} />
          <p className="ed-hint">
            {"Ohne Kamera: Schlüssel von Hand eingeben: "}
            <code className="ed-secret">{step.secret.replace(/(.{4})/g, "$1 ").trim()}</code>
          </p>
          <TextField ref={codeRef} label="Code aus der App" name="code" inputMode="numeric" autoComplete="one-time-code" error={issueFor(feedback.issues, "code")} />
          <div className="ed-button-row">
            <button className="ed-button ed-button--primary" type="submit" disabled={pending}>
              {pending ? "Wird geprüft …" : "Bestätigen und einschalten"}
            </button>
            <button type="button" className="ed-button ed-button--ghost" onClick={() => { setStep({ kind: "idle" }); }}>
              Abbrechen
            </button>
          </div>
        </form>
      ) : null}

      <ConfirmDialog
        open={dialog !== null}
        title={dialog === "disable" ? "Zwei-Faktor-Anmeldung ausschalten?" : "Neue Wiederherstellungscodes erzeugen?"}
        confirmLabel={dialog === "disable" ? "Ausschalten" : "Neue Codes erzeugen"}
        danger={dialog === "disable"}
        pending={pending}
        onCancel={() => { setDialog(null); }}
        onConfirm={() => {
          setPending(true);
          const url = dialog === "disable" ? `${apiPath}/auth/2fa/disable` : `${apiPath}/auth/2fa/recovery-codes`;
          void apiRequest<{ recoveryCodes?: string[] }>(url, "POST", { password }).then((result) => {
            setPending(false);
            setDialog(null);
            if (!result.ok) {
              feedback.error(result.issues.length > 0 ? (result.issues[0]?.message ?? result.message) : result.message);
              return;
            }
            if (dialog === "disable") {
              setEnabled(false);
              setStep({ kind: "idle" });
              feedback.success("Zwei-Faktor-Anmeldung ist ausgeschaltet.");
            } else if (result.data.recoveryCodes) {
              setStep({ kind: "codes", codes: result.data.recoveryCodes });
              feedback.success("Neue Codes erzeugt. Die alten gelten nicht mehr.");
            }
          });
        }}
      >
        <p>{dialog === "disable" ? "Danach genügt wieder das Passwort zur Anmeldung." : "Die bisherigen Codes werden ungültig."}</p>
        <TextField
          label="Passwort zur Bestätigung"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
          }}
        />
      </ConfirmDialog>
    </Section>
  );
}

export interface TokenRow {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  expiresAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  /** Vom Server berechnet, damit die Anzeige stabil bleibt. */
  expired: boolean;
}

export function ApiTokensPanel({ apiPath, tokens: initialTokens }: { apiPath: string; tokens: TokenRow[] }) {
  const [tokens, setTokens] = useState(initialTokens);
  const [created, setCreated] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [revoke, setRevoke] = useState<TokenRow | null>(null);
  const feedback = useFeedback();
  const formRef = useRef<HTMLFormElement>(null);
  const active = tokens.filter((token) => !token.revokedAt && !token.expired);

  return (
    <Section id="ed-tokens" title="Zugriffstoken für Apps">
      <p className="ed-hint">Für Apps und Skripte, die über die Schnittstelle (/api/v1) in deinem Namen arbeiten. Ein Token hat deine Rechte.</p>
      <Feedback state={feedback.state} alertRef={feedback.alertRef} />
      {created ? (
        <div className="ed-codes">
          <p className="ed-alert ed-alert--info">Kopiere das Token jetzt. Es wird nur dieses eine Mal angezeigt.</p>
          <code className="ed-secret ed-secret--block">{created}</code>
          <div className="ed-button-row">
            <button type="button" className="ed-button" onClick={() => void navigator.clipboard.writeText(created)}>
              Kopieren
            </button>
          </div>
        </div>
      ) : null}
      {active.length > 0 ? (
        <table className="ed-table">
          <caption className="ed-sr-only">Aktive Zugriffstoken</caption>
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col" className="ed-col-secondary">Beginnt mit</th>
              <th scope="col" className="ed-cell-number">Gültig bis</th>
              <th scope="col">
                <span className="ed-sr-only">Aktion</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {active.map((token) => (
              <tr key={token.id}>
                <th scope="row" className="ed-cell-title">{token.name}</th>
                <td className="ed-col-secondary">
                  <code>{token.prefix}…</code>
                </td>
                <td className="ed-cell-number">{DATE.format(new Date(token.expiresAt))}</td>
                <td className="ed-cell-number">
                  <button type="button" className="ed-button ed-button--ghost" onClick={() => { setRevoke(token); }}>
                    {`Widerrufen`}
                    <span className="ed-sr-only">{`: ${token.name}`}</span>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="ed-hint">Keine aktiven Token.</p>
      )}
      <form
        ref={formRef}
        className="ed-form ed-form--inline"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          setPending(true);
          void apiRequest<{ token: string; record: TokenRow }>(`${apiPath}/auth/tokens`, "POST", {
            name: form.get("name"),
            expiresInDays: Number(form.get("expiresInDays")),
          }).then((result) => {
            setPending(false);
            if (!result.ok) {
              feedback.error(result.message, result.issues);
              return;
            }
            formRef.current?.reset();
            setTokens([{ ...result.data.record, expired: false }, ...tokens]);
            setCreated(result.data.token);
            feedback.success(`Token «${result.data.record.name}» erstellt.`);
          });
        }}
      >
        <TextField label="Name des Tokens" name="name" hint="z. B. «iOS-App»" error={issueFor(feedback.issues, "name")} />
        <div className="ed-field ed-field--narrow">
          <label className="ed-label" htmlFor="ed-token-days">
            Gültig für
          </label>
          <select id="ed-token-days" name="expiresInDays" className="ed-input ed-select" defaultValue="90">
            <option value="30">30 Tage</option>
            <option value="90">90 Tage</option>
            <option value="365">1 Jahr</option>
          </select>
        </div>
        <div>
          <button className="ed-button" type="submit" disabled={pending}>
            {pending ? "Wird erstellt …" : "Token erstellen"}
          </button>
        </div>
      </form>
      <ConfirmDialog
        open={revoke !== null}
        title="Token widerrufen?"
        confirmLabel="Widerrufen"
        danger
        pending={pending}
        onCancel={() => { setRevoke(null); }}
        onConfirm={() => {
          if (!revoke) {
            return;
          }
          setPending(true);
          void apiRequest(`${apiPath}/auth/tokens/${revoke.id}`, "DELETE").then((result) => {
            setPending(false);
            const target = revoke;
            setRevoke(null);
            if (!result.ok) {
              feedback.error(result.message);
              return;
            }
            setTokens(tokens.map((token) => (token.id === target.id ? { ...token, revokedAt: new Date().toISOString() } : token)));
            feedback.success(`Token «${target.name}» widerrufen. Apps damit haben keinen Zugriff mehr.`);
          });
        }}
      >
        <p>{`Apps, die «${revoke?.name ?? ""}» verwenden, verlieren sofort den Zugriff.`}</p>
      </ConfirmDialog>
    </Section>
  );
}
