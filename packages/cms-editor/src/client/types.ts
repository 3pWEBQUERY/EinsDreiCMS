import type { ClientEntitySchema, EntityPermissions } from "@einsdrei/cms";
import type { ReactNode } from "react";

export interface EditorTool {
  id: string;
  label: string;
  panel: ReactNode;
}

export interface EditorProps {
  schema: Record<string, ClientEntitySchema>;
  permissions: Record<string, EntityPermissions>;
  canUpload: boolean;
  apiPath: string;
  adminPath: string;
  user: { name: string; email: string };
  tools: EditorTool[];
  /** Sprache der Seite, die bearbeitet wird (Inhalte werden in dieser Sprache gespeichert). */
  locale?: { code: string; label: string } | undefined;
  /** Sprache der Oberfläche (Leiste, Dialoge, Meldungen) der angemeldeten Person. */
  uiLocale: "de" | "en";
}
