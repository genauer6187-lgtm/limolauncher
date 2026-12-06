import { describe, expect, it } from "vitest";
import { applyOrder, DEFAULT_LAYOUT, LOCKED_NAV, moveItem, NAV_IDS, sanitizeLayout, toggleHidden, visibleIds } from "../src/services/layout";

describe("Layout", () => {
  it("übernimmt gespeicherte Reihenfolge, verwirft Unbekanntes und ergänzt Neues", () => {
    expect(applyOrder(["a", "b", "c"], ["c", "x", "a", "a"])).toEqual(["c", "a", "b"]);
    expect(applyOrder(["a", "b"], "kaputt")).toEqual(["a", "b"]);
    expect(applyOrder(["a", "b"], null)).toEqual(["a", "b"]);
  });
  it("verschiebt Elemente sicher", () => {
    expect(moveItem(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(moveItem(["a", "b", "c"], 2, 1)).toEqual(["a", "c", "b"]);
    expect(moveItem(["a", "b"], 0, 5)).toEqual(["a", "b"]);
    expect(moveItem(["a", "b"], -1, 0)).toEqual(["a", "b"]);
  });
  it("blendet ein und aus, gesperrte Punkte nie", () => {
    expect(toggleHidden([], "mods", LOCKED_NAV)).toEqual(["mods"]);
    expect(toggleHidden(["mods"], "mods", LOCKED_NAV)).toEqual([]);
    expect(toggleHidden([], "settings", LOCKED_NAV)).toEqual([]);
    expect(toggleHidden([], "home", LOCKED_NAV)).toEqual([]);
    expect(visibleIds(["a", "b", "c"], ["b"])).toEqual(["a", "c"]);
  });
  it("repariert beschädigte Layouts und sperrt Startseite/Einstellungen", () => {
    expect(sanitizeLayout(null)).toEqual(DEFAULT_LAYOUT);
    const l = sanitizeLayout({ nav: ["settings", "mods", "boese"], navHidden: ["settings", "home", "mods", "mods", "x"], home: ["quick"], homeHidden: ["hero", 5], rail: 7, railHidden: ["news"] });
    expect(l.nav).toEqual(["settings", "mods", "home", "play", "versions", "shaders", "resourcepacks"]);
    expect(new Set(l.nav).size).toBe(NAV_IDS.length);
    expect(l.navHidden).toEqual(["mods"]);
    expect(l.home).toEqual(["quick", "hero", "instance"]);
    expect(l.homeHidden).toEqual(["hero"]);
    expect(l.rail).toEqual(["versions", "news"]);
    expect(l.railHidden).toEqual(["news"]);
  });
});
