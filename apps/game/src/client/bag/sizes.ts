// How big the bag's squares are drawn, and how it and a window open beside it share the screen: the sums alone, from the
// size of the view and what is open.

import { CHEST_COLS, TRADE_ROWS, PACK_COLS, PACK_ROWS, TOWN_TAB_CELLS } from "@heylets/world";

/** A square of the pack's grid, in CSS pixels (slots.css reads it as --u). */
export const U = 51;
/** How wide the bag is, and the gap kept between it and a chest (the camera's buttons stand in it): as slots.css. */
const BAG_W = U * PACK_COLS + 46;
const CHEST_GAP = 104;

/** How many squares tall what is worn is. */
export const DOLL_ROWS = 8.3;

/**
 * How much room a narrow screen (a phone) leaves round the pack, in CSS pixels: the overlay's padding, the bag's
 * border and padding, and the pack's frame (slots.css). The bag's squares shrink until twelve of them fit across what
 * is left.
 */
const NARROW_SIDES = 2 * 6 + 2 * 3 + 2 * 6 + 2 * 4;
/** A screen no taller than this is short (slots.css says the same): the bag fills its height and scrolls. */
export const SHORT_H = 520;
/** What a short screen's bag needs above what is worn, in CSS pixels: the overlay's padding, the bag's, and its top row. */
const SHORT_CHROME = 34 + 10 + 18 + 10 + 44 + 10;
/**
 * On a short screen wide enough for it the bag lies open: what is worn on the left, the pack beside it, both in sight
 * with nothing to scroll (slots.css `.wide`). What it needs across besides its two lots of twelve squares, and down
 * besides what is worn.
 */
const WIDE_CHROME = { x: 72, y: 34 + 10 + 28 + 46 + 18 };
/** The smallest a square of the bag is drawn, however narrow the screen. */
const MIN_U = 20;

/**
 * A window open beside the bag (a chest, the town chest, a trade, the party's packs) stands to its left where the view
 * has room for both. Where it has not (a phone, held either way), the two are laid out as a pair that fills the screen:
 * one over the other, or side by side, whichever lets the squares be drawn bigger. Paired, the bag is only its pack:
 * what is worn is left out unless there is height for it. slots.css (`.paired`) counts the same pixels.
 */
const PAIR_BELOW = 44 + BAG_W + 16 + 30 * CHEST_COLS + 46;
/** Of a pair, in CSS pixels: the overlay's padding across and down (less down on a short screen), and the gap between the two. */
const PAIR_PAD = { x: 12, y: 42, shortY: 16 };
const PAIR_GAP = 10;
/** A paired window's edge, padding and grid frame, across; and all the bag needs down the screen besides its squares. */
const PAIR_SIDES = 26;
const PAIR_BAG_CHROME = 80;
/** What each window beside the bag needs down the screen besides its squares, and how many rows of squares it should show. */
const PAIR_SIDE = {
  trade: { chrome: 172, rows: 0 },
  chest: { chrome: 84, rows: 0 },
  town: { chrome: 136, rows: TOWN_TAB_CELLS / CHEST_COLS },
  party: { chrome: 90, rows: 5 },
};
/** Paired, their side of a trade is drawn only this deep until they lay down more. */
export const PAIR_THEIR_ROWS = 3;

/** How a pair is laid out on a view: side by side or not, how big its squares are (`u`, and the bag's own), and whether what is worn fits too. */
function pairLayout(viewW: number, viewH: number, side: { chrome: number; rows: number }): { abreast: boolean; u: number; bagU: number; doll: boolean } {
  const h = viewH - (viewH <= SHORT_H ? PAIR_PAD.shortY : PAIR_PAD.y);
  const w = viewW - PAIR_PAD.x;
  const acrossU = ((w - PAIR_GAP) / 2 - PAIR_SIDES) / PACK_COLS;
  const besideU = Math.min(acrossU, (h - side.chrome) / side.rows);
  const stackedU = Math.min((w - PAIR_SIDES) / PACK_COLS, (h - PAIR_GAP - side.chrome - PAIR_BAG_CHROME) / (side.rows + PACK_ROWS));
  const abreast = acrossU >= MIN_U && besideU > stackedU;
  const square = (px: number) => Math.max(MIN_U, Math.min(U, Math.floor(px)));
  const u = square(abreast ? besideU : stackedU);
  if (!abreast) return { abreast, u, bagU: u, doll: false };
  // Side by side the bag has a height of its own to fill: with what is worn over the pack, if that leaves the squares as big as the other window's.
  const bagRoom = h - PAIR_BAG_CHROME;
  const withDoll = (bagRoom - 28) / (DOLL_ROWS + PACK_ROWS);
  const doll = withDoll >= u;
  return { abreast, u, bagU: square(Math.min(acrossU, doll ? withDoll : bagRoom / PACK_ROWS)), doll };
}

/** The window open beside the bag: a chest has as many rows as it holds, the others always the same. */
export type Beside = { kind: "chest"; rows: number } | { kind: "trade" | "town" | "party" };

export interface BagLayout {
  /** The two are laid out as a pair, for want of room for one beside the other (pairLayout). */
  pair: ReturnType<typeof pairLayout> | null;
  /** On a short screen, the bag lies open: what is worn on the left, the pack beside it. */
  wide: boolean;
  /** The bag's own squares, and those of the window beside it. */
  bagU: number;
  sideU: number;
}

/** `open`: whether the bag may lie open (`wide`) on a short screen, covering the most of what is behind it. */
export function bagLayout(view: { w: number; h: number }, beside: Beside | null, { open }: { open: boolean }): BagLayout {
  const short = view.h <= SHORT_H;
  const need = !beside ? null
    : beside.kind === "trade" ? { ...PAIR_SIDE.trade, rows: PAIR_THEIR_ROWS + TRADE_ROWS }
    : beside.kind === "chest" ? { ...PAIR_SIDE.chest, rows: beside.rows }
    : PAIR_SIDE[beside.kind];
  const pair = need && (view.w < PAIR_BELOW || short) ? pairLayout(view.w, view.h, need) : null;
  // The bag's squares alone: full size, or on a phone as big as still lets the pack's twelve fit across the screen.
  // On a short screen (a phone on its side, slots.css) they shrink too, until what is worn fits in the height
  // with the bag's top row above it; the pack is scrolled to under it.
  const alone = Math.max(MIN_U, Math.min(U, Math.floor((view.w - NARROW_SIDES) / PACK_COLS), short ? Math.floor((view.h - SHORT_CHROME) / DOLL_ROWS) : U));
  const wideRoom = Math.floor(Math.min((view.w - WIDE_CHROME.x) / (2 * PACK_COLS), (view.h - WIDE_CHROME.y) / DOLL_ROWS));
  const wide = !pair && open && short && wideRoom >= MIN_U;
  const bagU = pair?.bagU ?? (wide ? Math.min(U, wideRoom) : alone);
  // A chest's squares: the pack's size where the view is wide enough for both, smaller where it is not.
  const wideU = Math.min(bagU, Math.max(30, Math.min(U, Math.floor((view.w - 44 - BAG_W - CHEST_GAP - 16 - 46) / CHEST_COLS))));
  // The trade table is two grids tall, so its squares also shrink to the height there is above the bottom bar.
  const sideU = pair ? pair.u : beside?.kind === "trade" ? Math.max(28, Math.min(wideU, Math.floor((view.h - 188 - 290) / (TRADE_ROWS * 2)))) : wideU;
  return { pair, wide, bagU, sideU };
}
