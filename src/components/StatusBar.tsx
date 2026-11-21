import type { JavaStatus } from "../services/java";
import type { UpdateState } from "../services/updater";
import type { VersionsResult } from "../services/versions";
import { formatMb } from "./ui";

interface Props {
  java: JavaStatus;
  update: UpdateState;
  online: boolean;
  versions: VersionsResult | null;
  dataDir: string;
  account: string | null;
  gameRunning: boolean;
  onOpenAbout: () => void;
}

export function StatusBar({ java, update, online, versions, dataDir, account, gameRunning, onOpenAbout }: Props) {
  const javaText =
    java.state === "found" ? `System-Java ${java.info.major}` : java.state === "checking" ? "Java wird geprüft …" : java.state === "unsupported" ? "Java: nur in der Desktop-App prüfbar" : "Java: wird automatisch geladen";
  const javaTone = java.state === "found" ? "ok" : "idle";
  const reachable = online && versions?.status !== "offline";
  const downloading = update.phase === "downloading";
  const pct = update.progress?.total ? Math.round(((update.progress.downloaded ?? 0) / update.progress.total) * 100) : undefined;
  return (
    <footer className="statusbar" aria-label="Statusleiste">
      <span className="st" title={java.state === "missing" ? java.message : undefined}><i className={`led led-${javaTone}`} />{javaText}</span>
      <span className="st"><i className={`led led-${downloading ? "info" : "idle"}`} />{downloading ? `Launcher-Update lädt${pct !== undefined ? ` … ${pct} %` : ` … ${formatMb(update.progress?.downloaded ?? 0)}`}` : "Keine Downloads aktiv"}</span>
      <span className="st"><i className={`led led-${gameRunning ? "ok" : account ? "info" : "idle"}`} />{gameRunning ? "Minecraft läuft" : account ? `Angemeldet: ${account}` : "Nicht angemeldet"}</span>
      <span className="st grow" title={dataDir || undefined}>Speicherort: {dataDir || "Standardordner"}</span>
      <span className="st"><i className={`led led-${reachable ? "ok" : "err"}`} />{reachable ? "Online" : "Offline"}</span>
      <button className="st st-btn" onClick={onOpenAbout} title="Über LimoLauncher / Updates">
        v{update.currentVersion || "–"}
        {(update.phase === "available" || update.phase === "ready" || update.phase === "downloading") && <i className="led led-info" aria-label="Update verfügbar" />}
      </button>
    </footer>
  );
}
