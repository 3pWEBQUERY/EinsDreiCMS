import { defineConfig, devices } from "@playwright/test";
import { E2E_ENV, E2E_URL } from "./e2e/env";

/**
 * Browser-Tests des Verwaltungsbereichs gegen eine echte Postgres-Datenbank (lollis_e2e).
 * Start: pnpm --filter lollis e2e  (baut die App und startet sie auf Port 3100)
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? "list" : [["list"]],
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: E2E_URL,
    locale: "de-CH",
    timezoneId: "Europe/Zurich",
    trace: "off",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: "pnpm exec next build && pnpm exec next start -p 3100",
    url: `${E2E_URL}/admin/anmelden`,
    reuseExistingServer: false,
    timeout: 240_000,
    env: { ...E2E_ENV, NEXT_TELEMETRY_DISABLED: "1" },
  },
});
