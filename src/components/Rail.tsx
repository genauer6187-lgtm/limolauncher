import type { VersionsState } from "../hooks";
import type { NewsResult } from "../services/news";
import { launcher } from "../services/launcher";
import type { McVersion } from "../services/versions";
import { VersionList, versionsNotice } from "./VersionList";
import { EmptyState, formatDate } from "./ui";

export function Rail({ versions, installed, news, onInstall, onShowAll }: { versions: VersionsState; installed: Set<string>; news: { loading: boolean; result: NewsResult | null }; onInstall: (v: McVersion) => void; onShowAll: () => void }) {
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
        {news.loading && !news.result ? (
          <p className="muted pad">Neuigkeiten werden geladen …</p>
        ) : news.result && news.result.status !== "offline" && news.result.items.length > 0 ? (
          <ul className="news">
            {news.result.items.map((n) => (
              <li key={n.id}>
                <strong>{n.title}</strong>
                <small>{formatDate(n.date)}</small>
                {n.body && <p>{n.body}</p>}
                <button className="link" onClick={() => void launcher.openUrl(n.url).catch(() => undefined)}>Auf GitHub ansehen</button>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon="chest" title="Keine Neuigkeiten">
            {news.result?.status === "offline" ? news.result.error : "Noch keine veröffentlichten Versionen."}
          </EmptyState>
        )}
        {news.result?.status === "cached" && <p className="notice notice-warn">Offline – Stand vom {formatDate(news.result.fetchedAt, true)}</p>}
      </section>
    </aside>
  );
}
