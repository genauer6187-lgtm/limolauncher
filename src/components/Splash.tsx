import emblem from "../assets/emblem.webp";
import forest from "../assets/forest.webp";
import { startupStatus } from "../services/startup";
import type { UpdateState } from "../services/updater";
import { Tips } from "./Tips";
import { ProgressBar } from "./ui";

/** Startbildschirm im Discord-Stil: Logo, was gerade passiert (Update-Suche/Download/Installation) und Tipps darunter. */
export function Splash({ up, booting }: { up: UpdateState; booting: boolean }) {
  const st = startupStatus(up, booting);
  return (
    <div className="splash-screen" style={{ backgroundImage: `url(${forest})` }} role="status" aria-live="polite">
      <div className="splash-card">
        <img className="splash-logo" src={emblem} alt="" width={168} height={140} />
        <h1 className="splash-title">Limo<b>Launcher</b></h1>
        <p className="splash-status">{st.text}</p>
        <ProgressBar value={st.progress} label="Start-Fortschritt" />
        <Tips />
      </div>
      <small className="splash-version">{up.currentVersion ? `Version ${up.currentVersion}` : ""}</small>
    </div>
  );
}
