import type { Key } from "../i18n";

export type ThemeId = "neon" | "ocean" | "ender" | "lava";
export const THEMES: readonly ThemeId[] = ["neon", "ocean", "ender", "lava"];
export const THEME_LABEL: Record<ThemeId, Key> = { neon: "set.themeNeon", ocean: "set.themeOcean", ender: "set.themeEnder", lava: "set.themeLava" };
export const THEME_SWATCH: Record<ThemeId, string> = { neon: "#00e84b", ocean: "#1db0ff", ender: "#b062ff", lava: "#ff7a18" };
export const isTheme = (v: unknown): v is ThemeId => typeof v === "string" && (THEMES as readonly string[]).includes(v);

export const HEX = /^#[0-9a-f]{6}$/i;
type RGB = [number, number, number];

export function hexToRgb(hex: string): RGB | null {
  if (!HEX.test(hex)) return null;
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}
export const rgbToHex = ([r, g, b]: RGB): string => `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;
export const mixRgb = (a: RGB, b: RGB, amount: number): RGB => [a[0] + (b[0] - a[0]) * amount, a[1] + (b[1] - a[1]) * amount, a[2] + (b[2] - a[2]) * amount];

/** Relative Helligkeit nach WCAG (0 = schwarz, 1 = weiß). */
export function luminance([r, g, b]: RGB): number {
  const f = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
const contrast = (a: RGB, b: RGB) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
/** Dunkle oder helle Schrift – je nachdem, was auf der Akzentfarbe besser lesbar ist. */
export function readableOn(hex: string): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return "#021208";
  return contrast(rgb, [2, 18, 8]) >= contrast(rgb, [255, 255, 255]) ? "#021208" : "#ffffff";
}

/** CSS-Variablen für eine eigene Akzentfarbe (überschreiben die des Farbschemas). */
export function accentVars(hex: string): Record<string, string> {
  const rgb = hexToRgb(hex);
  if (!rgb) return {};
  const line = mixRgb(rgb, [0, 0, 0], 0.12);
  return {
    "--accent": hex.toLowerCase(),
    "--accent-rgb": rgb.join(", "),
    "--accent-2": rgbToHex(mixRgb(rgb, [255, 255, 255], 0.35)),
    "--accent-3": rgbToHex(mixRgb(rgb, [255, 255, 255], 0.15)),
    "--glow-rgb": rgb.join(", "),
    "--line-rgb": line.map(Math.round).join(", "),
    "--on-accent": readableOn(hex),
  };
}
const VAR_NAMES = ["--accent", "--accent-rgb", "--accent-2", "--accent-3", "--glow-rgb", "--line-rgb", "--on-accent"];

export function applyTheme(theme: ThemeId, accent: string, root: HTMLElement = document.documentElement): void {
  root.dataset.theme = theme;
  for (const n of VAR_NAMES) root.style.removeProperty(n);
  for (const [k, v] of Object.entries(accentVars(accent))) root.style.setProperty(k, v);
}
