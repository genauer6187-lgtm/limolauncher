import type { IconName } from "../assets/icons";
import { EmptyState } from "../components/ui";

const info: Record<string, { icon: IconName; title: string; text: string }> = {
  mods: { icon: "puzzle", title: "Mods", text: "Mod-Verwaltung folgt, sobald Instanzen und Mod-Loader (Fabric, Forge, NeoForge) eingebunden sind." },
  shaders: { icon: "glow", title: "Shader", text: "Shader lassen sich verwalten, sobald Instanzen verfügbar sind." },
  resourcepacks: { icon: "chest", title: "Ressourcenpakete", text: "Ressourcenpakete lassen sich verwalten, sobald Instanzen verfügbar sind." },
};

export function UnavailablePage({ id }: { id: string }) {
  const i = info[id];
  return (
    <div className="page">
      <header className="page-head"><h1>{i.title}</h1><span className="chip">Noch nicht verfügbar</span></header>
      <section className="panel"><EmptyState icon={i.icon} title="Dieser Bereich ist noch in Arbeit">{i.text}</EmptyState></section>
    </div>
  );
}
