// The party window: beside the sea bag, every other hero of the player's party, each with what is in their pack, boxed
// under their name (server/partybags.ts). They are all the player's own heroes, so things move between them straight
// away, with no trade to agree:
//
//   - a thing in the bag's pack, let go over a hero's box (or picked up and clicked onto it), goes into their pack
//     (InventoryScreen, `data-party-drop`);
//   - a thing in a box, dragged onto the bag, comes into the pack of the hero being played; onto another box, it goes
//     to that hero.
//
// A whole stack moves at once: a piece of gear, or a stack of a material, a potion or a charter, as the box shows it.
// Opened from the bag's Party button; it takes the place a chest takes beside the bag.

import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { RARITY_COLOR, charterItem } from "@heylets/world";
import { api, type InventoryItem } from "./api";
import { dragSource, useDropTarget, type Dragged } from "./dragDrop";
import { Icon, toOwned } from "./items";
import { label } from "./labels";
import { StackIcon, stackName, toStacks, type Stack } from "./ui/Slots";
import { BrassCorners } from "./ui/BrassCorners";
import type { PartyPack } from "../server/partybags";
import { frozenClass, keepWheel } from "./ui/altFreeze";
import { TOUCH_QUERY, useMedia } from "./useMedia";
import "./partyBags.css";

export type { PartyPack };

/** What a stack is moved as: a piece of gear by its id, or so many of a kind of stack. */
export type PartyThing = { item: number } | { kind: string; qty: number };

export function thingOf(s: Stack): PartyThing {
  if (s.t === "gear") return { item: s.item.id };
  return { kind: s.t === "stone" ? charterItem(s.stone) : s.kind, qty: s.qty };
}

/** Read every other hero's pack. */
export const readPartyPacks = () => api.partyPacks().then((r) => r.packs);

/** One move, asked of the server: the error it gave, or null. */
export async function moveInParty(from: string, to: string, thing: PartyThing): Promise<string | null> {
  try {
    await api.partyMove({ from, to, ...thing });
    return null;
  } catch (err) {
    return (err as Error).message;
  }
}

/** How wide the card is, with its gap from the window (partyBags.css): the room it needs to the window's left. */
const CARD_ROOM = 330;
/** A square of a box, in CSS pixels. */
const CELL = 44;

function Box({ pack, busy, onMove, onHover, onTap }: { pack: PartyPack; busy: boolean; onMove(from: string, to: string, thing: PartyThing): void; onHover(hover: { pack: PartyPack; stack: Stack } | null, at?: HTMLElement): void; onTap(pack: PartyPack, stack: Stack): void }) {
  const stacks = toStacks((pack.inventory as unknown as InventoryItem[]).map(toOwned), pack.materials, pack.consumables, pack.charters);
  // A thing dragged out of another hero's box, let go here: it is this hero's now.
  const drop = useDropTarget(
    (thing) => thing.kind === "party" && thing.from !== pack.id,
    (thing) => thing.kind === "party" && onMove(thing.from, pack.id, thing.thing),
  );
  const carry = pack.carry;
  return (
    <section className={`party-box ${busy ? "busy" : ""}`} data-party-drop={pack.id} {...drop} aria-label={`${pack.name}'s pack`}>
      <header className="party-box-head">
        <strong>{pack.name}</strong>
        <span className="muted">
          {label("class", pack.classId)} · level {pack.level}
        </span>
        <span className="spacer" />
        {carry && (
          <span className={`muted ${carry.carried >= carry.limit ? "bad" : ""}`} title="Squares filled in their pack">
            {carry.carried} / {carry.limit}
          </span>
        )}
      </header>
      <div className="party-box-things" style={{ "--cell": `${CELL}px` } as CSSProperties}>
        {stacks.length === 0 && <span className="muted party-empty">Nothing in their pack. Drop something here to give it to {pack.name}.</span>}
        {stacks.map((s) => {
          const thing: Dragged = { kind: "party", from: pack.id, thing: thingOf(s) };
          const color = s.t === "gear" ? RARITY_COLOR[s.item.rarity] : undefined;
          return (
            <span
              key={s.key}
              className="party-thing"
              style={color ? ({ "--tint": color } as CSSProperties) : undefined}
              aria-label={`${stackName(s)}${s.t === "gear" ? "" : ` × ${s.qty}`}`}
              onPointerEnter={(e) => onHover({ pack, stack: s }, e.currentTarget)}
              onPointerLeave={() => onHover(null)}
              onClick={() => onTap(pack, s)}
              {...dragSource(busy ? null : thing, { onLift: () => onHover(null) })}
            >
              {s.t === "gear" ? <Icon name={s.item.icon} color={RARITY_COLOR[s.item.rarity]} size={CELL - 8} /> : <StackIcon stack={s} size={CELL - 10} />}
              {s.t !== "gear" && s.qty > 1 && <span className="party-qty">{s.qty}</span>}
            </span>
          );
        })}
      </div>
    </section>
  );
}

/** The window: a box for each other hero of the party. `packs` null while they are being read. */
export function PartyBags({ packs, busy, note, onMove, onHover, onTap, card, cardFrozen, onClose }: {
  packs: PartyPack[] | null;
  busy: boolean;
  note: string | null;
  onMove(from: string, to: string, thing: PartyThing): void;
  /** What is pointed at, for the bag to make its card. */
  onHover(hover: { pack: PartyPack; stack: Stack } | null): void;
  /** A thing was pressed and let go of: a finger's way to its card, having no hover. */
  onTap(pack: PartyPack, stack: Stack): void;
  /** The card of what is pointed at (the bag's own), shown outside the window's left edge, level with the thing. */
  card: ReactNode;
  /** The card is being kept up by Alt (altFreeze.ts): it can be scrolled. */
  cardFrozen?: boolean;
  onClose(): void;
}) {
  const win = useRef<HTMLDivElement>(null);
  const touch = useMedia(TOUCH_QUERY);
  /** How far down the window the thing pointed at is, in its own pixels: the card lines up with it. */
  const [top, setTop] = useState(0);
  /** No room for the card to the window's left on this screen: it lies over the window's top instead. */
  const [inside, setInside] = useState(false);
  const hover = (h: { pack: PartyPack; stack: Stack } | null, at?: HTMLElement) => {
    const box = win.current;
    if (h && at && box) {
      const r = box.getBoundingClientRect();
      const zoom = r.height / (box.offsetHeight || 1) || 1;
      setTop((at.getBoundingClientRect().top - r.top) / zoom);
      setInside(r.left / zoom < CARD_ROOM);
    }
    onHover(h);
  };
  return (
    <div ref={win} className="party-window timber window" role="dialog" aria-label="Your party's packs">
      {card && (
        <aside className={`bag-card panel party-card ${inside ? "inside" : ""} ${frozenClass(!!cardFrozen)}`} onWheel={keepWheel} style={{ "--at": `${top}px` } as CSSProperties}>
          {card}
        </aside>
      )}
      <span className="win-plate">Party</span>
      <BrassCorners />
      <button className="bag-close hud-btn" aria-label="Close the party's packs" title="Close" onClick={onClose}>×</button>
      <p className="muted party-how">{touch ? "Tap a thing in your pack, then a hero's box, to give it. Tap a thing here for its card, or hold it to drag it." : "Drag things between your bag and these packs, or from one of them to another."}</p>
      {note && <p className="party-note bad" role="status">{note}</p>}
      <div className="party-boxes">
        {packs === null ? <p className="muted">Looking in their packs…</p> : packs.map((p) => <Box key={p.id} pack={p} busy={busy} onMove={onMove} onHover={hover} onTap={onTap} />)}
      </div>
    </div>
  );
}
