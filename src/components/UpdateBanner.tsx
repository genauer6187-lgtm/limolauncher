import { ProgressBar, formatMb } from "./ui";
import type { UpdateController, UpdateState } from "../services/updater";

interface Props {
  state: UpdateState;
  controller: UpdateController | null;
  onRestart: () => void;
  onOpenAbout: () => void;
}

/** Dezenter Hinweis oben im Inhaltsbereich; Prüfungsfehler (offline/Timeout) bleiben bewusst unsichtbar und stehen nur unter Einstellungen. */
export function UpdateBanner({ state, controller, onRestart, onOpenAbout }: Props) {
  if (!controller || state.dismissed) return null;
  const v = state.availableVersion;
  const total = state.progress?.total;
  const pct = total ? ((state.progress?.downloaded ?? 0) / total) * 100 : undefined;

  if (state.phase === "available")
    return (
      <div className="banner" role="status">
        <div className="banner-text">
          <strong>Update {v} verfügbar</strong>
          <span>Du nutzt Version {state.currentVersion}.</span>
        </div>
        <div className="banner-actions">
          <button className="btn btn-primary" onClick={() => void controller.download()}>Herunterladen</button>
          <button className="btn btn-secondary" onClick={onOpenAbout}>Release Notes</button>
          <button className="btn btn-ghost" onClick={() => controller.dismiss()}>Später</button>
        </div>
      </div>
    );
  if (state.phase === "downloading")
    return (
      <div className="banner" role="status">
        <div className="banner-text">
          <strong>Update {v} wird heruntergeladen …</strong>
          <span>{total ? `${formatMb(state.progress?.downloaded ?? 0)} von ${formatMb(total)}` : formatMb(state.progress?.downloaded ?? 0)}</span>
        </div>
        <ProgressBar value={pct} label="Download-Fortschritt des Launcher-Updates" />
      </div>
    );
  if (state.phase === "ready")
    return (
      <div className="banner banner-ok" role="status">
        <div className="banner-text">
          <strong>Update bereit — zum Installieren neu starten</strong>
          <span>Version {v} ist heruntergeladen und die Signatur geprüft.</span>
        </div>
        <div className="banner-actions">
          <button className="btn btn-primary" onClick={onRestart}>Neu starten und installieren</button>
          <button className="btn btn-ghost" onClick={() => controller.dismiss()}>Später</button>
        </div>
      </div>
    );
  if (state.phase === "installing")
    return (
      <div className="banner" role="status">
        <div className="banner-text"><strong>Update wird installiert …</strong><span>LimoLauncher startet gleich neu.</span></div>
        <ProgressBar label="Installation läuft" />
      </div>
    );
  if (state.phase === "error" && state.error && ["download", "signature", "install"].includes(state.error.kind))
    return (
      <div className="banner banner-err" role="alert">
        <div className="banner-text"><strong>Update fehlgeschlagen</strong><span>{state.error.message}</span></div>
        <div className="banner-actions">
          <button className="btn btn-secondary" onClick={() => void controller.check()}>Erneut prüfen</button>
          <button className="btn btn-ghost" onClick={() => controller.dismiss()}>Schließen</button>
        </div>
      </div>
    );
  return null;
}
