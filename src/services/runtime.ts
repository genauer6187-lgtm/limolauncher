/** true, wenn die App im Tauri-Desktopfenster läuft (nicht im Browser/Entwicklungsmodus ohne Tauri). */
export const isTauri = (): boolean => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export async function currentAppVersion(): Promise<string> {
  if (isTauri()) {
    const { getVersion } = await import("@tauri-apps/api/app");
    return getVersion();
  }
  return __APP_VERSION__;
}
