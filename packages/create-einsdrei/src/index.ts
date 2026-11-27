#!/usr/bin/env node
/**
 * Legt ein neues Projekt mit EinsDrei-CMS an:
 *
 *   pnpm dlx @3pwebquery/create-einsdrei <ordner> [--name "Name der Website"] [--install]
 *
 * Kopiert die Vorlage, setzt Name und Version der Kern-Pakete (dieselbe Version wie dieser Befehl)
 * und erzeugt mit `--install` gleich die erste Migration. Ein bestehender, nicht leerer Ordner bleibt unberührt.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const templateDir = path.join(root, "template");

/** Dateien, die npm nicht mitverpackt, liegen mit Unterstrich in der Vorlage. */
const RENAME: Record<string, string> = { _npmrc: ".npmrc", _gitignore: ".gitignore", "_env.example": ".env.example" };
const TEXT = /\.(ts|tsx|json|md|css|yaml|example)$|^_/;

export interface Options {
  target: string;
  name: string;
  version: string;
}

export function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "website"
  );
}

/** Schreibt das Projekt in `options.target`; liefert die angelegten Dateien (relativ). */
export function scaffold(options: Options): string[] {
  const target = path.resolve(options.target);
  if (existsSync(target) && readdirSync(target).length > 0) {
    throw new Error(`Der Ordner «${options.target}» ist nicht leer – bitte einen neuen Ordner angeben.`);
  }
  const slug = slugify(options.name);
  const values: Record<string, string> = { NAME: options.name, SLUG: slug, DB: slug.replace(/-/g, "_"), VERSION: options.version };
  const written: string[] = [];
  const copy = (from: string, to: string) => {
    mkdirSync(to, { recursive: true });
    for (const entry of readdirSync(from)) {
      const source = path.join(from, entry);
      const destination = path.join(to, RENAME[entry] ?? entry);
      if (statSync(source).isDirectory()) {
        copy(source, destination);
        continue;
      }
      const content = readFileSync(source);
      writeFileSync(
        destination,
        TEXT.test(entry) ? content.toString("utf8").replace(/\{\{(\w+)\}\}/g, (match, key: string) => values[key] ?? match) : content,
      );
      written.push(path.relative(target, destination));
    }
  };
  copy(templateDir, target);
  return written.sort();
}

function run(command: string, args: string[], cwd: string): void {
  const result = spawnSync(command, args, { cwd, stdio: "inherit", shell: process.platform === "win32" });
  if (result.status !== 0) {
    throw new Error(`«${command} ${args.join(" ")}» ist fehlgeschlagen.`);
  }
}

function main(argv: string[]): void {
  const positional = argv.filter((arg, index) => !arg.startsWith("--") && argv[index - 1] !== "--name");
  const target = positional[0];
  const nameIndex = argv.indexOf("--name");
  if (!target) {
    process.stderr.write('Aufruf: create-einsdrei <ordner> [--name "Name der Website"] [--install]\n');
    process.exitCode = 1;
    return;
  }
  const name = nameIndex >= 0 && argv[nameIndex + 1] ? (argv[nameIndex + 1] ?? "") : path.basename(path.resolve(target));
  const { version } = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as { version: string };
  const files = scaffold({ target, name, version });
  process.stdout.write(`Projekt «${name}» mit EinsDrei-CMS ${version} angelegt (${String(files.length)} Dateien) in ${target}.\n`);
  if (argv.includes("--install")) {
    run("pnpm", ["install"], target);
    run("pnpm", ["exec", "einsdrei", "migrate:generate", "--name", "initial"], target);
    process.stdout.write("Abhängigkeiten installiert, erste Migration erzeugt.\n");
  }
  process.stdout.write(`\nWeiter:\n  cd ${target}\n  cp .env.example .env.local   (Datenbank, Schlüssel, Adresse eintragen)\n${argv.includes("--install") ? "" : "  pnpm install && pnpm migrate:generate --name initial\n"}  pnpm migrate && pnpm dev\n`);
}

// Als Befehl aufgerufen (auch über den Verweis in node_modules/.bin), nicht beim Import in Tests.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
