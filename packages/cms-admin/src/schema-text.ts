/**
 * Texte zum Inhaltsmodell, die Server-Ansichten und Client-Komponenten gemeinsam nutzen
 * (ohne Server- oder Browser-Abhängigkeiten).
 */
import type { CustomLabel, SchemaChange } from "@einsdrei/cms";
import type { AdminI18n } from "./i18n.js";

function fieldPath(labels: readonly CustomLabel[], i18n: AdminI18n): string {
  return labels.map((label) => i18n.label(label)).join(" › ");
}

/** Verständlicher Text einer Änderung. */
export function changeText(change: SchemaChange, i18n: AdminI18n): string {
  const { t } = i18n;
  switch (change.kind) {
    case "createType":
      return t("schema.change.createType");
    case "deleteType":
      return t("schema.change.deleteType");
    case "labels":
      return t("schema.change.labels");
    case "settings":
      return t("schema.change.settings");
    case "site":
      return t("schema.change.site");
    case "addField":
      return t("schema.change.addField", { field: fieldPath(change.field, i18n) });
    case "removeField":
      return t("schema.change.removeField", { field: fieldPath(change.field, i18n) });
    case "renameField":
      return t("schema.change.renameField", { field: fieldPath(change.field, i18n), from: change.from, to: change.to });
    case "localize":
      return t("schema.change.localize", { field: fieldPath(change.field, i18n) });
    case "unlocalize":
      return t("schema.change.unlocalize", { field: fieldPath(change.field, i18n) });
    case "required":
      return t(change.required ? "schema.change.requiredOn" : "schema.change.requiredOff", { field: fieldPath(change.field, i18n) });
    case "unique":
      return t("schema.change.unique", { field: fieldPath(change.field, i18n) });
    case "removeOptions":
      return t("schema.change.removeOptions", { field: fieldPath(change.field, i18n), values: change.values.join(", ") });
    case "fieldSettings":
      return t("schema.change.fieldSettings", { field: fieldPath(change.field, i18n) });
  }
}

