// The grid of squares the pack, a chest and a side of a trade are drawn on.

import { useRef, type CSSProperties, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { decorKey, iconPx, shapeOf, type Held, type Point, type Splittable, type Verdict, type Zone } from "./things";
import { PACK_COLS, RARITY_COLOR, type Furnishing } from "@heylets/world";
import { Icon, TraitBadge } from "../items";
import { ThingIcon, furnishingIcon } from "../thingIcons";
import { type Spot } from "../ui/packLayout";
import { StackIcon, stackName, type Stack } from "../ui/Slots";

/** The square of a grid (a PackGrid's element) under a point on the screen, or null off it. */
export function gridCell(grid: HTMLElement, x: number, y: number): Spot | null {
  const r = grid.getBoundingClientRect();
  const rows = Number(grid.dataset.rows);
  const cx = Math.floor(((x - r.left) / r.width) * PACK_COLS);
  const cy = Math.floor(((y - r.top) / r.height) * rows);
  return cx >= 0 && cx < PACK_COLS && cy >= 0 && cy < rows ? { x: cx, y: cy } : null;
}

/**
 * One grid of squares with things lying on it at their own size: the pack, or a chest.
 * It reports the square under the pointer and what is done to each thing; the screen decides what that means.
 */
export function PackGrid({ zone, name, u, rows, baseRows, stacks, decor = [], spots, held, target, lockedOf, onCell, onSetDown, onHover, onPress, onPick, onQuick, onSplit, splitCharters = false, onDecor, pickedDecor }: {
  /** "theirs" is the other player's side of a trade: there to be looked at, not handled. */
  zone: Zone | "theirs";
  name: string;
  /** A square, in CSS pixels. */
  u: number;
  /** Rows drawn, and how many of them the grid really has: the rest is spill. */
  rows: number;
  baseRows: number;
  stacks: Stack[];
  decor?: Furnishing[];
  spots: Map<string, Spot>;
  held: Held | null;
  /** Where the thing in hand would be set down here. */
  target: { at: Spot; w: number; h: number; verdict: Verdict } | null;
  lockedOf?(s: Stack): boolean;
  onCell(at: Spot | null): void;
  onSetDown(e: Point): void;
  onHover(key: string | null): void;
  onPress(s: Stack, e: Point): void;
  onPick(s: Stack, e: Point): void;
  onQuick(s: Stack): void;
  onSplit?(s: Splittable, at: { x: number; y: number }): void;
  /** Whether charters can be split here too (at the town chest), and not only materials. */
  splitCharters?: boolean;
  onDecor?(id: number): void;
  pickedDecor?: number | null;
}) {
  const grid = useRef<HTMLDivElement>(null);
  // A finger is followed by the screen itself (a touch goes on being sent to the thing first pressed, wherever it moves).
  const move = (e: ReactPointerEvent) => {
    if (e.pointerType !== "touch" && grid.current) onCell(gridCell(grid.current, e.clientX, e.clientY));
  };
  return (
    <div
      ref={grid}
      className="pack-grid-2"
      data-zone={zone}
      data-rows={rows}
      role="group"
      aria-label={name}
      style={{ height: rows * u, "--spill": `${baseRows * u}px` } as CSSProperties}
      onPointerMove={move}
      // A tap has no move before it: the square it lands on is where the thing in hand is set down.
      onPointerDown={(e) => e.pointerType === "touch" && grid.current && onCell(gridCell(grid.current, e.clientX, e.clientY))}
      onPointerLeave={(e) => {
        // A finger leaves as it lifts, before the tap's click: the square it tapped has to outlast that.
        if (e.pointerType !== "touch") onCell(null);
        onHover(null);
      }}
      onClick={(e) => held && onSetDown(e)}
    >
      {stacks.map((s) => {
        const at = spots.get(s.key);
        if (!at) return null;
        const { w, h } = shapeOf(s);
        const color = s.t === "gear" ? RARITY_COLOR[s.item.rarity] : undefined;
        return (
          <button
            key={s.key}
            className={`pack-item ${s.t} ${held?.from === zone && held.stack.key === s.key ? "lifted" : ""} ${lockedOf?.(s) ? "locked" : ""} ${at.y + h > baseRows ? "spilt" : ""}`}
            style={{ left: at.x * u, top: at.y * u, width: w * u, height: h * u, ...(color ? { "--tint": color } : {}) } as CSSProperties}
            aria-label={`${stackName(s)}${s.t !== "gear" ? `, ${s.qty}` : ""}`}
            onPointerEnter={() => !held && onHover(s.key)}
            onPointerDown={(e) => {
              if (!held && e.button === 0 && !e.shiftKey) onPress(s, e);
            }}
            onClick={(e) => {
              if (held) return; // The grid sets it down.
              e.stopPropagation();
              if (e.shiftKey) onQuick(s);
              else onPick(s, e);
            }}
            onContextMenu={(e: ReactMouseEvent) => {
              if (held || !onSplit || !(s.t === "mat" || (s.t === "stone" && splitCharters))) return;
              e.preventDefault();
              e.stopPropagation();
              onSplit(s, { x: e.clientX, y: e.clientY });
            }}
          >
            {s.t === "gear" ? <Icon name={s.item.icon} color={color!} size={iconPx(w, h, u)} /> : <StackIcon stack={s} size={iconPx(1, 1, u)} />}
            {s.t !== "gear" && <span className="badge br qty">{s.qty}</span>}
            {s.t === "gear" && <TraitBadge item={s.item} />}
          </button>
        );
      })}
      {decor.map((f) => {
        const at = spots.get(decorKey(f.id));
        if (!at) return null;
        return (
          <button
            key={decorKey(f.id)}
            className={`pack-item decor ${pickedDecor === f.id ? "picked" : ""} ${at.y + 1 > baseRows ? "spilt" : ""}`}
            style={{ left: at.x * u, top: at.y * u, width: u, height: u }}
            title={`${f.label}: a decoration kept in here`}
            aria-pressed={pickedDecor === f.id}
            onClick={(e) => {
              if (held) return;
              e.stopPropagation();
              onDecor?.(f.id);
            }}
          >
            <ThingIcon icon={furnishingIcon(f.defId)} size={iconPx(1, 1, u)} />
          </button>
        );
      })}
      {target && <span className={`pack-target ${target.verdict}`} style={{ left: target.at.x * u, top: target.at.y * u, width: target.w * u, height: target.h * u }} aria-hidden />}
    </div>
  );
}
