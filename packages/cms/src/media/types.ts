/** Bildgrösse in einem modernen Format. */
export interface MediaSource {
  format: "avif" | "webp";
  width: number;
  height: number;
  url: string;
}

/** Bild, wie es in gelesenen Einträgen erscheint. */
export interface MediaRef {
  id: string;
  /** Originaldatei. */
  url: string;
  /** Alternativtext (Pflicht beim Hochladen). */
  alt: string;
  width: number;
  height: number;
  mimeType: string;
  /** Fokuspunkt von 0 bis 1 (links oben = 0/0); für `object-position` beim Zuschneiden. */
  focalPoint: { x: number; y: number };
  /** Bildgrössen, kleinste zuerst. */
  sources: MediaSource[];
}
