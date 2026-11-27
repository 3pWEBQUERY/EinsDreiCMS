/**
 * @einsdrei/cms-admin – Verwaltungsbereich für Next.js (App Router).
 *
 * Einbindung im Projekt:
 *   app/(admin)/admin/[[...path]]/page.tsx  →  export default admin.Page
 *   app/(admin)/layout.tsx                  →  <AdminDocument>{children}</AdminDocument>
 */
import { PASSWORD_MIN_LENGTH, hasRole, type AuthUser, type CollectionApi, type Fields } from "@einsdrei/cms";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { InvitationForm } from "./client/InvitationForm.js";
import { LoginForm } from "./client/LoginForm.js";
import type { AdminContext, AdminOptions, AnyCms } from "./context.js";
import { readSession, safeNext } from "./server/session.js";
import { AuthCard } from "./views/AuthCard.js";
import { CollectionList, type Query } from "./views/CollectionList.js";
import { Shell, type PanelSection } from "./views/Shell.js";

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

export function createAdmin(cms: AnyCms, options: AdminOptions = {}) {
  const ctx: AdminContext = {
    cms,
    basePath: (options.basePath ?? "/admin").replace(/\/+$/, ""),
    apiPath: (options.apiPath ?? "/api/v1").replace(/\/+$/, ""),
    siteName: cms.auth.siteName,
  };

  const canUseAdmin = (user: AuthUser) => cms.auth.roles[user.role]?.adminPanel === true;

  async function contentSections(user: AuthUser, currentSlug: string | undefined): Promise<PanelSection[]> {
    const scoped = cms.as(user).collections as Record<string, CollectionApi<Fields>>;
    const entries = [];
    for (const collection of cms.config.collections) {
      const api = scoped[collection.slug];
      if (!api) {
        continue;
      }
      // Inhaltstypen ohne Leserecht erscheinen nicht.
      const count = await api.count().catch(() => undefined);
      if (count === undefined) {
        continue;
      }
      entries.push({
        href: `${ctx.basePath}/inhalte/${collection.slug}`,
        label: collection.labels?.plural ?? collection.slug,
        count,
        current: collection.slug === currentSlug,
      });
    }
    return [{ title: "Inhaltstypen", entries }];
  }

  async function Page({ params, searchParams }: PageProps) {
    const { path = [] } = await params;
    const query = await searchParams;
    const [section, ...rest] = path;
    const session = await readSession(cms);

    if (section === "anmelden" && rest.length === 0) {
      const next = safeNext(query.weiter, ctx.basePath);
      if (session) {
        redirect(next);
      }
      return (
        <AuthCard siteName={ctx.siteName} title="Anmelden">
          <LoginForm apiPath={ctx.apiPath} next={next} />
        </AuthCard>
      );
    }

    if (section === "einladung" && rest.length === 0) {
      const token = typeof query.token === "string" ? query.token : "";
      return (
        <AuthCard
          siteName={ctx.siteName}
          title="Einladung annehmen"
          text={token ? "Lege dein Passwort fest. Danach bist du angemeldet." : undefined}
        >
          {token ? (
            <InvitationForm apiPath={ctx.apiPath} basePath={ctx.basePath} token={token} minLength={PASSWORD_MIN_LENGTH} />
          ) : (
            <p className="ed-alert" role="alert">
              Der Link ist unvollständig. Bitte den Link aus der Einladungs-E-Mail vollständig öffnen.
            </p>
          )}
        </AuthCard>
      );
    }

    if (!session) {
      const current = [ctx.basePath, ...path].join("/");
      redirect(`${ctx.basePath}/anmelden?weiter=${encodeURIComponent(current)}`);
    }
    const user = session.user;
    if (!canUseAdmin(user)) {
      return (
        <AuthCard siteName={ctx.siteName} title="Kein Zugang" text="Dein Konto hat keinen Zugang zum Verwaltungsbereich.">
          <p className="ed-auth__text">Wende dich an eine Person mit der Rolle Administrator.</p>
        </AuthCard>
      );
    }

    if (!section || (section === "inhalte" && rest.length === 0)) {
      const [firstEntry] = (await contentSections(user, undefined))[0]?.entries ?? [];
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

    if (section === "inhalte" && rest.length === 1) {
      const collection = cms.config.collections.find((candidate) => candidate.slug === rest[0]);
      if (!collection) {
        notFound();
      }
      const sections = await contentSections(user, collection.slug);
      if (!sections[0]?.entries.some((entry) => entry.current)) {
        notFound();
      }
      return (
        <Shell ctx={ctx} user={user} area="content" panelTitle="Inhalte" sections={sections}>
          <CollectionList ctx={ctx} user={user} collection={collection} query={query} />
        </Shell>
      );
    }

    notFound();
  }

  async function generateMetadata({ params }: Pick<PageProps, "params">): Promise<Metadata> {
    const { path = [] } = await params;
    const [section, slug] = path;
    const titles: Record<string, string> = { anmelden: "Anmelden", einladung: "Einladung annehmen" };
    const collection = section === "inhalte" ? cms.config.collections.find((candidate) => candidate.slug === slug) : undefined;
    const title = collection ? (collection.labels?.plural ?? collection.slug) : (titles[section ?? ""] ?? "Verwaltung");
    return { title: `${title} – ${ctx.siteName}`, robots: { index: false, follow: false } };
  }

  return { Page, generateMetadata, hasRole };
}
