import { useCallback, useEffect, useRef, useState } from "react";
import { Rail } from "./components/Rail";
import { Sidebar, type PageId } from "./components/Sidebar";
import { StatusBar } from "./components/StatusBar";
import { UpdateBanner } from "./components/UpdateBanner";
import { CreateInstanceDialog, InstallDialog, LoginDialog } from "./components/Dialogs";
import { InstancePanel } from "./components/InstancePanel";
import { Splash } from "./components/Splash";
import { Dialog } from "./components/ui";
import type { EditState } from "./components/EditableList";
import { useAccount, useGame, useInstalled, useInstall, useInstances, useJava, useNews, useOnline, useSettings, useStartup, useUpdater, useVersions } from "./hooks";
import { resolveLanguage, setLanguage, t } from "./i18n";
import { Home } from "./pages/Home";
import { SettingsPage, type Tab } from "./pages/Settings";
import { UnavailablePage } from "./pages/Unavailable";
import { VersionsPage } from "./pages/Versions";
import { BUILTIN_CLIENT_ID, resolveClientId } from "./services/authConfig";
import type { Instance } from "./services/instances";
import { launcher, message } from "./services/launcher";
import type { Layout } from "./services/layout";
import { isAuthError, nextPlayStep, stripAuth } from "./services/play";
import { applyTheme } from "./services/theme";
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
  // Sprache (synchron vor dem Zeichnen, damit alle Texte stimmen) und Farbschema anwenden
  setLanguage(resolveLanguage(settings?.language ?? "auto", navigator.language));
  useEffect(() => {
    if (settings) applyTheme(settings.theme, settings.accent);
  }, [settings?.theme, settings?.accent]); // eslint-disable-line react-hooks/exhaustive-deps

  const [page, setPage] = useState<PageId>("home");
  const [editing, setEditing] = useState(false);
  const [settingsTab, setSettingsTab] = useState<{ key: number; tab: Tab }>({ key: 0, tab: "general" });
  const [dialog, setDialog] = useState<DialogState>(null);
  const versions = useVersions();
  const java = useJava(settings?.javaPath);
  const online = useOnline();
  const { instances, add: addInstance } = useInstances();
  const { installed, refresh: refreshInstalled } = useInstalled(settings?.dataDir);
  const install = useInstall();
  const game = useGame();
  const clientId = resolveClientId(BUILTIN_CLIENT_ID, settings?.msClientId ?? "");
  const account = useAccount(clientId);
  const onChecked = useCallback((ts: number) => update((s) => ({ ...s, updates: { ...s.updates, lastCheckedAt: ts } }), true), [update]);
  const [startupDone, setStartupDone] = useState(false);
  const { state: up, controller } = useUpdater(settings, onChecked, startupDone);
  useStartup(settings, controller, () => setStartupDone(true));
  const news = useNews();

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
  const setLayout = (key: "nav" | "home" | "rail") => (next: EditState) =>
    update((s) => ({ ...s, layout: { ...s.layout, [key]: next.order, [`${key}Hidden`]: next.hidden } as Layout }), true);
  const startEditing = () => {
    setPage("home");
    setEditing(true);
  };

  /** Installiert (oder repariert) eine Version mit Fortschrittsdialog. */
  const installVersion = useCallback(async (versionId: string): Promise<boolean> => {
    const result = await install.start(versionId, live.current.settings?.dataDir ?? "");
    if (result === "ok") await refreshInstalled();
    return result === "ok";
  }, [install, refreshInstalled]);

  /** Klick auf „Spielen“: installieren → Anmeldung → starten. Jeder Schritt setzt den Ablauf fort. */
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
        account.markVerified(); // der Start erfolgt nur, wenn Microsoft den Besitz soeben bestätigt hat
      } catch (e) {
        const m = message(e);
        if (isAuthError(m)) {
          await account.signOut();
          setDialog({ kind: "login" });
        } else setDialog({ kind: "error", title: t("ap.startFail"), text: stripAuth(m) });
      }
    }
  }, [installVersion, account]);

  // Minecraft unerwartet beendet: Fehlercode und letzte Logzeilen (ohne Token) anzeigen
  const { exit, clearExit } = game;
  useEffect(() => {
    if (exit && exit.exitCode !== 0 && exit.exitCode !== null) {
      setDialog({ kind: "error", title: t("ap.crashTitle"), text: t("ap.crashText", { code: exit.exitCode }), tail: exit.tail ?? undefined });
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
  const accountName = account.hasSession ? (account.profile?.name ?? t("acc.signedFallback")) : null;

  return (
    <div className={`shell${showRail ? "" : " no-rail"}`}>
      <Sidebar page={page} onNavigate={setPage} updateBadge={updateBadge} layout={settings.layout} editing={editing} onLayout={setLayout("nav")} />
      <main className="content">
        {editing && (
          <div className="banner banner-edit" role="status">
            <div className="banner-text"><strong>{t("ed.banner")}</strong></div>
            <div className="banner-actions"><button className="btn btn-primary" onClick={() => setEditing(false)}>{t("ed.done")}</button></div>
          </div>
        )}
        <UpdateBanner state={up} controller={controller} onRestart={() => setDialog({ kind: "restart" })} onOpenAbout={() => openSettings("about")} />
        {page === "home" && !editing && (
          <div className="edit-toggle-row"><button className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}>✎ {t("ed.edit")}</button></div>
        )}
        {page === "home" && <Home instances={instances} installed={installed} java={java} settings={settings} layout={settings.layout} editing={editing} running={game.running} account={accountName} onLayout={setLayout("home")} onSelect={selectInstance} onCreate={() => setDialog({ kind: "create-instance" })} onPlay={() => void play()} onUnavailable={unavailable} />}
        {page === "play" && (
          <div className="page">
            <header className="page-head"><h1>{t("nav.play")}</h1></header>
            <section className="panel"><InstancePanel instances={instances} selectedId={settings.selectedInstance} installed={installed} running={game.running} account={accountName} onSelect={selectInstance} onCreate={() => setDialog({ kind: "create-instance" })} onPlay={() => void play()} /></section>
          </div>
        )}
        {page === "versions" && <VersionsPage versions={versions} installed={installed} onInstall={onInstallClick} />}
        {page === "settings" && (
          <SettingsPage key={settingsTab.key} initialTab={settingsTab.tab} settings={settings} errors={errors} update={update} java={java} updater={up} controller={controller} onRestart={() => setDialog({ kind: "restart" })}
            profile={account.profile} hasSession={account.hasSession} gameRunning={game.running} clientReady={!!clientId}
            verifiedAt={account.verifiedAt} verifying={account.verifying} verifyError={account.verifyError} onVerify={() => void account.verify()}
            onLogin={() => setDialog(clientId ? { kind: "login" } : { kind: "client-id" })} onLogout={() => void account.signOut()} onEditLayout={startEditing} />
        )}
        {(page === "mods" || page === "shaders" || page === "resourcepacks") && <UnavailablePage id={page} />}
      </main>
      {showRail && <Rail versions={versions} installed={installed} news={news} layout={settings.layout} editing={editing} onLayout={setLayout("rail")} onInstall={onInstallClick} onShowAll={() => setPage("versions")} />}
      <StatusBar java={java} update={up} online={online} versions={versions.result} dataDir={settings.dataDir} account={accountName} gameRunning={game.running} onOpenAbout={() => openSettings("about")} />

      {install.state && <InstallDialog versionId={install.state.versionId} progress={install.state.progress} error={install.state.error} onCancel={install.cancel} onClose={install.dismiss} />}
      {dialog?.kind === "create-instance" && (
        <CreateInstanceDialog versions={versionData} installed={installed} existing={instances} defaultVersion={dialog.version} onClose={closeDialog} onCreate={(i) => { addInstance(i); selectInstance(i.id); setDialog(null); }} />
      )}
      {dialog?.kind === "login" && (
        <LoginDialog clientId={clientId} onClose={closeDialog} onSuccess={(p) => { account.signedIn(p); setDialog(null); void play({ hasSession: true }); }} />
      )}
      {dialog?.kind === "client-id" && (
        <Dialog title={t("ap.clientTitle")} onClose={closeDialog} actions={<button className="btn btn-primary" onClick={closeDialog}>{t("common.ok")}</button>}>
          <p>{t("ap.clientText")}</p>
        </Dialog>
      )}
      {dialog?.kind === "error" && (
        <Dialog title={dialog.title} onClose={closeDialog} actions={<button className="btn btn-primary" onClick={closeDialog}>{t("common.close")}</button>}>
          <p>{dialog.text}</p>
          {dialog.tail && <pre className="tail">{dialog.tail}</pre>}
        </Dialog>
      )}
      {dialog?.kind === "unavailable" && (
        <Dialog title={t("ap.unavailTitle")} onClose={closeDialog} actions={<button className="btn btn-primary" onClick={closeDialog}>{t("common.ok")}</button>}>
          <p>{t("ap.unavailText", { what: dialog.what })}</p>
        </Dialog>
      )}
      {dialog?.kind === "restart" && (
        <Dialog title={t("ap.restartTitle")} onClose={closeDialog} actions={<><button className="btn btn-ghost" onClick={closeDialog}>{t("common.later")}</button><button className="btn btn-primary" onClick={() => void confirmRestart()}>{t("ub.restart")}</button></>}>
          <p>{t("ap.restartText", { v: up.availableVersion ?? "" })}</p>
        </Dialog>
      )}
      {dialog?.kind === "game-running" && (
        <Dialog title={t("ap.gameRunTitle")} onClose={closeDialog} actions={<button className="btn btn-primary" onClick={closeDialog}>{t("common.ok")}</button>}>
          <p>{t("ap.gameRunText")}</p>
        </Dialog>
      )}
    </div>
  );
}
