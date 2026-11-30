import { describe, expect, it } from "vitest";
import { TIPS, tipAt } from "../src/services/tips";

describe("Tipps", () => {
  it("gibt es genug, eindeutig und kurz genug für den Startbildschirm", () => {
    expect(TIPS.length).toBeGreaterThanOrEqual(15);
    expect(new Set(TIPS.map((t) => t.text)).size).toBe(TIPS.length);
    for (const t of TIPS) expect(t.text.length).toBeLessThanOrEqual(170);
    expect(TIPS.some((t) => t.kind === "minecraft") && TIPS.some((t) => t.kind === "launcher")).toBe(true);
  });
  it("läuft rundum, auch bei negativen Werten", () => {
    expect(tipAt(0)).toBe(TIPS[0]);
    expect(tipAt(TIPS.length)).toBe(TIPS[0]);
    expect(tipAt(-1)).toBe(TIPS[TIPS.length - 1]);
  });
});
