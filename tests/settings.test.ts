import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, loadSettings, sanitizeSettings, saveSettings, validatePath, validateSettings, type Settings } from "../src/services/settings";
import { memoryKV } from "../src/services/storage";

const with_ = (p: Partial<Settings>): Settings => ({ ...DEFAULT_SETTINGS, ...p });

describe("Einstellungen", () => {
  it("Standardwerte sind gültig", () => expect(validateSettings(DEFAULT_SETTINGS)).toEqual({}));
  it("prüft RAM-Grenzen", () => {
    expect(validateSettings(with_({ ramMinMb: 100 })).ramMinMb).toBeDefined();
    expect(validateSettings(with_({ ramMaxMb: 999999 })).ramMaxMb).toBeDefined();
    expect(validateSettings(with_({ ramMinMb: 8192, ramMaxMb: 4096 })).ramMinMb).toMatch(/überschreiten/);
    expect(validateSettings(with_({ ramMinMb: 1.5 })).ramMinMb).toBeDefined();
  });
  it("prüft Pfade", () => {
    expect(validatePath("")).toBeNull();
    expect(validatePath("C:\\Games\\Limo")).toBeNull();
    expect(validatePath("relativ\\pfad")).not.toBeNull();
    expect(validatePath("C:\\a\\..\\b")).not.toBeNull();
    expect(validatePath("C:\\a|b")).not.toBeNull();
    expect(validateSettings(with_({ javaPath: "C:\\Tools\\notepad.exe" })).javaPath).toMatch(/java/);
    expect(validateSettings(with_({ javaPath: "C:\\Java\\bin\\javaw.exe" })).javaPath).toBeUndefined();
  });
  it("prüft die Microsoft-Client-ID (GUID oder leer)", () => {
    expect(validateSettings(with_({ msClientId: "0b1c2d3e-4f50-6172-8394-a5b6c7d8e9f0" })).msClientId).toBeUndefined();
    expect(validateSettings(with_({ msClientId: "" })).msClientId).toBeUndefined();
    for (const bad of ["abc", "0b1c2d3e4f5061728394a5b6c7d8e9f0", "zzzzzzzz-4f50-6172-8394-a5b6c7d8e9f0"]) expect(validateSettings(with_({ msClientId: bad })).msClientId).toBeDefined();
    expect(sanitizeSettings({ msClientId: "  0b1c2d3e-4f50-6172-8394-a5b6c7d8e9f0 " }).msClientId).toBe("0b1c2d3e-4f50-6172-8394-a5b6c7d8e9f0");
    expect(sanitizeSettings({ msClientId: "kaputt" }).msClientId).toBe("");
    expect(sanitizeSettings({ selectedInstance: 5 }).selectedInstance).toBe("");
  });
  it("prüft Sprache, Farbschema, Akzentfarbe und Layout", () => {
    expect(DEFAULT_SETTINGS.language).toBe("auto");
    expect(validateSettings(with_({ accent: "#1db0ff" })).accent).toBeUndefined();
    expect(validateSettings(with_({ accent: "" })).accent).toBeUndefined();
    expect(validateSettings(with_({ accent: "blau" })).accent).toBeDefined();
    const s = sanitizeSettings({ language: "ru", theme: "lava", accent: "#AABBCC", layout: { nav: ["settings"], navHidden: ["settings"] } });
    expect(s).toMatchObject({ language: "ru", theme: "lava", accent: "#aabbcc" });
    expect(s.layout.navHidden).toEqual([]);
    const old = sanitizeSettings({ language: "de", theme: "dark" });
    expect(old).toMatchObject({ language: "de", theme: "neon" });
    expect(sanitizeSettings({ language: "xx", accent: "kaputt" })).toMatchObject({ language: "auto", accent: "" });
  });
  it("prüft die Auflösung", () => {
    expect(validateSettings(with_({ resolution: { width: 10, height: 720, fullscreen: false } })).width).toBeDefined();
    expect(validateSettings(with_({ resolution: { width: 1920, height: 99999, fullscreen: false } })).height).toBeDefined();
  });
  it("repariert beschädigte Daten mit Standardwerten", () => {
    const s = sanitizeSettings({ ramMinMb: "viel", ramMaxMb: -5, javaPath: "evil", resolution: 7, updates: { autoDownload: "ja" } });
    expect(validateSettings(s)).toEqual({});
    expect(s.updates.autoDownload).toBe(DEFAULT_SETTINGS.updates.autoDownload);
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
  });
  it("speichert persistent und lehnt ungültige Werte ab", async () => {
    const kv = memoryKV();
    const next = with_({ ramMaxMb: 8192, updates: { autoCheck: true, autoDownload: false, installOnStart: false } });
    expect(await saveSettings(next, kv)).toEqual({});
    expect((await loadSettings(kv)).ramMaxMb).toBe(8192);
    expect((await loadSettings(kv)).updates.autoDownload).toBe(false);
    expect(Object.keys(await saveSettings(with_({ ramMaxMb: 1 }), kv))).toContain("ramMaxMb");
    expect((await loadSettings(kv)).ramMaxMb).toBe(8192); // unverändert
  });
});
