/**
 * Markierungen für die Live-Bearbeitung. Komponenten der Website kennzeichnen damit, welcher
 * Eintrag und welches Feld ein Element zeigt. Für Besucher liefert der Helfer nichts:
 * keine Attribute, kein Editor-Code. Reiner Server-Code ohne React.
 */

/** Eintrag eines Inhaltstyps oder Einzeleintrag. */
export type DocRef = { collection: string; id: string } | { global: string };

export type MarkAttributes = Record<`data-ed-${string}`, string>;

export interface Marker {
  /** `true` für angemeldete Bearbeitende. */
  readonly on: boolean;
  /** Ein Feld, z. B. `content.0.heading` oder `name`. Leere Felder zeigen im Bearbeiten-Modus den Platzhalter. */
  field(doc: DocRef, path: string, options?: { placeholder?: string }): MarkAttributes;
  /** Ein Block in einem Blockbereich, z. B. `content.2`. */
  block(doc: DocRef, path: string): MarkAttributes;
  /** Ein ganzer Eintrag (z. B. eine Profilkarte); `primary` für den Haupteintrag der Seite. */
  entry(doc: DocRef, options?: { primary?: boolean; label?: string; status?: string }): MarkAttributes;
}

/** Schlüssel eines Eintrags im Editor: `c:<slug>:<id>` oder `g:<slug>`. */
export function docKey(doc: DocRef): string {
  return "global" in doc ? `g:${doc.global}` : `c:${doc.collection}:${doc.id}`;
}

const OFF: Marker = {
  on: false,
  field: () => ({}),
  block: () => ({}),
  entry: () => ({}),
};

export function createMarker(on: boolean): Marker {
  if (!on) {
    return OFF;
  }
  return {
    on: true,
    field: (doc, path, options) => ({
      "data-ed-doc": docKey(doc),
      "data-ed-field": path,
      ...(options?.placeholder ? { "data-ed-placeholder": options.placeholder } : {}),
    }),
    block: (doc, path) => ({ "data-ed-doc": docKey(doc), "data-ed-block": path }),
    entry: (doc, options) => ({
      "data-ed-doc": docKey(doc),
      "data-ed-entry": "",
      ...(options?.primary ? { "data-ed-primary": "" } : {}),
      ...(options?.label ? { "data-ed-label": options.label } : {}),
      ...(options?.status ? { "data-ed-status": options.status } : {}),
    }),
  };
}
