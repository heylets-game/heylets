// More than one there to aim at on the hex clicked (zone/clickOnMap.ts): which of them is meant, asked in a little menu
// at the pointer or over their heads. A row pointed at lights its figure on the map.

import type { WhichOne } from "./clickOnMap";
import { type Unit } from "@heylets/world";

export function WhichOneMenu({ menu, units, you, seen, finger, glow, onChoose }: {
  menu: WhichOne;
  units: readonly Unit[];
  /** The one being played, who may aim at themselves. */
  you: string;
  /** A unit as the picture shows it now. */
  seen(u: Unit): { hp: number; down: boolean };
  /** Played by finger: the rows are taller. */
  finger: boolean;
  /** Light a figure on the map, or none. */
  glow(id: string | null): void;
  onChoose(id: string): void;
}) {
  /** How tall a row of the which-one menu is, for placing it whole on the screen (zone.css `.zone-which button`). */
  const whichRow = finger ? 43 : 30;
  return (
    <div
      className="zone-which panel"
      role="menu"
      aria-label="Which one?"
      style={menu.over
        // Centred over the heads, its foot just above the highest, and kept on screen.
        ? { left: Math.max(8, Math.min(menu.x - 95, innerWidth - 198)), top: Math.max(8, Math.min(menu.y - (34 + menu.ids.length * whichRow), innerHeight - 30 - menu.ids.length * whichRow)) }
        : { left: Math.min(menu.x + 8, innerWidth - 190), top: Math.min(menu.y + 8, innerHeight - 30 - menu.ids.length * whichRow) }}
      onPointerLeave={() => glow(null)}
    >
      <div className="zone-which-head">Which one?</div>
      {menu.ids.map((id) => {
        const u = units.find((x) => x.id === id);
        if (!u) return null;
        return (
          <button
            key={id}
            role="menuitem"
            className={`small zone-which-${u.side}`}
            onClick={() => onChoose(id)}
            onPointerEnter={() => glow(id)}
            onFocus={() => glow(id)}
          >
            <span className="zone-which-name">{u.name}{u.id === you ? " (you)" : ""}</span>
            <span className="zone-which-hp">{seen(u).down ? "down" : `${seen(u).hp}/${u.maxHp}`}</span>
          </button>
        );
      })}
    </div>
  );
}
