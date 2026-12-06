import { de, type Key } from "./de";
import { en } from "./en";
import { es } from "./es";
import { fr } from "./fr";
import { ru } from "./ru";

export type { Key };
export type Language = "de" | "en" | "ru" | "es" | "fr";
export type LanguageSetting = "auto" | Language;

export const LANGUAGES: readonly Language[] = ["de", "en", "ru", "es", "fr"];
const DICTS: Record<Language, Record<Key, string>> = { de, en, ru, es, fr };
const LOCALES: Record<Language, string> = { de: "de-DE", en: "en-GB", ru: "ru-RU", es: "es-ES", fr: "fr-FR" };

export const isLanguage = (v: unknown): v is Language => typeof v === "string" && (LANGUAGES as readonly string[]).includes(v);

/** Systemsprache ("de-AT", "ru", …) auf eine unterstützte Sprache abbilden; unbekannt => Deutsch. */
export function detectLanguage(navLang: string | undefined): Language {
  const base = (navLang ?? "").toLowerCase().split("-")[0];
  return isLanguage(base) ? base : "de";
}
export function resolveLanguage(setting: LanguageSetting, navLang?: string): Language {
  return setting === "auto" ? detectLanguage(navLang) : setting;
}

let current: Language = "de";
export function setLanguage(l: Language): void {
  current = l;
  if (typeof document !== "undefined") document.documentElement.lang = l;
}
export const getLanguage = (): Language => current;
export const locale = (): string => LOCALES[current];
export const languageName = (l: Language): string => DICTS[l]["lang.name"];

/** Übersetzt einen Schlüssel; {name}-Platzhalter werden ersetzt. Fehlt ein Text, gilt Deutsch. */
export function t(key: Key, vars?: Record<string, string | number>): string {
  let s = DICTS[current][key] ?? de[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

export const dictionaries = DICTS;
