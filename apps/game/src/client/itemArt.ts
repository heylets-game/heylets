// Pixel-art item icons, drawn in code in the same style as the character
// sprites in render/sprites.ts: a 16x16 figure in a few flat colours with a
// dark one-pixel outline, shown with nearest-neighbour scaling.
//
// Each icon is keyed by the item's `icon` name. One colour in every icon,
// the "accent", is the item's rarity colour, so a rare helm has a blue plume
// and an epic one a purple plume. Icons for things that have no rarity (pub
// fare, hut furniture) live in thingArt.ts and are merged in below,
// so they go through the same lookup and admin overrides as gear.

import { parseGarbIcon, type GarbPiece } from "@heylets/world";
import { C, spans, type Art, type Pen } from "./artKit";
import { ACTION_ART } from "./actionArt";
import { THING_ART } from "./thingArt";

const SIZE = 16;
/** Canvas is one pixel larger on every side to leave room for the outline. */
export const ART_PIXELS = SIZE + 2;
const OUTLINE = "#1b1830";

const ART: Record<string, Art> = {
  // ---- weapons ----
  broadsword: (p) => {
    p.r(7, 1, 2, 10, C.steel);
    p.r(7, 1, 1, 10, C.shine);
    p.r(7, 0, 1, 1, C.shine);
    p.r(4, 11, 8, 1, C.gold);
    p.r(7, 12, 2, 3, C.bark);
    p.r(7, 15, 2, 1, p.accent);
  },
  cutlass: (p) => {
    // A cutlass: a broad blade curving back to a clipped point, a brass shell and bow round a corded grip.
    spans(p, C.steel, [[0, 4, 5], [1, 4, 6], [2, 5, 7], [3, 5, 7], [4, 6, 8], [5, 6, 8], [6, 6, 8], [7, 6, 8], [8, 7, 8], [9, 7, 8]]);
    for (const [x, y] of [[4, 0], [5, 2], [6, 4], [6, 6], [7, 8]]) p.r(x, y, 1, 1, C.shine);
    p.r(4, 10, 7, 1, C.gold);
    p.r(10, 11, 1, 3, C.gold);
    p.r(7, 11, 2, 3, p.accent);
    p.r(7, 12, 2, 1, p.shade);
    p.r(7, 14, 4, 1, C.gold);
    p.r(7, 15, 2, 1, C.gold);
  },
  dirks: (p) => {
    // A pair of dirks, crossed at the guards: straight blades, a brass cross, ivory grips banded in the accent.
    p.l(3, 1, 8, 6, C.steel);
    p.l(4, 1, 9, 6, C.shine);
    p.l(12, 1, 7, 6, C.steel);
    p.l(11, 1, 6, 6, C.iron);
    p.r(5, 7, 6, 1, C.gold);
    p.l(9, 8, 12, 11, C.bone);
    p.l(6, 8, 3, 11, C.bone);
    p.r(10, 9, 1, 1, p.accent);
    p.r(5, 9, 1, 1, p.accent);
    p.r(12, 12, 1, 1, C.gold);
    p.r(3, 12, 1, 1, C.gold);
  },
  "hammer-drop": (p) => {
    // The Anchor Mace: a grappling iron on a haft, four hooked tines curling out and down from a ringed crown,
    // a collar in the accent, a coil of line round the haft and a wrapped grip.
    p.r(7, 7, 2, 8, C.wood);
    p.r(8, 7, 1, 8, C.bark);
    p.r(7, 11, 2, 3, p.accent);
    p.r(7, 8, 2, 2, "#c9b58a");
    p.r(7, 6, 2, 1, p.accent);
    p.r(7, 3, 2, 3, "#4f535b");
    p.r(7, 0, 2, 1, "#4f535b");
    p.r(6, 1, 4, 2, "#4f535b");
    spans(p, "#4f535b", [[1, 3, 5], [1, 10, 12], [2, 2, 2], [2, 13, 13], [3, 2, 2], [3, 13, 13], [4, 2, 2], [4, 13, 13]]);
    for (const [x, y] of [[2, 5], [13, 5], [3, 4], [12, 4]]) p.r(x, y, 1, 1, C.steel);
    p.r(7, 15, 2, 1, C.iron);
  },
  "wizard-staff": (p) => {
    // The Squall Staff: an ash staff with a rope grip, and a storm glass at its head, a brass cage round a dark
    // squall with lightning through it.
    p.r(7, 7, 2, 8, C.wood);
    p.r(8, 7, 1, 8, C.bark);
    p.r(7, 10, 2, 2, p.accent);
    p.r(7, 15, 2, 1, C.gold);
    p.r(6, 0, 4, 1, C.gold);
    p.r(5, 1, 6, 1, C.gold);
    p.r(5, 2, 1, 4, C.gold);
    p.r(10, 2, 1, 4, C.gold);
    p.r(6, 2, 4, 4, "#4c5563");
    p.r(6, 3, 2, 2, "#6f7a8a");
    for (const [x, y] of [[8, 2], [7, 3], [8, 4], [7, 5]]) p.r(x, y, 1, 1, "#e8f8ff");
    p.r(5, 6, 6, 1, C.gold);
  },
  "scroll-unfurled": (p) => {
    // A closed tome.
    p.r(3, 2, 10, 12, p.accent);
    p.r(3, 2, 2, 12, p.shade);
    p.r(5, 13, 8, 1, C.paper);
    p.r(7, 5, 4, 4, C.gold);
    p.r(8, 6, 2, 2, p.shade);
    p.r(12, 7, 1, 2, C.gold);
  },
  gutting_knives: (p) => {
    p.l(3, 1, 8, 6, C.steel);
    p.l(4, 1, 9, 6, C.shine);
    p.l(12, 1, 7, 6, C.steel);
    p.l(11, 1, 6, 6, C.iron);
    p.r(5, 7, 6, 1, C.gold);
    p.l(9, 8, 12, 11, C.bark);
    p.l(6, 8, 3, 11, C.bark);
    p.r(12, 12, 1, 1, p.accent);
    p.r(3, 12, 1, 1, p.accent);
  },
  crossbow: (p) => {
    // A short bow with an arrow nocked.
    spans(p, C.wood, [[1, 9, 10], [2, 11, 11], [3, 12, 12], [12, 12, 12], [13, 11, 11], [14, 9, 10]]);
    p.r(12, 4, 2, 8, C.wood);
    p.r(13, 6, 1, 4, p.accent);
    p.r(8, 2, 1, 12, C.paper);
    p.r(2, 7, 11, 1, C.bark);
    spans(p, C.steel, [[6, 2, 2], [7, 1, 2], [8, 2, 2]]);
    p.r(9, 6, 2, 1, p.accent);
    p.r(9, 8, 2, 1, p.accent);
  },

  pistol: (p) => {
    // A flintlock, side on: a long iron barrel, the lock and hammer, a curved wooden butt.
    p.r(3, 5, 11, 2, C.iron);
    p.r(3, 5, 11, 1, C.steel);
    p.r(13, 4, 2, 4, C.iron);
    p.r(4, 7, 5, 1, C.wood);
    p.r(2, 3, 2, 3, C.steel);
    spans(p, C.wood, [[8, 2, 5], [9, 2, 5], [10, 1, 4], [11, 1, 4], [12, 0, 3]]);
    p.r(7, 8, 1, 2, C.iron);
    p.r(1, 12, 2, 1, p.accent);
  },
  blunderbuss: (p) => {
    // A short, fat gun with a flared brass muzzle and a stock.
    spans(p, C.gold, [[2, 11, 14], [3, 10, 14], [4, 10, 14], [5, 11, 14]]);
    p.r(14, 3, 1, 2, C.dark);
    p.r(4, 3, 7, 3, C.iron);
    p.r(4, 3, 7, 1, C.steel);
    p.r(3, 2, 2, 2, C.steel);
    spans(p, C.wood, [[6, 1, 8], [7, 0, 6], [8, 0, 3], [9, 0, 3], [10, 0, 2]]);
    p.r(7, 6, 1, 2, C.iron);
    p.r(1, 12, 3, 1, p.accent);
  },
  "harpoon-gun": (p) => {
    // A stout iron tube with a barbed harpoon standing out of it, a coil of line at its side.
    p.r(2, 7, 8, 3, C.iron);
    p.r(2, 7, 8, 1, C.steel);
    p.r(9, 8, 6, 1, C.steel);
    spans(p, C.shine, [[7, 14, 14], [8, 15, 15], [9, 14, 14]]);
    p.r(12, 6, 1, 1, C.steel);
    p.r(12, 10, 1, 1, C.steel);
    p.r(4, 10, 2, 4, C.wood);
    p.r(3, 11, 1, 3, C.wood);
    p.r(6, 11, 3, 3, C.paper);
    p.r(7, 12, 1, 1, C.bark);
    p.r(1, 14, 3, 1, p.accent);
  },

  "lantern-helm": (p) => {
    // The Lighthouse Paladin's Lantern Helm: a steel dome with a brass comb and side rivets, a band of brass rope,
    // riveted cheek guards, and a lantern burning on top.
    p.r(6, 0, 4, 1, "#c23b30");
    p.r(5, 1, 6, 1, "#c23b30");
    p.r(5, 2, 6, 1, C.gold);
    p.r(6, 3, 4, 2, "#ffd27a");
    p.r(5, 3, 1, 2, C.gold);
    p.r(10, 3, 1, 2, C.gold);
    p.r(5, 5, 6, 1, C.gold);
    spans(p, "#aeb6c2", [[6, 4, 11], [7, 3, 12], [8, 2, 13], [9, 2, 13], [10, 2, 13]]);
    p.r(4, 6, 3, 1, C.shine);
    p.r(2, 11, 12, 1, C.gold);
    p.r(2, 12, 3, 3, "#aeb6c2");
    p.r(11, 12, 3, 3, "#aeb6c2");
    p.r(5, 12, 6, 1, C.dark);
    p.r(7, 6, 2, 5, C.gold);
    for (let x = 3; x <= 13; x += 2) p.r(x, 11, 1, 1, "#a07a22");
    for (const [x, y] of [[3, 7], [2, 9], [12, 7], [13, 9], [3, 13], [12, 13]]) p.r(x, y, 1, 1, C.gold);
  },
  "knit-cap": (p) => {
    // A knitted cap with a rolled brim and a nub.
    spans(p, "#5b3f2a", [[3, 6, 9], [4, 4, 11], [5, 3, 12], [6, 3, 12], [7, 3, 12]]);
    p.r(7, 1, 1, 1, "#5b3f2a");
    p.r(2, 8, 1, 1, "#7a5a3f");
    p.r(2, 8, 12, 4, "#7a5a3f");
    p.r(2, 8, 12, 1, "#8f6c4d");
    p.r(2, 11, 12, 1, "#4a3220");
    p.r(7, 2, 2, 1, "#7a5a3f");
  },
  "naval-tunic": (p) => {
    spans(p, "#2f4562", [[2, 4, 11], [3, 3, 12], [4, 2, 13], [5, 2, 13], [6, 3, 12], [7, 3, 12], [8, 3, 12], [9, 3, 12], [10, 3, 12], [11, 3, 12]]);
    p.r(5, 2, 1, 4, "#2f4562");
    p.r(2, 2, 3, 1, "#e8edf2");
    p.r(11, 2, 3, 1, "#e8edf2");
    p.r(3, 3, 2, 1, "#e8edf2");
    p.r(11, 3, 2, 1, "#e8edf2");
    for (const y of [4, 6, 8]) p.r(8, y, 1, 1, C.gold);
    p.r(3, 9, 10, 1, C.leather);
    p.r(8, 9, 1, 1, C.gold);
  },
  "deck-boots": (p) => {
    for (const x of [2, 9]) {
      p.r(x, 3, 4, 6, "#7a5230");
      p.r(x, 9, 5, 3, "#7a5230");
      p.r(x, 12, 5, 1, C.bark);
    }
  },

  // ---- armor ----
  "driftwood-staff": (p) => {
    // A crooked staff, roots at the top, a leaf budding.
    p.l(4, 15, 9, 4, C.wood);
    p.l(5, 15, 10, 4, C.bark);
    p.l(9, 4, 7, 1, C.wood);
    p.l(10, 4, 13, 2, C.wood);
    p.l(9, 4, 9, 1, C.bark);
    p.r(12, 1, 2, 2, "#a6d06a");
    p.r(6, 0, 2, 1, p.accent);
  },
  sickle: (p) => {
    // A curved blade on a short handle.
    p.l(3, 14, 7, 10, C.wood);
    p.l(4, 14, 8, 10, C.bark);
    spans(p, C.steel, [[2, 7, 11], [3, 11, 13], [4, 13, 14], [5, 14, 14], [6, 14, 14], [7, 13, 14], [8, 11, 13]]);
    spans(p, C.shine, [[3, 8, 10], [4, 11, 12]]);
    p.r(7, 10, 2, 1, p.accent);
  },
  lute: (p) => {
    // A round body, a long neck, the pegs bent back.
    spans(p, C.leather, [[8, 4, 9], [9, 3, 10], [10, 2, 11], [11, 2, 11], [12, 2, 11], [13, 3, 10], [14, 4, 9]]);
    p.r(6, 11, 2, 2, C.dark);
    p.l(8, 8, 13, 3, C.wood);
    p.l(9, 8, 14, 3, C.bark);
    p.r(13, 1, 2, 2, p.accent);
    p.l(5, 10, 11, 4, C.paper);
  },
  bosuns_pipe: (p) => {
    // A pale pipe on the slant, finger holes along it.
    p.l(2, 14, 13, 3, C.paper);
    p.l(3, 14, 14, 3, C.bone);
    p.l(2, 13, 12, 3, C.paper);
    for (const [x, y] of [[5, 11], [7, 9], [9, 7], [11, 5]]) p.r(x, y, 1, 1, C.dark);
    p.r(12, 2, 2, 2, p.accent);
  },
  squeeze_box: (p) => {
    // A squeeze box side on: a lacquered end board each side, the pleated bellows between, keys down one board,
    // buttons on the other, and a strap over the top.
    const lacquer = "#b8333a";
    for (let x = 4; x <= 11; x++) p.r(x, 5, 1, 7, x % 2 ? "#8f8470" : C.paper);
    p.r(1, 3, 3, 11, lacquer);
    p.r(12, 3, 3, 11, lacquer);
    for (const x of [1, 12]) {
      p.r(x, 3, 3, 1, C.gold);
      p.r(x, 13, 3, 1, C.gold);
    }
    for (const y of [5, 7, 9, 11]) p.r(2, y, 1, 1, C.shine);
    p.r(13, 4, 1, 9, C.bone);
    for (const y of [5, 7, 10]) p.r(13, y, 1, 1, C.dark);
    p.r(3, 2, 10, 1, p.accent);
  },
  orb: (p) => {
    // A glowing sphere on a short haft.
    spans(p, p.accent, [[1, 6, 9], [2, 4, 11], [3, 3, 12], [4, 3, 12], [5, 3, 12], [6, 3, 12], [7, 4, 11], [8, 6, 9]]);
    p.r(5, 3, 2, 2, C.shine);
    p.r(7, 9, 2, 6, C.wood);
    p.r(6, 9, 4, 1, C.gold);
  },
  scepter: (p) => {
    // A gold rod with a jewelled head.
    p.l(4, 15, 10, 6, C.gold);
    p.l(5, 15, 11, 6, "#b8891f");
    spans(p, C.gold, [[1, 10, 13], [2, 9, 14], [3, 9, 14], [4, 10, 13], [5, 11, 12]]);
    p.r(11, 2, 2, 2, p.accent);
    p.r(11, 2, 1, 1, C.shine);
  },
  "foghorn-axe": (p) => {
    // A long haft on the slant and a broad bearded blade.
    p.l(3, 15, 11, 3, C.wood);
    p.l(4, 15, 12, 3, C.bark);
    spans(p, C.steel, [[1, 9, 11], [2, 7, 12], [3, 6, 11], [4, 6, 10], [5, 6, 9], [6, 7, 8]]);
    spans(p, C.shine, [[2, 7, 8], [3, 6, 7]]);
    p.r(10, 1, 2, 1, p.accent);
    p.r(3, 13, 2, 1, p.accent);
  },
  ships_anchor: (p) => {
    // A rusted anchor upside down: the eye at the bottom, a broad shank, and at the top the crown's wide arc
    // with a barbed fluke at each end. A band of the accent round the grip.
    const rust = "#7a4b34";
    p.l(3, 14, 11, 4, rust);
    p.l(4, 14, 12, 4, "#5a3626");
    p.l(3, 13, 11, 3, rust);
    spans(p, C.iron, [[12, 1, 3], [13, 1, 1], [13, 4, 4], [14, 1, 1], [15, 2, 3]]);
    spans(p, rust, [[1, 11, 12], [2, 9, 14], [3, 7, 9], [3, 14, 15], [4, 6, 7], [4, 15, 15]]);
    spans(p, "#5a3626", [[2, 5, 7], [3, 4, 6], [4, 4, 5], [5, 5, 5], [6, 5, 5], [2, 15, 15], [3, 15, 15]]);
    p.r(6, 11, 2, 1, p.accent);
  },
  grimoire: (p) => {
    // A dark book, clasped, with glowing runes on the cover.
    spans(p, C.dark, [[2, 3, 12], [3, 3, 12], [4, 3, 12], [5, 3, 12], [6, 3, 12], [7, 3, 12], [8, 3, 12], [9, 3, 12], [10, 3, 12], [11, 3, 12], [12, 3, 12], [13, 3, 12]]);
    p.r(13, 3, 1, 10, C.paper);
    p.r(3, 2, 1, 12, "#3a2a4a");
    p.r(6, 5, 4, 1, p.accent);
    p.r(7, 6, 2, 3, p.accent);
    p.r(6, 10, 4, 1, p.accent);
    p.r(11, 7, 2, 2, C.gold);
  },
  "undertow-staff": (p) => {
    // The Undertow Staff: a snapped length of black drowned mast, a rusted band and a stub of rigging in the
    // accent, water wound down it, and at its top a whirlpool, bright water frothing round a dark throat.
    p.l(3, 15, 9, 6, "#2c3236");
    p.l(4, 15, 10, 6, "#3d454a");
    p.r(8, 8, 2, 1, "#7a4b34");
    p.r(6, 10, 2, 2, p.accent);
    p.r(4, 12, 1, 1, "#cfc6b0");
    for (const [x, y] of [[10, 6], [9, 7], [8, 9]]) p.r(x, y, 1, 1, "#3f9aa5");
    spans(p, "#1f4d58", [[1, 9, 14], [2, 9, 14], [3, 10, 13], [4, 10, 13], [5, 11, 12]]);
    spans(p, "#3f9aa5", [[1, 10, 13], [2, 10, 13], [3, 11, 12]]);
    p.r(11, 2, 2, 1, "#1f4d58");
    for (const [x, y] of [[9, 0], [11, 0], [13, 0], [14, 1], [10, 1], [12, 2], [11, 3]]) p.r(x, y, 1, 1, "#eaf7f7");
  },
  // ---- signature weapons ----
  "chainshot-flail": (p) => {
    // The Chainshot Flail: a short haft banded in the accent, and three chains, each with a small cannon ball.
    p.l(3, 15, 7, 9, C.wood);
    p.l(4, 15, 8, 9, C.bark);
    p.r(7, 8, 2, 2, p.accent);
    for (const [x, y] of [[8, 7], [8, 6], [8, 5], [8, 4]]) p.r(x, y, 1, 1, C.iron);
    for (const [x, y] of [[9, 7], [10, 6], [11, 6]]) p.r(x, y, 1, 1, C.iron);
    for (const [x, y] of [[10, 8], [11, 9], [12, 10]]) p.r(x, y, 1, 1, C.iron);
    spans(p, C.iron, [[0, 8, 9], [1, 7, 10], [2, 7, 10], [3, 8, 9]]);
    spans(p, C.iron, [[4, 12, 13], [5, 12, 14], [6, 12, 14], [7, 13, 13]]);
    spans(p, C.iron, [[10, 13, 14], [11, 12, 15], [12, 12, 15], [13, 13, 14]]);
    for (const [x, y] of [[8, 1], [12, 5], [13, 11]]) p.r(x, y, 1, 1, C.steel);
  },
  "barometer-rod": (p) => {
    // A staff with a dial set in it and a tube of glowing glass at the head.
    p.r(7, 5, 2, 11, C.wood);
    p.r(8, 5, 1, 11, C.bark);
    p.r(6, 0, 4, 1, C.gold);
    p.r(7, 0, 2, 1, p.accent);
    p.r(6, 1, 1, 3, C.gold);
    p.r(9, 1, 1, 3, C.gold);
    p.r(7, 1, 2, 3, "#8fd3ff");
    p.r(6, 4, 4, 1, C.gold);
    spans(p, C.gold, [[6, 5, 10], [7, 4, 11], [8, 4, 11], [9, 4, 11], [10, 5, 10]]);
    spans(p, C.paper, [[7, 6, 9], [8, 5, 10], [9, 6, 9]]);
    p.r(7, 7, 1, 1, C.dark);
    p.r(8, 8, 1, 1, p.accent);
  },
  "gaff-hook": (p) => {
    // Two gaff hooks, crossed, their points curling outward.
    p.l(2, 15, 4, 13, C.wood);
    p.l(3, 15, 5, 13, C.bark);
    p.r(4, 12, 2, 1, p.accent);
    p.l(6, 11, 10, 3, C.steel);
    spans(p, C.steel, [[2, 11, 12], [3, 13, 13], [4, 13, 13], [5, 12, 12]]);
    p.r(12, 6, 1, 1, C.shine);
    p.l(13, 15, 11, 13, C.wood);
    p.l(12, 15, 10, 13, C.bark);
    p.r(10, 12, 2, 1, p.accent);
    p.l(9, 11, 5, 3, C.iron);
    spans(p, C.iron, [[2, 3, 4], [3, 2, 2], [4, 2, 2], [5, 3, 3]]);
    p.r(3, 6, 1, 1, C.shine);
  },
  "coral-staff": (p) => {
    // Bleached driftwood crowned with coral round a pearl.
    p.l(4, 15, 9, 6, "#c2a785");
    p.l(5, 15, 10, 6, "#9c8564");
    p.r(6, 12, 1, 1, C.paper);
    p.l(9, 6, 6, 2, "#ff8f7a");
    p.l(10, 6, 13, 2, "#ff8f7a");
    p.l(10, 4, 10, 1, "#ff8f7a");
    for (const [x, y] of [[6, 1], [13, 1], [10, 0]]) p.r(x, y, 1, 1, "#ffc0ad");
    p.r(8, 3, 2, 2, p.accent);
    p.r(8, 3, 1, 1, C.shine);
  },
  "ships-bell": (p) => {
    // A hand bell: a wooden handle, a flared brass bell, the clapper beneath.
    p.r(7, 0, 2, 4, C.wood);
    p.r(8, 0, 1, 4, C.bark);
    p.r(6, 4, 4, 1, C.gold);
    spans(p, C.gold, [[5, 5, 10], [6, 5, 10], [7, 4, 11], [8, 4, 11], [9, 4, 11], [10, 3, 12], [11, 2, 13]]);
    p.r(2, 12, 12, 1, "#b8891f");
    p.r(5, 6, 1, 4, "#f2d675");
    p.r(7, 13, 2, 2, p.accent);
  },
  astrolabe: (p) => {
    // A brass disc on a short handle: the star plate, the sighting rule, a glowing pin.
    p.r(6, 0, 4, 1, C.gold);
    p.r(6, 1, 1, 1, C.gold);
    p.r(9, 1, 1, 1, C.gold);
    p.r(6, 2, 4, 1, C.gold);
    spans(p, C.gold, [[3, 5, 10], [4, 4, 11], [5, 3, 12], [6, 3, 12], [7, 3, 12], [8, 3, 12], [9, 4, 11], [10, 5, 10]]);
    spans(p, "#2d357a", [[4, 5, 10], [5, 4, 11], [6, 4, 11], [7, 4, 11], [8, 4, 11], [9, 5, 10]]);
    for (const [x, y] of [[5, 5], [10, 5], [6, 8]]) p.r(x, y, 1, 1, C.shine);
    p.l(4, 9, 11, 4, C.steel);
    p.r(7, 6, 2, 2, p.accent);
    p.r(6, 11, 4, 1, C.gold);
    p.r(7, 12, 2, 3, C.wood);
    p.r(7, 15, 2, 1, C.gold);
  },
  "boarding-pike": (p) => {
    // A long pole, an iron band at the grip, a steel spearhead with a pair of lugs at its base.
    p.l(3, 15, 8, 6, C.wood);
    p.l(4, 15, 9, 6, C.bark);
    p.r(4, 12, 2, 1, p.accent);
    p.r(8, 5, 2, 1, C.iron);
    p.r(6, 4, 6, 1, C.iron);
    p.r(8, 2, 2, 2, C.steel);
    p.r(9, 1, 1, 1, C.steel);
    p.r(9, 0, 1, 1, C.shine);
    p.r(8, 2, 1, 2, C.shine);
  },
  "bilge-chalice": (p) => {
    // The Bilge Chalice: a dented tin mug brimming with glowing bilge, slopping over the rim, bubbles rising, rust
    // running down it and a lanyard in the accent through its handle.
    p.r(2, 5, 9, 10, "#9aa1a8");
    p.r(2, 5, 2, 10, "#b6bcc2");
    p.r(9, 5, 2, 10, "#7f868d");
    p.r(2, 4, 9, 1, "#6f767d");
    p.r(2, 15, 9, 1, "#6f767d");
    p.r(3, 4, 7, 1, "#6dff9e");
    p.r(8, 5, 1, 3, "#6dff9e");
    p.r(5, 6, 1, 3, "#8a5a3a");
    p.r(4, 12, 1, 1, "#8a5a3a");
    spans(p, "#9aa1a8", [[6, 11, 13], [7, 13, 13], [8, 13, 13], [9, 13, 13], [10, 13, 13], [11, 11, 13]]);
    p.r(13, 12, 1, 3, p.accent);
    p.r(12, 14, 1, 1, p.accent);
    for (const [x, y] of [[4, 2], [7, 1], [5, 0]]) p.r(x, y, 1, 1, "#6dff9e");
  },
  "round-shield": (p) => {
    spans(p, C.iron, [[2, 5, 10], [3, 3, 12], [4, 2, 13], [5, 2, 13], [6, 2, 13], [7, 2, 13], [8, 2, 13], [9, 2, 13], [10, 2, 13], [11, 2, 13], [12, 3, 12], [13, 5, 10]]);
    spans(p, p.accent, [[4, 5, 10], [5, 4, 11], [6, 4, 11], [7, 4, 11], [8, 4, 11], [9, 4, 11], [10, 4, 11], [11, 5, 10]]);
    p.r(7, 7, 2, 2, C.gold);
    p.r(5, 3, 3, 1, C.steel);
  },
  shield: (p) => {
    spans(p, C.iron, [[1, 3, 12], [2, 3, 12], [3, 3, 12], [4, 3, 12], [5, 3, 12], [6, 3, 12], [7, 3, 12], [8, 3, 12], [9, 4, 11], [10, 4, 11], [11, 5, 10], [12, 5, 10], [13, 6, 9], [14, 7, 8]]);
    p.r(7, 2, 2, 12, p.accent);
    p.r(4, 5, 8, 2, p.accent);
    p.r(4, 2, 2, 1, C.steel);
  },
  "chest-armor": (p) => {
    // The Hauberk of Calm Seas: a mail shirt in courses of rings, steel plates on the shoulders and a breastplate
    // with a roundel of the accent on it, a gold belt and a mail skirt.
    p.r(4, 3, 8, 12, C.iron);
    for (const y of [12, 14]) p.r(4, y, 8, 1, "#6f7888");
    for (const y of [6, 8]) {
      p.r(2, y, 2, 1, "#6f7888");
      p.r(12, y, 2, 1, "#6f7888");
    }
    p.r(2, 4, 2, 6, C.iron);
    p.r(12, 4, 2, 6, C.iron);
    p.r(2, 2, 4, 3, C.steel);
    p.r(10, 2, 4, 3, C.steel);
    p.r(5, 4, 6, 6, C.steel);
    p.r(5, 4, 6, 1, C.shine);
    p.r(7, 6, 2, 2, p.accent);
    p.r(4, 10, 8, 1, C.gold);
    p.r(6, 2, 4, 1, C.dark);
  },
  "oilskin-coat": (p) => {
    // The Oilskin Greatcoat: yellow oilskin, a short cape over the shoulders under a stand-up collar, two rows of
    // brass buttons, a dark belt with a buckle of the accent, cuffs of the accent and the skirts open below.
    const [oil, deep, lit] = ["#b1933c", "#8a7230", "#c9ad55"];
    p.r(4, 5, 8, 10, oil);
    p.r(2, 5, 2, 6, oil);
    p.r(12, 5, 2, 6, oil);
    p.r(2, 10, 2, 1, p.accent);
    p.r(12, 10, 2, 1, p.accent);
    spans(p, lit, [[2, 4, 11], [3, 3, 12], [4, 2, 13]]);
    p.r(2, 5, 12, 1, deep);
    p.r(6, 0, 4, 2, deep);
    for (const y of [7, 9]) {
      p.r(6, y, 1, 1, C.gold);
      p.r(9, y, 1, 1, C.gold);
    }
    p.r(4, 11, 8, 1, C.dark);
    p.r(7, 11, 2, 1, p.accent);
    p.r(7, 12, 2, 3, deep);
    p.r(5, 13, 2, 1, deep);
    p.r(9, 13, 2, 1, deep);
  },
  "diving-plate": (p) => {
    // Diver's Plate: dark riveted iron, a brass corselet over the shoulders bolted round with a plate of the
    // accent at its front, a chain slung across, and rope wound round the waist.
    const [iron, brass, bolt, rope] = ["#5d6064", "#b8893a", "#d9ac55", "#b49a62"];
    p.r(4, 5, 8, 10, iron);
    p.r(2, 5, 2, 5, iron);
    p.r(12, 5, 2, 5, iron);
    spans(p, brass, [[1, 5, 10], [2, 3, 12], [3, 2, 13], [4, 2, 13], [5, 3, 12]]);
    p.r(6, 1, 4, 1, C.dark);
    for (const x of [3, 6, 9, 12]) p.r(x, 4, 1, 1, bolt);
    p.r(7, 5, 2, 1, p.accent);
    p.l(4, 7, 10, 10, C.dark);
    for (const [x, y] of [[5, 12], [10, 12], [5, 14], [10, 14]]) p.r(x, y, 1, 1, "#8a8e94");
    p.r(4, 11, 8, 1, rope);
    p.r(5, 11, 1, 1, "#8f7a4a");
    p.r(5, 12, 1, 2, rope);
  },
  "striped-jersey": (p) => {
    // A Striped Jersey: a sailor's long-sleeved jersey in blue and white bands, a boat neck in the accent.
    const [white, blue] = ["#e8edf2", "#2f5a9a"];
    for (let y = 3; y <= 14; y++) {
      const c = y % 2 ? white : blue;
      p.r(4, y, 8, 1, c);
      if (y <= 11) {
        p.r(2, y + 1, 2, 1, c);
        p.r(12, y + 1, 2, 1, c);
      }
    }
    p.r(3, 3, 10, 1, white);
    p.r(2, 12, 2, 1, blue);
    p.r(12, 12, 2, 1, blue);
    p.r(5, 2, 6, 2, p.accent);
    p.r(6, 2, 4, 1, C.dark);
    p.r(4, 14, 8, 1, "#24467a");
  },
  "leather-jerkin": (p) => {
    // A Leather Jerkin: a sleeveless brown jerkin, open down the front and laced in the accent over a pale shirt,
    // the shirt's full sleeves showing at the arms.
    const [shirt, fold] = ["#e8e0cc", "#c9bfa6"];
    p.r(1, 4, 3, 8, shirt);
    p.r(12, 4, 3, 8, shirt);
    p.r(1, 7, 3, 1, fold);
    p.r(12, 7, 3, 1, fold);
    p.r(1, 11, 3, 1, fold);
    p.r(12, 11, 3, 1, fold);
    p.r(4, 3, 8, 11, C.leather);
    p.r(3, 12, 10, 2, C.leather);
    p.r(3, 3, 3, 2, C.leather);
    p.r(10, 3, 3, 2, C.leather);
    p.r(6, 2, 4, 2, shirt);
    p.r(7, 4, 2, 7, shirt);
    for (const y of [5, 7, 9]) {
      p.r(7, y, 1, 1, p.accent);
      p.r(8, y + 1, 1, 1, p.accent);
    }
    p.r(4, 3, 1, 11, C.hide);
    p.r(11, 3, 1, 11, C.hide);
    p.r(3, 13, 10, 1, C.hide);
  },
  gambeson: (p) => {
    // A Quilted Gambeson: a thick padded coat in undyed cloth, quilted in diamonds, a standing collar, and
    // toggles of the accent down the front.
    const [cloth, stitch, edge] = ["#d9ccaa", "#a8996f", "#b8a983"];
    p.r(3, 3, 10, 12, cloth);
    p.r(1, 4, 2, 8, cloth);
    p.r(13, 4, 2, 8, cloth);
    p.r(5, 1, 6, 2, cloth);
    for (let y = 3; y <= 14; y++) {
      for (let x = 1; x <= 14; x++) {
        const inSleeve = (x <= 2 || x >= 13) && y >= 4 && y <= 11;
        if ((x >= 3 && x <= 12) || inSleeve) if ((x + y) % 4 === 0 || (x - y + 16) % 4 === 0) p.r(x, y, 1, 1, stitch);
      }
    }
    p.r(1, 11, 2, 1, edge);
    p.r(13, 11, 2, 1, edge);
    p.r(6, 2, 4, 1, C.dark);
    p.r(7, 3, 2, 12, edge);
    for (const y of [5, 8, 11]) p.r(7, y, 2, 1, p.accent);
    p.r(3, 14, 10, 1, stitch);
  },
  "stoker-apron": (p) => {
    // The Stoker's Apron: a heavy scorched leather smith's apron over a dark shirt, brass rivets at the bib and
    // waist, soot on it, and a pocket of the accent.
    const [shirt, leather, scorch, soot] = ["#3f3f4a", "#7a4a2a", "#5a3420", "#2e2620"];
    p.r(3, 3, 10, 8, shirt);
    p.r(1, 4, 2, 5, shirt);
    p.r(13, 4, 2, 5, shirt);
    p.r(1, 9, 2, 1, "#5b5b68");
    p.r(13, 9, 2, 1, "#5b5b68");
    p.r(5, 1, 1, 3, C.hide);
    p.r(10, 1, 1, 3, C.hide);
    p.r(5, 3, 6, 5, leather);
    p.r(4, 8, 8, 8, leather);
    p.r(2, 8, 2, 1, C.hide);
    p.r(12, 8, 2, 1, C.hide);
    p.r(4, 15, 8, 1, scorch);
    p.r(4, 14, 1, 1, scorch);
    p.r(11, 13, 1, 2, scorch);
    for (const [x, y] of [[5, 3], [10, 3], [4, 8], [11, 8]]) p.r(x, y, 1, 1, C.gold);
    for (const [x, y] of [[6, 5], [9, 13], [10, 12], [5, 12]]) p.r(x, y, 1, 1, soot);
    p.r(6, 9, 4, 3, p.accent);
    p.r(6, 9, 4, 1, p.shade);
  },
  "barnacle-mail": (p) => {
    // Barnacle Mail: a mail shirt gone green with the sea, crusted with barnacles, a scallop shell of the accent
    // clinging to the chest.
    const [mail, course, verdi, barn, pit] = ["#6f8f86", "#4f6d66", "#5fb39a", "#d9d2bc", "#8a8270"];
    p.r(4, 3, 8, 12, mail);
    p.r(2, 3, 3, 7, mail);
    p.r(11, 3, 3, 7, mail);
    for (const y of [4, 6, 8, 10, 12, 14]) p.r(4, y, 8, 1, course);
    for (const y of [5, 7, 9]) {
      p.r(2, y, 2, 1, course);
      p.r(12, y, 2, 1, course);
    }
    p.r(6, 2, 4, 1, C.dark);
    p.r(5, 2, 1, 1, mail);
    p.r(10, 2, 1, 1, mail);
    for (const [x, y] of [[2, 3], [5, 12], [10, 13], [12, 8], [9, 4]]) p.r(x, y, 2, 1, verdi);
    for (const [x, y] of [[3, 5], [10, 10], [5, 9], [12, 3]]) {
      p.r(x, y, 2, 2, barn);
      p.r(x, y, 1, 1, pit);
    }
    spans(p, p.accent, [[5, 7, 8], [6, 6, 9], [7, 6, 9], [8, 7, 8]]);
    p.r(7, 6, 1, 2, p.shade);
  },
  "ghostsail-cloak": (p) => {
    // The Ghostsail Cloak: a hooded cloak of pale old sailcloth, faintly glowing, the hood's shadow lit by two
    // cold eyes, a clasp of the accent, and the hem torn to rags you can see through.
    const [sail, fold, mist, glow] = ["#dfe4ea", "#b8c0ca", "#c9d6e4", "#bfe8ff"];
    spans(p, sail, [[0, 7, 8], [1, 6, 9], [2, 5, 10], [3, 4, 11], [4, 4, 11], [5, 3, 12], [6, 3, 12], [7, 2, 13], [8, 2, 13], [9, 2, 13], [10, 1, 14], [11, 1, 14], [12, 1, 14]]);
    spans(p, C.dark, [[2, 7, 8], [3, 6, 9], [4, 6, 9], [5, 7, 8]]);
    p.r(6, 3, 1, 1, glow);
    p.r(9, 3, 1, 1, glow);
    p.r(5, 8, 1, 5, fold);
    p.r(10, 8, 1, 5, fold);
    p.r(7, 7, 2, 1, p.accent);
    for (const x of [1, 3, 4, 7, 8, 11, 12, 14]) p.r(x, 13, 1, 1, mist);
    for (const x of [1, 4, 8, 12]) p.r(x, 14, 1, 1, mist);
    p.r(4, 15, 1, 1, mist);
    p.r(12, 15, 1, 1, mist);
    for (const [x, y] of [[0, 7], [15, 9], [2, 2], [13, 3]]) p.r(x, y, 1, 1, glow);
  },
  "heavy-helm": (p) => {
    p.r(7, 0, 2, 2, p.accent);
    p.r(5, 2, 6, 2, C.steel);
    p.r(3, 4, 10, 8, C.iron);
    p.r(4, 3, 8, 1, C.steel);
    p.r(5, 7, 6, 1, C.dark);
    p.r(7, 7, 2, 5, C.steel);
    p.r(3, 12, 3, 2, C.iron);
    p.r(10, 12, 3, 2, C.iron);
  },
  "brutal-helm": (p) => {
    // The Spyglass Visor: a lookout's leather cap banded in brass, flaps over the ears, and goggles, the
    // spyglass's lens in the rarity colour.
    spans(p, C.leather, [[1, 6, 9], [2, 4, 11], [3, 3, 12], [4, 2, 13], [5, 2, 13], [6, 2, 13], [7, 2, 13]]);
    p.r(7, 1, 2, 7, C.hide);
    p.r(1, 8, 14, 2, C.gold);
    p.r(3, 8, 1, 1, C.paper);
    p.r(12, 8, 1, 1, C.paper);
    p.r(1, 10, 2, 5, C.leather);
    p.r(13, 10, 2, 5, C.leather);
    p.r(3, 10, 4, 4, C.gold);
    p.r(4, 11, 2, 2, C.dark);
    p.r(7, 11, 2, 1, C.hide);
    p.r(9, 10, 4, 4, C.gold);
    p.r(10, 11, 2, 2, p.accent);
  },
  hood: (p) => {
    // A peaked hood with a lined opening and two eyes in the shadow.
    spans(p, C.leather, [[0, 7, 8], [1, 6, 9], [2, 5, 10], [3, 4, 11], [4, 4, 11], [5, 4, 11], [6, 4, 11], [7, 4, 11], [8, 4, 11], [9, 4, 11], [10, 4, 11], [11, 3, 12]]);
    spans(p, C.hide, [[12, 2, 13], [13, 2, 13], [14, 3, 12]]);
    spans(p, p.accent, [[4, 6, 9], [5, 5, 10], [6, 5, 10], [7, 5, 10], [8, 5, 10], [9, 5, 10], [10, 6, 9]]);
    spans(p, C.dark, [[5, 6, 9], [6, 6, 9], [7, 6, 9], [8, 6, 9], [9, 6, 9]]);
    p.r(6, 7, 1, 1, C.shine);
    p.r(9, 7, 1, 1, C.shine);
    p.r(7, 12, 2, 1, C.gold);
  },
  tricorn: (p) => {
    // A Tricorn: a black three-cornered hat edged in gold, a corner up at each side and one to the front, a
    // cockade of the accent on the left.
    const [felt, lit] = ["#2e2a38", "#4a4458"];
    spans(p, felt, [[2, 6, 9], [3, 5, 10], [4, 1, 2], [4, 4, 11], [4, 13, 14], [5, 1, 14], [6, 1, 14], [7, 1, 14], [8, 2, 13], [9, 4, 11], [10, 5, 10], [11, 6, 9], [12, 7, 8]]);
    spans(p, lit, [[2, 7, 8], [3, 6, 7]]);
    spans(p, C.gold, [[4, 1, 1], [4, 14, 14], [8, 2, 3], [8, 12, 13], [9, 4, 5], [9, 10, 11], [10, 5, 5], [10, 10, 10], [11, 6, 6], [11, 9, 9], [12, 7, 8]]);
    p.r(5, 7, 6, 1, "#1f1c28");
    p.r(3, 5, 2, 2, p.accent);
    p.r(3, 5, 1, 1, C.shine);
  },
  "sun-hat": (p) => {
    // A Straw Sun Hat: a wide woven straw brim and a low crown, a band of the accent round it.
    const [straw, weave, under] = ["#e3c77a", "#c4a55a", "#a8893f"];
    spans(p, straw, [[2, 6, 9], [3, 5, 10], [4, 5, 10], [5, 5, 10], [6, 5, 10], [7, 1, 14], [8, 0, 15], [9, 0, 15], [10, 1, 14]]);
    for (let y = 3; y <= 9; y++) {
      const [a, b] = y < 7 ? [5, 10] : y === 7 ? [1, 14] : [0, 15];
      for (let x = a; x <= b; x++) if ((x + 2 * y) % 4 === 0) p.r(x, y, 1, 1, weave);
    }
    spans(p, under, [[10, 1, 14], [11, 3, 12]]);
    p.r(5, 6, 6, 1, p.accent);
    p.r(6, 3, 1, 2, "#f2dc9a");
  },
  bandana: (p) => {
    // A Bandana: red cloth tied over the head, spotted with the accent, knotted at the back with two tails hanging.
    const [red, deep, lit] = ["#c0392b", "#8e2a20", "#d9584a"];
    spans(p, red, [[3, 6, 9], [4, 4, 11], [5, 3, 12], [6, 3, 12], [7, 3, 12], [8, 3, 12], [9, 3, 12]]);
    spans(p, lit, [[4, 5, 7], [5, 4, 5]]);
    p.r(3, 10, 10, 1, deep);
    p.r(12, 8, 2, 3, red);
    p.r(13, 9, 1, 1, deep);
    p.l(12, 11, 13, 14, red);
    p.l(14, 11, 15, 13, deep);
    for (const [x, y] of [[8, 4], [5, 7], [10, 6], [7, 9], [11, 9]]) p.r(x, y, 1, 1, p.accent);
  },
  "lookout-cap": (p) => {
    // The Lookout's Cap: a navy peaked cap with a little brass spyglass for a badge, its band and peak in the accent.
    const [navy, lit] = ["#2c3e63", "#3d5384"];
    spans(p, navy, [[3, 4, 11], [4, 2, 13], [5, 2, 13], [6, 3, 12], [7, 3, 12], [8, 3, 12]]);
    p.r(4, 3, 8, 1, lit);
    p.r(3, 9, 10, 2, p.accent);
    spans(p, p.shade, [[11, 3, 12], [12, 4, 11]]);
    p.r(5, 6, 4, 1, C.gold);
    p.r(9, 5, 2, 3, C.gold);
    p.r(5, 6, 1, 1, "#a07a22");
    p.r(10, 6, 1, 1, C.shine);
  },
  "miners-lamp": (p) => {
    // The Miner's Lamp: a leather cap with a brass lamp strapped on the front, lit and throwing a warm glow.
    const [lens, glow, ray] = ["#fff6c8", "#ffcf6a", "#ffe9a0"];
    spans(p, C.leather, [[4, 5, 10], [5, 4, 11], [6, 3, 12], [7, 3, 12], [8, 3, 12], [9, 3, 12], [10, 3, 12], [11, 2, 13], [12, 2, 13]]);
    p.r(4, 5, 2, 2, "#b98050");
    p.r(3, 10, 10, 1, p.accent);
    p.r(2, 12, 12, 1, C.hide);
    p.r(5, 5, 6, 5, C.gold);
    p.r(5, 9, 6, 1, "#a07a22");
    p.r(6, 6, 4, 3, glow);
    p.r(7, 6, 2, 2, lens);
    p.r(7, 2, 2, 2, ray);
    p.r(3, 3, 1, 1, ray);
    p.r(12, 3, 1, 1, ray);
  },
  "storm-crown": (p) => {
    // The Storm Crown: a dark silver band with lightning bolts for its points, a gem of the accent at the front,
    // and pale blue sparks crackling round it.
    const [silver, lit, deep, bolt, spark] = ["#7d8798", "#a3acba", "#5b6474", "#dbe6f2", "#bfe8ff"];
    spans(p, bolt, [[0, 9, 9], [1, 8, 9], [2, 7, 9], [3, 6, 9], [4, 8, 9], [5, 7, 9], [6, 7, 8], [7, 6, 8], [8, 6, 9]]);
    spans(p, bolt, [[4, 3, 3], [5, 2, 3], [6, 1, 3], [7, 2, 3], [8, 1, 3]]);
    spans(p, bolt, [[4, 12, 12], [5, 12, 13], [6, 12, 14], [7, 12, 13], [8, 12, 14]]);
    for (const [x, y] of [[9, 1], [9, 2], [9, 5], [8, 7], [3, 5], [3, 7], [13, 6]]) p.r(x, y, 1, 1, lit);
    p.r(2, 9, 12, 4, silver);
    p.r(2, 9, 12, 1, lit);
    p.r(2, 12, 12, 1, deep);
    for (const x of [3, 5, 10, 12]) p.r(x, 10, 1, 1, lit);
    p.r(7, 10, 2, 2, p.accent);
    p.r(7, 10, 1, 1, C.shine);
    for (const [x, y] of [[5, 2], [12, 1], [0, 3], [15, 4]]) p.r(x, y, 1, 1, spark);
  },
  "armored-pants": (p) => {
    // Deckhand Greaves: iron over the legs, steel knee cops, steel down the front of the shins strapped on in the
    // accent, and a waistband of it.
    p.r(4, 1, 8, 2, p.accent);
    p.r(4, 3, 8, 3, C.iron);
    p.r(4, 6, 3, 9, C.iron);
    p.r(9, 6, 3, 9, C.iron);
    p.r(4, 5, 3, 1, C.steel);
    p.r(9, 5, 3, 1, C.steel);
    p.r(4, 8, 3, 2, C.steel);
    p.r(9, 8, 3, 2, C.steel);
    p.r(3, 8, 1, 2, C.steel);
    p.r(12, 8, 1, 2, C.steel);
    p.r(5, 10, 1, 4, C.steel);
    p.r(10, 10, 1, 4, C.steel);
    p.r(4, 12, 3, 1, p.accent);
    p.r(9, 12, 3, 1, p.accent);
    p.r(4, 15, 3, 1, C.hide);
    p.r(9, 15, 3, 1, C.hide);
  },
  "kelpwoven-greaves": (p) => {
    // Kelpwoven Greaves: thick sea-grass woven tight over the legs in green bands, pale shell knee cops, bound on at
    // the shin with a strap of the accent, and a waistband of it.
    const [kelp, weave, shell] = ["#3f6b3a", "#2c4f2a", "#e6dcc4"];
    p.r(4, 1, 8, 2, p.accent);
    p.r(4, 3, 8, 3, kelp);
    p.r(4, 6, 3, 9, kelp);
    p.r(9, 6, 3, 9, kelp);
    for (const y of [4, 7, 10, 13]) {
      p.r(4, y, 3, 1, weave);
      p.r(9, y, 3, 1, weave);
    }
    p.r(4, 8, 3, 2, shell);
    p.r(9, 8, 3, 2, shell);
    p.r(5, 8, 1, 1, "#fff6e4");
    p.r(10, 8, 1, 1, "#fff6e4");
    p.r(4, 12, 3, 1, p.accent);
    p.r(9, 12, 3, 1, p.accent);
    p.r(4, 15, 3, 1, C.hide);
    p.r(9, 15, 3, 1, C.hide);
  },
  "sailcloth-trousers": (p) => {
    // Sailcloth Trousers: loose pale canvas with a seam down each leg and a patch on one knee, a rope tied at the
    // waist, and each leg gathered at the shin by a cord of the accent.
    const [cloth, seam, rope] = ["#d8cfb4", "#b3aa8f", "#b49a62"];
    p.r(4, 1, 8, 5, cloth);
    p.r(3, 6, 10, 1, cloth);
    for (const x0 of [3, 9]) {
      p.r(x0, 7, 4, 5, cloth);
      p.r(x0, 12, 4, 1, p.accent);
      p.r(x0, 13, 4, 2, cloth);
    }
    p.r(3, 7, 1, 5, seam);
    p.r(12, 7, 1, 5, seam);
    p.r(10, 8, 2, 2, seam);
    p.r(4, 1, 8, 1, rope);
    p.r(7, 2, 1, 2, rope);
    p.r(4, 14, 3, 1, seam);
    p.r(9, 14, 3, 1, seam);
  },
  "riveted-leggings": (p) => {
    // Riveted Leggings: dark canvas, riveted iron plates down the thighs, round iron knee plates rimmed in brass
    // with a boss of the accent, and a brass band round each shin.
    const [canvas, iron, brass, rivet] = ["#4d4a3e", "#5d6064", "#b8893a", "#8a8e94"];
    p.r(4, 1, 8, 2, "#3a382f");
    p.r(4, 3, 8, 3, canvas);
    p.r(4, 6, 3, 9, canvas);
    p.r(9, 6, 3, 9, canvas);
    p.r(4, 3, 3, 4, iron);
    p.r(9, 3, 3, 4, iron);
    for (const x of [4, 6, 9, 11]) p.r(x, 3, 1, 1, rivet);
    spans(p, brass, [[7, 4, 6], [8, 3, 7], [9, 3, 7], [10, 4, 6]]);
    spans(p, brass, [[7, 9, 11], [8, 8, 12], [9, 8, 12], [10, 9, 11]]);
    p.r(4, 8, 3, 2, iron);
    p.r(9, 8, 3, 2, iron);
    p.r(5, 8, 1, 2, p.accent);
    p.r(10, 8, 1, 2, p.accent);
    p.r(4, 12, 3, 1, brass);
    p.r(9, 12, 3, 1, brass);
  },
  "striped-breeches": (p) => {
    // Striped Breeches: knee breeches in navy and cream stripes, tied below the knee with garters of the accent
    // over pale stockings.
    const [navy, cream, hose, hoseShade] = ["#3a4a7a", "#e3d9bf", "#f1ece0", "#cfc8b6"];
    p.r(4, 1, 8, 2, C.hide);
    p.r(7, 1, 2, 1, C.gold);
    for (let x = 3; x <= 12; x++) {
      const c = x % 2 ? navy : cream;
      if (x >= 4 && x <= 11) p.r(x, 3, 1, 3, c);
      if (x <= 6 || x >= 9) p.r(x, 6, 1, 4, c);
    }
    p.r(4, 10, 3, 1, p.accent);
    p.r(9, 10, 3, 1, p.accent);
    p.r(3, 10, 1, 2, p.accent);
    p.r(12, 10, 1, 2, p.accent);
    p.r(4, 11, 3, 4, hose);
    p.r(9, 11, 3, 4, hose);
    p.r(6, 11, 1, 4, hoseShade);
    p.r(9, 11, 1, 4, hoseShade);
    p.r(4, 15, 3, 1, C.dark);
    p.r(9, 15, 3, 1, C.dark);
  },
  "leather-chaps": (p) => {
    // Leather Chaps: brown leather over the front of each leg on dark trousers, belted with a brass buckle, a
    // stud of the accent on each thigh and a fringe down the outside.
    const trousers = "#3a3a48";
    p.r(4, 1, 8, 5, trousers);
    p.r(4, 6, 3, 10, trousers);
    p.r(9, 6, 3, 10, trousers);
    p.r(3, 2, 10, 1, C.hide);
    p.r(7, 2, 2, 1, C.gold);
    p.r(3, 3, 4, 12, C.leather);
    p.r(9, 3, 4, 12, C.leather);
    p.r(6, 3, 1, 12, C.hide);
    p.r(9, 3, 1, 12, C.hide);
    p.r(4, 4, 2, 1, C.gold);
    p.r(10, 4, 2, 1, C.gold);
    p.r(4, 6, 1, 1, p.accent);
    p.r(11, 6, 1, 1, p.accent);
    for (let y = 4; y <= 14; y += 2) {
      p.r(2, y, 1, 1, C.hide);
      p.r(13, y, 1, 1, C.hide);
    }
  },
  kilt: (p) => {
    // A Kilt: green tartan crossed with lines of the accent, pleated at the hem, a sporran at the front, bare knees
    // and knee socks.
    const [green, dark, skin, sock] = ["#2f5a3a", "#1f3a28", "#e0b08a", "#e8e0cc"];
    p.r(4, 1, 8, 1, C.hide);
    p.r(7, 1, 2, 1, C.gold);
    spans(p, green, [[2, 4, 11], [3, 4, 11], [4, 3, 12], [5, 3, 12], [6, 3, 12], [7, 2, 13], [8, 2, 13]]);
    for (const y of [4, 7]) p.r(2, y, 12, 1, dark);
    p.r(3, 4, 1, 1, dark);
    for (const x of [5, 10]) p.r(x, 2, 1, 7, p.accent);
    for (const x of [3, 7, 12]) p.r(x, 2, 1, 7, dark);
    p.r(2, 8, 12, 1, dark);
    for (const x of [3, 5, 7, 9, 11, 13]) p.r(x, 8, 1, 1, green);
    p.r(6, 3, 4, 4, C.hide);
    p.r(6, 3, 4, 1, C.leather);
    p.r(7, 5, 2, 1, C.paper);
    p.r(7, 7, 1, 1, C.paper);
    p.r(8, 7, 1, 1, C.gold);
    p.r(4, 9, 3, 2, skin);
    p.r(9, 9, 3, 2, skin);
    p.r(4, 11, 3, 4, sock);
    p.r(9, 11, 3, 4, sock);
    p.r(4, 11, 3, 1, "#c9bfa6");
    p.r(9, 11, 3, 1, "#c9bfa6");
    p.r(4, 15, 3, 1, C.dark);
    p.r(9, 15, 3, 1, C.dark);
  },
  "sea-legs": (p) => {
    // Sea-Legs Slops: wide navy bell-bottoms flaring to tarred hems, gathered at the waist on a drawstring of the
    // accent.
    const [navy, lit, tar] = ["#2c3e63", "#3d5384", "#26262e"];
    p.r(3, 1, 10, 5, navy);
    p.r(3, 2, 10, 1, "#24344f");
    p.r(4, 2, 8, 1, p.accent);
    p.r(7, 3, 1, 2, p.accent);
    p.r(9, 3, 1, 3, p.accent);
    spans(p, navy, [[6, 3, 6], [7, 3, 6], [8, 3, 6], [9, 2, 6], [10, 2, 6], [11, 2, 6], [12, 1, 6], [13, 1, 6], [14, 1, 6]]);
    spans(p, navy, [[6, 9, 12], [7, 9, 12], [8, 9, 12], [9, 9, 13], [10, 9, 13], [11, 9, 13], [12, 9, 14], [13, 9, 14], [14, 9, 14]]);
    p.l(4, 6, 3, 13, lit);
    p.l(11, 6, 12, 13, lit);
    p.r(1, 14, 6, 2, tar);
    p.r(9, 14, 6, 2, tar);
  },
  "pathfinder-breeches": (p) => {
    // Pathfinder's Breeches: hard-wearing olive breeches with a pocket on the thigh and a leaf patch of the accent on
    // the knee, and puttees wound round the shins.
    const [olive, deep, pocket, wrap, wrapLine] = ["#5e6b3a", "#47522a", "#6f7c46", "#b8a57a", "#8f7f58"];
    p.r(4, 1, 8, 2, C.hide);
    p.r(7, 1, 2, 1, C.gold);
    p.r(4, 3, 8, 3, olive);
    p.r(3, 6, 4, 5, olive);
    p.r(9, 6, 4, 5, olive);
    p.r(6, 6, 1, 5, deep);
    p.r(9, 6, 1, 5, deep);
    p.r(3, 5, 3, 3, pocket);
    p.r(3, 5, 3, 1, deep);
    p.r(4, 6, 1, 1, C.hide);
    spans(p, p.accent, [[7, 11, 11], [8, 10, 12], [9, 10, 11]]);
    p.r(12, 7, 1, 1, p.shade);
    p.r(4, 11, 3, 4, wrap);
    p.r(9, 11, 3, 4, wrap);
    for (const y of [11, 13]) {
      p.l(4, y + 1, 6, y, wrapLine);
      p.l(9, y + 1, 11, y, wrapLine);
    }
    p.r(4, 15, 3, 1, C.bark);
    p.r(9, 15, 3, 1, C.bark);
  },
  "windrunner-leggings": (p) => {
    // Windrunner Leggings: sleek pale leggings, a sash at the waist and bands at the knees whose ribbons of the
    // accent stream out behind, and gold at the ankles.
    const [pale, shade, lit] = ["#dfe6ee", "#b9c4d1", "#f4f7fb"];
    p.r(5, 1, 6, 5, pale);
    p.r(5, 6, 2, 9, pale);
    p.r(9, 6, 2, 9, pale);
    p.r(6, 6, 1, 9, shade);
    p.r(10, 6, 1, 9, shade);
    p.r(5, 3, 1, 3, lit);
    p.r(5, 2, 6, 1, p.accent);
    p.l(4, 2, 1, 4, p.accent);
    p.l(4, 3, 0, 6, p.shade);
    p.r(5, 9, 2, 1, p.accent);
    p.r(9, 9, 2, 1, p.accent);
    p.l(4, 9, 1, 11, p.accent);
    p.l(4, 10, 2, 12, p.shade);
    p.r(5, 15, 2, 1, C.gold);
    p.r(9, 15, 2, 1, C.gold);
    p.r(12, 3, 1, 1, lit);
    p.r(13, 8, 1, 1, lit);
  },

  // ---- trinkets ----
  boots: (p) => {
    p.r(5, 3, 5, 8, C.leather);
    p.r(4, 2, 7, 2, p.accent);
    p.r(5, 10, 9, 3, C.leather);
    p.r(11, 10, 3, 1, C.hide);
    p.r(5, 13, 10, 1, C.bark);
    p.r(6, 5, 1, 4, C.hide);
  },
  treads: (p) => {
    // Gangplank Treads: short leather boots laced up the front, a band of the accent round the ankle, and thick
    // iron-shod soles studded underneath for grip on a wet plank.
    const brown = "#5a4632";
    p.r(5, 6, 5, 5, brown);
    p.r(4, 5, 7, 2, p.accent);
    p.r(5, 10, 9, 3, brown);
    p.r(10, 10, 3, 1, "#6e573f");
    for (const y of [7, 9]) p.r(8, y, 2, 1, C.hide);
    p.r(4, 13, 11, 1, C.iron);
    for (const x of [5, 8, 11, 13]) p.r(x, 14, 1, 1, C.steel);
  },
  "lead-boots": (p) => {
    // Lead Boots: a diver's heavy boots, dark and tall, a brass cap over the toe and a brass band round the top,
    // a strap of the accent round the shaft, and a thick dark sole.
    const [lead, brass] = ["#3d3f44", "#b8893a"];
    p.r(5, 2, 5, 9, lead);
    p.r(4, 1, 7, 2, brass);
    p.r(6, 3, 1, 6, "#55585e");
    p.r(5, 6, 5, 1, p.accent);
    p.r(5, 10, 9, 3, lead);
    p.r(11, 10, 3, 3, brass);
    p.r(12, 10, 1, 1, "#d9ac55");
    p.r(4, 13, 11, 1, C.dark);
  },
  "cork-clogs": (p) => {
    // Cork Clogs: a chunky pale wooden clog with a rounded, upturned toe, a band of the accent over the instep, on a
    // thick speckled cork sole.
    const [wood, lit, low, cork, fleck] = ["#d9b98a", "#ead2a8", "#b8955e", "#8f6a45", "#6e4f32"];
    spans(p, wood, [[4, 2, 3], [5, 2, 3], [6, 2, 9], [7, 2, 12], [8, 2, 13], [9, 2, 14], [10, 2, 14], [11, 2, 14]]);
    p.r(4, 5, 5, 1, C.dark);
    spans(p, lit, [[6, 4, 7], [7, 10, 12], [8, 12, 13]]);
    p.r(14, 8, 1, 1, lit);
    p.r(2, 11, 13, 1, low);
    p.r(8, 6, 2, 6, p.accent);
    p.r(8, 11, 2, 1, p.shade);
    p.r(2, 12, 13, 2, cork);
    for (const [x, y] of [[4, 12], [7, 13], [10, 12], [13, 13]]) p.r(x, y, 1, 1, fleck);
  },
  "rope-sandals": (p) => {
    // Rope Sandals: a sole of plaited rope, leather straps crossed over the foot and wound up the ankle, and a toe
    // strap of the accent.
    const [rope, twist] = ["#c9ad74", "#a88a52"];
    p.r(1, 12, 14, 2, rope);
    for (let x = 1; x <= 14; x += 2) p.r(x, 12, 1, 1, twist);
    for (let x = 2; x <= 14; x += 2) p.r(x, 13, 1, 1, twist);
    p.r(2, 9, 1, 3, C.leather);
    p.r(2, 9, 2, 1, C.leather);
    p.l(4, 11, 9, 7, C.leather);
    p.l(9, 11, 4, 7, C.leather);
    p.l(4, 7, 7, 2, C.hide);
    p.l(7, 7, 4, 2, C.hide);
    p.r(4, 2, 4, 1, C.leather);
    spans(p, p.accent, [[10, 11, 13], [11, 11, 11], [11, 13, 13]]);
  },
  "buckled-shoes": (p) => {
    // Buckled Shoes: low black leather shoes with a tall tongue, a big square brass buckle on it, a small heel, and a
    // little bow of the accent at the back.
    const [black, lit] = ["#3a3546", "#5a536c"];
    spans(p, black, [[7, 3, 6], [8, 2, 10], [9, 2, 12], [10, 2, 13], [11, 2, 14], [12, 5, 14]]);
    p.r(7, 4, 4, 5, black);
    p.r(6, 8, 1, 1, black);
    p.r(11, 9, 2, 1, lit);
    p.r(3, 8, 2, 1, lit);
    p.r(7, 5, 4, 4, C.gold);
    p.r(8, 6, 2, 2, black);
    p.r(7, 5, 1, 1, C.shine);
    p.r(2, 12, 3, 2, C.bark);
    p.r(5, 13, 10, 1, C.hide);
    spans(p, p.accent, [[5, 2, 2], [5, 4, 4], [6, 2, 4]]);
  },
  "ice-cleats": (p) => {
    // Ice Cleats: stout boots topped with white fur, a strap of the accent buckled across, and iron spikes
    // under the sole.
    const [boot, fur, furShade] = ["#6b5038", "#ece6d8", "#c9c0ac"];
    p.r(4, 4, 6, 7, boot);
    p.r(4, 9, 10, 3, boot);
    p.r(11, 9, 2, 1, "#7f6248");
    spans(p, fur, [[1, 5, 5], [1, 8, 8], [2, 3, 10], [3, 3, 11], [4, 3, 11]]);
    for (const [x, y] of [[4, 3], [7, 4], [10, 3], [6, 2]]) p.r(x, y, 1, 1, furShade);
    p.r(4, 7, 6, 1, p.accent);
    p.r(8, 7, 1, 1, C.gold);
    p.r(3, 12, 12, 1, C.iron);
    for (const x of [3, 6, 9, 12]) {
      p.r(x, 13, 2, 1, C.steel);
      p.r(x, 14, 1, 1, C.shine);
    }
  },
  "springheel-boots": (p) => {
    // Springheel Boots: tall leather boots laced up the front in the accent, a turned-down cuff, and a coiled brass
    // spring under the heel.
    p.r(4, 1, 6, 2, C.hide);
    p.r(4, 3, 5, 7, C.leather);
    p.r(4, 8, 9, 3, C.leather);
    p.r(10, 8, 2, 1, "#b87c4a");
    p.r(5, 4, 1, 4, "#b87c4a");
    for (const y of [4, 6]) p.r(7, y, 2, 1, p.accent);
    p.r(3, 11, 11, 1, C.bark);
    p.l(4, 12, 7, 13, C.gold);
    p.l(7, 13, 4, 14, C.gold);
    p.l(4, 14, 7, 15, C.gold);
    p.r(4, 15, 1, 1, "#a07a22");
  },
  "courier-shoes": (p) => {
    // Courier's Shoes: light running shoes of pale leather on a white sole, laced, with a little wing of the accent
    // at each ankle.
    const [pale, shade] = ["#e2cfa8", "#bfa67a"];
    spans(p, pale, [[8, 4, 9], [9, 3, 11], [10, 3, 13], [11, 3, 14], [12, 3, 14]]);
    p.r(7, 7, 3, 2, pale);
    p.r(12, 11, 2, 2, shade);
    p.r(3, 12, 3, 1, shade);
    for (const [x, y] of [[9, 9], [11, 10]]) p.r(x, y, 1, 1, C.bark);
    p.r(3, 13, 12, 1, C.bone);
    spans(p, p.accent, [[4, 1, 3], [5, 1, 5], [6, 2, 6], [7, 1, 6], [8, 3, 3]]);
    spans(p, p.shade, [[5, 1, 2], [7, 1, 2]]);
  },
  "soft-sneaks": (p) => {
    // Soft-Sole Sneaks: soft dark felt slippers with no hard sole, bound up the ankle in cloth wraps, one wrap in the
    // accent and a loose end trailing.
    const [felt, deep, wrap] = ["#45405a", "#332f44", "#8a8270"];
    p.r(4, 3, 5, 7, felt);
    spans(p, felt, [[9, 3, 10], [10, 2, 12], [11, 2, 13], [12, 3, 13]]);
    p.r(3, 12, 10, 1, deep);
    p.r(10, 10, 2, 1, "#5a5472");
    for (const y of [5, 9]) p.l(4, y, 8, y - 2, wrap);
    p.l(4, 7, 8, 5, p.accent);
    p.r(4, 3, 5, 1, wrap);
    p.r(3, 2, 1, 3, wrap);
  },
  "cloudstep-boots": (p) => {
    // Cloudstep Boots: white boots trimmed in gold and banded in sky blue, a gem of the accent at the cuff, standing
    // on puffs of cloud, with a glint of light about them.
    const [white, sky, cloud, cloudShade] = ["#eef4fb", "#7fb9e6", "#f7fbff", "#a9d4f2"];
    p.r(5, 2, 5, 9, white);
    p.r(5, 8, 8, 3, white);
    p.r(5, 6, 5, 2, sky);
    p.r(10, 8, 3, 3, sky);
    p.r(4, 1, 7, 1, C.gold);
    p.r(5, 5, 5, 1, C.gold);
    p.r(6, 2, 2, 2, p.accent);
    p.r(6, 2, 1, 1, C.shine);
    spans(p, cloud, [[10, 1, 3], [10, 13, 14], [11, 0, 15], [12, 1, 14], [13, 3, 12]]);
    spans(p, cloud, [[9, 2, 2], [9, 14, 14]]);
    spans(p, cloudShade, [[12, 2, 4], [12, 11, 13], [13, 5, 10]]);
    for (const [x, y] of [[13, 3], [2, 5], [14, 6]]) p.r(x, y, 1, 1, C.gold);
  },
  "phase-treads": (p) => {
    // Phase Treads: dark violet boots with runes glowing in the accent along them, their back edges flickering out of
    // true, an afterimage of them trailing behind.
    const [violet, deep, edge, ghost] = ["#3b2a5c", "#2a1d44", "#6b55a0", "#7a62b0"];
    p.r(5, 2, 5, 9, violet);
    p.r(5, 10, 9, 3, violet);
    p.r(4, 1, 7, 2, deep);
    for (const y of [3, 5, 7, 9, 11]) p.r(5, y, 1, 1, edge);
    for (const x of [6, 8, 10]) p.r(x, 1, 1, 1, edge);
    p.r(7, 4, 1, 5, p.accent);
    p.r(6, 5, 1, 1, p.accent);
    p.r(8, 7, 1, 1, p.accent);
    p.r(8, 11, 4, 1, p.accent);
    p.r(12, 10, 1, 1, p.shade);
    p.r(5, 13, 10, 1, deep);
    p.r(13, 13, 1, 1, p.accent);
    for (const [x, y] of [[3, 3], [3, 6], [2, 9], [3, 11], [4, 13], [2, 5]]) p.r(x, y, 1, 1, ghost);
  },
  ring: (p) => {
    spans(p, C.gold, [[6, 5, 10], [7, 4, 5], [7, 10, 11], [8, 4, 4], [8, 11, 11], [9, 4, 4], [9, 11, 11], [10, 4, 4], [10, 11, 11], [11, 4, 5], [11, 10, 11], [12, 5, 10]]);
    p.r(6, 2, 4, 4, p.accent);
    p.r(7, 3, 1, 1, C.shine);
  },
  "linked-rings": (p) => {
    const band = (x: number, y: number, color: string) =>
      spans(p, color, [[y, x + 1, x + 5], [y + 1, x, x], [y + 1, x + 6, x + 6], [y + 2, x, x], [y + 2, x + 6, x + 6], [y + 3, x, x], [y + 3, x + 6, x + 6], [y + 4, x, x], [y + 4, x + 6, x + 6], [y + 5, x, x], [y + 5, x + 6, x + 6], [y + 6, x + 1, x + 5]]);
    band(2, 3, C.gold);
    band(7, 6, p.accent);
  },
  "gem-chain": (p) => {
    p.l(3, 1, 7, 8, C.gold);
    p.l(12, 1, 8, 8, C.gold);
    spans(p, p.accent, [[9, 6, 9], [10, 5, 10], [11, 5, 10], [12, 6, 9], [13, 7, 8]]);
    p.r(6, 10, 1, 1, C.shine);
  },
  key: (p) => {
    spans(p, C.gold, [[1, 5, 10], [2, 4, 4], [2, 11, 11], [3, 4, 4], [3, 11, 11], [4, 4, 4], [4, 11, 11], [5, 4, 4], [5, 11, 11], [6, 5, 10]]);
    p.r(7, 3, 2, 2, p.accent);
    p.r(7, 7, 2, 8, C.gold);
    p.r(9, 11, 2, 1, C.gold);
    p.r(9, 13, 3, 1, C.gold);
  },
  "crowned-heart": (p) => {
    p.r(5, 1, 6, 2, C.gold);
    p.r(5, 0, 1, 1, C.gold);
    p.r(7, 0, 2, 1, C.gold);
    p.r(10, 0, 1, 1, C.gold);
    spans(p, p.accent, [[4, 3, 6], [4, 9, 12], [5, 2, 13], [6, 2, 13], [7, 2, 13], [8, 3, 12], [9, 4, 11], [10, 5, 10], [11, 6, 9], [12, 7, 8]]);
    p.r(4, 5, 2, 1, C.shine);
  },

  "chain-ring": (p) => {
    // An iron band of links, a link in the rarity's colour hung from the top.
    ringBand(p, C.iron, 7);
    for (const [x, y] of [[5, 7], [10, 7], [4, 10], [11, 10], [7, 13]]) p.r(x, y, 1, 1, C.steel);
    spans(p, p.accent, [[1, 7, 8], [2, 6, 6], [2, 9, 9], [3, 6, 6], [3, 9, 9], [4, 6, 6], [4, 9, 9], [5, 7, 8]]);
    p.r(7, 6, 2, 1, C.iron);
  },
  "hawser-ring": (p) => {
    // A thick band of laid rope, the strands on the slant, bound with a bead.
    thickBand(p, C.leather, 6);
    for (const [x, y] of [[5, 6], [9, 6], [3, 8], [12, 8], [3, 10], [12, 10], [5, 12], [9, 12]]) p.r(x, y, 1, 1, C.paper);
    p.r(7, 4, 2, 3, p.accent);
    p.r(7, 4, 1, 1, C.shine);
  },
  "signet-ring": (p) => {
    // A gold band with a flat face, a seal cut into it.
    ringBand(p, C.gold, 7);
    p.r(5, 3, 6, 5, C.gold);
    p.r(6, 4, 4, 3, p.accent);
    p.r(7, 5, 2, 1, p.shade);
    p.r(5, 3, 2, 1, C.shine);
  },
  "whalebone-ring": (p) => {
    // A broad bone band, notched, a sliver of colour set in its top.
    thickBand(p, C.bone, 6);
    for (const [x, y] of [[3, 9], [12, 9], [5, 12], [10, 12]]) p.r(x, y, 1, 1, C.paper);
    p.r(6, 6, 4, 1, p.accent);
  },
  "coral-ring": (p) => {
    // A gold band with a sprig of red coral on it, a pearl in the sprig.
    ringBand(p, C.gold, 8);
    const coral = "#e0604e";
    p.l(6, 8, 4, 4, coral);
    p.l(4, 4, 4, 2, coral);
    p.l(9, 8, 11, 4, coral);
    p.l(11, 4, 12, 2, coral);
    p.l(8, 8, 8, 3, coral);
    p.r(7, 5, 3, 2, p.accent);
    p.r(7, 5, 1, 1, C.shine);
  },
  "stormglass-ring": (p) => {
    // A silver band holding a tall drop of glass with a storm in it.
    ringBand(p, C.steel, 9);
    spans(p, p.accent, [[1, 7, 8], [2, 6, 9], [3, 6, 9], [4, 5, 10], [5, 5, 10], [6, 5, 10], [7, 6, 9], [8, 7, 8]]);
    for (const [x, y] of [[8, 2], [7, 3], [8, 4], [7, 5], [8, 6]]) p.r(x, y, 1, 1, C.shine);
  },
  "cutpurse-ring": (p) => {
    // A dark band with a little hooked blade on top, for a purse's strings.
    ringBand(p, "#4a4f5c", 7);
    p.l(8, 6, 11, 2, C.steel);
    p.l(9, 6, 12, 2, C.steel);
    p.r(12, 3, 1, 1, C.shine);
    p.r(5, 5, 2, 2, p.accent);
  },
  "seaglass-ring": (p) => {
    // A silver band and a worn chunk of sea glass.
    ringBand(p, C.steel, 8);
    spans(p, p.accent, [[2, 7, 9], [3, 5, 10], [4, 4, 10], [5, 5, 11], [6, 5, 10], [7, 6, 9]]);
    p.r(6, 3, 2, 1, C.shine);
    p.r(5, 4, 1, 1, C.shine);
  },
  "fiddlers-ring": (p) => {
    // A gold band crowned with a fiddle's curled scroll.
    ringBand(p, C.gold, 8);
    spans(p, C.wood, [[1, 7, 9], [2, 6, 6], [2, 10, 10], [3, 6, 6], [3, 10, 10], [4, 7, 7], [4, 10, 10], [5, 8, 9], [6, 8, 8], [7, 8, 8]]);
    p.r(7, 2, 3, 2, p.accent);
    p.r(7, 2, 1, 1, C.shine);
  },
  "hornpipe-bands": (p) => {
    // Two copper bands linked, one in the rarity's colour, and a note above.
    smallBand(p, 2, 8, "#c87a4a");
    smallBand(p, 7, 8, p.accent);
    p.r(9, 1, 1, 5, C.dark);
    p.r(10, 1, 2, 1, C.dark);
    p.r(11, 2, 1, 1, C.dark);
    p.r(7, 5, 3, 2, C.dark);
  },
  "knot-ring": (p) => {
    // A band of cord tied off in a fat knot on top.
    ringBand(p, C.leather, 8);
    spans(p, p.accent, [[2, 6, 9], [3, 5, 10], [4, 5, 10], [5, 5, 10], [6, 6, 9]]);
    p.l(6, 3, 9, 6, p.shade);
    p.l(9, 3, 7, 5, p.shade);
    p.r(6, 2, 1, 1, C.shine);
  },
  "ballast-stone": (p) => {
    // A smooth grey stone on a cord, bound round with a strip of colour.
    cord(p, C.leather);
    spans(p, "#7c8088", [[9, 6, 9], [10, 5, 10], [11, 4, 11], [12, 4, 11], [13, 5, 10], [14, 6, 9]]);
    p.r(4, 11, 8, 1, p.accent);
    p.r(6, 10, 1, 1, C.steel);
  },
  "anchor-pendant": (p) => {
    // A little anchor on a chain.
    cord(p, C.iron, 7);
    p.r(7, 7, 2, 2, p.accent);
    p.r(7, 9, 2, 5, p.accent);
    p.r(5, 10, 6, 1, C.iron);
    spans(p, p.accent, [[12, 3, 3], [12, 12, 12], [13, 4, 5], [13, 10, 11], [14, 6, 9]]);
    p.r(7, 9, 1, 4, C.shine);
  },
  "shell-necklace": (p) => {
    // A string of little shells, a scallop in the middle.
    cord(p, C.paper);
    for (const [x, y] of [[4, 2], [5, 4], [6, 6], [11, 2], [10, 4], [9, 6]]) p.r(x, y, 1, 1, "#f2b8a8");
    spans(p, p.accent, [[9, 7, 8], [10, 6, 9], [11, 5, 10], [12, 5, 10], [13, 6, 9]]);
    p.r(6, 11, 1, 2, p.shade);
    p.r(9, 11, 1, 2, p.shade);
    p.r(7, 14, 2, 1, "#f2b8a8");
  },
  "driftwood-charm": (p) => {
    // A twist of driftwood on a cord, a bead where it hangs.
    cord(p, C.leather);
    p.r(7, 9, 2, 2, p.accent);
    p.r(3, 11, 10, 2, C.wood);
    p.r(3, 12, 10, 1, C.bark);
    p.r(5, 13, 3, 1, C.bark);
    p.r(10, 10, 2, 1, C.wood);
    p.r(4, 11, 2, 1, C.paper);
  },
  "star-locket": (p) => {
    // A round gold locket with a star on its lid.
    cord(p, C.gold);
    spans(p, C.gold, [[9, 6, 9], [10, 5, 10], [11, 4, 11], [12, 4, 11], [13, 5, 10], [14, 6, 9]]);
    p.r(7, 10, 2, 4, p.accent);
    p.r(5, 11, 6, 2, p.accent);
    p.r(7, 11, 1, 1, C.shine);
  },
  "storm-pendant": (p) => {
    // A bolt of lightning on a chain.
    cord(p, C.iron);
    spans(p, p.accent, [[8, 8, 10], [9, 7, 9], [10, 6, 8], [11, 6, 10], [12, 8, 9], [13, 7, 8], [14, 7, 7]]);
    p.r(8, 8, 1, 1, C.shine);
    p.r(7, 11, 1, 1, C.shine);
  },
  compass: (p) => {
    // A brass compass on a chain, its needle in the rarity's colour.
    cord(p, C.gold, 7);
    p.r(7, 7, 2, 2, C.gold);
    spans(p, C.gold, [[9, 6, 9], [10, 5, 10], [11, 4, 11], [12, 4, 11], [13, 5, 10], [14, 6, 9]]);
    spans(p, C.paper, [[10, 6, 9], [11, 5, 10], [12, 5, 10], [13, 6, 9]]);
    p.r(7, 10, 1, 2, p.accent);
    p.r(8, 12, 1, 2, C.dark);
  },
  scrimshaw: (p) => {
    // A whale's tooth, carved with a ship in coloured lines.
    cord(p, C.leather);
    spans(p, C.bone, [[9, 6, 9], [10, 6, 10], [11, 6, 10], [12, 7, 10], [13, 8, 10], [14, 9, 10], [15, 10, 10]]);
    p.l(6, 10, 9, 13, p.accent);
    p.r(7, 11, 1, 1, p.accent);
    p.r(9, 10, 1, 2, p.shade);
  },
  "tin-whistle": (p) => {
    // A tin whistle on a cord, a band of colour at its mouth.
    cord(p, C.leather);
    p.r(2, 10, 12, 2, C.steel);
    p.r(2, 10, 10, 1, C.shine);
    for (const x of [4, 6, 8]) p.r(x, 10, 1, 1, C.dark);
    p.r(12, 9, 2, 4, p.accent);
  },
  medallion: (p) => {
    // A broad gold medallion, a disc of colour in its middle.
    cord(p, C.gold, 7);
    spans(p, C.gold, [[8, 6, 9], [9, 5, 10], [10, 4, 11], [11, 4, 11], [12, 4, 11], [13, 5, 10], [14, 6, 9]]);
    spans(p, p.accent, [[10, 6, 9], [11, 6, 9], [12, 6, 9]]);
    p.r(6, 9, 1, 1, C.shine);
    p.r(7, 10, 1, 1, C.shine);
  },

  "wading-boots": (p) => {
    // Wading Boots: tall green waterproof boots up past the knee, the top turned down, a band of the accent below it.
    const [rub, lit, sole] = ["#3e5a48", "#557a62", "#26352c"];
    p.r(5, 2, 5, 9, rub);
    p.r(4, 0, 7, 3, lit);
    p.r(4, 3, 7, 1, p.accent);
    p.r(6, 4, 1, 6, lit);
    p.r(5, 10, 9, 3, rub);
    p.r(11, 10, 2, 1, lit);
    p.r(4, 13, 11, 1, sole);
  },
  "dockhands-boots": (p) => {
    // Dockhand's Boots: broad dark work boots to the ankle, a rolled cuff, an iron cap over the toe, a strap of the
    // accent buckled across the instep, on a thick sole.
    const [hide, cuff, sole] = ["#4a3a2c", "#6a5440", "#211b17"];
    p.r(5, 4, 6, 7, hide);
    p.r(4, 3, 8, 2, cuff);
    p.r(5, 10, 9, 3, hide);
    p.r(12, 10, 2, 2, C.iron);
    p.r(12, 10, 1, 1, C.steel);
    p.r(5, 8, 6, 1, p.accent);
    p.r(9, 8, 1, 1, C.gold);
    p.r(4, 13, 11, 2, sole);
  },
  "hobnail-boots": (p) => {
    // Hobnail Boots: stout brown boots laced in the accent, iron nail heads all along the thick sole.
    const [brown, lit, collar] = ["#6a4a30", "#86603e", "#4e3622"];
    p.r(5, 4, 5, 7, brown);
    p.r(4, 3, 7, 2, collar);
    p.r(5, 10, 9, 3, brown);
    p.r(10, 10, 3, 1, lit);
    for (const y of [5, 7, 9]) p.r(8, y, 2, 1, p.accent);
    p.r(4, 13, 11, 1, C.dark);
    for (const x of [4, 6, 8, 10, 12, 14]) p.r(x, 14, 1, 1, C.steel);
  },
  "reef-walkers": (p) => {
    // Reef Walkers: snug sea-green shoes on a pale ridged sole, a strap of the accent over the instep with a shell on it.
    const [sea, lit, sole, ridge] = ["#3f8f8a", "#5fb3ab", "#d9d0b8", "#b8ac8e"];
    spans(p, sea, [[8, 2, 7], [9, 2, 11], [10, 2, 13], [11, 2, 14]]);
    p.r(3, 8, 4, 1, C.dark);
    p.r(3, 9, 3, 1, lit);
    p.r(11, 10, 2, 1, lit);
    p.r(8, 8, 2, 4, p.accent);
    p.r(8, 7, 2, 1, "#f2b8a8");
    p.r(2, 12, 13, 2, sole);
    for (let x = 3; x <= 14; x += 2) p.r(x, 13, 1, 1, ridge);
  },
  "storm-slippers": (p) => {
    // Storm Slippers: soft slate slippers, the toe pointed and curled up, a zigzag of the accent stitched along the side.
    const [blue, lit, sole] = ["#3a4466", "#56628a", "#262c44"];
    spans(p, blue, [[8, 3, 7], [9, 2, 10], [10, 2, 12], [11, 2, 13], [12, 3, 13]]);
    p.r(13, 10, 1, 1, blue);
    p.r(14, 7, 1, 4, blue);
    p.r(13, 6, 1, 1, p.accent);
    p.r(3, 8, 4, 1, C.dark);
    p.r(3, 9, 3, 1, lit);
    for (let x = 4; x <= 11; x++) p.r(x, x % 2 ? 10 : 11, 1, 1, p.accent);
    p.r(3, 13, 11, 1, sole);
  },
  "felt-boots": (p) => {
    // Felt Boots: thick grey felt boots to mid-calf with no seams, a pale cuff, and an embroidered band of the accent.
    const [felt, lit, dark] = ["#a49c90", "#bfb8ad", "#837b70"];
    p.r(5, 2, 6, 9, felt);
    p.r(4, 1, 8, 2, lit);
    p.r(5, 5, 6, 2, p.accent);
    p.r(6, 5, 1, 1, p.shade);
    p.r(9, 6, 1, 1, p.shade);
    p.r(7, 3, 1, 2, lit);
    p.r(5, 10, 9, 3, felt);
    p.r(13, 11, 1, 1, felt);
    p.r(10, 10, 2, 1, lit);
    p.r(4, 13, 11, 1, dark);
  },
  "dancing-shoes": (p) => {
    // Dancing Shoes: light cream shoes on a thin sole, ribbons of the accent crossed up the ankle.
    const [cream, lit] = ["#e8dcc8", "#f6efe2"];
    spans(p, cream, [[10, 3, 10], [11, 3, 13], [12, 3, 14]]);
    p.r(6, 11, 5, 1, lit);
    p.r(3, 13, 12, 1, C.bark);
    p.r(3, 14, 2, 1, C.bark);
    p.l(4, 9, 8, 5, p.accent);
    p.l(8, 9, 4, 5, p.accent);
    p.l(4, 5, 8, 1, p.accent);
    p.l(8, 5, 4, 1, p.accent);
  },
  "plated-tassets": (p) => {
    // Plated Tassets: steel lames hung from the belt over each thigh, lapping one another, edged in the accent, over
    // dark leather; steel knees and shins below.
    const leather = "#4a3a2c";
    p.r(4, 1, 8, 2, C.hide);
    p.r(7, 1, 2, 2, C.gold);
    p.r(4, 3, 8, 3, leather);
    p.r(4, 6, 3, 9, leather);
    p.r(9, 6, 3, 9, leather);
    for (const x0 of [3, 9]) {
      p.r(x0, 3, 4, 2, C.steel);
      p.r(x0, 5, 4, 2, C.iron);
      p.r(x0, 7, 4, 2, C.steel);
      p.r(x0, 9, 4, 1, p.accent);
      p.r(x0, 3, 1, 1, C.shine);
    }
    p.r(4, 11, 3, 1, C.steel);
    p.r(9, 11, 3, 1, C.steel);
    p.r(5, 12, 1, 3, C.iron);
    p.r(10, 12, 1, 3, C.iron);
  },
  "mail-chausses": (p) => {
    // Mail Chausses: mail from the waist to the ankle, the rings in a checker, gartered below the knee in the accent.
    const [mail, dark] = ["#9aa3ae", "#6e7782"];
    p.r(4, 1, 8, 2, C.leather);
    p.r(7, 1, 2, 2, C.gold);
    const leg = (x0: number, y0: number, w: number, h: number) => {
      for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) p.r(x, y, 1, 1, (x + y) % 2 ? dark : mail);
    };
    leg(4, 3, 8, 3);
    leg(4, 6, 3, 9);
    leg(9, 6, 3, 9);
    p.r(4, 10, 3, 1, p.accent);
    p.r(9, 10, 3, 1, p.accent);
  },
  "oilskin-trousers": (p) => {
    // Oilskin Trousers: loose yellow oilskin, shining, held up by braces of the accent, the cuffs turned up.
    const [oil, lit, dark] = ["#d8b13a", "#ecc95a", "#b08a24"];
    p.r(4, 2, 8, 4, oil);
    p.r(3, 6, 10, 1, oil);
    p.r(3, 7, 4, 6, oil);
    p.r(9, 7, 4, 6, oil);
    p.r(3, 13, 4, 2, dark);
    p.r(9, 13, 4, 2, dark);
    p.r(4, 7, 1, 5, lit);
    p.r(10, 7, 1, 5, lit);
    p.r(5, 3, 2, 1, lit);
    p.r(10, 9, 2, 2, dark);
    p.r(5, 0, 1, 3, p.accent);
    p.r(10, 0, 1, 3, p.accent);
    p.r(5, 3, 1, 1, C.gold);
    p.r(10, 3, 1, 1, C.gold);
  },
  "tidepool-waders": (p) => {
    // Tidepool Waders: olive waders from the hip to the boot in one piece, worn patches at the knee, held up by straps
    // of the accent buckled at the top.
    const [wade, lit, dark] = ["#5c6b4a", "#73855d", "#454f37"];
    p.r(4, 2, 8, 4, wade);
    p.r(3, 6, 10, 1, wade);
    p.r(3, 7, 4, 5, wade);
    p.r(9, 7, 4, 5, wade);
    p.r(3, 12, 4, 3, dark);
    p.r(9, 12, 4, 3, dark);
    p.r(4, 9, 2, 2, dark);
    p.r(10, 9, 2, 2, dark);
    p.r(4, 7, 1, 2, lit);
    p.r(4, 0, 1, 2, p.accent);
    p.r(11, 0, 1, 2, p.accent);
    p.r(4, 2, 1, 1, C.gold);
    p.r(11, 2, 1, 1, C.gold);
  },
  "star-hose": (p) => {
    // Astronomer's Hose: close-fitting indigo hose scattered with little gold stars, a band of the accent at each knee.
    const ind = "#2c2a5a";
    p.r(4, 1, 8, 2, C.hide);
    p.r(4, 3, 8, 3, ind);
    p.r(4, 6, 3, 9, ind);
    p.r(9, 6, 3, 9, ind);
    for (const [x, y] of [[5, 4], [9, 3], [10, 7], [5, 7], [4, 12], [10, 13], [6, 14], [11, 11]]) p.r(x, y, 1, 1, C.gold);
    p.r(9, 3, 1, 1, C.shine);
    p.r(4, 10, 3, 1, p.accent);
    p.r(9, 10, 3, 1, p.accent);
  },
  "stormcloth-trousers": (p) => {
    // Stormcloth Trousers: dark slate trousers with a bolt of the accent zigzagging down the outside of each leg.
    const [slate, lit] = ["#3c4250", "#525a6c"];
    p.r(4, 1, 8, 2, "#2a2d36");
    p.r(7, 1, 2, 2, C.steel);
    p.r(4, 3, 8, 3, slate);
    p.r(3, 6, 4, 9, slate);
    p.r(9, 6, 4, 9, slate);
    p.r(5, 6, 1, 8, lit);
    p.r(10, 6, 1, 8, lit);
    for (let y = 4; y <= 14; y++) {
      p.r(y % 2 ? 3 : 4, y, 1, 1, p.accent);
      p.r(y % 2 ? 12 : 11, y, 1, 1, p.accent);
    }
  },
  "padded-trousers": (p) => {
    // Padded Trousers: thick quilted trousers in pale brown, the quilting in rows, patched at the knees in the accent.
    const [pad, lit, dark] = ["#b39a72", "#c9b089", "#957d58"];
    p.r(4, 1, 8, 2, C.leather);
    p.r(4, 3, 8, 3, pad);
    p.r(3, 6, 4, 9, pad);
    p.r(9, 6, 4, 9, pad);
    for (const y of [4, 7, 11, 13]) {
      if (y < 6) p.r(4, y, 8, 1, dark);
      else {
        p.r(3, y, 4, 1, dark);
        p.r(9, y, 4, 1, dark);
      }
    }
    p.r(4, 8, 2, 2, p.accent);
    p.r(10, 8, 2, 2, p.accent);
    p.r(4, 5, 2, 1, lit);
  },
  "boarding-helm": (p) => {
    // The Boarding Helm: a steel morion, a tall comb over its crown and its brim swept up to a point front and back,
    // a plume of the accent at the side.
    spans(p, C.steel, [[1, 7, 8], [2, 6, 9], [3, 5, 10], [4, 4, 11], [5, 3, 12], [6, 3, 12], [7, 3, 12], [8, 3, 12]]);
    p.r(7, 1, 1, 3, C.shine);
    p.r(5, 4, 2, 1, C.shine);
    spans(p, C.iron, [[6, 0, 0], [6, 15, 15], [7, 0, 1], [7, 14, 15], [8, 0, 2], [8, 13, 15], [9, 1, 14]]);
    for (const x of [4, 7, 10]) p.r(x, 8, 1, 1, C.gold);
    spans(p, p.accent, [[1, 12, 13], [2, 12, 14], [3, 13, 14], [4, 13, 13]]);
  },
  "kettle-helm": (p) => {
    // The Kettle Helm: a round steel cap with a broad brim all round, a band of the accent, and a leather chin strap.
    spans(p, C.steel, [[2, 6, 9], [3, 4, 11], [4, 3, 12], [5, 3, 12], [6, 3, 12], [7, 3, 12]]);
    p.r(5, 3, 2, 1, C.shine);
    p.r(7, 1, 2, 1, C.iron);
    p.r(3, 8, 10, 1, p.accent);
    p.r(0, 9, 16, 1, C.steel);
    p.r(0, 10, 16, 1, C.iron);
    spans(p, C.leather, [[11, 4, 4], [11, 11, 11], [12, 4, 4], [12, 11, 11], [13, 5, 5], [13, 10, 10], [14, 6, 9]]);
    p.r(7, 14, 2, 1, C.gold);
  },
  "keepers-cap": (p) => {
    // The Lightkeeper's Cap: a white-topped peaked cap with a dark band and a gold cord, a little gold lighthouse on
    // the front with its lamp in the accent.
    const [white, lit, band] = ["#e8e4da", "#ffffff", "#2a2a34"];
    spans(p, white, [[3, 4, 11], [4, 2, 13], [5, 2, 13], [6, 3, 12]]);
    p.r(4, 3, 6, 1, lit);
    p.r(3, 7, 10, 2, band);
    p.r(3, 9, 10, 1, C.gold);
    spans(p, C.dark, [[10, 3, 12], [11, 4, 11]]);
    p.r(7, 6, 2, 3, C.gold);
    p.r(7, 5, 2, 1, p.accent);
  },
  souwester: (p) => {
    // The Sou'wester: a yellow oilskin rain hat, its brim short at the front and long and sloping down behind, a
    // band of the accent round it.
    const [oil, lit, dark] = ["#d8b13a", "#ecc95a", "#b08a24"];
    spans(p, oil, [[3, 5, 10], [4, 4, 11], [5, 4, 11], [6, 4, 11], [7, 4, 11]]);
    p.r(5, 4, 2, 1, lit);
    p.r(7, 3, 1, 5, dark);
    p.r(4, 8, 8, 1, p.accent);
    spans(p, oil, [[9, 2, 13], [10, 1, 15], [11, 9, 15], [12, 11, 15]]);
    spans(p, dark, [[11, 2, 8], [12, 13, 15]]);
    p.r(4, 12, 1, 3, dark);
  },
  "smugglers-cowl": (p) => {
    // The Smuggler's Cowl: a deep charcoal hood, its opening lined in the accent, a scarf drawn up over the mouth so
    // only the eyes show.
    const [cloth, deep, scarf] = ["#3a3644", "#2a2733", "#5a5466"];
    spans(p, cloth, [[0, 7, 8], [1, 6, 9], [2, 5, 10], [3, 4, 11], [4, 4, 11], [5, 4, 11], [6, 4, 11], [7, 4, 11], [8, 4, 11], [9, 4, 11], [10, 4, 11], [11, 3, 12]]);
    spans(p, deep, [[12, 2, 13], [13, 2, 13], [14, 3, 12]]);
    spans(p, p.accent, [[4, 6, 9], [5, 5, 10], [6, 5, 10], [7, 5, 10], [8, 5, 10], [9, 5, 10], [10, 6, 9]]);
    spans(p, C.dark, [[5, 6, 9], [6, 6, 9], [7, 6, 9]]);
    p.r(6, 6, 1, 1, C.shine);
    p.r(9, 6, 1, 1, C.shine);
    spans(p, scarf, [[8, 5, 10], [9, 5, 10], [10, 6, 9], [11, 6, 9]]);
  },
  "watch-cap": (p) => {
    // The Watch Cap: a snug knitted cap with a deep turned-up cuff, a stripe of the accent round it.
    const [knit, cuff, rib] = ["#3a4a5e", "#4b5d74", "#2c3a4c"];
    spans(p, knit, [[2, 6, 9], [3, 4, 11], [4, 3, 12], [5, 3, 12], [6, 3, 12], [7, 3, 12]]);
    for (let x = 4; x <= 11; x += 2) p.r(x, 3, 1, 5, rib);
    p.r(2, 8, 12, 4, cuff);
    for (let x = 3; x <= 12; x += 2) p.r(x, 8, 1, 4, rib);
    p.r(2, 9, 12, 1, p.accent);
  },
  "feathered-cap": (p) => {
    // The Feathered Cap: a soft green cap with a narrow brim and a gold band, a long feather of the accent sweeping
    // up behind.
    const [green, brim] = ["#2f6a4a", "#24543a"];
    spans(p, green, [[5, 3, 10], [6, 2, 11], [7, 2, 12], [8, 2, 12]]);
    p.r(4, 6, 3, 1, "#3f8460");
    p.r(1, 9, 13, 2, brim);
    p.r(2, 8, 11, 1, C.gold);
    p.l(9, 7, 15, 0, p.accent);
    p.l(10, 7, 15, 1, p.accent);
    p.l(9, 6, 14, 0, p.shade);
    p.r(9, 7, 1, 1, C.paper);
  },
  "shanty-beret": (p) => {
    // The Shanty Beret: a wide soft beret of deep red, worn flat and tipped to one side, a pompom of the accent on top.
    const [ber, lit, dark] = ["#7a2f3a", "#94404c", "#5a2029"];
    spans(p, ber, [[4, 3, 11], [5, 1, 14], [6, 0, 15], [7, 0, 15], [8, 1, 14]]);
    p.r(3, 5, 3, 1, lit);
    p.r(3, 9, 10, 2, dark);
    p.r(7, 1, 3, 3, p.accent);
    p.r(7, 1, 1, 1, C.shine);
  },
  brigandine: (p) => {
    // The Boarding Brigandine: a coat of deep red cloth riveted in rows of brass over the plates inside it, over mail
    // sleeves, a dark belt with a buckle of the accent.
    const [red, deep, course] = ["#7a2a2a", "#5a1e1e", "#6f7888"];
    p.r(2, 4, 2, 6, C.iron);
    p.r(12, 4, 2, 6, C.iron);
    p.r(2, 8, 2, 1, course);
    p.r(12, 8, 2, 1, course);
    p.r(2, 2, 4, 3, red);
    p.r(10, 2, 4, 3, red);
    p.r(4, 3, 8, 11, red);
    p.r(6, 2, 4, 1, C.dark);
    for (const y of [4, 6, 8, 12]) for (const x of [5, 7, 8, 10]) p.r(x, y, 1, 1, C.gold);
    p.r(4, 10, 8, 1, C.dark);
    p.r(7, 10, 2, 1, p.accent);
    p.r(4, 13, 8, 1, deep);
    p.r(4, 14, 8, 1, C.iron);
  },
  "keepers-coat": (p) => {
    // The Lightkeeper's Coat: a long navy coat, double-breasted with brass buttons, a stand-up collar, piped down the
    // front in the accent, gold at the cuffs.
    const [navy, lit, deep] = ["#2a3550", "#3a4a6c", "#1e2740"];
    p.r(4, 3, 8, 12, navy);
    p.r(2, 4, 2, 7, navy);
    p.r(12, 4, 2, 7, navy);
    p.r(2, 10, 2, 1, C.gold);
    p.r(12, 10, 2, 1, C.gold);
    p.r(3, 3, 10, 1, lit);
    p.r(6, 1, 4, 2, deep);
    for (const y of [5, 7, 9]) {
      p.r(6, y, 1, 1, C.gold);
      p.r(9, y, 1, 1, C.gold);
    }
    p.r(8, 4, 1, 8, p.accent);
    p.r(7, 12, 2, 3, deep);
  },
  "kelp-robe": (p) => {
    // The Kelpweave Robe: a long robe woven of kelp, dark strands hanging down it, wide sleeves, a shell clasp at the
    // collar with a pearl of the accent.
    const [kelp, dark] = ["#3f5a34", "#2c4224"];
    p.r(4, 3, 8, 12, kelp);
    p.r(3, 13, 10, 2, kelp);
    spans(p, kelp, [[4, 2, 3], [5, 1, 3], [6, 1, 3], [7, 0, 3], [8, 0, 3], [9, 0, 3], [4, 12, 13], [5, 12, 14], [6, 12, 14], [7, 12, 15], [8, 12, 15], [9, 12, 15]]);
    for (const [x, y] of [[5, 7], [7, 8], [9, 6], [10, 9], [1, 8], [14, 8]]) p.r(x, y, 1, 15 - y, dark);
    p.r(5, 2, 6, 2, dark);
    p.r(7, 4, 2, 2, "#f0dcc8");
    p.r(8, 5, 1, 1, p.accent);
  },
  "star-robe": (p) => {
    // The Stargazer's Robe: a long indigo robe scattered with gold stars, wide sleeves, a gold cord at the waist and a
    // crescent of the accent at the chest.
    const [ind, lit] = ["#2a2858", "#3c3a7a"];
    p.r(4, 3, 8, 12, ind);
    p.r(3, 12, 10, 3, ind);
    spans(p, ind, [[4, 2, 3], [5, 1, 3], [6, 1, 3], [7, 0, 3], [8, 0, 3], [9, 0, 3], [4, 12, 13], [5, 12, 14], [6, 12, 14], [7, 12, 15], [8, 12, 15], [9, 12, 15]]);
    p.r(6, 2, 4, 1, lit);
    p.r(4, 8, 8, 1, C.gold);
    p.r(6, 9, 1, 3, C.gold);
    for (const [x, y] of [[5, 5], [10, 4], [9, 11], [4, 12], [11, 13], [1, 7], [14, 8], [6, 13]]) p.r(x, y, 1, 1, C.gold);
    p.r(7, 4, 2, 2, p.accent);
    p.r(8, 4, 1, 1, ind);
  },
  "storm-mantle": (p) => {
    // The Stormcaller's Mantle: a long slate robe under a short cape, a bolt of the accent zigzagging down its front.
    const [slate, lit, deep] = ["#3a4052", "#525a6e", "#2a2f3e"];
    p.r(4, 5, 8, 10, slate);
    p.r(2, 5, 2, 6, slate);
    p.r(12, 5, 2, 6, slate);
    p.r(2, 10, 2, 1, p.accent);
    p.r(12, 10, 2, 1, p.accent);
    spans(p, lit, [[2, 4, 11], [3, 3, 12], [4, 2, 13], [5, 2, 13]]);
    p.r(2, 6, 12, 1, deep);
    p.r(6, 0, 4, 2, deep);
    p.r(7, 2, 2, 1, C.steel);
    for (let y = 7; y <= 14; y++) p.r(y % 2 ? 7 : 8, y, 1, 1, p.accent);
  },
  "frock-coat": (p) => {
    // The Smuggler's Frock Coat: a long dark wine-red coat edged in gold, open over a waistcoat of the accent, deep
    // turned-back cuffs and a white jabot at the throat.
    const [frock, deep] = ["#3a2228", "#2a181c"];
    p.r(4, 3, 8, 12, frock);
    p.r(2, 4, 2, 7, frock);
    p.r(12, 4, 2, 7, frock);
    p.r(1, 9, 3, 2, deep);
    p.r(12, 9, 3, 2, deep);
    p.r(1, 9, 3, 1, C.gold);
    p.r(12, 9, 3, 1, C.gold);
    spans(p, p.accent, [[4, 7, 8], [5, 6, 9], [6, 6, 9], [7, 6, 9], [8, 6, 9], [9, 6, 9], [10, 6, 9]]);
    for (const y of [6, 8, 10]) p.r(7, y, 1, 1, C.gold);
    p.l(5, 3, 5, 11, C.gold);
    p.l(10, 3, 10, 11, C.gold);
    p.r(7, 2, 2, 2, "#f0ebe0");
    p.r(7, 12, 2, 3, deep);
  },
  doublet: (p) => {
    // The Minstrel's Doublet: a short mustard doublet slashed to show the accent beneath, puffed sleeves slashed to
    // match, a short skirt at the waist and a white ruff.
    const [mus, deep] = ["#c48a2a", "#9a6a1e"];
    p.r(4, 3, 8, 9, mus);
    p.r(3, 12, 10, 2, deep);
    spans(p, mus, [[3, 1, 3], [4, 0, 3], [5, 0, 3], [6, 1, 3], [3, 12, 14], [4, 12, 15], [5, 12, 15], [6, 12, 14]]);
    p.r(1, 7, 2, 4, deep);
    p.r(13, 7, 2, 4, deep);
    for (const x of [5, 10]) for (const y of [4, 8]) p.r(x, y, 1, 2, p.accent);
    p.r(1, 4, 1, 2, p.accent);
    p.r(14, 4, 1, 2, p.accent);
    for (const y of [4, 6, 8, 10]) p.r(7, y, 2, 1, C.gold);
    spans(p, "#f0ebe0", [[1, 5, 10], [2, 4, 11]]);
  },
  "hatch-shield": (p) => {
    // The Hatch-Cover Shield: a square grating off a ship's hatch, its frame bound at the corners in iron, a ring of
    // the accent at its middle to pull it by.
    const [wood, lit, dark] = ["#8a5a2b", "#a8743c", "#3a2a1a"];
    p.r(2, 2, 12, 12, dark);
    for (const x of [5, 7, 9]) p.r(x, 4, 1, 8, lit);
    for (const y of [5, 7, 9]) p.r(4, y, 8, 1, wood);
    p.r(2, 2, 12, 2, wood);
    p.r(2, 12, 12, 2, wood);
    p.r(2, 2, 2, 12, wood);
    p.r(12, 2, 2, 12, wood);
    for (const [x, y] of [[2, 2], [12, 2], [2, 12], [12, 12]]) p.r(x, y, 2, 2, C.iron);
    p.r(7, 7, 2, 2, p.accent);
    p.r(3, 2, 1, 1, C.steel);
  },
  "signal-lantern": (p) => {
    // The Signal Lantern: a brass lantern on a bail, its glass lit in the accent.
    spans(p, C.iron, [[0, 6, 9], [1, 5, 5], [1, 10, 10], [2, 5, 5], [2, 10, 10]]);
    spans(p, C.gold, [[3, 5, 10], [4, 4, 11]]);
    p.r(5, 5, 6, 6, p.accent);
    p.r(6, 6, 1, 3, C.shine);
    p.r(4, 5, 1, 6, C.gold);
    p.r(11, 5, 1, 6, C.gold);
    p.r(7, 5, 2, 6, p.shade);
    p.r(4, 11, 8, 2, C.gold);
    p.r(5, 13, 6, 1, "#a07a22");
  },
  lifebuoy: (p) => {
    // The Lifebuoy: a ring in red and white quarters, a grab line of the accent round it.
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const d = Math.hypot(x - 7.5, y - 7.5);
      if (d < 3 || d > 7.2) continue;
      if (d > 6.4) {
        if ((x + y) % 3 === 0) p.r(x, y, 1, 1, p.accent);
        continue;
      }
      const q = Math.floor((Math.atan2(y - 7.5, x - 7.5) + Math.PI * 1.25) / (Math.PI / 2)) % 2;
      p.r(x, y, 1, 1, q ? "#f2ede0" : "#d23a30");
    }
  },
  conch: (p) => {
    // The Conch Shell: a pale spiral shell ridged round, its lip in the accent.
    const [shell, ridge] = ["#f0dcc8", "#cdb594"];
    spans(p, shell, [[1, 10, 11], [2, 9, 12], [3, 8, 12], [4, 7, 13], [5, 6, 13], [6, 5, 13], [7, 4, 12], [8, 3, 12], [9, 3, 11], [10, 3, 10], [11, 3, 9], [12, 4, 8], [13, 5, 7]]);
    p.l(7, 4, 12, 9, ridge);
    p.l(9, 2, 13, 6, ridge);
    p.r(13, 4, 2, 1, shell);
    p.r(4, 6, 1, 1, shell);
    spans(p, p.accent, [[9, 5, 7], [10, 4, 8], [11, 4, 7], [12, 5, 6]]);
  },
  spyglass: (p) => {
    // The Spyglass: a brass telescope drawn out, its grip wrapped in leather, its lens in the accent.
    for (let i = 0; i < 12; i++) p.r(2 + i, 12 - i, 2, 2, i < 4 ? C.gold : i < 8 ? C.leather : C.steel);
    for (const i of [3, 7]) p.r(2 + i, 12 - i, 2, 2, "#a07a22");
    p.r(13, 0, 2, 2, p.accent);
    p.r(1, 13, 2, 2, C.dark);
  },
  "bottled-storm": (p) => {
    // The Bottled Storm: a stoppered bottle of dark glass with a storm cloud in it and a bolt of the accent.
    const [glass, cloud] = ["#2c3a52", "#5a6478"];
    p.r(6, 0, 4, 2, "#b88a5a");
    p.r(6, 2, 4, 1, p.accent);
    p.r(6, 3, 4, 1, glass);
    spans(p, glass, [[4, 4, 11], [5, 3, 12], [6, 3, 12], [7, 3, 12], [8, 3, 12], [9, 3, 12], [10, 3, 12], [11, 3, 12], [12, 3, 12], [13, 3, 12], [14, 4, 11]]);
    spans(p, cloud, [[5, 6, 9], [6, 4, 11], [7, 5, 10]]);
    for (const [x, y] of [[8, 8], [8, 9], [7, 10], [7, 11], [8, 12]]) p.r(x, y, 1, 1, p.accent);
    p.r(4, 8, 1, 4, "#4a5a76");
  },
  "cursed-doubloon": (p) => {
    // The Cursed Doubloon: a fat gold coin stamped with a skull, a glow of the accent about it.
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const d = Math.hypot(x - 7.5, y - 7.5);
      if (d < 5.6) p.r(x, y, 1, 1, d > 4.6 ? "#b8891f" : C.gold);
      else if (d < 6.8 && (x + y) % 2 === 0) p.r(x, y, 1, 1, p.accent);
    }
    p.r(6, 5, 4, 3, C.bone);
    p.r(7, 8, 2, 2, C.bone);
    p.r(6, 6, 1, 1, C.dark);
    p.r(9, 6, 1, 1, C.dark);
    p.r(5, 4, 1, 1, C.shine);
  },
  "message-bottle": (p) => {
    // The Message in a Bottle: a green bottle, its cork out, the rolled message poking from its neck tied in the accent.
    const [glass, lit] = ["#3f7a5a", "#6aa080"];
    p.r(7, 0, 2, 4, C.paper);
    p.r(7, 2, 2, 1, p.accent);
    p.r(6, 4, 4, 2, glass);
    spans(p, glass, [[6, 4, 11], [7, 3, 12], [8, 3, 12], [9, 3, 12], [10, 3, 12], [11, 3, 12], [12, 3, 12], [13, 3, 12], [14, 4, 11]]);
    p.r(5, 8, 6, 4, C.paper);
    p.r(5, 9, 6, 1, "#c9bfa6");
    p.r(4, 7, 1, 5, lit);
  },
  tambourine: (p) => {
    // The Tambourine: a wooden hoop with a skin across it, brass jingles round it, and ribbons of the accent.
    for (let y = 0; y < 14; y++) for (let x = 0; x < 16; x++) {
      const d = Math.hypot(x - 7.5, y - 6.5);
      if (d < 5) p.r(x, y, 1, 1, C.paper);
      else if (d < 6.6) p.r(x, y, 1, 1, "#a8743c");
    }
    for (const [x, y] of [[1, 6], [14, 6], [4, 1], [11, 1], [4, 11], [11, 11]]) p.r(x, y, 1, 2, C.gold);
    p.l(7, 13, 6, 15, p.accent);
    p.l(8, 13, 10, 15, p.accent);
  },
  "hand-drum": (p) => {
    // The Hand Drum: a small wooden drum, skins laced on with rope, a band of the accent round it.
    const [wood, rope] = ["#8a5a2b", "#c8a46a"];
    p.r(3, 5, 10, 8, wood);
    spans(p, C.paper, [[2, 5, 10], [3, 3, 12], [4, 3, 12], [5, 5, 10]]);
    for (let x = 3; x <= 12; x++) p.r(x, x % 2 ? 6 : 10, 1, 1, rope);
    for (let x = 3; x <= 12; x++) p.r(x, 8, 1, 1, x % 2 ? rope : wood);
    p.r(3, 11, 10, 1, p.accent);
    p.r(3, 12, 10, 1, C.bark);
    p.r(4, 13, 8, 1, C.bark);
  },
  // ---- hut materials ----
  "res-wood": (p) => {
    // Two stacked logs, cut ends to the right.
    const log = (x: number, y: number) => {
      p.r(x, y, 12, 5, C.wood);
      p.r(x, y, 9, 1, C.leather);
      p.r(x + 2, y + 2, 4, 1, C.bark);
      p.r(x + 9, y, 3, 5, C.paper);
      p.r(x + 10, y + 2, 1, 1, C.wood);
    };
    log(3, 2);
    log(1, 9);
  },
  "res-stone": (p) => {
    spans(p, C.iron, [[3, 6, 10], [4, 4, 12], [5, 3, 13], [6, 2, 13], [7, 2, 14], [8, 1, 14], [9, 1, 14], [10, 1, 14], [11, 2, 14], [12, 3, 13]]);
    spans(p, C.steel, [[4, 6, 9], [5, 4, 8], [6, 3, 5], [7, 3, 3]]);
    spans(p, "#646d7c", [[10, 9, 14], [11, 6, 14], [12, 3, 13]]);
    p.l(10, 5, 8, 8, C.dark);
    p.l(8, 8, 9, 10, C.dark);
  },
  "res-iron": (p) => ingot(p, C.steel, C.iron, "#646d7c", C.shine),
  "res-copper": (p) => ingot(p, "#e39a5c", "#c8743a", "#8f4d24", "#f6c79a"),
  "res-precious_metal": (p) => ingot(p, "#fff0a0", "#e6b832", "#a67c12", "#fffbe0"),
  "res-glass": (p) => {
    // A shard of glass: a pale slanted blade, a deeper edge down its right side and a bright glint.
    spans(p, "#bfe8f0", [[2, 8, 10], [3, 7, 11], [4, 6, 12], [5, 5, 12], [6, 5, 11], [7, 4, 11], [8, 4, 10], [9, 3, 9], [10, 3, 8], [11, 2, 6], [12, 2, 4]]);
    spans(p, "#7fbfd0", [[4, 11, 12], [5, 10, 12], [6, 9, 11], [7, 9, 11], [8, 8, 10], [9, 7, 9], [10, 6, 8]]);
    spans(p, "#f2fdff", [[3, 8, 9], [4, 7, 8], [5, 6, 7], [7, 5, 5]]);
    p.r(3, 11, 1, 1, "#f2fdff");
  },
  "res-cloth": (p) => {
    // A stack of folded cloth: a red fold on a cream one on a blue one, each lit along its top edge.
    p.r(2, 10, 12, 3, "#4a6fb0");
    p.r(2, 10, 12, 1, "#7f9fdc");
    p.r(2, 7, 12, 3, "#e8dcc0");
    p.r(2, 7, 12, 1, "#fbf4e2");
    p.r(3, 4, 11, 3, "#b8452f");
    p.r(3, 4, 11, 1, "#e07a62");
    p.r(2, 12, 12, 1, "#2f4a7a");
    p.r(2, 9, 12, 1, "#b8aa88");
  },
  "res-gem": (p) => {
    // A cut gem: a flat table on top, the crown's facets, and the pavilion tapering to a point.
    spans(p, "#ff9be8", [[3, 5, 10], [4, 4, 11], [5, 3, 12]]);
    spans(p, "#ff6fe0", [[6, 2, 13], [7, 3, 12], [8, 4, 11], [9, 5, 10], [10, 6, 9], [11, 7, 8]]);
    spans(p, "#c23fa8", [[6, 9, 13], [7, 9, 12], [8, 8, 11], [9, 8, 10], [10, 8, 9]]);
    spans(p, "#fff4fc", [[3, 6, 7], [4, 5, 5], [6, 4, 5]]);
    p.r(12, 1, 1, 1, "#fff4fc");
    p.r(13, 2, 1, 1, "#ff9be8");
  },
  "res-fur": (p) => {
    // A pelt stretched flat: four legs, a tail, darker along the spine.
    spans(p, C.leather, [[1, 6, 9], [2, 2, 3], [2, 5, 10], [2, 12, 13], [3, 2, 13], [4, 3, 12], [5, 4, 11], [6, 4, 11], [7, 4, 11], [8, 4, 11], [9, 3, 12], [10, 2, 13], [11, 2, 3], [11, 5, 10], [11, 12, 13], [12, 7, 8], [13, 7, 8], [14, 7, 7]]);
    p.r(7, 2, 2, 9, C.hide);
    spans(p, C.paper, [[4, 5, 5], [6, 10, 10], [8, 5, 5], [9, 10, 10]]);
  },
  "res-bone": (p) => {
    p.l(4, 10, 10, 4, C.bone);
    p.l(5, 11, 11, 5, C.bone);
    p.l(5, 10, 10, 5, C.shine);
    p.r(2, 9, 2, 2, C.bone);
    p.r(4, 12, 2, 2, C.bone);
    p.r(10, 2, 2, 2, C.bone);
    p.r(12, 4, 2, 2, C.bone);
    p.r(3, 11, 2, 2, C.bone);
    p.r(11, 3, 2, 2, C.bone);
  },

  "res-herbs": (p) => {
    // A tied bunch of leafy stems with a few small flowers.
    p.l(8, 15, 8, 6, "#3d6b2c");
    p.l(8, 13, 4, 6, "#3d6b2c");
    p.l(8, 13, 12, 6, "#3d6b2c");
    spans(p, "#4f8a3a", [[2, 6, 9], [3, 5, 10], [4, 3, 12], [5, 2, 13], [6, 2, 13], [7, 3, 12], [8, 5, 10]]);
    spans(p, "#6fae4a", [[3, 6, 8], [4, 4, 6], [5, 10, 12], [6, 7, 9]]);
    p.r(4, 2, 2, 2, "#c9a3e6");
    p.r(10, 1, 2, 2, "#c9a3e6");
    p.r(7, 0, 2, 2, C.paper);
    p.r(6, 11, 4, 2, C.leather);
  },
  "watering-can": (p) => {
    // A tin watering can: a round body, a handle over the top, and a long spout out to a rose.
    spans(p, "#8fa3ad", [[7, 6, 12], [8, 5, 13], [9, 5, 13], [10, 5, 13], [11, 5, 13], [12, 5, 13], [13, 6, 12]]);
    spans(p, "#c3d2d9", [[8, 6, 7], [9, 6, 6], [10, 6, 6]]);
    spans(p, "#6f828b", [[13, 6, 12], [12, 12, 13], [11, 13, 13]]);
    p.r(7, 3, 5, 1, "#6f828b");
    p.r(7, 3, 1, 4, "#6f828b");
    p.r(11, 3, 1, 4, "#6f828b");
    p.l(4, 11, 1, 6, "#8fa3ad");
    p.l(4, 12, 1, 7, "#6f828b");
    p.r(0, 4, 2, 3, "#c3d2d9");
    p.r(7, 9, 4, 1, p.accent);
  },
  "res-seeds": (p) => {
    // A paper packet of herb seed, its top folded over, a sprout drawn on the front and a few seeds spilt.
    p.r(3, 2, 10, 12, C.paper);
    p.r(3, 2, 10, 2, "#d9c7a0");
    p.r(3, 4, 10, 1, "#b89a64");
    p.r(4, 6, 8, 6, "#efe3c4");
    p.l(8, 11, 8, 7, "#3d6b2c");
    spans(p, "#6fae4a", [[7, 5, 7], [8, 4, 7], [7, 9, 11], [8, 9, 12]]);
    p.r(7, 6, 2, 1, "#c9a3e6");
    p.r(4, 13, 8, 1, "#b89a64");
    for (const [x, y] of [[12, 14], [14, 13], [13, 15]]) p.r(x, y, 1, 1, "#c8a25a");
  },
  "res-bonemeal": (p) => {
    // A clay bowl heaped with white bonemeal, a knuckle of bone not yet ground sticking out of it.
    spans(p, C.bone, [[6, 6, 9], [7, 4, 11], [8, 3, 12], [9, 2, 13]]);
    spans(p, C.shine, [[6, 7, 8], [7, 5, 7]]);
    p.r(10, 3, 3, 3, C.bone);
    p.r(11, 2, 2, 2, C.bone);
    spans(p, "#b8693a", [[10, 1, 14], [11, 2, 13], [12, 2, 13], [13, 3, 12], [14, 5, 10]]);
    spans(p, "#8a4a26", [[12, 2, 3], [13, 3, 4], [14, 5, 6]]);
    p.r(3, 11, 10, 1, "#d98a52");
  },
  "res-mushrooms": (p) => {
    // Two caps on pale stems, the near one larger.
    const shroom = (x: number, y: number, w: number) => {
      p.r(x + Math.floor(w / 2) - 1, y + 3, 2, 5, C.paper);
      spans(p, "#b8452f", [[y, x + 1, x + w - 2], [y + 1, x, x + w - 1], [y + 2, x, x + w - 1]]);
      p.r(x + 2, y, 1, 1, "#e07a5f");
      p.r(x + 1, y + 1, 1, 1, C.paper);
      p.r(x + w - 3, y + 1, 1, 1, C.paper);
    };
    shroom(8, 3, 7);
    shroom(1, 6, 9);
    p.r(1, 14, 14, 1, "#4f8a3a");
  },
  "res-slime": (p) => {
    // A wobbling glob of cave slime, dripping, with a shine on top and a bubble caught inside.
    spans(p, "#3f6212", [[13, 2, 13], [14, 3, 12]]);
    spans(p, "#65a30d", [[5, 6, 9], [6, 4, 11], [7, 3, 12], [8, 2, 13], [9, 2, 13], [10, 2, 13], [11, 2, 13], [12, 2, 13]]);
    spans(p, "#a3e635", [[6, 5, 7], [7, 4, 6], [8, 3, 4]]);
    p.r(9, 9, 2, 2, "#d9f99d");
    p.r(3, 13, 1, 2, "#65a30d");
    p.r(11, 13, 1, 3, "#65a30d");
  },

  // ---- interface ----
  hand: (p) => {
    p.r(5, 6, 7, 7, C.leather);
    p.r(5, 2, 1, 4, C.leather);
    p.r(7, 1, 1, 5, C.leather);
    p.r(9, 1, 1, 5, C.leather);
    p.r(11, 2, 1, 4, C.leather);
    p.r(3, 7, 2, 3, C.leather);
    p.r(5, 13, 7, 2, p.accent);
  },
  cash: (p) => {
    spans(p, C.gold, [[2, 5, 10], [3, 4, 11], [4, 3, 12], [5, 3, 12], [6, 3, 12], [7, 3, 12], [8, 3, 12], [9, 3, 12], [10, 3, 12], [11, 4, 11], [12, 5, 10]]);
    p.r(5, 3, 3, 1, C.shine);
    p.r(7, 5, 2, 6, C.wood);
    p.r(6, 6, 4, 1, C.wood);
    p.r(6, 9, 4, 1, C.wood);
  },

  // ---- pub, hut furniture and trophies (thingArt.ts) ----
  ...THING_ART,
  ...ACTION_ART,
};

/** A cast bar seen from above and in front: lit top face, darker front, a glint. */
/** A ring's band (as `ring` draws it), its top row at `y`. */
function ringBand(p: Pen, color: string, y = 6) {
  const rows: [number, number, number][] = [[0, 5, 10], [1, 4, 5], [1, 10, 11], [2, 4, 4], [2, 11, 11], [3, 4, 4], [3, 11, 11], [4, 4, 4], [4, 11, 11], [5, 4, 5], [5, 10, 11], [6, 5, 10]];
  spans(p, color, rows.map(([r, a, b]) => [r + y, a, b]));
}

/** A broad ring's band, two pixels thick, its top row at `y`. */
function thickBand(p: Pen, color: string, y = 6) {
  const rows: [number, number, number][] = [[0, 5, 10], [1, 4, 11], [2, 3, 5], [2, 10, 12], [3, 3, 4], [3, 11, 12], [4, 3, 4], [4, 11, 12], [5, 3, 5], [5, 10, 12], [6, 4, 11], [7, 5, 10]];
  spans(p, color, rows.map(([r, a, b]) => [r + y, a, b]));
}

/** A small band, seven pixels across, its top left at (x, y) (two of them make `linked-rings`). */
function smallBand(p: Pen, x: number, y: number, color: string) {
  spans(p, color, [[y, x + 1, x + 5], [y + 1, x, x], [y + 1, x + 6, x + 6], [y + 2, x, x], [y + 2, x + 6, x + 6], [y + 3, x, x], [y + 3, x + 6, x + 6], [y + 4, x, x], [y + 4, x + 6, x + 6], [y + 5, x + 1, x + 5]]);
}

/** A necklace's cord or chain, from the top corners down to meet over the middle at `bottom`. */
function cord(p: Pen, color: string, bottom = 8) {
  p.l(3, 1, 7, bottom, color);
  p.l(12, 1, 8, bottom, color);
}

function ingot(p: Pen, top: string, front: string, under: string, glint: string) {
  spans(p, top, [[4, 5, 12], [5, 4, 13], [6, 3, 14]]);
  spans(p, front, [[7, 2, 14], [8, 2, 14], [9, 1, 14], [10, 1, 14]]);
  p.r(1, 11, 14, 1, under);
  p.r(6, 5, 4, 1, glint);
}

function darken(hex: string, by = 0.35): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (shift: number) => Math.round(((n >> shift) & 255) * (1 - by)).toString(16).padStart(2, "0");
  return `#${ch(16)}${ch(8)}${ch(0)}`;
}

const cache = new Map<string, string>();

// ---------- admin icon overrides ----------
//
// An admin can replace an icon with their own 16x16 pixels (uploaded PNG or
// drawn in the admin page's editor). Two reserved colours keep the rarity
// tint working: pure magenta is drawn in the accent (rarity) colour and dark
// purple in its shade. The outline is added here, as for the code-drawn art.

export const ICON_SIZE = SIZE;
export const MARKER_ACCENT = "#ff00ff";
export const MARKER_SHADE = "#800080";

/** 16x16 RGBA, row by row, as from ImageData. */
export type IconPixels = Uint8ClampedArray;

let iconOverrides: Record<string, IconPixels> = {};

/** Replace the icon overrides in force (decoded from the content bundle). Clears the cache so every icon redraws. */
export function setIconOverrides(next: Record<string, IconPixels>): void {
  iconOverrides = next;
  cache.clear();
  for (const fn of iconArtListeners) fn();
}

const hex2 = (n: number) => n.toString(16).padStart(2, "0");

/**
 * The colour to paint for one opaque pixel of an override: the markers
 * become the accent and its shade, anything else is drawn as it is.
 */
export function markerColour(r: number, g: number, b: number, accent: string, shade: string): string {
  const hex = `#${hex2(r)}${hex2(g)}${hex2(b)}`;
  if (hex === MARKER_ACCENT) return accent;
  if (hex === MARKER_SHADE) return shade;
  return hex;
}

/** Art that paints an override's pixels; fully or mostly transparent pixels are left empty. */
function pixelArt(pixels: IconPixels): Art {
  return (p) => {
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const i = (y * SIZE + x) * 4;
        if (pixels[i + 3] < 128) continue;
        p.r(x, y, 1, 1, markerColour(pixels[i], pixels[i + 1], pixels[i + 2], p.accent, p.shade));
      }
    }
  };
}

function paintIcon(art: Art, accent: string, silhouette: boolean, lines = false): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = ART_PIXELS;
  canvas.height = ART_PIXELS;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const paint = (color: string) => (silhouette ? accent : color);
  const pen: Pen = {
    accent,
    shade: darken(accent),
    r: (x, y, w, h, color) => {
      ctx.fillStyle = paint(color);
      ctx.fillRect(x + 1, y + 1, w, h);
    },
    l: (x0, y0, x1, y1, color) => {
      ctx.fillStyle = paint(color);
      const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      for (let i = 0; i <= steps; i++) {
        const t = steps === 0 ? 0 : i / steps;
        ctx.fillRect(Math.round(x0 + (x1 - x0) * t) + 1, Math.round(y0 + (y1 - y0) * t) + 1, 1, 1);
      }
    },
  };
  art(pen);

  if (lines) {
    // A blueprint: the figure's edges, and every seam where one colour meets another, as pale lines over a faint fill.
    const img = ctx.getImageData(0, 0, ART_PIXELS, ART_PIXELS);
    const at = (x: number, y: number) => (y * ART_PIXELS + x) * 4;
    const filled = (x: number, y: number) => x >= 0 && y >= 0 && x < ART_PIXELS && y < ART_PIXELS && img.data[at(x, y) + 3] > 0;
    const differs = (x: number, y: number, nx: number, ny: number) =>
      filled(nx, ny) && [0, 1, 2].some((c) => img.data[at(x, y) + c] !== img.data[at(nx, ny) + c]);
    ctx.clearRect(0, 0, ART_PIXELS, ART_PIXELS);
    for (let y = 0; y < ART_PIXELS; y++) {
      for (let x = 0; x < ART_PIXELS; x++) {
        if (!filled(x, y)) continue;
        const edge = !filled(x - 1, y) || !filled(x + 1, y) || !filled(x, y - 1) || !filled(x, y + 1) || differs(x, y, x - 1, y) || differs(x, y, x, y - 1);
        ctx.fillStyle = edge ? accent : "rgba(214, 232, 255, 0.22)";
        ctx.fillRect(x, y, 1, 1);
      }
    }
  } else if (!silhouette) {
    // Same outline pass as the character sprites: empty pixels touching a filled one go dark.
    const img = ctx.getImageData(0, 0, ART_PIXELS, ART_PIXELS);
    const filled = (x: number, y: number) => x >= 0 && y >= 0 && x < ART_PIXELS && y < ART_PIXELS && img.data[(y * ART_PIXELS + x) * 4 + 3] > 0;
    ctx.fillStyle = OUTLINE;
    for (let y = 0; y < ART_PIXELS; y++) {
      for (let x = 0; x < ART_PIXELS; x++) {
        if (!filled(x, y) && (filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1))) ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  return canvas;
}

const drawIcon = (art: Art, accent: string, silhouette: boolean, lines = false): string => paintIcon(art, accent, silhouette, lines).toDataURL();

/** The flat picture of a class's own piece of starting clothes ("garb-tunic:sage"): the plain one of its kind. */
const GARB_ART: Record<GarbPiece, string> = { hat: "knit-cap", tunic: "naval-tunic", trousers: "armored-pants", shoes: "deck-boots" };
const codeArt = (name: string): Art => {
  const garb = parseGarbIcon(name);
  return ART[garb ? GARB_ART[garb.piece] : name] ?? ART["gem-chain"];
};

/**
 * Image URL for an item icon. `accent` is the rarity colour. With
 * `silhouette` the whole figure is drawn flat in the accent colour and
 * without an outline, for empty equipment slots. An admin override, when
 * there is one, replaces the code-drawn art.
 */
export function itemArtUrl(name: string, accent: string, silhouette = false): string {
  const key = `${name}|${accent}|${silhouette}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const over = iconOverrides[name];
  const url = drawIcon(over ? pixelArt(over) : codeArt(name), accent, silhouette);
  cache.set(key, url);
  return url;
}

/** The icon as it is drawn (ART_PIXELS square, outline and all, any admin override applied): what the voxel icons are built from. */
export function itemArtPixels(name: string, accent: string): ImageData {
  const over = iconOverrides[name];
  const canvas = paintIcon(over ? pixelArt(over) : codeArt(name), accent, false);
  return canvas.getContext("2d")!.getImageData(0, 0, ART_PIXELS, ART_PIXELS);
}

/** Whether an admin has redrawn this icon (then its pixels, not any model, are what is shown). */
export const hasIconOverride = (name: string) => !!iconOverrides[name];

/** Called whenever the icon overrides change, so pictures built from the icons can be redrawn. */
export const iconArtListeners = new Set<() => void>();

/**
 * A blueprint of an icon: its edges and inner seams as lines in `line`, for
 * a plan of a piece rather than the piece. Goes through the same overrides.
 */
export function blueprintArtUrl(name: string, line: string): string {
  const key = `${name}|${line}|blueprint`;
  const hit = cache.get(key);
  if (hit) return hit;
  const over = iconOverrides[name];
  const url = drawIcon(over ? pixelArt(over) : codeArt(name), line, false, true);
  cache.set(key, url);
  return url;
}

/** An icon drawn from pixels not (yet) in force, or the code art when null: the admin page's live preview. */
export function previewIconUrl(name: string, pixels: IconPixels | null, accent: string, silhouette = false): string {
  return drawIcon(pixels ? pixelArt(pixels) : codeArt(name), accent, silhouette);
}

/**
 * The code-drawn icon as 16x16 pixels without its outline, with the accent
 * and shade drawn in the marker colours: a starting point for the editor
 * that keeps the rarity tint.
 */
export function codeIconPixels(name: string): IconPixels {
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const pen: Pen = {
    accent: MARKER_ACCENT,
    shade: MARKER_SHADE,
    r: (x, y, w, h, color) => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    },
    l: (x0, y0, x1, y1, color) => {
      ctx.fillStyle = color;
      const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      for (let i = 0; i <= steps; i++) {
        const t = steps === 0 ? 0 : i / steps;
        ctx.fillRect(Math.round(x0 + (x1 - x0) * t), Math.round(y0 + (y1 - y0) * t), 1, 1);
      }
    },
  };
  codeArt(name)(pen);
  return ctx.getImageData(0, 0, SIZE, SIZE).data;
}

export const ITEM_ART_NAMES = Object.keys(ART);
