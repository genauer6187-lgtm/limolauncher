import { getKV, type KV } from "./storage";
import { isLanguage, t, type LanguageSetting } from "../i18n";
import { DEFAULT_LAYOUT, sanitizeLayout, type Layout } from "./layout";
import { HEX, isTheme, type ThemeId } from "./theme";

export interface Settings {
  language: LanguageSetting;
  theme: ThemeId;
  accent: string; // eigene Akzentfarbe (#rrggbb) oder leer = Farbe des Schemas
  layout: Layout;
  ramMinMb: number;
  ramMaxMb: number;
  javaPath: string; // leer = "java" aus dem PATH
  dataDir: string; // leer = Standardordner
  msClientId: string; // Azure-App-ID (öffentlich, kein Geheimnis); leer = Anmeldung nicht eingerichtet
  selectedInstance: string; // Instanz-ID, leer = erste Instanz
  resolution: { width: number; height: number; fullscreen: boolean };
  updates: { autoCheck: boolean; autoDownload: boolean; installOnStart: boolean; lastCheckedAt?: number; schema?: number };
}

export const RAM_LIMITS = { minMb: 512, maxMb: 65536, step: 256 } as const;
export const RES_LIMITS = { minW: 640, maxW: 7680, minH: 480, maxH: 4320 } as const;

export const DEFAULT_SETTINGS: Settings = {
  language: "auto",
  theme: "neon",
  accent: "",
  layout: DEFAULT_LAYOUT,
  ramMinMb: 1024,
  ramMaxMb: 4096,
  javaPath: "",
  dataDir: "",
  msClientId: "",
  selectedInstance: "",
  resolution: { width: 1280, height: 720, fullscreen: false },
  updates: { autoCheck: true, autoDownload: true, installOnStart: true, schema: 2 },
};

export type SettingsErrors = Partial<Record<"ramMinMb" | "ramMaxMb" | "javaPath" | "dataDir" | "msClientId" | "accent" | "width" | "height", string>>;

const ABSOLUTE = /^(?:[A-Za-z]:[\\/]|\\\\|\/)/;
const FORBIDDEN = /[\u0000-\u001f<>"|?*]/;
const GUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const PARENT = /(?:^|[\\/])\.\.(?:[\\/]|$)/;

/** Leerer Pfad = Standard. Sonst: absolut, ohne `..` und ohne Sonderzeichen. */
export function validatePath(p: string): string | null {
  if (p === "") return null;
  if (p.length > 260) return t("val.pathLong");
  if (!ABSOLUTE.test(p)) return t("val.pathAbs");
  if (PARENT.test(p)) return t("val.pathParent");
  if (FORBIDDEN.test(p)) return t("val.pathChars");
  return null;
}

export function validateSettings(s: Settings): SettingsErrors {
  const e: SettingsErrors = {};
  const int = Number.isInteger;
  if (!int(s.ramMinMb) || s.ramMinMb < RAM_LIMITS.minMb || s.ramMinMb > RAM_LIMITS.maxMb)
    e.ramMinMb = t("val.ramMin", { min: RAM_LIMITS.minMb, max: RAM_LIMITS.maxMb });
  if (!int(s.ramMaxMb) || s.ramMaxMb < 1024 || s.ramMaxMb > RAM_LIMITS.maxMb)
    e.ramMaxMb = t("val.ramMax", { max: RAM_LIMITS.maxMb });
  if (!e.ramMinMb && !e.ramMaxMb && s.ramMinMb > s.ramMaxMb)
    e.ramMinMb = t("val.ramOrder");
  e.javaPath = validatePath(s.javaPath) ?? undefined;
  if (!e.javaPath && s.javaPath && !/(?:^|[\\/])javaw?(?:\.exe)?$/i.test(s.javaPath))
    e.javaPath = t("val.javaExe");
  e.dataDir = validatePath(s.dataDir) ?? undefined;
  if (s.msClientId && !GUID.test(s.msClientId)) e.msClientId = t("val.guid");
  if (s.accent && !HEX.test(s.accent)) e.accent = t("val.accent");
  if (!int(s.resolution.width) || s.resolution.width < RES_LIMITS.minW || s.resolution.width > RES_LIMITS.maxW)
    e.width = t("val.width", { min: RES_LIMITS.minW, max: RES_LIMITS.maxW });
  if (!int(s.resolution.height) || s.resolution.height < RES_LIMITS.minH || s.resolution.height > RES_LIMITS.maxH)
    e.height = t("val.height", { min: RES_LIMITS.minH, max: RES_LIMITS.maxH });
  return Object.fromEntries(Object.entries(e).filter(([, v]) => v)) as SettingsErrors;
}

const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : d);
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
const str = (v: unknown, d: string) => (typeof v === "string" ? v : d);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

/** Baut aus unbekannten (z. B. beschädigten oder alten) Daten gültige Einstellungen; ungültige Felder fallen auf den Standard zurück. */
export function sanitizeSettings(raw: unknown): Settings {
  const r = obj(raw);
  const d = DEFAULT_SETTINGS;
  const res = obj(r.resolution);
  const upd = obj(r.updates);
  const lastChecked = typeof upd.lastCheckedAt === "number" && Number.isFinite(upd.lastCheckedAt) ? upd.lastCheckedAt : undefined;
  const merged: Settings = {
    language: r.language === "auto" || isLanguage(r.language) ? r.language : d.language,
    theme: isTheme(r.theme) ? r.theme : d.theme,
    accent: typeof r.accent === "string" && HEX.test(r.accent) ? r.accent.toLowerCase() : "",
    layout: sanitizeLayout(r.layout),
    ramMinMb: num(r.ramMinMb, d.ramMinMb),
    ramMaxMb: num(r.ramMaxMb, d.ramMaxMb),
    javaPath: str(r.javaPath, d.javaPath),
    dataDir: str(r.dataDir, d.dataDir),
    msClientId: str(r.msClientId, d.msClientId).trim(),
    selectedInstance: str(r.selectedInstance, d.selectedInstance),
    resolution: {
      width: num(res.width, d.resolution.width),
      height: num(res.height, d.resolution.height),
      fullscreen: bool(res.fullscreen, d.resolution.fullscreen),
    },
    updates: {
      autoCheck: bool(upd.autoCheck, d.updates.autoCheck),
      autoDownload: bool(upd.autoDownload, d.updates.autoDownload),
      // ältere Einstellungen (ohne schema 2) hatten „aus“ als Standard – jetzt gilt der Discord-Stil: Updates beim Start installieren
      installOnStart: typeof upd.schema === "number" && upd.schema >= 2 ? bool(upd.installOnStart, d.updates.installOnStart) : d.updates.installOnStart,
      schema: 2,
      lastCheckedAt: lastChecked,
    },
  };
  const errors = validateSettings(merged);
  if (errors.ramMinMb || errors.ramMaxMb) {
    merged.ramMinMb = d.ramMinMb;
    merged.ramMaxMb = d.ramMaxMb;
  }
  if (errors.javaPath) merged.javaPath = d.javaPath;
  if (errors.dataDir) merged.dataDir = d.dataDir;
  if (errors.msClientId) merged.msClientId = d.msClientId;
  if (errors.width || errors.height) merged.resolution = { ...merged.resolution, width: d.resolution.width, height: d.resolution.height };
  return merged;
}

const KEY = "settings";

export async function loadSettings(kv?: KV): Promise<Settings> {
  const store = kv ?? (await getKV());
  return sanitizeSettings(await store.get<unknown>(KEY));
}

/** Speichert nur gültige Einstellungen; liefert die Fehler zurück, wenn etwas nicht stimmt. */
export async function saveSettings(s: Settings, kv?: KV): Promise<SettingsErrors> {
  const errors = validateSettings(s);
  if (Object.keys(errors).length) return errors;
  await (kv ?? (await getKV())).set(KEY, s);
  return {};
}
