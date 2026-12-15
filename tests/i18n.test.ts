import { afterEach, describe, expect, it } from "vitest";
import { detectLanguage, dictionaries, getLanguage, isLanguage, LANGUAGES, languageName, locale, resolveLanguage, setLanguage, t } from "../src/i18n";

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
afterEach(() => setLanguage("de"));

describe("Sprachen", () => {
  it("alle Sprachen haben exakt dieselben Schlüssel wie Deutsch", () => {
    const keys = Object.keys(dictionaries.de).sort();
    for (const lang of LANGUAGES) expect(Object.keys(dictionaries[lang]).sort(), lang).toEqual(keys);
  });
  it("kein Text ist leer, und Platzhalter stimmen in jeder Sprache überein", () => {
    for (const lang of LANGUAGES)
      for (const [key, text] of Object.entries(dictionaries[lang])) {
        expect(text.trim().length, `${lang}:${key}`).toBeGreaterThan(0);
        expect(placeholders(text), `${lang}:${key}`).toBe(placeholders((dictionaries.de as Record<string, string>)[key]));
      }
  });
  it("übersetzt und ersetzt Platzhalter", () => {
    setLanguage("en");
    expect(t("nav.home")).toBe("Home");
    expect(t("ub.available", { v: "0.2.0" })).toBe("Update 0.2.0 available");
    setLanguage("ru");
    expect(t("nav.settings")).toBe("Настройки");
    expect(t("start.found", { v: "1.0" })).toContain("1.0");
    setLanguage("de");
    expect(t("nav.home")).toBe("Startseite");
  });
  it("erkennt die Systemsprache und fällt sonst auf Deutsch zurück", () => {
    expect(detectLanguage("en-US")).toBe("en");
    expect(detectLanguage("ru-RU")).toBe("ru");
    expect(detectLanguage("fr")).toBe("fr");
    expect(detectLanguage("es-MX")).toBe("es");
    expect(detectLanguage("de-AT")).toBe("de");
    expect(detectLanguage("ja-JP")).toBe("de");
    expect(detectLanguage(undefined)).toBe("de");
    expect(resolveLanguage("auto", "fr-CA")).toBe("fr");
    expect(resolveLanguage("en", "ru")).toBe("en");
  });
  it("setzt Sprache und Datumsformat", () => {
    setLanguage("fr");
    expect(getLanguage()).toBe("fr");
    expect(locale()).toBe("fr-FR");
    expect(languageName("ru")).toBe("Русский");
    expect(isLanguage("xx")).toBe(false);
  });
});
