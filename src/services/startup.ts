import type { Settings } from "./settings";
import type { UpdateState } from "./updater";

/** Der Startbildschirm bleibt mindestens so lange sichtbar, damit Text und Tipp lesbar sind. */
export const MIN_SPLASH_MS = 1800;
/** So lange wartet der Start höchstens auf die Update-Prüfung; danach geht es ohne Update weiter. */
export const MAX_CHECK_MS = 8000;
/** Absolute Obergrenze für den gesamten Startbildschirm (z. B. bei hängendem Download). */
export const MAX_SPLASH_MS = 150_000;

export interface StartupStatus {
  text: string;
  /** 0–100, `undefined` = unbestimmter Fortschritt */
  progress?: number;
}

export function startupStatus(up: UpdateState, booting: boolean): StartupStatus {
  if (booting) return { text: "Starte LimoLauncher …" };
  const v = up.availableVersion;
  switch (up.phase) {
    case "checking":
      return { text: "Suche nach Updates …" };
    case "available":
      return { text: `Update ${v} gefunden` };
    case "downloading": {
      const total = up.progress?.total;
      const pct = total ? Math.min(100, Math.round(((up.progress?.downloaded ?? 0) / total) * 100)) : undefined;
      return { text: `Update ${v} wird heruntergeladen${pct !== undefined ? ` … ${pct} %` : " …"}`, progress: pct };
    }
    case "ready":
      return { text: "Update wird vorbereitet …" };
    case "installing":
      return { text: "Update wird installiert – LimoLauncher startet gleich neu …" };
    case "error":
      return { text: "Updates sind gerade nicht erreichbar – LimoLauncher startet trotzdem …" };
    case "up-to-date":
      return { text: "Alles aktuell" };
    default:
      return { text: "Willkommen zurück" };
  }
}

/** Wie bei Discord: gefundene Updates werden beim Start automatisch geladen und installiert – nie bei laufendem Minecraft. */
export function shouldAutoInstall(s: Settings, up: UpdateState, gameRunning: boolean): boolean {
  return s.updates.autoCheck && s.updates.installOnStart && up.phase === "available" && !gameRunning;
}
