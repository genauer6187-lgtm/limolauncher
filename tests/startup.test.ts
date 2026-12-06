import { describe, expect, it } from "vitest";
import { MAX_CHECK_MS, MIN_SPLASH_MS, shouldAutoInstall, startupStatus } from "../src/services/startup";
import { DEFAULT_SETTINGS, sanitizeSettings } from "../src/services/settings";
import type { UpdateState } from "../src/services/updater";

const up = (over: Partial<UpdateState>): UpdateState => ({ phase: "idle", currentVersion: "0.1.4", ...over });

describe("Startbildschirm", () => {
  it("zeigt zu jedem Update-Zustand einen verständlichen Text", () => {
    expect(startupStatus(up({}), true).text).toBe("Suche nach Updates …"); // sofort von Anfang an
    expect(startupStatus(up({ phase: "checking" }), false).text).toBe("Suche nach Updates …");
    expect(startupStatus(up({ phase: "available", availableVersion: "0.2.0" }), false).text).toBe("Update 0.2.0 gefunden");
    expect(startupStatus(up({ phase: "up-to-date" }), false).text).toBe("Alles aktuell");
    expect(startupStatus(up({ phase: "installing" }), false).text).toMatch(/startet gleich neu/);
    expect(startupStatus(up({ phase: "error" }), false).text).toMatch(/trotzdem/);
  });
  it("zeigt den echten Download-Fortschritt in Prozent", () => {
    const s = startupStatus(up({ phase: "downloading", availableVersion: "0.2.0", progress: { downloaded: 50, total: 200 } }), false);
    expect(s).toEqual({ text: "Update 0.2.0 wird heruntergeladen … 25 %", progress: 25 });
    expect(startupStatus(up({ phase: "downloading", availableVersion: "0.2.0", progress: { downloaded: 5 } }), false).progress).toBeUndefined();
  });
  it("installiert Updates nur automatisch, wenn erlaubt, vorhanden und kein Spiel läuft", () => {
    const avail = up({ phase: "available", availableVersion: "0.2.0" });
    expect(shouldAutoInstall(DEFAULT_SETTINGS, avail, false)).toBe(true);
    expect(shouldAutoInstall(DEFAULT_SETTINGS, avail, true)).toBe(false);
    expect(shouldAutoInstall(DEFAULT_SETTINGS, up({ phase: "up-to-date" }), false)).toBe(false);
    expect(shouldAutoInstall({ ...DEFAULT_SETTINGS, updates: { ...DEFAULT_SETTINGS.updates, installOnStart: false } }, avail, false)).toBe(false);
    expect(shouldAutoInstall({ ...DEFAULT_SETTINGS, updates: { ...DEFAULT_SETTINGS.updates, autoCheck: false } }, avail, false)).toBe(false);
  });
  it("hat sinnvolle Zeitgrenzen", () => {
    expect(MIN_SPLASH_MS).toBeGreaterThanOrEqual(1000);
    expect(MAX_CHECK_MS).toBeGreaterThan(MIN_SPLASH_MS);
  });
  it("stellt alte Einstellungen auf automatische Installation um, respektiert aber neue Entscheidungen", () => {
    expect(sanitizeSettings({ updates: { installOnStart: false } }).updates.installOnStart).toBe(true); // alt: Standard war „aus“
    expect(sanitizeSettings({ updates: { installOnStart: false, schema: 2 } }).updates.installOnStart).toBe(false); // bewusst abgeschaltet
    expect(sanitizeSettings(null).updates).toMatchObject({ installOnStart: true, autoCheck: true, schema: 2 });
  });
});
