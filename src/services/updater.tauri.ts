import { check } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import type { UpdaterBackend } from "./updater";

/** Adapter auf das offizielle Tauri-v2-Updater-Plugin (Signaturprüfung erfolgt dort, nicht abschaltbar). */
export const tauriUpdaterBackend: UpdaterBackend = {
  async check({ timeout }) {
    const update = await check({ timeout });
    if (!update) return null;
    return {
      version: update.version,
      currentVersion: update.currentVersion,
      body: update.body,
      date: update.date,
      download: (onEvent, opts) => update.download(onEvent, { timeout: opts.timeout }),
      install: () => update.install(),
      close: () => update.close(),
    };
  },
};

export const tauriRelaunch = (): Promise<void> => relaunch();
