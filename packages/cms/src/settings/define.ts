/**
 * Einstellungen der Website: ein Einzeleintrag, den der Kern jedem Projekt mitgibt (Marke, Suchmaschinen,
 * Social-Links, Akzentfarben). Nur Administratoren ändern ihn; die Website liest ihn wie jeden Einzeleintrag
 * und wendet ihn sofort an (Logo, Favicon, Titel, Beschreibung, Vorschaubild, Farben).
 */
import { ADMIN_ROLE, hasRole } from "../auth/access.js";
import type { GlobalConfig } from "../config/define.js";
import type { Fields } from "../config/fields.js";
import type { FieldIssue } from "../errors.js";
import type { MediaRef } from "../media/types.js";

/** Slug des Einzeleintrags (reserviert). */
export const SITE_SETTINGS = "site-settings";

/** Farben eines Designs, gegen die eine Akzentfarbe geprüft wird. */
export interface ThemeColors {
  /** Flächen, auf denen die Akzentfarbe als Text oder Linie steht (z. B. Hintergrund und Karten). */
  readonly surfaces: readonly string[];
  /** Schriftfarbe auf der Akzentfarbe (z. B. auf Schaltflächen). */
  readonly onAccent: string;
}

export interface SiteSettingsConfig {
  /**
   * Akzentfarben für helles und dunkles Design. Ohne Angabe gibt es keine Farbeinstellung. Der Kern prüft
   * jede gewählte Farbe auf WCAG-AA-Kontrast (4.5:1) gegen die Flächen und gegen die Schrift darauf.
   */
  readonly colors?: { readonly light: ThemeColors; readonly dark: ThemeColors };
}

export const SOCIAL_NETWORKS = ["instagram", "facebook", "tiktok", "x", "youtube", "linkedin", "whatsapp", "telegram", "other"] as const;
export type SocialNetwork = (typeof SOCIAL_NETWORKS)[number];

const NETWORK_LABELS: Record<SocialNetwork, { de: string; en: string }> = {
  instagram: { de: "Instagram", en: "Instagram" },
  facebook: { de: "Facebook", en: "Facebook" },
  tiktok: { de: "TikTok", en: "TikTok" },
  x: { de: "X (Twitter)", en: "X (Twitter)" },
  youtube: { de: "YouTube", en: "YouTube" },
  linkedin: { de: "LinkedIn", en: "LinkedIn" },
  whatsapp: { de: "WhatsApp", en: "WhatsApp" },
  telegram: { de: "Telegram", en: "Telegram" },
  other: { de: "Andere", en: "Other" },
};

/** Name eines Netzwerks für Besucher (Linktext). */
export function socialNetworkLabel(network: string): string {
  return (SOCIAL_NETWORKS as readonly string[]).includes(network) ? NETWORK_LABELS[network as SocialNetwork].de : network;
}

const HEX = /^#[0-9a-fA-F]{6}$/;

function luminance(hex: string): number {
  const channel = (index: number) => {
    const value = Number.parseInt(hex.slice(index, index + 2), 16) / 255;
    return value <= 0.039_28 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** Kontrastverhältnis zweier Farben (#rrggbb) nach WCAG 2.2, z. B. 4.5. */
export function contrastRatio(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

const MIN_CONTRAST = 4.5;

function checkAccent(value: unknown, theme: ThemeColors, path: string): FieldIssue[] {
  if (value === null || value === undefined || value === "") {
    return [];
  }
  if (typeof value !== "string" || !HEX.test(value)) {
    return [{ path, message: "Farbe als Hex-Wert mit sechs Stellen, z. B. #9e1b45" }];
  }
  const issues: FieldIssue[] = [];
  const worst = Math.min(...theme.surfaces.map((surface) => contrastRatio(value, surface)));
  if (worst < MIN_CONTRAST) {
    issues.push({ path, message: `Zu wenig Kontrast zum Hintergrund: ${worst.toFixed(1)}:1, nötig sind 4.5:1` });
  }
  const onAccent = contrastRatio(value, theme.onAccent);
  if (onAccent < MIN_CONTRAST) {
    issues.push({ path, message: `Zu wenig Kontrast zur Schrift auf der Farbe: ${onAccent.toFixed(1)}:1, nötig sind 4.5:1` });
  }
  return issues;
}

/** Einzeleintrag «Einstellungen» für `defineConfig` (der Kern fügt ihn selbst hinzu). */
export function siteSettingsGlobal(options: SiteSettingsConfig, localized: boolean): GlobalConfig {
  const fields: Record<string, Fields[string]> = {
    brand: {
      type: "group",
      label: { de: "Marke", en: "Brand" },
      fields: {
        siteName: { type: "text", label: { de: "Name der Website", en: "Website name" }, maxLength: 80 },
        logoLight: { type: "image", label: { de: "Logo für helles Design (PNG oder WebP, transparent)", en: "Logo for light design (PNG or WebP, transparent)" } },
        logoDark: { type: "image", label: { de: "Logo für dunkles Design (ohne Angabe: wie hell)", en: "Logo for dark design (if empty: same as light)" } },
        favicon: { type: "image", label: { de: "Favicon und App-Symbol (quadratisch, mindestens 180 × 180 px)", en: "Favicon and app icon (square, at least 180 × 180 px)" } },
      },
    },
    seo: {
      type: "group",
      label: { de: "Suchmaschinen und Teilen", en: "Search engines and sharing" },
      fields: {
        titleSuffix: { type: "text", label: { de: "Zusatz im Titel jeder Seite (z. B. «Lollis Zürich»)", en: "Suffix in every page title (e.g. «Lollis Zurich»)" }, maxLength: 60 },
        description: {
          type: "text",
          ...(localized ? { localized: true } : {}),
          label: { de: "Standard-Beschreibung (wenn eine Seite keine eigene hat)", en: "Default description (if a page has none)" },
          maxLength: 170,
        },
        shareImage: { type: "image", label: { de: "Vorschaubild beim Teilen (1200 × 630 px)", en: "Preview image when sharing (1200 × 630 px)" } },
        noIndex: { type: "checkbox", label: { de: "Website für Suchmaschinen sperren (z. B. vor dem Start)", en: "Hide the website from search engines (e.g. before launch)" } },
      },
    },
    social: {
      type: "list",
      label: { de: "Social-Media-Links", en: "Social media links" },
      maxRows: 12,
      fields: {
        network: {
          type: "select",
          label: { de: "Netzwerk", en: "Network" },
          required: true,
          options: SOCIAL_NETWORKS.map((network) => ({ value: network, label: NETWORK_LABELS[network] })),
        },
        url: { type: "text", label: { de: "Adresse (https://…)", en: "Address (https://…)" }, required: true, maxLength: 300 },
        label: { type: "text", label: { de: "Linktext (bei «Andere»)", en: "Link text (for «Other»)" }, maxLength: 60 },
      },
    },
  };
  if (options.colors) {
    fields.colors = {
      type: "group",
      label: { de: "Farben", en: "Colours" },
      fields: {
        accentLight: { type: "text", label: { de: "Akzentfarbe helles Design (Hex, z. B. #9e1b45)", en: "Accent colour light design (hex, e.g. #9e1b45)" }, maxLength: 7 },
        accentDark: { type: "text", label: { de: "Akzentfarbe dunkles Design (Hex, z. B. #e0527a)", en: "Accent colour dark design (hex, e.g. #e0527a)" }, maxLength: 7 },
      },
    };
  }
  const colors = options.colors;
  return {
    kind: "global",
    slug: SITE_SETTINGS,
    label: { de: "Einstellungen", en: "Settings" },
    drafts: false,
    fields,
    access: {
      read: ({ user }) => (hasRole(user, ADMIN_ROLE) ? true : "published"),
      update: ({ user }) => hasRole(user, ADMIN_ROLE),
      publish: ({ user }) => hasRole(user, ADMIN_ROLE),
    },
    validate: (data) => {
      const issues: FieldIssue[] = [];
      const social = Array.isArray(data.social) ? (data.social as Record<string, unknown>[]) : [];
      social.forEach((entry, index) => {
        if (typeof entry.url === "string" && entry.url && !/^https:\/\/[^\s]+$/.test(entry.url)) {
          issues.push({ path: `social.${String(index)}.url`, message: "Adresse mit https:// beginnen, z. B. https://instagram.com/lollis" });
        }
      });
      if (colors) {
        const group = (data.colors ?? {}) as Record<string, unknown>;
        issues.push(...checkAccent(group.accentLight, colors.light, "colors.accentLight"), ...checkAccent(group.accentDark, colors.dark, "colors.accentDark"));
      }
      return issues;
    },
  };
}

/** Einstellungen, wie die Website sie liest. */
export interface SiteSettings {
  brand: { siteName: string | null; logoLight: MediaRef | null; logoDark: MediaRef | null; favicon: MediaRef | null };
  seo: { titleSuffix: string | null; description: string | null; shareImage: MediaRef | null; noIndex: boolean };
  social: { id: string; network: string; url: string; label: string | null }[];
  colors: { accentLight: string | null; accentDark: string | null };
}

interface SettingsReader {
  global(slug: string): { get(options?: { locale?: string; draft?: boolean }): Promise<unknown> } | undefined;
}

const EMPTY: SiteSettings = {
  brand: { siteName: null, logoLight: null, logoDark: null, favicon: null },
  seo: { titleSuffix: null, description: null, shareImage: null, noIndex: false },
  social: [],
  colors: { accentLight: null, accentDark: null },
};

/**
 * Einstellungen lesen, z. B. `siteSettings(cms.as(null), { locale })`. Ohne Einstellungen (oder vor der
 * Migration) leere Werte, damit die Website immer zeichnet.
 */
export async function siteSettings(api: SettingsReader, options: { locale?: string } = {}): Promise<SiteSettings> {
  const global = api.global(SITE_SETTINGS);
  if (!global) {
    return EMPTY;
  }
  let doc: Partial<SiteSettings> | null;
  try {
    doc = (await global.get(options.locale ? { locale: options.locale } : {})) as Partial<SiteSettings> | null;
  } catch (error) {
    // Tabelle fehlt: Migration für die Einstellungen noch nicht ausgeführt.
    if ((error as { code?: unknown; cause?: { code?: unknown } }).code === "42P01" || (error as { cause?: { code?: unknown } }).cause?.code === "42P01") {
      return EMPTY;
    }
    throw error;
  }
  return {
    brand: { ...EMPTY.brand, ...doc?.brand },
    seo: { ...EMPTY.seo, ...doc?.seo, noIndex: doc?.seo?.noIndex === true },
    social: (doc?.social ?? []).filter((entry) => entry.url),
    colors: { ...EMPTY.colors, ...doc?.colors },
  };
}
