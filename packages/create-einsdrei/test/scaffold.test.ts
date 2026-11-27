import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { scaffold, slugify } from "../src/index.js";

describe("create-einsdrei", () => {
  let dir = "";

  afterEach(async () => {
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("legt ein Projekt an: Name und Kern-Version gesetzt, Dateien für npm umbenannt", async () => {
    dir = await mkdtemp(path.join(tmpdir(), "einsdrei-neu-"));
    const target = path.join(dir, "zahnarzt");
    const files = scaffold({ target, name: "Zahnarzt Müller", version: "1.2.3" });
    expect(files).toEqual(expect.arrayContaining([".npmrc", ".gitignore", ".env.example", "einsdrei.config.ts", "package.json", "pnpm-workspace.yaml", "src/cms.ts", "app/(site)/layout.tsx"]));
    expect(files).not.toContain("_npmrc");
    const pkg = JSON.parse(await readFile(path.join(target, "package.json"), "utf8")) as { name: string; dependencies: Record<string, string> };
    expect(pkg.name).toBe("zahnarzt-muller");
    expect(pkg.dependencies["@einsdrei/cms"]).toBe("npm:@3pwebquery/einsdrei-cms@^1.2.3");
    expect(await readFile(path.join(target, "src/cms.ts"), "utf8")).toContain('siteName: "Zahnarzt Müller"');
    expect(await readFile(path.join(target, ".env.example"), "utf8")).toContain("localhost:5432/zahnarzt_muller");
    expect(await readFile(path.join(target, ".npmrc"), "utf8")).toContain("@3pwebquery:registry=https://npm.pkg.github.com");
  });

  it("überschreibt nie einen Ordner mit Inhalt", async () => {
    dir = await mkdtemp(path.join(tmpdir(), "einsdrei-neu-"));
    await writeFile(path.join(dir, "wichtig.txt"), "bleibt");
    expect(() => scaffold({ target: dir, name: "X", version: "1.0.0" })).toThrow(/nicht leer/);
    expect(await readFile(path.join(dir, "wichtig.txt"), "utf8")).toBe("bleibt");
    expect(slugify("Über uns & mehr")).toBe("uber-uns-mehr");
  });
});
