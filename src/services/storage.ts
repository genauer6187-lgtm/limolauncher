import { isTauri } from "./runtime";

/** Minimaler Schlüssel-Wert-Speicher; im Desktop über plugin-store (Datei), im Browser über localStorage. */
export interface KV {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
}

export function memoryKV(initial: Record<string, unknown> = {}): KV {
  const data = new Map(Object.entries(initial));
  return {
    async get<T>(key: string) {
      return data.get(key) as T | undefined;
    },
    async set(key, value) {
      data.set(key, structuredClone(value));
    },
  };
}

function localStorageKV(): KV {
  return {
    async get<T>(key: string) {
      try {
        const raw = localStorage.getItem(`limolauncher:${key}`);
        return raw === null ? undefined : (JSON.parse(raw) as T);
      } catch {
        return undefined;
      }
    },
    async set(key, value) {
      try {
        localStorage.setItem(`limolauncher:${key}`, JSON.stringify(value));
      } catch {
        /* Speicher voll/gesperrt: Einstellungen gelten dann nur für diese Sitzung */
      }
    },
  };
}

let shared: Promise<KV> | null = null;
export function getKV(): Promise<KV> {
  shared ??= (async (): Promise<KV> => {
    if (!isTauri()) return localStorageKV();
    const { load } = await import("@tauri-apps/plugin-store");
    const store = await load("limolauncher.json", { defaults: {}, autoSave: false });
    return {
      async get<T>(key: string) {
        return (await store.get<T>(key)) ?? undefined;
      },
      async set(key, value) {
        await store.set(key, value);
        await store.save();
      },
    };
  })();
  return shared;
}
