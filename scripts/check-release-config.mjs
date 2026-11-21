#!/usr/bin/env node
// Vorabprüfung vor einem Release. Schlägt mit klaren deutschen Hinweisen fehl, statt unsignierte
// oder halb konfigurierte Updates zu veröffentlichen.
//   CI:     TAG=v1.0.1 TAURI_SIGNING_PRIVATE_KEY=… node scripts/check-release-config.mjs
//   Lokal:  pnpm check:release -- --local   (überspringt die Secret-Prüfung)
import { readFileSync } from "node:fs";
import { checkReleaseConfig } from "./lib/release-validation.mjs";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const local = process.argv.includes("--local");
const env = { ...process.env };
if (local) env.TAURI_SIGNING_PRIVATE_KEY = "lokal";

const result = checkReleaseConfig({
  conf: JSON.parse(read("src-tauri/tauri.conf.json")),
  packageJson: JSON.parse(read("package.json")),
  cargoToml: read("src-tauri/Cargo.toml"),
  tag: process.env.TAG || undefined,
  env,
});

if (!result.ok) {
  console.error("✖ Release-Konfiguration ist nicht vollständig:\n");
  for (const p of result.problems) console.error(`  • ${p}`);
  console.error("\nSchritt-für-Schritt-Anleitung: docs/AUTO_UPDATE.md");
  process.exit(1);
}
console.log("✔ Release-Konfiguration ist vollständig (Schlüssel, Endpunkt, Versionen).");
