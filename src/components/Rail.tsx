import type { VersionsState } from "../hooks";
import type { McVersion } from "../services/versions";
import { VersionList, versionsNotice } from "./VersionList";
import { EmptyState } from "./ui";

export function Rail({ versions, installed, onInstall, onShowAll }: { versions: VersionsState; installed: Set<string>; onInstall: (v: McVersion) => void; onShowAll: () => void }) {
  const data = versions.result && versions.result.status !== "offline" ? versions.result.data : null;
  const releases = data?.versions.filter((v) => v.type === "release").slice(0, 6) ?? [];
  const notice = versionsNotice(versions.result);
  return (
    <aside className="rail" aria-label="Versionen und News">
      <section className="panel">
        <header className="panel-head">
          <h2>Versionen</h2>
          <button className="link" onClick={onShowAll}>Alle anzeigen</button>
        </header>
        {versions.loading && !data ? (
          <p className="muted pad">Versionen werden geladen …</p>
        ) : data ? (
          <VersionList versions={releases} latest={data.latestRelease} installed={installed} onInstall={onInstall} />
        ) : (
          <EmptyState icon="orb" title="Keine Versionsdaten" action={<button className="btn btn-secondary btn-sm" onClick={versions.reload}>Erneut laden</button>}>
            Das offizielle Versionsmanifest ist gerade nicht erreichbar.
          </EmptyState>
        )}
        {notice && <p className={`notice notice-${notice.tone}`}>{notice.text}</p>}
      </section>
      <section className="panel">
        <header className="panel-head"><h2>Neuigkeiten</h2></header>
        <EmptyState icon="chest" title="Noch keine News-Quelle">
          Sobald eine verlässliche Quelle angebunden ist, erscheinen hier echte Meldungen – keine Platzhalter.
        </EmptyState>
      </section>
    </aside>
  );
}
