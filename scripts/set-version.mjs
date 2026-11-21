#!/usr/bin/env node
// Setzt die App-Version in package.json, src-tauri/tauri.conf.json und src-tauri/Cargo.toml gleichzeitig.
//   pnpm version:set 1.0.1
import { readFileSync, writeFileSync } from "node:fs";
import { parseSemver } from "./lib/release-validation.mjs";

const version = process.argv[2]?.replace(/^v/, "");
if (!version || !parseSemver(version)) {
  console.error("Aufruf: pnpm version:set X.Y.Z   (SemVer, z. B. 1.0.1 oder 1.1.0-beta.1)");
  process.exit(2);
}
const root = new URL("../", import.meta.url);
const edit = (path, fn) => { const u = new URL(path, root); writeFileSync(u, fn(readFileSync(u, "utf8"))); console.log(`✔ ${path} → ${version}`); };

edit("package.json", (t) => t.replace(/("version"\s*:\s*")[^"]+(")/, `$1${version}$2`));
edit("src-tauri/tauri.conf.json", (t) => t.replace(/("version"\s*:\s*")[^"]+(")/, `$1${version}$2`));
edit("src-tauri/Cargo.toml", (t) => t.replace(/(\[package\][\s\S]*?\nversion\s*=\s*")[^"]+(")/, `$1${version}$2`));
console.log('\nDanach: git commit, dann Tag "v' + version + '" pushen (siehe docs/AUTO_UPDATE.md).');
