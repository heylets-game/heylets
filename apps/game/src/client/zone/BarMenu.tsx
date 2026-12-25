// Choosing what goes in one of the bar's slots.

import { type HudSlot } from "../ui/Hud";
import { Icon } from "../items";
import { assignSlot, barChoices } from "./hotbar";

interface Props {
  slot: number;
  bar: string[];
  abilities: string[];
  entries: Record<string, HudSlot>;
  onChange(bar: string[]): void;
  onClose(): void;
}

export function BarMenu({ slot, bar, abilities, entries, onChange, onClose }: Props) {
  return (
    <div className="zone-barmenu panel" role="dialog" aria-label="Choose what goes in this slot">
      <div className="zone-barmenu-head">
        <strong>Slot {slot < 9 ? slot + 1 : `Shift ${slot - 8}`}</strong>
        <span className="muted">Pick what goes here. Drag slots on the bar to swap them.</span>
        <button className="link" onClick={onClose}>Close</button>
      </div>
      <div className="zone-barmenu-list">
        {barChoices(abilities).map((key) => {
          const entry = entries[key];
          if (!entry) return null;
          return (
            <button key={key} className={`zone-barmenu-item ${bar[slot] === key ? "selected" : ""}`} title={entry.more} onClick={() => { onChange(assignSlot(bar, slot, key)); onClose(); }}>
              <Icon name={entry.icon.name} color={entry.icon.color} size={27} flat={entry.icon.flat} />
              <span>{entry.name}{entry.count !== undefined ? ` × ${entry.count}` : ""}</span>
            </button>
          );
        })}
        <button className="zone-barmenu-item" onClick={() => { onChange(assignSlot(bar, slot, "")); onClose(); }}><span>Leave it empty</span></button>
      </div>
    </div>
  );
}
