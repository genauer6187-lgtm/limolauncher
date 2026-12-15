import hero from "../assets/hero.webp";
import type { IconName } from "../assets/icons";
import { t } from "../i18n";
import type { Instance } from "../services/instances";
import type { JavaStatus } from "../services/java";
import type { Layout } from "../services/layout";
import type { Settings } from "../services/settings";
import { EditableList, type EditState } from "../components/EditableList";
import { Icon } from "../components/ui";
import { InstancePanel } from "../components/InstancePanel";

interface Props {
  instances: Instance[];
  installed: Set<string>;
  java: JavaStatus;
  settings: Settings;
  layout: Layout;
  editing: boolean;
  running: boolean;
  account: string | null;
  onLayout: (next: EditState) => void;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onPlay: () => void;
  onUnavailable: (what: string) => void;
}

export function Home({ instances, installed, java, settings, layout, editing, running, account, onLayout, onSelect, onCreate, onPlay, onUnavailable }: Props) {
  const selected = instances.find((i) => i.id === settings.selectedInstance) ?? instances[0];
  const loaders: { name: string; text: string; icon: IconName; ready: boolean }[] = [
    { name: "Vanilla", text: t("home.vanilla"), icon: "grass", ready: true },
    { name: "Fabric", text: t("home.fabric"), icon: "pickaxe", ready: false },
    { name: "Forge", text: t("home.forge"), icon: "furnace", ready: false },
    { name: "NeoForge", text: t("home.neoforge"), icon: "orb", ready: false },
  ];

  const section = (id: string) => {
    if (id === "hero")
      return (
        <section className="hero" style={{ backgroundImage: `url(${hero})` }}>
          <div className="hero-copy">
            <p className="kicker">{t("home.welcome")}</p>
            <h1>{t("home.title")}</h1>
            <p className="hero-sub">{selected ? `${selected.name} · Minecraft ${selected.versionId}` : t("home.createHint")}</p>
            <button className="btn btn-primary btn-play" disabled={running} onClick={selected ? onPlay : onCreate}>
              <Icon name="gamepad" size={26} /> {running ? t("ip.running") : selected ? t("home.play") : t("ip.create")}
            </button>
          </div>
        </section>
      );
    if (id === "instance")
      return (
        <section className="panel instance" aria-label={t("home.instanceAria")}>
          <div className="instance-main">
            <InstancePanel instances={instances} selectedId={settings.selectedInstance} installed={installed} running={running} account={account} onSelect={onSelect} onCreate={onCreate} onPlay={onPlay} />
          </div>
          <dl className="facts">
            <div><Icon name="sword" size={30} /><dt>{t("home.java")}</dt><dd>{settings.javaPath ? t("home.javaCustom") : t("home.javaMojang")}</dd></div>
            <div><Icon name="user" size={30} /><dt>{t("home.account")}</dt><dd>{account ?? t("status.notSignedIn")}</dd></div>
            <div><Icon name="chest" size={30} /><dt>{t("home.storage")}</dt><dd className="path">{settings.dataDir || t("status.defaultFolder")}</dd></div>
            <div><Icon name="orb" size={30} /><dt>{t("home.sysJava")}</dt><dd>{java.state === "found" ? t("home.sysJavaVersion", { v: java.info.version }) : java.state === "checking" ? t("home.sysJavaChecking") : java.state === "unsupported" ? t("home.sysJavaDesktop") : t("home.sysJavaNone")}</dd></div>
          </dl>
        </section>
      );
    return (
      <section aria-label={t("home.quickAria")} className="quick">
        {loaders.map((l) => (
          <article key={l.name} className="panel qcard">
            <header><Icon name={l.icon} size={44} /><h3>{l.name}</h3></header>
            <p>{l.text}</p>
            {l.ready ? (
              <button className="btn btn-secondary btn-sm" onClick={onCreate}>{t("ip.create")}</button>
            ) : (
              <>
                <button className="btn btn-secondary btn-sm is-soft" onClick={() => onUnavailable(t("home.installLoader", { name: l.name }))}>{t("vl.install")}</button>
                <span className="chip">{t("common.notAvailable")}</span>
              </>
            )}
          </article>
        ))}
      </section>
    );
  };

  return (
    <EditableList
      className="page"
      order={layout.home}
      hidden={layout.homeHidden}
      editing={editing}
      label={(id) => t(id === "hero" ? "ed.hero" : id === "instance" ? "ed.instance" : "ed.quick")}
      onChange={onLayout}
      render={section}
    />
  );
}
