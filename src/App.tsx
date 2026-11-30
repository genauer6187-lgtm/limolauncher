import { useCallback, useEffect, useRef, useState } from "react";
import { Rail } from "./components/Rail";
import { Sidebar, type PageId } from "./components/Sidebar";
import { StatusBar } from "./components/StatusBar";
import { UpdateBanner } from "./components/UpdateBanner";
import { CreateInstanceDialog, InstallDialog, LoginDialog } from "./components/Dialogs";
import { InstancePanel } from "./components/InstancePanel";
import { Dialog } from "./components/ui";
import { useAccount, useGame, useInstalled, useInstall, useInstances, useJava, useNews, useOnline, useSettings, useStartup, useUpdater, useVersions } from "./hooks";
import { Splash } from "./components/Splash";
import { Home } from "./pages/Home";
import { SettingsPage, type Tab } from "./pages/Settings";
import { UnavailablePage } from "./pages/Unavailable";
import { VersionsPage } from "./pages/Versions";
import type { Instance } from "./services/instances";
import { launcher, message } from "./services/launcher";
import { isAuthError, nextPlayStep, stripAuth } from "./services/play";
import { BUILTIN_CLIENT_ID, resolveClientId } from "./services/authConfig";
import type { McVersion } from "./services/versions";

type DialogState =
  | { kind: "unavailable"; what: string }
  | { kind: "restart" }
  | { kind: "game-running" }
  | { kind: "create-instance"; version?: string }
  | { kind: "login" }
  | { kind: "client-id" }
  | { kind: "error"; title: string; text: string; tail?: string }
  | null;

export default function App() {
  const { settings, errors, update } = useSettings();
  const [page, setPage] = useState<PageId>("home");
  const [settingsTab, setSettingsTab] = useState<{ key: number; tab: Tab }>({ key: 0, tab: "general" });
  const [dialog, setDialog] = useState<DialogState>(null);
  const versions = useVersions();
  const java = useJava(settings?.javaPath);
  const online = useOnline();
  const { instances, add: addInstance } = useInstances();
  const { installed, refresh: refreshInstalled } = useInstalled(settings?.dataDir);
  const install = useInstall();
  const game = useGame();
  const account = useAccount();
  const onChecked = useCallback((ts: number) => update((s) => ({ ...s, updates: { ...s.updates, lastCheckedAt: ts } }), true), [update]);
  const [startupDone, setStartupDone] = useState(false);
  const { state: up, controller } = useUpdater(settings, onChecked, startupDone);
  useStartup(settings, controller, () => setStartupDone(true));
  const news = useNews();

  const clientId = resolveClientId(BUILTIN_CLIENT_ID, settings?.msClientId ?? "");
  const selected: Instance | undefined = instances.find((i) => i.id === settings?.selectedInstance) ?? instances[0];
  // aktuelle Werte für asynchrone Abläufe (nach Installation/Anmeldung ist `state` sonst veraltet)
  const live = useRef({ settings, selected, hasSession: account.hasSession, installed, clientId });
  live.current = { settings, selected, hasSession: account.hasSession, installed, clientId };

  const closeDialog = useCallback(() => setDialog(null), []);
  const openSettings = (tab: Tab) => {
    setSettingsTab((s) => ({ key: s.key + 1, tab }));
    setPage("settings");
  };
  const unavailable = (what: string) => setDialog({ kind: "unavailable", what });

  /** Installiert (oder repariert) eine Version mit Fortschrittsdialog. */
  const installVersion = useCallback(async (versionId: string): Promise<boolean> => {
    const result = await install.start(versionId, live.current.settings?.dataDir ?? "");
    if (result === "ok") await refreshInstalled();
    return result === "ok";
  }, [install, refreshInstalled]);

  /** Klick auf „Spielen“: installieren → Client-ID → Anmeldung → starten. Jeder Schritt setzt den Ablauf fort. */
  const play = useCallback(async (override?: { installed?: boolean; hasSession?: boolean }) => {
    const { settings: s, selected: inst } = live.current;
    if (!s || !inst) return;
    const step = nextPlayStep({
      installed: override?.installed ?? live.current.installed.has(inst.versionId),
      hasClientId: !!live.current.clientId,
      hasSession: override?.hasSession ?? live.current.hasSession,
    });
    if (step === "install") {
      if (await installVersion(inst.versionId)) void play({ installed: true });
    } else if (step === "client-id") {
      setDialog({ kind: "client-id" });
    } else if (step === "login") {
      setDialog({ kind: "login" });
    } else {
      try {
        await launcher.launchGame(s.dataDir, live.current.clientId, { instance: inst.id, versionId: inst.versionId, ramMinMb: s.ramMinMb, ramMaxMb: s.ramMaxMb, javaPath: s.javaPath || null, width: s.resolution.width, height: s.resolution.height, fullscreen: s.resolution.fullscreen });
      } catch (e) {
        const m = message(e);
        if (isAuthError(m)) {
          await account.signOut();
          setDialog({ kind: "login" });
        } else setDialog({ kind: "error", title: "Minecraft konnte nicht gestartet werden", text: stripAuth(m) });
      }
    }
  }, [installVersion, account]);

  // Minecraft unerwartet beendet: Fehlercode und letzte Logzeilen (ohne Token) anzeigen
  const { exit, clearExit } = game;
  useEffect(() => {
    if (exit && exit.exitCode !== 0 && exit.exitCode !== null) {
      setDialog({ kind: "error", title: "Minecraft wurde unerwartet beendet", text: `Fehlercode ${exit.exitCode}. Die letzten Zeilen des Spiel-Logs:`, tail: exit.tail ?? undefined });
    }
    if (exit) clearExit();
  }, [exit, clearExit]);

  const confirmRestart = async () => {
    setDialog(null);
    const result = await controller?.install();
    if (result && !result.ok && result.reason === "game-running") setDialog({ kind: "game-running" });
  };

  const selectInstance = (id: string) => update((s) => ({ ...s, selectedInstance: id }));

  if (!settings || !startupDone) return <Splash up={up} booting={!settings || !controller} />;

  const versionData = versions.result && versions.result.status !== "offline" ? versions.result.data : null;
  const showRail = page === "home";
  const updateBadge = up.phase === "available" || up.phase === "ready" || up.phase === "downloading";
  const onInstallClick = (v: McVersion) => void installVersion(v.id);
  const accountName = account.hasSession ? (account.profile?.name ?? "Angemeldet") : null;

  return (
    <div className={`shell${showRail ? "" : " no-rail"}`}>
      <Sidebar page={page} onNavigate={setPage} updateBadge={updateBadge} />
      <main className="content">
        <UpdateBanner state={up} controller={controller} onRestart={() => setDialog({ kind: "restart" })} onOpenAbout={() => openSettings("about")} />
        {page === "home" && <Home instances={instances} installed={installed} java={java} settings={settings} running={game.running} account={accountName} onSelect={selectInstance} onCreate={() => setDialog({ kind: "create-instance" })} onPlay={() => void play()} onUnavailable={unavailable} />}
        {page === "play" && (
          <div className="page">
            <header className="page-head"><h1>Spielen</h1></header>
            <section className="panel"><InstancePanel instances={instances} selectedId={settings.selectedInstance} installed={installed} running={game.running} account={accountName} onSelect={selectInstance} onCreate={() => setDialog({ kind: "create-instance" })} onPlay={() => void play()} /></section>
          </div>
        )}
        {page === "versions" && <VersionsPage versions={versions} installed={installed} onInstall={onInstallClick} />}
        {page === "settings" && <SettingsPage key={settingsTab.key} initialTab={settingsTab.tab} settings={settings} errors={errors} update={update} java={java} updater={up} controller={controller} onRestart={() => setDialog({ kind: "restart" })} profile={account.profile} hasSession={account.hasSession} gameRunning={game.running} clientReady={!!clientId} onLogin={() => setDialog(clientId ? { kind: "login" } : { kind: "client-id" })} onLogout={() => void account.signOut()} />}
        {(page === "mods" || page === "shaders" || page === "resourcepacks") && <UnavailablePage id={page} />}
      </main>
      {showRail && <Rail versions={versions} installed={installed} news={news} onInstall={onInstallClick} onShowAll={() => setPage("versions")} />}
      <StatusBar java={java} update={up} online={online} versions={versions.result} dataDir={settings.dataDir} account={accountName} gameRunning={game.running} onOpenAbout={() => openSettings("about")} />

      {install.state && <InstallDialog versionId={install.state.versionId} progress={install.state.progress} error={install.state.error} onCancel={install.cancel} onClose={install.dismiss} />}
      {dialog?.kind === "create-instance" && (
        <CreateInstanceDialog versions={versionData} installed={installed} existing={instances} defaultVersion={dialog.version} onClose={closeDialog} onCreate={(i) => { addInstance(i); selectInstance(i.id); setDialog(null); }} />
      )}
      {dialog?.kind === "login" && (
        <LoginDialog clientId={clientId} onClose={closeDialog} onSuccess={(p) => { account.signedIn(p); setDialog(null); void play({ hasSession: true }); }} />
      )}
      {dialog?.kind === "client-id" && (
        <Dialog title="Anmeldung noch nicht freigeschaltet" onClose={closeDialog} actions={<button className="btn btn-primary" onClick={closeDialog}>Verstanden</button>}>
          <p>Zum Starten von Minecraft ist die Anmeldung mit deinem Microsoft-Konto nötig. In dieser Version ist sie noch nicht freigeschaltet, weil Mojang die App-Kennung von LimoLauncher erst freigeben muss. Die Installation von Minecraft ist schon fertig. Sobald die Anmeldung freigeschaltet ist, reicht ein Klick auf „Mit Microsoft anmelden“.</p>
        </Dialog>
      )}
      {dialog?.kind === "error" && (
        <Dialog title={dialog.title} onClose={closeDialog} actions={<button className="btn btn-primary" onClick={closeDialog}>Schließen</button>}>
          <p>{dialog.text}</p>
          {dialog.tail && <pre className="tail">{dialog.tail}</pre>}
        </Dialog>
      )}
      {dialog?.kind === "unavailable" && (
        <Dialog title="Noch nicht verfügbar" onClose={closeDialog} actions={<button className="btn btn-primary" onClick={closeDialog}>Verstanden</button>}>
          <p>„{dialog.what}“ ist in dieser Version von LimoLauncher noch nicht freigeschaltet. Die Funktion wird später ergänzt – bis dahin zeigt der Launcher dafür keine vorgetäuschten Ergebnisse.</p>
        </Dialog>
      )}
      {dialog?.kind === "restart" && (
        <Dialog title="Update jetzt installieren?" onClose={closeDialog} actions={<><button className="btn btn-ghost" onClick={closeDialog}>Später</button><button className="btn btn-primary" onClick={() => void confirmRestart()}>Neu starten und installieren</button></>}>
          <p>LimoLauncher wird beendet, installiert Version {up.availableVersion} und startet danach neu. Einstellungen werden laufend gespeichert und bleiben erhalten.</p>
        </Dialog>
      )}
      {dialog?.kind === "game-running" && (
        <Dialog title="Minecraft läuft noch" onClose={closeDialog} actions={<button className="btn btn-primary" onClick={closeDialog}>Verstanden</button>}>
          <p>Das Update wird nicht installiert, solange eine Minecraft-Sitzung läuft – LimoLauncher beendet dein Spiel nie von selbst. Beende Minecraft und starte die Installation danach erneut. Das Update bleibt bereit.</p>
        </Dialog>
      )}
    </div>
  );
}
