import { describe, expect, it } from "vitest";
import { accentVars, hexToRgb, isTheme, luminance, readableOn, rgbToHex, THEMES, THEME_SWATCH } from "../src/services/theme";

describe("Farbschemas", () => {
  it("liest und schreibt Hex-Farben", () => {
    expect(hexToRgb("#1db0ff")).toEqual([29, 176, 255]);
    expect(hexToRgb("#1DB0FF")).toEqual([29, 176, 255]);
    for (const bad of ["1db0ff", "#fff", "#gggggg", "", "rot"]) expect(hexToRgb(bad)).toBeNull();
    expect(rgbToHex([29, 176, 255])).toBe("#1db0ff");
    expect(rgbToHex([300, -5, 12.4])).toBe("#ff000c");
  });
  it("wählt lesbare Schriftfarbe auf der Akzentfarbe", () => {
    expect(readableOn("#00e84b")).toBe("#021208");
    expect(readableOn("#ffffff")).toBe("#021208");
    expect(readableOn("#101080")).toBe("#ffffff");
    expect(readableOn("kaputt")).toBe("#021208");
    expect(luminance([0, 0, 0])).toBe(0);
    expect(luminance([255, 255, 255])).toBeCloseTo(1, 5);
  });
  it("erzeugt CSS-Variablen nur für gültige Farben", () => {
    const v = accentVars("#1db0ff");
    expect(v["--accent"]).toBe("#1db0ff");
    expect(v["--accent-rgb"]).toBe("29, 176, 255");
    expect(v["--accent-2"]).toMatch(/^#[0-9a-f]{6}$/);
    expect(accentVars("kaputt")).toEqual({});
  });
  it("kennt alle Schemas", () => {
    for (const t of THEMES) {
      expect(isTheme(t)).toBe(true);
      expect(THEME_SWATCH[t]).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(isTheme("dark")).toBe(false);
  });
});
