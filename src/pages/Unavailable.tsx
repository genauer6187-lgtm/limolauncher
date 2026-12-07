import { t, type Key } from "../i18n";
import type { IconName } from "../assets/icons";
import { EmptyState } from "../components/ui";

const info: Record<string, { icon: IconName; title: Key; text: Key }> = {
  mods: { icon: "puzzle", title: "nav.mods", text: "ua.mods" },
  shaders: { icon: "glow", title: "nav.shaders", text: "ua.shaders" },
  resourcepacks: { icon: "chest", title: "nav.resourcepacks", text: "ua.resourcepacks" },
};

export function UnavailablePage({ id }: { id: string }) {
  const i = info[id];
  return (
    <div className="page">
      <header className="page-head"><h1>{t(i.title)}</h1><span className="chip">{t("common.notAvailable")}</span></header>
      <section className="panel"><EmptyState icon={i.icon} title={t("ua.heading")}>{t(i.text)}</EmptyState></section>
    </div>
  );
}
