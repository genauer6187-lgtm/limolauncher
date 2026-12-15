import { useState } from "react";
import emblem from "../assets/emblem.webp";
import { Toggle, ProgressBar, formatDate, formatMb } from "../components/ui";
import { isLanguage, LANGUAGES, languageName, t } from "../i18n";
import type { Profile } from "../services/launcher";
import type { JavaStatus } from "../services/java";
import { DEFAULT_LAYOUT } from "../services/layout";
import { RAM_LIMITS, RES_LIMITS, type Settings, type SettingsErrors } from "../services/settings";
import { THEMES, THEME_LABEL, THEME_SWATCH } from "../services/theme";
import type { UpdateController, UpdateState } from "../services/updater";

type Update = (fn: (s: Settings) => Settings, silent?: boolean) => boolean;
export type Tab = "general" | "display" | "java" | "account" | "about";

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
  const v = state.availableVersion ?? "";
  switch (state.phase) {
    case "unavailable":
      return state.unavailableReason === "not-desktop" ? (
        <p className="muted">{t("ab.desktopOnly")}</p>
      ) : (
        <div className="notice notice-warn">
          <strong>{t("ab.notConfigured")}</strong>
          <ul>{state.configProblems?.map((p) => <li key={p}>{p}</li>)}</ul>
        </div>
      );
    case "idle": return <p className="muted">{t("ab.idle")}</p>;
    case "checking": return <p role="status">{t("ab.checking")}</p>;
    case "up-to-date": return <p role="status"><span className="chip chip-ok">{t("ab.upToDate")}</span> {t("ab.latest")}</p>;
    case "available": return (
      <div role="status">
        <p><strong>{t("ab.availableText", { v, date: state.pubDate ? t("ab.publishedOn", { date: formatDate(state.pubDate) }) : "" })}</strong></p>
        <button className="btn btn-primary" onClick={() => void controller?.download()}>{t("ab.dlBtn")}</button>
      </div>
    );
    case "downloading": return (
      <div role="status">
        <p>{t("ab.downloading", { v, amount: total ? `${formatMb(state.progress?.downloaded ?? 0)} / ${formatMb(total)}` : formatMb(state.progress?.downloaded ?? 0) })}</p>
        <ProgressBar value={pct} label={t("ub.dlAria")} />
      </div>
    );
    case "ready": return (
      <div role="status">
        <p><strong>{t("ab.readyTitle")}</strong> {t("ab.readySub", { v })}</p>
        <button className="btn btn-primary" onClick={onRestart}>{t("ub.restart")}</button>
      </div>
    );
    case "installing": return <p role="status">{t("ab.installing")}</p>;
    case "error": return (
      <div className="notice notice-err" role="alert">
        <strong>{state.error?.message}</strong>
        {state.error?.detail && <details><summary>{t("ab.details")}</summary><code>{state.error.detail}</code></details>}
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
  clientReady: boolean;
  verifiedAt: number | null;
  verifying: boolean;
  verifyError: string | null;
  onVerify: () => void;
  onLogin: () => void;
  onLogout: () => void;
  onEditLayout: () => void;
}

export function SettingsPage({ settings, errors, update, java, updater, controller, onRestart, initialTab = "general", profile, hasSession, gameRunning, clientReady, verifiedAt, verifying, verifyError, onVerify, onLogin, onLogout, onEditLayout }: Props) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const busy = ["checking", "downloading", "installing", "unavailable"].includes(updater.phase);
  const tabs: [Tab, string][] = [["general", t("set.tabGeneral")], ["display", t("set.tabDisplay")], ["java", t("set.tabJava")], ["account", t("set.tabAccount")], ["about", t("set.tabAbout")]];
  const u = settings.updates;
  const setU = (patch: Partial<Settings["updates"]>) => update((s) => ({ ...s, updates: { ...s.updates, ...patch } }));
  return (
    <div className="page">
      <header className="page-head"><h1>{t("set.title")}</h1></header>
      <div role="tablist" aria-label={t("set.aria")} className="tabs">
        {tabs.map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} className={`tab${tab === id ? " is-active" : ""}`} onClick={() => setTab(id)}>{label}</button>)}
      </div>

      {tab === "general" && (
        <section className="panel form" role="tabpanel">
          <div className="row">
            <NumField id="res-w" label={t("set.resW")} unit="px" min={RES_LIMITS.minW} max={RES_LIMITS.maxW} value={settings.resolution.width} error={errors.width} onCommit={(n) => update((s) => ({ ...s, resolution: { ...s.resolution, width: n } }))} />
            <NumField id="res-h" label={t("set.resH")} unit="px" min={RES_LIMITS.minH} max={RES_LIMITS.maxH} value={settings.resolution.height} error={errors.height} onCommit={(n) => update((s) => ({ ...s, resolution: { ...s.resolution, height: n } }))} />
          </div>
          <Toggle label={t("set.fullscreen")} checked={settings.resolution.fullscreen} onChange={(v) => update((s) => ({ ...s, resolution: { ...s.resolution, fullscreen: v } }))} />
          <p className="muted">{t("set.generalNote")}</p>
        </section>
      )}

      {tab === "display" && (
        <section className="panel form" role="tabpanel">
          <div className="field">
            <label htmlFor="lang">{t("set.language")}</label>
            <select id="lang" className="input" value={settings.language} onChange={(e) => { const v = e.target.value; update((s) => ({ ...s, language: v === "auto" ? "auto" : isLanguage(v) ? v : s.language })); }}>
              <option value="auto">{t("set.langAuto")}</option>
              {LANGUAGES.map((l) => <option key={l} value={l}>{languageName(l)}</option>)}
            </select>
          </div>
          <div className="field">
            <span id="theme-label" className="label">{t("set.theme")}</span>
            <div className="themes" role="radiogroup" aria-labelledby="theme-label">
              {THEMES.map((id) => (
                <button key={id} role="radio" aria-checked={settings.theme === id} className={`theme-btn${settings.theme === id ? " is-active" : ""}`} onClick={() => update((s) => ({ ...s, theme: id }))}>
                  <i style={{ background: THEME_SWATCH[id] }} aria-hidden="true" />
                  {t(THEME_LABEL[id])}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <label htmlFor="accent">{t("set.accent")}</label>
            <div className="accent-row">
              <input id="accent" type="color" value={settings.accent || THEME_SWATCH[settings.theme]} onChange={(e) => update((s) => ({ ...s, accent: e.target.value }), true)} aria-describedby={errors.accent ? "accent-err" : undefined} />
              <code>{settings.accent || THEME_SWATCH[settings.theme]}</code>
              <button className="btn btn-ghost btn-sm" disabled={!settings.accent} onClick={() => update((s) => ({ ...s, accent: "" }))}>{t("set.accentReset")}</button>
            </div>
            {errors.accent && <small id="accent-err" className="field-error">{errors.accent}</small>}
          </div>
          <hr />
          <div className="field">
            <strong>{t("set.layoutTitle")}</strong>
            <p className="muted">{t("set.layoutHint")}</p>
            <div className="row-btns">
              <button className="btn btn-primary" onClick={onEditLayout}>{t("set.layoutEdit")}</button>
              <button className="btn btn-secondary" onClick={() => update((s) => ({ ...s, layout: DEFAULT_LAYOUT }))}>{t("set.layoutReset")}</button>
            </div>
          </div>
        </section>
      )}

      {tab === "java" && (
        <section className="panel form" role="tabpanel">
          <div className="row">
            <NumField id="ram-min" label={t("set.ramMin")} unit="MB" min={RAM_LIMITS.minMb} max={RAM_LIMITS.maxMb} step={RAM_LIMITS.step} value={settings.ramMinMb} error={errors.ramMinMb} onCommit={(n) => update((s) => ({ ...s, ramMinMb: n }))} />
            <NumField id="ram-max" label={t("set.ramMax")} unit="MB" min={1024} max={RAM_LIMITS.maxMb} step={RAM_LIMITS.step} value={settings.ramMaxMb} error={errors.ramMaxMb} onCommit={(n) => update((s) => ({ ...s, ramMaxMb: n }))} />
          </div>
          <TextField id="java-path" label={t("set.javaPath")} value={settings.javaPath} placeholder={t("set.javaPathPh")} hint={t("set.javaPathHint")} error={errors.javaPath} onCommit={(v) => update((s) => ({ ...s, javaPath: v }))} />
          <p role="status" className={`notice notice-${java.state === "found" ? "ok" : java.state === "missing" ? "warn" : "idle"}`}>
            {java.state === "found" ? t("set.javaFound", { major: java.info.major, version: java.info.version }) : java.state === "checking" ? t("set.javaChecking") : java.state === "unsupported" ? t("set.javaDesktop") : java.message}
          </p>
          <TextField id="data-dir" label={t("set.dataDir")} value={settings.dataDir} placeholder={t("set.dataDirPh")} error={errors.dataDir} onCommit={(v) => update((s) => ({ ...s, dataDir: v }))} />
        </section>
      )}

      {tab === "account" && (
        <section className="panel form" role="tabpanel">
          <div className="account-row">
            <div>
              <strong>{hasSession ? (profile?.name ?? t("acc.signedFallback")) : t("acc.notSigned")}</strong>
              <p className="muted">{hasSession ? t("acc.verified") : t("acc.onlyMicrosoft")}</p>
              {hasSession && verifiedAt && <p className="muted">{t("acc.verifiedAt", { date: formatDate(verifiedAt, true) })}</p>}
            </div>
            {hasSession ? (
              <div className="row-btns">
                <button className="btn btn-primary" disabled={verifying || gameRunning} onClick={onVerify}>{verifying ? t("acc.verifying") : t("acc.verify")}</button>
                <button className="btn btn-secondary" disabled={gameRunning} onClick={onLogout}>{t("acc.logout")}</button>
              </div>
            ) : (
              <button className="btn btn-primary" onClick={onLogin}>{t("acc.signin")}</button>
            )}
          </div>
          {hasSession && verifyError && <p className="notice notice-err" role="alert">{verifyError}</p>}
          {hasSession && !verifyError && !verifying && verifiedAt && Date.now() - verifiedAt < 60_000 && <p className="notice notice-ok" role="status">{t("acc.verifyOk")}</p>}
          {!hasSession && !clientReady && <p className="notice notice-warn">{t("acc.notReady")}</p>}
        </section>
      )}

      {tab === "about" && (
        <section className="panel form" role="tabpanel">
          <div className="about-head">
            <img src={emblem} alt="" width={64} height={54} />
            <div><h2>LimoLauncher</h2><p className="muted">{t("ab.version", { v: updater.currentVersion || "–" })}</p></div>
            <button className="btn btn-primary" disabled={busy || !controller} onClick={() => void controller?.check()}>{t("ab.check")}</button>
          </div>
          <UpdateStatus state={updater} controller={controller} onRestart={onRestart} />
          <p className="muted">{t("ab.lastChecked", { date: formatDate(updater.lastCheckedAt ?? u.lastCheckedAt, true) })}</p>
          {updater.notes && <details open><summary>{t("ab.notes", { v: updater.availableVersion ?? "" })}</summary><pre className="notes">{updater.notes}</pre></details>}
          <hr />
          <Toggle label={t("ab.autoCheck")} hint={t("ab.autoCheckHint")} checked={u.autoCheck} onChange={(v) => setU({ autoCheck: v })} />
          <Toggle label={t("ab.autoDownload")} hint={t("ab.autoDownloadHint")} checked={u.autoDownload} onChange={(v) => setU({ autoDownload: v })} />
          <Toggle label={t("ab.installStart")} hint={t("ab.installStartHint")} checked={u.installOnStart} disabled={!u.autoCheck} onChange={(v) => setU({ installOnStart: v })} />
          <p className="muted">{t("ab.note")}</p>
        </section>
      )}
    </div>
  );
}
