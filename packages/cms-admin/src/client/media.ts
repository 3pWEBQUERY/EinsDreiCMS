"use client";

import type { FieldIssue } from "./api.js";

/** Bild, wie es die REST-Schnittstelle liefert (Zeitpunkte als Text). */
export interface MediaDto {
  id: string;
  url: string;
  alt: string;
  width: number;
  height: number;
  mimeType: string;
  focalPoint: { x: number; y: number };
  sources: { format: "avif" | "webp"; width: number; height: number; url: string }[];
  filename?: string;
  size?: number;
  folderId?: string | null;
  createdAt?: string;
}

export interface MediaListDto {
  docs: MediaDto[];
  totalDocs: number;
  page: number;
  totalPages: number;
}

/** Kleinste WebP-Grösse ab der gewünschten Breite (für Vorschaubilder). */
export function thumbnail(item: Pick<MediaDto, "sources" | "url">, minWidth = 320): string {
  const webp = item.sources.filter((source) => source.format === "webp");
  return (webp.find((source) => source.width >= minWidth) ?? webp.at(-1))?.url ?? item.url;
}

export type UploadResult = { ok: true; item: MediaDto } | { ok: false; message: string; issues: FieldIssue[] };

/** Lädt ein Bild hoch (multipart; die Kopfzeile schützt vor Anfragen fremder Seiten). */
export async function uploadImage(apiPath: string, file: File, alt: string, folderId?: string | null): Promise<UploadResult> {
  const form = new FormData();
  form.set("file", file);
  form.set("alt", alt);
  if (folderId) {
    form.set("folderId", folderId);
  }
  let response: Response;
  try {
    response = await fetch(`${apiPath}/media`, {
      method: "POST",
      body: form,
      credentials: "same-origin",
      headers: { "x-einsdrei-upload": "1" },
    });
  } catch {
    return { ok: false, message: "Keine Verbindung. Bitte Netzwerk prüfen und erneut versuchen.", issues: [] };
  }
  const body = (await response.json().catch(() => null)) as { error?: { message?: string; issues?: FieldIssue[] } } | MediaDto | null;
  if (response.ok && body && "id" in body) {
    return { ok: true, item: body };
  }
  const error = body && "error" in body ? body.error : undefined;
  return { ok: false, message: error?.message ?? "Hochladen fehlgeschlagen. Bitte erneut versuchen.", issues: error?.issues ?? [] };
}
