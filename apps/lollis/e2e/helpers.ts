import path from "node:path";
import { createCms, localMediaStorage, OutboxMailer } from "@einsdrei/cms";
import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import config from "../einsdrei.config";
import { E2E_ENV, E2E_URL } from "./env";

export const PASSWORD = "Abend-am-Zuerichsee-2026";
export const ADMIN = { email: "chefin@lollis.test", name: "Chefin" };
export const EDITOR = { email: "redaktion@lollis.test", name: "Redaktion" };

/** Direkter Zugriff auf den Kern (gleiche Datenbank wie der Server), z. B. für Einladungslinks. */
export function testCms(mailer = new OutboxMailer()) {
  return {
    mailer,
    cms: createCms(config, {
      connectionString: E2E_ENV.DATABASE_URL,
      secret: E2E_ENV.EINSDREI_SECRET,
      publicUrl: E2E_ENV.PUBLIC_URL,
      siteName: "lollis.ch",
      mailer,
      media: { storage: localMediaStorage(path.resolve(import.meta.dirname, "..", E2E_ENV.MEDIA_DIR)) },
    }),
  };
}

export function tokenFromText(text: string | undefined): string {
  const match = /token=([\w-]+)/.exec(text ?? "");
  return match?.[1] ?? "";
}

export async function login(page: Page, email: string, password = PASSWORD): Promise<void> {
  await page.goto("/admin/anmelden");
  await page.getByLabel("E-Mail").fill(email);
  await page.getByLabel("Passwort", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page).toHaveURL(/\/admin\/inhalte\//);
}

type StorageState = Awaited<ReturnType<BrowserContext["storageState"]>>;
/** Eine Anmeldung pro Person für alle Testdateien (die Anmeldung ist pro Adresse begrenzt). */
const sessions = new Map<string, StorageState>();

/** Neuer Browser-Kontext, angemeldet über die Schnittstelle (Sitzung wird wiederverwendet). */
export async function signedInContext(browser: Browser, email = ADMIN.email): Promise<{ context: BrowserContext; page: Page }> {
  let state = sessions.get(email);
  if (!state) {
    const fresh = await browser.newContext();
    const response = await fresh.request.post("/api/v1/auth/login", { data: { email, password: PASSWORD }, headers: { origin: E2E_URL } });
    expect(response.status()).toBe(200);
    state = await fresh.storageState();
    sessions.set(email, state);
    await fresh.close();
  }
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce", storageState: state });
  await context.addCookies([{ name: "lollis_age", value: "1", url: E2E_URL }]);
  return { context, page: await context.newPage() };
}
