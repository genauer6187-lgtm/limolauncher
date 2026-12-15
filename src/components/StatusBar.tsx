import { t } from "../i18n";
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
  const javaText = java.state === "found" ? t("status.javaSystem", { major: java.info.major }) : java.state === "checking" ? t("status.javaChecking") : java.state === "unsupported" ? t("status.javaDesktopOnly") : t("status.javaAuto");
  const javaTone = java.state === "found" ? "ok" : "idle";
  const reachable = online && versions?.status !== "offline";
  const downloading = update.phase === "downloading";
  const pct = update.progress?.total ? Math.round(((update.progress.downloaded ?? 0) / update.progress.total) * 100) : undefined;
  return (
    <footer className="statusbar" aria-label={t("status.aria")}>
      <span className="st"><i className={`led led-${javaTone}`} />{javaText}</span>
      <span className="st"><i className={`led led-${downloading ? "info" : "idle"}`} />{downloading ? (pct !== undefined ? t("status.launcherUpdatePct", { pct }) : t("status.launcherUpdateMb", { mb: formatMb(update.progress?.downloaded ?? 0) })) : t("status.noDownloads")}</span>
      <span className="st"><i className={`led led-${gameRunning ? "ok" : account ? "info" : "idle"}`} />{gameRunning ? t("status.gameRunning") : account ? t("status.signedIn", { name: account }) : t("status.notSignedIn")}</span>
      <span className="st grow" title={dataDir || undefined}>{t("status.storage", { path: dataDir || t("status.defaultFolder") })}</span>
      <span className="st"><i className={`led led-${reachable ? "ok" : "err"}`} />{reachable ? t("status.online") : t("status.offline")}</span>
      <button className="st st-btn" onClick={onOpenAbout} title={t("status.about")}>
        v{update.currentVersion || "–"}
        {(update.phase === "available" || update.phase === "ready" || update.phase === "downloading") && <i className="led led-info" aria-label={t("status.updateAvail")} />}
      </button>
    </footer>
  );
}
