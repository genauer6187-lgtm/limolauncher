import { describe, expect, it } from "vitest";
import { detectJava, parseJavaVersion } from "../src/services/java";

describe("Java-Erkennung", () => {
  it("liest alte und neue Versionsschemata", () => {
    expect(parseJavaVersion('openjdk version "21.0.3" 2024-04-16')).toEqual({ major: 21, version: "21.0.3" });
    expect(parseJavaVersion('java version "1.8.0_392"')).toEqual({ major: 8, version: "1.8.0_392" });
    expect(parseJavaVersion('openjdk version "17" 2021-09-14')?.major).toBe(17);
    expect(parseJavaVersion('openjdk version "22-ea" 2024-03-19')?.major).toBe(22);
    expect(parseJavaVersion("Befehl nicht gefunden")).toBeNull();
  });
  it("meldet gefunden/fehlt über den Rust-Befehl", async () => {
    const found = await detectJava("", async () => 'openjdk version "21.0.3"' as never);
    expect(found).toEqual({ state: "found", info: { major: 21, version: "21.0.3" } });
    const missing = await detectJava("", async () => { throw "Java konnte nicht gestartet werden: not found"; });
    expect(missing.state).toBe("missing");
    const pathErr = await detectJava("x", async () => { throw "Der Java-Pfad muss absolut sein."; });
    expect(pathErr).toMatchObject({ state: "missing", message: "Der Java-Pfad muss absolut sein." });
  });
  it("im Browser ohne Tauri: nicht prüfbar", async () => expect(await detectJava("")).toEqual({ state: "unsupported" }));
});
