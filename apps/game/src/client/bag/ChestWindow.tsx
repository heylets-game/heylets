// A chest of the hut, open beside the bag: its grid, and the decorations kept in it.

import { useEffect, useState, type CSSProperties } from "react";
import { CHEST_COLS, STACK_MAX } from "@heylets/world";
import { ThingIcon, furnishingIcon } from "../thingIcons";
import { BrassCorners } from "../ui/BrassCorners";
import { type OpenChest } from "./open";
import { type Splittable, CHEST_KEYS } from "./things";
import { PackGrid } from "./PackGrid";
import { type BagContents } from "./useContents";
import { type InHand } from "./useInHand";

export function ChestWindow({ chest, bag, hand, u, touch, onSplit }: {
  chest: OpenChest;
  bag: BagContents;
  hand: InHand;
  /** A square, in CSS pixels. */
  u: number;
  /** A finger is what points here: the words say tap and hold. */
  touch: boolean;
  /** Ask how much of a stack to take back out. */
  onSplit(s: Splittable, at: { x: number; y: number }): void;
}) {
  const { box } = chest;
  const { own, chestStacks, chestLayout, chestRows, chestUsed, chestTotal, chestFree, inside, looseDecor, moveOut, tidy } = bag;
  const { held, targetIn, gridHandlers, putBack } = hand;
  /** The decoration in the chest that was last clicked, for its buttons under the grid. */
  const [pickedDecor, setPickedDecor] = useState<number | null>(null);
  const [addPiece, setAddPiece] = useState("");
  // A decoration that has left the chest has no buttons to show.
  useEffect(() => {
    if (pickedDecor !== null && !inside.some((f) => f.id === pickedDecor)) setPickedDecor(null);
  }, [pickedDecor, inside]);
  const picked = inside.find((f) => f.id === pickedDecor) ?? null;
  return (
    <div className={`bag chest-window panel window timber ${held ? "holding" : ""}`} role="dialog" aria-label={box.label} style={{ "--u": `${u}px` } as CSSProperties} onContextMenu={putBack}>
      <span className="win-plate">{box.label}</span>
      <BrassCorners />
      <button className="bag-close hud-btn" aria-label={`Close the ${box.label}`} title="Close (Esc)" onClick={chest.onClose}>×</button>
      {!own ? <p className="muted chest-wait">Counting…</p> : (
        <div className="pack-wrap">
          <PackGrid
            zone="chest"
            name={`In the ${box.label}`}
            u={u}
            rows={chestLayout.rows}
            baseRows={chestRows}
            stacks={chestStacks}
            decor={inside}
            spots={chestLayout.spots}
            held={held}
            target={targetIn("chest")}
            {...gridHandlers("chest")}
            // Shift-click: straight out into the pack. The server says why not, if the pack has no room.
            onQuick={(s) => moveOut(s)}
            onSplit={onSplit}
            onDecor={(id) => setPickedDecor((was) => (was === id ? null : id))}
            pickedDecor={pickedDecor}
          />
        </div>
      )}

      {(picked || looseDecor.length > 0) && (
        <div className="chest-decor">
          {picked && (
            <div className="hut-box-row">
              <span className="with-icon"><ThingIcon icon={furnishingIcon(picked.defId)} size={27} />{picked.label}</span>
              <button className="small" onClick={() => chest.carry(picked.id)}>Set out</button>
              <button className="small" onClick={() => chest.send({ type: "pick_up", id: picked.id })}>To storage</button>
            </div>
          )}
          {looseDecor.length > 0 && (
            <div className="row">
              <select value={addPiece} onChange={(e) => setAddPiece(e.target.value)} aria-label="Decoration to put in">
                <option value="">A decoration from storage…</option>
                {looseDecor.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
              </select>
              <button className="small" disabled={!addPiece || chestFree < 1} onClick={() => (chest.send({ type: "put_in", id: Number(addPiece), into: box.id }), setAddPiece(""))}>Put in</button>
            </div>
          )}
        </div>
      )}

      <footer className="bag-foot">
        <span
          className={`carry ${chestUsed > chestTotal ? "bad" : chestUsed === chestTotal ? "warn" : "muted"}`}
          title={`${CHEST_COLS} × ${chestRows} squares. Each thing takes its own footprint; a stack of up to ${STACK_MAX} of a material takes one, and so does a decoration. What is kept in here is used for crafting and building at home.`}
        >
          {chestUsed} / {chestTotal}{chestUsed > chestTotal ? " · over" : ""}
        </span>
        <span className="muted chest-keys">{touch ? CHEST_KEYS.touch : CHEST_KEYS.mouse}</span>
        <span className="spacer" />
        <button className="small" title="Pack everything tight, biggest first" onClick={() => tidy("chest")}>Tidy</button>
      </footer>
    </div>
  );
}
