import type { BlockConfig, BlocksField } from "../config/fields.js";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Bringt gespeicherte Blöcke auf die aktuelle Version ihrer Definition.
 * Blöcke ohne Versionsangabe gelten als aktuell (frisch eingegeben); unbekannte Blöcke bleiben unverändert
 * und werden von der Prüfung gemeldet.
 */
export function upgradeBlocks(definition: BlocksField, value: readonly unknown[]): unknown[] {
  const bySlug = new Map<string, BlockConfig>(definition.blocks.map((block) => [block.slug, block]));
  return value.map((item) => {
    if (!isObject(item) || typeof item.type !== "string") {
      return item;
    }
    const block = bySlug.get(item.type);
    if (!block) {
      return item;
    }
    const { id, type, version, ...data } = item;
    let current = typeof version === "number" && Number.isInteger(version) ? version : block.version;
    if (current > block.version) {
      // Neuere Daten als die Definition (z. B. nach einem Zurücksetzen des Codes): nicht anfassen.
      return item;
    }
    let fields: Record<string, unknown> = data;
    while (current < block.version) {
      const migrate = block.migrations?.[current];
      if (!migrate) {
        return item;
      }
      fields = migrate(fields);
      current++;
    }
    return { ...(id === undefined ? {} : { id }), type, version: current, ...fields };
  });
}
