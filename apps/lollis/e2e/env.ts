/** Umgebung der Browser-Tests: eigene Datenbank, eigener Port, fester Testschlüssel. */
const adminUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL ?? "postgres://einsdrei:einsdrei@localhost:5432/einsdrei";

export const E2E_DATABASE = "lollis_e2e";
export const E2E_URL = "http://localhost:3100";

function withDatabase(url: string, name: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${name}`;
  return parsed.toString();
}

export const ADMIN_DATABASE_URL = adminUrl;

export const E2E_MEDIA_DIR = ".media-e2e";

export const E2E_ENV = {
  DATABASE_URL: withDatabase(adminUrl, E2E_DATABASE),
  MEDIA_DIR: E2E_MEDIA_DIR,
  EINSDREI_SECRET: "e2e-geheimnis-e2e-geheimnis-e2e-geheimnis",
  PUBLIC_URL: E2E_URL,
};
