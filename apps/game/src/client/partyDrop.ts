// Something out of the sea bag held over the view, that could be handed to another hero of the party: the bag says so
// here (InventoryScreen.tsx), and whatever stands for those heroes on screen (their cards or portraits, CrewRoster.tsx)
// lights up as somewhere to let go of it. Such a place marks itself `data-party-drop` with the hero's id, as their box
// in the party window does (PartyBags.tsx), and the bag does the rest: the move itself is always asked of the server
// (server/partybags.ts), whose word is final.

import { addedSlots, charterItem, itemCells } from "@heylets/world";
import type { PartyPack } from "../server/partybags";
import type { Stack } from "./ui/Slots";

export interface PartyCarry {
  /** Each hero it could go to, by id: null where they can take it, or a word or two on why not. */
  to: ReadonlyMap<string, string | null>;
  /** The bag's window, where the heroes' cards have to be brought out from under it; null to leave them where they are. */
  clearOf: HTMLElement | null;
}

/** Why a hero cannot take a thing out of the bag, as far as is known here, in a word or two; null when they can. */
export function giveProblem(stack: Stack, pack: PartyPack, { worn = false, fighting = false }: { worn?: boolean; fighting?: boolean } = {}): string | null {
  if (fighting) return "In a fight";
  if (worn) return "Take it off first";
  if (!pack.carry) return null;
  const has = stack.t === "gear" ? 0
    : stack.t === "mat" ? pack.materials[stack.kind] ?? 0
    : stack.t === "use" ? pack.consumables[stack.kind] ?? 0
    : pack.charters.find((h) => charterItem(h.stone) === charterItem(stack.stone))?.qty ?? 0;
  const cells = stack.t === "gear" ? itemCells(stack.item) : addedSlots(has, stack.qty);
  return pack.carry.carried + cells > pack.carry.limit ? "No room" : null;
}

interface Box { left: number; top: number; right: number; bottom: number }

/** The gap left between the cards and the bag. */
const GAP = 12;

/**
 * Where the heroes' cards go while something is carried, so that they can be reached: null to stay where they are
 * (the bag is not over them); beside the bag, to its left, where there is room; or else in a row along its top edge,
 * over its buttons, which are not needed with a thing in hand. All in the same pixels.
 */
export function clearPlace(cards: Box, bag: Box): { left: number; top: number; width: number; row: boolean } | null {
  const width = cards.right - cards.left;
  if (cards.right <= bag.left || cards.left >= bag.right || cards.bottom <= bag.top || cards.top >= bag.bottom) return null;
  if (bag.left >= width + GAP * 2) return { left: bag.left - GAP - width, top: cards.top, width, row: false };
  return { left: bag.left, top: bag.top, width: bag.right - bag.left, row: true };
}

let carried: PartyCarry | null = null;
const listeners = new Set<() => void>();

export const partyCarry = {
  get: () => carried,
  set(next: PartyCarry | null) {
    if (next === carried) return;
    carried = next;
    for (const fn of listeners) fn();
  },
  /** Calls `fn` whenever what is carried changes; returns the way to stop. */
  subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => void listeners.delete(fn);
  },
};
