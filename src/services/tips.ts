import { t, type Key } from "../i18n";

export interface Tip {
  kind: "launcher" | "minecraft";
  key: Key;
}

/** Nur Aussagen, die tatsächlich stimmen (Funktionen von LimoLauncher bzw. bekanntes Minecraft-Verhalten). */
const K = (n: number): Key => `tip.${n}` as Key;
export const TIPS: Tip[] = Array.from({ length: 20 }, (_, i) => ({ kind: i < 13 ? ("launcher" as const) : ("minecraft" as const), key: K(i + 1) }));

export function tipAt(index: number): { kind: Tip["kind"]; text: string } {
  const n = TIPS.length;
  const tip = TIPS[((index % n) + n) % n];
  return { kind: tip.kind, text: t(tip.key) };
}
