import { t } from "../i18n";
import type { VersionsState } from "../hooks";
import { launcher } from "../services/launcher";
import type { Layout } from "../services/layout";
import type { NewsResult } from "../services/news";
import type { McVersion } from "../services/versions";
import { EditableList, type EditState } from "./EditableList";
import { VersionList, versionsNotice } from "./VersionList";
import { EmptyState, formatDate } from "./ui";

interface Props {
  versions: VersionsState;
  installed: Set<string>;
  news: { loading: boolean; result: NewsResult | null };
  layout: Layout;
  editing: boolean;
  onLayout: (next: EditState) => void;
  onInstall: (v: McVersion) => void;
  onShowAll: () => void;
}

export function Rail({ versions, installed, news, layout, editing, onLayout, onInstall, onShowAll }: Props) {
  const data = versions.result && versions.result.status !== "offline" ? versions.result.data : null;
  const releases = data?.versions.filter((v) => v.type === "release").slice(0, 6) ?? [];
  const notice = versionsNotice(versions.result);

  const panel = (id: string) =>
    id === "versions" ? (
      <section className="panel">
        <header className="panel-head">
          <h2>{t("rail.versions")}</h2>
          <button className="link" onClick={onShowAll}>{t("rail.all")}</button>
        </header>
        {versions.loading && !data ? (
          <p className="muted pad">{t("rail.loading")}</p>
        ) : data ? (
          <VersionList versions={releases} latest={data.latestRelease} installed={installed} onInstall={onInstall} />
        ) : (
          <EmptyState icon="orb" title={t("rail.noData")} action={<button className="btn btn-secondary btn-sm" onClick={versions.reload}>{t("rail.reload")}</button>}>
            {t("rail.noDataText")}
          </EmptyState>
        )}
        {notice && <p className={`notice notice-${notice.tone}`}>{notice.text}</p>}
      </section>
    ) : (
      <section className="panel">
        <header className="panel-head"><h2>{t("rail.news")}</h2></header>
        {news.loading && !news.result ? (
          <p className="muted pad">{t("rail.newsLoading")}</p>
        ) : news.result && news.result.status !== "offline" && news.result.items.length > 0 ? (
          <ul className="news">
            {news.result.items.map((n) => (
              <li key={n.id}>
                <strong>{n.title}</strong>
                <small>{formatDate(n.date)}</small>
                {n.body && <p>{n.body}</p>}
                <button className="link" onClick={() => void launcher.openUrl(n.url).catch(() => undefined)}>{t("rail.github")}</button>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon="chest" title={t("rail.noNews")}>{news.result?.status === "offline" ? news.result.error : t("rail.noReleases")}</EmptyState>
        )}
        {news.result?.status === "cached" && <p className="notice notice-warn">{t("rail.newsCached", { date: formatDate(news.result.fetchedAt, true) })}</p>}
      </section>
    );

  return (
    <aside className="rail" aria-label={t("rail.aria")}>
      <EditableList className="rail-list" order={layout.rail} hidden={layout.railHidden} editing={editing} label={(id) => t(id === "versions" ? "ed.versions" : "ed.news")} onChange={onLayout} render={panel} />
    </aside>
  );
}
