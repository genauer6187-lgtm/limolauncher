import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { DEFAULT_SETTINGS, loadSettings, saveSettings, validateSettings, type Settings, type SettingsErrors } from "./services/settings";
import { detectJava, type JavaStatus } from "./services/java";
import { defaultFetch, loadVersions, type VersionsResult } from "./services/versions";
import { getKV } from "./services/storage";
import { launcher, message, type GameState, type InstallProgress, type Profile } from "./services/launcher";
import { gameSession } from "./services/game";
import { loadAccount, loadInstances, saveAccount, saveInstances, type Instance } from "./services/instances";
import { createUpdateController } from "./services/updateService";
import type { UpdateController, UpdateState } from "./services/updater";

export function useSettings() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [errors, setErrors] = useState<SettingsErrors>({});
  const ref = useRef<Settings>(DEFAULT_SETTINGS);
  useEffect(() => {
    void loadSettings().then((s) => {
      ref.current = s;
      setSettings(s);
    });
  }, []);
  /** Übernimmt eine Änderung nur, wenn alle Werte gültig sind; ungültige Eingaben werden als Fehler gemeldet, nicht gespeichert. */
  const update = useCallback((fn: (s: Settings) => Settings, silent = false): boolean => {
    const candidate = fn(ref.current);
    const errs = validateSettings(candidate);
    if (!silent) setErrors(errs);
    if (Object.keys(errs).length) return false;
    ref.current = candidate;
    setSettings(candidate);
    void saveSettings(candidate);
    return true;
  }, []);
  return { settings, errors, update };
}

const PENDING: UpdateState = { phase: "idle", currentVersion: "" };
const noopSubscribe = () => () => undefined;

export function useUpdater(settings: Settings | null, onChecked: (ts: number) => void) {
  const [controller, setController] = useState<UpdateController | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const onCheckedRef = useRef(onChecked);
  onCheckedRef.current = onChecked;
  const startup = useRef({ started: false, armed: false });

  useEffect(() => {
    let alive = true;
    void createUpdateController((ts) => onCheckedRef.current(ts)).then((c) => alive && setController(c));
    return () => {
      alive = false;
    };
  }, []);

  const state = useSyncExternalStore(controller?.subscribe ?? noopSubscribe, controller?.getState ?? (() => PENDING));

  // Beim Start still im Hintergrund prüfen (kurz verzögert, damit der Start nicht gebremst wird).
  const loaded = settings !== null;
  useEffect(() => {
    if (!controller || !loaded || startup.current.started) return;
    startup.current.started = true;
    if (!settingsRef.current?.updates.autoCheck) return;
    startup.current.armed = true;
    const t = setTimeout(() => void controller.check(), 4000);
    return () => clearTimeout(t);
  }, [controller, loaded]);

  useEffect(() => {
    if (!controller) return;
    const u = settingsRef.current?.updates;
    if (state.phase === "available" && u?.autoDownload) void controller.download();
    if (state.phase === "ready") {
      // „Beim App-Start installieren“ gilt nur für das Update, das die Startprüfung gefunden hat.
      if (startup.current.armed && u?.installOnStart) void controller.install();
      startup.current.armed = false;
    }
    if (state.phase === "up-to-date" || state.phase === "error") startup.current.armed = false;
  }, [state.phase, controller]);

  return { state, controller };
}

export interface VersionsState {
  loading: boolean;
  result: VersionsResult | null;
  reload: () => void;
}
export function useVersions(): VersionsState {
  const [result, setResult] = useState<VersionsResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    void (async () => {
      const [fetch, kv] = await Promise.all([defaultFetch(), getKV()]);
      const r = await loadVersions({ fetch, kv });
      if (alive) {
        setResult(r);
        setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [tick]);
  return { loading, result, reload: useCallback(() => setTick((t) => t + 1), []) };
}

export function useJava(javaPath: string | undefined): JavaStatus {
  const [status, setStatus] = useState<JavaStatus>({ state: "checking" });
  useEffect(() => {
    if (javaPath === undefined) return;
    let alive = true;
    setStatus({ state: "checking" });
    void detectJava(javaPath).then((s) => alive && setStatus(s));
    return () => {
      alive = false;
    };
  }, [javaPath]);
  return status;
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

export function useInstances() {
  const [list, setList] = useState<Instance[]>([]);
  const ref = useRef<Instance[]>([]);
  useEffect(() => {
    void loadInstances().then((l) => {
      ref.current = l;
      setList(l);
    });
  }, []);
  const add = useCallback((i: Instance) => {
    const next = [...ref.current, i];
    ref.current = next;
    setList(next);
    void saveInstances(next);
  }, []);
  return { instances: list, add };
}

export function useInstalled(dataDir: string | undefined) {
  const [installed, setInstalled] = useState<Set<string>>(new Set());
  const refresh = useCallback(async () => {
    if (dataDir === undefined) return new Set<string>();
    const ids = new Set(await launcher.listInstalled(dataDir).catch(() => [] as string[]));
    setInstalled(ids);
    return ids;
  }, [dataDir]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  return { installed, refresh };
}

export interface InstallState {
  versionId: string;
  progress: InstallProgress | null;
  error: string | null;
}
export function useInstall() {
  const [state, setState] = useState<InstallState | null>(null);
  /** Liefert "ok", "cancelled" oder "error". */
  const start = useCallback(async (versionId: string, dataDir: string): Promise<"ok" | "cancelled" | "error"> => {
    setState({ versionId, progress: null, error: null });
    const unlisten = await launcher.onInstallProgress((p) => setState((s) => (s ? { ...s, progress: p } : s)));
    try {
      await launcher.installVersion(versionId, dataDir);
      setState(null);
      return "ok";
    } catch (e) {
      const m = message(e);
      if (m === "CANCELLED") {
        setState(null);
        return "cancelled";
      }
      setState((s) => (s ? { ...s, error: m } : s));
      return "error";
    } finally {
      unlisten();
    }
  }, []);
  const cancel = useCallback(() => void launcher.cancelInstall().catch(() => undefined), []);
  const dismiss = useCallback(() => setState(null), []);
  return { state, start, cancel, dismiss };
}

export function useGame() {
  const [running, setRunning] = useState(false);
  const [exit, setExit] = useState<GameState | null>(null);
  useEffect(() => {
    let alive = true;
    let unlisten: () => void = () => undefined;
    const apply = (r: boolean) => {
      gameSession.setRunning(r); // der Updater installiert nie, solange Minecraft läuft
      setRunning(r);
    };
    void launcher.gameRunning().then((r) => alive && apply(r)).catch(() => undefined);
    void launcher
      .onGameState((s) => {
        apply(s.running);
        if (!s.running) setExit(s);
      })
      .then((f) => (alive ? (unlisten = f) : f()));
    return () => {
      alive = false;
      unlisten();
    };
  }, []);
  return { running, exit, clearExit: useCallback(() => setExit(null), []) };
}

export function useAccount() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [hasSession, setHasSession] = useState(false);
  useEffect(() => {
    void (async () => {
      const has = await launcher.msHasSession().catch(() => false);
      setHasSession(has);
      setProfile(has ? await loadAccount() : null);
    })();
  }, []);
  const signedIn = useCallback((p: Profile) => {
    setProfile(p);
    setHasSession(true);
    void saveAccount(p);
  }, []);
  const signOut = useCallback(async () => {
    await launcher.msLogout().catch(() => undefined);
    setProfile(null);
    setHasSession(false);
    await saveAccount(null);
  }, []);
  return { profile, hasSession, signedIn, signOut };
}
