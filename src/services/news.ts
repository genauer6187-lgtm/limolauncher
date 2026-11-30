import type { KV } from "./storage";

export interface NewsItem {
  id: string;
  title: string;
  date: string;
  body: string;
  url: string;
}
export type NewsResult =
  | { status: "live"; items: NewsItem[]; fetchedAt: number }
  | { status: "cached"; items: NewsItem[]; fetchedAt: number; error: string }
  | { status: "offline"; error: string };

const CACHE_KEY = "news.cache";

/** "owner/repo" aus der Update-Adresse (…github.com/owner/repo/releases/…). */
export function repoFromEndpoint(url: string): string | null {
  const m = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\//.exec(url);
  return m ? `${m[1]}/${m[2]}` : null;
}

export function cleanNotes(md: string, max = 260): string {
  const text = md
    .replace(/\r/g, "")
    .replace(/^#+\s*/gm, "")
    .replace(/\*\*|__|`/g, "")
    .replace(/^[-*]\s+/gm, "• ")
    .replace(/\n{2,}/g, "\n")
    .trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** Nur veröffentlichte, reguläre Releases; Entwürfe und Test-Builds (Pre-Release) werden übersprungen. */
export function parseReleases(json: unknown): NewsItem[] {
  if (!Array.isArray(json)) throw new Error("Unerwartetes Format der GitHub-Antwort.");
  const out: NewsItem[] = [];
  for (const r of json as Record<string, unknown>[]) {
    if (!r || r.draft === true || r.prerelease === true) continue;
    const url = r.html_url;
    if (typeof r.tag_name !== "string" || typeof r.published_at !== "string" || typeof url !== "string" || !url.startsWith("https://github.com/")) continue;
    out.push({
      id: r.tag_name,
      title: typeof r.name === "string" && r.name.trim() ? r.name.trim() : r.tag_name,
      date: r.published_at,
      body: cleanNotes(typeof r.body === "string" ? r.body : ""),
      url,
    });
  }
  return out.slice(0, 5);
}

type FetchLike = (url: string, init?: { signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
export interface NewsDeps {
  fetch: FetchLike;
  kv: KV;
  repo: string | null;
  now?: () => number;
  timeoutMs?: number;
}

export async function loadNews({ fetch, kv, repo, now = Date.now, timeoutMs = 10_000 }: NewsDeps): Promise<NewsResult> {
  if (!repo) return { status: "offline", error: "Keine Quelle für Neuigkeiten eingerichtet." };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=10`, { signal: ctrl.signal });
    if (!res.ok) throw new Error(res.status === 403 || res.status === 429 ? "GitHub hat die Anfrage vorübergehend begrenzt." : `GitHub antwortete mit Status ${res.status}.`);
    const items = parseReleases(await res.json());
    const fetchedAt = now();
    await kv.set(CACHE_KEY, { fetchedAt, items });
    return { status: "live", items, fetchedAt };
  } catch (e) {
    const error = ctrl.signal.aborted ? "Zeitüberschreitung beim Laden der Neuigkeiten." : e instanceof Error ? e.message : "Neuigkeiten konnten nicht geladen werden.";
    try {
      const c = await kv.get<{ fetchedAt: number; items: NewsItem[] }>(CACHE_KEY);
      if (c && typeof c.fetchedAt === "number" && Array.isArray(c.items)) return { status: "cached", items: c.items.slice(0, 5), fetchedAt: c.fetchedAt, error };
    } catch {
      /* beschädigter Zwischenspeicher */
    }
    return { status: "offline", error };
  } finally {
    clearTimeout(timer);
  }
}
