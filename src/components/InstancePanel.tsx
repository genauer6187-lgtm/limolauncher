import { t } from "../i18n";
import type { Instance } from "../services/instances";
import { Icon } from "./ui";

interface Props {
  instances: Instance[];
  selectedId: string | undefined;
  installed: Set<string>;
  running: boolean;
  account: string | null;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onPlay: () => void;
}

export function InstancePanel({ instances, selectedId, installed, running, account, onSelect, onCreate, onPlay }: Props) {
  const selected = instances.find((i) => i.id === selectedId) ?? instances[0];
  if (!selected)
    return (
      <div className="empty">
        <Icon name="creeper" size={56} />
        <h3>{t("ip.none")}</h3>
        <p>{t("ip.noneText")}</p>
        <button className="btn btn-primary" onClick={onCreate}>{t("ip.create")}</button>
      </div>
    );
  const isInstalled = installed.has(selected.versionId);
  return (
    <div className="inst">
      <header className="inst-head">
        <Icon name="grass" size={52} />
        <div className="inst-title">
          <h3>{selected.name}</h3>
          <p className="muted">{t("ip.vanilla", { v: selected.versionId })}</p>
          <span className={`chip ${isInstalled ? "chip-ok" : ""}`}>{isInstalled ? t("ip.installed") : t("ip.willInstall")}</span>
        </div>
        <button className="btn btn-primary btn-play" disabled={running} onClick={onPlay}>{running ? t("ip.running") : isInstalled ? t("ip.play") : t("ip.installPlay")}</button>
      </header>
      <ul className="instlist" aria-label={t("ip.list")}>
        {instances.map((i) => (
          <li key={i.id}>
            <button className={`irow${i.id === selected.id ? " is-active" : ""}`} aria-pressed={i.id === selected.id} onClick={() => onSelect(i.id)}>
              <span>{i.name}</span>
              <small>{installed.has(i.versionId) ? t("ip.installedMark", { v: i.versionId }) : i.versionId}</small>
            </button>
          </li>
        ))}
      </ul>
      <footer className="inst-foot">
        <span className="muted">{account ? t("ip.signedAs", { name: account }) : t("ip.notSigned")}</span>
        <button className="btn btn-secondary btn-sm" onClick={onCreate}>{t("ip.new")}</button>
      </footer>
    </div>
  );
}
