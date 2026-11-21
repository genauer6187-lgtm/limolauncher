import type { UpdateHandle, UpdaterBackend } from "../src/services/updater";

/** Strukturell echte Minisign-Container (nur Testdaten, keine gültigen Schlüssel/Signaturen). */
export const fakePubkey = () => btoa("untrusted comment: minisign public key: TEST\nRWQTESTTESTTESTTESTTESTTESTTESTTESTTESTTESTTESTTESTTEST\n");
export const fakeSignature = () => btoa("untrusted comment: signature from tauri secret key\nRUTEST\ntrusted comment: timestamp:1\tfile:x.exe\nGLOBAL\n");

export const goodFeed = (over: Record<string, unknown> = {}) => ({
  version: "1.2.3",
  notes: "Fehlerbehebungen",
  pub_date: "2026-11-01T10:00:00Z",
  platforms: { "windows-x86_64": { signature: fakeSignature(), url: "https://github.com/o/r/releases/download/v1.2.3/LimoLauncher_1.2.3_x64-setup.exe" } },
  ...over,
});

export type FakeHandle = UpdateHandle & { closed: boolean; installed: boolean };
export function fakeHandle(over: Partial<UpdateHandle> = {}): FakeHandle {
  const h: FakeHandle = {
    version: "1.1.0",
    currentVersion: "1.0.0",
    body: "Neue Funktionen",
    closed: false,
    installed: false,
    async download(onEvent) {
      onEvent({ event: "Started", data: { contentLength: 300 } });
      onEvent({ event: "Progress", data: { chunkLength: 100 } });
      onEvent({ event: "Progress", data: { chunkLength: 200 } });
      onEvent({ event: "Finished" });
    },
    async install() {
      h.installed = true;
    },
    async close() {
      h.closed = true;
    },
    ...over,
  };
  return h;
}
export const backendOf = (fn: () => Promise<UpdateHandle | null>): UpdaterBackend & { calls: number } => {
  const b = { calls: 0, async check() { b.calls++; return fn(); } };
  return b;
};
