import { useEffect, useState } from "react";
import { TIPS, tipAt } from "../services/tips";

/** Wechselnder Tipp (alle paar Sekunden), z. B. unter dem Startbalken oder während der Installation. */
export function Tips({ intervalMs = 6000 }: { intervalMs?: number }) {
  const [i, setI] = useState(() => Math.floor(Math.random() * TIPS.length));
  useEffect(() => {
    const t = setInterval(() => setI((x) => x + 1), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  const tip = tipAt(i);
  return (
    <div className="tips" aria-live="off">
      <span className={`tip-label${tip.kind === "minecraft" ? " is-mc" : ""}`}>{tip.kind === "minecraft" ? "Minecraft-Tipp" : "Tipp"}</span>
      <p key={i} className="tip-text">{tip.text}</p>
    </div>
  );
}
