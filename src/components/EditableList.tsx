import { useState, type ReactNode } from "react";
import { t } from "../i18n";
import { moveItem, toggleHidden, visibleIds } from "../services/layout";

export interface EditState {
  order: string[];
  hidden: string[];
}

interface Props {
  order: string[];
  hidden: string[];
  editing: boolean;
  locked?: readonly string[];
  /** Beschriftung eines Elements (für Bedienhilfen und die Liste ausgeblendeter Elemente) */
  label: (id: string) => string;
  render: (id: string) => ReactNode;
  onChange: (next: EditState) => void;
  className?: string;
  itemClassName?: string;
  compact?: boolean;
}

/** Liste, deren Elemente der Nutzer im Bearbeitungsmodus per Ziehen oder Pfeiltasten umsortieren und ausblenden kann. */
export function EditableList({ order, hidden, editing, locked = [], label, render, onChange, className, itemClassName, compact }: Props) {
  const [dragId, setDragId] = useState<string | null>(null);
  const shown = visibleIds(order, hidden);
  const move = (id: string, delta: number) => {
    const from = order.indexOf(id);
    const visible = visibleIds(order, hidden);
    const target = visible[visible.indexOf(id) + delta];
    if (target === undefined) return;
    onChange({ order: moveItem(order, from, order.indexOf(target)), hidden });
  };
  const toggle = (id: string) => onChange({ order, hidden: toggleHidden(hidden, id, locked) });
  const drop = (targetId: string) => {
    if (dragId && dragId !== targetId) onChange({ order: moveItem(order, order.indexOf(dragId), order.indexOf(targetId)), hidden });
    setDragId(null);
  };

  if (!editing) return <div className={className}>{shown.map((id) => <div key={id} className={itemClassName} data-item={id}>{render(id)}</div>)}</div>;

  return (
    <div className={className}>
      {shown.map((id, i) => (
        <div
          key={id}
          className={`edit-item${compact ? " is-compact" : ""}${dragId === id ? " is-dragging" : ""} ${itemClassName ?? ""}`}
          data-item={id}
          draggable
          onDragStart={(e) => {
            setDragId(id);
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", id);
          }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            drop(id);
          }}
          onDragEnd={() => setDragId(null)}
        >
          <div className="edit-bar" role="group" aria-label={label(id)}>
            <span className="edit-handle" title={t("ed.drag")} aria-hidden="true">⠿</span>
            <span className="edit-name">{label(id)}</span>
            <button className="edit-btn" onClick={() => move(id, -1)} disabled={i === 0} aria-label={`${label(id)}: ${t("ed.up")}`} title={t("ed.up")}>↑</button>
            <button className="edit-btn" onClick={() => move(id, 1)} disabled={i === shown.length - 1} aria-label={`${label(id)}: ${t("ed.down")}`} title={t("ed.down")}>↓</button>
            {!locked.includes(id) && <button className="edit-btn" onClick={() => toggle(id)} aria-label={`${label(id)}: ${t("ed.hide")}`} title={t("ed.hide")}>🙈</button>}
          </div>
          <div className="edit-content" aria-hidden={compact ? undefined : true}>{render(id)}</div>
        </div>
      ))}
      {hidden.length > 0 && (
        <div className="edit-hidden">
          <span>{t("ed.hidden")}</span>
          {hidden.map((id) => <button key={id} className="chip edit-chip" onClick={() => toggle(id)} title={t("ed.show")}>+ {label(id)}</button>)}
        </div>
      )}
    </div>
  );
}
