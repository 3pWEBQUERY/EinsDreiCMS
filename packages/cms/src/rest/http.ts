import { translateMessage } from "../i18n/messages.js";
import { DEFAULT_UI_LOCALE, type UiLocale } from "../i18n/ui.js";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { Busboy } from "@fastify/busboy";
import { isCmsError, type FieldIssue } from "../errors.js";

/** HTTP-Fehler der Schnittstelle selbst (z. B. falscher Content-Type). */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

const NO_STORE = { "cache-control": "no-store", "content-type": "application/json; charset=utf-8" };

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { ...NO_STORE, ...headers } });
}

export function noContent(headers: Record<string, string> = {}): Response {
  return new Response(null, { status: 204, headers: { "cache-control": "no-store", ...headers } });
}

export interface ErrorBody {
  error: { code: string; message: string; issues?: readonly { path: string; message: string }[] };
}

/** Übersetzt Fehler des Kerns in HTTP-Antworten; unbekannte Fehler verraten keine Details. */
export function errorResponse(error: unknown, onError?: (error: unknown) => void, locale: UiLocale = DEFAULT_UI_LOCALE): Response {
  const t = (message: string) => translateMessage(message, locale);
  const body = (code: string, message: string): ErrorBody => ({ error: { code, message: t(message) } });
  if (error instanceof HttpError) {
    return json(body(error.code, error.message), error.status);
  }
  if (isCmsError(error)) {
    switch (error.code) {
      case "validation": {
        const issues = ((error as { issues?: readonly FieldIssue[] }).issues ?? []).map((issue) => ({ ...issue, message: t(issue.message) }));
        return json({ error: { code: "validation", message: t("Ungültige Eingabe"), issues } } satisfies ErrorBody, 422);
      }
      case "unauthorized":
        return json(body("unauthorized", error.message), 401);
      case "forbidden":
        return json(body("forbidden", error.message), 403);
      case "not_found":
        return json(body("not_found", error.message), 404);
      case "conflict":
        return json(body("conflict", error.message), 409);
      case "edit_conflict": {
        const current = (error as { current?: { updatedAt: Date; updatedBy: string | null } }).current;
        return json({ error: { code: "edit_conflict", message: t(error.message), current } }, 409);
      }
      case "rate_limited": {
        const retry = (error as { retryAfterSeconds?: number }).retryAfterSeconds ?? 60;
        return json(body("rate_limited", error.message), 429, { "retry-after": String(retry) });
      }
      default:
        return json(body("bad_request", error.message), 400);
    }
  }
  onError?.(error);
  return json(body("internal", "Interner Fehler. Bitte später erneut versuchen."), 500);
}

const MAX_BODY_BYTES = 1_000_000;

/** Liest einen JSON-Körper; verlangt den passenden Content-Type (schützt zusätzlich vor CSRF über Formulare). */
export async function readJson(request: Request): Promise<Record<string, unknown>> {
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("application/json")) {
    throw new HttpError(415, "unsupported_media_type", "Erwartet Content-Type application/json.");
  }
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) {
    throw new HttpError(413, "payload_too_large", "Die Anfrage ist zu gross.");
  }
  if (!text) {
    return {};
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new HttpError(400, "invalid_json", "Ungültiges JSON.");
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new HttpError(400, "invalid_json", "Erwartet ein JSON-Objekt.");
  }
  return parsed as Record<string, unknown>;
}

export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie");
  if (!header) {
    return undefined;
  }
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) {
      return decodeURIComponent(rest.join("="));
    }
  }
  return undefined;
}

export interface CookieOptions {
  secure: boolean;
  maxAgeSeconds: number;
}

export function sessionCookie(name: string, value: string, options: CookieOptions): string {
  const parts = [`${name}=${encodeURIComponent(value)}`, "Path=/", "HttpOnly", "SameSite=Lax", `Max-Age=${String(options.maxAgeSeconds)}`];
  if (options.secure) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export function clearCookie(name: string, secure: boolean): string {
  return sessionCookie(name, "", { secure, maxAgeSeconds: 0 });
}

export interface UploadInput {
  file: Uint8Array;
  filename: string;
  alt: string;
  folderId?: string | null;
  focalPoint?: { x: number; y: number };
}

/**
 * Liest ein hochgeladenes Bild (multipart/form-data: file, alt, folderId, focalX, focalY).
 * Verlangt die Kopfzeile `x-einsdrei-upload: 1`: Fremde Seiten können sie nicht ohne Vorabprüfung setzen (CSRF).
 */
export async function readUpload(request: Request, maxBytes: number): Promise<UploadInput> {
  if (request.headers.get("x-einsdrei-upload") !== "1") {
    throw new HttpError(400, "missing_header", "Hochladen braucht die Kopfzeile x-einsdrei-upload: 1.");
  }
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("multipart/form-data")) {
    throw new HttpError(415, "unsupported_media_type", "Erwartet multipart/form-data.");
  }
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > maxBytes + 1_000_000) {
    throw new HttpError(413, "payload_too_large", "Die Datei ist zu gross.");
  }
  if (!request.body) {
    throw new HttpError(422, "validation", "Keine Datei ausgewählt.");
  }
  const fields = new Map<string, string>();
  const state: { file?: { body: Uint8Array; filename: string }; tooLarge: boolean } = { tooLarge: false };
  // Strom-Verarbeitung mit harten Grenzen: Auch ohne Content-Length landet nie mehr als maxBytes im Speicher.
  const parser = Busboy({
    headers: { "content-type": type },
    limits: { files: 1, fields: 10, fieldSize: 2_000, fileSize: maxBytes, parts: 12 },
  });
  const done = new Promise<void>((resolve, reject) => {
    parser.on("file", (fieldname, stream, filename) => {
      if (fieldname !== "file") {
        stream.resume();
        return;
      }
      const chunks: Buffer[] = [];
      stream.on("data", (chunk: Buffer) => chunks.push(chunk));
      stream.on("limit", () => {
        state.tooLarge = true;
      });
      stream.on("end", () => {
        state.file = { body: new Uint8Array(Buffer.concat(chunks)), filename };
      });
    });
    parser.on("field", (name, value) => fields.set(name, value));
    parser.on("finish", resolve);
    parser.on("error", reject);
  });
  try {
    await pipeline(Readable.fromWeb(request.body as NodeReadableStream<Uint8Array>), parser);
    await done;
  } catch {
    throw new HttpError(400, "invalid_form", "Ungültige Formulardaten.");
  }
  if (state.tooLarge) {
    throw new HttpError(413, "payload_too_large", "Die Datei ist zu gross.");
  }
  const file = state.file;
  if (!file) {
    throw new HttpError(422, "validation", "Keine Datei ausgewählt.");
  }
  const focalX = fields.get("focalX");
  const focalY = fields.get("focalY");
  const folderId = fields.get("folderId");
  return {
    file: file.body,
    filename: file.filename || "bild",
    alt: fields.get("alt") ?? "",
    ...(folderId ? { folderId } : {}),
    ...(focalX !== undefined && focalY !== undefined ? { focalPoint: { x: Number(focalX), y: Number(focalY) } } : {}),
  };
}
