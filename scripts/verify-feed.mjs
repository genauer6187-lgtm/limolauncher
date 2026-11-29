#!/usr/bin/env node
// Prüft die von tauri-action erzeugte latest.json gegen das Tauri-Schema (Windows x64).
//   node scripts/verify-feed.mjs feed/latest.json --version 1.0.1 --assets feed/assets.txt
import { readFileSync } from "node:fs";
import { validateFeed } from "./lib/release-validation.mjs";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--"));
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
if (!file) { console.error("Aufruf: verify-feed.mjs <latest.json> [--version X.Y.Z] [--assets <datei>]"); process.exit(2); }

let feed;
try { feed = JSON.parse(readFileSync(file, "utf8")); }
catch (e) { console.error(`✖ ${file} ist kein lesbares JSON: ${e.message}`); process.exit(1); }

const assets = opt("--assets");
const assetNames = assets ? readFileSync(assets, "utf8").split(/\r?\n/).map((s) => s.trim()).filter(Boolean) : undefined;
const result = validateFeed(feed, { expectedVersion: opt("--version"), assetNames });
if (!result.ok) {
  console.error("✖ Update-Feed ist fehlerhaft:\n");
  for (const p of result.problems) console.error(`  • ${p}`);
  process.exit(1);
}
if (args.includes("--download-check")) {
  // Wie die App: Datei OHNE Anmeldung laden und prüfen, dass es ein Windows-Programm ist ("MZ") und plausibel groß.
  for (const [target, p] of Object.entries(feed.platforms)) {
    const res = await fetch(p.url, { headers: { Accept: "application/octet-stream" }, redirect: "follow" });
    const buf = new Uint8Array(await res.arrayBuffer());
    const ok = res.ok && buf.length > 1_000_000 && buf[0] === 0x4d && buf[1] === 0x5a;
    if (!ok) { console.error(`✖ Anonymer Download für ${target} fehlgeschlagen (HTTP ${res.status}, ${buf.length} Bytes, Anfang ${buf[0]?.toString(16)} ${buf[1]?.toString(16)}).`); process.exit(1); }
    console.log(`✔ Anonymer Download ${target}: ${(buf.length / 1048576).toFixed(1)} MB, gültiges Windows-Programm.`);
  }
}
console.log(`✔ Update-Feed ist gültig (Version ${feed.version}, windows-x86_64, Signatur vorhanden).`);
