import { isTauri } from "./runtime";

export interface JavaInfo {
  major: number;
  version: string;
}

export type JavaStatus =
  | { state: "checking" }
  | { state: "found"; info: JavaInfo }
  | { state: "missing"; message: string }
  | { state: "unsupported" };

/** Liest die Version aus der Ausgabe von `java -version` ("1.8.0_392" => Java 8, "21.0.3" => Java 21). */
export function parseJavaVersion(output: string): JavaInfo | null {
  const m = /(?:openjdk|java) version "([^"]+)"/i.exec(output);
  if (!m) return null;
  const version = m[1];
  const parts = version.split(/[._+-]/);
  const major = parts[0] === "1" ? Number(parts[1]) : Number(parts[0]);
  return Number.isInteger(major) && major > 0 ? { major, version } : null;
}

export type Invoke = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

export async function detectJava(javaPath: string, invokeImpl?: Invoke): Promise<JavaStatus> {
  if (!invokeImpl && !isTauri()) return { state: "unsupported" };
  const invoke = invokeImpl ?? (await import("@tauri-apps/api/core")).invoke;
  try {
    const out = await invoke<string>("detect_java", { javaPath: javaPath || null });
    const info = parseJavaVersion(out);
    return info ? { state: "found", info } : { state: "missing", message: "Die Java-Ausgabe konnte nicht gelesen werden." };
  } catch (e) {
    const detail = typeof e === "string" ? e : e instanceof Error ? e.message : "";
    return { state: "missing", message: detail.includes("Pfad") ? detail : "Java wurde nicht gefunden. Installiere Java oder trage den Pfad in den Einstellungen ein." };
  }
}
