import { isTauri } from "./runtime";

export interface InstallProgress {
  phase: string;
  message: string;
  doneBytes: number;
  totalBytes: number;
  filesDone: number;
  filesTotal: number;
}
export interface DeviceCode {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  expiresIn: number;
  interval: number;
}
export interface Profile {
  name: string;
  uuid: string;
}
export interface GameState {
  running: boolean;
  exitCode: number | null;
  tail: string | null;
}
export interface LaunchParams {
  instance: string;
  versionId: string;
  ramMinMb: number;
  ramMaxMb: number;
  javaPath: string | null;
  width: number;
  height: number;
  fullscreen: boolean;
}

export const NOT_DESKTOP = "Diese Funktion ist nur in der installierten Desktop-App verfügbar.";
export const message = (e: unknown): string => (typeof e === "string" ? e : e instanceof Error ? e.message : "Unbekannter Fehler.");

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauri()) throw NOT_DESKTOP;
  return (await import("@tauri-apps/api/core")).invoke<T>(cmd, args);
}
async function listen<T>(event: string, cb: (payload: T) => void): Promise<() => void> {
  if (!isTauri()) return () => undefined;
  return (await import("@tauri-apps/api/event")).listen<T>(event, (e) => cb(e.payload));
}

/** Dünne Anbindung an die Rust-Befehle (src-tauri/src/lib.rs). Fehler kommen als verständliche deutsche Texte. */
export const launcher = {
  listInstalled: async (dataDir: string): Promise<string[]> => (isTauri() ? invoke<string[]>("list_installed", { dataDir: dataDir || null }) : []),
  installVersion: (versionId: string, dataDir: string): Promise<void> => invoke("install_version", { versionId, dataDir: dataDir || null }),
  cancelInstall: (): Promise<void> => invoke("cancel_install"),
  onInstallProgress: (cb: (p: InstallProgress) => void) => listen<InstallProgress>("install-progress", cb),
  msLoginStart: (clientId: string): Promise<DeviceCode> => invoke("ms_login_start", { clientId }),
  msLoginFinish: (clientId: string, deviceCode: DeviceCode): Promise<Profile> => invoke("ms_login_finish", { clientId, deviceCode }),
  msLoginCancel: (): Promise<void> => invoke("ms_login_cancel"),
  msHasSession: async (): Promise<boolean> => (isTauri() ? invoke<boolean>("ms_has_session") : false),
  msLogout: async (): Promise<void> => {
    if (isTauri()) await invoke("ms_logout");
  },
  launchGame: (dataDir: string, clientId: string, params: LaunchParams): Promise<void> => invoke("launch_game", { dataDir: dataDir || null, clientId, params }),
  gameRunning: async (): Promise<boolean> => (isTauri() ? invoke<boolean>("game_running") : false),
  onGameState: (cb: (s: GameState) => void) => listen<GameState>("game-state", cb),
  openUrl: async (url: string): Promise<void> => {
    if (!isTauri()) {
      window.open(url, "_blank", "noopener");
      return;
    }
    await (await import("@tauri-apps/plugin-opener")).openUrl(url);
  },
};
