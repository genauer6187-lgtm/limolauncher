import type { InstallProgress } from "./launcher";

export type PlayStep = "install" | "client-id" | "login" | "launch";

/** Reihenfolge beim Klick auf „Spielen“: erst installieren (braucht kein Konto), dann Konto, dann starten. */
export function nextPlayStep(s: { installed: boolean; hasClientId: boolean; hasSession: boolean }): PlayStep {
  if (!s.installed) return "install";
  if (!s.hasClientId) return "client-id";
  if (!s.hasSession) return "login";
  return "launch";
}

/** Rust meldet abgelaufene/fehlende Anmeldung mit dem Präfix „AUTH:“. */
export const isAuthError = (m: string): boolean => m.startsWith("AUTH:");
export const stripAuth = (m: string): string => (isAuthError(m) ? m.slice(5) : m);

export function progressPercent(p: InstallProgress | null): number | undefined {
  if (!p || p.totalBytes <= 0) return undefined;
  return Math.min(100, Math.round((p.doneBytes / p.totalBytes) * 100));
}
