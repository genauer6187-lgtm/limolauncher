import { describe, expect, it } from "vitest";
import { TIPS, tipAt } from "../src/services/tips";
import { dictionaries, LANGUAGES, setLanguage } from "../src/i18n";

describe("Tipps", () => {
  it("gibt es genug, eindeutig und kurz genug für den Startbildschirm – in jeder Sprache", () => {
    expect(TIPS.length).toBeGreaterThanOrEqual(15);
    expect(TIPS.some((t) => t.kind === "minecraft") && TIPS.some((t) => t.kind === "launcher")).toBe(true);
    for (const lang of LANGUAGES) {
      setLanguage(lang);
      const texts = TIPS.map((_, i) => tipAt(i).text);
      expect(new Set(texts).size).toBe(TIPS.length);
      for (const text of texts) expect(text.length).toBeLessThanOrEqual(190);
    }
    setLanguage("de");
  });
  it("läuft rundum, auch bei negativen Werten", () => {
    expect(tipAt(TIPS.length).text).toBe(tipAt(0).text);
    expect(tipAt(-1).text).toBe(tipAt(TIPS.length - 1).text);
  });
  it("jeder Tipp hat in allen Sprachen einen Text", () => {
    for (const lang of LANGUAGES) for (const t of TIPS) expect(dictionaries[lang][t.key].length).toBeGreaterThan(10);
  });
});
