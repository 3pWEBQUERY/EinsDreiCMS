#!/usr/bin/env node
/**
 * Setzt eine neue Version für alle Pakete (Kern, Verwaltung, Editor, Module, Generator):
 *   pnpm release 1.0.1
 * Danach einchecken und pushen; die Veröffentlichung übernimmt .github/workflows/release.yml.
 */
import { readFileSync, writeFileSync } from "node:fs";

const version = process.argv[2];
if (!version || !/^\d+\.\d+\.\d+$/.test(version)) {
  process.stderr.write("Aufruf: pnpm release <version>  (z. B. 1.0.1)\n");
  process.exit(1);
}
for (const dir of ["cms", "cms-admin", "cms-editor", "cms-module-forms", "cms-module-blog", "create-einsdrei"]) {
  const file = `packages/${dir}/package.json`;
  const pkg = JSON.parse(readFileSync(file, "utf8"));
  pkg.version = version;
  writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`);
  process.stdout.write(`${pkg.name} → ${version}\n`);
}
