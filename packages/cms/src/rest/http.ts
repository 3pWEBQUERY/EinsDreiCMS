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
export function errorResponse(error: unknown, onError?: (error: unknown) => void): Response {
  const body = (code: string, message: string): ErrorBody => ({ error: { code, message } });
  if (error instanceof HttpError) {
    return json(body(error.code, error.message), error.status);
  }
  if (isCmsError(error)) {
    switch (error.code) {
      case "validation": {
        const issues = (error as { issues?: readonly FieldIssue[] }).issues ?? [];
        return json({ error: { code: "validation", message: "Ungültige Eingabe", issues } } satisfies ErrorBody, 422);
      }
      case "unauthorized":
        return json(body("unauthorized", error.message), 401);
      case "forbidden":
        return json(body("forbidden", error.message), 403);
      case "not_found":
        return json(body("not_found", error.message), 404);
      case "conflict":
        return json(body("conflict", error.message), 409);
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
