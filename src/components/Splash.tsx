import emblem from "../assets/emblem.webp";
import forest from "../assets/forest.webp";
import { t } from "../i18n";
import { startupStatus } from "../services/startup";
import type { UpdateState } from "../services/updater";
import { Tips } from "./Tips";
import { ProgressBar } from "./ui";

/** Kleiner Startbildschirm im Discord-Stil: Logo, aktueller Schritt (Update-Suche/Download/Installation) und Tipps darunter. */
export function Splash({ up, booting }: { up: UpdateState; booting: boolean }) {
  const st = startupStatus(up, booting);
  return (
    <div className="splash-screen" style={{ backgroundImage: `url(${forest})` }} role="status" aria-live="polite">
      <div className="splash-card">
        <img className="splash-logo" src={emblem} alt="" width={104} height={87} />
        <h1 className="splash-title">Limo<b>Launcher</b></h1>
        <p className="splash-status">{st.text}</p>
        <ProgressBar value={st.progress} label={t("start.aria")} />
        <Tips />
      </div>
      <small className="splash-version">{up.currentVersion ? t("start.version", { v: up.currentVersion }) : ""}</small>
    </div>
  );
}
