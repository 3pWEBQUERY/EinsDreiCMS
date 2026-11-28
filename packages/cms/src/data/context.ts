import type { z } from "zod";
import type { LocalizationConfig } from "../config/define.js";
import { ValidationError } from "../errors.js";
import type { EntityPlan, StorageNode } from "../model/build.js";
import { fieldsSchema, validateData, type ValidationMode } from "../validation/schema.js";
import type { MediaService } from "../media/service.js";
import type { Database, Tables } from "./executor.js";
import type { LocaleContext } from "./read.js";
import type { Data } from "./values.js";

/** Prüft den Status zur Laufzeit (Aufrufe kommen auch aus JavaScript und später über REST). */
export function assertStatus(value: unknown, path = "status"): void {
  if (value !== undefined && value !== "draft" && value !== "published") {
    throw new ValidationError([{ path, message: "Erwartet «draft» oder «published»" }]);
  }
}

export interface CmsContext {
  db: Database;
  tables: Tables;
  localization: LocalizationConfig | undefined;
  media: MediaService;
}

/** Gemeinsame Logik für Inhaltstypen und Einzeleinträge. */
export class EntityContext {
  private readonly schemas: Record<ValidationMode, z.ZodType<Record<string, unknown>>>;
  readonly hasLocalizedFields: boolean;

  constructor(
    readonly cms: CmsContext,
    readonly entity: EntityPlan,
  ) {
    this.schemas = {
      draft: fieldsSchema(entity.fields, "draft"),
      publish: fieldsSchema(entity.fields, "publish"),
    };
    this.hasLocalizedFields = hasLocalized(entity.plan.nodes);
  }

  /** Sprache prüfen; ohne Mehrsprachigkeit `undefined`. */
  locale(requested: string | undefined): string | undefined {
    const localization = this.cms.localization;
    if (!localization) {
      if (requested !== undefined) {
        throw new ValidationError([{ path: "locale", message: "Mehrsprachigkeit ist nicht eingerichtet" }]);
      }
      return undefined;
    }
    const locale = requested ?? localization.defaultLocale;
    if (!localization.locales.some((candidate) => candidate.code === locale)) {
      throw new ValidationError([{ path: "locale", message: `Unbekannte Sprache «${locale}»` }]);
    }
    return locale;
  }

  localeContext(requested: string | undefined, fallback: boolean | undefined): LocaleContext {
    const locale = this.locale(requested);
    const defaultLocale = this.cms.localization?.defaultLocale;
    return { locale, fallback: fallback === false ? undefined : defaultLocale };
  }

  validate(mode: ValidationMode, data: Data): Data {
    const clean = validateData(this.schemas[mode], data);
    // Zusätzliche Prüfung des Einzeleintrags (z. B. Kontrast der Farben in den Einstellungen).
    const issues = this.entity.validate?.(clean) ?? [];
    if (issues.length > 0) {
      throw new ValidationError(issues);
    }
    return clean;
  }

  /** Datenbankfehler zu verständlichen Fehlern am Feld übersetzen. */
  translateError(error: unknown): unknown {
    const pg = postgresError(error);
    if (!pg?.constraint) {
      return error;
    }
    const match = findConstraint(this.entity.plan.nodes, pg.constraint, "");
    if (!match) {
      return error;
    }
    if (pg.code === "23505") {
      return new ValidationError([
        { path: match, message: "Dieser Wert ist bereits vergeben (Einträge im Papierkorb zählen mit)" },
      ]);
    }
    if (pg.code === "23503") {
      return new ValidationError([{ path: match, message: "Der verknüpfte Eintrag existiert nicht" }]);
    }
    return error;
  }
}

interface PostgresError {
  code: string;
  constraint?: string;
}

function postgresError(error: unknown): PostgresError | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current; depth++) {
    if (typeof current === "object" && "code" in current && typeof current.code === "string" && "severity" in current) {
      return current as PostgresError;
    }
    current = (current as { cause?: unknown }).cause;
  }
  return undefined;
}

function findConstraint(nodes: readonly StorageNode[], constraint: string, prefix: string): string | undefined {
  for (const node of nodes) {
    const path = `${prefix}${node.name}`;
    switch (node.kind) {
      case "column":
        if (node.uniqueIndex === constraint || node.foreignKey === constraint) {
          return path;
        }
        break;
      case "relationMany":
        if (node.targetForeignKey === constraint) {
          return path;
        }
        break;
      case "group": {
        const found = findConstraint(node.children, constraint, `${path}.`);
        if (found) {
          return found;
        }
        break;
      }
      case "list": {
        const found = findConstraint(node.table.nodes, constraint, `${path}.`);
        if (found) {
          return found;
        }
        break;
      }
    }
  }
  return undefined;
}

function hasLocalized(nodes: readonly StorageNode[]): boolean {
  return nodes.some((node) => (node.kind === "group" ? hasLocalized(node.children) : node.localized));
}
