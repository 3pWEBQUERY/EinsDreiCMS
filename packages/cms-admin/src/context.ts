import type { Cms, CollectionConfig, GlobalConfig } from "@einsdrei/cms";
import type { AdminI18n } from "./i18n.js";

export type AnyCms = Cms<readonly CollectionConfig[], readonly GlobalConfig[]>;

export interface AdminOptions {
  /** Pfad des Verwaltungsbereichs. Standard: /admin */
  basePath?: string;
  /** Pfad der REST-Schnittstelle. Standard: /api/v1 */
  apiPath?: string;
}

export interface AdminContext {
  cms: AnyCms;
  basePath: string;
  apiPath: string;
  siteName: string;
  /** Sprache der Verwaltung für diese Anfrage (Texte, Datum, Zahlen). */
  i18n: AdminI18n;
}
