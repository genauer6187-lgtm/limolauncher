import { compareSemver, parseSemver } from "./semver";

export type UpdatePhase =
  | "unavailable" // nicht konfiguriert oder nicht in der Desktop-App
  | "idle"
  | "checking"
  | "up-to-date"
  | "available"
  | "downloading"
  | "ready"
  | "installing"
  | "error";

export type UpdateErrorKind = "network" | "timeout" | "manifest" | "incompatible" | "signature" | "download" | "install" | "unknown";
export interface UpdateError {
  kind: UpdateErrorKind;
  message: string; // verständlicher deutscher Text
  detail?: string; // Originalmeldung des Updaters (für Diagnose)
}

export type DownloadEvent =
  | { event: "Started"; data: { contentLength?: number } }
  | { event: "Progress"; data: { chunkLength: number } }
  | { event: "Finished" };

/** Schmale Schnittstelle zum Tauri-Updater – so ist die Logik ohne Tauri testbar. */
export interface UpdateHandle {
  version: string;
  currentVersion: string;
  body?: string;
  date?: string;
  download(onEvent: (e: DownloadEvent) => void, opts: { timeout: number }): Promise<void>;
  install(): Promise<void>;
  close(): Promise<void>;
}
export interface UpdaterBackend {
  check(opts: { timeout: number }): Promise<UpdateHandle | null>;
}

export type UnavailableReason = "not-configured" | "not-desktop";

export interface UpdateState {
  phase: UpdatePhase;
  currentVersion: string;
  availableVersion?: string;
  notes?: string;
  pubDate?: string;
  progress?: { downloaded: number; total?: number };
  error?: UpdateError;
  lastCheckedAt?: number;
  unavailableReason?: UnavailableReason;
  configProblems?: string[];
  dismissed?: boolean;
}

export interface UpdaterDeps {
  backend: UpdaterBackend;
  currentVersion: string;
  availability: { available: true } | { available: false; reason: UnavailableReason; problems?: string[] };
  isGameRunning: () => boolean;
  relaunch: () => Promise<void>;
  onChecked?: (timestamp: number) => void;
  now?: () => number;
  checkTimeoutMs?: number;
  downloadTimeoutMs?: number;
}

export type InstallResult = { ok: true } | { ok: false; reason: "game-running" | "not-ready" | "failed" };

const MAX_NOTES = 2000;

/** Übersetzt Fehlermeldungen des Updaters in eine Kategorie plus verständlichen Text. */
export function classifyUpdateError(err: unknown, context: "check" | "download" | "install" = "check"): UpdateError {
  const detail = typeof err === "string" ? err : err instanceof Error ? err.message : JSON.stringify(err ?? "");
  const d = detail.toLowerCase();
  const make = (kind: UpdateErrorKind, message: string): UpdateError => ({ kind, message, detail });
  if (/signature|minisign|signatur/.test(d))
    return make("signature", "Die Signatur des Updates ist ungültig. Das Update wurde abgelehnt und nicht installiert.");
  if (/platform.*not found|not found in the response|no.*platforms?|target.*not (?:found|supported)/.test(d))
    return make("incompatible", "Der Update-Feed enthält kein Update für diese Windows-Version (Windows x64).");
  if (/timed out|timeout|deadline/.test(d)) return make("timeout", "Der Update-Server hat nicht rechtzeitig geantwortet. Bitte später erneut versuchen.");
  if (/release json|deserializ|missing field|semver|expected value|invalid (?:json|manifest|version)|could not parse/.test(d))
    return make("manifest", "Der Update-Feed ist ungültig und wurde ignoriert.");
  if (/network|dns|connect|offline|error sending request|failed to fetch|unreachable|status code|\b[45]\d\d\b|tls|certificate/.test(d))
    return make(context === "check" ? "network" : "download", context === "check" ? "Der Update-Server ist nicht erreichbar. Prüfe deine Internetverbindung." : "Der Download wurde unterbrochen. Die installierte Version ist unverändert.");
  if (context === "download") return make("download", "Das Update konnte nicht heruntergeladen werden. Die installierte Version ist unverändert.");
  if (context === "install") return make("install", "Das Update konnte nicht installiert werden. Die installierte Version ist unverändert.");
  return make("unknown", "Die Update-Prüfung ist fehlgeschlagen.");
}

export class UpdateController {
  private state: UpdateState;
  private handle: UpdateHandle | null = null;
  private listeners = new Set<() => void>();
  private lastProgressEmit = 0;

  constructor(private deps: UpdaterDeps) {
    const a = deps.availability;
    this.state = a.available
      ? { phase: "idle", currentVersion: deps.currentVersion }
      : { phase: "unavailable", currentVersion: deps.currentVersion, unavailableReason: a.reason, configProblems: a.problems };
  }

  getState = (): UpdateState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private set(patch: Partial<UpdateState>): void {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  private async dropHandle(): Promise<void> {
    const h = this.handle;
    this.handle = null;
    try {
      await h?.close();
    } catch {
      /* schon freigegeben */
    }
  }

  /** Setzt die Update-Einstellung zum Verwerfen des Hinweises zurück (z. B. bei neuer Version). */
  dismiss(): void {
    this.set({ dismissed: true });
  }

  async check(): Promise<void> {
    const { phase } = this.state;
    if (phase === "unavailable" || phase === "checking" || phase === "downloading" || phase === "installing" || phase === "ready") return;
    const now = this.deps.now ?? Date.now;
    this.set({ phase: "checking", error: undefined });
    try {
      const h = await this.deps.backend.check({ timeout: this.deps.checkTimeoutMs ?? 15_000 });
      const ts = now();
      this.deps.onChecked?.(ts);
      if (!h) {
        await this.dropHandle();
        this.set({ phase: "up-to-date", lastCheckedAt: ts, availableVersion: undefined, notes: undefined, pubDate: undefined, progress: undefined });
        return;
      }
      if (!parseSemver(h.version)) {
        await h.close().catch(() => undefined);
        this.set({ phase: "error", lastCheckedAt: ts, error: { kind: "manifest", message: "Der Update-Feed enthält keine gültige Versionsnummer und wurde ignoriert.", detail: h.version } });
        return;
      }
      // Zusätzliche Absicherung zum Updater: gleiche/niedrigere Versionen lösen nie ein normales Update aus.
      if (compareSemver(h.version, this.deps.currentVersion) <= 0) {
        await h.close().catch(() => undefined);
        this.set({ phase: "up-to-date", lastCheckedAt: ts, availableVersion: undefined, notes: undefined });
        return;
      }
      await this.dropHandle();
      this.handle = h;
      this.set({
        phase: "available",
        availableVersion: h.version,
        notes: h.body ? h.body.slice(0, MAX_NOTES) : undefined,
        pubDate: h.date,
        lastCheckedAt: ts,
        progress: undefined,
        dismissed: false,
      });
    } catch (e) {
      this.set({ phase: "error", error: classifyUpdateError(e, "check") });
    }
  }

  async download(): Promise<void> {
    const h = this.handle;
    if (this.state.phase !== "available" || !h) return;
    const now = this.deps.now ?? Date.now;
    let downloaded = 0;
    let total: number | undefined;
    this.lastProgressEmit = 0;
    this.set({ phase: "downloading", progress: { downloaded: 0 }, error: undefined });
    try {
      await h.download(
        (ev) => {
          if (ev.event === "Started") total = ev.data.contentLength;
          else if (ev.event === "Progress") downloaded += ev.data.chunkLength;
          const t = now();
          if (ev.event === "Finished" || t - this.lastProgressEmit >= 100) {
            this.lastProgressEmit = t;
            this.set({ progress: { downloaded, total } });
          }
        },
        { timeout: this.deps.downloadTimeoutMs ?? 600_000 },
      );
      this.set({ phase: "ready", progress: { downloaded, total } });
    } catch (e) {
      await this.dropHandle();
      this.set({ phase: "error", progress: undefined, error: classifyUpdateError(e, "download") });
    }
  }

  /** Installiert das fertig geladene Update. Beendet nie ein laufendes Spiel: läuft eines, wird abgelehnt. */
  async install(): Promise<InstallResult> {
    const h = this.handle;
    if (this.state.phase !== "ready" || !h) return { ok: false, reason: "not-ready" };
    if (this.deps.isGameRunning()) return { ok: false, reason: "game-running" };
    this.set({ phase: "installing" });
    try {
      await h.install(); // Windows: beendet die App, sobald der Installer gestartet ist
      await this.deps.relaunch();
      return { ok: true };
    } catch (e) {
      await this.dropHandle();
      this.set({ phase: "error", error: classifyUpdateError(e, "install") });
      return { ok: false, reason: "failed" };
    }
  }
}
