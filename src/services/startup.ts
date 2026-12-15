import type { Settings } from "./settings";
import { t } from "../i18n";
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
  if (booting) return { text: t("start.booting") };
  const v = up.availableVersion ?? "";
  switch (up.phase) {
    case "checking":
      return { text: t("start.checking") };
    case "available":
      return { text: t("start.found", { v }) };
    case "downloading": {
      const total = up.progress?.total;
      const pct = total ? Math.min(100, Math.round(((up.progress?.downloaded ?? 0) / total) * 100)) : undefined;
      return { text: pct !== undefined ? t("start.downloadingPct", { v, pct }) : t("start.downloading", { v }), progress: pct };
    }
    case "ready":
      return { text: t("start.preparing") };
    case "installing":
      return { text: t("start.installing") };
    case "error":
      return { text: t("start.error") };
    case "up-to-date":
      return { text: t("start.upToDate") };
    default:
      return { text: t("start.welcome") };
  }
}

/** Wie bei Discord: gefundene Updates werden beim Start automatisch geladen und installiert – nie bei laufendem Minecraft. */
export function shouldAutoInstall(s: Settings, up: UpdateState, gameRunning: boolean): boolean {
  return s.updates.autoCheck && s.updates.installOnStart && up.phase === "available" && !gameRunning;
}
