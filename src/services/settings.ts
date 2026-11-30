import { getKV, type KV } from "./storage";

export interface Settings {
  language: "de";
  theme: "dark";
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
  language: "de",
  theme: "dark",
  ramMinMb: 1024,
  ramMaxMb: 4096,
  javaPath: "",
  dataDir: "",
  msClientId: "",
  selectedInstance: "",
  resolution: { width: 1280, height: 720, fullscreen: false },
  updates: { autoCheck: true, autoDownload: true, installOnStart: true, schema: 2 },
};

export type SettingsErrors = Partial<Record<"ramMinMb" | "ramMaxMb" | "javaPath" | "dataDir" | "msClientId" | "width" | "height", string>>;

const ABSOLUTE = /^(?:[A-Za-z]:[\\/]|\\\\|\/)/;
const FORBIDDEN = /[\u0000-\u001f<>"|?*]/;
const GUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const PARENT = /(?:^|[\\/])\.\.(?:[\\/]|$)/;

/** Leerer Pfad = Standard. Sonst: absolut, ohne `..` und ohne Sonderzeichen. */
export function validatePath(p: string): string | null {
  if (p === "") return null;
  if (p.length > 260) return "Pfad ist zu lang (max. 260 Zeichen).";
  if (!ABSOLUTE.test(p)) return "Bitte einen absoluten Pfad angeben (z. B. C:\\…).";
  if (PARENT.test(p)) return "Der Pfad darf keine „..“-Segmente enthalten.";
  if (FORBIDDEN.test(p)) return "Der Pfad enthält unzulässige Zeichen.";
  return null;
}

export function validateSettings(s: Settings): SettingsErrors {
  const e: SettingsErrors = {};
  const int = Number.isInteger;
  if (!int(s.ramMinMb) || s.ramMinMb < RAM_LIMITS.minMb || s.ramMinMb > RAM_LIMITS.maxMb)
    e.ramMinMb = `Mindest-RAM: ${RAM_LIMITS.minMb}–${RAM_LIMITS.maxMb} MB.`;
  if (!int(s.ramMaxMb) || s.ramMaxMb < 1024 || s.ramMaxMb > RAM_LIMITS.maxMb)
    e.ramMaxMb = `Maximaler RAM: 1024–${RAM_LIMITS.maxMb} MB.`;
  if (!e.ramMinMb && !e.ramMaxMb && s.ramMinMb > s.ramMaxMb)
    e.ramMinMb = "Der Mindest-RAM darf den maximalen RAM nicht überschreiten.";
  e.javaPath = validatePath(s.javaPath) ?? undefined;
  if (!e.javaPath && s.javaPath && !/(?:^|[\\/])javaw?(?:\.exe)?$/i.test(s.javaPath))
    e.javaPath = "Der Pfad muss auf java.exe oder javaw.exe zeigen.";
  e.dataDir = validatePath(s.dataDir) ?? undefined;
  if (s.msClientId && !GUID.test(s.msClientId)) e.msClientId = "Die Client-ID ist eine GUID, z. B. 0b1c2d3e-4f50-6172-8394-a5b6c7d8e9f0.";
  if (!int(s.resolution.width) || s.resolution.width < RES_LIMITS.minW || s.resolution.width > RES_LIMITS.maxW)
    e.width = `Breite: ${RES_LIMITS.minW}–${RES_LIMITS.maxW}.`;
  if (!int(s.resolution.height) || s.resolution.height < RES_LIMITS.minH || s.resolution.height > RES_LIMITS.maxH)
    e.height = `Höhe: ${RES_LIMITS.minH}–${RES_LIMITS.maxH}.`;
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
    language: "de",
    theme: "dark",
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
