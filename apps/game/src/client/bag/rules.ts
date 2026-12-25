// What may go between the pack and the window open beside it, and why not. Each window has rules of its own: a chest
// takes gear and materials while it has squares for them, a tab of the town chest takes its own sort, and a trade's table
// takes what fits on it and gives it all back.

import { addedSlots, carryProblem, itemCells, gearPutProblem, stackPutProblem } from "@heylets/world";
import { type Stack } from "../ui/Slots";
import { countKey } from "./things";

/** Said when a potion or a flask is sent toward a chest or the trade table. */
export const STAYS_IN_PACK = "Potions, flasks and bombs stay in your pack: they cannot be stowed or traded yet.";
export const CHARTERS_STAY = "Charters are not stowed at home or traded hand to hand: the town chest, in the square, takes them, and the whole crew shares it.";

/** What a button that sends a thing across says: into the window, back out of it, and taking part of a stack out. */
export const SIDE_VERBS = {
  chest: { in: "Stow", out: "Take out", part: "Take" },
  town: { in: "Put in", out: "Take out", part: "Take" },
  trade: { in: "Offer", out: "Take back", part: "Take back" },
};

interface Room {
  /** Which window is open beside the pack ("chest" when none is). */
  side: keyof typeof SIDE_VERBS;
  /** Which sort of tab of the town chest, once it has been read. */
  tab: Parameters<typeof gearPutProblem>[0] | null;
  /** What the chest is called. */
  name: string;
  /** What is in it by what it is counted under (countKey), the squares taken and those left. */
  kept: Record<string, number>;
  used: number;
  free: number;
  /** The same of the pack, as it is shown (the server's count runs behind while moves are under way), and how many squares it has. */
  packHeld: Record<string, number>;
  packUsed: number;
  limit: number | null;
}

export function bagRules({ side, tab, name, kept, used, free, packHeld, packUsed, limit }: Room) {
  /** What stays in the pack it is in: what there is to drink or throw, always; charters, anywhere but at the town chest. */
  const fixed = (s: Stack) => s.t === "use" || (s.t === "stone" && !tab);
  /** Whether a thing (or `n` of a stack) fits in the chest by the count of its squares. */
  const fitsIn = (s: Stack, n = s.t === "gear" ? 1 : s.qty) => !fixed(s) && (s.t === "gear" ? itemCells(s.item) : addedSlots(kept[countKey(s)] ?? 0, n)) <= free;
  /** Why a thing (or `n` of a stack) cannot go into what is open beside the pack, or null. The town chest's tabs each take their own. */
  const inProblem = (s: Stack, n = s.t === "gear" ? 1 : s.qty): string | null =>
    fixed(s) ? (s.t === "stone" ? CHARTERS_STAY : STAYS_IN_PACK)
    : tab ? (s.t === "gear" ? gearPutProblem(tab, used, itemCells(s.item)) : stackPutProblem(tab, used, kept, countKey(s), n))
    : fitsIn(s, n) ? null
    : side === "trade" ? "That is more than fits on the table."
    : `The ${name} is too full for that.`;
  /** Why a thing cannot come out into the pack, or null. */
  const outProblem = (s: Stack, n = s.t === "gear" ? 1 : s.qty) => (side === "trade" || fixed(s) ? null : limit !== null ? carryProblem({ carried: packUsed, limit }, s.t === "gear" ? itemCells(s.item) : addedSlots(packHeld[countKey(s)] ?? 0, n)) : null);
  return { fixed, fitsIn, inProblem, outProblem };
}
