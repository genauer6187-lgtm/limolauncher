import { getKV, type KV } from "./storage";
import type { Profile } from "./launcher";

export interface Instance {
  id: string; // Ordnername (a–z, 0–9, -), gleichzeitig Schlüssel im Instanzordner
  name: string;
  versionId: string;
  loader: "vanilla";
  createdAt: number;
}

const FORBIDDEN = /[\u0000-\u001f<>:"/\\|?*]/;

export function slugify(name: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  let base = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30).replace(/-+$/g, "");
  if (!base) base = "instanz";
  let slug = base;
  for (let n = 2; used.has(slug); n++) slug = `${base}-${n}`;
  return slug;
}

export function validateInstanceName(name: string, existing: Instance[]): string | null {
  const n = name.trim();
  if (!n) return "Bitte einen Namen eingeben.";
  if (n.length > 40) return "Der Name darf höchstens 40 Zeichen lang sein.";
  if (FORBIDDEN.test(n)) return "Der Name enthält unzulässige Zeichen.";
  if (existing.some((i) => i.name.toLowerCase() === n.toLowerCase())) return "Eine Instanz mit diesem Namen gibt es schon.";
  return null;
}

export function createInstance(name: string, versionId: string, existing: Instance[], now = Date.now()): Instance {
  return { id: slugify(name, existing.map((i) => i.id)), name: name.trim(), versionId, loader: "vanilla", createdAt: now };
}

/** Liest gespeicherte Instanzen robust ein; Ungültiges wird verworfen. */
export function parseInstances(raw: unknown): Instance[] {
  if (!Array.isArray(raw)) return [];
  const out: Instance[] = [];
  for (const r of raw as Record<string, unknown>[]) {
    if (typeof r?.id === "string" && /^[a-z0-9][a-z0-9-]{0,39}$/.test(r.id) && typeof r.name === "string" && r.name.trim() && typeof r.versionId === "string" && r.versionId && !out.some((o) => o.id === r.id))
      out.push({ id: r.id, name: r.name.slice(0, 40), versionId: r.versionId, loader: "vanilla", createdAt: typeof r.createdAt === "number" ? r.createdAt : 0 });
  }
  return out;
}

export async function loadInstances(kv?: KV): Promise<Instance[]> {
  return parseInstances(await (kv ?? (await getKV())).get<unknown>("instances"));
}
export async function saveInstances(list: Instance[], kv?: KV): Promise<void> {
  await (kv ?? (await getKV())).set("instances", list);
}

export async function loadAccount(kv?: KV): Promise<Profile | null> {
  const p = await (kv ?? (await getKV())).get<Profile | null>("account");
  return p && typeof p.name === "string" && typeof p.uuid === "string" ? p : null;
}
export async function saveAccount(p: Profile | null, kv?: KV): Promise<void> {
  await (kv ?? (await getKV())).set("account", p);
}
