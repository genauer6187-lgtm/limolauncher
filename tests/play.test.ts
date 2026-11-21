import { describe, expect, it } from "vitest";
import { isAuthError, nextPlayStep, progressPercent, stripAuth } from "../src/services/play";

describe("Spielablauf", () => {
  it("installiert zuerst, dann Client-ID, Anmeldung, Start", () => {
    expect(nextPlayStep({ installed: false, hasClientId: false, hasSession: false })).toBe("install");
    expect(nextPlayStep({ installed: true, hasClientId: false, hasSession: false })).toBe("client-id");
    expect(nextPlayStep({ installed: true, hasClientId: true, hasSession: false })).toBe("login");
    expect(nextPlayStep({ installed: true, hasClientId: true, hasSession: true })).toBe("launch");
  });
  it("erkennt Anmeldefehler aus Rust", () => {
    expect(isAuthError("AUTH:Bitte melde dich an.")).toBe(true);
    expect(isAuthError("Java fehlt")).toBe(false);
    expect(stripAuth("AUTH:Abgelaufen")).toBe("Abgelaufen");
    expect(stripAuth("Java fehlt")).toBe("Java fehlt");
  });
  it("berechnet den Fortschritt", () => {
    const p = (done: number, total: number) => ({ phase: "x", message: "", doneBytes: done, totalBytes: total, filesDone: 0, filesTotal: 0 });
    expect(progressPercent(null)).toBeUndefined();
    expect(progressPercent(p(0, 0))).toBeUndefined();
    expect(progressPercent(p(50, 200))).toBe(25);
    expect(progressPercent(p(300, 200))).toBe(100);
  });
});
