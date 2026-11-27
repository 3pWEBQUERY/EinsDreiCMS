import { readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseRenames, runCli, type CliIo } from "../src/cli/run.js";
import { createTestDatabase, tempDir, type TestDatabase } from "./helpers/db.js";

const SOURCE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/index.ts");

function configSource(extraField = ""): string {
  return `import { defineCollection, defineConfig, field } from ${JSON.stringify(SOURCE)};
export default defineConfig({
  collections: [defineCollection({ slug: "pages", fields: { title: field.text({ required: true }) ${extraField} } })],
});
`;
}

describe("Befehl einsdrei", () => {
  let database: TestDatabase;
  let project: { dir: string; remove: () => Promise<void> };
  let output = "";
  let errors = "";
  const io = (): CliIo => ({
    out: (text) => (output += text),
    err: (text) => (errors += text),
    cwd: project.dir,
    env: { DATABASE_URL: database.url },
  });
  const run = async (...args: string[]) => {
    output = "";
    errors = "";
    return runCli(args, io());
  };

  beforeAll(async () => {
    database = await createTestDatabase();
    project = await tempDir();
    await writeFile(path.join(project.dir, "einsdrei.config.ts"), configSource());
  });

  afterAll(async () => {
    await project.remove();
    await database.drop();
  });

  it("erzeugt, prüft und führt Migrationen aus einer TypeScript-Konfiguration aus", async () => {
    expect(await run("migrate:check")).toBe(1);
    expect(await run("migrate:generate")).toBe(0);
    expect(output).toContain("migrations/0001_initial.sql");
    expect(await readdir(path.join(project.dir, "migrations"))).toEqual(["0001_initial.sql", "_snapshot.json"]);
    expect(await run("migrate:check")).toBe(0);
    expect(await run("migrate:generate")).toBe(0);
    expect(output).toContain("Keine Änderungen");

    expect(await run("migrate:status")).toBe(0);
    expect(output).toContain("Ausstehend: 1");
    expect(await run("migrate")).toBe(0);
    expect(output).toContain("0001_initial");
    expect(await run("migrate")).toBe(0);
    expect(output).toContain("Keine ausstehenden Migrationen");
  });

  it("verlangt bei Datenverlust eine Umbenennung oder ausdrückliche Erlaubnis", async () => {
    await writeFile(path.join(project.dir, "einsdrei.config.ts"), configSource().replace("title:", "headline:"));
    expect(await run("migrate:generate")).toBe(1);
    expect(errors).toContain("--rename");
    expect(await run("migrate:generate", "--rename", "pages.title=headline", "--name", "headline")).toBe(0);
    expect(output).toContain("0002_headline.sql");
    expect(await run("migrate")).toBe(0);
  });

  it("meldet fehlende Datenbank-URL, unbekannte Befehle und fehlende Konfiguration", async () => {
    expect(await runCli(["migrate"], { ...io(), env: {} })).toBe(2);
    expect(await run("unbekannt")).toBe(2);
    expect(await run("migrate:generate", "--config", "fehlt.ts")).toBe(1);
    expect(errors).toContain("nicht gefunden");
    expect(await run("--help")).toBe(0);
    expect(output).toContain("migrate:generate");
  });

  it("lädt per Befehl die erste Person ein und gibt den Einladungslink aus", async () => {
    const env = { DATABASE_URL: database.url, EINSDREI_SECRET: "x".repeat(40), PUBLIC_URL: "https://lollis.ch" };
    expect(await runCli(["user:invite", "--email", "chefin@example.ch", "--role", "admin"], { ...io(), env: { DATABASE_URL: database.url } })).toBe(2);
    expect(await runCli(["user:invite", "--email", "chefin@example.ch", "--role", "admin", "--name", "Chefin"], { ...io(), env })).toBe(0);
    expect(output).toContain("Eingeladen: chefin@example.ch (admin)");
    expect(output).toMatch(/https:\/\/lollis\.ch\/admin\/einladung\?token=[\w-]+/);
    expect(await runCli(["user:invite", "--email", "chefin@example.ch", "--role", "admin"], { ...io(), env })).toBe(1);
    expect(errors).toContain("bereits ein Konto");
  });

  it("liest Umbenennungen für Tabellen und Spalten", () => {
    expect(parseRenames(["faqs=questions", "pages.title=headline"])).toEqual({
      tables: { faqs: "questions" },
      columns: { "pages.title": "headline" },
    });
    expect(() => parseRenames(["kaputt"])).toThrow(/Ungültige Umbenennung/);
  });
});
