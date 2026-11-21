import emblem from "../assets/emblem.webp";
import forest from "../assets/forest.webp";
import type { IconName } from "../assets/icons";
import { Icon } from "./ui";

export type PageId = "home" | "play" | "versions" | "mods" | "shaders" | "resourcepacks" | "settings";
const items: { id: PageId; label: string; icon: IconName }[] = [
  { id: "home", label: "Startseite", icon: "home" },
  { id: "play", label: "Spielen", icon: "gamepad" },
  { id: "versions", label: "Versionen", icon: "grass" },
  { id: "mods", label: "Mods", icon: "puzzle" },
  { id: "shaders", label: "Shader", icon: "glow" },
  { id: "resourcepacks", label: "Ressourcenpakete", icon: "chest" },
  { id: "settings", label: "Einstellungen", icon: "gear" },
];

export function Sidebar({ page, onNavigate, updateBadge }: { page: PageId; onNavigate: (p: PageId) => void; updateBadge: boolean }) {
  return (
    <aside className="sidebar" style={{ backgroundImage: `linear-gradient(180deg, var(--panel) 38%, rgba(3,17,20,.55) 100%), url(${forest})` }}>
      <div className="brand">
        <img src={emblem} alt="" width={44} height={37} />
        <span className="brand-name">
          Limo<b>Launcher</b>
        </span>
      </div>
      <nav aria-label="Hauptnavigation">
        {items.map((it) => (
          <button key={it.id} className={`nav-item${page === it.id ? " is-active" : ""}`} aria-current={page === it.id ? "page" : undefined} onClick={() => onNavigate(it.id)}>
            <Icon name={it.icon} size={26} />
            <span>{it.label}</span>
            {it.id === "settings" && updateBadge && <span className="dot" title="Launcher-Update verfügbar" aria-label="Launcher-Update verfügbar" />}
          </button>
        ))}
      </nav>
      <p className="tagline">Dein Minecraft.<br />Deine Regeln.</p>
    </aside>
  );
}
