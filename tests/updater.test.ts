import { describe, expect, it, vi } from "vitest";
import { UpdateController, classifyUpdateError, type UpdaterDeps } from "../src/services/updater";
import { backendOf, fakeHandle } from "./helpers";

const make = (backend: UpdaterDeps["backend"], over: Partial<UpdaterDeps> = {}) =>
  new UpdateController({ backend, currentVersion: "1.0.0", availability: { available: true }, isGameRunning: () => false, relaunch: async () => undefined, now: () => 1_000, ...over });

describe("Update-Prüfung", () => {
  it("kein Update: Status „aktuell“ und Zeitstempel", async () => {
    const onChecked = vi.fn();
    const c = make(backendOf(async () => null), { onChecked });
    await c.check();
    expect(c.getState()).toMatchObject({ phase: "up-to-date", lastCheckedAt: 1_000 });
    expect(onChecked).toHaveBeenCalledWith(1_000);
  });
  it("neueres Update: Version und Release Notes werden angezeigt", async () => {
    const c = make(backendOf(async () => fakeHandle({ version: "1.1.0", body: "Neu!" })));
    await c.check();
    expect(c.getState()).toMatchObject({ phase: "available", availableVersion: "1.1.0", notes: "Neu!" });
  });
  it("gleiche oder niedrigere Version löst kein Update aus (auch wenn der Feed sie meldet)", async () => {
    for (const v of ["1.0.0", "0.9.0"]) {
      const h = fakeHandle({ version: v });
      const c = make(backendOf(async () => h));
      await c.check();
      expect(c.getState().phase).toBe("up-to-date");
      expect(h.closed).toBe(true);
    }
  });
  it("ungültige Versionsnummer im Feed: Fehler „manifest“", async () => {
    const c = make(backendOf(async () => fakeHandle({ version: "neu" })));
    await c.check();
    expect(c.getState()).toMatchObject({ phase: "error", error: { kind: "manifest" } });
  });
  it("ohne Konfiguration/Desktop wird nie geprüft", async () => {
    const b = backendOf(async () => null);
    const c = make(b, { availability: { available: false, reason: "not-configured", problems: ["x"] } });
    await c.check();
    expect(b.calls).toBe(0);
    expect(c.getState()).toMatchObject({ phase: "unavailable", unavailableReason: "not-configured" });
  });
  it("parallele Prüfungen lösen nur eine Anfrage aus", async () => {
    const b = backendOf(() => new Promise((r) => setTimeout(() => r(null), 10)));
    const c = make(b);
    await Promise.all([c.check(), c.check(), c.check()]);
    expect(b.calls).toBe(1);
  });
});

describe("Fehlerzustände (Prüfung)", () => {
  const cases: [string, string][] = [
    ["error sending request for url (https://x/latest.json)", "network"],
    ["request timed out", "timeout"],
    ["Could not fetch a valid release JSON from the remote", "manifest"],
    ["the platform `windows-x86_64` was not found in the response `platforms` object", "incompatible"],
    ["Signature verification failed", "signature"],
  ];
  it.each(cases)("%s → %s", async (message, kind) => {
    const c = make(backendOf(async () => { throw message; }));
    await c.check();
    expect(c.getState()).toMatchObject({ phase: "error", error: { kind, detail: message } });
    expect(c.getState().error?.message).not.toMatch(/undefined|\[object/);
  });
  it("nach einem Fehler ist eine erneute Prüfung möglich", async () => {
    let fail = true;
    const c = make(backendOf(async () => { if (fail) throw "network error"; return null; }));
    await c.check();
    expect(c.getState().phase).toBe("error");
    fail = false;
    await c.check();
    expect(c.getState().phase).toBe("up-to-date");
  });
  it("unbekannte Fehler bleiben verständlich", () => {
    expect(classifyUpdateError(new Error("???"), "check").kind).toBe("unknown");
    expect(classifyUpdateError("???", "download").kind).toBe("download");
  });
});

describe("Download, Signatur und Installation", () => {
  const available = async (h = fakeHandle(), over: Partial<UpdaterDeps> = {}) => {
    const c = make(backendOf(async () => h), over);
    await c.check();
    return c;
  };
  it("meldet echten Fortschritt und endet bei „bereit“", async () => {
    const seen: number[] = [];
    const c = await available();
    c.subscribe(() => { const p = c.getState().progress; if (p) seen.push(p.downloaded); });
    await c.download();
    expect(c.getState()).toMatchObject({ phase: "ready", progress: { downloaded: 300, total: 300 } });
    expect(seen.at(-1)).toBe(300);
  });
  it("ungültige Signatur: abgelehnt, nie „bereit“, nichts installierbar", async () => {
    const h = fakeHandle({ download: async () => { throw "Signature verification failed: invalid signature"; } });
    const c = await available(h);
    await c.download();
    expect(c.getState()).toMatchObject({ phase: "error", error: { kind: "signature" }, currentVersion: "1.0.0" });
    expect(await c.install()).toEqual({ ok: false, reason: "not-ready" });
    expect(h.installed).toBe(false);
  });
  it("Download-Fehler: Fehlerzustand, installierte Version unverändert", async () => {
    const h = fakeHandle({ download: async () => { throw "connection reset"; } });
    const c = await available(h);
    await c.download();
    expect(c.getState()).toMatchObject({ phase: "error", error: { kind: "download" }, currentVersion: "1.0.0" });
    expect(h.installed).toBe(false);
  });
  it("Installation läuft nie, solange Minecraft läuft", async () => {
    const h = fakeHandle();
    const c = await available(h, { isGameRunning: () => true });
    await c.download();
    expect(await c.install()).toEqual({ ok: false, reason: "game-running" });
    expect(h.installed).toBe(false);
    expect(c.getState().phase).toBe("ready"); // Update bleibt bereit
  });
  it("installiert und startet danach neu", async () => {
    const relaunch = vi.fn(async () => undefined);
    const h = fakeHandle();
    const c = await available(h, { relaunch });
    await c.download();
    expect(await c.install()).toEqual({ ok: true });
    expect(h.installed).toBe(true);
    expect(relaunch).toHaveBeenCalledOnce();
  });
  it("Installationsfehler wird gemeldet", async () => {
    const c = await available(fakeHandle({ install: async () => { throw "installer failed"; } }));
    await c.download();
    expect(await c.install()).toEqual({ ok: false, reason: "failed" });
    expect(c.getState()).toMatchObject({ phase: "error", error: { kind: "install" } });
  });
  it("Download ohne vorherige Prüfung tut nichts", async () => {
    const c = make(backendOf(async () => null));
    await c.download();
    expect(c.getState().phase).toBe("idle");
  });
});
