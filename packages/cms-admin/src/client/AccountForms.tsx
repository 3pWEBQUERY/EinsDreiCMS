"use client";

import QRCode from "qrcode";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { UiLocale } from "../i18n.js";
import { apiRequest, issueFor, type FieldIssue } from "./api.js";
import { ConfirmDialog } from "./ConfirmDialog.js";
import { useAdminI18n, useAdminT } from "./i18n.js";
import { TextField } from "./TextField.js";
import { useFocusAfterRender } from "./useFocusAfterRender.js";

const DATE: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeZone: "Europe/Zurich" };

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
  const t = useAdminT();
  const [state, setState] = useState<FeedbackState | null>(null);
  const [issues, setIssues] = useState<FieldIssue[]>([]);
  const alertRef = useRef<HTMLParagraphElement>(null);
  const focusAfterRender = useFocusAfterRender();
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
      setState({ kind: "error", text: fieldIssues.length > 0 ? t("common.checkMarkedFields") : text });
      focusAfterRender(alertRef);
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
  const t = useAdminT();
  const [name, setName] = useState(initialName ?? "");
  const [pending, setPending] = useState(false);
  const feedback = useFeedback();
  return (
    <Section id="ed-profile" title={t("panel.profile")}>
      <form
        className="ed-form ed-form--narrow"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setPending(true);
          void apiRequest(`${apiPath}/auth/me`, "PATCH", { name }).then((result) => {
            setPending(false);
            if (result.ok) {
              feedback.success(t("account.nameSaved"));
            } else {
              feedback.error(result.message, result.issues);
            }
          });
        }}
      >
        <Feedback state={feedback.state} alertRef={feedback.alertRef} />
        <TextField label={t("common.email")} value={email} readOnly hint={t("account.emailHint")} />
        <TextField
          label={t("common.nameOptional")}
          autoComplete="name"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
          }}
          error={issueFor(feedback.issues, "name")}
        />
        <div>
          <button className="ed-button" type="submit" disabled={pending}>
            {pending ? t("common.saving") : t("account.saveName")}
          </button>
        </div>
      </form>
    </Section>
  );
}

type LanguageChoice = UiLocale | "browser";

/** Sprache der Verwaltung: Deutsch, Englisch oder wie im Browser (`null`). Nach dem Speichern lädt die Seite neu. */
export function LanguageForm({ apiPath, current }: { apiPath: string; current: UiLocale | null }) {
  const t = useAdminT();
  const hintId = useId();
  const initial: LanguageChoice = current ?? "browser";
  const [choice, setChoice] = useState<LanguageChoice>(initial);
  const [saved, setSaved] = useState<LanguageChoice>(initial);
  const [pending, setPending] = useState(false);
  const [reload, setReload] = useState(false);
  const feedback = useFeedback();
  const dirty = choice !== saved;

  // Neu laden, damit die ganze Verwaltung in der gewählten Sprache erscheint – erst nach dem Speichern
  // des Zustands, damit die Nachfrage zu ungespeicherten Änderungen nicht mehr greift.
  useEffect(() => {
    if (reload) {
      window.location.reload();
    }
  }, [reload]);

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

  // Sprachnamen stehen in ihrer eigenen Sprache (mit `lang`, damit Screenreader sie richtig aussprechen).
  const options: { value: LanguageChoice; label: string; lang?: string }[] = [
    { value: "de", label: t("language.de"), lang: "de" },
    { value: "en", label: t("language.en"), lang: "en" },
    { value: "browser", label: t("language.browser") },
  ];

  return (
    <Section id="ed-language" title={t("language.title")}>
      <form
        className="ed-form ed-form--narrow"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setPending(true);
          void apiRequest(`${apiPath}/auth/me`, "PATCH", { uiLocale: choice === "browser" ? null : choice }).then((result) => {
            if (!result.ok) {
              setPending(false);
              feedback.error(result.message, result.issues);
              return;
            }
            setSaved(choice);
            feedback.success(t("language.saved"));
            setReload(true);
          });
        }}
      >
        <Feedback state={feedback.state} alertRef={feedback.alertRef} />
        <fieldset className="ed-fieldset ed-choices" aria-labelledby="ed-language">
          {options.map((option) => (
            <label key={option.value} className="ed-checkbox">
              <input
                type="radio"
                name="uiLocale"
                value={option.value}
                checked={choice === option.value}
                aria-describedby={option.value === "browser" ? hintId : undefined}
                onChange={() => {
                  setChoice(option.value);
                }}
              />
              <span lang={option.lang}>{option.label}</span>
            </label>
          ))}
          <p className="ed-hint" id={hintId}>
            {t("language.browserHint")}
          </p>
          {issueFor(feedback.issues, "uiLocale") ? <p className="ed-error">{issueFor(feedback.issues, "uiLocale")}</p> : null}
        </fieldset>
        <div className="ed-button-row">
          <button className="ed-button" type="submit" disabled={pending}>
            {pending ? t("common.saving") : t("language.save")}
          </button>
          {dirty ? <span className="ed-dirty">{t("language.unsaved")}</span> : null}
        </div>
      </form>
    </Section>
  );
}

export function PasswordForm({ apiPath, minLength }: { apiPath: string; minLength: number }) {
  const t = useAdminT();
  const [pending, setPending] = useState(false);
  const feedback = useFeedback();
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <Section id="ed-password" title={t("account.passwordTitle")}>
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
              feedback.success(t("account.passwordChanged"));
            } else {
              feedback.error(result.message, result.issues);
            }
          });
        }}
      >
        <Feedback state={feedback.state} alertRef={feedback.alertRef} />
        <TextField label={t("account.currentPassword")} name="currentPassword" type="password" autoComplete="current-password" revealable error={issueFor(feedback.issues, "currentPassword")} />
        <TextField
          label={t("common.newPassword")}
          name="newPassword"
          type="password"
          autoComplete="new-password"
          revealable
          hint={t("common.minChars", { n: minLength })}
          error={issueFor(feedback.issues, "newPassword")}
        />
        <div>
          <button className="ed-button" type="submit" disabled={pending}>
            {pending ? t("account.changing") : t("account.changePassword")}
          </button>
        </div>
      </form>
    </Section>
  );
}

function RecoveryCodes({ codes }: { codes: string[] }) {
  const t = useAdminT();
  const text = `${t("recovery.fileTitle")}\n\n${codes.join("\n")}\n\n${t("recovery.fileNote")}\n`;
  return (
    <div className="ed-codes">
      <p className="ed-alert ed-alert--info">
        {t("recovery.keepSafe")}
      </p>
      <ol className="ed-codes__list">
        {codes.map((code) => (
          <li key={code}>
            <code>{code}</code>
          </li>
        ))}
      </ol>
      <div className="ed-button-row">
        <a className="ed-button" href={`data:text/plain;charset=utf-8,${encodeURIComponent(text)}`} download={t("recovery.fileName")}>
          {t("recovery.saveFile")}
        </a>
        <button
          type="button"
          className="ed-button ed-button--ghost"
          onClick={() => {
            void navigator.clipboard.writeText(codes.join("\n"));
          }}
        >
          {t("common.copy")}
        </button>
      </div>
    </div>
  );
}

type TwoFactorStep = { kind: "idle" } | { kind: "setup"; secret: string; uri: string; qr: string } | { kind: "codes"; codes: string[] };

export function TwoFactorPanel({ apiPath, enabled: initiallyEnabled, remaining }: { apiPath: string; enabled: boolean; remaining: number }) {
  const t = useAdminT();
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
    <Section id="ed-2fa" title={t("twoFactor.title")}>
      <Feedback state={feedback.state} alertRef={feedback.alertRef} />
      {step.kind === "codes" ? <RecoveryCodes codes={step.codes} /> : null}
      {enabled && step.kind !== "codes" ? (
        <>
          <p className="ed-hint">{t("twoFactor.enabledInfo", { n: remaining })}</p>
          <div className="ed-button-row">
            <button type="button" className="ed-button" onClick={() => { setPassword(""); setDialog("regenerate"); }}>
              {t("twoFactor.newCodes")}
            </button>
            <button type="button" className="ed-button ed-button--danger" onClick={() => { setPassword(""); setDialog("disable"); }}>
              {t("twoFactor.disable")}
            </button>
          </div>
        </>
      ) : null}
      {!enabled && step.kind === "idle" ? (
        <>
          <p className="ed-hint">{t("twoFactor.intro")}</p>
          <div>
            <button type="button" className="ed-button ed-button--primary" disabled={pending} onClick={() => void startSetup()}>
              {pending ? t("twoFactor.preparing") : t("twoFactor.setup")}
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
                feedback.error(result.code === "validation" ? t("twoFactor.invalidCode") : result.message, result.issues);
                return;
              }
              setEnabled(true);
              setStep({ kind: "codes", codes: result.data.recoveryCodes });
              feedback.success(t("twoFactor.enabled"));
            });
          }}
        >
          <ol className="ed-steps">
            <li>{t("twoFactor.step1")}</li>
            <li>{t("twoFactor.step2")}</li>
          </ol>
          <div className="ed-qr" role="img" aria-label={t("twoFactor.qr")} dangerouslySetInnerHTML={{ __html: step.qr }} />
          <p className="ed-hint">
            {t("twoFactor.manual")}
            <code className="ed-secret">{step.secret.replace(/(.{4})/g, "$1 ").trim()}</code>
          </p>
          <TextField ref={codeRef} label={t("twoFactor.code")} name="code" inputMode="numeric" autoComplete="one-time-code" error={issueFor(feedback.issues, "code")} />
          <div className="ed-button-row">
            <button className="ed-button ed-button--primary" type="submit" disabled={pending}>
              {pending ? t("common.checking") : t("twoFactor.confirmEnable")}
            </button>
            <button type="button" className="ed-button ed-button--ghost" onClick={() => { setStep({ kind: "idle" }); }}>
              {t("common.cancel")}
            </button>
          </div>
        </form>
      ) : null}

      <ConfirmDialog
        open={dialog !== null}
        title={dialog === "disable" ? t("twoFactor.disableTitle") : t("twoFactor.regenerateTitle")}
        confirmLabel={dialog === "disable" ? t("twoFactor.disable") : t("twoFactor.regenerateConfirm")}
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
              feedback.success(t("twoFactor.disabled"));
            } else if (result.data.recoveryCodes) {
              setStep({ kind: "codes", codes: result.data.recoveryCodes });
              feedback.success(t("twoFactor.regenerated"));
            }
          });
        }}
      >
        <p>{dialog === "disable" ? t("twoFactor.disableText") : t("twoFactor.regenerateText")}</p>
        <TextField
          label={t("twoFactor.confirmPassword")}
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
  const { t, formatDate } = useAdminI18n();
  const [tokens, setTokens] = useState(initialTokens);
  const [created, setCreated] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [revoke, setRevoke] = useState<TokenRow | null>(null);
  const feedback = useFeedback();
  const formRef = useRef<HTMLFormElement>(null);
  const active = tokens.filter((token) => !token.revokedAt && !token.expired);

  return (
    <Section id="ed-tokens" title={t("tokens.title")}>
      <p className="ed-hint">{t("tokens.hint")}</p>
      <Feedback state={feedback.state} alertRef={feedback.alertRef} />
      {created ? (
        <div className="ed-codes">
          <p className="ed-alert ed-alert--info">{t("tokens.copyNow")}</p>
          <code className="ed-secret ed-secret--block">{created}</code>
          <div className="ed-button-row">
            <button type="button" className="ed-button" onClick={() => void navigator.clipboard.writeText(created)}>
              {t("common.copy")}
            </button>
          </div>
        </div>
      ) : null}
      {active.length > 0 ? (
        <table className="ed-table">
          <caption className="ed-sr-only">{t("tokens.caption")}</caption>
          <thead>
            <tr>
              <th scope="col">{t("common.name")}</th>
              <th scope="col" className="ed-col-secondary">{t("tokens.prefix")}</th>
              <th scope="col" className="ed-cell-number">{t("tokens.validUntil")}</th>
              <th scope="col">
                <span className="ed-sr-only">{t("tokens.action")}</span>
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
                <td className="ed-cell-number">{formatDate(token.expiresAt, DATE)}</td>
                <td className="ed-cell-number">
                  <button type="button" className="ed-button ed-button--ghost" onClick={() => { setRevoke(token); }}>
                    {t("tokens.revoke")}
                    <span className="ed-sr-only">{`: ${token.name}`}</span>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="ed-hint">{t("tokens.none")}</p>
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
            feedback.success(t("tokens.created", { name: result.data.record.name }));
          });
        }}
      >
        <TextField label={t("tokens.name")} name="name" hint={t("tokens.nameHint")} error={issueFor(feedback.issues, "name")} />
        <div className="ed-field ed-field--narrow">
          <label className="ed-label" htmlFor="ed-token-days">
            {t("tokens.validFor")}
          </label>
          <select id="ed-token-days" name="expiresInDays" className="ed-input ed-select" defaultValue="90">
            <option value="30">{t("tokens.days", { n: 30 })}</option>
            <option value="90">{t("tokens.days", { n: 90 })}</option>
            <option value="365">{t("tokens.year")}</option>
          </select>
        </div>
        <div>
          <button className="ed-button" type="submit" disabled={pending}>
            {pending ? t("tokens.creating") : t("tokens.create")}
          </button>
        </div>
      </form>
      <ConfirmDialog
        open={revoke !== null}
        title={t("tokens.revokeTitle")}
        confirmLabel={t("tokens.revoke")}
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
            feedback.success(t("tokens.revoked", { name: target.name }));
          });
        }}
      >
        <p>{t("tokens.revokeText", { name: revoke?.name ?? "" })}</p>
      </ConfirmDialog>
    </Section>
  );
}
