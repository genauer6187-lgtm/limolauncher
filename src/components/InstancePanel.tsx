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
        <h3>Noch keine Instanz angelegt</h3>
        <p>Eine Instanz bündelt Minecraft-Version, Welten und Einstellungen. Lege deine erste an – installiert wird beim ersten Spielen.</p>
        <button className="btn btn-primary" onClick={onCreate}>Instanz erstellen</button>
      </div>
    );
  const isInstalled = installed.has(selected.versionId);
  return (
    <div className="inst">
      <header className="inst-head">
        <Icon name="grass" size={52} />
        <div className="inst-title">
          <h3>{selected.name}</h3>
          <p className="muted">Minecraft {selected.versionId} · Vanilla</p>
          <span className={`chip ${isInstalled ? "chip-ok" : ""}`}>{isInstalled ? "Installiert" : "Wird beim Spielen installiert"}</span>
        </div>
        <button className="btn btn-primary btn-play" disabled={running} onClick={onPlay}>{running ? "Minecraft läuft …" : isInstalled ? "Spielen" : "Installieren & spielen"}</button>
      </header>
      <ul className="instlist" aria-label="Instanzen">
        {instances.map((i) => (
          <li key={i.id}>
            <button className={`irow${i.id === selected.id ? " is-active" : ""}`} aria-pressed={i.id === selected.id} onClick={() => onSelect(i.id)}>
              <span>{i.name}</span>
              <small>{i.versionId}{installed.has(i.versionId) ? " · installiert" : ""}</small>
            </button>
          </li>
        ))}
      </ul>
      <footer className="inst-foot">
        <span className="muted">{account ? `Angemeldet als ${account}` : "Nicht angemeldet – beim Spielen wirst du gefragt."}</span>
        <button className="btn btn-secondary btn-sm" onClick={onCreate}>Neue Instanz</button>
      </footer>
    </div>
  );
}
