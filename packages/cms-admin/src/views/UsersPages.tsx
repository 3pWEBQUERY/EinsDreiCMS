import { localizedText, type AuthUser, type LoginEvent, type UserRecord } from "@einsdrei/cms";
import { ChevronLeft, Download, UserPlus } from "lucide-react";
import { notFound } from "next/navigation";
import { InviteForm, UserEditor, type RoleOption } from "../client/UserForms.js";
import type { AdminContext } from "../context.js";
import { isAdminMessageKey, type AdminI18n } from "../i18n.js";
import type { Query } from "./CollectionList.js";

const DATE_TIME: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Zurich" };

export function roleOptions(ctx: AdminContext): RoleOption[] {
  return Object.entries(ctx.cms.auth.roles).map(([key, role]) => ({ key, label: localizedText(role.label, ctx.i18n.locale) }));
}

function roleLabel(ctx: AdminContext, role: string): string {
  return localizedText(ctx.cms.auth.roles[role]?.label, ctx.i18n.locale) ?? role;
}

function accessState(user: UserRecord, { t }: AdminI18n): { key: string; label: string } {
  if (user.pending) {
    return { key: "draft", label: t("users.stateInvited") };
  }
  if (user.disabledAt) {
    return { key: "trash", label: t("users.stateLocked") };
  }
  return { key: "published", label: t("users.stateActive") };
}

export async function UsersListPage({ ctx, user, query }: { ctx: AdminContext; user: AuthUser; query: Query }) {
  const { t, formatDate } = ctx.i18n;
  const users = await ctx.cms.auth.listUsers(user);
  const invited = typeof query.eingeladen === "string" ? query.eingeladen : undefined;
  const base = `${ctx.basePath}/benutzer`;
  return (
    <>
      <div className="ed-page-head">
        <h1 className="ed-page-title">{t("shell.users")}</h1>
        <a className="ed-button ed-button--primary ed-page-head__action" href={`${base}/einladen`}>
          <UserPlus className="ed-icon" aria-hidden />
          {t("users.invite")}
        </a>
      </div>
      <div role="status">{invited ? <p className="ed-alert ed-alert--success">{t("users.invited", { email: invited })}</p> : null}</div>
      <p className="ed-page-meta">{t(users.length === 1 ? "users.countOne" : "users.countMany", { n: users.length })}</p>
      <table className="ed-table">
        <caption className="ed-sr-only">{t("users.caption")}</caption>
        <thead>
          <tr>
            <th scope="col">{t("common.name")}</th>
            <th scope="col" className="ed-col-tertiary">{t("common.email")}</th>
            <th scope="col">{t("users.role")}</th>
            <th scope="col">{t("users.access")}</th>
            <th scope="col" className="ed-col-secondary">{t("users.twoFactorColumn")}</th>
            <th scope="col" className="ed-cell-number ed-col-secondary">{t("users.lastLogin")}</th>
          </tr>
        </thead>
        <tbody>
          {users.map((record) => {
            const state = accessState(record, ctx.i18n);
            return (
              <tr key={record.id}>
                <th scope="row" className="ed-cell-title">
                  <a className="ed-row-link" href={`${base}/${record.id}`}>
                    {record.name ?? record.email}
                    {record.id === user.id ? <span className="ed-label__suffix">{t("users.you")}</span> : null}
                  </a>
                </th>
                <td className="ed-col-tertiary">{record.email}</td>
                <td>{roleLabel(ctx, record.role)}</td>
                <td>
                  <span className={`ed-status ed-status--${state.key}`}>{state.label}</span>
                </td>
                <td className="ed-col-secondary">{record.totpEnabled ? t("common.on") : t("common.off")}</td>
                <td className="ed-cell-number ed-col-secondary">{record.lastLoginAt ? formatDate(record.lastLoginAt, DATE_TIME) : "–"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

function Back({ ctx }: { ctx: AdminContext }) {
  return (
    <a className="ed-back" href={`${ctx.basePath}/benutzer`}>
      <ChevronLeft className="ed-icon" aria-hidden />
      {ctx.i18n.t("shell.users")}
    </a>
  );
}

export function InvitePage({ ctx }: { ctx: AdminContext }) {
  return (
    <>
      <Back ctx={ctx} />
      <div className="ed-page-head">
        <h1 className="ed-page-title">{ctx.i18n.t("users.invite")}</h1>
      </div>
      <InviteForm apiPath={ctx.apiPath} usersHref={`${ctx.basePath}/benutzer`} roles={roleOptions(ctx)} />
    </>
  );
}

export async function UserPage({ ctx, user, id }: { ctx: AdminContext; user: AuthUser; id: string }) {
  const record = (await ctx.cms.auth.listUsers(user)).find((candidate) => candidate.id === id);
  if (!record) {
    notFound();
  }
  const events = await ctx.cms.auth.listLoginEvents(user, { userId: id, limit: 10 });
  const { t } = ctx.i18n;
  return (
    <>
      <Back ctx={ctx} />
      <div className="ed-page-head">
        <h1 className="ed-page-title">{record.name ?? record.email}</h1>
      </div>
      <p className="ed-page-meta">{t("users.meta", { email: record.email, role: roleLabel(ctx, record.role), state: record.totpEnabled ? t("users.twoFactorOn") : t("users.twoFactorOff") })}</p>
      <UserEditor
        apiPath={ctx.apiPath}
        usersHref={`${ctx.basePath}/benutzer`}
        user={{ id: record.id, email: record.email, name: record.name, role: record.role, pending: record.pending, disabled: record.disabledAt !== null }}
        roles={roleOptions(ctx)}
        self={record.id === user.id}
      />
      <section className="ed-section" aria-labelledby="ed-user-events">
        <h2 className="ed-section-heading" id="ed-user-events">
          {t("users.recentLogins")}
        </h2>
        <LoginEventsTable i18n={ctx.i18n} events={events} showEmail={false} />
      </section>
      <section className="ed-section" aria-labelledby="ed-user-privacy">
        <h2 className="ed-section-heading" id="ed-user-privacy">
          {t("users.privacyTitle")}
        </h2>
        <p className="ed-hint">{t("users.privacyText")}</p>
        <p>
          <a className="ed-button" href={`${ctx.apiPath}/users/${record.id}/export`} download={`personendaten-${record.id}.json`}>
            <Download className="ed-icon" aria-hidden />
            {t("users.exportData")}
          </a>
        </p>
        <p>
          <a className="ed-link" href={`${ctx.basePath}/aenderungen?person=${record.id}`}>
            {t("audit.title")}
          </a>
        </p>
      </section>
    </>
  );
}

function reasonLabel({ t }: AdminI18n, reason: string): string {
  const key = `reason.${reason}`;
  return isAdminMessageKey(key) ? t(key) : reason;
}

function device({ t }: AdminI18n, userAgent: string | null): string {
  if (!userAgent) {
    return "–";
  }
  const browser = /Firefox|Edg|Chrome|Safari/.exec(userAgent)?.[0]?.replace("Edg", "Edge") ?? "Browser";
  const system = /iPhone|iPad|Android|Mac OS X|Windows|Linux/.exec(userAgent)?.[0]?.replace("Mac OS X", "macOS") ?? "";
  return system ? t("events.deviceOn", { browser, system }) : browser;
}

export function LoginEventsTable({ i18n, events, showEmail }: { i18n: AdminI18n; events: LoginEvent[]; showEmail: boolean }) {
  const { t, formatDate } = i18n;
  if (events.length === 0) {
    return <p className="ed-hint">{t("events.none")}</p>;
  }
  return (
    <table className="ed-table">
      <caption className="ed-sr-only">{t("events.caption")}</caption>
      <thead>
        <tr>
          <th scope="col">{t("events.time")}</th>
          {showEmail ? <th scope="col">{t("common.email")}</th> : null}
          <th scope="col">{t("events.result")}</th>
          <th scope="col" className="ed-col-secondary">{t("events.address")}</th>
          <th scope="col" className="ed-col-tertiary">{t("events.device")}</th>
        </tr>
      </thead>
      <tbody>
        {events.map((event) => (
          <tr key={event.id}>
            <td>
              <time dateTime={event.createdAt.toISOString()}>{formatDate(event.createdAt, DATE_TIME)}</time>
            </td>
            {showEmail ? <td>{event.email}</td> : null}
            <td>
              <span className={`ed-status ed-status--${event.success ? "published" : "trash"}`}>
                {`${event.success ? t("events.success") : t("events.rejected")}: ${reasonLabel(i18n, event.reason)}`}
              </span>
            </td>
            <td className="ed-col-secondary">{event.ip ?? "–"}</td>
            <td className="ed-col-tertiary">{device(i18n, event.userAgent)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export async function LoginEventsPage({ ctx, user }: { ctx: AdminContext; user: AuthUser }) {
  const events = await ctx.cms.auth.listLoginEvents(user, { limit: 200 });
  return (
    <>
      <div className="ed-page-head">
        <h1 className="ed-page-title">{ctx.i18n.t("panel.loginLog")}</h1>
      </div>
      <p className="ed-page-meta">{ctx.i18n.t("events.intro")}</p>
      <LoginEventsTable i18n={ctx.i18n} events={events} showEmail />
    </>
  );
}
