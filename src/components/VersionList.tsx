import type { McVersion, VersionsResult } from "../services/versions";
import { Icon, formatDate } from "./ui";

export function versionsNotice(result: VersionsResult | null): { tone: "ok" | "warn" | "err"; text: string } | null {
  if (!result) return null;
  if (result.status === "live") return { tone: "ok", text: `Live vom Mojang-Server · ${formatDate(result.fetchedAt, true)}` };
  if (result.status === "cached") return { tone: "warn", text: `Offline – Zwischenspeicher vom ${formatDate(result.fetchedAt, true)}` };
  return { tone: "err", text: "Offline – keine Versionsdaten verfügbar" };
}

export function VersionList({ versions, latest, installed, onInstall, empty }: { versions: McVersion[]; latest?: string; installed: Set<string>; onInstall: (v: McVersion) => void; empty?: string }) {
  if (!versions.length) return <p className="muted pad">{empty ?? "Keine Versionen gefunden."}</p>;
  return (
    <ul className="vlist">
      {versions.map((v) => (
        <li key={v.id} className="vrow">
          <Icon name={v.type === "release" ? "grass" : "stone"} size={34} />
          <div className="vmeta">
            <strong>{v.id}{v.id === latest && <span className="chip chip-ok">Neueste</span>}</strong>
            <small>{v.type === "release" ? "Release" : "Snapshot"} · {formatDate(v.releaseTime)}</small>
          </div>
          {installed.has(v.id) ? (
            <button className="btn btn-secondary btn-sm" onClick={() => onInstall(v)} aria-label={`Minecraft ${v.id} ist installiert – Dateien prüfen und reparieren`} title="Installiert – klicken, um die Dateien zu prüfen und zu reparieren">✓ Installiert</button>
          ) : (
            <button className="btn btn-secondary btn-sm" onClick={() => onInstall(v)} aria-label={`Minecraft ${v.id} installieren`}>Installieren</button>
          )}
        </li>
      ))}
    </ul>
  );
}
