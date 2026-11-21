import { isTauri } from "./runtime";
import type { KV } from "./storage";

export type VersionType = "release" | "snapshot" | "old_beta" | "old_alpha";
export interface McVersion {
  id: string;
  type: VersionType;
  releaseTime: string;
  url: string;
}
export interface VersionData {
  latestRelease: string;
  latestSnapshot: string;
  versions: McVersion[];
}

/** Offizielles Versionsmanifest (Mojang). */
export const MANIFEST_URL = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";
const TRUSTED = /^https:\/\/(?:piston-meta|launchermeta)\.mojang\.com\//;
const TYPES = new Set<string>(["release", "snapshot", "old_beta", "old_alpha"]);
const CACHE_KEY = "versions.cache";
const CACHE_LIMIT = 200;

export function parseManifest(json: unknown): VersionData {
  const j = json as { latest?: { release?: unknown; snapshot?: unknown }; versions?: unknown };
  if (!j || typeof j !== "object" || !Array.isArray(j.versions)) throw new Error("Versionsmanifest hat ein unerwartetes Format.");
  const versions: McVersion[] = [];
  for (const v of j.versions as Record<string, unknown>[]) {
    if (typeof v?.id === "string" && typeof v.type === "string" && TYPES.has(v.type) && typeof v.url === "string" && TRUSTED.test(v.url) && typeof v.releaseTime === "string")
      versions.push({ id: v.id, type: v.type as VersionType, releaseTime: v.releaseTime, url: v.url });
  }
  const latestRelease = j.latest?.release;
  const latestSnapshot = j.latest?.snapshot;
  if (versions.length === 0 || typeof latestRelease !== "string" || typeof latestSnapshot !== "string")
    throw new Error("Versionsmanifest enthält keine gültigen Versionen.");
  return { latestRelease, latestSnapshot, versions };
}

export type VersionsResult =
  | { status: "live"; data: VersionData; fetchedAt: number }
  | { status: "cached"; data: VersionData; fetchedAt: number; error: string }
  | { status: "offline"; error: string };

type FetchLike = (url: string, init?: { signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export interface VersionsDeps {
  fetch: FetchLike;
  kv: KV;
  now?: () => number;
  timeoutMs?: number;
}

export async function loadVersions({ fetch, kv, now = Date.now, timeoutMs = 12_000 }: VersionsDeps): Promise<VersionsResult> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(MANIFEST_URL, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`Server antwortete mit Status ${res.status}.`);
    const full = parseManifest(await res.json());
    // nur Release/Snapshot und die neuesten Einträge zwischenspeichern (Manifest ist nach Datum sortiert)
    const slim: VersionData = { ...full, versions: full.versions.filter((v) => v.type === "release" || v.type === "snapshot").slice(0, CACHE_LIMIT) };
    const fetchedAt = now();
    await kv.set(CACHE_KEY, { fetchedAt, data: slim });
    return { status: "live", data: full, fetchedAt };
  } catch (e) {
    const error = ctrl.signal.aborted ? "Zeitüberschreitung beim Laden der Versionen." : e instanceof Error ? e.message : "Versionen konnten nicht geladen werden.";
    try {
      const cached = await kv.get<{ fetchedAt: number; data: unknown }>(CACHE_KEY);
      if (cached && typeof cached.fetchedAt === "number") return { status: "cached", data: parseManifest({ latest: { release: (cached.data as VersionData).latestRelease, snapshot: (cached.data as VersionData).latestSnapshot }, versions: (cached.data as VersionData).versions }), fetchedAt: cached.fetchedAt, error };
    } catch {
      /* beschädigter Cache wird ignoriert */
    }
    return { status: "offline", error };
  } finally {
    clearTimeout(timer);
  }
}

/** Im Desktop über das HTTP-Plugin (umgeht CORS, nur erlaubte Mojang-Hosts), im Browser per normalem fetch. */
export async function defaultFetch(): Promise<FetchLike> {
  if (isTauri()) return (await import("@tauri-apps/plugin-http")).fetch as unknown as FetchLike;
  return globalThis.fetch.bind(globalThis) as unknown as FetchLike;
}
