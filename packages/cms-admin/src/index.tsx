/**
 * @einsdrei/cms-admin – Verwaltungsbereich für Next.js (App Router).
 *
 * Einbindung im Projekt:
 *   app/(admin)/layout.tsx                  →  <AdminDocument>{children}</AdminDocument>
 *   app/(admin)/admin/[[...path]]/page.tsx  →  export default admin.Page
 */
import { ADMIN_ROLE, PASSWORD_MIN_LENGTH, hasRole, type AuthUser, type CollectionApi, type Fields } from "@einsdrei/cms";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { InvitationForm } from "./client/InvitationForm.js";
import { LoginForm } from "./client/LoginForm.js";
import { ForgotPasswordForm, ResetPasswordForm } from "./client/PasswordForms.js";
import type { AdminContext, AdminOptions, AnyCms } from "./context.js";
import { readSession, safeNext } from "./server/session.js";
import { AccountPage } from "./views/AccountPage.js";
import { AuthCard } from "./views/AuthCard.js";
import { CollectionList, type Query } from "./views/CollectionList.js";
import { CollectionEntryPage, GlobalEntryPage } from "./views/EntryPage.js";
import { Shell, type PanelSection } from "./views/Shell.js";
import { InvitePage, LoginEventsPage, UserPage, UsersListPage } from "./views/UsersPages.js";
import { folderFromQuery, MediaDetailPage, MediaListPage, mediaSections } from "./views/MediaPages.js";

export type { AdminOptions } from "./context.js";

interface PageProps {
  params: Promise<{ path?: string[] }>;
  searchParams: Promise<Query>;
}

/** HTML-Gerüst des Verwaltungsbereichs (eigenes Root-Layout, getrennt von der öffentlichen Seite). */
export function AdminDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="de-CH">
      <body className="ed-body">{children}</body>
    </html>
  );
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createAdmin(cms: AnyCms, options: AdminOptions = {}) {
  const ctx: AdminContext = {
    cms,
    basePath: (options.basePath ?? "/admin").replace(/\/+$/, ""),
    apiPath: (options.apiPath ?? "/api/v1").replace(/\/+$/, ""),
    siteName: cms.auth.siteName,
  };
  const loginHref = `${ctx.basePath}/anmelden`;

  const canUseAdmin = (user: AuthUser) => cms.auth.roles[user.role]?.adminPanel === true;

  async function contentSections(user: AuthUser, current: { collection?: string; global?: string }): Promise<PanelSection[]> {
    const scoped = cms.as(user).collections as Record<string, CollectionApi<Fields>>;
    const permissions = cms.permissions(user);
    const collections = [];
    for (const collection of cms.config.collections) {
      const api = scoped[collection.slug];
      // Inhaltstypen ohne Leserecht erscheinen nicht.
      const count = api ? await api.count().catch(() => undefined) : undefined;
      if (count === undefined) {
        continue;
      }
      collections.push({
        href: `${ctx.basePath}/inhalte/${collection.slug}`,
        label: collection.labels?.plural ?? collection.slug,
        count,
        current: collection.slug === current.collection,
      });
    }
    const globals = cms.config.globals
      .filter((global) => permissions[global.slug]?.read === true)
      .map((global) => ({
        href: `${ctx.basePath}/einzeleintraege/${global.slug}`,
        label: global.label ?? global.slug,
        current: global.slug === current.global,
      }));
    const sections: PanelSection[] = [{ title: "Inhaltstypen", entries: collections }];
    if (globals.length > 0) {
      sections.push({ title: "Einzeleinträge", entries: globals });
    }
    return sections;
  }

  async function userSections(user: AuthUser, current: "list" | "events" | null): Promise<PanelSection[]> {
    const users = await cms.auth.listUsers(user);
    return [
      {
        title: "Benutzer",
        entries: [
          { href: `${ctx.basePath}/benutzer`, label: "Alle Benutzer", count: users.length, current: current === "list" },
          { href: `${ctx.basePath}/benutzer/protokoll`, label: "Anmeldeprotokoll", current: current === "events" },
        ],
      },
    ];
  }

  const accountSections: PanelSection[] = [
    {
      title: "Mein Konto",
      entries: [
        { href: "#ed-profile", label: "Profil", current: false },
        { href: "#ed-password", label: "Passwort", current: false },
        { href: "#ed-2fa", label: "Zwei-Faktor-Anmeldung", current: false },
        { href: "#ed-tokens", label: "Zugriffstoken", current: false },
      ],
    },
  ];

  function publicPage(section: string | undefined, rest: string[], query: Query, signedIn: boolean): ReactNode | undefined {
    if (rest.length > 0) {
      return undefined;
    }
    const token = typeof query.token === "string" ? query.token : "";
    const brokenLink = (
      <p className="ed-alert" role="alert">
        Der Link ist unvollständig. Bitte den Link aus der E-Mail vollständig öffnen.
      </p>
    );
    switch (section) {
      case "anmelden": {
        const next = safeNext(query.weiter, ctx.basePath);
        if (signedIn) {
          redirect(next);
        }
        return (
          <AuthCard siteName={ctx.siteName} title="Anmelden">
            <LoginForm apiPath={ctx.apiPath} next={next} />
            <a className="ed-link" href={`${ctx.basePath}/passwort-vergessen`}>
              Passwort vergessen?
            </a>
          </AuthCard>
        );
      }
      case "einladung":
        return (
          <AuthCard siteName={ctx.siteName} title="Einladung annehmen" text={token ? "Lege dein Passwort fest. Danach bist du angemeldet." : undefined}>
            {token ? <InvitationForm apiPath={ctx.apiPath} basePath={ctx.basePath} token={token} minLength={PASSWORD_MIN_LENGTH} /> : brokenLink}
          </AuthCard>
        );
      case "passwort-vergessen":
        return (
          <AuthCard siteName={ctx.siteName} title="Passwort vergessen" text="Gib deine E-Mail-Adresse ein. Du erhältst einen Link, um ein neues Passwort festzulegen.">
            <ForgotPasswordForm apiPath={ctx.apiPath} loginHref={loginHref} />
          </AuthCard>
        );
      case "passwort-zuruecksetzen":
        return (
          <AuthCard siteName={ctx.siteName} title="Neues Passwort festlegen">
            {token ? <ResetPasswordForm apiPath={ctx.apiPath} loginHref={loginHref} token={token} minLength={PASSWORD_MIN_LENGTH} /> : brokenLink}
          </AuthCard>
        );
      default:
        return undefined;
    }
  }

  async function Page({ params, searchParams }: PageProps) {
    const { path = [] } = await params;
    const query = await searchParams;
    const [section, ...rest] = path;
    const session = await readSession(cms);

    const open = publicPage(section, rest, query, session !== null);
    if (open !== undefined) {
      return open;
    }

    if (!session) {
      const current = [ctx.basePath, ...path].join("/");
      redirect(`${loginHref}?weiter=${encodeURIComponent(current)}`);
    }
    const user = session.user;
    if (!canUseAdmin(user)) {
      return (
        <AuthCard siteName={ctx.siteName} title="Kein Zugang" text="Dein Konto hat keinen Zugang zum Verwaltungsbereich.">
          <p className="ed-auth__text">Wende dich an eine Person mit der Rolle Administrator.</p>
        </AuthCard>
      );
    }

    // Inhalte
    if (!section || section === "inhalte") {
      const [slug, id] = rest;
      if (!slug) {
        const [firstEntry] = (await contentSections(user, {})).flatMap((item) => item.entries);
        if (firstEntry) {
          redirect(firstEntry.href);
        }
        return (
          <Shell ctx={ctx} user={user} area="content" panelTitle="Inhalte" sections={[]}>
            <h1 className="ed-page-title">Inhalte</h1>
            <p className="ed-auth__text">Es gibt keine Inhaltstypen, die du lesen darfst.</p>
          </Shell>
        );
      }
      const collection = cms.config.collections.find((candidate) => candidate.slug === slug);
      if (!collection || rest.length > 2 || (id !== undefined && id !== "neu" && !UUID.test(id))) {
        notFound();
      }
      const sections = await contentSections(user, { collection: collection.slug });
      if (!sections[0]?.entries.some((entry) => entry.current)) {
        notFound();
      }
      return (
        <Shell ctx={ctx} user={user} area="content" panelTitle="Inhalte" sections={sections}>
          {id === undefined ? (
            <CollectionList ctx={ctx} user={user} collection={collection} query={query} />
          ) : (
            <CollectionEntryPage ctx={ctx} user={user} collection={collection} id={id === "neu" ? null : id} query={query} />
          )}
        </Shell>
      );
    }

    if (section === "einzeleintraege" && rest.length === 1) {
      const global = cms.config.globals.find((candidate) => candidate.slug === rest[0]);
      if (!global) {
        notFound();
      }
      return (
        <Shell ctx={ctx} user={user} area="content" panelTitle="Inhalte" sections={await contentSections(user, { global: global.slug })}>
          <GlobalEntryPage ctx={ctx} user={user} global={global} query={query} />
        </Shell>
      );
    }

    // Mediathek
    if (section === "medien") {
      if (!cms.mediaPermissions(user).read || rest.length > 1 || (rest[0] !== undefined && !UUID.test(rest[0]))) {
        notFound();
      }
      const [mediaId] = rest;
      return (
        <Shell ctx={ctx} user={user} area="media" panelTitle="Medien" sections={await mediaSections(ctx, user, mediaId ? "" : folderFromQuery(query))}>
          {mediaId ? <MediaDetailPage ctx={ctx} user={user} id={mediaId} query={query} /> : <MediaListPage ctx={ctx} user={user} query={query} />}
        </Shell>
      );
    }

    // Benutzer (nur Administratoren)
    if (section === "benutzer") {
      if (user.role !== ADMIN_ROLE) {
        notFound();
      }
      const [sub] = rest;
      if (rest.length > 1 || (sub !== undefined && sub !== "einladen" && sub !== "protokoll" && !UUID.test(sub))) {
        notFound();
      }
      const current = sub === undefined || sub === "einladen" || UUID.test(sub) ? "list" : "events";
      return (
        <Shell ctx={ctx} user={user} area="users" panelTitle="Benutzer" sections={await userSections(user, current)}>
          {sub === undefined ? (
            <UsersListPage ctx={ctx} user={user} query={query} />
          ) : sub === "einladen" ? (
            <InvitePage ctx={ctx} />
          ) : sub === "protokoll" ? (
            <LoginEventsPage ctx={ctx} user={user} />
          ) : (
            <UserPage ctx={ctx} user={user} id={sub} />
          )}
        </Shell>
      );
    }

    if (section === "konto" && rest.length === 0) {
      return (
        <Shell ctx={ctx} user={user} area="account" panelTitle="Mein Konto" sections={accountSections}>
          <AccountPage ctx={ctx} user={user} />
        </Shell>
      );
    }

    notFound();
  }

  async function generateMetadata({ params }: Pick<PageProps, "params">): Promise<Metadata> {
    const { path = [] } = await params;
    const [section, slug, id] = path;
    const titles: Record<string, string> = {
      anmelden: "Anmelden",
      einladung: "Einladung annehmen",
      "passwort-vergessen": "Passwort vergessen",
      "passwort-zuruecksetzen": "Neues Passwort",
      benutzer: slug === "protokoll" ? "Anmeldeprotokoll" : slug === "einladen" ? "Person einladen" : "Benutzer",
      konto: "Mein Konto",
      medien: slug ? "Bild bearbeiten" : "Mediathek",
    };
    let title = titles[section ?? ""] ?? "Verwaltung";
    if (section === "inhalte" || section === undefined) {
      const collection = cms.config.collections.find((candidate) => candidate.slug === slug);
      if (collection) {
        title = id === "neu" ? `${collection.labels?.singular ?? "Eintrag"} anlegen` : id ? (collection.labels?.singular ?? "Eintrag") : (collection.labels?.plural ?? collection.slug);
      }
    } else if (section === "einzeleintraege") {
      const global = cms.config.globals.find((candidate) => candidate.slug === slug);
      title = global?.label ?? global?.slug ?? title;
    }
    return { title: `${title} – ${ctx.siteName}`, robots: { index: false, follow: false } };
  }

  return { Page, generateMetadata, hasRole };
}
