import { t } from "../i18n";
import type { McVersion, VersionsResult } from "../services/versions";
import { Icon, formatDate } from "./ui";

export function versionsNotice(result: VersionsResult | null): { tone: "ok" | "warn" | "err"; text: string } | null {
  if (!result) return null;
  if (result.status === "live") return { tone: "ok", text: t("vn.live", { date: formatDate(result.fetchedAt, true) }) };
  if (result.status === "cached") return { tone: "warn", text: t("vn.cached", { date: formatDate(result.fetchedAt, true) }) };
  return { tone: "err", text: t("vn.offline") };
}

export function VersionList({ versions, latest, installed, onInstall, empty }: { versions: McVersion[]; latest?: string; installed: Set<string>; onInstall: (v: McVersion) => void; empty?: string }) {
  if (!versions.length) return <p className="muted pad">{empty ?? t("vl.none")}</p>;
  return (
    <ul className="vlist">
      {versions.map((v) => (
        <li key={v.id} className="vrow">
          <Icon name={v.type === "release" ? "grass" : "stone"} size={34} />
          <div className="vmeta">
            <strong>{v.id}{v.id === latest && <span className="chip chip-ok">{t("vl.latest")}</span>}</strong>
            <small>{v.type === "release" ? t("vl.release") : t("vl.snapshot")} · {formatDate(v.releaseTime)}</small>
          </div>
          {installed.has(v.id) ? (
            <button className="btn btn-secondary btn-sm" onClick={() => onInstall(v)} aria-label={t("vl.repairAria", { v: v.id })} title={t("vl.repairTitle")}>{t("vl.installed")}</button>
          ) : (
            <button className="btn btn-secondary btn-sm" onClick={() => onInstall(v)} aria-label={t("vl.installAria", { v: v.id })}>{t("vl.install")}</button>
          )}
        </li>
      ))}
    </ul>
  );
}
