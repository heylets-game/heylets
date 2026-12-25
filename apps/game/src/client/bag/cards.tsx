// The cards of what lies in the bag: a charter, a potion or a flask, a material (gear has its own, ItemDetail), and the
// sheet a finger opens one on.

import { type ReactNode } from "react";
import { STACK_MAX, STALL_BUYS, GEM_PRICE, THROWABLES, type ResourceKind, type Throwable, modEffect, modName, modSide, charterName, type Charter } from "@heylets/world";
import { TOUCH_QUERY, useMedia } from "../useMedia";
import { Icon } from "../items";
import { label } from "../labels";
import { ThingIcon, resourceIcon } from "../thingIcons";
import { ITEM_ICON, CHARTER_ICON } from "../zone/actionIcons";

/**
 * A thing's card, opened by a finger: over the whole screen until its X is tapped, with a button for each thing that can
 * be done with it. One that cannot be done just now says why under the buttons, as a finger has no tooltips.
 */
export function CardSheet({ label, acts, onClose, children }: { label: string; acts: { verb: string; why?: string | null; run(): void }[]; onClose(): void; children: ReactNode }) {
  const whys = [...new Set(acts.flatMap((a) => (a.why ? [a.why] : [])))];
  return (
    <aside className="bag-card bag-sheet timber" role="dialog" aria-label={label}>
      <button className="bag-sheet-close hud-btn" aria-label="Close" onClick={onClose}>×</button>
      <div className="bag-sheet-body">{children}</div>
      {acts.length > 0 && (
        <div className="bag-sheet-foot">
          {whys.map((w) => <p key={w} className="muted">{w}</p>)}
          {acts.map((a, i) => (
            <button key={a.verb} className={i === acts.length - 1 ? "primary" : ""} disabled={!!a.why} onClick={() => (onClose(), a.run())}>{a.verb}</button>
          ))}
        </div>
      )}
    </aside>
  );
}

/** What a charter carries, how many there are, and what it is for. */
export function CharterDetail({ stone, total, how, inChest = false, who }: { stone: Charter; total: number; how?: string; inChest?: boolean; /** Another hero of the party who carries it (PartyBags.tsx). */ who?: string }) {
  const icon = CHARTER_ICON(stone.length);
  return (
    <div className="mat-detail">
      <div className="detail-head">
        <span className="detail-icon" style={{ borderColor: "var(--line)" }}><Icon name={icon.name} color={icon.color} size={54} /></span>
        <div>
          <strong>{charterName(stone)}</strong>
          <div><span className="tag" style={{ marginLeft: 0 }}>for the atlas</span></div>
        </div>
      </div>
      {stone.length === 0 ? (
        <p className="muted">It says nothing: it opens a place and changes nothing about it.</p>
      ) : (
        <ul className="stone-carries">
          {stone.map((id) => (
            <li key={id}>
              <strong>{modName(id)}</strong> <span className="muted">· {modSide(id)}</span>
              <br />
              <span className="muted">{modEffect(id).blurb}</span>
            </li>
          ))}
        </ul>
      )}
      <p>{inChest ? "The crew keeps" : who ? `${who} carries` : "You carry"} <strong>{total}</strong>{inChest ? " here" : ""}. Put one into a place's slot on the atlas, opened aboard the ship at the pier, to set out for it: it is spent, and what it says is added to the place. Charters are drawn up and worked at Charter & Trade in the Harbor.</p>
      {how && <p className="muted">{how}</p>}
    </div>
  );
}

/** What a potion, a flask or a bomb does, how many there are, and how it is used from here. */
export function ConsumableDetail({ kind, total, how, who }: { kind: Throwable; total: number; how: string; /** Another hero of the party who carries it. */ who?: string }) {
  const def = THROWABLES[kind];
  return (
    <div className="mat-detail">
      <div className="detail-head">
        <span className="detail-icon" style={{ borderColor: "var(--line)" }}><Icon name={ITEM_ICON[kind].name} color={ITEM_ICON[kind].color} size={54} /></span>
        <div>
          <strong>{def.name}</strong>
          <div><span className="tag" style={{ marginLeft: 0 }}>{def.drink ? "to drink or throw" : "to throw"}</span></div>
        </div>
      </div>
      <p className="muted">{def.blurb}</p>
      <p>{who ? `${who} carries` : "You carry"} <strong>{total}</strong>. Each one used is gone; the rest stay in {who ? "their" : "your"} pack from map to map.</p>
      <p className="muted">{how}</p>
    </div>
  );
}

/** How a thing in a party member's box is moved, on its card. */
export const PARTY_HOW = {
  mouse: "Drag it onto your bag to take it, or onto another hero to give it to them.",
  touch: "Hold it a moment, then drag it onto your pack to take it, or onto another hero to give it to them.",
};

/** What a material is and where it goes. */
export function MaterialDetail({ kind, total, where = "pack", who }: { kind: ResourceKind; total: number; where?: "pack" | "at-town" | "chest" | "town" | "offer" | "theirs" | "party"; /** Another hero of the party who carries it ("party"). */ who?: string }) {
  const touch = useMedia(TOUCH_QUERY);
  const price = (STALL_BUYS as Partial<Record<ResourceKind, number>>)[kind];
  return (
    <div className="mat-detail">
      <div className="detail-head">
        <span className="detail-icon" style={{ borderColor: "var(--line)" }}><ThingIcon icon={resourceIcon(kind)} size={54} /></span>
        <div>
          <strong>{label("resource", kind)}</strong>
          <div><span className="tag" style={{ marginLeft: 0 }}>material</span></div>
        </div>
      </div>
      {where === "town"
        ? <p>The crew keeps <strong>{total}</strong> in the town chest. Whatever one of you puts in, any of you may take out.</p>
        : <p>{where === "chest" ? "Kept in here:" : where === "offer" ? "You offer" : where === "theirs" ? "Offered to you:" : where === "party" ? `${who ?? "They"} carries` : "You carry"} <strong>{total}</strong>, {Math.ceil(total / STACK_MAX)} square{total > STACK_MAX ? "s" : ""} of up to {STACK_MAX}.</p>}
      <p className="muted">Spent from your pack on crafting, building, crew projects and the workshops. Inside your own hut, what is in its chests counts too.</p>
      {where === "chest" || where === "offer" || where === "town"
        ? <p className="muted">{touch ? "Take" : "Shift-click to take"} {where === "town" ? "a" : "the"} stack {where === "offer" ? "back" : "out"}{touch ? " from here, or split it to take part." : ", or right-click to take part of it."}</p>
        : where === "at-town" ? <p className="muted">{touch ? "Drag it into the town chest, or put it in from here; split it to put in part." : "Drag it into the town chest, or shift-click it; right-click to put in part of it."}</p>
        : where === "party" ? <p className="muted">{touch ? PARTY_HOW.touch : PARTY_HOW.mouse}</p>
        : where === "pack" && <p className="muted">Stow it in a chest in your hut to free the square, or hand it to a crewmate in a trade.</p>}
      {price && <p className="muted">The market stall buys it for {price}g each.</p>}
      {kind === "gem" && <p className="muted">Charter & Trade buys them for {GEM_PRICE}g each. Sealing a charter there takes gems, and so does annotating one with a boon.</p>}
    </div>
  );
}
