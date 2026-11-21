import { useEffect, useRef, useState } from "react";
import { Dialog, ProgressBar, formatMb } from "./ui";
import { launcher, message, type DeviceCode, type InstallProgress, type Profile } from "../services/launcher";
import { progressPercent } from "../services/play";
import { createInstance, validateInstanceName, type Instance } from "../services/instances";
import type { VersionData } from "../services/versions";

export function InstallDialog({ versionId, progress, error, onCancel, onClose }: { versionId: string; progress: InstallProgress | null; error: string | null; onCancel: () => void; onClose: () => void }) {
  if (error)
    return (
      <Dialog title="Installation fehlgeschlagen" onClose={onClose} actions={<button className="btn btn-primary" onClick={onClose}>Schließen</button>}>
        <p>Minecraft {versionId} konnte nicht installiert werden:</p>
        <p className="notice notice-err">{error}</p>
        <p>Bereits geladene Dateien bleiben erhalten – ein neuer Versuch macht dort weiter.</p>
      </Dialog>
    );
  const pct = progressPercent(progress);
  return (
    <Dialog title={`Minecraft ${versionId} wird installiert`} onClose={() => undefined} actions={<button className="btn btn-secondary" onClick={onCancel}>Abbrechen</button>}>
      <p role="status">{progress?.message || "Vorbereitung …"}</p>
      <ProgressBar value={pct} label="Installationsfortschritt" />
      <p className="install-meta">
        {progress && progress.totalBytes > 0 ? `${formatMb(progress.doneBytes)} von ${formatMb(progress.totalBytes)} · ${pct ?? 0} % · ${progress.filesDone} von ${progress.filesTotal} Dateien` : "Metadaten werden geprüft …"}
      </p>
    </Dialog>
  );
}

type LoginState = { step: "starting" } | { step: "waiting"; code: DeviceCode } | { step: "error"; text: string };

export function LoginDialog({ clientId, onSuccess, onClose }: { clientId: string; onSuccess: (p: Profile) => void; onClose: () => void }) {
  const [state, setState] = useState<LoginState>({ step: "starting" });
  const [attempt, setAttempt] = useState(0);
  const [copied, setCopied] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    setState({ step: "starting" });
    void (async () => {
      try {
        const code = await launcher.msLoginStart(clientId);
        if (!alive.current) return;
        setState({ step: "waiting", code });
        const profile = await launcher.msLoginFinish(clientId, code);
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
      <Dialog title="Anmeldung fehlgeschlagen" onClose={onClose} actions={<><button className="btn btn-ghost" onClick={onClose}>Schließen</button><button className="btn btn-primary" onClick={() => setAttempt((a) => a + 1)}>Erneut versuchen</button></>}>
        <p className="notice notice-err">{state.text}</p>
      </Dialog>
    );
  if (state.step === "starting")
    return (
      <Dialog title="Mit Microsoft anmelden" onClose={onClose} actions={<button className="btn btn-ghost" onClick={onClose}>Abbrechen</button>}>
        <p role="status">Anmeldecode wird angefordert …</p>
      </Dialog>
    );
  const { code } = state;
  return (
    <Dialog title="Mit Microsoft anmelden" onClose={onClose} actions={<button className="btn btn-ghost" onClick={onClose}>Abbrechen</button>}>
      <ol className="steps">
        <li>Öffne die Anmeldeseite von Microsoft.</li>
        <li>Gib dort diesen Code ein und melde dich mit deinem Minecraft-Konto an:</li>
      </ol>
      <div className="code-box" aria-live="polite">{code.userCode}</div>
      <div className="row-btns">
        <button className="btn btn-primary" onClick={() => void launcher.openUrl(code.verificationUri).catch(() => undefined)}>Anmeldeseite öffnen</button>
        <button className="btn btn-secondary" onClick={() => void navigator.clipboard?.writeText(code.userCode).then(() => setCopied(true))}>{copied ? "Kopiert ✓" : "Code kopieren"}</button>
      </div>
      <p className="muted" role="status">Warte auf deine Bestätigung … (Seite: {code.verificationUri.replace("https://", "")})</p>
    </Dialog>
  );
}

export function CreateInstanceDialog({ versions, installed, existing, defaultVersion, onCreate, onClose }: { versions: VersionData | null; installed: Set<string>; existing: Instance[]; defaultVersion?: string; onCreate: (i: Instance) => void; onClose: () => void }) {
  const releases = versions?.versions.filter((v) => v.type === "release").slice(0, 80).map((v) => v.id) ?? [...installed];
  const snapshots = versions?.versions.filter((v) => v.type === "snapshot").slice(0, 15).map((v) => v.id) ?? [];
  const [version, setVersion] = useState(defaultVersion ?? versions?.latestRelease ?? releases[0] ?? "");
  const [name, setName] = useState("Mein Minecraft");
  const [touched, setTouched] = useState(false);
  const error = validateInstanceName(name, existing);
  const label = (id: string) => (installed.has(id) ? `${id} (installiert)` : id);
  return (
    <Dialog title="Instanz erstellen" onClose={onClose} actions={<><button className="btn btn-ghost" onClick={onClose}>Abbrechen</button><button className="btn btn-primary" disabled={!version} onClick={() => { setTouched(true); if (!error && version) onCreate(createInstance(name, version, existing)); }}>Erstellen</button></>}>
      <div className="field">
        <label htmlFor="inst-name">Name</label>
        <input id="inst-name" className="input" value={name} maxLength={40} onChange={(e) => { setName(e.target.value); setTouched(true); }} aria-invalid={touched && !!error} />
        {touched && error && <small className="field-error">{error}</small>}
      </div>
      <div className="field">
        <label htmlFor="inst-ver">Minecraft-Version (Vanilla)</label>
        <select id="inst-ver" className="input" value={version} onChange={(e) => setVersion(e.target.value)}>
          {releases.length === 0 && snapshots.length === 0 && <option value="">Versionsliste nicht verfügbar</option>}
          <optgroup label="Releases">{releases.map((id) => <option key={id} value={id}>{label(id)}</option>)}</optgroup>
          {snapshots.length > 0 && <optgroup label="Snapshots">{snapshots.map((id) => <option key={id} value={id}>{label(id)}</option>)}</optgroup>}
        </select>
        {!versions && <small className="muted">Offline: nur bereits installierte Versionen sind wählbar.</small>}
      </div>
      <p className="muted">Die Instanz bekommt einen eigenen Ordner für Welten und Einstellungen. Installiert wird beim ersten Spielen.</p>
    </Dialog>
  );
}
