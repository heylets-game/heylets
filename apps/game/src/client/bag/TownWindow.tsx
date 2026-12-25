// The town chest, open beside the bag: a general tab is a grid like any chest's; the materials and the charters are laid out
// their own way, one place to a kind.

import { type CSSProperties, type ReactNode } from "react";
import { CHEST_COLS, STACK_MAX, modName, RESOURCE_KINDS, charterKey, charterOfItem } from "@heylets/world";
import { Icon } from "../items";
import { label } from "../labels";
import { ThingIcon, resourceIcon } from "../thingIcons";
import { CHARTER_ICON } from "../zone/actionIcons";
import { BrassCorners } from "../ui/BrassCorners";
import { type OpenTown } from "./open";
import { type Splittable, CHEST_KEYS } from "./things";
import { PackGrid } from "./PackGrid";
import { type BagContents } from "./useContents";
import { type InHand } from "./useInHand";

/** The charters tab's shelves: what a stone that carries so many is called. */
const CHARTER_SHELVES = ["Blank", "Faded", "Fine", "Sealed"];

export function TownWindow({ town, bag, hand, u, touch, onDrop, onSplit }: {
  town: OpenTown;
  bag: BagContents;
  hand: InHand;
  /** A square, in CSS pixels. */
  u: number;
  /** A finger is what points here: the words say tap and hold. */
  touch: boolean;
  /** Set what is in hand down on a tab with no squares. */
  onDrop(): void;
  /** Ask how much of a stack to take back out. */
  onSplit(s: Splittable, at: { x: number; y: number }): void;
}) {
  const { tab, kept, stacks, chestStacks, chestLayout, chestRows, chestUsed, chestTotal, rules: { inProblem }, moveOut, putAll, tidy } = bag;
  const { held, setHover, press, lift, targetIn, gridHandlers, putBack } = hand;
  /** A place in a tab of the town chest that is laid out its own way: one kind of thing, and how many of it the crew keeps. */
  const townPlace = (key: string, name: string, icon: ReactNode, total: number) => {
    const s = (chestStacks.find((o) => o.key === key) ?? null) as Splittable | null;
    return (
      <button
        key={key}
        className={`town-place ${s ? "" : "none"} ${s && held?.from === "chest" && held.stack.key === key ? "lifted" : ""}`}
        aria-label={`${name}, ${total}`}
        onPointerEnter={() => !held && s && setHover({ zone: "chest", key })}
        onPointerLeave={() => setHover(null)}
        onPointerDown={(e) => {
          if (!held && s && e.button === 0 && !e.shiftKey) press.current = { stack: s, from: "chest", x: e.clientX, y: e.clientY, dragging: false };
        }}
        onClick={(e) => {
          if (held || !s) return; // The tab takes what is in hand.
          e.stopPropagation();
          if (e.shiftKey) moveOut(s);
          else lift(s, "chest", e);
        }}
        onContextMenu={(e) => {
          if (held || !s) return;
          e.preventDefault();
          e.stopPropagation();
          onSplit(s, { x: e.clientX, y: e.clientY });
        }}
      >
        <span className="town-place-icon">{icon}</span>
        <span className="town-place-name">{name}</span>
        <strong className="town-place-qty">{total}</strong>
      </button>
    );
  };

  return (
    <div className={`bag chest-window town-window panel window timber ${held ? "holding" : ""}`} role="dialog" aria-label="The town chest" style={{ "--u": `${u}px` } as CSSProperties} onContextMenu={putBack}>
      <span className="win-plate">Town Chest</span>
      <BrassCorners />
      <button className="bag-close hud-btn" aria-label="Close the town chest" title="Close (Esc)" onClick={town.onClose}>×</button>
      {town.bar}
      {/* Not read yet (the Harbor reads it ahead, so this is rare): the bare squares, which fill as it comes. */}
      {!tab ? <div className="pack-wrap"><div className="pack-grid-2" style={{ height: 8 * u }} aria-hidden /></div> : tab.kind === "general" ? (
        <div className="pack-wrap">
          <PackGrid
            zone="chest"
            name={`In ${tab.name}`}
            u={u}
            rows={chestLayout.rows}
            baseRows={chestRows}
            stacks={chestStacks}
            spots={chestLayout.spots}
            held={held}
            target={targetIn("chest")}
            {...gridHandlers("chest")}
            // Shift-click: straight out into the pack.
            onQuick={(s) => moveOut(s)}
            onSplit={onSplit}
            splitCharters
          />
        </div>
      ) : (
        // A tab laid out its own way: what is in hand goes in wherever on it it is set down.
        <div className={`town-ledger ${tab.kind} ${held?.from === "pack" ? (inProblem(held.stack) ? "refuses" : "takes") : ""}`} data-town-drop role="group" aria-label={`In ${tab.name}`} onClick={() => held && onDrop()}>
          {tab.kind === "materials" ? (
            <div className="town-places">
              {RESOURCE_KINDS.map((k) => townPlace(`mat:${k}:0`, label("resource", k), <ThingIcon icon={resourceIcon(k)} size={Math.round(u * 0.9)} />, kept[k] ?? 0))}
            </div>
          ) : (
            CHARTER_SHELVES.map((shelf, n) => {
              const here = Object.entries(kept).flatMap(([k, qty]) => {
                const stone = qty > 0 ? charterOfItem(k) : null;
                return stone && stone.length === n ? [{ stone, qty }] : [];
              }).sort((a, b) => charterKey(a.stone).localeCompare(charterKey(b.stone)));
              return (
                <section key={shelf} className="town-shelf">
                  <h3>{shelf} <span className="muted">· {n === 0 ? "says nothing" : n === 1 ? "says one thing" : `says ${n} things`}</span></h3>
                  <div className="town-places">
                    {here.length === 0
                      ? <span className="muted town-none">None kept.</span>
                      : here.map((h) => townPlace(`stone:${charterKey(h.stone)}:0`, h.stone.length ? h.stone.map((id) => modName(id)).join(", ") : "Blank", <Icon name={CHARTER_ICON(n).name} color={CHARTER_ICON(n).color} size={Math.round(u * 0.9)} />, h.qty))}
                  </div>
                </section>
              );
            })
          )}
        </div>
      )}

      <footer className="bag-foot">
        {tab?.kind === "general" ? (
          <>
            <span
              className={`carry ${chestUsed > chestTotal ? "bad" : chestUsed === chestTotal ? "warn" : "muted"}`}
              title={`${CHEST_COLS} × ${chestRows} squares. Each thing takes its own footprint; a stack of up to ${STACK_MAX} of a material or of charters takes one. Whatever one of the crew puts in, any of you may take out.`}
            >
              {chestUsed} / {chestTotal}{chestUsed > chestTotal ? " · over" : ""}
            </span>
            <span className="muted chest-keys">{touch ? CHEST_KEYS.touch : CHEST_KEYS.mouse}</span>
            <span className="spacer" />
            <button className="small" title="Pack everything tight, biggest first" onClick={() => tidy("chest")}>Tidy</button>
          </>
        ) : tab ? (
          <>
            <span className="muted chest-keys">Drop {tab.kind === "materials" ? "materials" : "charters"} anywhere here · {touch ? "hold one to take part of it" : "shift-click takes a stack out · right-click takes part"}</span>
            <span className="spacer" />
            <button
              className="small"
              disabled={!stacks.some((s) => s.t === (tab.kind === "materials" ? "mat" : "stone"))}
              title={tab.kind === "materials" ? "Every material in your pack, into the chest" : "Every charter in your pack, into the chest"}
              onClick={() => putAll(tab.kind === "materials" ? "mat" : "stone")}
            >
              Put in all you carry
            </button>
          </>
        ) : <span className="spacer" />}
      </footer>
    </div>
  );
}
