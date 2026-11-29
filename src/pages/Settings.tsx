import { useState } from "react";
import emblem from "../assets/emblem.webp";
import { Toggle, ProgressBar, formatDate, formatMb } from "../components/ui";
import type { JavaStatus } from "../services/java";
import { RAM_LIMITS, RES_LIMITS, type Settings, type SettingsErrors } from "../services/settings";
import type { UpdateController, UpdateState } from "../services/updater";
import type { Profile } from "../services/launcher";
import { launcher } from "../services/launcher";

type Update = (fn: (s: Settings) => Settings) => boolean;
export type Tab = "general" | "java" | "account" | "about";

function NumField({ id, label, value, unit, min, max, step, error, onCommit }: { id: string; label: string; value: number; unit: string; min: number; max: number; step?: number; error?: string; onCommit: (n: number) => void }) {
  const [text, setText] = useState(String(value));
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="input-unit">
        <input id={id} className="input" type="number" inputMode="numeric" min={min} max={max} step={step} value={text} aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined}
          onChange={(e) => { setText(e.target.value); onCommit(e.target.value === "" ? NaN : Number(e.target.value)); }} />
        <span>{unit}</span>
      </div>
      {error && <small id={`${id}-err`} className="field-error">{error}</small>}
    </div>
  );
}

function TextField({ id, label, value, placeholder, hint, error, onCommit }: { id: string; label: string; value: string; placeholder: string; hint?: string; error?: string; onCommit: (v: string) => void }) {
  const [text, setText] = useState(value);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} className="input" type="text" spellCheck={false} placeholder={placeholder} value={text} aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined}
        onChange={(e) => { setText(e.target.value); onCommit(e.target.value.trim()); }} />
      {error ? <small id={`${id}-err`} className="field-error">{error}</small> : hint && <small className="muted">{hint}</small>}
    </div>
  );
}

function UpdateStatus({ state, controller, onRestart }: { state: UpdateState; controller: UpdateController | null; onRestart: () => void }) {
  const total = state.progress?.total;
  const pct = total ? ((state.progress?.downloaded ?? 0) / total) * 100 : undefined;
  switch (state.phase) {
    case "unavailable":
      return state.unavailableReason === "not-desktop" ? (
        <p className="muted">Updates sind nur in der installierten Desktop-App verfügbar.</p>
      ) : (
        <div className="notice notice-warn">
          <strong>Das Update-System ist noch nicht eingerichtet.</strong>
          <ul>{state.configProblems?.map((p) => <li key={p}>{p}</li>)}</ul>
          <small>Anleitung: docs/AUTO_UPDATE.md</small>
        </div>
      );
    case "idle": return <p className="muted">Noch nicht nach Updates gesucht.</p>;
    case "checking": return <p role="status">Suche nach Updates …</p>;
    case "up-to-date": return <p role="status"><span className="chip chip-ok">Aktuell</span> Du nutzt die neueste Version.</p>;
    case "available": return (
      <div role="status">
        <p><strong>Version {state.availableVersion}</strong> ist verfügbar{state.pubDate ? ` (veröffentlicht am ${formatDate(state.pubDate)})` : ""}.</p>
        <button className="btn btn-primary" onClick={() => void controller?.download()}>Update herunterladen</button>
      </div>
    );
    case "downloading": return (
      <div role="status">
        <p>Download von Version {state.availableVersion} … {total ? `${formatMb(state.progress?.downloaded ?? 0)} von ${formatMb(total)}` : formatMb(state.progress?.downloaded ?? 0)}</p>
        <ProgressBar value={pct} label="Download-Fortschritt des Launcher-Updates" />
      </div>
    );
    case "ready": return (
      <div role="status">
        <p><strong>Update bereit — zum Installieren neu starten.</strong> Die Signatur von Version {state.availableVersion} wurde geprüft.</p>
        <button className="btn btn-primary" onClick={onRestart}>Neu starten und installieren</button>
      </div>
    );
    case "installing": return <p role="status">Update wird installiert – LimoLauncher startet gleich neu …</p>;
    case "error": return (
      <div className="notice notice-err" role="alert">
        <strong>{state.error?.message}</strong>
        {state.error?.detail && <details><summary>Technische Details</summary><code>{state.error.detail}</code></details>}
      </div>
    );
  }
}

interface Props {
  settings: Settings;
  errors: SettingsErrors;
  update: Update;
  java: JavaStatus;
  updater: UpdateState;
  controller: UpdateController | null;
  onRestart: () => void;
  initialTab?: Tab;
  profile: Profile | null;
  hasSession: boolean;
  gameRunning: boolean;
  onLogin: () => void;
  onLogout: () => void;
}

export function SettingsPage({ settings, errors, update, java, updater, controller, onRestart, initialTab = "general", profile, hasSession, gameRunning, onLogin, onLogout }: Props) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const busy = ["checking", "downloading", "installing", "unavailable"].includes(updater.phase);
  const tabs: [Tab, string][] = [["general", "Allgemein"], ["java", "Java & Speicher"], ["account", "Konto"], ["about", "Über LimoLauncher"]];
  const u = settings.updates;
  const setU = (patch: Partial<Settings["updates"]>) => update((s) => ({ ...s, updates: { ...s.updates, ...patch } }));
  return (
    <div className="page">
      <header className="page-head"><h1>Einstellungen</h1></header>
      <div role="tablist" aria-label="Einstellungen" className="tabs">
        {tabs.map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} className={`tab${tab === id ? " is-active" : ""}`} onClick={() => setTab(id)}>{label}</button>)}
      </div>

      {tab === "general" && (
        <section className="panel form" role="tabpanel">
          <div className="field">
            <label htmlFor="lang">Sprache</label>
            <select id="lang" className="input" value="de" onChange={() => undefined}>
              <option value="de">Deutsch</option>
              <option value="en" disabled>English – noch nicht verfügbar</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="theme">Design</label>
            <select id="theme" className="input" value="dark" onChange={() => undefined}>
              <option value="dark">Dark Mode (Neon-Grün)</option>
              <option disabled>Hell – noch nicht verfügbar</option>
            </select>
          </div>
          <div className="row">
            <NumField id="res-w" label="Fensterbreite" unit="px" min={RES_LIMITS.minW} max={RES_LIMITS.maxW} value={settings.resolution.width} error={errors.width} onCommit={(n) => update((s) => ({ ...s, resolution: { ...s.resolution, width: n } }))} />
            <NumField id="res-h" label="Fensterhöhe" unit="px" min={RES_LIMITS.minH} max={RES_LIMITS.maxH} value={settings.resolution.height} error={errors.height} onCommit={(n) => update((s) => ({ ...s, resolution: { ...s.resolution, height: n } }))} />
          </div>
          <Toggle label="Minecraft im Vollbild starten" checked={settings.resolution.fullscreen} onChange={(v) => update((s) => ({ ...s, resolution: { ...s.resolution, fullscreen: v } }))} />
          <p className="muted">Die Auflösung gilt für künftige Spielstarts. Alle Änderungen werden automatisch gespeichert.</p>
        </section>
      )}

      {tab === "java" && (
        <section className="panel form" role="tabpanel">
          <div className="row">
            <NumField id="ram-min" label="Mindest-RAM" unit="MB" min={RAM_LIMITS.minMb} max={RAM_LIMITS.maxMb} step={RAM_LIMITS.step} value={settings.ramMinMb} error={errors.ramMinMb} onCommit={(n) => update((s) => ({ ...s, ramMinMb: n }))} />
            <NumField id="ram-max" label="Maximaler RAM" unit="MB" min={1024} max={RAM_LIMITS.maxMb} step={RAM_LIMITS.step} value={settings.ramMaxMb} error={errors.ramMaxMb} onCommit={(n) => update((s) => ({ ...s, ramMaxMb: n }))} />
          </div>
          <TextField id="java-path" label="Java-Pfad" value={settings.javaPath} placeholder="Leer lassen = Java aus dem System verwenden" hint="Beispiel: C:\Program Files\Java\jdk-21\bin\javaw.exe" error={errors.javaPath} onCommit={(v) => update((s) => ({ ...s, javaPath: v }))} />
          <p role="status" className={`notice notice-${java.state === "found" ? "ok" : java.state === "missing" ? "warn" : "idle"}`}>
            {java.state === "found" ? `Java ${java.info.major} erkannt (${java.info.version}).` : java.state === "checking" ? "Java wird geprüft …" : java.state === "unsupported" ? "Die Java-Prüfung ist nur in der Desktop-App verfügbar." : java.message}
          </p>
          <TextField id="data-dir" label="Speicherort für Instanzen" value={settings.dataDir} placeholder="Leer lassen = Standardordner" error={errors.dataDir} onCommit={(v) => update((s) => ({ ...s, dataDir: v }))} />
        </section>
      )}

      {tab === "account" && (
        <section className="panel form" role="tabpanel">
          <div className="account-row">
            <div>
              <strong>{hasSession ? (profile?.name ?? "Angemeldet") : "Nicht angemeldet"}</strong>
              <p className="muted">{hasSession ? "✓ Minecraft: Java Edition wurde über deine Microsoft-Anmeldung bestätigt und wird bei jedem Start erneut geprüft. Die Anmeldung liegt im Windows-Anmeldeinformationsspeicher – nie als Klartext-Datei." : "Ob du Minecraft: Java Edition besitzt, lässt sich nur über die Anmeldung mit deinem Microsoft-Konto bestätigen. Dateien auf dem PC reichen dafür nicht."}</p>
            </div>
            {hasSession ? (
              <button className="btn btn-secondary" disabled={gameRunning} onClick={onLogout}>Abmelden</button>
            ) : (
              <button className="btn btn-primary" disabled={!settings.msClientId || !!errors.msClientId} onClick={onLogin}>Mit Microsoft anmelden</button>
            )}
          </div>
          <hr />
          <TextField id="ms-client" label="Microsoft-Client-ID (Azure-App)" value={settings.msClientId} placeholder="z. B. 0b1c2d3e-4f50-6172-8394-a5b6c7d8e9f0" error={errors.msClientId} hint="Öffentliche App-Kennung, kein Passwort. Ohne sie ist keine Anmeldung möglich." onCommit={(v) => update((s) => ({ ...s, msClientId: v }))} />
          <p><strong>Einmalige Einrichtung</strong> (danach meldest du dich nur noch per Klick im Browser an – ohne Code):</p>
          <ol className="guide">
            <li>Azure-Portal öffnen → <strong>App-Registrierungen → Neue Registrierung</strong>. Name frei wählen, Kontotyp mit <strong>persönlichen Microsoft-Konten</strong>.</li>
            <li>Unter <strong>Authentifizierung → Plattform hinzufügen → Mobil- und Desktopanwendungen</strong> die Umleitungsadresse <code>http://localhost</code> eintragen. Dort außerdem <strong>„Öffentliche Clientflows zulassen“ = Ja</strong>.</li>
            <li>Auf der Übersichtsseite die <strong>Anwendungs-(Client-)ID</strong> kopieren und oben einfügen.</li>
            <li><strong>Wichtig:</strong> Mojang muss die ID einmal freigeben (Formular unten). Vorher lehnen die Minecraft-Dienste die Anmeldung ab. Das lässt sich nicht umgehen.</li>
          </ol>
          <div className="row-btns">
            <button className="btn btn-secondary btn-sm" onClick={() => void launcher.openUrl("https://aka.ms/mce-reviewappid").catch(() => undefined)}>Freigabe bei Mojang beantragen</button>
            <button className="btn btn-secondary btn-sm" onClick={() => void launcher.openUrl("https://portal.azure.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade").catch(() => undefined)}>Azure-Portal öffnen</button>
          </div>
        </section>
      )}

      {tab === "about" && (
        <section className="panel form" role="tabpanel">
          <div className="about-head">
            <img src={emblem} alt="" width={64} height={54} />
            <div><h2>LimoLauncher</h2><p className="muted">Version {updater.currentVersion || "–"}</p></div>
            <button className="btn btn-primary" disabled={busy || !controller} onClick={() => void controller?.check()}>Jetzt nach Updates suchen</button>
          </div>
          <UpdateStatus state={updater} controller={controller} onRestart={onRestart} />
          <p className="muted">Zuletzt geprüft: {formatDate(updater.lastCheckedAt ?? u.lastCheckedAt, true)}</p>
          {updater.notes && <details open><summary>Release Notes zu Version {updater.availableVersion}</summary><pre className="notes">{updater.notes}</pre></details>}
          <hr />
          <Toggle label="Automatisch nach Updates suchen" hint="Beim Start im Hintergrund, ohne störendes Fenster." checked={u.autoCheck} onChange={(v) => setU({ autoCheck: v })} />
          <Toggle label="Updates automatisch herunterladen" hint="Installiert wird erst mit deiner Zustimmung." checked={u.autoDownload} onChange={(v) => setU({ autoDownload: v })} />
          <Toggle label="Beim nächsten App-Start installieren" hint="Installiert ein beim Start gefundenes Update sofort und startet den Launcher einmal neu. Läuft Minecraft, wird nie installiert." checked={u.installOnStart} disabled={!u.autoDownload || !u.autoCheck} onChange={(v) => setU({ installOnStart: v })} />
          <p className="muted">Launcher-Updates sind unabhängig von Minecraft-Versionen, Mods und Shadern. Jedes Update wird vor der Installation per Signatur geprüft.</p>
        </section>
      )}
    </div>
  );
}
