import { describe, expect, it } from "vitest";
import { resolveClientId } from "../src/services/authConfig";

const A = "0b1c2d3e-4f50-6172-8394-a5b6c7d8e9f0";
const B = "11111111-2222-3333-4444-555555555555";

describe("App-Kennung der Anmeldung", () => {
  it("nutzt zuerst die eingebaute Kennung", () => expect(resolveClientId(A, B)).toBe(A));
  it("fällt auf eine gültige gespeicherte Kennung zurück", () => expect(resolveClientId("", B)).toBe(B));
  it("ist leer, wenn nichts Gültiges vorhanden ist (Anmeldung dann nicht freigeschaltet)", () => {
    expect(resolveClientId("", "")).toBe("");
    expect(resolveClientId("kaputt", "auch-kaputt")).toBe("");
  });
  it("ignoriert eine ungültige eingebaute Kennung", () => expect(resolveClientId("abc", B)).toBe(B));
});
