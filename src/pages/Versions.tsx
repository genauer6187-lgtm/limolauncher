import { useMemo, useState } from "react";
import { t } from "../i18n";
import type { VersionsState } from "../hooks";
import type { McVersion } from "../services/versions";
import { VersionList, versionsNotice } from "../components/VersionList";
import { EmptyState } from "../components/ui";

export function VersionsPage({ versions, installed, onInstall }: { versions: VersionsState; installed: Set<string>; onInstall: (v: McVersion) => void }) {
  const [tab, setTab] = useState<"release" | "snapshot">("release");
  const [q, setQ] = useState("");
  const data = versions.result && versions.result.status !== "offline" ? versions.result.data : null;
  const rows = useMemo(() => (data?.versions ?? []).filter((v) => v.type === tab && v.id.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 150), [data, tab, q]);
  const notice = versionsNotice(versions.result);
  return (
    <div className="page">
      <header className="page-head">
        <h1>{t("vp.title")}</h1>
        <button className="btn btn-secondary btn-sm" onClick={versions.reload} disabled={versions.loading}>{versions.loading ? t("vp.loadingBtn") : t("vp.refresh")}</button>
      </header>
      {data ? (
        <section className="panel">
          <div className="toolbar">
            <div role="tablist" aria-label={t("vp.type")} className="tabs">
              {(["release", "snapshot"] as const).map((k) => (
                <button key={k} role="tab" aria-selected={tab === k} className={`tab${tab === k ? " is-active" : ""}`} onClick={() => setTab(k)}>{k === "release" ? t("vp.releases") : t("vp.snapshots")}</button>
              ))}
            </div>
            <input className="input" type="search" placeholder={t("vp.search")} aria-label={t("vp.searchAria")} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <VersionList versions={rows} latest={tab === "release" ? data.latestRelease : data.latestSnapshot} installed={installed} onInstall={onInstall} empty={t("vp.noMatch")} />
          {notice && <p className={`notice notice-${notice.tone}`}>{notice.text}</p>}
        </section>
      ) : versions.loading ? (
        <p className="muted">{t("vp.loading")}</p>
      ) : (
        <section className="panel">
          <EmptyState icon="orb" title={t("vp.unavailable")} action={<button className="btn btn-primary btn-sm" onClick={versions.reload}>{t("common.retry")}</button>}>
            {t("vp.noCache", { err: versions.result?.status === "offline" ? versions.result.error : t("common.unknownError") })}
          </EmptyState>
        </section>
      )}
    </div>
  );
}
