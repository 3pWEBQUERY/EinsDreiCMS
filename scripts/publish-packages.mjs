#!/usr/bin/env node
/**
 * Veröffentlicht die Pakete in GitHub Packages – nur Versionen, die es dort noch nicht gibt.
 * Läuft in .github/workflows/release.yml (NODE_AUTH_TOKEN = GITHUB_TOKEN mit «packages: write»).
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const REGISTRY = "https://npm.pkg.github.com";
// Reihenfolge: zuerst, wovon andere abhängen.
const ORDER = ["cms", "cms-admin", "cms-editor", "cms-module-forms", "cms-module-blog", "create-einsdrei"];

function published(name, version) {
  try {
    execFileSync("npm", ["view", `${name}@${version}`, "version", "--registry", REGISTRY], { stdio: ["ignore", "pipe", "ignore"] });
    return true;
  } catch {
    return false;
  }
}

for (const dir of ORDER) {
  const { name, version } = JSON.parse(readFileSync(`packages/${dir}/package.json`, "utf8"));
  if (published(name, version)) {
    process.stdout.write(`${name}@${version}: schon veröffentlicht\n`);
    continue;
  }
  execFileSync("pnpm", ["publish", "--no-git-checks", "--access", "restricted"], { cwd: `packages/${dir}`, stdio: "inherit" });
  process.stdout.write(`${name}@${version}: veröffentlicht\n`);
}
