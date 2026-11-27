import { cms } from "../../../src/cms";
import { AGE_COOKIE } from "../../../src/site/AgeGate";

/**
 * Bestätigung «Ich bin 18 oder älter»: setzt ein Cookie ohne Kennung (nur «1»), gültig so viele Tage,
 * wie im Einzeleintrag «Altershinweis» eingestellt. Danach zurück zur Seite, von der der Besuch kam.
 */
export async function POST(request: Request): Promise<Response> {
  const origin = request.headers.get("origin");
  const url = new URL(request.url);
  const publicOrigin = new URL(process.env.PUBLIC_URL ?? url.origin).origin;
  if (origin && origin !== publicOrigin && origin !== url.origin) {
    return new Response("Anfrage von fremder Herkunft abgelehnt.", { status: 403 });
  }
  const gate = await cms.as(null).globals["age-gate"].get();
  const days = gate.days ?? 30;
  const secure = publicOrigin.startsWith("https:") ? "; Secure" : "";
  const cookie = `${AGE_COOKIE}=1; Path=/; Max-Age=${String(days * 24 * 60 * 60)}; SameSite=Lax; HttpOnly${secure}`;
  if (request.headers.get("accept")?.includes("application/json")) {
    return new Response(JSON.stringify({ ok: true }), { headers: { "content-type": "application/json", "set-cookie": cookie, "cache-control": "no-store" } });
  }
  // Ohne JavaScript: zurück zur Seite (nur eigene Adressen).
  const referer = request.headers.get("referer");
  let target = "/";
  if (referer) {
    const back = new URL(referer);
    if (back.origin === url.origin || back.origin === publicOrigin) {
      target = `${back.pathname}${back.search}`;
    }
  }
  return new Response(null, { status: 303, headers: { location: target, "set-cookie": cookie, "cache-control": "no-store" } });
}
