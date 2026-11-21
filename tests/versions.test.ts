import { describe, expect, it } from "vitest";
import { loadVersions, parseManifest } from "../src/services/versions";
import { memoryKV } from "../src/services/storage";

const T = "https://piston-meta.mojang.com/v1/packages/abc/x.json";
const manifest = {
  latest: { release: "1.21.1", snapshot: "24w40a" },
  versions: [
    { id: "24w40a", type: "snapshot", url: T, releaseTime: "2024-10-01T00:00:00+00:00" },
    { id: "1.21.1", type: "release", url: T, releaseTime: "2024-08-08T00:00:00+00:00" },
    { id: "böse", type: "release", url: "https://evil.example/x.json", releaseTime: "2024-01-01T00:00:00+00:00" },
    { id: "kaputt", type: "unbekannt", url: T, releaseTime: "x" },
  ],
};
const ok = (body: unknown) => async () => ({ ok: true, status: 200, json: async () => body });

describe("Versionsmanifest", () => {
  it("übernimmt nur gültige Einträge von vertrauenswürdigen Mojang-Hosts", () => {
    const d = parseManifest(manifest);
    expect(d.versions.map((v) => v.id)).toEqual(["24w40a", "1.21.1"]);
    expect(d.latestRelease).toBe("1.21.1");
  });
  it("lehnt unbrauchbare Manifeste ab", () => {
    expect(() => parseManifest(null)).toThrow();
    expect(() => parseManifest({ latest: {}, versions: [] })).toThrow();
  });
  it("lädt live und speichert einen Zwischenspeicher", async () => {
    const kv = memoryKV();
    const r = await loadVersions({ fetch: ok(manifest), kv, now: () => 42 });
    expect(r).toMatchObject({ status: "live", fetchedAt: 42 });
    expect(await kv.get("versions.cache")).toBeDefined();
  });
  it("fällt offline auf den Zwischenspeicher zurück", async () => {
    const kv = memoryKV();
    await loadVersions({ fetch: ok(manifest), kv, now: () => 42 });
    const r = await loadVersions({ fetch: async () => { throw new Error("Network down"); }, kv });
    expect(r).toMatchObject({ status: "cached", fetchedAt: 42, error: "Network down" });
  });
  it("meldet offline ohne Zwischenspeicher und bei HTTP-Fehlern", async () => {
    expect((await loadVersions({ fetch: async () => { throw new Error("x"); }, kv: memoryKV() })).status).toBe("offline");
    const r = await loadVersions({ fetch: async () => ({ ok: false, status: 503, json: async () => ({}) }), kv: memoryKV() });
    expect(r).toMatchObject({ status: "offline", error: expect.stringContaining("503") });
  });
  it("bricht bei Zeitüberschreitung ab", async () => {
    const hang = (_u: string, init?: { signal?: AbortSignal }) => new Promise<never>((_, rej) => init?.signal?.addEventListener("abort", () => rej(new Error("aborted"))));
    const r = await loadVersions({ fetch: hang, kv: memoryKV(), timeoutMs: 20 });
    expect(r).toMatchObject({ status: "offline", error: expect.stringContaining("Zeitüberschreitung") });
  });
});
