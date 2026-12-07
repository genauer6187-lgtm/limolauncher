import emblem from "../assets/emblem.webp";
import forest from "../assets/forest.webp";
import type { IconName } from "../assets/icons";
import { t, type Key } from "../i18n";
import { LOCKED_NAV, type Layout } from "../services/layout";
import { EditableList, type EditState } from "./EditableList";
import { Icon } from "./ui";

export type PageId = "home" | "play" | "versions" | "mods" | "shaders" | "resourcepacks" | "settings";
const ITEMS: Record<PageId, { label: Key; icon: IconName }> = {
  home: { label: "nav.home", icon: "home" },
  play: { label: "nav.play", icon: "gamepad" },
  versions: { label: "nav.versions", icon: "grass" },
  mods: { label: "nav.mods", icon: "puzzle" },
  shaders: { label: "nav.shaders", icon: "glow" },
  resourcepacks: { label: "nav.resourcepacks", icon: "chest" },
  settings: { label: "nav.settings", icon: "gear" },
};

interface Props {
  page: PageId;
  onNavigate: (p: PageId) => void;
  updateBadge: boolean;
  layout: Layout;
  editing: boolean;
  onLayout: (next: EditState) => void;
}

export function Sidebar({ page, onNavigate, updateBadge, layout, editing, onLayout }: Props) {
  return (
    <aside className="sidebar" style={{ backgroundImage: `linear-gradient(180deg, var(--panel) 38%, rgba(var(--panel-rgb), .55) 100%), url(${forest})` }}>
      <div className="brand">
        <img src={emblem} alt="" width={38} height={32} />
        <span className="brand-name">Limo<b>Launcher</b></span>
      </div>
      <nav aria-label={t("nav.aria")}>
        <EditableList
          className="nav-list"
          order={layout.nav}
          hidden={layout.navHidden}
          editing={editing}
          locked={LOCKED_NAV}
          compact
          label={(id) => t(ITEMS[id as PageId].label)}
          onChange={onLayout}
          render={(id) => {
            const it = ITEMS[id as PageId];
            return (
              <button className={`nav-item${page === id ? " is-active" : ""}`} aria-current={page === id ? "page" : undefined} onClick={() => onNavigate(id as PageId)} tabIndex={editing ? -1 : 0}>
                <Icon name={it.icon} size={26} />
                <span>{t(it.label)}</span>
                {id === "settings" && updateBadge && <span className="dot" title={t("nav.updateDot")} aria-label={t("nav.updateDot")} />}
              </button>
            );
          }}
        />
      </nav>
      <p className="tagline">{t("brand.tag1")}<br />{t("brand.tag2")}</p>
    </aside>
  );
}
