/** Anordnung der Oberfläche (vom Nutzer veränderbar): Reihenfolge und ausgeblendete Elemente je Bereich. */
export const NAV_IDS = ["home", "play", "versions", "mods", "shaders", "resourcepacks", "settings"] as const;
export const HOME_IDS = ["hero", "instance", "quick"] as const;
export const RAIL_IDS = ["versions", "news"] as const;
/** Diese Menüpunkte lassen sich nie ausblenden, damit man sich nicht aussperren kann. */
export const LOCKED_NAV: readonly string[] = ["home", "settings"];

export interface Layout {
  nav: string[];
  navHidden: string[];
  home: string[];
  homeHidden: string[];
  rail: string[];
  railHidden: string[];
}
export const DEFAULT_LAYOUT: Layout = { nav: [...NAV_IDS], navHidden: [], home: [...HOME_IDS], homeHidden: [], rail: [...RAIL_IDS], railHidden: [] };

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** Gespeicherte Reihenfolge übernehmen, Unbekanntes verwerfen und neue Standard-Elemente hinten anhängen. */
export function applyOrder(defaults: readonly string[], saved: unknown): string[] {
  const known = new Set(defaults);
  const out: string[] = [];
  for (const id of strings(saved)) if (known.has(id) && !out.includes(id)) out.push(id);
  for (const id of defaults) if (!out.includes(id)) out.push(id);
  return out;
}

export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return [...list];
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function toggleHidden(hidden: readonly string[], id: string, locked: readonly string[] = []): string[] {
  if (locked.includes(id)) return [...hidden];
  return hidden.includes(id) ? hidden.filter((h) => h !== id) : [...hidden, id];
}
export const visibleIds = (order: readonly string[], hidden: readonly string[]): string[] => order.filter((id) => !hidden.includes(id));

export function sanitizeLayout(raw: unknown): Layout {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const hidden = (ids: readonly string[], v: unknown, locked: readonly string[] = []) => strings(v).filter((x, i, a) => ids.includes(x) && !locked.includes(x) && a.indexOf(x) === i);
  return {
    nav: applyOrder(NAV_IDS, r.nav),
    navHidden: hidden(NAV_IDS, r.navHidden, LOCKED_NAV),
    home: applyOrder(HOME_IDS, r.home),
    homeHidden: hidden(HOME_IDS, r.homeHidden),
    rail: applyOrder(RAIL_IDS, r.rail),
    railHidden: hidden(RAIL_IDS, r.railHidden),
  };
}
