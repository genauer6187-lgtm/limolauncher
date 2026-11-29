#!/usr/bin/env node
// Stellt die Download-Links in latest.json auf direkte GitHub-Download-Adressen um.
//   node scripts/fix-feed.mjs feed/latest.json feed/assets.json   (assets.json = Ausgabe von `gh release view TAG --json assets`)
import { readFileSync, writeFileSync } from "node:fs";
import { rewriteFeedUrls } from "./lib/release-validation.mjs";

const [feedFile, assetsFile] = process.argv.slice(2);
if (!feedFile || !assetsFile) { console.error("Aufruf: fix-feed.mjs <latest.json> <assets.json>"); process.exit(2); }
const feed = JSON.parse(readFileSync(feedFile, "utf8"));
const { assets } = JSON.parse(readFileSync(assetsFile, "utf8"));
const { changed } = rewriteFeedUrls(feed, assets);
writeFileSync(feedFile, JSON.stringify(feed, null, 2) + "\n");
console.log(`✔ ${changed} Download-Link(s) auf direkte GitHub-Adressen umgestellt.`);
