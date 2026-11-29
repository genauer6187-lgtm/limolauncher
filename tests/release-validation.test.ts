import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cargoVersion, checkReleaseConfig, rewriteFeedUrls, validateFeed, validateUpdaterConfig } from "../scripts/lib/release-validation.mjs";
import { fakePubkey, goodFeed } from "./helpers";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const shippedConf = JSON.parse(read("src-tauri/tauri.conf.json"));
const goodConf = () => ({
  version: "1.2.3",
  bundle: { createUpdaterArtifacts: true },
  plugins: { updater: { pubkey: fakePubkey(), endpoints: ["https://github.com/o/r/releases/latest/download/latest.json"] } },
});
const cargo = (v: string) => `[package]\nname = "x"\nversion = "${v}"\n\n[dependencies]\nfoo = { version = "9.9.9" }\n`;

describe("Updater-Konfiguration", () => {
  it("akzeptiert eine vollständige Konfiguration", () => expect(validateUpdaterConfig(goodConf())).toEqual({ ok: true, problems: [] }));
  it("erkennt Platzhalter für Schlüssel und Endpunkt", () => {
    const placeholder = JSON.parse(JSON.stringify(shippedConf));
    placeholder.plugins.updater.pubkey = "PLATZHALTER_OEFFENTLICHER_SCHLUESSEL";
    placeholder.plugins.updater.endpoints = ["https://github.com/PLATZHALTER_OWNER/PLATZHALTER_REPO/releases/latest/download/latest.json"];
    const r = validateUpdaterConfig(placeholder);
    expect(r.ok).toBe(false);
    expect(r.problems.some((p) => p.includes("pubkey"))).toBe(true);
    expect(r.problems.some((p) => p.includes("Endpunkt"))).toBe(true);
  });
  it("die ausgelieferte Konfiguration ist vollständig (echter Schlüssel, GitHub-Feed per HTTPS)", () => {
    expect(validateUpdaterConfig(shippedConf)).toEqual({ ok: true, problems: [] });
    expect(shippedConf.plugins.updater.endpoints[0]).toMatch(/^https:\/\/github\.com\/[^/]+\/[^/]+\/releases\/latest\/download\/latest\.json$/);
  });
  it("lehnt HTTP, fehlende Artefakte und Dateipfade als Schlüssel ab", () => {
    const http = goodConf(); http.plugins.updater.endpoints = ["http://example.com/latest.json"];
    expect(validateUpdaterConfig(http).problems.join()).toMatch(/HTTPS/);
    const noArt = goodConf(); noArt.bundle.createUpdaterArtifacts = false;
    expect(validateUpdaterConfig(noArt).ok).toBe(false);
    const path = goodConf(); path.plugins.updater.pubkey = "C:\\keys\\limo.key.pub";
    expect(validateUpdaterConfig(path).ok).toBe(false);
  });
  it("lehnt das Abschalten der TLS-Pflicht ab", () => {
    const c = goodConf() as any; c.plugins.updater.dangerousInsecureTransportProtocol = true;
    expect(validateUpdaterConfig(c).ok).toBe(false);
  });
});

describe("Feed (latest.json)", () => {
  it("akzeptiert einen passenden Feed", () => expect(validateFeed(goodFeed(), { expectedVersion: "1.2.3", assetNames: ["LimoLauncher_1.2.3_x64-setup.exe"] }).ok).toBe(true));
  it("lehnt die Beispielvorlage mit Platzhaltern ab", () => expect(validateFeed(JSON.parse(read("docs/latest.example.json"))).ok).toBe(false));
  it("erkennt ungültige/inkompatible Feeds", () => {
    expect(validateFeed("kaputt").ok).toBe(false);
    expect(validateFeed(goodFeed({ platforms: {} })).problems.join()).toMatch(/windows-x86_64/);
    expect(validateFeed(goodFeed({ version: "neu" })).ok).toBe(false);
    expect(validateFeed(goodFeed(), { expectedVersion: "1.2.4" }).problems.join()).toMatch(/passt nicht/);
  });
  it("erkennt erfundene oder fehlende Signaturen und unsichere URLs", () => {
    const feed = goodFeed();
    const p = (feed.platforms as any)["windows-x86_64"];
    expect(validateFeed({ ...feed, platforms: { "windows-x86_64": { ...p, signature: "irgendwas" } } }).ok).toBe(false);
    expect(validateFeed({ ...feed, platforms: { "windows-x86_64": { ...p, signature: "" } } }).ok).toBe(false);
    expect(validateFeed({ ...feed, platforms: { "windows-x86_64": { ...p, url: p.url.replace("https", "http") } } }).ok).toBe(false);
  });
  it("erkennt GitHub-API-Links aus privaten Repositories", () => {
    const feed = goodFeed();
    const p = (feed.platforms as any)["windows-x86_64"];
    const r = validateFeed({ ...feed, platforms: { "windows-x86_64": { ...p, url: "https://api.github.com/repos/o/r/releases/assets/805770244" } } });
    expect(r.ok).toBe(false);
    expect(r.problems.join()).toMatch(/PRIVATE/);
  });
  it("erkennt Verweise auf nicht vorhandene Release-Dateien", () =>
    expect(validateFeed(goodFeed(), { assetNames: ["anderes.exe"] }).problems.join()).toMatch(/existiert nicht/));
});

describe("Feed auf direkte Download-Links umstellen", () => {
  const api = "https://api.github.com/repos/o/r/releases/assets/805770244";
  const direct = "https://github.com/o/r/releases/download/v1.2.3/LimoLauncher_1.2.3_x64-setup.exe";
  it("ersetzt API-Links durch direkte Links und der Feed wird gültig", () => {
    const feed = goodFeed();
    (feed.platforms as any)["windows-x86_64"].url = api;
    (feed.platforms as any)["windows-x86_64-nsis"] = { signature: (feed.platforms as any)["windows-x86_64"].signature, url: api };
    expect(validateFeed(feed).ok).toBe(false);
    const r = rewriteFeedUrls(feed, [{ apiUrl: api, url: direct }, { apiUrl: "x", url: "y" }]);
    expect(r.changed).toBe(2);
    expect(validateFeed(r.feed, { expectedVersion: "1.2.3", assetNames: ["LimoLauncher_1.2.3_x64-setup.exe"] }).ok).toBe(true);
  });
  it("lässt unbekannte oder bereits direkte Links unverändert", () => {
    const feed = goodFeed();
    expect(rewriteFeedUrls(feed, [{ apiUrl: api, url: direct }]).changed).toBe(0);
  });
});

describe("Release-Vorabprüfung", () => {
  const input = (over: Record<string, unknown> = {}) => ({ conf: goodConf(), packageJson: { version: "1.2.3" }, cargoToml: cargo("1.2.3"), tag: "v1.2.3", env: { TAURI_SIGNING_PRIVATE_KEY: "geheim", GITHUB_REPOSITORY: "o/r" }, ...over });
  it("besteht bei korrekter Konfiguration", () => expect(checkReleaseConfig(input())).toEqual({ ok: true, problems: [] }));
  it("meldet fehlendes Secret verständlich", () => expect(checkReleaseConfig(input({ env: {} })).problems.join()).toMatch(/TAURI_SIGNING_PRIVATE_KEY/));
  it("meldet Tag/Version-Konflikte und unsynchrone Versionen", () => {
    expect(checkReleaseConfig(input({ tag: "v1.2.4" })).problems.join()).toMatch(/Tag/);
    expect(checkReleaseConfig(input({ packageJson: { version: "1.2.2" } })).problems.join()).toMatch(/synchron/);
  });
  it("meldet ein falsches Repository im Update-Endpunkt", () =>
    expect(checkReleaseConfig(input({ env: { TAURI_SIGNING_PRIVATE_KEY: "x", GITHUB_REPOSITORY: "fremd/repo" } })).problems.join()).toMatch(/fremd\/repo/));
  it("liest die Cargo-Version nur aus [package]", () => {
    expect(cargoVersion(cargo("0.4.2"))).toBe("0.4.2");
    expect(cargoVersion(read("src-tauri/Cargo.toml"))).toBe(shippedConf.version);
  });
  it("Versionen in package.json, tauri.conf.json und Cargo.toml sind synchron", () =>
    expect(new Set([JSON.parse(read("package.json")).version, shippedConf.version, cargoVersion(read("src-tauri/Cargo.toml"))]).size).toBe(1));
});
