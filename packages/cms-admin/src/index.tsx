/**
 * @einsdrei/cms-admin – Verwaltungsbereich für Next.js (App Router).
 *
 * Einbindung im Projekt:
 *   app/(admin)/layout.tsx                  →  <AdminDocument>{children}</AdminDocument>
 *   app/(admin)/admin/[[...path]]/page.tsx  →  export default admin.Page
 */
import { ADMIN_ROLE, PASSWORD_MIN_LENGTH, SITE_SETTINGS, hasRole, localizedText, type AuthUser, type CollectionApi, type Fields } from "@einsdrei/cms";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AdminI18nProvider } from "./client/i18n.js";
import { InvitationForm } from "./client/InvitationForm.js";
import { LoginForm } from "./client/LoginForm.js";
import { ForgotPasswordForm, ResetPasswordForm } from "./client/PasswordForms.js";
import type { AdminContext, AdminOptions, AnyCms } from "./context.js";
import { adminI18n } from "./i18n.js";
import { browserLocale, registerAdminCms, requestLocale } from "./server/locale.js";
import { readSession, safeNext } from "./server/session.js";
import { AccountPage } from "./views/AccountPage.js";
import { AuthCard } from "./views/AuthCard.js";
import { CollectionList, type Query } from "./views/CollectionList.js";
import { CollectionEntryPage, GlobalEntryPage } from "./views/EntryPage.js";
import { Shell, type PanelSection } from "./views/Shell.js";
import { AuditPage, auditAreas } from "./views/AuditPage.js";
import { InvitePage, LoginEventsPage, UserPage, UsersListPage } from "./views/UsersPages.js";
import { folderFromQuery, MediaDetailPage, MediaListPage, mediaSections } from "./views/MediaPages.js";
import { SchemaEditPage, SchemaListPage, SchemaLogPage, schemaSections } from "./views/SchemaPages.js";

export type { AdminOptions } from "./context.js";

interface PageProps {
  params: Promise<{ path?: string[] }>;
  searchParams: Promise<Query>;
}

/**
 * HTML-Gerüst des Verwaltungsbereichs (eigenes Root-Layout, getrennt von der öffentlichen Seite).
 * `lang` folgt der Sprache der Verwaltung: gewählte Sprache der angemeldeten Person, sonst Browser.
 * Ohne `cms` gilt das CMS, das `createAdmin` angemeldet hat.
 */
export async function AdminDocument({ children, cms }: { children: ReactNode; cms?: AnyCms }) {
  const { htmlLang } = adminI18n(await requestLocale(cms));
  return (
    <html lang={htmlLang}>
      <body className="ed-body">{children}</body>
    </html>
  );
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createAdmin(cms: AnyCms, options: AdminOptions = {}) {
  registerAdminCms(cms);
  const base = {
    cms,
    basePath: (options.basePath ?? "/admin").replace(/\/+$/, ""),
    apiPath: (options.apiPath ?? "/api/v1").replace(/\/+$/, ""),
    siteName: cms.auth.siteName,
  };
  const loginHref = `${base.basePath}/anmelden`;

  const canUseAdmin = (user: AuthUser) => cms.auth.roles[user.role]?.adminPanel === true;

  async function contentSections(ctx: AdminContext, user: AuthUser, current: { collection?: string; global?: string }): Promise<PanelSection[]> {
    const { t, locale } = ctx.i18n;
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
        label: localizedText(collection.labels?.plural, locale) ?? collection.slug,
        count,
        current: collection.slug === current.collection,
      });
    }
    const globals = cms.config.globals
      // Die Einstellungen der Website haben einen eigenen Bereich.
      .filter((global) => global.slug !== SITE_SETTINGS && permissions[global.slug]?.read === true)
      .map((global) => ({
        href: `${ctx.basePath}/einzeleintraege/${global.slug}`,
        label: localizedText(global.label, locale) ?? global.slug,
        current: global.slug === current.global,
      }));
    const sections: PanelSection[] = [{ title: t("panel.contentTypes"), entries: collections }];
    if (globals.length > 0) {
      sections.push({ title: t("panel.globals"), entries: globals });
    }
    return sections;
  }

  async function userSections(ctx: AdminContext, user: AuthUser, current: "list" | "events" | null): Promise<PanelSection[]> {
    const { t } = ctx.i18n;
    const users = await cms.auth.listUsers(user);
    return [
      {
        title: t("shell.users"),
        entries: [
          { href: `${ctx.basePath}/benutzer`, label: t("panel.allUsers"), count: users.length, current: current === "list" },
          { href: `${ctx.basePath}/benutzer/protokoll`, label: t("panel.loginLog"), current: current === "events" },
        ],
      },
    ];
  }

  function accountSections(ctx: AdminContext): PanelSection[] {
    const { t } = ctx.i18n;
    return [
      {
        title: t("shell.account"),
        entries: [
          { href: "#ed-profile", label: t("panel.profile"), current: false },
          { href: "#ed-language", label: t("language.title"), current: false },
          { href: "#ed-password", label: t("panel.password"), current: false },
          { href: "#ed-2fa", label: t("panel.twoFactor"), current: false },
          { href: "#ed-tokens", label: t("panel.tokens"), current: false },
        ],
      },
    ];
  }

  function publicPage(ctx: AdminContext, section: string | undefined, rest: string[], query: Query, signedIn: boolean): ReactNode | undefined {
    if (rest.length > 0) {
      return undefined;
    }
    const { t } = ctx.i18n;
    const token = typeof query.token === "string" ? query.token : "";
    const brokenLink = (
      <p className="ed-alert" role="alert">
        {t("auth.brokenLink")}
      </p>
    );
    switch (section) {
      case "anmelden": {
        const next = safeNext(query.weiter, ctx.basePath);
        if (signedIn) {
          redirect(next);
        }
        return (
          <AuthCard siteName={ctx.siteName} title={t("auth.loginTitle")}>
            <LoginForm apiPath={ctx.apiPath} next={next} />
            <a className="ed-link" href={`${ctx.basePath}/passwort-vergessen`}>
              {t("auth.forgotLink")}
            </a>
          </AuthCard>
        );
      }
      case "einladung":
        return (
          <AuthCard siteName={ctx.siteName} title={t("auth.invitationTitle")} text={token ? t("auth.invitationText") : undefined}>
            {token ? <InvitationForm apiPath={ctx.apiPath} basePath={ctx.basePath} token={token} minLength={PASSWORD_MIN_LENGTH} /> : brokenLink}
          </AuthCard>
        );
      case "passwort-vergessen":
        return (
          <AuthCard siteName={ctx.siteName} title={t("auth.forgotTitle")} text={t("auth.forgotText")}>
            <ForgotPasswordForm apiPath={ctx.apiPath} loginHref={loginHref} />
          </AuthCard>
        );
      case "passwort-zuruecksetzen":
        return (
          <AuthCard siteName={ctx.siteName} title={t("auth.resetTitle")}>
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
    // Eigene Inhaltstypen: aktuellen Stand laden (auch Änderungen aus anderen Prozessen).
    await cms.ready();
    const session = await readSession(cms);
    // Angemeldet: gewählte Sprache, sonst (und vor der Anmeldung) die des Browsers.
    const locale = session?.user.uiLocale ?? (await browserLocale());
    const ctx: AdminContext = { ...base, i18n: adminI18n(locale) };
    return (
      <AdminI18nProvider locale={locale} documentLang>
        {await render(ctx, path, query, session?.user ?? null)}
      </AdminI18nProvider>
    );
  }

  async function render(ctx: AdminContext, path: string[], query: Query, signedInUser: AuthUser | null): Promise<ReactNode> {
    const { t } = ctx.i18n;
    const [section, ...rest] = path;

    const open = publicPage(ctx, section, rest, query, signedInUser !== null);
    if (open !== undefined) {
      return open;
    }

    if (!signedInUser) {
      const current = [ctx.basePath, ...path].join("/");
      redirect(`${loginHref}?weiter=${encodeURIComponent(current)}`);
    }
    const user = signedInUser;
    if (!canUseAdmin(user)) {
      return (
        <AuthCard siteName={ctx.siteName} title={t("auth.noAccessTitle")} text={t("auth.noAccessText")}>
          <p className="ed-auth__text">{t("auth.noAccessContact")}</p>
        </AuthCard>
      );
    }

    // Inhalte
    if (!section || section === "inhalte") {
      const [slug, id] = rest;
      if (!slug) {
        const [firstEntry] = (await contentSections(ctx, user, {})).flatMap((item) => item.entries);
        if (firstEntry) {
          redirect(firstEntry.href);
        }
        return (
          <Shell ctx={ctx} user={user} area="content" panelTitle={t("shell.content")} sections={[]}>
            <h1 className="ed-page-title">{t("shell.content")}</h1>
            <p className="ed-auth__text">{t("content.none")}</p>
          </Shell>
        );
      }
      const collection = cms.config.collections.find((candidate) => candidate.slug === slug);
      if (!collection || rest.length > 2 || (id !== undefined && id !== "neu" && !UUID.test(id))) {
        notFound();
      }
      const sections = await contentSections(ctx, user, { collection: collection.slug });
      if (!sections[0]?.entries.some((entry) => entry.current)) {
        notFound();
      }
      return (
        <Shell ctx={ctx} user={user} area="content" panelTitle={t("shell.content")} sections={sections}>
          {id === undefined ? (
            <CollectionList ctx={ctx} user={user} collection={collection} query={query} />
          ) : (
            <CollectionEntryPage ctx={ctx} user={user} collection={collection} id={id === "neu" ? null : id} query={query} />
          )}
        </Shell>
      );
    }

    if (section === "einzeleintraege" && rest[0] === SITE_SETTINGS) {
      redirect(`${ctx.basePath}/einstellungen`);
    }
    if (section === "einzeleintraege" && rest.length === 1) {
      const global = cms.config.globals.find((candidate) => candidate.slug === rest[0]);
      if (!global) {
        notFound();
      }
      return (
        <Shell ctx={ctx} user={user} area="content" panelTitle={t("shell.content")} sections={await contentSections(ctx, user, { global: global.slug })}>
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
        <Shell ctx={ctx} user={user} area="media" panelTitle={t("shell.media")} sections={await mediaSections(ctx, user, mediaId ? "" : folderFromQuery(query))}>
          {mediaId ? <MediaDetailPage ctx={ctx} user={user} id={mediaId} query={query} /> : <MediaListPage ctx={ctx} user={user} query={query} />}
        </Shell>
      );
    }

    // Einstellungen der Website (nur Administratoren): Marke, Suchmaschinen, Social-Links, Farben
    if (section === "einstellungen") {
      const settings = cms.config.globals.find((candidate) => candidate.slug === SITE_SETTINGS);
      if (!settings || rest.length > 0 || cms.permissions(user)[SITE_SETTINGS]?.update !== true) {
        notFound();
      }
      const anchors = Object.entries(settings.fields).map(([name, definition]) => ({
        href: `#ed-field-${name}`,
        label: localizedText(definition.label, ctx.i18n.locale) ?? name,
        current: false,
      }));
      return (
        <Shell ctx={ctx} user={user} area="settings" panelTitle={t("settings.title")} sections={[{ title: t("settings.title"), entries: anchors }]}>
          <GlobalEntryPage ctx={ctx} user={user} global={settings} query={query} href={`${ctx.basePath}/einstellungen`} intro={t("settings.intro")} />
        </Shell>
      );
    }

    // Inhaltsmodell: eigene Inhaltstypen und Einzeleinträge (nur Administratoren)
    if (section === "inhaltsmodell") {
      if (!cms.schema.canManage(user) || rest.length > 2) {
        notFound();
      }
      const [sub, extra] = rest;
      const SLUG = /^[a-z][a-z0-9-]*$/;
      if (sub !== undefined && sub !== "neu" && sub !== "protokoll" && !SLUG.test(sub)) {
        notFound();
      }
      if (extra !== undefined && (extra !== "protokoll" || sub === "neu" || sub === "protokoll")) {
        notFound();
      }
      const current = sub === undefined ? "" : sub === "neu" ? null : sub;
      let page: ReactNode;
      if (sub === undefined) {
        page = <SchemaListPage ctx={ctx} user={user} query={query} />;
      } else if (sub === "protokoll") {
        page = <SchemaLogPage ctx={ctx} user={user} slug={null} />;
      } else if (extra === "protokoll") {
        page = <SchemaLogPage ctx={ctx} user={user} slug={sub} />;
      } else {
        page = <SchemaEditPage ctx={ctx} user={user} slug={sub === "neu" ? null : sub} query={query} />;
      }
      return (
        <Shell ctx={ctx} user={user} area="schema" panelTitle={t("schema.title")} sections={await schemaSections(ctx, user, current)}>
          {page}
        </Shell>
      );
    }

    // Änderungsprotokoll (nur Administratoren)
    if (section === "aenderungen") {
      if (user.role !== ADMIN_ROLE || rest.length > 0) {
        notFound();
      }
      const current = Array.isArray(query.bereich) ? query.bereich[0] : query.bereich;
      const entries = [
        { href: `${ctx.basePath}/aenderungen`, label: t("audit.all"), current: !current },
        ...auditAreas(ctx).map((item) => ({ href: `${ctx.basePath}/aenderungen?bereich=${encodeURIComponent(item.slug)}`, label: item.label, current: current === item.slug })),
      ];
      return (
        <Shell ctx={ctx} user={user} area="audit" panelTitle={t("audit.title")} sections={[{ title: t("audit.area"), entries }]}>
          <AuditPage ctx={ctx} user={user} query={query} />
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
        <Shell ctx={ctx} user={user} area="users" panelTitle={t("shell.users")} sections={await userSections(ctx, user, current)}>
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
        <Shell ctx={ctx} user={user} area="account" panelTitle={t("shell.account")} sections={accountSections(ctx)}>
          <AccountPage ctx={ctx} user={user} />
        </Shell>
      );
    }

    notFound();
  }

  async function generateMetadata({ params }: Pick<PageProps, "params">): Promise<Metadata> {
    const { path = [] } = await params;
    await cms.ready();
    const [section, slug, id] = path;
    const locale = await requestLocale(cms);
    const { t } = adminI18n(locale);
    const titles: Record<string, string> = {
      anmelden: t("auth.loginTitle"),
      einladung: t("auth.invitationTitle"),
      "passwort-vergessen": t("auth.forgotTitle"),
      "passwort-zuruecksetzen": t("meta.newPassword"),
      benutzer: slug === "protokoll" ? t("panel.loginLog") : slug === "einladen" ? t("users.invite") : t("shell.users"),
      konto: t("shell.account"),
      medien: slug ? t("meta.editImage") : t("media.library"),
      einstellungen: t("settings.title"),
      aenderungen: t("audit.title"),
      inhaltsmodell: slug === "neu" ? t("schema.newType") : slug === "protokoll" || id === "protokoll" ? t("schema.log") : t("schema.title"),
    };
    let title = titles[section ?? ""] ?? t("meta.admin");
    if (section === "inhalte" || section === undefined) {
      const collection = cms.config.collections.find((candidate) => candidate.slug === slug);
      if (collection) {
        const singular = localizedText(collection.labels?.singular, locale) ?? t("common.entry");
        title = id === "neu" ? t("common.create", { noun: singular }) : id ? singular : (localizedText(collection.labels?.plural, locale) ?? collection.slug);
      }
    } else if (section === "einzeleintraege") {
      const global = cms.config.globals.find((candidate) => candidate.slug === slug);
      title = localizedText(global?.label, locale) ?? global?.slug ?? title;
    }
    return { title: `${title} – ${base.siteName}`, robots: { index: false, follow: false } };
  }

  return { Page, generateMetadata, hasRole };
}
