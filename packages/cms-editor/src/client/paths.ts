import type { BlockConfig, ClientEntitySchema, Field, Fields } from "@einsdrei/cms";

export type Data = Record<string, unknown>;

function isObject(value: unknown): value is Data {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function getAt(data: unknown, path: string): unknown {
  let current: unknown = data;
  for (const part of path.split(".")) {
    if (Array.isArray(current)) {
      current = current[Number(part)];
    } else if (isObject(current)) {
      current = current[part];
    } else {
      return undefined;
    }
  }
  return current;
}

/** Unveränderlich setzen: liefert eine Kopie mit neuem Wert am Pfad. */
export function setAt(data: unknown, path: string, value: unknown): unknown {
  const [head, ...rest] = path.split(".");
  if (head === undefined) {
    return value;
  }
  if (Array.isArray(data)) {
    const copy = [...(data as unknown[])];
    copy[Number(head)] = rest.length ? setAt(copy[Number(head)], rest.join("."), value) : value;
    return copy;
  }
  const base = isObject(data) ? data : {};
  return { ...base, [head]: rest.length ? setAt(base[head], rest.join("."), value) : value };
}

export function topField(path: string): string {
  return path.split(".")[0] ?? path;
}

export interface FieldInfo {
  field: Field;
  /** Beschriftung, z. B. «Überschrift». */
  label: string;
  /** Block, in dem das Feld liegt (falls). */
  block?: BlockConfig;
}

/** Felddefinition an einem Pfad – durch Gruppen, Listen (Zahl) und Blöcke (Zahl, Typ aus den Daten). */
export function fieldAt(schema: ClientEntitySchema, data: Data, path: string): FieldInfo | undefined {
  const parts = path.split(".");
  let fields: Fields | undefined = schema.fields;
  let value: unknown = data;
  let block: BlockConfig | undefined;
  for (let index = 0; index < parts.length; index++) {
    const name = parts[index] ?? "";
    const field: Field | undefined = fields?.[name];
    if (!field) {
      return undefined;
    }
    value = isObject(value) ? value[name] : undefined;
    if (index === parts.length - 1) {
      return { field, label: labelText(field.label) ?? name, ...(block ? { block } : {}) };
    }
    if (field.type === "group") {
      fields = field.fields;
    } else if (field.type === "list" || field.type === "blocks") {
      const position = Number(parts[++index]);
      const item = Array.isArray(value) ? (value[position] as unknown) : undefined;
      value = item;
      if (field.type === "list") {
        fields = field.fields;
      } else {
        block = field.blocks.find((candidate) => isObject(item) && candidate.slug === item.type);
        fields = block?.fields;
      }
      if (index === parts.length - 1) {
        return undefined;
      }
    } else {
      return undefined;
    }
  }
  return undefined;
}

/** Blockbereich und Position aus einem Blockpfad wie `content.2`. */
export function splitBlockPath(path: string): { area: string; index: number } {
  const position = path.lastIndexOf(".");
  return { area: path.slice(0, position), index: Number(path.slice(position + 1)) };
}

/** Tiefe Kopie mit neuen Kennungen (Duplizieren von Blöcken samt Listen). */
export function withNewIds(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(withNewIds);
  }
  if (isObject(value)) {
    const copy: Data = {};
    for (const [key, entry] of Object.entries(value)) {
      copy[key] = key === "id" && typeof entry === "string" ? crypto.randomUUID() : withNewIds(entry);
    }
    return copy;
  }
  return value;
}

/**
 * Beschriftung als Text. Das Schema für den Browser enthält sie schon in der Sprache der Oberfläche
 * (`clientSchema(config, locale)`); ein Objekt kommt nur vor, wenn es ohne Sprache erzeugt wurde.
 */
export function labelText(value: string | { readonly de: string; readonly en?: string } | undefined): string | undefined {
  return typeof value === "object" ? value.de : value;
}
