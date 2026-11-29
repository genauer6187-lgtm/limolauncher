/** App-Kennung für die Microsoft-Anmeldung, beim Bau fest eingebaut (GitHub-Variable MS_CLIENT_ID → VITE_MS_CLIENT_ID). */
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const BUILTIN_CLIENT_ID: string = ((import.meta.env.VITE_MS_CLIENT_ID as string | undefined) ?? "").trim();

/** Eingebaute Kennung hat Vorrang; eine ältere gespeicherte Kennung dient nur als Rückfall. Leer = Anmeldung nicht freigeschaltet. */
export function resolveClientId(builtin: string, stored: string): string {
  if (GUID.test(builtin)) return builtin;
  return GUID.test(stored) ? stored : "";
}
