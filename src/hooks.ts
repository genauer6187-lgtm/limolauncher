import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { DEFAULT_SETTINGS, loadSettings, saveSettings, validateSettings, type Settings, type SettingsErrors } from "./services/settings";
import { detectJava, type JavaStatus } from "./services/java";
import { defaultFetch, loadVersions, type VersionsResult } from "./services/versions";
import { getKV } from "./services/storage";
import { launcher, message, type GameState, type InstallProgress, type Profile } from "./services/launcher";
import { gameSession } from "./services/game";
import { isAuthError, stripAuth } from "./services/play";
import { loadAccount, loadInstances, saveAccount, saveInstances, type Instance } from "./services/instances";
import { createUpdateController, REPO_SLUG } from "./services/updateService";
import { loadNews, type NewsResult } from "./services/news";
import { MAX_CHECK_MS, MAX_SPLASH_MS, MIN_SPLASH_MS, shouldAutoInstall } from "./services/startup";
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

export function useUpdater(settings: Settings | null, onChecked: (ts: number) => void, startupDone: boolean) {
  const [controller, setController] = useState<UpdateController | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const onCheckedRef = useRef(onChecked);
  onCheckedRef.current = onChecked;

  useEffect(() => {
    let alive = true;
    void createUpdateController((ts) => onCheckedRef.current(ts)).then((c) => alive && setController(c));
    return () => {
      alive = false;
    };
  }, []);

  const state = useSyncExternalStore(controller?.subscribe ?? noopSubscribe, controller?.getState ?? (() => PENDING));

  // Nach dem Start (Startbildschirm) gefundene Updates, z. B. durch „Jetzt prüfen“, werden automatisch geladen; installiert wird mit Zustimmung.
  useEffect(() => {
    if (controller && startupDone && state.phase === "available" && settingsRef.current?.updates.autoDownload) void controller.download();
  }, [state.phase, controller, startupDone]);

  return { state, controller };
}

/**
 * Startablauf wie bei Discord: sofort nach Updates suchen, bei Fund laden und installieren (Neustart durch den Installer),
 * sonst weiter in die App. Der Startbildschirm bleibt mindestens MIN_SPLASH_MS sichtbar und höchstens MAX_SPLASH_MS.
 */
export function useStartup(settings: Settings | null, controller: UpdateController | null, onDone: () => void) {
  const started = useRef(false);
  const finished = useRef(false);
  const t0 = useRef(Date.now());
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    setTimeout(() => onDoneRef.current(), Math.max(0, MIN_SPLASH_MS - (Date.now() - t0.current)));
  }, []);

  useEffect(() => {
    const t = setTimeout(finish, MAX_SPLASH_MS);
    return () => clearTimeout(t);
  }, [finish]);

  useEffect(() => {
    if (started.current || !settings || !controller) return;
    started.current = true;
    void (async () => {
      try {
        if (!settings.updates.autoCheck || controller.getState().phase === "unavailable") return;
        await Promise.race([controller.check(), new Promise<void>((r) => setTimeout(r, MAX_CHECK_MS))]);
        if (shouldAutoInstall(settings, controller.getState(), gameSession.isRunning())) {
          await controller.download();
          if (controller.getState().phase === "ready") await controller.install(); // Windows: beendet die App und startet sie nach der Installation neu
        }
      } finally {
        finish();
      }
    })();
  }, [settings, controller, finish]);
}

export function useNews() {
  const [result, setResult] = useState<NewsResult | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const [fetch, kv] = await Promise.all([defaultFetch(), getKV()]);
      const r = await loadNews({ fetch, kv, repo: REPO_SLUG });
      if (alive) {
        setResult(r);
        setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);
  return { loading, result };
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

export function useAccount(clientId: string) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [hasSession, setHasSession] = useState(false);
  const [verifiedAt, setVerifiedAt] = useState<number | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  useEffect(() => {
    void (async () => {
      const has = await launcher.msHasSession().catch(() => false);
      setHasSession(has);
      setProfile(has ? await loadAccount() : null);
      const kv = await getKV();
      const o = has ? await kv.get<{ at: number }>("ownership") : undefined;
      setVerifiedAt(typeof o?.at === "number" ? o.at : null);
    })();
  }, []);
  /** Merkt sich, wann Microsoft den Besitz von Minecraft zuletzt bestätigt hat (Anmeldung, Prüfung oder erfolgreicher Spielstart). */
  const markVerified = useCallback(() => {
    const at = Date.now();
    setVerifiedAt(at);
    void getKV().then((kv) => kv.set("ownership", { at }));
  }, []);
  const signedIn = useCallback((p: Profile) => {
    setProfile(p);
    setHasSession(true);
    setVerifyError(null);
    void saveAccount(p);
    markVerified();
  }, [markVerified]);
  const signOut = useCallback(async () => {
    await launcher.msLogout().catch(() => undefined);
    setProfile(null);
    setHasSession(false);
    setVerifiedAt(null);
    await saveAccount(null);
    await getKV().then((kv) => kv.set("ownership", null));
  }, []);
  /** Fragt Microsoft/Minecraft jetzt aktiv, ob das angemeldete Konto Minecraft: Java Edition besitzt. */
  const verify = useCallback(async () => {
    setVerifying(true);
    setVerifyError(null);
    try {
      const p = await launcher.msVerify(clientId);
      setProfile(p);
      void saveAccount(p);
      markVerified();
    } catch (e) {
      const m = message(e);
      setVerifyError(stripAuth(m));
      if (isAuthError(m)) await signOut();
    } finally {
      setVerifying(false);
    }
  }, [clientId, markVerified, signOut]);
  return { profile, hasSession, verifiedAt, verifying, verifyError, signedIn, signOut, verify, markVerified };
}
