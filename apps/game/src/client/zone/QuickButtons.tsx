// What can be done right where the hero stands, as buttons: over the rack out of a fight, over the turn bar in one.

import type { ReactNode } from "react";
import { costName } from "./barEntries";
import { chestGuarded, chestName, type Beside } from "./beside";
import { type HexPos } from "@heylets/core";
import { ITEM_AP, FORCE_DC, type Unit, type ZoneView as ZoneViewState } from "@heylets/world";
import { type ZoneSend } from "../useZone";

interface Props {
  state: ZoneViewState;
  act: Unit;
  beside: Beside;
  fighting: boolean;
  myTurn: boolean;
  canPay(cost: number): boolean;
  /** Do one of the small things done to what is beside you. */
  reachFor(action: ZoneSend, cost: number, toward: HexPos | null): void;
  /** What of the hero's would break at the crate beside them, if anything reaches it. */
  crate: { name: string; cost: number; run(): void } | null;
  onLeave(): void;
  /** Set before the rest. */
  first?: ReactNode;
}

export function QuickButtons({ state, act, beside, fighting, myTurn, canPay, reachFor, crate, onLeave, first }: Props) {
  const { torch, door, chest, crate: box, glow, atMouth } = beside;
  const keys = state.keys ?? 0;
  return (
    <>
      {first}
      {torch && (!fighting || myTurn) && (
        <button className="small" disabled={!canPay(ITEM_AP.pickup)} title={fighting ? costName(ITEM_AP.pickup) : undefined} onClick={() => reachFor({ type: "pickup", unit: act.id, at: torch }, ITEM_AP.pickup, torch)}>
          {act.torch ? "Stow the torch" : "Pick up the torch"}
        </button>
      )}
      {door && (!fighting || myTurn) && (
        <button className="small primary" disabled={!canPay(ITEM_AP.unlock)} title={`${fighting ? `${costName(ITEM_AP.unlock)}. ` : ""}${keys > 0 ? "Uses a key off the ring" : `A roll of ${FORCE_DC} or better. Loud: the nearest band within earshot will come.`}`} onClick={() => reachFor({ type: "unlock", unit: act.id, poi: door.id }, ITEM_AP.unlock, door.pos)}>
          {keys > 0 ? "Unlock the door" : "Force the door"}
        </button>
      )}
      {chest && (!fighting || myTurn) && (
        <button className="small primary" disabled={chestGuarded(state, chest) || !canPay(ITEM_AP.open)} title={chestGuarded(state, chest) ? "Its guards still stand over it" : fighting ? costName(ITEM_AP.open) : undefined} onClick={() => reachFor({ type: "open", unit: act.id, poi: chest.id }, ITEM_AP.open, chest.pos)}>
          Open {chestName(chest)}
        </button>
      )}
      {glow && (!fighting || myTurn) && (
        <button className="small" disabled={!canPay(ITEM_AP.forage)} title={fighting ? costName(ITEM_AP.forage) : "Mushrooms for the apothecary. Picked, they stop glowing."} onClick={() => reachFor({ type: "forage", unit: act.id, poi: glow.id }, ITEM_AP.forage, glow.pos)}>
          Pick the mushrooms
        </button>
      )}
      {/* At a cave's mouth, out of a fight, the way up is a button of its own (a map is left from the options menu,
          and fleeing a fight is on the hotbar). */}
      {atMouth && !fighting && !act.down && (
        <button className="small primary" title="Back up to the Harbor. The cave stays as you left it." onClick={onLeave}>Climb out</button>
      )}
      {box && (!fighting || myTurn) && (
        <button className="small" disabled={!crate || !canPay(crate.cost)} title={crate ? `${crate.name}${fighting ? `, for ${costName(crate.cost)}` : ""}: every blow at a crate lands` : "Nothing you have reaches it"} onClick={() => crate?.run()}>
          Break the crate
        </button>
      )}
    </>
  );
}
