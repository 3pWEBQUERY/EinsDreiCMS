import path from "node:path";
import { createCms, localMediaStorage, OutboxMailer } from "@einsdrei/cms";
import { expect, type Page } from "@playwright/test";
import config from "../einsdrei.config";
import { E2E_ENV } from "./env";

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
