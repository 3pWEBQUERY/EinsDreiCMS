/**
 * REST-Schnittstelle unter /api/v1. Framework-unabhängig: nimmt einen Web-Request
 * und liefert eine Web-Response (Next.js, Node, Bun …). Rechte und Validierung
 * laufen über dieselben Funktionen wie Verwaltungsbereich und Editor.
 */
import type { AuthUser } from "../auth/access.js";
import type { SessionResult } from "../auth/service.js";
import type { CollectionConfig, GlobalConfig } from "../config/define.js";
import type { Cms } from "../data/client.js";
import type { CollectionApi, FindOptions, GlobalApi, Status } from "../data/types.js";
import { RateLimiter } from "../auth/rate-limit.js";
import type { Fields } from "../config/fields.js";
import { isCmsError, RateLimitError, UnauthorizedError } from "../errors.js";
import { isUiLocale, uiLocaleFromHeader, type UiLocale } from "../i18n/ui.js";
import {
  clearCookie,
  errorResponse,
  HttpError,
  json,
  noContent,
  readCookie,
  readJson,
  readUpload,
  sessionCookie,
} from "./http.js";
import { matchRoute } from "../modules/define.js";
import { buildOpenApi } from "./openapi.js";

export const SESSION_COOKIE = "einsdrei_session";

export interface RestHandlerOptions {
  /** Pfad, unter dem die Schnittstelle hängt. Standard: /api/v1 */
  basePath?: string;
  /** Hinter einem Proxy (z. B. Railway) die Client-Adresse aus X-Forwarded-For lesen. Standard: true */
  trustProxy?: boolean;
  /** Anfragen pro Minute und Token bzw. Adresse. Standard: 300 */
  requestsPerMinute?: number;
  /** Wird für unerwartete Fehler aufgerufen (Protokollierung). */
  onError?: (error: unknown) => void;
}

interface Identity {
  user: AuthUser | null;
  via: "session" | "token" | "anonymous";
  sessionToken?: string;
  sessionId?: string;
  apiTokenId?: string;
  /** Ein Sitzungs-Cookie wurde mitgeschickt, ist aber ungültig oder abgelaufen. */
  staleCookie: boolean;
}

interface Context {
  request: Request;
  url: URL;
  segments: string[];
  identity: Identity;
  ip: string;
}

type AnyCms = Cms<readonly CollectionConfig[], readonly GlobalConfig[]>;

export function createRestHandler(cms: AnyCms, options: RestHandlerOptions = {}): (request: Request) => Promise<Response> {
  const basePath = (options.basePath ?? "/api/v1").replace(/\/+$/, "");
  const trustProxy = options.trustProxy ?? true;
  const perMinute = options.requestsPerMinute ?? 300;
  const limiter = new RateLimiter(cms.db);
  const publicOrigin = new URL(cms.auth.publicUrl).origin;
  const secureCookies = publicOrigin.startsWith("https:");
  // Eigene Inhaltstypen kommen zur Laufzeit dazu: Slugs und Beschreibung immer aus dem aktuellen Stand.
  let openApiCache: { config: unknown; text: string } | undefined;

  const cookie = (session: SessionResult): string =>
    sessionCookie(SESSION_COOKIE, session.token, { secure: secureCookies, maxAgeSeconds: cms.auth.sessionMaxAgeSeconds });

  async function identify(request: Request): Promise<Identity> {
    const authorization = request.headers.get("authorization");
    if (authorization) {
      const [scheme, token] = authorization.split(" ");
      const result = scheme?.toLowerCase() === "bearer" ? await cms.auth.authenticateApiToken(token) : null;
      if (!result) {
        throw new UnauthorizedError("Ungültiges oder abgelaufenes Zugriffstoken.");
      }
      return { user: result.user, via: "token", apiTokenId: result.tokenId, staleCookie: false };
    }
    const sessionToken = readCookie(request, SESSION_COOKIE);
    if (sessionToken) {
      const session = await cms.auth.authenticateSession(sessionToken);
      if (session) {
        return { user: session.user, via: "session", sessionToken, sessionId: session.sessionId, staleCookie: false };
      }
      return { user: null, via: "anonymous", staleCookie: true };
    }
    return { user: null, via: "anonymous", staleCookie: false };
  }

  /** Schutz vor Cross-Site-Request-Forgery für Anfragen mit Cookie. */
  function checkOrigin(request: Request, url: URL): void {
    const origin = request.headers.get("origin");
    if (origin) {
      if (origin !== publicOrigin && origin !== url.origin) {
        throw new HttpError(403, "forbidden_origin", "Anfrage von fremder Herkunft abgelehnt.");
      }
      return;
    }
    const site = request.headers.get("sec-fetch-site");
    if (site && site !== "same-origin" && site !== "none") {
      throw new HttpError(403, "forbidden_origin", "Anfrage von fremder Herkunft abgelehnt.");
    }
  }

  function clientIp(request: Request): string {
    if (trustProxy) {
      const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
      if (forwarded) {
        return forwarded;
      }
      const real = request.headers.get("x-real-ip");
      if (real) {
        return real;
      }
    }
    return "unbekannt";
  }

  function requireUser(ctx: Context): AuthUser {
    if (!ctx.identity.user) {
      throw new UnauthorizedError(ctx.identity.staleCookie ? "Die Sitzung ist abgelaufen. Bitte erneut anmelden." : "Bitte anmelden.");
    }
    return ctx.identity.user;
  }

  function requestInfo(ctx: Context) {
    return { ip: ctx.ip, userAgent: ctx.request.headers.get("user-agent") ?? undefined };
  }

  async function sessionResponse(session: SessionResult, mode: unknown): Promise<Response> {
    if (mode === "token") {
      const { token, record } = await cms.auth.createApiToken(session.user, { name: "App-Anmeldung", expiresInDays: 30 });
      await cms.auth.logout(session.token);
      return json({ user: session.user, token, expiresAt: record.expiresAt });
    }
    return json({ user: session.user, expiresAt: session.expiresAt }, 200, { "set-cookie": cookie(session) });
  }

  async function handleAuth(ctx: Context, method: string, rest: string[]): Promise<Response> {
    const route = `${method} ${rest.join("/")}`;
    switch (route) {
      case "POST login": {
        const body = await readJson(ctx.request);
        const result = await cms.auth.login({ email: body.email, password: body.password, ...requestInfo(ctx) });
        if (result.kind === "twoFactor") {
          return json({ twoFactorRequired: true, challenge: result.challenge, expiresAt: result.expiresAt });
        }
        return sessionResponse(result, body.mode);
      }
      case "POST login/2fa": {
        const body = await readJson(ctx.request);
        const session = await cms.auth.completeTwoFactor({ challenge: body.challenge, code: body.code, ...requestInfo(ctx) });
        return sessionResponse(session, body.mode);
      }
      case "POST logout": {
        if (ctx.identity.via === "token" && ctx.identity.user && ctx.identity.apiTokenId) {
          await cms.auth.revokeApiToken(ctx.identity.user, ctx.identity.apiTokenId);
          return noContent();
        }
        await cms.auth.logout(ctx.identity.sessionToken);
        return noContent({ "set-cookie": clearCookie(SESSION_COOKIE, secureCookies) });
      }
      case "PATCH me": {
        const user = requireUser(ctx);
        const body = await readJson(ctx.request);
        return json(await cms.auth.updateProfile(user, { name: body.name, uiLocale: body.uiLocale }));
      }
      case "GET me": {
        const user = requireUser(ctx);
        const me = await cms.auth.me(user);
        return json({
          user: me,
          role: { key: me.role, ...cms.auth.roles[me.role] },
          permissions: cms.permissions(user),
          mediaPermissions: cms.mediaPermissions(user),
          recoveryCodesRemaining: me.totpEnabled ? await cms.auth.remainingRecoveryCodes(user) : 0,
        });
      }
      case "POST invitations/accept": {
        const body = await readJson(ctx.request);
        const session = await cms.auth.acceptInvitation({ token: body.token, password: body.password, name: body.name, ...requestInfo(ctx) });
        return sessionResponse(session, body.mode);
      }
      case "POST password/forgot": {
        const body = await readJson(ctx.request);
        await cms.auth.requestPasswordReset({ email: body.email, ...requestInfo(ctx) });
        return json({ ok: true }, 202);
      }
      case "POST password/reset": {
        const body = await readJson(ctx.request);
        await cms.auth.resetPassword({ token: body.token, password: body.password, ...requestInfo(ctx) });
        return noContent();
      }
      case "POST password/change": {
        const user = requireUser(ctx);
        const body = await readJson(ctx.request);
        await cms.auth.changePassword(
          user,
          { currentPassword: body.currentPassword, newPassword: body.newPassword },
          ctx.identity.sessionId,
        );
        return noContent();
      }
      case "POST 2fa/setup":
        return json(await cms.auth.beginTwoFactorSetup(requireUser(ctx)));
      case "POST 2fa/enable": {
        const user = requireUser(ctx);
        const body = await readJson(ctx.request);
        return json(await cms.auth.enableTwoFactor(user, body.code));
      }
      case "POST 2fa/disable": {
        const user = requireUser(ctx);
        const body = await readJson(ctx.request);
        await cms.auth.disableTwoFactor(user, body.password);
        return noContent();
      }
      case "POST 2fa/recovery-codes": {
        const user = requireUser(ctx);
        const body = await readJson(ctx.request);
        return json(await cms.auth.regenerateRecoveryCodes(user, body.password));
      }
      case "GET tokens":
        return json({ docs: await cms.auth.listApiTokens(requireUser(ctx)) });
      case "POST tokens": {
        const user = requireUser(ctx);
        const body = await readJson(ctx.request);
        return json(await cms.auth.createApiToken(user, { name: body.name, expiresInDays: body.expiresInDays }), 201);
      }
      default:
        if (method === "DELETE" && rest[0] === "tokens" && rest[1] && rest.length === 2) {
          await cms.auth.revokeApiToken(requireUser(ctx), rest[1]);
          return noContent();
        }
        throw new HttpError(404, "not_found", "Unbekannter Pfad.");
    }
  }

  async function handleUsers(ctx: Context, method: string, rest: string[]): Promise<Response> {
    const user = requireUser(ctx);
    const [id, action] = rest;
    if (!id) {
      if (method === "GET") {
        return json({ docs: await cms.auth.listUsers(user) });
      }
      if (method === "POST") {
        const body = await readJson(ctx.request);
        const result = await cms.auth.inviteUser(user, { email: body.email, name: body.name, role: body.role });
        return json(result.user, 201);
      }
    } else if (!action) {
      if (method === "PATCH") {
        const body = await readJson(ctx.request);
        return json(await cms.auth.updateUser(user, id, { name: body.name, role: body.role, disabled: body.disabled }));
      }
      if (method === "DELETE") {
        await cms.auth.deleteUser(user, id);
        return noContent();
      }
    } else if (action === "invitation" && method === "POST") {
      await cms.auth.resendInvitation(user, id);
      return noContent();
    } else if (action === "export" && method === "GET") {
      // Personendaten (revDSG, DSGVO) als Datei zum Herunterladen.
      const data = await cms.exportUserData(user, id);
      return new Response(JSON.stringify(data, null, 2), {
        headers: {
          "content-type": "application/json; charset=utf-8",
          "content-disposition": `attachment; filename="personendaten-${id}.json"`,
          "cache-control": "no-store",
        },
      });
    }
    throw new HttpError(405, "method_not_allowed", "Methode nicht erlaubt.");
  }

  function findOptions(url: URL): FindOptions<Fields> {
    const params = url.searchParams;
    const options: Record<string, unknown> = {};
    const whereRaw = params.get("where");
    if (whereRaw) {
      try {
        options.where = JSON.parse(whereRaw) as unknown;
      } catch {
        throw new HttpError(400, "invalid_where", "Parameter «where» ist kein gültiges JSON.");
      }
    }
    const sort = params.get("sort");
    if (sort) {
      options.sort = sort.split(",").map((part) => part.trim()).filter(Boolean);
    }
    for (const key of ["limit", "page"] as const) {
      const value = params.get(key);
      if (value !== null) {
        options[key] = Number(value);
      }
    }
    if (params.get("pagination") === "false") {
      options.pagination = false;
    }
    const status = params.get("status");
    if (status) {
      options.status = status;
    }
    const trash = params.get("trash");
    if (trash) {
      options.trash = trash;
    }
    Object.assign(options, localeOptions(url));
    return options;
  }

  function localeOptions(url: URL): { locale?: string; fallback?: boolean } {
    const locale = url.searchParams.get("locale");
    const fallback = url.searchParams.get("fallback");
    return { ...(locale ? { locale } : {}), ...(fallback === "false" ? { fallback: false } : {}) };
  }

  /** Geplantes Veröffentlichen eines Eintrags bzw. Einzeleintrags. */
  async function handleSchedule(ctx: Context, method: string, target: { slug: string; id?: string }): Promise<Response> {
    const user = requireUser(ctx);
    if (method === "GET") {
      return json(await cms.schedule.get({ ...target, locale: ctx.url.searchParams.get("locale") }));
    }
    if (method === "POST") {
      const body = await readJson(ctx.request);
      return json(await cms.schedule.schedule(user, { ...target, locale: typeof body.locale === "string" ? body.locale : null }, body.publishAt), 201);
    }
    if (method === "DELETE") {
      await cms.schedule.unschedule(user, { ...target, locale: ctx.url.searchParams.get("locale") });
      return noContent();
    }
    throw new HttpError(405, "method_not_allowed", "Methode nicht erlaubt.");
  }

  async function handleCollection(ctx: Context, method: string, slug: string, rest: string[]): Promise<Response> {
    const api = (cms.as(ctx.identity.user).collections as Record<string, CollectionApi<Fields>>)[slug];
    if (!api) {
      throw new HttpError(404, "not_found", "Unbekannter Inhaltstyp.");
    }
    const [id, action, versionId, versionAction] = rest;
    if (!id) {
      if (method === "GET") {
        return json(await api.find(findOptions(ctx.url)));
      }
      if (method === "POST") {
        const body = await readJson(ctx.request);
        const doc = await api.create({
          data: (body.data ?? {}) as never,
          ...(body.status ? { status: body.status as Status } : {}),
          ...(typeof body.locale === "string" ? { locale: body.locale } : {}),
        });
        return json(doc, 201);
      }
    } else if (!action) {
      if (method === "GET") {
        const doc = await api.findById(id, {
          ...localeOptions(ctx.url),
          includeTrash: ctx.url.searchParams.get("trash") === "include",
          draft: ctx.url.searchParams.get("draft") === "true",
        });
        if (!doc) {
          throw new HttpError(404, "not_found", "Eintrag nicht gefunden.");
        }
        return json(doc);
      }
      if (method === "PATCH") {
        const body = await readJson(ctx.request);
        return json(
          await api.update({
            id,
            data: (body.data ?? {}) as never,
            ...(body.status ? { status: body.status as Status } : {}),
            ...(typeof body.locale === "string" ? { locale: body.locale } : {}),
            ...(typeof body.expectedUpdatedAt === "string" ? { expectedUpdatedAt: body.expectedUpdatedAt } : {}),
          }),
        );
      }
      if (method === "DELETE") {
        if (ctx.url.searchParams.get("permanent") === "true") {
          await api.purge(id);
        } else {
          await api.delete(id);
        }
        return noContent();
      }
    } else if (action === "restore" && method === "POST" && rest.length === 2) {
      return json(await api.restore(id));
    } else if (action === "unpublish" && method === "POST" && rest.length === 2) {
      return json(await api.unpublish(id));
    } else if (action === "draft" && method === "DELETE" && rest.length === 2) {
      return json(await api.discardDraft(id));
    } else if (action === "schedule" && rest.length === 2) {
      return handleSchedule(ctx, method, { slug, id });
    } else if (action === "versions") {
      if (!versionId && method === "GET") {
        return json({ docs: await api.versions(id) });
      }
      if (versionId && versionAction === "restore" && method === "POST" && rest.length === 4) {
        return json(await api.restoreVersion(id, versionId));
      }
    }
    throw new HttpError(405, "method_not_allowed", "Methode nicht erlaubt.");
  }

  async function handleGlobal(ctx: Context, method: string, slug: string | undefined, rest: string[]): Promise<Response> {
    const api = slug ? (cms.as(ctx.identity.user).globals as Record<string, GlobalApi<Fields>>)[slug] : undefined;
    if (!slug || !api || !cms.config.globals.some((global) => global.slug === slug)) {
      throw new HttpError(404, "not_found", "Unbekannter Einzeleintrag.");
    }
    const [action, versionId, versionAction] = rest;
    if (action === "draft" && method === "DELETE" && rest.length === 1) {
      return json(await api.discardDraft());
    }
    if (action === "schedule" && rest.length === 1) {
      return handleSchedule(ctx, method, { slug });
    }
    if (action === "versions") {
      if (!versionId && method === "GET") {
        return json({ docs: await api.versions() });
      }
      if (versionId && versionAction === "restore" && method === "POST" && rest.length === 3) {
        return json(await api.restoreVersion(versionId));
      }
      throw new HttpError(405, "method_not_allowed", "Methode nicht erlaubt.");
    }
    if (action) {
      throw new HttpError(404, "not_found", "Unbekannter Pfad.");
    }
    if (method === "GET") {
      return json(await api.get({ ...localeOptions(ctx.url), draft: ctx.url.searchParams.get("draft") === "true" }));
    }
    if (method === "PATCH") {
      const body = await readJson(ctx.request);
      return json(
        await api.update({
          data: (body.data ?? {}) as never,
          ...(body.status ? { status: body.status as Status } : {}),
          ...(typeof body.locale === "string" ? { locale: body.locale } : {}),
          ...(typeof body.expectedUpdatedAt === "string" || body.expectedUpdatedAt === null
            ? { expectedUpdatedAt: body.expectedUpdatedAt }
            : {}),
        }),
      );
    }
    throw new HttpError(405, "method_not_allowed", "Methode nicht erlaubt.");
  }

  async function handleMedia(ctx: Context, method: string, rest: string[]): Promise<Response> {
    const media = cms.as(ctx.identity.user).media;
    const [head, action] = rest;
    if (head === "folders") {
      if (!action) {
        if (method === "GET") {
          return json({ docs: await media.folders() });
        }
        if (method === "POST") {
          const body = await readJson(ctx.request);
          const name = typeof body.name === "string" ? body.name : "";
          return json(await media.createFolder(name, typeof body.parentId === "string" ? body.parentId : null), 201);
        }
      } else if (rest.length === 2) {
        if (method === "PATCH") {
          const body = await readJson(ctx.request);
          return json(await media.renameFolder(action, typeof body.name === "string" ? body.name : ""));
        }
        if (method === "DELETE") {
          await media.deleteFolder(action);
          return noContent();
        }
      }
      throw new HttpError(405, "method_not_allowed", "Methode nicht erlaubt.");
    }
    if (!head) {
      if (method === "GET") {
        const folder = ctx.url.searchParams.get("folder");
        const search = ctx.url.searchParams.get("search");
        const limit = ctx.url.searchParams.get("limit");
        const page = ctx.url.searchParams.get("page");
        return json(
          await media.find({
            ...(folder === "none" ? { folderId: null } : folder ? { folderId: folder } : {}),
            ...(search ? { search } : {}),
            ...(limit ? { limit: Number(limit) } : {}),
            ...(page ? { page: Number(page) } : {}),
          }),
        );
      }
      if (method === "POST") {
        return json(await media.upload(await readUpload(ctx.request, cms.mediaUploadLimit)), 201);
      }
      throw new HttpError(405, "method_not_allowed", "Methode nicht erlaubt.");
    }
    if (action === "usage" && method === "GET" && rest.length === 2) {
      return json({ docs: await media.usage(head) });
    }
    if (action) {
      throw new HttpError(404, "not_found", "Unbekannter Pfad.");
    }
    if (method === "GET") {
      const item = await media.findById(head);
      if (!item) {
        throw new HttpError(404, "not_found", "Bild nicht gefunden.");
      }
      return json(item);
    }
    if (method === "PATCH") {
      const body = await readJson(ctx.request);
      const focal = body.focalPoint as { x?: unknown; y?: unknown } | undefined;
      return json(
        await media.update(head, {
          ...(typeof body.alt === "string" ? { alt: body.alt } : {}),
          ...(typeof body.filename === "string" ? { filename: body.filename } : {}),
          ...("folderId" in body ? { folderId: typeof body.folderId === "string" ? body.folderId : null } : {}),
          ...(focal && typeof focal === "object" ? { focalPoint: { x: Number(focal.x), y: Number(focal.y) } } : {}),
        }),
      );
    }
    if (method === "DELETE") {
      await media.delete(head);
      return noContent();
    }
    throw new HttpError(405, "method_not_allowed", "Methode nicht erlaubt.");
  }

  async function serveFile(method: string, rest: string[]): Promise<Response> {
    if (method !== "GET" && method !== "HEAD") {
      throw new HttpError(405, "method_not_allowed", "Methode nicht erlaubt.");
    }
    const file = rest.length === 2 ? await cms.readMediaFile(rest.join("/")) : null;
    if (!file) {
      throw new HttpError(404, "not_found", "Datei nicht gefunden.");
    }
    const headers: Record<string, string> = {
      "content-type": file.contentType ?? "application/octet-stream",
      // Dateinamen ändern sich nie (neue Fassung = neues Bild): dauerhaft zwischenspeichern.
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
    };
    if (file.size !== undefined) {
      headers["content-length"] = String(file.size);
    }
    if (method === "HEAD") {
      if (file.body instanceof ReadableStream) {
        await file.body.cancel();
      }
      return new Response(null, { headers });
    }
    return new Response(file.body as ConstructorParameters<typeof Response>[0], { headers });
  }

  /** Endpunkte der Module unter /modules/<name>/… */
  async function handleModule(ctx: Context, method: string, name: string | undefined, rest: string[]): Promise<Response> {
    const module = cms.config.modules.find((candidate) => candidate.name === name);
    if (!module) {
      throw new HttpError(404, "not_found", "Unbekannter Pfad.");
    }
    let methodMismatch = false;
    for (const candidate of module.routes ?? []) {
      const params = matchRoute(candidate.path, rest);
      if (!params) {
        continue;
      }
      if (candidate.method !== method) {
        methodMismatch = true;
        continue;
      }
      return candidate.handler({
        request: ctx.request,
        url: ctx.url,
        params,
        cms,
        user: ctx.identity.user,
        ip: ctx.ip,
        readJson: () => readJson(ctx.request),
        rateLimit: async (key, limit, windowSeconds) => {
          const result = await limiter.hit(`module:${module.name}:${key}`, limit, windowSeconds);
          if (!result.allowed) {
            throw new RateLimitError("Zu viele Anfragen. Bitte später erneut versuchen.", result.retryAfterSeconds);
          }
        },
      });
    }
    throw methodMismatch ? new HttpError(405, "method_not_allowed", "Methode nicht erlaubt.") : new HttpError(404, "not_found", "Unbekannter Pfad.");
  }

  /**
   * Inhaltsmodell (nur Administratoren): /schema (Liste, anlegen), /schema/plan (Vorschau),
   * /schema/log (Protokoll), /schema/<slug> (lesen, ändern, löschen), /schema/<slug>/plan, /schema/<slug>/log.
   */
  async function handleSchema(ctx: Context, method: string, rest: string[]): Promise<Response> {
    const user = requireUser(ctx);
    const [first, second] = rest;
    const service = cms.schema;
    if (rest.length === 0) {
      if (method === "GET") {
        return json({ available: service.available, problems: service.problems, docs: await service.list(user) });
      }
      if (method === "POST") {
        const body = (await readJson(ctx.request)) as { definition?: unknown; allowDataLoss?: unknown };
        const result = await service.save(user, body.definition, { allowDataLoss: body.allowDataLoss === true });
        return json(result, 201);
      }
    } else if (first === "plan" && rest.length === 1 && method === "POST") {
      const body = (await readJson(ctx.request)) as { definition?: unknown };
      return json(await service.plan(user, body.definition));
    } else if (first === "log" && rest.length === 1 && method === "GET") {
      return json({ docs: await service.log(user, { limit: Number(ctx.url.searchParams.get("limit") ?? 50) }) });
    } else if (first && rest.length === 1) {
      if (method === "GET") {
        return json(await service.get(user, first));
      }
      if (method === "PUT" || method === "PATCH") {
        const body = (await readJson(ctx.request)) as { definition?: unknown; allowDataLoss?: unknown; expectedUpdatedAt?: unknown };
        return json(
          await service.save(user, body.definition, {
            slug: first,
            allowDataLoss: body.allowDataLoss === true,
            ...(typeof body.expectedUpdatedAt === "string" ? { expectedUpdatedAt: body.expectedUpdatedAt } : {}),
          }),
        );
      }
      if (method === "DELETE") {
        const confirm = ctx.url.searchParams.get("confirm") === "1";
        return json(await service.remove(user, first, { confirm }));
      }
    } else if (first && rest.length === 2 && second === "plan") {
      if (method === "POST") {
        const body = (await readJson(ctx.request)) as { definition?: unknown };
        return json(await service.plan(user, body.definition, { slug: first }));
      }
      if (method === "DELETE") {
        return json(await service.planRemove(user, first));
      }
    } else if (first && rest.length === 2 && second === "log" && method === "GET") {
      return json({ docs: await service.log(user, { slug: first, limit: Number(ctx.url.searchParams.get("limit") ?? 50) }) });
    } else {
      throw new HttpError(404, "not_found", "Unbekannter Pfad.");
    }
    throw new HttpError(405, "method_not_allowed", "Methode nicht erlaubt.");
  }

  async function route(ctx: Context): Promise<Response> {
    const method = ctx.request.method.toUpperCase();
    const [head, ...rest] = ctx.segments;
    switch (head) {
      case "openapi.json":
        if (openApiCache?.config !== cms.config) {
          openApiCache = { config: cms.config, text: JSON.stringify(buildOpenApi(cms.config, { title: cms.auth.siteName, serverUrl: `${publicOrigin}${basePath}` })) };
        }
        return new Response(openApiCache.text, { headers: { "content-type": "application/json; charset=utf-8" } });
      case "auth":
        return handleAuth(ctx, method, rest);
      case "users":
        return handleUsers(ctx, method, rest);
      case "login-events": {
        const user = requireUser(ctx);
        const limit = Number(ctx.url.searchParams.get("limit") ?? 100);
        const userId = ctx.url.searchParams.get("userId") ?? undefined;
        return json({ docs: await cms.auth.listLoginEvents(user, { limit, ...(userId ? { userId } : {}) }) });
      }
      case "globals":
        return handleGlobal(ctx, method, rest[0], rest.slice(1));
      case "media":
        return handleMedia(ctx, method, rest);
      case "modules":
        return handleModule(ctx, method, rest[0], rest.slice(1));
      case "schema":
        return handleSchema(ctx, method, rest);
      case "audit": {
        if (method !== "GET" || rest.length > 0) {
          throw new HttpError(405, "method_not_allowed", "Methode nicht erlaubt.");
        }
        const params = ctx.url.searchParams;
        return json(
          await cms.audit.list(requireUser(ctx), {
            slug: params.get("slug") ?? undefined,
            entryId: params.get("id") ?? undefined,
            actorId: params.get("actor") ?? undefined,
            before: params.get("before") ?? undefined,
            limit: params.has("limit") ? Number(params.get("limit")) : undefined,
          }),
        );
      }

      default:
        if (head && cms.config.collections.some((collection) => collection.slug === head)) {
          return handleCollection(ctx, method, head, rest);
        }
        throw new HttpError(404, "not_found", "Unbekannter Pfad.");
    }
  }

  return async function handle(request: Request): Promise<Response> {
    // Sprache der Meldungen: von der Oberfläche mitgeschickt, sonst Einstellung der Person, sonst Browser.
    const requested = request.headers.get("x-einsdrei-locale");
    let locale: UiLocale = isUiLocale(requested) ? requested : uiLocaleFromHeader(request.headers.get("accept-language"));
    try {
      const url = new URL(request.url);
      if (!url.pathname.startsWith(`${basePath}/`) && url.pathname !== basePath) {
        throw new HttpError(404, "not_found", "Unbekannter Pfad.");
      }
      const segments = url.pathname.slice(basePath.length).split("/").filter(Boolean).map(decodeURIComponent);
      const method = request.method.toUpperCase();
      if (segments[0] === "files") {
        // Bilddateien: öffentlich, ohne Sitzung und ohne Anfragebegrenzung (eine Galerie lädt viele Dateien).
        return await serveFile(method, segments.slice(1));
      }
      // Eigene Inhaltstypen: neuen Stand laden, falls sich die Struktur geändert hat.
      await cms.ready();
      const mutating = method !== "GET" && method !== "HEAD" && method !== "OPTIONS";
      const ip = clientIp(request);
      const identity = await identify(request);
      if (!isUiLocale(requested) && identity.user?.uiLocale) {
        locale = identity.user.uiLocale;
      }
      if (mutating && identity.via !== "token") {
        checkOrigin(request, url);
      }
      // Abgelaufene Sitzung beim Schreiben klar melden (der Editor zeigt dann die Anmeldung, ohne Eingaben zu verlieren).
      const isAuthRoute = segments[0] === "auth";
      if (mutating && identity.staleCookie && !isAuthRoute) {
        throw new UnauthorizedError("Die Sitzung ist abgelaufen. Bitte erneut anmelden.");
      }
      const key = identity.apiTokenId ? `api:token:${identity.apiTokenId}` : identity.user ? `api:user:${identity.user.id}` : `api:ip:${ip}`;
      const limit = await limiter.hit(key, perMinute, 60);
      if (!limit.allowed) {
        throw new RateLimitError("Zu viele Anfragen. Bitte kurz warten.", limit.retryAfterSeconds);
      }
      let response: Response;
      try {
        response = await route({ request, url, segments, identity, ip });
      } catch (error) {
        // Ohne Anmeldung fehlt beim Schreiben nicht das Recht, sondern die Anmeldung (abgelaufenes
        // Cookie hat der Browser schon verworfen): 401, damit Editor und Apps zur Anmeldung führen.
        if (mutating && !identity.user && !isAuthRoute && isCmsError(error) && error.code === "forbidden") {
          throw new UnauthorizedError("Nicht angemeldet. Bitte anmelden.");
        }
        throw error;
      }
      if (identity.staleCookie && !response.headers.has("set-cookie")) {
        response.headers.append("set-cookie", clearCookie(SESSION_COOKIE, secureCookies));
      }
      return response;
    } catch (error) {
      return errorResponse(error, options.onError, locale);
    }
  };
}
