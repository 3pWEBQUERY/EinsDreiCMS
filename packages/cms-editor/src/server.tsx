import {
  clientSchema,
  uiLocaleFromHeader,
  SESSION_COOKIE,
  type AuthUser,
  type Cms,
  type CollectionConfig,
  type GlobalConfig,
} from "@einsdrei/cms";
import { cookies, headers } from "next/headers";
import type { ReactNode } from "react";
import { EditorLoader } from "./client/EditorLoader.js";
import type { EditorTool } from "./client/types.js";

type AnyCms = Cms<readonly CollectionConfig[], readonly GlobalConfig[]>;

/**
 * Angemeldete Person mit Zugang zum Verwaltungsbereich – nur sie erhält Markierungen und Editor.
 * Besucher (ohne oder mit ungültiger Sitzung) erhalten `null`.
 */
export async function getEditorUser(cms: AnyCms): Promise<AuthUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) {
    return null;
  }
  const session = await cms.auth.authenticateSession(token);
  if (!session || cms.auth.roles[session.user.role]?.adminPanel !== true) {
    return null;
  }
  return session.user;
}

export interface EditorMountProps {
  cms: AnyCms;
  user: AuthUser;
  /** REST-Schnittstelle. Standard: /api/v1 */
  apiPath?: string;
  /** Verwaltungsbereich. Standard: /admin */
  adminPath?: string;
  /** Zusätzliche Werkzeuge des Projekts (Client-Komponenten), z. B. ein Wochenplan. */
  tools?: { id: string; label: string; panel: ReactNode }[];
  /** Sprache der Seite (Code aus der Konfiguration); Änderungen werden in dieser Sprache gespeichert. */
  locale?: string;
}

/**
 * Bindet den Live-Editor ein. Nur für Bearbeitende rendern: Der Editor-Code wird erst im Browser
 * nachgeladen, Besucher erhalten weder Code noch Stile.
 */
export async function EditorMount({ cms, user, apiPath = "/api/v1", adminPath = "/admin", tools = [], locale }: EditorMountProps) {
  // Eigene Inhaltstypen aus der Verwaltung gehören ins Schema des Editors.
  await cms.ready();
  // Oberfläche in der Sprache der Person (Einstellung im Konto, sonst Browser).
  const uiLocale = user.uiLocale ?? uiLocaleFromHeader((await headers()).get("accept-language"));
  const option = locale ? cms.config.localization?.locales.find((candidate) => candidate.code === locale) : undefined;
  const permissions = cms.permissions(user);
  const media = cms.mediaPermissions(user);
  const toolList: EditorTool[] = tools.map((tool) => ({ id: tool.id, label: tool.label, panel: tool.panel }));
  return (
    <EditorLoader
      schema={clientSchema(cms.config, uiLocale)}
      uiLocale={uiLocale}
      permissions={permissions}
      canUpload={media.create}
      apiPath={apiPath.replace(/\/+$/, "")}
      adminPath={adminPath.replace(/\/+$/, "")}
      user={{ name: user.name ?? user.email, email: user.email }}
      tools={toolList}
      locale={option ? { code: option.code, label: option.label } : undefined}
    />
  );
}
