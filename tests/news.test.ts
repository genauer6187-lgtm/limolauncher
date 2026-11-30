import { describe, expect, it } from "vitest";
import { cleanNotes, loadNews, parseReleases, repoFromEndpoint } from "../src/services/news";
import { memoryKV } from "../src/services/storage";

const rel = (over: Record<string, unknown> = {}) => ({ tag_name: "v0.2.0", name: "LimoLauncher 0.2.0", published_at: "2026-11-29T10:00:00Z", html_url: "https://github.com/o/r/releases/tag/v0.2.0", body: "## Neu\n- **Startbildschirm** wie bei Discord\n- Tipps", draft: false, prerelease: false, ...over });
const ok = (body: unknown) => async () => ({ ok: true, status: 200, json: async () => body });

describe("Neuigkeiten aus GitHub", () => {
  it("liest die Repository-Adresse aus der Update-Adresse", () => {
    expect(repoFromEndpoint("https://github.com/o/r/releases/latest/download/latest.json")).toBe("o/r");
    expect(repoFromEndpoint("https://example.com/x")).toBeNull();
  });
  it("macht aus Markdown lesbaren Text und kürzt lange Texte", () => {
    expect(cleanNotes("## Neu\n- **Fett** und `Code`")).toBe("Neu\n• Fett und Code");
    expect(cleanNotes("x".repeat(500)).length).toBeLessThanOrEqual(260);
  });
  it("übernimmt nur veröffentlichte, reguläre Releases mit GitHub-Link", () => {
    const items = parseReleases([rel(), rel({ tag_name: "build-2", prerelease: true }), rel({ tag_name: "v0.0.9", draft: true }), rel({ tag_name: "v0.1.0", html_url: "https://evil.example/x" }), { kaputt: 1 }, null]);
    expect(items.map((i) => i.id)).toEqual(["v0.2.0"]);
    expect(items[0]).toMatchObject({ title: "LimoLauncher 0.2.0", body: "Neu\n• Startbildschirm wie bei Discord\n• Tipps" });
    expect(() => parseReleases({})).toThrow();
  });
  it("lädt live und speichert einen Zwischenspeicher", async () => {
    const kv = memoryKV();
    const r = await loadNews({ fetch: ok([rel()]), kv, repo: "o/r", now: () => 7 });
    expect(r).toMatchObject({ status: "live", fetchedAt: 7 });
    expect(await kv.get("news.cache")).toBeDefined();
  });
  it("zeigt offline den Zwischenspeicher, sonst eine ehrliche Meldung", async () => {
    const kv = memoryKV();
    await loadNews({ fetch: ok([rel()]), kv, repo: "o/r", now: () => 7 });
    const down = async () => { throw new Error("Network down"); };
    expect(await loadNews({ fetch: down, kv, repo: "o/r" })).toMatchObject({ status: "cached", fetchedAt: 7 });
    expect(await loadNews({ fetch: down, kv: memoryKV(), repo: "o/r" })).toMatchObject({ status: "offline" });
    expect((await loadNews({ fetch: ok([]), kv: memoryKV(), repo: null })).status).toBe("offline");
  });
  it("meldet das GitHub-Limit verständlich", async () => {
    const limited = async () => ({ ok: false, status: 403, json: async () => ({}) });
    const r = await loadNews({ fetch: limited, kv: memoryKV(), repo: "o/r" });
    expect(r).toMatchObject({ status: "offline", error: expect.stringContaining("begrenzt") });
  });
  it("bricht bei Zeitüberschreitung ab", async () => {
    const hang = (_u: string, init?: { signal?: AbortSignal }) => new Promise<never>((_, rej) => init?.signal?.addEventListener("abort", () => rej(new Error("aborted"))));
    const r = await loadNews({ fetch: hang, kv: memoryKV(), repo: "o/r", timeoutMs: 20 });
    expect(r).toMatchObject({ status: "offline", error: expect.stringContaining("Zeitüberschreitung") });
  });
});
