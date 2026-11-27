import type { AuthUser, LoginEvent, UserRecord } from "@einsdrei/cms";
import { ChevronLeft, UserPlus } from "lucide-react";
import { notFound } from "next/navigation";
import { InviteForm, UserEditor, type RoleOption } from "../client/UserForms.js";
import type { AdminContext } from "../context.js";
import type { Query } from "./CollectionList.js";

const DATE_TIME = new Intl.DateTimeFormat("de-CH", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Zurich" });

export function roleOptions(ctx: AdminContext): RoleOption[] {
  return Object.entries(ctx.cms.auth.roles).map(([key, role]) => ({ key, label: role.label }));
}

function roleLabel(ctx: AdminContext, role: string): string {
  return ctx.cms.auth.roles[role]?.label ?? role;
}

function accessState(user: UserRecord): { key: string; label: string } {
  if (user.pending) {
    return { key: "draft", label: "Eingeladen" };
  }
  if (user.disabledAt) {
    return { key: "trash", label: "Gesperrt" };
  }
  return { key: "published", label: "Aktiv" };
}

export async function UsersListPage({ ctx, user, query }: { ctx: AdminContext; user: AuthUser; query: Query }) {
  const users = await ctx.cms.auth.listUsers(user);
  const invited = typeof query.eingeladen === "string" ? query.eingeladen : undefined;
  const base = `${ctx.basePath}/benutzer`;
  return (
    <>
      <div className="ed-page-head">
        <h1 className="ed-page-title">Benutzer</h1>
        <a className="ed-button ed-button--primary ed-page-head__action" href={`${base}/einladen`}>
          <UserPlus className="ed-icon" aria-hidden />
          Person einladen
        </a>
      </div>
      <div role="status">{invited ? <p className="ed-alert ed-alert--success">{`Einladung an ${invited} gesendet.`}</p> : null}</div>
      <p className="ed-page-meta">{`${String(users.length)} ${users.length === 1 ? "Konto" : "Konten"}`}</p>
      <table className="ed-table">
        <caption className="ed-sr-only">Benutzer, alphabetisch</caption>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col" className="ed-col-tertiary">E-Mail</th>
            <th scope="col">Rolle</th>
            <th scope="col">Zugang</th>
            <th scope="col" className="ed-col-secondary">Zwei-Faktor</th>
            <th scope="col" className="ed-cell-number ed-col-secondary">Letzte Anmeldung</th>
          </tr>
        </thead>
        <tbody>
          {users.map((record) => {
            const state = accessState(record);
            return (
              <tr key={record.id}>
                <th scope="row" className="ed-cell-title">
                  <a className="ed-row-link" href={`${base}/${record.id}`}>
                    {record.name ?? record.email}
                    {record.id === user.id ? <span className="ed-label__suffix"> (du)</span> : null}
                  </a>
                </th>
                <td className="ed-col-tertiary">{record.email}</td>
                <td>{roleLabel(ctx, record.role)}</td>
                <td>
                  <span className={`ed-status ed-status--${state.key}`}>{state.label}</span>
                </td>
                <td className="ed-col-secondary">{record.totpEnabled ? "Ein" : "Aus"}</td>
                <td className="ed-cell-number ed-col-secondary">{record.lastLoginAt ? DATE_TIME.format(record.lastLoginAt) : "–"}</td>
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
      Benutzer
    </a>
  );
}

export function InvitePage({ ctx }: { ctx: AdminContext }) {
  return (
    <>
      <Back ctx={ctx} />
      <div className="ed-page-head">
        <h1 className="ed-page-title">Person einladen</h1>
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
  return (
    <>
      <Back ctx={ctx} />
      <div className="ed-page-head">
        <h1 className="ed-page-title">{record.name ?? record.email}</h1>
      </div>
      <p className="ed-page-meta">{`${record.email} · ${roleLabel(ctx, record.role)} · Zwei-Faktor ${record.totpEnabled ? "ein" : "aus"}`}</p>
      <UserEditor
        apiPath={ctx.apiPath}
        usersHref={`${ctx.basePath}/benutzer`}
        user={{ id: record.id, email: record.email, name: record.name, role: record.role, pending: record.pending, disabled: record.disabledAt !== null }}
        roles={roleOptions(ctx)}
        self={record.id === user.id}
      />
      <section className="ed-section" aria-labelledby="ed-user-events">
        <h2 className="ed-section-heading" id="ed-user-events">
          Letzte Anmeldungen
        </h2>
        <LoginEventsTable events={events} showEmail={false} />
      </section>
    </>
  );
}

const REASONS: Record<string, string> = {
  password: "Passwort",
  totp: "Passwort und Code",
  recovery_code: "Passwort und Wiederherstellungscode",
  invitation: "Einladung angenommen",
  password_reset: "Passwort zurückgesetzt",
  invalid_credentials: "Falsches Passwort oder unbekannte E-Mail",
  invalid_two_factor: "Falscher Code",
  disabled: "Konto gesperrt",
  rate_limited: "Zu viele Versuche, gesperrt",
};

function device(userAgent: string | null): string {
  if (!userAgent) {
    return "–";
  }
  const browser = /Firefox|Edg|Chrome|Safari/.exec(userAgent)?.[0]?.replace("Edg", "Edge") ?? "Browser";
  const system = /iPhone|iPad|Android|Mac OS X|Windows|Linux/.exec(userAgent)?.[0]?.replace("Mac OS X", "macOS") ?? "";
  return system ? `${browser} auf ${system}` : browser;
}

export function LoginEventsTable({ events, showEmail }: { events: LoginEvent[]; showEmail: boolean }) {
  if (events.length === 0) {
    return <p className="ed-hint">Noch keine Anmeldungen.</p>;
  }
  return (
    <table className="ed-table">
      <caption className="ed-sr-only">Anmeldungen, neueste zuerst</caption>
      <thead>
        <tr>
          <th scope="col">Zeitpunkt</th>
          {showEmail ? <th scope="col">E-Mail</th> : null}
          <th scope="col">Ergebnis</th>
          <th scope="col" className="ed-col-secondary">Adresse</th>
          <th scope="col" className="ed-col-tertiary">Gerät</th>
        </tr>
      </thead>
      <tbody>
        {events.map((event) => (
          <tr key={event.id}>
            <td>
              <time dateTime={event.createdAt.toISOString()}>{DATE_TIME.format(event.createdAt)}</time>
            </td>
            {showEmail ? <td>{event.email}</td> : null}
            <td>
              <span className={`ed-status ed-status--${event.success ? "published" : "trash"}`}>
                {`${event.success ? "Erfolgreich" : "Abgelehnt"}: ${REASONS[event.reason] ?? event.reason}`}
              </span>
            </td>
            <td className="ed-col-secondary">{event.ip ?? "–"}</td>
            <td className="ed-col-tertiary">{device(event.userAgent)}</td>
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
        <h1 className="ed-page-title">Anmeldeprotokoll</h1>
      </div>
      <p className="ed-page-meta">Die letzten 200 Anmeldeversuche, neueste zuerst.</p>
      <LoginEventsTable events={events} showEmail />
    </>
  );
}
