import { createHash } from "node:crypto";

/** Postgres kürzt Bezeichner über 63 Bytes stillschweigend; wir kürzen selbst und eindeutig. */
const MAX_IDENTIFIER_BYTES = 63;

export function identifier(name: string): string {
  if (Buffer.byteLength(name, "utf8") <= MAX_IDENTIFIER_BYTES) {
    return name;
  }
  const hash = createHash("sha256").update(name).digest("hex").slice(0, 8);
  return `${name.slice(0, MAX_IDENTIFIER_BYTES - hash.length - 1)}_${hash}`;
}

/** `publishDate` → `publish_date`, `faq-items` → `faq_items`. */
export function snakeCase(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/-/g, "_")
    .toLowerCase();
}

/** Bezeichner für SQL in doppelte Anführungszeichen setzen. */
export function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

/** Zeichenkette als SQL-Literal. */
export function quoteLiteral(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}
