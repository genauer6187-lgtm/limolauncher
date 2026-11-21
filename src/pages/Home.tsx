import hero from "../assets/hero.webp";
import type { IconName } from "../assets/icons";
import type { Instance } from "../services/instances";
import type { JavaStatus } from "../services/java";
import type { Settings } from "../services/settings";
import { Icon } from "../components/ui";
import { InstancePanel } from "../components/InstancePanel";

const loaders: { name: string; text: string; icon: IconName; ready: boolean }[] = [
  { name: "Vanilla", text: "Das klassische Minecraft-Erlebnis.", icon: "grass", ready: true },
  { name: "Fabric", text: "Leichtgewichtig und schnell.", icon: "pickaxe", ready: false },
  { name: "Forge", text: "Für Mods und mehr Möglichkeiten.", icon: "furnace", ready: false },
  { name: "NeoForge", text: "Die moderne Forge-Alternative.", icon: "orb", ready: false },
];

interface Props {
  instances: Instance[];
  installed: Set<string>;
  java: JavaStatus;
  settings: Settings;
  running: boolean;
  account: string | null;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onPlay: () => void;
  onUnavailable: (what: string) => void;
}

export function Home({ instances, installed, java, settings, running, account, onSelect, onCreate, onPlay, onUnavailable }: Props) {
  const selected = instances.find((i) => i.id === settings.selectedInstance) ?? instances[0];
  return (
    <div className="page">
      <section className="hero" style={{ backgroundImage: `url(${hero})` }}>
        <div className="hero-copy">
          <p className="kicker">Willkommen zurück</p>
          <h1>Bereit für dein nächstes Abenteuer?</h1>
          <p className="hero-sub">{selected ? `${selected.name} · Minecraft ${selected.versionId}` : "Lege eine Instanz an, um loszulegen."}</p>
          <button className="btn btn-primary btn-play" disabled={running} onClick={selected ? onPlay : onCreate}>
            <Icon name="gamepad" size={26} /> {running ? "Minecraft läuft …" : selected ? "Jetzt spielen" : "Instanz erstellen"}
          </button>
        </div>
      </section>

      <section className="panel instance" aria-label="Aktuelle Instanz">
        <div className="instance-main">
          <InstancePanel instances={instances} selectedId={settings.selectedInstance} installed={installed} running={running} account={account} onSelect={onSelect} onCreate={onCreate} onPlay={onPlay} />
        </div>
        <dl className="facts">
          <div><Icon name="sword" size={30} /><dt>Java</dt><dd>{settings.javaPath ? "Eigener Pfad" : "Mojang-Runtime (automatisch)"}</dd></div>
          <div><Icon name="user" size={30} /><dt>Konto</dt><dd>{account ?? "Nicht angemeldet"}</dd></div>
          <div><Icon name="chest" size={30} /><dt>Speicherort</dt><dd className="path">{settings.dataDir || "Standardordner"}</dd></div>
          <div><Icon name="orb" size={30} /><dt>System-Java</dt><dd>{java.state === "found" ? `Version ${java.info.version}` : java.state === "checking" ? "wird geprüft …" : java.state === "unsupported" ? "nur Desktop-App" : "nicht nötig"}</dd></div>
        </dl>
      </section>

      <section aria-label="Schnellstart" className="quick">
        {loaders.map((l) => (
          <article key={l.name} className="panel qcard">
            <header><Icon name={l.icon} size={44} /><h3>{l.name}</h3></header>
            <p>{l.text}</p>
            {l.ready ? (
              <button className="btn btn-secondary btn-sm" onClick={onCreate}>Instanz erstellen</button>
            ) : (
              <>
                <button className="btn btn-secondary btn-sm is-soft" onClick={() => onUnavailable(`${l.name} installieren`)}>Installieren</button>
                <span className="chip">Noch nicht verfügbar</span>
              </>
            )}
          </article>
        ))}
      </section>
    </div>
  );
}
