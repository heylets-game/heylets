// What the hero wears, laid out over a figure: each slot in its place, the lit torch over the hand that holds it, and an
// eye beside each piece that can be hidden.

import { Fragment, type CSSProperties } from "react";
import { RARITY_COLOR, SLOTS, SLOT_ICON, SLOT_LABEL, canHide, equipProblem, type Slot, isTwoHanded } from "@heylets/world";
import { type Me } from "../api";
import { Icon, TraitBadge } from "../items";
import { DollChart, type ChartSlot } from "../ui/DollChart";
import { ITEM_ICON } from "../zone/actionIcons";
import { iconPx } from "./things";
import { DOLL_ROWS } from "./sizes";
import { type BagContents } from "./useContents";
import { type InHand } from "./useInHand";

/** Where each equipment slot sits over the grid's width, in squares. A hand's slot is as tall as the longest weapon. */
const DOLL: Record<Slot, { x: number; y: number; w: number; h: number }> = {
  main_hand: { x: 0.5, y: 1.9, w: 2, h: 4 },
  off_hand: { x: 9.5, y: 1.9, w: 2, h: 4 },
  helmet: { x: 5, y: 0.6, w: 2, h: 2 },
  amulet: { x: 7.5, y: 1.95, w: 1, h: 1 },
  body: { x: 5, y: 3.25, w: 2, h: 3 },
  ring: { x: 3.5, y: 3.75, w: 1, h: 1 },
  legs: { x: 2.7, y: 5.55, w: 2, h: 2 },
  boots: { x: 7.3, y: 5.55, w: 2, h: 2 },
};
/** The gear slot of the hand a lit torch is held in. */
export const TORCH_SLOT: Slot = "off_hand";
/** Every slot's place, for the chart behind them to be drawn round. */
const CHART_SLOTS: ChartSlot[] = Object.values(DOLL);

/** An open eye, or one struck through: whether a worn piece is shown on the hero. */
function EyeGlyph({ shut }: { shut: boolean }) {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8z" />
      <circle cx="8" cy="8" r="2" fill={shut ? "none" : "currentColor"} />
      {shut && <path d="M2.5 13.5l11-11" />}
    </svg>
  );
}

/** On a map, a lit torch held in the off hand: how long it has left, putting it out and back in the pack, and why not when it cannot be done now. */
export interface LitTorch {
  rounds: number;
  stow?(): void;
  why?: string;
}

export function Doll({ hero, bag, hand, u, torch, locked, wearHeld, unequip, setHidden }: {
  hero: NonNullable<Me["character"]>;
  bag: BagContents;
  hand: InHand;
  /** A square, in CSS pixels. */
  u: number;
  torch?: LitTorch;
  /** The gear is held as it is: a fight is on. */
  locked: boolean;
  /** Set what is in hand on the figure. */
  wearHeld(): void;
  unequip(id: number): void;
  setHidden(id: number, hidden: boolean): void;
}) {
  const { worn } = bag;
  const { held, setHover, press, lift } = hand;
  const slotCell = (slot: Slot) => {
    const item = worn.get(slot);
    const at = DOLL[slot];
    const inHand = held?.stack.t === "gear" && held.from === "pack" ? held.stack.item : null;
    // The slot the thing in hand belongs in lights up; one it cannot be worn in at all is marked.
    const fits = inHand?.slot === slot;
    const cannot = fits && !!equipProblem(inHand!, hero.class_id, hero.level);
    // An empty off hand beside a two-handed weapon: the weapon is shown in it, ghosted on its rarity's colour, for it is held in both.
    const main = worn.get("main_hand");
    const both = slot === "off_hand" && !item && main && isTwoHanded(main.ref) ? main : null;
    const shown = item ?? both;
    const style: CSSProperties = { left: at.x * u, top: at.y * u, width: at.w * u, height: at.h * u, ...(shown ? ({ borderColor: RARITY_COLOR[shown.rarity], "--tint": RARITY_COLOR[shown.rarity] } as CSSProperties) : {}) };
    // A lit torch held in this hand, on a map: what is worn here is set aside while it is.
    const lit = torch && TORCH_SLOT === slot ? torch : null;
    const aside = !item ? "" : ` Your ${item.name} is set aside while you hold it.`;
    return (
      <Fragment key={slot}>
      <button
        className={`doll-slot ${item ? "" : both ? "both-hands" : "empty"} ${lit ? "aside" : ""} ${item?.hidden ? "unseen" : ""} ${fits ? (cannot ? "cannot" : "fits") : ""} ${held?.from === "worn" && held.stack.key === `gear:${item?.id}` ? "lifted" : ""}`}
        style={style}
        title={item ? undefined : both ? `${SLOT_LABEL[slot]}: your ${both.name} is held in both hands` : `${SLOT_LABEL[slot]}: empty`}
        onPointerEnter={() => !held && setHover(item ? { zone: "worn", key: `gear:${item.id}` } : null)}
        onPointerLeave={() => setHover(null)}
        data-slot={slot}
        onPointerDown={(e) => {
          if (!held && item && !locked && e.button === 0 && !e.shiftKey) press.current = { stack: { t: "gear", key: `gear:${item.id}`, item }, from: "worn", x: e.clientX, y: e.clientY, dragging: false };
        }}
        onClick={(e) => {
          if (held) {
            wearHeld();
          } else if (item) {
            if (locked) return;
            if (e.shiftKey) unequip(item.id);
            else lift({ t: "gear", key: `gear:${item.id}`, item }, "worn", e);
          }
        }}
      >
        {item ? (
          <Icon name={item.icon} color={RARITY_COLOR[item.rarity]} size={iconPx(at.w, at.h, u)} />
        ) : both ? (
          <Icon name={both.icon} color={RARITY_COLOR[both.rarity]} size={iconPx(at.w, at.h, u)} />
        ) : (
          <Icon name={SLOT_ICON[slot]} color="#4a4336" size={iconPx(at.w, Math.min(at.h, at.w), u)} silhouette />
        )}
        {!item && !both && <span className="slot-name">{SLOT_LABEL[slot]}</span>}
        {item && <TraitBadge item={item} />}
      </button>
      {/* Over the whole slot, not in it (a button cannot hold a button): the lit torch, as what this hand holds. A click puts it away. */}
      {lit && (
        <button
          className="doll-torch"
          style={{ left: at.x * u, top: at.y * u, width: at.w * u, height: at.h * u }}
          aria-label="Put away the lit torch in your off hand"
          aria-disabled={!lit.stow}
          title={`Lit torch, in your off hand: ${lit.rounds} round${lit.rounds === 1 ? "" : "s"} of light left.${aside} ${lit.stow ? `Click to put it out and stow it in your pack${item ? `, and take up your ${item.name} again` : ""}.` : (lit.why ?? "You cannot put it away now.")}`}
          onClick={() => lit.stow?.()}
        >
          <Icon name={ITEM_ICON.torch.name} color={ITEM_ICON.torch.color} size={iconPx(at.w, at.h, u)} />
          <span className="doll-torch-text"><strong>Lit torch</strong>{lit.rounds} left</span>
        </button>
      )}
      {/* Beside the slot, not in it (a button cannot hold a button): show or hide the piece on the hero. It counts either way. Not for what is held in the hands. */}
      {item && canHide(slot) && (
        <button
          className="gear-eye"
          style={{ left: (at.x + at.w) * u, top: at.y * u }}
          aria-pressed={!!item.hidden}
          aria-label={item.hidden ? `Show ${item.name}` : `Hide ${item.name}`}
          title={item.hidden ? "Hidden: still worn and counted, but not shown on your hero. Click to show it." : "Hide it on your hero (it still counts)"}
          onClick={() => setHidden(item.id, !item.hidden)}
        >
          <EyeGlyph shut={!!item.hidden} />
        </button>
      )}
      </Fragment>
    );
  };
  return (
    <div className={`bag-doll ${locked ? "locked" : ""}`} style={{ height: DOLL_ROWS * u }}>
      <DollChart slots={CHART_SLOTS} unit={u} focus={{ x: DOLL.body.x + DOLL.body.w / 2, y: DOLL.body.y + DOLL.body.h / 2 }} pad={{ x: 3, y: 8 }} />
      {SLOTS.map(slotCell)}
    </div>
  );
}
