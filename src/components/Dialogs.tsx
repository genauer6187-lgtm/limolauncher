import { useEffect, useRef, useState } from "react";
import { Dialog, ProgressBar, formatMb } from "./ui";
import { Tips } from "./Tips";
import { t } from "../i18n";
import { launcher, message, type InstallProgress, type Profile } from "../services/launcher";
import { progressPercent } from "../services/play";
import { createInstance, validateInstanceName, type Instance } from "../services/instances";
import type { VersionData } from "../services/versions";

export function InstallDialog({ versionId, progress, error, onCancel, onClose }: { versionId: string; progress: InstallProgress | null; error: string | null; onCancel: () => void; onClose: () => void }) {
  if (error)
    return (
      <Dialog title={t("id.failedTitle")} onClose={onClose} actions={<button className="btn btn-primary" onClick={onClose}>{t("common.close")}</button>}>
        <p>{t("id.failedText", { v: versionId })}</p>
        <p className="notice notice-err">{error}</p>
        <p>{t("id.resume")}</p>
      </Dialog>
    );
  const pct = progressPercent(progress);
  return (
    <Dialog title={t("id.title", { v: versionId })} onClose={() => undefined} actions={<button className="btn btn-secondary" onClick={onCancel}>{t("common.cancel")}</button>}>
      <p role="status">{progress?.message || t("id.prep")}</p>
      <ProgressBar value={pct} label={t("id.aria")} />
      <p className="install-meta">
        {progress && progress.totalBytes > 0 ? t("id.meta", { done: formatMb(progress.doneBytes), total: formatMb(progress.totalBytes), pct: pct ?? 0, fd: progress.filesDone, ft: progress.filesTotal }) : t("id.checking")}
      </p>
      <Tips />
    </Dialog>
  );
}

type LoginState = { step: "starting" } | { step: "waiting"; url: string } | { step: "error"; text: string };

export function LoginDialog({ clientId, onSuccess, onClose }: { clientId: string; onSuccess: (p: Profile) => void; onClose: () => void }) {
  const [state, setState] = useState<LoginState>({ step: "starting" });
  const [attempt, setAttempt] = useState(0);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    setState({ step: "starting" });
    void (async () => {
      try {
        const { authUrl } = await launcher.msLoginStart(clientId);
        if (!alive.current) return;
        setState({ step: "waiting", url: authUrl });
        await launcher.openUrl(authUrl).catch(() => undefined); // Browser öffnet die normale Microsoft-Anmeldeseite
        const profile = await launcher.msLoginFinish(clientId);
        if (alive.current) onSuccess(profile);
      } catch (e) {
        const m = message(e);
        if (alive.current && m !== "CANCELLED") setState({ step: "error", text: m });
      }
    })();
    return () => {
      alive.current = false;
      void launcher.msLoginCancel().catch(() => undefined);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId, attempt]);

  if (state.step === "error")
    return (
      <Dialog title={t("ld.failed")} onClose={onClose} actions={<><button className="btn btn-ghost" onClick={onClose}>{t("common.close")}</button><button className="btn btn-primary" onClick={() => setAttempt((a) => a + 1)}>{t("common.retry")}</button></>}>
        <p className="notice notice-err">{state.text}</p>
      </Dialog>
    );
  return (
    <Dialog title={t("ld.title")} onClose={onClose} actions={<button className="btn btn-ghost" onClick={onClose}>{t("common.cancel")}</button>}>
      {state.step === "starting" ? (
        <p role="status">{t("ld.preparing")}</p>
      ) : (
        <>
          <p role="status">{t("ld.opened")}</p>
          <div className="row-btns">
            <button className="btn btn-secondary" onClick={() => void launcher.openUrl(state.url).catch(() => undefined)}>{t("ld.reopen")}</button>
          </div>
          <p className="muted">{t("ld.note")}</p>
        </>
      )}
    </Dialog>
  );
}

export function CreateInstanceDialog({ versions, installed, existing, defaultVersion, onCreate, onClose }: { versions: VersionData | null; installed: Set<string>; existing: Instance[]; defaultVersion?: string; onCreate: (i: Instance) => void; onClose: () => void }) {
  const releases = versions?.versions.filter((v) => v.type === "release").slice(0, 80).map((v) => v.id) ?? [...installed];
  const snapshots = versions?.versions.filter((v) => v.type === "snapshot").slice(0, 15).map((v) => v.id) ?? [];
  const [version, setVersion] = useState(defaultVersion ?? versions?.latestRelease ?? releases[0] ?? "");
  const [name, setName] = useState(t("ci.defaultName"));
  const [touched, setTouched] = useState(false);
  const error = validateInstanceName(name, existing);
  const label = (id: string) => (installed.has(id) ? t("ci.installedSuffix", { id }) : id);
  return (
    <Dialog title={t("ci.title")} onClose={onClose} actions={<><button className="btn btn-ghost" onClick={onClose}>{t("common.cancel")}</button><button className="btn btn-primary" disabled={!version} onClick={() => { setTouched(true); if (!error && version) onCreate(createInstance(name, version, existing)); }}>{t("common.create")}</button></>}>
      <div className="field">
        <label htmlFor="inst-name">{t("ci.name")}</label>
        <input id="inst-name" className="input" value={name} maxLength={40} onChange={(e) => { setName(e.target.value); setTouched(true); }} aria-invalid={touched && !!error} />
        {touched && error && <small className="field-error">{error}</small>}
      </div>
      <div className="field">
        <label htmlFor="inst-ver">{t("ci.version")}</label>
        <select id="inst-ver" className="input" value={version} onChange={(e) => setVersion(e.target.value)}>
          {releases.length === 0 && snapshots.length === 0 && <option value="">{t("ci.noList")}</option>}
          <optgroup label={t("ci.releases")}>{releases.map((id) => <option key={id} value={id}>{label(id)}</option>)}</optgroup>
          {snapshots.length > 0 && <optgroup label={t("ci.snapshots")}>{snapshots.map((id) => <option key={id} value={id}>{label(id)}</option>)}</optgroup>}
        </select>
        {!versions && <small className="muted">{t("ci.offlineHint")}</small>}
      </div>
      <p className="muted">{t("ci.hint")}</p>
    </Dialog>
  );
}
