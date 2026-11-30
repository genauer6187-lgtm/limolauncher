import tauriConf from "../../src-tauri/tauri.conf.json";
import { validateUpdaterConfig } from "../../scripts/lib/release-validation.mjs";
import { gameSession } from "./game";
import { currentAppVersion, isTauri } from "./runtime";
import { repoFromEndpoint } from "./news";
import { UpdateController, type UpdaterBackend } from "./updater";

/** Ergebnis der Konfigurationsprüfung (Platzhalter für Schlüssel/Feed werden erkannt). */
/** "owner/repo" des Update-Feeds – auch Quelle der Neuigkeiten. */
export const REPO_SLUG: string | null = repoFromEndpoint(tauriConf.plugins.updater.endpoints[0] ?? "");

export const updaterConfigCheck = validateUpdaterConfig(tauriConf);

const unusedBackend: UpdaterBackend = { check: async () => null };

export async function createUpdateController(onChecked: (ts: number) => void): Promise<UpdateController> {
  const currentVersion = await currentAppVersion();
  const availability = !isTauri()
    ? ({ available: false, reason: "not-desktop" } as const)
    : !updaterConfigCheck.ok
      ? ({ available: false, reason: "not-configured", problems: updaterConfigCheck.problems } as const)
      : ({ available: true } as const);

  if (!availability.available) {
    return new UpdateController({ backend: unusedBackend, currentVersion, availability, isGameRunning: gameSession.isRunning, relaunch: async () => undefined });
  }
  const { tauriUpdaterBackend, tauriRelaunch } = await import("./updater.tauri");
  return new UpdateController({ backend: tauriUpdaterBackend, currentVersion, availability, isGameRunning: gameSession.isRunning, relaunch: tauriRelaunch, onChecked });
}
