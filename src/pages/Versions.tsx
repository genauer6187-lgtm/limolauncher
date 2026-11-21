import { useMemo, useState } from "react";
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
        <h1>Versionen</h1>
        <button className="btn btn-secondary btn-sm" onClick={versions.reload} disabled={versions.loading}>{versions.loading ? "Lädt …" : "Aktualisieren"}</button>
      </header>
      {data ? (
        <section className="panel">
          <div className="toolbar">
            <div role="tablist" aria-label="Versionstyp" className="tabs">
              {(["release", "snapshot"] as const).map((t) => (
                <button key={t} role="tab" aria-selected={tab === t} className={`tab${tab === t ? " is-active" : ""}`} onClick={() => setTab(t)}>{t === "release" ? "Releases" : "Snapshots"}</button>
              ))}
            </div>
            <input className="input" type="search" placeholder="Version suchen, z. B. 1.21" aria-label="Version suchen" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <VersionList versions={rows} latest={tab === "release" ? data.latestRelease : data.latestSnapshot} installed={installed} onInstall={onInstall} empty="Keine Version passt zur Suche." />
          {notice && <p className={`notice notice-${notice.tone}`}>{notice.text}</p>}
        </section>
      ) : versions.loading ? (
        <p className="muted">Versionen werden geladen …</p>
      ) : (
        <section className="panel">
          <EmptyState icon="orb" title="Versionen nicht verfügbar" action={<button className="btn btn-primary btn-sm" onClick={versions.reload}>Erneut versuchen</button>}>
            {versions.result?.status === "offline" ? versions.result.error : "Unbekannter Fehler."} Es gibt noch keinen Zwischenspeicher – bitte einmal online laden.
          </EmptyState>
        </section>
      )}
    </div>
  );
}
