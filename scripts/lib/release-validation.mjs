// Gemeinsame Logik für App (Updater-Konfiguration erkennen), CI-Prüfungen und Tests.
// Reines ESM ohne Node-Spezifika (nur atob/URL), damit es auch im WebView läuft.

export const PLACEHOLDER = "PLATZHALTER";
export const WINDOWS_TARGET = "windows-x86_64";

const SEMVER =
  /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z.-]+)?$/;

/** @param {string} input @returns {{major:number,minor:number,patch:number,pre:string[]}|null} */
export function parseSemver(input) {
  if (typeof input !== "string") return null;
  const m = SEMVER.exec(input.trim());
  if (!m) return null;
  return { major: +m[1], minor: +m[2], patch: +m[3], pre: m[4] ? m[4].split(".") : [] };
}

/** SemVer-Vergleich nach semver.org. @param {string} a @param {string} b @returns {number} */
export function compareSemver(a, b) {
  const x = parseSemver(a);
  const y = parseSemver(b);
  if (!x || !y) throw new Error(`Ungültige Version: ${!x ? a : b}`);
  for (const k of /** @type {const} */ (["major", "minor", "patch"])) {
    if (x[k] !== y[k]) return x[k] < y[k] ? -1 : 1;
  }
  if (!x.pre.length && !y.pre.length) return 0;
  if (!x.pre.length) return 1; // Release > Pre-Release
  if (!y.pre.length) return -1;
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i];
    const q = y.pre[i];
    if (p === undefined) return -1;
    if (q === undefined) return 1;
    const pn = /^\d+$/.test(p);
    const qn = /^\d+$/.test(q);
    if (pn && qn) {
      if (+p !== +q) return +p < +q ? -1 : 1;
    } else if (pn !== qn) {
      return pn ? -1 : 1;
    } else if (p !== q) {
      return p < q ? -1 : 1;
    }
  }
  return 0;
}

/** Dekodiert Base64 zu Text oder null. @param {unknown} s @returns {string|null} */
function decodeB64(s) {
  if (typeof s !== "string" || !s.trim() || !/^[A-Za-z0-9+/=\s]+$/.test(s)) return null;
  try {
    return atob(s.replace(/\s+/g, ""));
  } catch {
    return null;
  }
}

/** Minisign-Container (Tauri-Schlüssel und -Signaturen): Base64 von Text, beginnt mit "untrusted comment:". */
function looksLikeMinisign(value) {
  const text = decodeB64(value);
  if (!text) return false;
  const lines = text.split("\n").filter(Boolean);
  return text.startsWith("untrusted comment:") && lines.length >= 2;
}

export const isPlaceholder = (v) => typeof v === "string" && (v.includes(PLACEHOLDER) || /[<>]/.test(v));

/**
 * Prüft den Updater-Teil von tauri.conf.json.
 * @param {any} conf @returns {{ok:boolean, problems:string[]}}
 */
export function validateUpdaterConfig(conf) {
  const problems = [];
  const u = conf?.plugins?.updater;
  if (!u) return { ok: false, problems: ["plugins.updater fehlt in tauri.conf.json."] };
  if (conf?.bundle?.createUpdaterArtifacts !== true)
    problems.push("bundle.createUpdaterArtifacts muss true sein.");
  if (u.dangerousInsecureTransportProtocol === true)
    problems.push("dangerousInsecureTransportProtocol darf nicht aktiviert sein.");
  if (typeof u.pubkey !== "string" || !u.pubkey.trim() || isPlaceholder(u.pubkey)) {
    problems.push("plugins.updater.pubkey ist noch ein Platzhalter – öffentlichen Schlüssel eintragen.");
  } else if (!looksLikeMinisign(u.pubkey)) {
    problems.push("plugins.updater.pubkey ist kein gültiger Tauri-/Minisign-Schlüssel (Inhalt der .pub-Datei, kein Dateipfad).");
  }
  const eps = u.endpoints;
  if (!Array.isArray(eps) || eps.length === 0) {
    problems.push("plugins.updater.endpoints ist leer.");
  } else {
    for (const ep of eps) {
      if (typeof ep !== "string" || isPlaceholder(ep)) {
        problems.push(`Update-Endpunkt enthält noch einen Platzhalter: ${ep}`);
        continue;
      }
      let url;
      try {
        url = new URL(ep.replace(/\{\{[^}]+\}\}/g, "x"));
      } catch {
        problems.push(`Update-Endpunkt ist keine gültige URL: ${ep}`);
        continue;
      }
      if (url.protocol !== "https:") problems.push(`Update-Endpunkt muss HTTPS nutzen: ${ep}`);
    }
  }
  return { ok: problems.length === 0, problems };
}

/**
 * Prüft einen Update-Feed (latest.json) nach dem Tauri-Schema für Windows x64.
 * @param {any} feed
 * @param {{expectedVersion?:string, assetNames?:string[]}} [opts]
 * @returns {{ok:boolean, problems:string[]}}
 */
export function validateFeed(feed, opts = {}) {
  const problems = [];
  if (!feed || typeof feed !== "object" || Array.isArray(feed))
    return { ok: false, problems: ["Feed ist kein JSON-Objekt."] };
  if (!parseSemver(feed.version)) problems.push(`Feld "version" ist keine gültige SemVer-Version: ${feed.version}`);
  else if (opts.expectedVersion && compareSemver(feed.version, opts.expectedVersion) !== 0)
    problems.push(`Feed-Version ${feed.version} passt nicht zur erwarteten Version ${opts.expectedVersion}.`);
  if (feed.pub_date !== undefined && (typeof feed.pub_date !== "string" || Number.isNaN(Date.parse(feed.pub_date))))
    problems.push('Feld "pub_date" muss ein RFC-3339-Datum sein.');
  const p = feed.platforms?.[WINDOWS_TARGET];
  if (!p || typeof p !== "object") {
    problems.push(`platforms["${WINDOWS_TARGET}"] fehlt.`);
  } else {
    let url = null;
    try {
      url = new URL(p.url);
    } catch {
      problems.push(`platforms["${WINDOWS_TARGET}"].url ist keine gültige URL.`);
    }
    if (url) {
      if (url.protocol !== "https:") problems.push("Download-URL muss HTTPS nutzen.");
      if (url.hostname === "api.github.com" && /\/releases\/assets\/\d+$/.test(url.pathname))
        problems.push("Download-URL ist ein GitHub-API-Link (typisch für PRIVATE Repositories) und funktioniert ohne Anmeldung nicht: Repository öffentlich stellen und neu veröffentlichen.");
      else if (!/\.(exe|msi)$/i.test(url.pathname)) problems.push("Download-URL zeigt nicht auf einen Windows-Installer (.exe/.msi).");
      if (opts.assetNames) {
        const name = decodeURIComponent(url.pathname.split("/").pop() ?? "");
        if (!opts.assetNames.includes(name))
          problems.push(`Die Datei "${name}" aus dem Feed existiert nicht unter den Release-Assets.`);
      }
    }
    if (isPlaceholder(p.signature) || !looksLikeMinisign(p.signature))
      problems.push("Signatur fehlt oder ist kein Inhalt einer echten .sig-Datei.");
  }
  return { ok: problems.length === 0, problems };
}

/** Liest die Version aus dem [package]-Abschnitt einer Cargo.toml. @param {string} toml */
export function cargoVersion(toml) {
  const pkg = /\[package\][\s\S]*?(?=\n\[|$)/.exec(toml)?.[0] ?? "";
  return /^version\s*=\s*"([^"]+)"/m.exec(pkg)?.[1] ?? null;
}

/**
 * Gesamtprüfung vor einem Release (läuft in CI und lokal).
 * @param {{conf:any, packageJson:any, cargoToml:string, tag?:string, env?:Record<string,string|undefined>}} input
 */
export function checkReleaseConfig({ conf, packageJson, cargoToml, tag, env = {} }) {
  const problems = [...validateUpdaterConfig(conf).problems];
  const versions = { "tauri.conf.json": conf?.version, "package.json": packageJson?.version, "Cargo.toml": cargoVersion(cargoToml) };
  const distinct = new Set(Object.values(versions));
  if (distinct.size !== 1 || !parseSemver([...distinct][0]))
    problems.push(`Versionen sind nicht synchron/gültig: ${JSON.stringify(versions)}. Mit "pnpm version:set X.Y.Z" angleichen.`);
  else if (tag && tag.replace(/^v/, "") !== [...distinct][0])
    problems.push(`Git-Tag "${tag}" passt nicht zur App-Version ${[...distinct][0]}.`);
  if (!env.TAURI_SIGNING_PRIVATE_KEY?.trim())
    problems.push("GitHub-Secret TAURI_SIGNING_PRIVATE_KEY fehlt – ohne Signierschlüssel wird kein Update-Release gebaut.");
  const gh = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\//i.exec(conf?.plugins?.updater?.endpoints?.[0] ?? "");
  if (gh && env.GITHUB_REPOSITORY && `${gh[1]}/${gh[2]}`.toLowerCase() !== env.GITHUB_REPOSITORY.toLowerCase())
    problems.push(`Update-Endpunkt zeigt auf ${gh[1]}/${gh[2]}, der Build läuft aber in ${env.GITHUB_REPOSITORY}.`);
  return { ok: problems.length === 0, problems };
}

/**
 * tauri-action schreibt GitHub-API-Links (…/releases/assets/<id>) in den Feed. Direkte Download-Links
 * (…/releases/download/<tag>/<datei>) sind robuster (kein API-Limit). Ersetzt die Links anhand der Asset-Liste
 * (`gh release view --json assets`: je Eintrag `apiUrl`, `url`).
 * @param {any} feed @param {{apiUrl:string, url:string}[]} assets @returns {{feed:any, changed:number}}
 */
export function rewriteFeedUrls(feed, assets) {
  const byApi = new Map(assets.map((a) => [a.apiUrl, a.url]));
  let changed = 0;
  for (const p of Object.values(feed?.platforms ?? {})) {
    const direct = byApi.get(p?.url);
    if (direct) {
      p.url = direct;
      changed++;
    }
  }
  return { feed, changed };
}
