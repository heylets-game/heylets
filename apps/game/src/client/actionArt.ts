// Pixel-art icons for what a hero does in a fight: abilities, the common
// actions and the things thrown from the pack. Same 16x16 grid, palette and
// outline as the gear in itemArt.ts, which merges this table into its own,
// so admin overrides and the icon editor cover these too.
//
// Abilities share a handful of drawings (a slash, a shield, a bolt, a
// flame); which drawing and which accent colour each one gets is chosen in
// zone/actionIcons.ts. The accent paints the part that says what it is: the
// spark off a blade, the glow of a bolt, the liquid in a flask.

import { C, spans, type Art } from "./artKit";

const K = {
  ember: "#f08a24",
  flame: "#ffd23f",
  light: "#ffe9a8",
  leaf: "#4f8a3a",
  leafLit: "#6fae4a",
  skin: "#e0b08a",
  skinDark: "#b98562",
  glass: "#cfe6ee",
  drowned: "#b8c2a6",
  drownedDark: "#8a9580",
  paperDark: "#b8a77f",
};

/** Every Contraband's crate, over the bottom of what it smuggles: the accent is the mark stencilled on its side. */
const crate: Art = (p) => {
  p.r(2, 7, 12, 8, C.wood);
  for (const y of [7, 10, 14]) p.r(2, y, 12, 1, C.bark);
  p.r(2, 7, 1, 8, C.bark);
  p.r(13, 7, 1, 8, C.bark);
  p.r(6, 12, 4, 1, p.accent);
};

/** A flask standing in a Contraband's crate, full of the accent: corked, its neck and shoulders showing over the rim. */
const crateFlask: Art = (p) => {
  p.r(7, 1, 2, 1, C.bark);
  p.r(7, 2, 2, 2, K.glass);
  spans(p, K.glass, [[4, 5, 10], [5, 4, 11], [6, 4, 11]]);
  spans(p, p.accent, [[5, 5, 10], [6, 5, 10]]);
};

export const ACTION_ART: Record<string, Art> = {
  // ---- blows ----
  "act-slash": (p) => {
    p.l(3, 12, 11, 4, C.steel);
    p.l(4, 12, 12, 4, C.shine);
    p.l(1, 10, 5, 14, C.gold);
    p.l(1, 13, 2, 14, C.bark);
    p.r(12, 1, 2, 2, p.accent);
    p.r(14, 4, 1, 1, p.accent);
    p.r(10, 1, 1, 1, p.accent);
  },
  "act-heavy": (p) => {
    p.r(7, 6, 2, 7, C.wood);
    p.r(3, 1, 10, 5, C.iron);
    p.r(4, 2, 8, 1, C.steel);
    p.r(7, 3, 2, 2, p.accent);
    p.r(1, 14, 14, 1, p.accent);
    p.r(2, 12, 1, 2, p.accent);
    p.r(13, 12, 1, 2, p.accent);
  },
  "act-cleave": (p) => {
    p.l(1, 9, 4, 4, p.accent);
    p.l(4, 4, 11, 4, p.accent);
    p.l(11, 4, 14, 9, p.accent);
    p.l(2, 10, 5, 5, p.shade);
    p.l(5, 5, 10, 5, p.shade);
    p.l(10, 5, 13, 10, p.shade);
    p.r(7, 8, 2, 6, C.steel);
    p.r(7, 8, 1, 6, C.shine);
    p.r(6, 14, 4, 1, C.gold);
  },
  "act-dagger": (p) => {
    p.l(12, 1, 6, 7, C.steel);
    p.l(13, 2, 7, 8, C.shine);
    p.l(4, 6, 8, 10, C.gold);
    p.l(4, 10, 2, 12, C.bark);
    p.l(5, 11, 3, 13, C.bark);
    p.r(11, 10, 2, 2, p.accent);
    p.r(12, 12, 1, 2, p.accent);
  },
  "act-flurry": (p) => {
    p.l(1, 6, 6, 1, C.steel);
    p.l(4, 10, 10, 4, C.shine);
    p.l(8, 14, 14, 8, C.steel);
    p.r(7, 1, 1, 1, p.accent);
    p.r(11, 3, 2, 1, p.accent);
    p.r(14, 6, 1, 2, p.accent);
    p.r(2, 9, 1, 2, p.accent);
  },
  "act-fist": (p) => {
    spans(p, K.skin, [[4, 4, 11], [5, 3, 12], [6, 3, 12], [7, 3, 12], [8, 3, 12], [9, 4, 12], [10, 5, 11]]);
    p.r(5, 4, 1, 3, K.skinDark);
    p.r(7, 4, 1, 3, K.skinDark);
    p.r(9, 4, 1, 3, K.skinDark);
    p.r(6, 11, 5, 3, p.accent);
  },
  "act-hook": (p) => {
    p.r(8, 2, 1, 9, C.steel);
    p.l(8, 11, 6, 13, C.steel);
    p.l(6, 13, 4, 11, C.steel);
    p.r(4, 8, 1, 3, C.steel);
    p.r(5, 8, 1, 1, C.shine);
    p.r(7, 1, 3, 1, C.gold);
    p.r(10, 4, 3, 1, p.accent);
    p.r(11, 6, 3, 1, p.accent);
  },
  "act-quake": (p) => {
    p.r(1, 13, 14, 1, C.bark);
    p.l(2, 11, 6, 7, p.accent);
    p.l(6, 7, 9, 7, p.accent);
    p.l(9, 7, 13, 11, p.accent);
    p.l(4, 12, 7, 10, p.shade);
    p.l(8, 10, 11, 12, p.shade);
    p.r(7, 2, 2, 4, C.iron);
    p.r(6, 1, 4, 2, C.steel);
  },
  // ---- guards and shouts ----
  "act-shield": (p) => {
    spans(p, p.accent, [[2, 3, 12], [3, 3, 12], [4, 3, 12], [5, 3, 12], [6, 3, 12], [7, 3, 12], [8, 4, 11], [9, 4, 11], [10, 5, 10], [11, 6, 9], [12, 7, 8]]);
    p.r(3, 2, 2, 7, p.shade);
    p.r(7, 2, 2, 11, C.gold);
    p.r(3, 5, 10, 2, C.gold);
  },
  "act-shout": (p) => {
    spans(p, C.gold, [[5, 6, 7], [6, 5, 8], [7, 3, 9], [8, 3, 9], [9, 5, 8], [10, 6, 7]]);
    p.r(1, 7, 2, 2, C.bark);
    p.l(11, 3, 13, 5, p.accent);
    p.r(11, 7, 4, 1, p.accent);
    p.r(11, 8, 4, 1, p.shade);
    p.l(11, 12, 13, 10, p.accent);
  },
  "act-beam": (p) => {
    p.r(1, 6, 4, 4, C.gold);
    p.r(2, 5, 2, 1, C.bark);
    p.r(2, 10, 2, 3, C.bark);
    spans(p, K.light, [[4, 13, 14], [5, 10, 14], [6, 7, 14], [7, 5, 14], [8, 5, 14], [9, 7, 14], [10, 10, 14], [11, 13, 14]]);
    spans(p, p.accent, [[7, 5, 9], [8, 5, 9]]);
  },
  "act-bell": (p) => {
    p.r(7, 1, 2, 2, C.bark);
    spans(p, C.gold, [[3, 7, 8], [4, 6, 9], [5, 5, 10], [6, 5, 10], [7, 5, 10], [8, 4, 11], [9, 4, 11], [10, 3, 12]]);
    p.r(5, 5, 1, 4, C.shine);
    p.r(7, 11, 2, 2, p.accent);
    p.r(13, 4, 2, 1, p.accent);
    p.r(1, 4, 2, 1, p.accent);
  },
  // ---- shots ----
  "act-bow": (p) => {
    p.l(5, 1, 2, 5, C.wood);
    p.l(2, 5, 2, 10, C.wood);
    p.l(2, 10, 5, 14, C.wood);
    p.l(5, 1, 5, 14, C.paper);
    p.r(5, 7, 9, 1, C.bark);
    p.r(13, 6, 2, 3, C.steel);
    p.r(6, 6, 2, 1, p.accent);
    p.r(6, 8, 2, 1, p.accent);
  },
  // ---- magic ----
  "act-fire": (p) => {
    spans(p, K.ember, [[2, 8, 8], [3, 7, 9], [4, 7, 9], [5, 6, 10], [6, 5, 10], [7, 4, 11], [8, 4, 11], [9, 4, 11], [10, 4, 11], [11, 5, 10], [12, 6, 9]]);
    spans(p, K.flame, [[6, 7, 8], [7, 7, 9], [8, 6, 9], [9, 6, 9], [10, 6, 9], [11, 7, 8]]);
    p.r(7, 9, 2, 2, p.accent);
  },
  "act-meteor": (p) => {
    p.l(1, 1, 7, 7, K.ember);
    p.l(3, 1, 9, 7, K.flame);
    p.l(1, 3, 7, 9, p.accent);
    spans(p, C.iron, [[7, 9, 12], [8, 8, 13], [9, 8, 13], [10, 8, 13], [11, 9, 12], [12, 10, 11]]);
    p.r(10, 9, 2, 2, C.steel);
    p.r(9, 11, 1, 1, C.dark);
  },
  "act-bolt": (p) => {
    p.l(1, 13, 7, 9, p.shade);
    p.l(1, 11, 6, 8, p.accent);
    p.l(3, 14, 8, 11, p.accent);
    spans(p, p.accent, [[4, 9, 11], [5, 8, 12], [6, 7, 13], [7, 7, 13], [8, 7, 13], [9, 8, 12], [10, 9, 11]]);
    p.r(9, 6, 2, 2, C.shine);
  },
  "act-spark": (p) => {
    p.l(9, 1, 4, 8, K.flame);
    p.l(10, 1, 5, 8, K.flame);
    p.r(5, 7, 6, 1, K.flame);
    p.r(5, 8, 6, 1, p.accent);
    p.l(10, 8, 6, 14, K.flame);
    p.l(11, 8, 7, 14, p.accent);
    p.r(13, 3, 1, 2, p.accent);
    p.r(2, 11, 1, 2, p.accent);
  },
  "act-heal": (p) => {
    p.r(6, 3, 4, 10, p.accent);
    p.r(3, 6, 10, 4, p.accent);
    p.r(6, 3, 1, 10, p.shade);
    p.r(3, 9, 10, 1, p.shade);
    p.r(8, 4, 1, 3, C.shine);
    p.r(13, 2, 1, 1, C.shine);
    p.r(2, 13, 1, 1, C.shine);
  },
  "act-thorn": (p) => {
    p.l(3, 14, 6, 10, K.leaf);
    p.l(6, 10, 5, 6, K.leaf);
    p.l(5, 6, 9, 2, K.leafLit);
    p.l(10, 14, 12, 9, K.leaf);
    p.l(12, 9, 11, 5, K.leafLit);
    p.r(7, 8, 2, 1, K.leafLit);
    p.r(3, 7, 2, 1, K.leafLit);
    p.r(13, 11, 2, 1, K.leafLit);
    p.r(9, 1, 3, 2, p.accent);
    p.r(11, 3, 2, 2, p.accent);
  },
  "act-wave": (p) => {
    spans(p, p.accent, [[5, 3, 5], [6, 2, 7], [7, 1, 8], [8, 1, 9], [9, 1, 13], [10, 2, 14], [11, 3, 14], [12, 5, 14]]);
    p.r(3, 4, 3, 1, C.shine);
    p.r(6, 5, 2, 1, C.shine);
    p.r(8, 7, 1, 1, C.shine);
    p.l(4, 11, 12, 11, p.shade);
  },
  "act-skull": (p) => {
    spans(p, C.bone, [[2, 5, 10], [3, 4, 11], [4, 3, 12], [5, 3, 12], [6, 3, 12], [7, 4, 11], [8, 5, 10], [9, 5, 10]]);
    p.r(5, 5, 2, 2, C.dark);
    p.r(9, 5, 2, 2, C.dark);
    p.r(7, 8, 1, 2, C.dark);
    p.r(9, 8, 1, 2, C.dark);
    p.r(3, 11, 2, 3, p.accent);
    p.r(7, 12, 2, 2, p.accent);
    p.r(11, 11, 2, 3, p.accent);
  },
  "act-drain": (p) => {
    spans(p, p.accent, [[3, 3, 5], [3, 9, 11], [4, 2, 6], [4, 8, 12], [5, 2, 12], [6, 2, 12], [7, 3, 11], [8, 4, 10], [9, 5, 9], [10, 6, 8], [11, 7, 7]]);
    p.r(3, 4, 2, 2, C.shine);
    p.l(12, 13, 14, 11, C.bone);
    p.l(10, 14, 13, 14, C.bone);
  },
  "act-note": (p) => {
    p.r(9, 2, 2, 10, p.accent);
    p.r(11, 2, 3, 2, p.accent);
    p.r(13, 4, 1, 2, p.accent);
    spans(p, p.accent, [[10, 5, 9], [11, 4, 10], [12, 4, 10], [13, 5, 9]]);
    p.r(5, 11, 2, 1, C.shine);
    p.r(2, 4, 2, 1, p.shade);
    p.r(3, 7, 2, 1, p.shade);
  },
  /** Hornpipe: a fist raised to the tune, a note springing up beside it. */
  "act-rally": (p) => {
    // The fist, knuckles up, and the arm under it in the tune's colour.
    spans(p, K.skin, [[4, 3, 7], [5, 2, 8], [6, 2, 8], [7, 2, 8], [8, 2, 8], [9, 3, 7]]);
    p.r(3, 5, 1, 2, K.skinDark);
    p.r(5, 5, 1, 2, K.skinDark);
    p.r(7, 5, 1, 2, K.skinDark);
    p.r(3, 10, 5, 4, p.accent);
    p.r(3, 14, 5, 1, p.shade);
    // The note: stem, flag and head.
    p.r(13, 2, 1, 7, p.accent);
    p.r(14, 2, 1, 1, p.accent);
    p.r(15, 3, 1, 2, p.accent);
    spans(p, p.accent, [[8, 11, 12], [9, 10, 12], [10, 11, 12]]);
    // A lift off the fist.
    p.r(10, 4, 1, 1, C.shine);
    p.r(9, 1, 2, 1, C.shine);
  },
  // ---- the Bard's songs: each its own picture, not just a note in another colour ----
  /** Lively Shanty: a tankard raised, its head frothing over, and a note springing off it. */
  "act-shanty-lively": (p) => {
    spans(p, C.bone, [[4, 3, 8], [5, 2, 9], [6, 2, 9]]);
    p.r(3, 3, 2, 1, C.bone);
    p.r(7, 3, 1, 1, C.bone);
    p.r(2, 7, 1, 2, C.bone);
    spans(p, C.wood, [[7, 3, 9], [8, 3, 9], [9, 3, 9], [10, 3, 9], [11, 3, 9], [12, 3, 9], [13, 3, 9], [14, 3, 9]]);
    p.r(3, 9, 7, 1, C.iron);
    p.r(3, 13, 7, 1, C.iron);
    p.r(4, 7, 1, 7, C.leather);
    p.r(10, 8, 2, 1, C.bark);
    p.r(11, 9, 1, 3, C.bark);
    p.r(10, 12, 2, 1, C.bark);
    p.r(13, 1, 1, 5, p.accent);
    p.r(14, 1, 2, 1, p.accent);
    p.r(15, 2, 1, 1, p.accent);
    p.r(11, 5, 3, 2, p.accent);
  },
  /** Dour Shanty: a heavy anchor, its ring and flukes in the song's colour. */
  "act-shanty-dour": (p) => {
    spans(p, p.accent, [[1, 6, 9], [2, 5, 5], [2, 10, 10], [3, 6, 9]]);
    p.r(7, 4, 2, 9, C.iron);
    p.r(8, 4, 1, 9, C.steel);
    p.r(4, 5, 8, 2, C.iron);
    p.r(4, 5, 8, 1, C.steel);
    spans(p, C.iron, [[11, 2, 3], [11, 12, 13], [12, 3, 4], [12, 11, 12], [13, 4, 11], [14, 6, 9]]);
    p.r(1, 9, 2, 2, p.accent);
    p.r(13, 9, 2, 2, p.accent);
  },
  /** Wind-god's Shanty: a cloud with a face, cheeks puffed, blowing gusts off to the side. */
  "act-shanty-wind": (p) => {
    spans(p, C.shine, [[3, 3, 6], [4, 2, 8], [5, 1, 9], [6, 1, 9], [7, 1, 9], [8, 1, 9], [9, 2, 8], [10, 3, 7]]);
    p.r(3, 5, 1, 1, C.dark);
    p.r(6, 5, 1, 1, C.dark);
    p.r(2, 7, 2, 1, C.paper);
    p.r(9, 7, 1, 1, C.dark);
    p.r(11, 5, 4, 1, p.accent);
    p.r(14, 4, 1, 1, p.accent);
    p.r(11, 7, 5, 1, p.accent);
    p.r(11, 9, 3, 1, p.accent);
    p.r(13, 10, 1, 1, p.accent);
    p.r(3, 12, 6, 1, p.shade);
    p.r(5, 14, 7, 1, p.shade);
  },
  /** Revitalizing Shanty: a red heart, a note in the song's colour rising off it. */
  "act-shanty-revive": (p) => {
    spans(p, "#e0453a", [[7, 2, 4], [7, 6, 8], [8, 1, 9], [9, 1, 9], [10, 2, 8], [11, 3, 7], [12, 4, 6], [13, 5, 5]]);
    spans(p, "#9e2a22", [[10, 8, 8], [11, 7, 7], [12, 6, 6]]);
    p.r(2, 8, 1, 1, C.shine);
    p.r(13, 1, 1, 7, p.accent);
    p.r(14, 1, 1, 1, p.accent);
    p.r(15, 2, 1, 1, p.accent);
    spans(p, p.accent, [[7, 11, 13], [8, 11, 13]]);
    p.r(11, 7, 1, 1, C.shine);
    p.r(9, 3, 2, 1, p.shade);
    p.r(10, 1, 1, 1, p.shade);
  },
  /** Tomfoolery: a fool's cap, three floppy points, a bell on each. */
  "act-tomfoolery": (p) => {
    spans(p, p.accent, [[5, 1, 2], [6, 2, 3], [7, 2, 4], [8, 3, 4]]);
    spans(p, p.accent, [[5, 13, 14], [6, 12, 13], [7, 11, 13], [8, 11, 12]]);
    spans(p, p.shade, [[3, 7, 8], [4, 7, 8], [5, 6, 9], [6, 6, 9], [7, 5, 10], [8, 5, 10]]);
    spans(p, p.accent, [[9, 4, 11], [10, 4, 11]]);
    p.r(3, 11, 10, 2, C.paper);
    for (const x of [4, 7, 10]) p.r(x, 12, 2, 1, C.gold);
    for (const [x, y] of [[0, 3], [7, 1], [14, 3]] as const) {
      p.r(x, y, 2, 2, C.gold);
      p.r(x, y, 1, 1, C.shine);
    }
  },
  /** Go for it!: two chevrons pointing up, onward and more. */
  "act-go-for-it": (p) => {
    for (const [y0, color] of [[2, p.accent], [8, p.shade]] as const) {
      for (let i = 0; i <= 4; i++) {
        p.r(7 - i, y0 + i, 2, 1, color);
        p.r(7 + i, y0 + i, 2, 1, color);
      }
    }
    p.r(7, 2, 2, 1, C.shine);
  },
  /** Chorus: three notes rising together, many voices at once. */
  "act-chorus": (p) => {
    for (const [x, y] of [[1, 9], [6, 5], [11, 1]] as const) {
      p.r(x + 2, y, 1, 5, p.accent);
      p.r(x + 3, y, 1, 1, p.accent);
      p.r(x + 4, y + 1, 1, 1, p.accent);
      spans(p, p.accent, [[y + 5, x, x + 2], [y + 6, x, x + 2]]);
      p.r(x, y + 5, 1, 1, C.shine);
    }
    // Voices rising off the lowest.
    p.r(6, 13, 2, 1, p.shade);
    p.r(10, 11, 2, 1, p.shade);
  },
  // ---- the Sage's stars ----
  /** Falling Star: a star coming down out of the top corner, its trail behind it. */
  "act-falling-star": (p) => {
    p.l(8, 7, 14, 1, p.accent);
    p.l(7, 7, 13, 1, p.shade);
    p.l(8, 8, 15, 1, p.shade);
    p.r(5, 6, 1, 9, p.accent);
    p.r(1, 10, 9, 1, p.accent);
    p.r(4, 9, 3, 3, p.accent);
    for (const [x, y] of [[3, 8], [7, 8], [3, 12], [7, 12]] as const) p.r(x, y, 1, 1, p.shade);
    p.r(5, 10, 1, 1, C.shine);
  },
  /** Constellation: stars joined one to the next by lines of light. */
  "act-constellation": (p) => {
    const stars = [[2, 13], [6, 9], [10, 11], [13, 5], [7, 3]] as const;
    for (let i = 1; i < stars.length; i++) p.l(stars[i - 1][0], stars[i - 1][1], stars[i][0], stars[i][1], p.shade);
    for (const [x, y] of stars) {
      p.r(x - 1, y, 3, 1, p.accent);
      p.r(x, y - 1, 1, 3, p.accent);
      p.r(x, y, 1, 1, C.shine);
    }
  },
  /** New Moon: a dark disc with only a thin rim of light left on it. */
  "act-new-moon": (p) => {
    const disc: [number, number, number][] = [[2, 6, 10], [3, 4, 12], [4, 3, 13], [5, 3, 13], [6, 2, 14], [7, 2, 14], [8, 2, 14], [9, 2, 14], [10, 2, 14], [11, 3, 13], [12, 3, 13], [13, 4, 12], [14, 6, 10]];
    spans(p, C.dark, disc);
    for (const [y, x0] of disc) p.r(x0, y, 1, 1, p.accent);
    p.r(6, 2, 5, 1, p.accent);
    p.r(4, 3, 2, 1, p.shade);
    p.r(14, 2, 1, 1, C.shine);
    p.r(1, 14, 1, 1, C.shine);
  },
  /** Chart a Course: a chart, a dotted way across it, and a red X where it ends. */
  "act-chart": (p) => {
    p.r(1, 2, 14, 12, C.paper);
    p.r(1, 13, 14, 1, C.leather);
    p.r(1, 2, 1, 12, C.leather);
    for (const [x, y] of [[3, 11], [5, 10], [7, 10], [8, 8], [9, 7]] as const) p.r(x, y, 1, 1, C.bark);
    p.l(10, 3, 13, 6, p.accent);
    p.l(11, 3, 14, 6, p.accent);
    p.l(13, 3, 10, 6, p.accent);
    p.l(14, 3, 11, 6, p.accent);
  },
  /** North Star: a compass star, its long point down. */
  "act-north-star": (p) => {
    p.r(7, 0, 1, 15, p.accent);
    p.r(1, 6, 13, 1, p.accent);
    p.r(6, 3, 3, 7, p.accent);
    p.r(4, 5, 7, 3, p.accent);
    for (const [x, y] of [[4, 3], [10, 3], [4, 9], [10, 9]] as const) p.r(x, y, 1, 1, p.shade);
    p.r(7, 6, 1, 1, C.shine);
  },
  /** Star Cluster: three stars falling apart from each other, each on its own mark. */
  "act-star-cluster": (p) => {
    for (const [x, y] of [[3, 3], [11, 5], [6, 11]] as const) {
      p.r(x, y - 2, 1, 5, p.accent);
      p.r(x - 2, y, 5, 1, p.accent);
      p.r(x - 1, y - 1, 3, 3, p.accent);
      p.r(x, y, 1, 1, C.shine);
      p.l(x + 2, y - 3, x + 3, y - 4, p.shade);
    }
  },
  /** Great Comet: a great head of ice and light low down, its long tail streaming back up to the far corner. */
  "act-great-comet": (p) => {
    p.l(5, 9, 14, 0, p.shade);
    p.l(4, 8, 13, 0, p.shade);
    p.l(6, 10, 15, 1, p.shade);
    p.l(5, 8, 12, 2, p.accent);
    p.l(6, 9, 13, 3, p.accent);
    p.r(1, 9, 6, 5, p.accent);
    p.r(2, 8, 4, 7, p.accent);
    p.r(2, 10, 3, 2, C.shine);
  },
  /** Motes of Light: specks of light drifting up in a loose column, brightest at the top. */
  "act-motes-of-light": (p) => {
    for (const [x, y, n] of [[7, 1, 2], [3, 4, 2], [11, 5, 2], [6, 8, 2], [10, 10, 1], [2, 11, 1], [7, 13, 1], [13, 13, 1]] as const) {
      p.r(x, y, n, n, p.accent);
      if (n > 1) p.r(x, y, 1, 1, C.shine);
    }
    p.r(4, 2, 1, 1, p.shade);
    p.r(12, 3, 1, 1, p.shade);
    p.r(9, 7, 1, 1, p.shade);
  },
  // ---- class abilities: each its own picture ----
  /** Beacon Aura: a lantern blazing, its light thrown out all round. */
  "act-beacon": (p) => {
    p.r(7, 1, 2, 1, C.iron);
    spans(p, C.iron, [[2, 5, 10], [3, 6, 9], [10, 5, 10], [11, 6, 9]]);
    p.r(6, 4, 4, 6, p.accent);
    p.r(5, 4, 1, 6, C.iron);
    p.r(10, 4, 1, 6, C.iron);
    p.r(7, 6, 2, 2, K.flame);
    p.r(1, 7, 3, 1, p.accent);
    p.r(12, 7, 3, 1, p.accent);
    p.l(1, 3, 3, 5, p.accent);
    p.l(14, 3, 12, 5, p.accent);
    p.l(1, 12, 3, 10, p.accent);
    p.l(14, 12, 12, 10, p.accent);
    p.r(7, 13, 2, 2, p.shade);
  },
  /** Healing Aura: a cross with a ring of light round it. */
  "act-healing-aura": (p) => {
    p.r(7, 4, 2, 8, p.accent);
    p.r(4, 7, 8, 2, p.accent);
    p.r(7, 4, 1, 2, C.shine);
    for (const [x, y] of [[7, 0], [8, 0], [0, 7], [0, 8], [15, 7], [15, 8], [7, 15], [8, 15]] as const) p.r(x, y, 1, 1, p.accent);
    for (const [x, y] of [[3, 2], [12, 2], [2, 3], [13, 3], [2, 12], [13, 12], [3, 13], [12, 13]] as const) p.r(x, y, 1, 1, p.shade);
  },
  /** Branding Strike: a branding iron, its sigil glowing hot. */
  "act-brand": (p) => {
    p.l(1, 14, 5, 10, C.wood);
    p.l(2, 14, 6, 10, C.bark);
    p.l(6, 9, 8, 7, C.iron);
    p.r(8, 1, 6, 6, p.accent);
    p.r(8, 1, 6, 1, p.shade);
    p.r(10, 2, 2, 4, K.flame);
    p.r(9, 3, 4, 2, K.flame);
    p.r(10, 3, 2, 2, C.shine);
    p.r(15, 3, 1, 1, p.accent);
    p.r(7, 0, 1, 1, p.accent);
  },
  /** Stoke the Fire: a campfire roaring up off its logs, throwing sparks. */
  "act-stoke": (p) => {
    p.l(2, 14, 13, 11, C.wood);
    p.l(2, 11, 13, 14, C.bark);
    spans(p, K.ember, [[2, 7, 8], [3, 6, 9], [4, 5, 10], [5, 4, 10], [6, 4, 11], [7, 3, 11], [8, 3, 12], [9, 4, 11], [10, 5, 10]]);
    spans(p, p.accent, [[5, 7, 8], [6, 6, 9], [7, 6, 9], [8, 6, 9], [9, 7, 8]]);
    p.r(7, 8, 2, 2, K.flame);
    for (const [x, y] of [[2, 3], [13, 1], [12, 4], [1, 7], [14, 8]] as const) p.r(x, y, 1, 1, K.flame);
  },
  /** Bolster: a shield inside a dome of light. */
  "act-bolster": (p) => {
    spans(p, p.accent, [[1, 5, 10]]);
    for (const [x, y] of [[3, 2], [4, 2], [11, 2], [12, 2], [2, 3], [13, 3]] as const) p.r(x, y, 1, 1, p.accent);
    p.r(1, 4, 1, 8, p.accent);
    p.r(14, 4, 1, 8, p.accent);
    p.r(2, 12, 1, 1, p.accent);
    p.r(13, 12, 1, 1, p.accent);
    p.r(1, 14, 14, 1, p.shade);
    spans(p, C.steel, [[4, 5, 10], [5, 5, 10], [6, 5, 10], [7, 5, 10], [8, 6, 9], [9, 6, 9], [10, 7, 8]]);
    p.r(5, 4, 1, 4, C.iron);
    p.r(7, 5, 2, 3, C.gold);
    p.r(3, 4, 1, 2, C.shine);
  },
  /** Might Aura: a gauntleted fist raised in a ring of light. */
  "act-might-aura": (p) => {
    p.r(5, 4, 6, 4, C.steel);
    p.r(5, 4, 6, 1, C.shine);
    p.r(7, 4, 1, 3, C.iron);
    p.r(9, 4, 1, 3, C.iron);
    p.r(3, 6, 2, 3, C.steel);
    p.r(5, 8, 6, 2, C.steel);
    p.r(6, 10, 4, 4, C.iron);
    p.r(6, 10, 4, 1, p.shade);
    for (const [x, y] of [[7, 0], [8, 0], [0, 7], [0, 8], [15, 7], [15, 8], [2, 2], [13, 2], [2, 13], [13, 13]] as const) p.r(x, y, 1, 1, p.accent);
    p.l(1, 4, 2, 5, p.accent);
    p.l(14, 4, 13, 5, p.accent);
  },
  /** Blinding Light: a blaze of light fanning out from a bright point. */
  "act-blinding-light": (p) => {
    p.l(3, 8, 14, 2, p.accent);
    p.l(3, 8, 15, 6, p.accent);
    p.l(3, 8, 15, 10, p.accent);
    p.l(3, 8, 14, 14, p.accent);
    p.l(3, 8, 12, 4, p.shade);
    p.l(3, 8, 12, 12, p.shade);
    p.r(1, 6, 4, 5, p.accent);
    p.r(2, 7, 2, 3, C.shine);
    p.r(0, 8, 1, 1, p.accent);
  },
  /** Show the Way: a signpost pointing on, the path marked beyond it. */
  "act-signpost": (p) => {
    p.r(4, 2, 2, 13, C.wood);
    p.r(4, 2, 1, 13, C.bark);
    spans(p, p.accent, [[3, 3, 11], [4, 3, 12], [5, 3, 13], [6, 3, 12], [7, 3, 11]]);
    p.r(5, 5, 5, 1, p.shade);
    p.r(2, 14, 6, 1, C.bark);
    for (const [x, y] of [[9, 12], [11, 11], [13, 10]] as const) p.r(x, y, 1, 1, p.accent);
  },
  /** Soothing Rain: a soft cloud letting down its rain. */
  "act-rain": (p) => {
    spans(p, C.steel, [[2, 5, 9], [3, 4, 11], [4, 2, 12], [5, 1, 13], [6, 1, 13], [7, 2, 12]]);
    p.r(5, 2, 4, 1, C.shine);
    p.r(2, 7, 11, 1, C.iron);
    for (const [x, y] of [[3, 9], [6, 10], [9, 9], [12, 10], [4, 13], [10, 13], [7, 14]] as const) p.r(x, y, 1, 2, p.accent);
  },
  /** Hurricane: a dark storm cloud, a funnel of wind twisting down out of it, and rain driven slantwise either side. */
  "act-hurricane": (p) => {
    spans(p, C.iron, [[0, 4, 9], [1, 2, 12], [2, 1, 14], [3, 2, 13]]);
    p.r(5, 0, 4, 1, C.steel);
    // The funnel: bands of wind, each a little off the one above, so it looks to twist.
    p.r(4, 5, 8, 1, p.accent);
    p.r(5, 6, 7, 1, C.shine);
    p.r(5, 7, 6, 1, p.accent);
    p.r(6, 8, 5, 1, C.shine);
    p.r(6, 9, 4, 1, p.accent);
    p.r(7, 10, 3, 1, C.shine);
    p.r(7, 11, 2, 1, p.accent);
    p.r(8, 12, 2, 1, C.shine);
    p.r(7, 13, 2, 1, p.accent);
    p.r(6, 14, 4, 1, p.shade);
    // Rain driven by the wind.
    for (const [x, y] of [[1, 6], [2, 10], [12, 7], [13, 11], [11, 12], [3, 13]] as const) p.l(x, y, x - 1, y + 2, C.steel);
  },
  /** Snowstorm: a heavy cloud, the wind streaking under it and snowflakes blown along. */
  "act-snowstorm": (p) => {
    spans(p, C.iron, [[1, 5, 9], [2, 3, 11], [3, 1, 13], [4, 1, 14], [5, 2, 13]]);
    p.r(5, 1, 4, 1, C.steel);
    p.r(3, 2, 3, 1, C.steel);
    p.l(1, 8, 6, 7, p.shade);
    p.l(8, 9, 14, 8, p.shade);
    // A flake: a plus with its middle lit.
    const flake = (x: number, y: number) => {
      p.r(x - 1, y, 3, 1, p.accent);
      p.r(x, y - 1, 1, 3, p.accent);
      p.r(x, y, 1, 1, C.shine);
    };
    flake(3, 11);
    flake(8, 12);
    flake(12, 10);
    flake(6, 14);
    for (const [x, y] of [[10, 14], [14, 13], [1, 14]] as const) p.r(x, y, 1, 1, p.accent);
  },
  /** Sleet: ice slanting down hard onto ground frozen over. */
  "act-sleet": (p) => {
    for (const [x, y] of [[3, 1], [8, 0], [13, 1], [5, 5], [10, 4], [1, 6], [14, 6]] as const) {
      p.l(x, y, x - 2, y + 4, p.accent);
      p.r(x - 2, y + 4, 1, 1, C.shine);
    }
    spans(p, p.accent, [[12, 2, 13], [13, 1, 14], [14, 1, 14]]);
    p.r(3, 12, 4, 1, C.shine);
    p.r(9, 13, 3, 1, C.shine);
    p.r(1, 15, 14, 1, p.shade);
  },
  /** Ice Armor: a shield of ice, cut in facets, frost spiking off its rim. */
  "act-ice-armor": (p) => {
    spans(p, p.accent, [[2, 3, 12], [3, 2, 13], [4, 2, 13], [5, 2, 13], [6, 2, 13], [7, 2, 13], [8, 3, 12], [9, 3, 12], [10, 4, 11], [11, 5, 10], [12, 6, 9], [13, 7, 8]]);
    spans(p, p.shade, [[8, 8, 12], [9, 8, 12], [10, 8, 11], [11, 8, 10], [12, 8, 9]]);
    p.l(7, 2, 7, 13, C.shine);
    p.l(3, 4, 7, 8, C.shine);
    p.r(4, 3, 2, 1, C.shine);
    for (const [x, y] of [[1, 1], [14, 1], [0, 6], [15, 6], [7, 0], [8, 15]] as const) p.r(x, y, 1, 1, p.accent);
  },
  /** Chain Lightning: one bolt leaping from orb to orb. */
  "act-chain-lightning": (p) => {
    for (const dx of [0, 1]) {
      p.l(3 + dx, 11, 6 + dx, 8, K.flame);
      p.r(4 + dx, 8, 3, 1, K.flame);
      p.l(4 + dx, 8, 7 + dx, 5, K.flame);
      p.l(9 + dx, 5, 11 + dx, 7, K.flame);
      p.r(9 + dx, 8, 3, 1, K.flame);
      p.l(10 + dx, 8, 12 + dx, 10, K.flame);
    }
    for (const [x, y] of [[1, 12], [7, 2], [12, 11]] as const) {
      p.r(x, y, 3, 3, p.accent);
      p.r(x + 1, y + 1, 1, 1, C.shine);
    }
  },
  /** Roar of Thunder: a thunderhead, a bolt out of it and the crack ringing off. */
  "act-thunder": (p) => {
    spans(p, C.iron, [[1, 4, 8], [2, 2, 10], [3, 1, 11], [4, 1, 11], [5, 2, 10]]);
    p.r(4, 1, 3, 1, C.steel);
    p.l(6, 6, 4, 9, p.accent);
    p.r(4, 9, 4, 1, p.accent);
    p.l(7, 10, 5, 14, p.accent);
    p.r(12, 8, 1, 3, p.shade);
    p.r(11, 7, 1, 1, p.shade);
    p.r(11, 11, 1, 1, p.shade);
    p.r(14, 7, 1, 5, p.accent);
    p.r(13, 6, 1, 1, p.accent);
    p.r(13, 12, 1, 1, p.accent);
  },
  /** Trade Winds: gusts curling as they blow. */
  "act-winds": (p) => {
    const gust = (x0: number, x1: number, y: number, color: string) => {
      p.r(x0, y, x1 - x0 + 1, 1, color);
      for (const [dx, dy] of [[1, -1], [2, -2], [1, -3], [0, -2]] as const) p.r(x1 + dx, y + dy, 1, 1, color);
    };
    gust(1, 8, 5, p.accent);
    gust(3, 11, 10, C.shine);
    gust(1, 7, 14, p.accent);
    p.r(13, 13, 2, 1, p.shade);
    p.r(12, 4, 2, 1, p.shade);
  },
  /** Tidal Wave: a wall of water rearing up to break. */
  "act-tidal": (p) => {
    spans(p, p.accent, [[2, 7, 13], [3, 5, 14], [4, 4, 8], [5, 3, 7], [6, 2, 7], [7, 2, 8], [8, 1, 9], [9, 1, 10], [10, 1, 12], [11, 0, 14], [12, 0, 15]]);
    p.r(7, 2, 7, 1, C.shine);
    p.r(12, 4, 2, 1, C.shine);
    p.r(13, 5, 1, 1, C.shine);
    p.l(8, 5, 8, 8, p.shade);
    p.l(9, 7, 11, 9, p.shade);
    p.r(0, 13, 16, 1, p.shade);
  },
  /** Man-o'-War's Sting: a man-o'-war's bell, its long stinging threads trailing down. */
  "act-mano-war": (p) => {
    spans(p, p.accent, [[1, 6, 5], [2, 4, 9], [3, 3, 11], [4, 3, 11], [5, 4, 9]]);
    p.r(6, 2, 3, 1, C.shine);
    p.r(4, 3, 2, 1, C.shine);
    // The threads, waving as they hang.
    for (const [x, w] of [[4, 1], [7, -1], [10, 1], [12, -1]] as const) for (let y = 6; y < 15; y++) p.r(x + (Math.floor(y / 3) % 2 ? w : 0), y, 1, 1, y % 4 === 0 ? C.shine : p.shade);
  },
  /** Dashed Upon the Rocks: a figure flung on a wave against jagged rocks. */
  "act-dashed-rocks": (p) => {
    // The rocks, on the right.
    spans(p, C.iron, [[6, 12, 3], [7, 11, 4], [8, 10, 5], [9, 10, 6], [10, 9, 7], [11, 9, 7], [12, 8, 8], [13, 8, 8], [14, 7, 9], [15, 7, 9]]);
    p.r(12, 7, 1, 2, C.steel);
    // The wave hurling them.
    p.l(0, 13, 6, 9, p.accent);
    p.l(0, 14, 7, 10, p.accent);
    p.r(5, 8, 2, 1, C.shine);
    // The one thrown: a small body tumbling toward the rocks.
    p.r(8, 5, 2, 2, C.wood);
    p.r(7, 4, 1, 1, C.wood);
    p.r(10, 7, 1, 1, C.wood);
    for (const [x, y] of [[4, 4], [5, 6], [3, 7]] as const) p.r(x, y, 2, 1, p.shade);
  },
  /** Momentum: a shield borne forward in a leap, an arc of dust behind it. */
  "act-momentum": (p) => {
    // The arc of the leap.
    for (const [x, y] of [[1, 13], [2, 11], [3, 9], [4, 8], [5, 7]] as const) p.r(x, y, 1, 1, p.shade);
    // The shield, round, with a boss.
    spans(p, C.steel, [[3, 9, 4], [4, 8, 6], [5, 7, 8], [6, 7, 8], [7, 7, 8], [8, 7, 8], [9, 8, 6], [10, 9, 4]]);
    p.r(10, 6, 2, 2, C.shine);
    p.r(8, 3, 6, 1, p.accent);
    p.r(8, 12, 6, 1, p.accent);
    // Speed lines.
    for (const [x, y] of [[2, 4], [1, 6], [3, 2]] as const) p.r(x, y, 3, 1, p.accent);
  },
  /** Deflect: a shield held at a slant, an arrow glancing off it and away. */
  "act-deflect": (p) => {
    // The shield, slanted.
    p.l(3, 14, 10, 3, C.steel);
    p.l(4, 14, 11, 3, C.steel);
    p.l(5, 14, 12, 3, C.shine);
    // The arrow coming in, and going off the other way.
    p.l(0, 5, 6, 8, C.wood);
    p.r(0, 4, 2, 1, p.accent);
    p.l(9, 9, 15, 13, p.accent);
    p.r(7, 8, 2, 2, C.shine);
  },
  /** Imbue Vigor: a hand held out, a glow welling up from it in rising sparks. */
  "act-imbue-vigor": (p) => {
    // The hand, palm up.
    p.r(3, 12, 9, 2, C.wood);
    p.r(2, 11, 2, 2, C.wood);
    p.r(11, 10, 2, 3, C.wood);
    p.r(4, 14, 7, 1, p.shade);
    // The glow over it, and sparks rising.
    spans(p, p.accent, [[9, 5, 5], [10, 4, 7], [8, 6, 3]]);
    p.r(6, 9, 3, 1, C.shine);
    for (const [x, y] of [[4, 5], [7, 3], [10, 5], [6, 1], [9, 2]] as const) p.r(x, y, 1, 2, p.accent);
    p.r(7, 6, 1, 1, C.shine);
  },
  /** Wave of Mutilation: a mouth of sound throwing out a wide, ragged band of jagged waves. */
  "act-wave-of-mutilation": (p) => {
    // Its source on the left, and three rows of jagged waves widening out to the right.
    p.r(1, 6, 2, 4, p.shade);
    p.r(3, 5, 1, 6, p.accent);
    for (const [x, h] of [[6, 8], [10, 10], [14, 12]] as const) {
      const top = 8 - h / 2;
      for (let y = 0; y < h; y++) p.r(x + (y % 2), top + y, 1, 1, y % 3 === 0 ? C.shine : p.accent);
    }
  },
  /** Lighthouse Beam: a lighthouse, its lamp lit, throwing a widening beam out to one side. */
  "act-lighthouse-beam": (p) => {
    // The tower, striped, on a rock.
    p.r(2, 14, 7, 2, C.iron);
    for (let y = 6; y < 14; y++) p.r(3 + (y < 9 ? 1 : 0), y, y < 9 ? 3 : 5, 1, y % 4 < 2 ? C.shine : p.shade);
    // The lamp room and its cap.
    p.r(3, 3, 5, 3, p.accent);
    p.r(4, 4, 3, 1, C.shine);
    p.r(4, 2, 3, 1, C.iron);
    p.r(5, 1, 1, 1, C.iron);
    // The beam, widening as it goes.
    spans(p, p.accent, [[2, 8, 3], [3, 8, 6], [4, 8, 8], [5, 9, 7], [6, 11, 5]]);
    p.r(8, 4, 8, 1, C.shine);
  },
  /** Lead the Charge: a raised sword out in front, a pennant streaming back from it, and speed lines behind. */
  "act-lead-the-charge": (p) => {
    // The sword, leaning forward: blade, guard and grip.
    p.l(4, 12, 12, 4, C.steel);
    p.l(5, 12, 13, 4, C.shine);
    p.r(12, 2, 2, 2, C.shine);
    p.l(2, 10, 6, 14, p.accent);
    p.r(2, 13, 2, 2, C.wood);
    // A pennant streaming back off the blade.
    spans(p, p.accent, [[6, 6, 3], [7, 4, 4], [8, 3, 3], [9, 3, 1]]);
    // Speed lines.
    for (const [x, y, w] of [[0, 3, 3], [1, 6, 2], [0, 9, 2]] as const) p.r(x, y, w, 1, p.shade);
  },
  /** Whirlwind: a funnel of wind, wide at the top, with a body tossed up out of it. */
  "act-whirlwind": (p) => {
    p.r(2, 3, 11, 1, p.accent);
    p.r(4, 5, 9, 1, C.shine);
    p.r(4, 7, 7, 1, p.accent);
    p.r(6, 9, 5, 1, C.shine);
    p.r(6, 11, 3, 1, p.accent);
    p.r(7, 13, 2, 1, p.shade);
    p.r(8, 14, 1, 1, p.shade);
    p.r(13, 4, 1, 1, p.shade);
    p.r(11, 8, 1, 1, p.shade);
    p.r(13, 0, 2, 2, p.shade);
    p.r(12, 1, 1, 1, p.shade);
  },
  /** Smuggler's Route: off a crate and away along a hidden way, to a spot marked below. */
  "act-route": (p) => {
    p.r(1, 10, 4, 4, C.wood);
    p.r(1, 10, 4, 1, C.bark);
    p.l(1, 13, 4, 10, C.bark);
    for (const [x, y] of [[4, 7], [5, 5], [7, 3], [9, 3], [11, 4]] as const) p.r(x, y, 1, 1, p.accent);
    p.r(12, 6, 1, 3, p.accent);
    p.r(11, 7, 3, 1, p.accent);
    p.r(10, 6, 1, 1, p.accent);
    p.r(14, 6, 1, 1, p.accent);
    p.r(10, 12, 5, 1, p.shade);
    p.r(9, 11, 1, 1, p.shade);
    p.r(15, 11, 1, 1, p.shade);
  },
  /** Sneak: a hood pulled low, only the eyes showing. */
  "act-sneak": (p) => {
    spans(p, p.accent, [[1, 6, 9], [2, 5, 10], [3, 4, 11], [4, 3, 12], [5, 3, 12], [6, 3, 12], [7, 3, 12], [8, 3, 12], [9, 3, 12], [10, 2, 13], [11, 2, 13], [12, 1, 14], [13, 1, 14], [14, 1, 14]]);
    spans(p, C.dark, [[4, 6, 9], [5, 5, 10], [6, 5, 10], [7, 5, 10], [8, 6, 9]]);
    p.r(6, 6, 1, 1, K.flame);
    p.r(9, 6, 1, 1, K.flame);
    p.l(4, 10, 3, 14, p.shade);
    p.l(11, 10, 12, 14, p.shade);
  },
  /** Pickpocket: a purse lifted, coins spilling off it. */
  "act-pickpocket": (p) => {
    spans(p, C.leather, [[3, 5, 6], [3, 9, 10], [4, 6, 9], [6, 5, 10], [7, 4, 11], [8, 3, 12], [9, 3, 12], [10, 3, 12], [11, 3, 12], [12, 4, 11], [13, 5, 10]]);
    p.r(5, 5, 6, 1, C.bark);
    p.r(4, 8, 1, 4, C.hide);
    p.r(7, 9, 2, 2, p.accent);
    p.r(12, 1, 2, 2, p.accent);
    p.r(12, 1, 1, 1, C.shine);
    p.r(14, 4, 1, 1, p.accent);
    p.r(1, 2, 2, 2, p.accent);
    p.r(1, 2, 1, 1, C.shine);
  },
  /** Tactical Retreat: a strike, and straight back the way you came. */
  "act-retreat": (p) => {
    p.r(5, 3, 8, 2, p.accent);
    p.r(12, 5, 2, 4, p.accent);
    p.r(13, 4, 1, 1, p.accent);
    p.r(6, 9, 7, 2, p.accent);
    p.r(12, 9, 1, 1, p.accent);
    spans(p, p.accent, [[7, 5, 5], [8, 4, 5], [9, 3, 5], [10, 3, 5], [11, 4, 5], [12, 5, 5]]);
    p.r(6, 11, 7, 1, p.shade);
    p.l(1, 1, 3, 3, C.steel);
    p.r(1, 4, 1, 1, C.gold);
  },
  /** Bait and Switch: two arrows chasing round each other, one place for the other. */
  "act-switch": (p) => {
    p.r(3, 4, 9, 2, p.accent);
    p.r(2, 5, 1, 3, p.accent);
    spans(p, p.accent, [[1, 11, 11], [2, 11, 12], [3, 11, 13], [4, 11, 14], [5, 11, 14], [6, 11, 13], [7, 11, 12], [8, 11, 11]]);
    p.r(4, 10, 9, 2, K.light);
    p.r(13, 8, 1, 3, K.light);
    spans(p, K.light, [[7, 4, 4], [8, 3, 4], [9, 2, 4], [10, 1, 4], [11, 1, 4], [12, 2, 4], [13, 3, 4], [14, 4, 4]]);
    p.r(5, 12, 8, 1, p.shade);
  },
  /** Throwing Knife: a knife in flight, point first, with the rush of air behind it and a drop of blood off the tip. */
  "act-throwing-knife": (p) => {
    // The blade, from the hilt (bottom left) to the point (top right).
    for (let i = 0; i < 6; i++) p.r(7 + i, 8 - i, 2, 1, C.steel);
    p.r(13, 2, 1, 1, C.shine);
    for (let i = 0; i < 5; i++) p.r(8 + i, 8 - i, 1, 1, C.shine);
    // The guard and the grip.
    p.l(5, 7, 8, 10, C.iron);
    p.l(4, 11, 6, 9, C.leather);
    p.r(3, 12, 1, 1, C.iron);
    // The air behind it.
    p.r(1, 6, 3, 1, p.shade);
    p.r(0, 9, 2, 1, p.shade);
    p.r(5, 14, 3, 1, p.shade);
    // Blood off the point.
    p.r(14, 4, 1, 2, p.accent);
    p.r(15, 6, 1, 1, p.accent);
  },
  /** Contraband: Fire Bomb: a crate with a bomb in it, its fuse already lit. */
  "act-contraband-firebomb": (p) => {
    spans(p, C.iron, [[3, 6, 10], [4, 5, 11], [5, 5, 11], [6, 5, 11]]);
    p.r(6, 4, 1, 1, C.steel);
    p.r(10, 2, 1, 1, C.bark);
    p.r(11, 1, 1, 1, C.bark);
    p.r(12, 0, 1, 1, p.accent);
    p.r(13, 1, 1, 1, K.flame);
    crate(p);
  },
  /** Smoke Bomb: a round black bomb, its fuse lit, smoke (the accent) billowing up off it. */
  "act-smoke-bomb": (p) => {
    spans(p, C.dark, [[7, 6, 9], [8, 4, 11], [9, 3, 12], [10, 3, 12], [11, 3, 12], [12, 3, 12], [13, 4, 11], [14, 6, 9]]);
    p.r(5, 9, 2, 2, C.iron);
    p.r(7, 5, 2, 2, C.iron);
    p.r(8, 4, 1, 1, C.bark);
    p.r(9, 3, 1, 1, C.bark);
    p.r(10, 2, 1, 1, K.flame);
    spans(p, p.accent, [[0, 11, 13], [1, 10, 14], [2, 11, 15], [3, 12, 14], [1, 4, 6], [2, 3, 7], [3, 4, 6]]);
  },
  /** Contraband: Poison Flask: a crate with a flask of venom in it, fumes curling off the cork. */
  "act-contraband-poison": (p) => {
    crateFlask(p);
    p.r(10, 1, 1, 1, p.accent);
    p.r(11, 0, 1, 1, p.accent);
    crate(p);
  },
  /** Contraband: Healing Potion: a crate with a red potion in it, catching the light. */
  "act-contraband-healing": (p) => {
    crateFlask(p);
    p.r(5, 5, 1, 1, C.shine);
    crate(p);
  },
  /** Coral Field: coral branching up off the rock. */
  "act-coral": (p) => {
    p.r(7, 8, 2, 7, p.accent);
    p.l(7, 9, 4, 6, p.accent);
    p.r(3, 2, 2, 5, p.accent);
    p.l(8, 8, 11, 5, p.accent);
    p.r(11, 1, 2, 5, p.accent);
    p.r(7, 4, 1, 4, p.accent);
    p.r(1, 4, 2, 1, p.accent);
    p.r(13, 3, 2, 1, p.accent);
    p.r(5, 4, 1, 1, p.accent);
    p.r(8, 9, 1, 6, p.shade);
    p.r(4, 3, 1, 4, p.shade);
    p.r(12, 2, 1, 4, p.shade);
    for (const [x, y] of [[3, 2], [11, 1], [7, 4]] as const) p.r(x, y, 1, 1, C.shine);
    p.r(4, 14, 8, 1, C.iron);
  },
  /** Aqueous Regeneration: a drop of water with healing in it. */
  "act-droplet": (p) => {
    spans(p, p.accent, [[1, 7, 8], [2, 7, 8], [3, 6, 9], [4, 6, 9], [5, 5, 10], [6, 4, 11], [7, 3, 12], [8, 3, 12], [9, 3, 12], [10, 3, 12], [11, 4, 11], [12, 5, 10], [13, 6, 9]]);
    p.r(11, 8, 1, 3, p.shade);
    p.r(7, 6, 2, 6, C.shine);
    p.r(5, 8, 6, 2, C.shine);
    p.r(13, 2, 1, 1, C.shine);
    p.r(2, 4, 1, 1, C.shine);
  },
  /** Coral Armor: a scallop shell, ribbed and hard. */
  "act-shell": (p) => {
    spans(p, p.accent, [[2, 5, 10], [3, 3, 12], [4, 2, 13], [5, 1, 14], [6, 1, 14], [7, 1, 14], [8, 2, 13], [9, 3, 12], [10, 4, 11], [11, 5, 10]]);
    p.l(7, 11, 2, 5, p.shade);
    p.l(7, 11, 5, 3, p.shade);
    p.l(8, 11, 10, 3, p.shade);
    p.l(8, 11, 13, 5, p.shade);
    p.r(6, 2, 4, 1, C.shine);
    p.r(5, 12, 6, 2, p.accent);
    p.r(5, 13, 6, 1, p.shade);
  },
  /** Revitalizing Splash: water bursting up in a crown, healing in its spray. */
  "act-splash": (p) => {
    spans(p, p.accent, [[12, 2, 13], [13, 1, 14], [14, 3, 12]]);
    p.r(4, 8, 2, 4, p.accent);
    p.r(7, 6, 2, 6, p.accent);
    p.r(10, 8, 2, 4, p.accent);
    for (const [x, y, h] of [[3, 5, 2], [12, 5, 2], [1, 8, 1], [14, 8, 1]] as const) p.r(x, y, 1, h, p.accent);
    p.r(7, 2, 2, 2, p.accent);
    p.r(7, 6, 1, 3, C.shine);
    p.r(4, 12, 8, 1, C.shine);
    p.r(13, 0, 1, 3, C.shine);
    p.r(12, 1, 3, 1, C.shine);
  },
  /** Summon Sea Turtle: a sea turtle, head up, coming ashore. */
  "act-turtle": (p) => {
    const skin = "#a8d88c";
    spans(p, p.accent, [[4, 5, 10], [5, 3, 12], [6, 2, 13], [7, 2, 13], [8, 2, 13]]);
    p.r(6, 5, 1, 3, p.shade);
    p.r(9, 5, 1, 3, p.shade);
    p.r(3, 7, 10, 1, p.shade);
    p.r(6, 4, 3, 1, C.shine);
    p.r(2, 9, 12, 1, C.paper);
    spans(p, skin, [[6, 13, 14], [7, 13, 15], [8, 13, 15], [9, 14, 15]]);
    p.r(14, 7, 1, 1, C.dark);
    p.r(3, 10, 2, 2, skin);
    p.r(10, 10, 2, 2, skin);
    p.r(1, 8, 1, 1, skin);
  },
  /** Summon Sea Snake: a sea snake in an S, its head raised, tongue out. */
  "act-snake": (p) => {
    spans(p, p.accent, [[12, 2, 9], [13, 1, 9], [10, 9, 11], [11, 9, 11], [8, 4, 10], [9, 4, 10], [6, 3, 5], [7, 3, 5], [4, 4, 10], [5, 4, 10], [2, 10, 13], [3, 10, 14], [4, 11, 14]]);
    p.r(2, 13, 8, 1, p.shade);
    p.r(5, 9, 5, 1, p.shade);
    p.r(5, 5, 5, 1, p.shade);
    p.r(4, 4, 5, 1, C.shine);
    p.r(12, 2, 1, 1, C.dark);
    p.r(15, 3, 1, 1, "#ff4d4d");
    p.r(15, 4, 1, 1, "#ff4d4d");
  },
  /** Summon Seagulls: two gulls on the wing over the sea, black-tipped, the nearer with its yellow beak. */
  "act-seagull": (p) => {
    for (const [x0, y0, x1, y1] of [[1, 8, 4, 5], [4, 5, 7, 9], [7, 9, 10, 5], [10, 5, 14, 8]] as const) {
      p.l(x0, y0, x1, y1, p.accent);
      p.l(x0, y0 + 1, x1, y1 + 1, p.accent);
    }
    p.r(1, 8, 1, 2, C.dark);
    p.r(14, 8, 1, 2, C.dark);
    p.r(6, 9, 3, 2, p.accent);
    p.r(7, 11, 1, 1, "#e8b534");
    p.l(9, 2, 11, 1, C.iron);
    p.l(11, 1, 12, 3, C.iron);
    p.l(12, 3, 13, 1, C.iron);
    p.l(13, 1, 15, 2, C.iron);
    p.r(1, 14, 14, 1, "#3f8fc4");
    p.r(3, 15, 10, 1, "#2f6f9f");
  },
  /** Deluge: a heavy grey cloud, sheets of water pouring out of it and crashing in a splash at the bottom. */
  "act-deluge": (p) => {
    spans(p, C.iron, [[1, 4, 8], [2, 2, 12], [3, 1, 14], [4, 1, 14], [5, 2, 13]]);
    p.r(5, 1, 4, 1, C.steel);
    p.r(10, 2, 2, 1, C.steel);
    for (const x of [3, 6, 9, 12]) p.r(x, 6, 2, 7, p.accent);
    for (const x of [4, 7, 10, 13]) p.r(x, 7, 1, 5, C.shine);
    spans(p, p.accent, [[13, 1, 14], [14, 0, 15]]);
    for (const x of [1, 5, 10, 14]) p.r(x, 12, 1, 1, C.shine);
  },
  /** Destiny: a star falling on a trail of light toward an X marked on the ground. */
  "act-destiny": (p) => {
    for (let i = 0; i < 6; i++) p.r(1 + i, 1 + i, 2, 1, C.steel);
    spans(p, p.accent, [[5, 9, 9], [6, 8, 10], [7, 6, 12], [8, 7, 11], [9, 7, 11], [10, 6, 8], [10, 10, 12]]);
    p.r(9, 7, 1, 1, C.shine);
    p.l(9, 12, 12, 15, C.gold);
    p.l(12, 12, 9, 15, C.gold);
  },
  /** Meteor Shower: three burning rocks streaking down on long trails, one big and two small. */
  "act-meteor-shower": (p) => {
    for (const [x, y, n, r] of [[1, 1, 5, 2], [8, 0, 4, 1], [3, 7, 4, 1]] as const) {
      for (let i = 0; i < n; i++) p.r(x + i, y + i, 1, 1, i < n - 2 ? K.ember : K.flame);
      p.r(x + n, y + n, r + 1, r + 1, C.dark);
      p.r(x + n, y + n, 1, 1, p.accent);
    }
    p.r(11, 11, 4, 4, C.dark);
    p.r(11, 11, 2, 2, p.accent);
    for (let i = 0; i < 4; i++) p.r(7 + i, 7 + i, 1, 1, i < 2 ? K.ember : K.flame);
  },
  /** Sea Anemone: a squat anemone, its fronds waving up. */
  "act-anemone": (p) => {
    for (const [x0, x1, top] of [[3, 2, 5], [5, 4, 2], [7, 7, 1], [9, 10, 2], [11, 12, 4], [13, 14, 6]] as const) {
      p.l(x0, 10, x1, top, p.accent);
      p.r(x1, top, 1, 1, C.shine);
    }
    spans(p, p.accent, [[10, 3, 12], [11, 3, 12], [12, 3, 12], [13, 4, 11], [14, 4, 11]]);
    p.r(4, 14, 8, 1, p.shade);
    p.r(11, 11, 1, 3, p.shade);
    p.r(7, 10, 2, 1, C.dark);
    p.r(5, 12, 2, 1, C.shine);
  },
  /** Water Elemental Form: a figure of living water, arms out, its feet a swirl. */
  "act-water-form": (p) => {
    spans(p, p.accent, [[1, 6, 9], [2, 5, 10], [3, 5, 10], [4, 6, 9], [5, 4, 11], [6, 2, 13], [7, 1, 14], [8, 4, 11], [9, 4, 11], [10, 5, 10], [11, 5, 10], [12, 4, 11], [13, 3, 12], [14, 2, 13]]);
    p.r(6, 2, 1, 1, C.shine);
    p.r(9, 2, 1, 1, C.shine);
    p.r(10, 8, 1, 6, p.shade);
    p.r(3, 14, 10, 1, p.shade);
    p.r(6, 6, 1, 4, C.shine);
    p.r(1, 7, 1, 1, C.shine);
  },
  /** Water Slam: a fist of water coming down, the water splashing up where it lands. */
  "act-water-slam": (p) => {
    spans(p, p.accent, [[1, 5, 10], [2, 4, 11], [3, 4, 11], [4, 4, 11], [5, 4, 11], [6, 5, 10], [7, 6, 9]]);
    for (const x of [6, 8]) p.r(x, 2, 1, 3, p.shade);
    p.r(5, 2, 1, 1, C.shine);
    for (const x of [2, 5, 10, 13]) p.r(x, 9, 1, 2, p.accent);
    spans(p, p.accent, [[11, 3, 12], [12, 1, 14]]);
    p.r(1, 13, 14, 1, p.shade);
    p.r(6, 11, 4, 1, C.shine);
  },
  /** Gush: a jet of water, its head breaking into drops. */
  "act-gush": (p) => {
    spans(p, p.accent, [[6, 1, 11], [7, 1, 13], [8, 1, 14], [9, 1, 13], [10, 1, 11]]);
    p.r(2, 7, 8, 1, C.shine);
    p.r(1, 10, 10, 1, p.shade);
    for (const [x, y] of [[13, 4], [15, 6], [14, 11], [12, 12], [15, 9]] as const) p.r(x, y, 1, 1, p.accent);
  },
  /** Whirlpool: water wound into a spiral. */
  "act-whirlpool": (p) => {
    for (const [x, y, w, h] of [[2, 1, 12, 1], [13, 1, 1, 12], [2, 12, 12, 1], [2, 3, 1, 9], [2, 3, 9, 1], [10, 3, 1, 8], [4, 10, 7, 1], [4, 5, 1, 6], [4, 5, 5, 1], [8, 5, 1, 3]] as const) p.r(x, y, w, h, p.accent);
    p.r(3, 1, 4, 1, C.shine);
    p.r(3, 12, 10, 1, p.shade);
    p.r(6, 7, 2, 1, C.shine);
    p.r(1, 14, 14, 1, p.shade);
  },
  /** Water Whip: a lash of water cracking out and up, spray fanning off its tip. */
  "act-water-whip": (p) => {
    p.l(1, 14, 4, 11, p.accent);
    p.l(2, 14, 5, 11, p.accent);
    p.l(4, 11, 9, 9, p.accent);
    p.l(5, 11, 10, 9, p.accent);
    p.l(9, 9, 12, 5, p.accent);
    p.l(10, 9, 13, 5, p.accent);
    p.l(12, 5, 11, 2, p.accent);
    p.l(5, 12, 9, 10, p.shade);
    p.l(3, 12, 4, 11, C.shine);
    for (const [x, y] of [[14, 3], [15, 6], [14, 8], [13, 1], [9, 1]] as const) p.r(x, y, 1, 1, p.accent);
  },
  /** Lead by Example: a banner raised high, a star on it. */
  "act-banner": (p) => {
    p.r(3, 1, 1, 14, C.wood);
    p.r(3, 0, 1, 1, C.gold);
    spans(p, p.accent, [[2, 4, 12], [3, 4, 13], [4, 4, 13], [5, 4, 11], [6, 4, 10], [7, 4, 11], [8, 4, 13], [9, 4, 12]]);
    p.r(4, 2, 1, 8, p.shade);
    p.r(7, 5, 3, 1, C.shine);
    p.r(8, 4, 1, 3, C.shine);
    p.r(1, 15, 5, 1, C.bark);
  },
  /** Endure: a tower shield dug into the ground, a line scored before it, the blows glancing off. */
  "act-endure": (p) => {
    // The ground and the line scored in it.
    p.r(1, 13, 14, 1, C.bark);
    p.r(2, 12, 12, 1, p.accent);
    // The shield, tall and square, its foot in the ground.
    spans(p, C.steel, [[2, 5, 10], [3, 4, 11], [4, 4, 11], [5, 4, 11], [6, 4, 11], [7, 4, 11], [8, 4, 11], [9, 4, 11], [10, 4, 11], [11, 5, 10]]);
    p.r(4, 3, 1, 8, p.shade);
    p.r(7, 3, 2, 8, p.accent);
    p.r(5, 6, 6, 1, p.accent);
    p.r(11, 3, 1, 1, C.shine);
    // Blows glancing off it.
    p.r(13, 3, 2, 1, C.shine);
    p.r(14, 5, 2, 1, C.shine);
    p.r(13, 7, 2, 1, C.shine);
  },
  /** Against the Waves: a shield held up as a wave breaks white over it. */
  "act-breakwater": (p) => {
    spans(p, C.steel, [[5, 4, 11], [6, 4, 11], [7, 4, 11], [8, 4, 11], [9, 5, 10], [10, 5, 10], [11, 6, 9], [12, 7, 8]]);
    p.r(7, 5, 2, 7, C.gold);
    p.r(4, 5, 1, 4, C.shine);
    spans(p, p.accent, [[1, 6, 12], [2, 3, 14], [3, 1, 4], [3, 12, 15], [4, 1, 2], [4, 14, 15]]);
    p.r(9, 1, 3, 1, C.shine);
    p.r(13, 2, 1, 1, C.shine);
    spans(p, p.shade, [[13, 0, 5], [13, 10, 15], [14, 0, 15]]);
    p.r(1, 12, 2, 1, p.accent);
    p.r(13, 12, 2, 1, p.accent);
  },
  /** Overwhelm: a shoulder driving into a figure, sent back hard against a wall. */
  "act-overwhelm": (p) => {
    p.r(13, 1, 2, 14, C.iron);
    p.r(14, 1, 1, 14, C.dark);
    p.r(13, 4, 1, 1, C.steel);
    p.r(13, 10, 1, 1, C.steel);
    p.r(9, 4, 3, 3, C.bone);
    p.r(9, 7, 3, 6, p.shade);
    p.r(10, 13, 1, 2, p.shade);
    spans(p, p.accent, [[6, 2, 6], [7, 1, 7], [8, 1, 7], [9, 1, 7], [10, 2, 6]]);
    p.r(3, 7, 3, 2, C.shine);
    for (const [x, y] of [[12, 2], [12, 13], [11, 1]] as const) p.r(x, y, 1, 1, C.shine);
  },
  /** Stone Wall: a short wall of stone blocks, a banner of light along its top. */
  "act-stone-wall": (p) => {
    p.r(1, 6, 14, 9, C.iron);
    for (const y of [8, 11, 14]) p.r(1, y, 14, 1, C.dark);
    for (const [x, y] of [[5, 6], [10, 6], [3, 9], [8, 9], [13, 9], [5, 12], [10, 12]] as const) p.r(x, y, 1, 2, C.dark);
    p.r(1, 6, 14, 1, C.steel);
    for (const x of [1, 6, 11]) p.r(x, 3, 3, 3, C.iron);
    for (const x of [1, 6, 11]) p.r(x, 3, 3, 1, C.steel);
    spans(p, p.accent, [[1, 4, 12]]);
    p.r(2, 7, 2, 1, p.accent);
    p.r(12, 10, 2, 1, p.accent);
  },
  /** Depth Charge: a round iron mine, studded with horns, a fuse glowing on top, over its shadow. */
  "act-depth-charge": (p) => {
    spans(p, C.iron, [[4, 6, 9], [5, 4, 11], [6, 3, 12], [7, 3, 12], [8, 3, 12], [9, 3, 12], [10, 4, 11], [11, 6, 9]]);
    spans(p, C.dark, [[10, 5, 10], [11, 6, 9]]);
    p.r(5, 5, 2, 2, C.steel);
    p.r(5, 5, 1, 1, C.shine);
    for (const [x, y] of [[7, 2], [2, 7], [13, 7], [4, 3], [11, 3]] as const) p.r(x, y, 2, 2, C.iron);
    for (const [x, y] of [[7, 2], [2, 7], [13, 7], [4, 3], [11, 3]] as const) p.r(x, y, 1, 1, C.steel);
    p.r(7, 1, 2, 1, p.accent);
    p.r(1, 13, 14, 1, p.shade);
    p.r(3, 14, 10, 1, p.shade);
  },
  /** Stay Back!: a shield thrust out, and two rows of arcs driven off its face. */
  "act-stay-back": (p) => {
    spans(p, C.iron, [[2, 2, 4], [3, 1, 5], [4, 1, 5], [5, 1, 5], [6, 1, 5], [7, 1, 5], [8, 1, 5], [9, 1, 5], [10, 1, 5], [11, 2, 4], [12, 3, 3]]);
    spans(p, C.steel, [[3, 2, 4], [4, 2, 4], [5, 2, 4], [6, 2, 4], [7, 2, 4], [8, 2, 4], [9, 2, 4], [10, 2, 4], [11, 3, 3]]);
    p.r(3, 4, 1, 6, C.gold);
    p.r(2, 6, 3, 1, C.gold);
    p.r(2, 3, 1, 2, C.shine);
    // The two rows of the shove, the near one brighter.
    for (const [x, c] of [[8, p.accent], [12, p.shade]] as const) {
      p.l(x, 2, x + 2, 5, c);
      p.r(x + 2, 6, 1, 3, c);
      p.l(x + 2, 10, x, 13, c);
    }
    p.r(1, 14, 14, 1, p.shade);
  },
  /** Low Tide: the water drawn back from a ring of wet sand, and arrows on it pulling inward. */
  "act-low-tide": (p) => {
    spans(p, C.paper, [[9, 3, 12], [10, 2, 13], [11, 2, 13], [12, 3, 12]]);
    spans(p, p.accent, [[4, 4, 11], [5, 2, 13], [6, 1, 14], [7, 1, 3], [7, 12, 14], [8, 1, 2], [8, 13, 14]]);
    spans(p, p.shade, [[13, 1, 14], [14, 3, 12]]);
    p.r(7, 8, 2, 2, C.dark);
    for (const [x0, x1] of [[3, 5], [12, 10]] as const) {
      p.l(x0, 10, x1, 10, C.dark);
      p.r(x1, 9, 1, 3, C.dark);
    }
    p.r(5, 3, 6, 1, C.shine);
  },
  /** Bulwark Strike: a hammer swung from behind a shield, its blow glowing with the shield's light. */
  "act-bulwark": (p) => {
    spans(p, C.steel, [[6, 1, 7], [7, 1, 7], [8, 1, 7], [9, 1, 7], [10, 2, 6], [11, 2, 6], [12, 3, 5], [13, 4, 4]]);
    p.r(4, 6, 1, 7, C.gold);
    p.r(1, 8, 7, 1, C.gold);
    p.r(1, 6, 1, 3, C.shine);
    p.l(7, 13, 12, 5, C.wood);
    p.r(10, 1, 5, 4, C.iron);
    p.r(10, 1, 5, 1, C.steel);
    for (const [x, y] of [[15, 0], [9, 0], [15, 5], [8, 3]] as const) p.r(x, y, 1, 1, p.accent);
    p.r(11, 2, 3, 2, p.accent);
  },
  /** Taunt: a raised fist, a ring of red shouting out round it. */
  "act-taunt": (p) => {
    p.r(6, 5, 4, 5, C.bone);
    p.r(6, 5, 4, 1, C.shine);
    for (const x of [7, 8]) p.r(x, 6, 1, 3, C.paper);
    p.r(7, 10, 3, 5, C.bone);
    p.r(5, 7, 1, 2, C.bone);
    for (const [x, y] of [[7, 1], [8, 1], [3, 2], [12, 2], [1, 6], [14, 6], [1, 9], [14, 9], [3, 13], [12, 13]] as const) p.r(x, y, 1, 1, p.accent);
    p.l(4, 1, 2, 3, p.shade);
    p.l(11, 1, 13, 3, p.shade);
    p.r(0, 7, 2, 2, p.accent);
    p.r(14, 7, 2, 2, p.accent);
  },
  // ---- the Warlock's ----
  /** Curse of Drowning: a pale drowned hand reaching up out of the waves, bubbles rising off it. */
  "act-drown-curse": (p) => {
    p.r(6, 7, 4, 5, K.drowned);
    p.r(6, 7, 1, 5, K.drownedDark);
    p.r(5, 4, 6, 4, K.drowned);
    p.r(5, 4, 1, 4, K.drownedDark);
    p.r(5, 1, 1, 3, K.drowned);
    p.r(7, 0, 1, 4, K.drowned);
    p.r(9, 1, 1, 3, K.drowned);
    p.r(11, 4, 1, 2, K.drowned);
    spans(p, p.accent, [[11, 0, 5], [11, 10, 15], [12, 0, 15], [13, 0, 15]]);
    spans(p, p.shade, [[14, 0, 15], [15, 1, 14]]);
    p.r(1, 11, 3, 1, C.shine);
    p.r(12, 11, 3, 1, C.shine);
    for (const [x, y] of [[13, 3], [14, 1], [2, 6], [12, 6]] as const) p.r(x, y, 1, 1, C.shine);
  },
  /** Summon Sunken Sailors: a sailor's skull under a tricorn, kelp hanging off it, its eyes lit from the deep. */
  "act-sailors": (p) => {
    spans(p, C.dark, [[1, 5, 10], [2, 4, 11], [3, 1, 14], [4, 2, 13]]);
    p.r(2, 3, 12, 1, C.gold);
    spans(p, K.drowned, [[5, 4, 11], [6, 3, 12], [7, 3, 12], [8, 3, 12], [9, 4, 11], [10, 5, 10]]);
    p.r(5, 7, 2, 2, C.dark);
    p.r(9, 7, 2, 2, C.dark);
    p.r(5, 7, 1, 1, p.accent);
    p.r(10, 7, 1, 1, p.accent);
    p.r(7, 9, 2, 1, C.dark);
    p.r(5, 11, 6, 2, K.drowned);
    p.r(6, 12, 1, 1, C.dark);
    p.r(9, 12, 1, 1, C.dark);
    p.l(3, 8, 2, 15, K.leaf);
    p.l(12, 8, 13, 15, K.leaf);
    p.r(4, 13, 1, 2, K.leafLit);
  },
  /** Summon Sea Monster: a dark heap of a thing, one great eye glowing in it and lesser ones round it, tentacles curling up off it. */
  "act-sea-monster": (p) => {
    const skin = "#1d3b3a";
    const dark = "#0d1d20";
    const pale = "#6f9a86";
    spans(p, skin, [[8, 5, 10], [9, 3, 12], [10, 2, 13], [11, 1, 14], [12, 1, 14], [13, 1, 14], [14, 2, 13]]);
    spans(p, dark, [[13, 1, 3], [14, 2, 4], [12, 12, 14], [13, 13, 14]]);
    // Tentacles: two curling up and out of each side of it.
    for (const [x, y] of [[3, 8], [2, 7], [1, 6], [1, 5], [2, 4], [3, 4], [5, 7], [5, 6], [4, 5], [4, 4], [4, 3], [5, 2], [10, 7], [11, 6], [11, 5], [11, 4], [10, 3], [10, 2], [12, 8], [13, 7], [14, 6], [14, 5], [13, 4], [12, 4]] as const) p.r(x, y, 1, 1, skin);
    for (const [x, y] of [[1, 5], [4, 4], [11, 4], [14, 5]] as const) p.r(x, y, 1, 1, pale);
    // The great eye, its slit pupil, and lesser eyes round it.
    spans(p, p.accent, [[9, 6, 9], [10, 5, 10], [11, 6, 9]]);
    p.r(7, 9, 2, 3, C.dark);
    for (const [x, y] of [[3, 11], [12, 10], [4, 13], [11, 13]] as const) p.r(x, y, 1, 1, p.accent);
    // A gash of a mouth under it, and teeth.
    p.r(5, 13, 6, 1, C.dark);
    for (const x of [6, 8, 10]) p.r(x, 13, 1, 1, C.bone);
  },
  /** Curse of Restlessness: footprints wandering off every which way, a curse's mark glowing in each step. */
  "act-restless": (p) => {
    // Three bare footprints, heel and toes, in a crooked line.
    for (const [x, y] of [[2, 9], [7, 4], [11, 9]] as const) {
      p.r(x, y + 2, 3, 3, C.dark);
      p.r(x + 1, y + 5, 1, 1, C.dark);
      for (const t of [0, 1, 2]) p.r(x + t, y, 1, 1, C.dark);
      p.r(x + 1, y + 3, 1, 1, p.accent);
    }
    // Swirls of the curse between them.
    for (const [x, y] of [[5, 8], [6, 9], [10, 6], [9, 7], [1, 14], [14, 14]] as const) p.r(x, y, 1, 1, p.shade);
    p.r(13, 1, 1, 2, p.accent);
    p.r(12, 2, 3, 1, p.accent);
  },
  /** Siren's Call: a siren of pale light, her head back and her hair streaming, singing out a note. */
  "act-siren": (p) => {
    // Her hair, streaming back behind her.
    spans(p, p.shade, [[2, 3, 6], [3, 2, 7], [4, 2, 3], [5, 2, 3], [6, 2, 4], [7, 3, 4]]);
    // Her head and face, her body, and her arm reaching up.
    spans(p, C.shine, [[3, 4, 6], [4, 4, 6], [5, 5, 6]]);
    p.r(6, 4, 1, 1, C.dark);
    spans(p, p.accent, [[6, 5, 7], [7, 5, 8], [8, 5, 8], [9, 5, 7]]);
    p.l(8, 6, 10, 4, p.accent);
    // Her tail curling round under her, to a fin.
    spans(p, p.accent, [[10, 5, 8], [11, 6, 9], [12, 7, 10], [13, 9, 11]]);
    spans(p, p.shade, [[12, 12, 13], [13, 12, 14], [14, 11, 14], [11, 12, 12]]);
    // The note she sings.
    p.r(12, 1, 1, 5, C.dark);
    p.r(13, 1, 2, 1, C.dark);
    p.r(10, 5, 2, 2, C.dark);
  },
  /** Red Sky at Morning: a red dawn, the sun half up out of a dark sea and its light running red across the water. */
  "act-red-sky": (p) => {
    spans(p, p.shade, [[1, 2, 13], [2, 1, 14]]);
    spans(p, p.accent, [[3, 1, 14], [4, 1, 14], [5, 1, 14]]);
    spans(p, K.ember, [[6, 1, 14], [7, 1, 14], [8, 1, 14]]);
    spans(p, K.flame, [[5, 6, 9], [6, 5, 10], [7, 4, 11], [8, 4, 11]]);
    spans(p, K.light, [[6, 7, 8], [7, 6, 9]]);
    spans(p, "#24405e", [[9, 1, 14], [10, 1, 14], [11, 2, 13], [12, 2, 13], [13, 3, 12]]);
    p.r(4, 9, 8, 1, K.flame);
    p.r(6, 11, 4, 1, p.accent);
    p.r(7, 13, 2, 1, p.accent);
  },
  /** Unholy Waters: a flood of dark water, and fire bursting up out of the middle of it. */
  "act-unholy": (p) => {
    spans(p, K.ember, [[1, 7, 8], [2, 6, 8], [3, 6, 9], [4, 5, 9], [5, 5, 10], [6, 4, 10], [7, 4, 11], [8, 5, 10], [9, 5, 10]]);
    spans(p, K.flame, [[4, 7, 7], [5, 6, 8], [6, 6, 9], [7, 6, 9], [8, 7, 8]]);
    p.r(7, 7, 1, 2, K.light);
    spans(p, p.accent, [[8, 0, 3], [8, 12, 15], [9, 0, 4], [9, 11, 15], [10, 0, 15], [11, 0, 15]]);
    spans(p, p.shade, [[12, 0, 15], [13, 0, 15], [14, 1, 14]]);
    p.r(1, 8, 2, 1, C.shine);
    p.r(13, 8, 2, 1, C.shine);
    p.r(4, 12, 2, 1, C.shine);
    p.r(10, 13, 2, 1, C.shine);
  },
  /** The Black Spot: a torn scrap of a page, a round black spot daubed on it and a word scrawled under. */
  "act-black-spot": (p) => {
    spans(p, C.paper, [[2, 3, 12], [3, 2, 13], [4, 2, 13], [5, 2, 14], [6, 2, 14], [7, 1, 14], [8, 2, 14], [9, 2, 13], [10, 2, 13], [11, 3, 13], [12, 3, 12], [13, 4, 11]]);
    for (const [x, y] of [[5, 2], [9, 2], [14, 6], [1, 7], [13, 10], [7, 13]] as const) p.r(x, y, 1, 1, K.paperDark);
    p.r(2, 9, 1, 2, K.paperDark);
    spans(p, C.dark, [[4, 6, 9], [5, 5, 10], [6, 5, 10], [7, 5, 10], [8, 6, 9]]);
    p.r(6, 5, 1, 1, p.accent);
    p.r(4, 10, 3, 1, C.bark);
    p.r(8, 10, 4, 1, C.bark);
    p.r(6, 12, 3, 1, C.bark);
  },
  /** A drowned gunner's flintlock: a long iron barrel belled at the muzzle, the lock and hammer, a curved wooden butt. */
  "act-pistol": (p) => {
    p.r(4, 5, 10, 2, C.iron);
    p.r(4, 5, 10, 1, C.steel);
    p.r(14, 4, 1, 4, C.iron);
    p.r(4, 7, 6, 1, C.wood);
    p.r(3, 4, 3, 3, C.steel);
    p.r(3, 2, 1, 2, C.iron);
    spans(p, C.wood, [[7, 1, 4], [8, 1, 4], [9, 0, 3], [10, 0, 3], [11, 0, 3], [12, 0, 2]]);
    p.r(0, 13, 3, 1, C.gold);
    p.r(6, 8, 1, 2, C.iron);
    p.r(15, 3, 1, 1, p.accent);
    p.r(15, 7, 1, 1, p.accent);
  },
  // ---- weapon abilities' own ----
  // Each weapon ability has a drawing of its own: two on one weapon never share a picture.
  /** Armor Crush: a breastplate cracked down the middle, the flail's head still on it. */
  "act-armor-crush": (p) => {
    spans(p, C.steel, [[3, 2, 5], [3, 10, 12], [4, 2, 12], [5, 2, 12], [6, 2, 12], [7, 3, 11], [8, 3, 11], [9, 4, 10], [10, 4, 10], [11, 5, 9], [12, 6, 8]]);
    p.r(3, 4, 1, 4, C.shine);
    p.r(7, 5, 1, 7, C.iron);
    p.l(10, 4, 8, 7, C.dark);
    p.l(8, 7, 9, 10, C.dark);
    p.r(11, 0, 4, 3, C.iron);
    p.r(12, 0, 2, 1, C.steel);
    for (const [x, y] of [[10, 1], [15, 1], [13, 3], [12, 5], [11, 7]] as const) p.r(x, y, 1, 1, p.accent);
  },
  /** Bludgeon: a gun swung stock first, the butt landing with a crack. */
  "act-bludgeon": (p) => {
    p.l(1, 14, 7, 8, C.iron);
    p.l(2, 14, 8, 8, C.steel);
    p.r(1, 13, 1, 1, C.dark);
    spans(p, C.wood, [[3, 11, 12], [4, 10, 13], [5, 9, 13], [6, 8, 12], [7, 7, 11], [8, 7, 10], [9, 8, 9]]);
    p.l(11, 3, 14, 6, C.bark);
    p.r(7, 9, 2, 1, C.gold);
    for (const [x, y] of [[14, 1], [15, 3], [12, 0], [15, 8]] as const) p.r(x, y, 1, 1, p.accent);
    p.r(1, 15, 6, 1, p.shade);
  },
  /** Disarming Chop: an axe biting in, a sword knocked spinning from the hand. */
  "act-disarming-chop": (p) => {
    p.l(3, 14, 9, 8, C.wood);
    p.l(4, 14, 10, 8, C.bark);
    spans(p, C.steel, [[4, 10, 11], [5, 9, 13], [6, 9, 14], [7, 10, 14], [8, 11, 13], [9, 12, 12]]);
    p.l(12, 5, 14, 7, C.shine);
    p.l(1, 1, 5, 5, C.steel);
    p.l(2, 1, 5, 4, C.shine);
    p.l(4, 6, 6, 4, C.gold);
    p.r(6, 6, 1, 1, C.bark);
    for (const [x, y] of [[0, 4], [1, 6], [7, 0], [8, 2]] as const) p.r(x, y, 1, 1, p.accent);
  },
  /** Pistol Whip: a pistol held by the barrel, its butt cracking down. */
  "act-pistol-whip": (p) => {
    p.r(1, 4, 9, 2, C.iron);
    p.r(1, 4, 9, 1, C.steel);
    p.r(0, 3, 1, 4, C.iron);
    p.r(9, 3, 3, 3, C.steel);
    p.r(10, 1, 1, 2, C.iron);
    spans(p, C.wood, [[6, 9, 12], [7, 10, 13], [8, 10, 13], [9, 11, 14], [10, 11, 14], [11, 12, 14]]);
    p.r(12, 12, 3, 1, C.gold);
    p.r(8, 6, 1, 2, C.iron);
    for (const [x, y] of [[15, 13], [13, 14], [11, 13], [15, 11]] as const) p.r(x, y, 1, 1, p.accent);
  },
  /** Rust Armor: a helm going red with rust, flakes of it falling away. */
  "act-rust-armor": (p) => {
    spans(p, C.steel, [[2, 5, 10], [3, 4, 11], [4, 3, 12], [5, 3, 12], [6, 3, 12], [7, 3, 12], [8, 3, 12], [9, 3, 12], [10, 3, 5], [10, 10, 12], [11, 3, 5], [11, 10, 12]]);
    p.r(6, 3, 1, 1, C.shine);
    p.r(4, 6, 8, 1, C.dark);
    p.r(7, 7, 2, 3, C.iron);
    p.r(4, 3, 3, 2, p.accent);
    p.r(10, 8, 2, 2, p.accent);
    p.r(11, 4, 1, 2, p.shade);
    p.r(3, 9, 2, 2, p.shade);
    p.r(3, 10, 1, 2, p.accent);
    for (const [x, y] of [[5, 13], [8, 14], [11, 13], [13, 15], [2, 14]] as const) p.r(x, y, 1, 1, p.accent);
  },
  /** Sturdy Blow: the anchor brought down, a shield's light flaring round it. */
  "act-sturdy-blow": (p) => {
    p.r(6, 0, 4, 1, C.iron);
    p.r(6, 1, 1, 1, C.iron);
    p.r(9, 1, 1, 1, C.iron);
    p.r(4, 3, 8, 1, C.wood);
    p.r(7, 2, 2, 10, C.iron);
    p.r(7, 2, 1, 10, C.steel);
    p.l(3, 10, 7, 13, C.iron);
    p.l(12, 10, 8, 13, C.iron);
    p.r(2, 9, 2, 2, C.steel);
    p.r(12, 9, 2, 2, C.steel);
    p.r(7, 12, 2, 2, C.iron);
    p.r(2, 15, 12, 1, C.bark);
    spans(p, p.accent, [[3, 0, 0], [4, 0, 0], [5, 0, 0], [6, 0, 0], [3, 15, 15], [4, 15, 15], [5, 15, 15], [6, 15, 15], [2, 1, 1], [2, 14, 14]]);
    p.r(0, 13, 1, 1, p.accent);
    p.r(15, 13, 1, 1, p.accent);
  },
  /** Barbed Line: a barbed head flying out on a line. */
  "act-barbed-line": (p) => {
    p.l(5, 10, 12, 3, C.steel);
    p.r(11, 1, 4, 1, C.steel);
    p.r(14, 1, 1, 4, C.steel);
    p.r(13, 2, 1, 1, C.shine);
    p.r(8, 5, 1, 1, C.steel);
    p.r(10, 7, 1, 1, C.steel);
    p.r(7, 6, 1, 1, C.iron);
    p.r(9, 8, 1, 1, C.iron);
    p.l(5, 10, 4, 12, p.accent);
    p.l(4, 12, 2, 12, p.accent);
    p.l(2, 12, 1, 14, p.accent);
    p.r(0, 15, 1, 1, p.shade);
  },
  /** Snag: a grapnel thrown on its rope, its prongs open. */
  "act-snag": (p) => {
    p.r(6, 1, 4, 1, C.iron);
    p.r(6, 2, 1, 1, C.iron);
    p.r(9, 2, 1, 1, C.iron);
    p.r(7, 3, 2, 8, C.iron);
    p.r(7, 3, 1, 8, C.steel);
    p.l(7, 11, 4, 13, C.steel);
    p.l(4, 13, 3, 10, C.steel);
    p.l(8, 11, 11, 13, C.steel);
    p.l(11, 13, 12, 10, C.steel);
    p.r(7, 11, 2, 3, C.steel);
    p.r(3, 9, 1, 1, C.shine);
    p.r(12, 9, 1, 1, C.shine);
    p.l(6, 1, 3, 1, p.accent);
    p.l(3, 1, 1, 3, p.accent);
    p.l(1, 3, 1, 6, p.accent);
  },
  /** Tear: the gaff's hook, blood running off its point. */
  "act-tear": (p) => {
    p.r(4, 9, 2, 6, C.wood);
    p.r(4, 9, 1, 6, C.bark);
    p.r(5, 4, 1, 5, C.steel);
    p.l(5, 4, 7, 2, C.steel);
    p.r(8, 1, 2, 1, C.steel);
    p.l(10, 2, 11, 4, C.steel);
    p.r(11, 4, 1, 3, C.steel);
    p.r(10, 7, 1, 1, C.shine);
    p.r(6, 3, 1, 1, C.shine);
    spans(p, p.accent, [[9, 12, 12], [10, 11, 13], [11, 11, 13], [12, 12, 12]]);
    p.r(9, 9, 1, 2, p.accent);
    p.r(13, 14, 1, 1, p.shade);
    p.r(8, 13, 1, 1, p.shade);
  },
  /** Throw Pike: a pike flying point first, the air streaming past it. */
  "act-throw-pike": (p) => {
    p.l(1, 14, 11, 4, C.wood);
    p.l(2, 14, 11, 5, C.bark);
    spans(p, C.steel, [[1, 13, 14], [2, 12, 14], [3, 11, 13], [4, 11, 12]]);
    p.r(15, 0, 1, 1, C.shine);
    p.r(13, 1, 1, 1, C.shine);
    p.r(10, 5, 2, 1, C.gold);
    p.l(2, 9, 5, 6, p.accent);
    p.l(6, 14, 9, 11, p.accent);
    p.l(0, 11, 1, 10, p.shade);
  },
  /** Goading Strike: a pike's point jabbing in, the target's temper flaring. */
  "act-goading-strike": (p) => {
    p.l(0, 15, 7, 8, C.wood);
    p.l(1, 15, 7, 9, C.bark);
    spans(p, C.steel, [[4, 10, 11], [5, 9, 11], [6, 8, 10], [7, 7, 9], [8, 8, 8]]);
    p.r(11, 3, 1, 1, C.shine);
    p.r(6, 9, 2, 1, C.gold);
    p.r(13, 6, 2, 5, p.accent);
    p.r(13, 12, 2, 2, p.accent);
    p.r(14, 6, 1, 5, p.shade);
    for (const [x, y] of [[12, 1], [14, 2], [9, 1]] as const) p.r(x, y, 1, 1, p.accent);
  },
  /** Binding Kelp: kelp lashed round a figure, its fronds trailing off. */
  "act-binding-kelp": (p) => {
    p.r(6, 1, 4, 3, C.iron);
    p.r(5, 4, 6, 10, C.iron);
    p.r(6, 1, 4, 1, C.steel);
    p.r(5, 4, 1, 10, C.steel);
    p.r(4, 14, 8, 1, C.bark);
    p.l(5, 5, 10, 7, p.accent);
    p.l(5, 9, 10, 11, p.accent);
    p.l(5, 12, 10, 13, p.shade);
    p.l(11, 7, 14, 5, K.leaf);
    p.l(14, 5, 15, 2, K.leafLit);
    p.l(4, 9, 2, 7, K.leaf);
    p.l(2, 7, 1, 4, K.leafLit);
    p.l(11, 12, 13, 13, K.leaf);
  },
  /** Blasting Tone: a note, and the sound of it striking out in rings. */
  "act-blasting-tone": (p) => {
    p.r(5, 3, 1, 8, C.gold);
    p.r(6, 3, 2, 1, C.gold);
    p.r(7, 4, 1, 1, C.gold);
    spans(p, C.gold, [[9, 2, 5], [10, 1, 5], [11, 1, 4], [12, 2, 3]]);
    p.r(2, 10, 1, 1, K.light);
    for (const [x, h] of [[9, 2], [11, 4], [13, 6]] as const) {
      p.r(x, 7 - h, 1, 2 * h + 1, p.accent);
      p.r(x - 1, 7 - h - 1, 1, 1, p.shade);
      p.r(x - 1, 7 + h + 1, 1, 1, p.shade);
    }
  },
  /** Second Wind: a note with an arrow springing up beside it. */
  "act-second-wind": (p) => {
    p.r(5, 3, 1, 8, C.gold);
    p.r(6, 3, 2, 1, C.gold);
    p.r(7, 4, 1, 1, C.gold);
    spans(p, C.gold, [[9, 2, 5], [10, 1, 5], [11, 1, 4], [12, 2, 3]]);
    p.r(2, 10, 1, 1, K.light);
    p.r(11, 5, 2, 9, p.accent);
    spans(p, p.accent, [[2, 11, 12], [3, 10, 13], [4, 9, 14]]);
    p.r(12, 5, 1, 9, p.shade);
  },
  /** Soothing Tone: a note in soft ripples, and a little healing. */
  "act-soothing-tone": (p) => {
    p.r(8, 2, 1, 8, C.gold);
    p.r(9, 2, 2, 1, C.gold);
    p.r(10, 3, 1, 1, C.gold);
    spans(p, C.gold, [[8, 5, 8], [9, 4, 8], [10, 4, 7], [11, 5, 6]]);
    p.r(5, 9, 1, 1, K.light);
    p.r(1, 5, 1, 5, p.accent);
    p.r(2, 4, 1, 1, p.accent);
    p.r(2, 10, 1, 1, p.accent);
    p.r(14, 5, 1, 5, p.accent);
    p.r(13, 4, 1, 1, p.accent);
    p.r(13, 10, 1, 1, p.accent);
    p.r(11, 13, 3, 1, p.accent);
    p.r(12, 12, 1, 3, p.accent);
  },
  /** Stand Strong: feet planted wide, a dome of shield over them. */
  "act-stand-strong": (p) => {
    p.r(7, 4, 2, 2, C.bone);
    p.r(6, 6, 4, 4, C.iron);
    p.r(6, 6, 4, 1, C.steel);
    p.l(6, 10, 4, 13, C.iron);
    p.l(9, 10, 11, 13, C.iron);
    p.r(3, 13, 2, 1, C.bark);
    p.r(11, 13, 2, 1, C.bark);
    p.r(0, 14, 16, 1, C.bark);
    spans(p, p.accent, [[1, 5, 10], [2, 3, 4], [2, 11, 12], [3, 2, 2], [3, 13, 13], [4, 1, 1], [4, 14, 14]]);
    p.r(1, 5, 1, 9, p.accent);
    p.r(14, 5, 1, 9, p.accent);
    p.r(1, 13, 1, 1, p.shade);
    p.r(14, 13, 1, 1, p.shade);
  },
  /** Take Aim: a sight's ring and cross, steady on its mark. */
  "act-take-aim": (p) => {
    p.r(6, 2, 4, 1, p.accent);
    p.r(6, 13, 4, 1, p.accent);
    p.r(2, 6, 1, 4, p.accent);
    p.r(13, 6, 1, 4, p.accent);
    for (const [x, y] of [[4, 3], [5, 3], [3, 4], [3, 5], [10, 3], [11, 3], [12, 4], [12, 5], [3, 10], [3, 11], [4, 12], [5, 12], [12, 10], [12, 11], [10, 12], [11, 12]] as const) p.r(x, y, 1, 1, p.accent);
    p.r(7, 0, 2, 5, C.steel);
    p.r(7, 11, 2, 5, C.steel);
    p.r(0, 7, 5, 2, C.steel);
    p.r(11, 7, 5, 2, C.steel);
    p.r(7, 7, 2, 2, p.shade);
  },
  /** Clarion Call: a brass horn sounding, and the healing it carries. */
  "act-clarion-call": (p) => {
    p.r(0, 8, 2, 1, C.gold);
    p.r(2, 8, 6, 2, C.gold);
    p.r(2, 8, 6, 1, K.light);
    spans(p, C.gold, [[4, 10, 11], [5, 9, 12], [6, 8, 12], [7, 8, 12], [8, 8, 12], [9, 8, 12], [10, 8, 12], [11, 8, 12], [12, 9, 12], [13, 10, 11]]);
    p.r(12, 6, 1, 6, C.bark);
    p.r(9, 5, 1, 2, K.light);
    p.r(14, 7, 1, 4, p.accent);
    p.r(15, 5, 1, 1, p.accent);
    p.r(15, 12, 1, 1, p.accent);
    p.r(2, 2, 5, 1, p.accent);
    p.r(4, 0, 1, 5, p.accent);
  },
  /** Coral Burst: coral branching out from a single root, sharp at every tip. */
  "act-coral-burst": (p) => {
    p.r(0, 13, 4, 3, p.shade);
    p.l(2, 13, 7, 8, p.accent);
    p.l(3, 13, 8, 8, p.accent);
    p.l(7, 8, 9, 3, p.accent);
    p.l(8, 8, 14, 6, p.accent);
    p.l(4, 11, 4, 6, p.accent);
    p.l(5, 11, 10, 12, p.accent);
    p.l(10, 12, 14, 11, p.accent);
    for (const [x, y] of [[9, 2], [15, 5], [4, 5], [15, 11], [10, 4]] as const) p.r(x, y, 1, 1, C.shine);
    p.r(6, 9, 1, 1, C.shine);
  },
  /** Vile Splash: foul bilge flung from the chalice, pooling where it lands. */
  "act-vile-splash": (p) => {
    spans(p, C.gold, [[3, 0, 5], [4, 0, 5], [5, 1, 4], [6, 2, 3]]);
    p.r(1, 3, 4, 1, p.accent);
    p.r(2, 7, 1, 3, C.gold);
    p.r(0, 10, 5, 1, C.gold);
    p.r(5, 1, 2, 1, p.accent);
    p.r(8, 0, 2, 1, p.accent);
    p.r(11, 1, 2, 2, p.accent);
    p.r(13, 4, 1, 2, p.accent);
    p.r(14, 7, 1, 1, p.accent);
    spans(p, p.accent, [[12, 9, 14], [13, 7, 15], [14, 8, 15]]);
    p.r(8, 14, 8, 1, p.shade);
    p.r(10, 12, 2, 1, C.shine);
  },
  /** Drink Deeply: the chalice brimming over with something green, bubbling. */
  "act-drink-deeply": (p) => {
    spans(p, C.gold, [[3, 2, 13], [4, 2, 13], [5, 3, 12], [6, 3, 12], [7, 4, 11], [8, 5, 10]]);
    p.r(3, 3, 10, 1, p.accent);
    p.r(1, 3, 1, 4, p.accent);
    p.r(1, 7, 1, 1, p.shade);
    p.r(4, 4, 1, 2, K.light);
    p.r(7, 9, 2, 3, C.gold);
    p.r(4, 12, 8, 2, C.gold);
    p.r(4, 13, 8, 1, C.wood);
    for (const [x, y] of [[6, 1], [9, 0], [11, 1]] as const) p.r(x, y, 1, 1, p.accent);
    p.r(8, 2, 1, 1, p.shade);
  },
  /** Recover: a heart, and breath coming back. */
  "act-recover": (p) => {
    spans(p, p.accent, [[3, 3, 6], [3, 9, 12], [4, 2, 13], [5, 2, 13], [6, 2, 13], [7, 3, 12], [8, 4, 11], [9, 5, 10], [10, 6, 9], [11, 7, 8]]);
    p.r(4, 4, 2, 1, C.shine);
    p.r(3, 5, 1, 1, C.shine);
    spans(p, p.shade, [[7, 10, 12], [8, 9, 11], [9, 8, 10]]);
    p.r(13, 0, 1, 3, C.shine);
    p.r(12, 1, 3, 1, C.shine);
    p.r(1, 13, 3, 1, C.steel);
    p.r(3, 14, 4, 1, C.steel);
  },
  /** Rejuvenate: a sprout coming up, healing now and again after. */
  "act-rejuvenate": (p) => {
    p.r(7, 6, 2, 8, K.leaf);
    spans(p, K.leafLit, [[5, 3, 5], [6, 2, 6], [7, 4, 6]]);
    spans(p, K.leafLit, [[3, 10, 12], [4, 9, 13], [5, 9, 11]]);
    p.r(3, 6, 2, 1, K.leaf);
    p.r(10, 5, 1, 1, K.leaf);
    p.r(3, 14, 10, 1, C.bark);
    p.r(2, 0, 1, 3, p.accent);
    p.r(1, 1, 3, 1, p.accent);
    p.r(13, 8, 1, 3, p.accent);
    p.r(12, 9, 3, 1, p.accent);
  },
  /** Restore: healing, and the chain of what ails them broken. */
  "act-restore": (p) => {
    p.r(7, 0, 2, 8, p.accent);
    p.r(4, 3, 8, 2, p.accent);
    p.r(8, 0, 1, 8, p.shade);
    p.r(4, 4, 8, 1, p.shade);
    p.r(7, 1, 1, 2, C.shine);
    p.r(1, 10, 5, 1, C.iron);
    p.r(1, 13, 5, 1, C.iron);
    p.r(1, 10, 1, 4, C.iron);
    p.r(10, 10, 5, 1, C.iron);
    p.r(10, 13, 5, 1, C.iron);
    p.r(14, 10, 1, 4, C.iron);
    p.r(2, 10, 3, 1, C.steel);
    p.r(11, 10, 3, 1, C.steel);
    for (const [x, y] of [[7, 10], [8, 12], [7, 14], [6, 12], [9, 10]] as const) p.r(x, y, 1, 1, C.shine);
  },
  /** Wind's Blessing: a feather on the wind, and a little healing with it. */
  "act-winds-blessing": (p) => {
    // The vane either side of the quill, pale above and shaded below, notched near the foot.
    p.l(3, 10, 10, 3, p.accent);
    p.l(3, 9, 9, 3, p.accent);
    p.l(4, 8, 8, 4, p.accent);
    p.l(5, 12, 12, 5, p.shade);
    p.l(6, 12, 12, 6, p.shade);
    p.l(7, 11, 11, 7, p.shade);
    p.l(1, 14, 12, 3, C.shine);
    p.r(13, 2, 1, 1, C.shine);
    p.r(8, 12, 6, 1, C.steel);
    p.r(14, 11, 1, 1, C.steel);
    p.r(10, 14, 5, 1, C.steel);
    p.r(1, 1, 3, 1, K.leafLit);
    p.r(2, 0, 1, 3, K.leafLit);
  },
  /** Strike: the flail's spiked ball on its chain, swung round. */
  "act-flail": (p) => {
    p.l(1, 14, 4, 11, C.wood);
    p.l(2, 14, 5, 11, C.bark);
    p.r(0, 14, 2, 2, C.gold);
    for (const [x, y] of [[5, 10], [6, 8], [7, 7], [8, 6]] as const) p.r(x, y, 1, 1, C.iron);
    spans(p, C.iron, [[2, 10, 12], [3, 9, 13], [4, 9, 13], [5, 9, 13], [6, 10, 12]]);
    p.r(10, 3, 2, 1, C.steel);
    for (const [x, y] of [[11, 0], [11, 1], [14, 4], [15, 4], [11, 7], [7, 3], [8, 4]] as const) p.r(x, y, 1, 1, p.accent);
    p.r(13, 1, 1, 1, p.accent);
    p.r(13, 7, 1, 1, p.accent);
  },
  /** Slicing Wind: a crescent blade of wind, the gust trailing after it. */
  "act-slicing-wind": (p) => {
    spans(p, p.accent, [[2, 7, 10], [3, 9, 12], [4, 11, 13], [5, 12, 13], [6, 12, 14], [7, 12, 14], [8, 12, 14], [9, 12, 13], [10, 11, 13], [11, 9, 12], [12, 7, 10]]);
    p.r(14, 6, 1, 3, C.shine);
    p.r(10, 2, 1, 1, C.shine);
    p.r(1, 5, 6, 1, C.steel);
    p.r(3, 7, 7, 1, C.steel);
    p.r(1, 9, 6, 1, C.steel);
  },
  /** Focus Light: a lens gathering the light into one thin beam. */
  "act-focus-light": (p) => {
    p.r(2, 4, 4, 1, C.gold);
    p.r(2, 10, 4, 1, C.gold);
    p.r(1, 5, 1, 5, C.gold);
    p.r(6, 5, 1, 5, C.gold);
    p.r(2, 5, 4, 5, K.glass);
    p.r(3, 6, 1, 2, C.shine);
    p.l(2, 11, 0, 14, C.wood);
    p.r(7, 7, 7, 1, p.accent);
    p.r(14, 5, 1, 5, C.shine);
    p.r(12, 7, 4, 1, C.shine);
    p.r(13, 6, 1, 1, p.accent);
    p.r(13, 8, 1, 1, p.accent);
  },
  /** Lightning Strike: a bolt out of a dark cloud, down to the ground. */
  "act-lightning-strike": (p) => {
    spans(p, C.iron, [[1, 4, 9], [2, 2, 12], [3, 1, 13], [4, 2, 12]]);
    p.r(4, 1, 5, 1, C.steel);
    p.r(3, 2, 3, 1, C.steel);
    p.l(8, 5, 6, 8, p.accent);
    p.l(9, 5, 7, 8, p.accent);
    p.r(6, 8, 4, 1, p.accent);
    p.l(9, 9, 6, 13, p.accent);
    p.l(8, 9, 5, 13, p.shade);
    p.r(2, 14, 10, 1, C.bark);
    for (const [x, y] of [[3, 13], [9, 13], [4, 11], [10, 12]] as const) p.r(x, y, 1, 1, C.shine);
  },
  /** St. Elmo's Fire: flames dancing on the masthead and the ends of the yard. */
  "act-st-elmos-fire": (p) => {
    p.r(7, 5, 2, 11, C.wood);
    p.r(7, 5, 1, 11, C.bark);
    p.r(1, 8, 14, 1, C.wood);
    const flame = (x: number, y: number) => {
      spans(p, p.accent, [[y, x + 1, x + 1], [y + 1, x, x + 2], [y + 2, x, x + 2], [y + 3, x + 1, x + 1]]);
      p.r(x + 1, y + 1, 1, 2, K.light);
    };
    flame(6, 0);
    flame(0, 4);
    flame(13, 4);
    p.r(10, 12, 1, 1, p.shade);
    p.r(4, 11, 1, 1, p.shade);
  },
  /** Pull of the Deep: a whirlpool dragging down into the dark. */
  "act-pull-of-the-deep": (p) => {
    const turns: [number, number][] = [[1, 8], [3, 4], [7, 1], [11, 2], [14, 6], [13, 11], [9, 13], [5, 12], [4, 8], [6, 5], [10, 5], [11, 8], [9, 10], [7, 9]];
    for (let i = 0; i + 1 < turns.length; i++) p.l(turns[i][0], turns[i][1], turns[i + 1][0], turns[i + 1][1], i % 2 ? p.shade : p.accent);
    p.r(7, 7, 2, 2, C.dark);
    p.r(8, 2, 2, 1, C.shine);
    p.r(13, 4, 1, 1, C.shine);
  },
  /** Moonlight: the moon pouring its light down over the ground. */
  "act-moonlight": (p) => {
    spans(p, K.light, [[0, 7, 9], [1, 6, 8], [2, 5, 7], [3, 5, 7], [4, 5, 7], [5, 6, 8], [6, 7, 9]]);
    p.r(6, 1, 1, 1, C.shine);
    // Its light falling in three shafts, each pooling on the ground.
    for (const [x, from] of [[3, 7], [8, 8], [12, 7]] as const) for (let y = from; y < 13; y += 2) p.r(x, y, 1, 1, p.accent);
    for (const [x, y] of [[2, 14], [7, 13], [11, 14]] as const) {
      p.r(x, y, 3, 1, p.accent);
      p.r(x, y + 1, 3, 1, p.shade);
    }
  },
  /** Starbeam: a star, and its light thrown down in one straight beam. */
  "act-starbeam": (p) => {
    p.r(3, 0, 1, 7, K.light);
    p.r(0, 3, 7, 1, K.light);
    p.r(2, 2, 3, 3, K.light);
    p.r(3, 3, 1, 1, C.shine);
    p.l(5, 5, 14, 14, p.accent);
    p.l(6, 5, 14, 13, p.accent);
    p.l(5, 6, 13, 14, p.accent);
    p.l(6, 6, 13, 13, C.shine);
    p.r(15, 15, 1, 1, p.shade);
    p.r(13, 15, 1, 1, p.shade);
    p.r(15, 13, 1, 1, p.shade);
  },
  /** Scattershot: a flared gun, its shot spraying wide. */
  "act-scattershot": (p) => {
    spans(p, C.wood, [[8, 0, 3], [9, 0, 3], [10, 1, 3], [11, 1, 2]]);
    p.r(3, 7, 6, 2, C.iron);
    p.r(3, 7, 6, 1, C.steel);
    p.r(9, 6, 1, 4, C.iron);
    p.r(10, 5, 1, 6, C.iron);
    p.r(10, 5, 1, 1, C.steel);
    p.r(5, 9, 1, 2, C.iron);
    p.r(11, 7, 1, 2, K.flame);
    for (const [x, y] of [[12, 3], [13, 6], [12, 10], [14, 9], [13, 12], [15, 4], [15, 7], [14, 1], [15, 13]] as const) p.r(x, y, 1, 1, p.accent);
  },
  /** Sink: a black iron weight dropping into the water. */
  "act-sink": (p) => {
    p.r(6, 0, 4, 1, C.iron);
    p.r(6, 1, 1, 2, C.iron);
    p.r(9, 1, 1, 2, C.iron);
    spans(p, C.dark, [[3, 5, 10], [4, 4, 11], [5, 4, 11], [6, 3, 12], [7, 3, 12], [8, 3, 12]]);
    p.r(5, 4, 1, 2, C.iron);
    spans(p, p.accent, [[10, 0, 2], [10, 6, 9], [10, 13, 15], [11, 0, 15], [12, 0, 15], [13, 0, 15], [14, 0, 15]]);
    spans(p, p.shade, [[13, 0, 15], [14, 0, 15]]);
    p.r(3, 11, 2, 1, C.shine);
    p.r(11, 12, 2, 1, C.shine);
    p.r(2, 8, 1, 1, C.shine);
    p.r(13, 7, 1, 1, C.shine);
  },
  // ---- the common actions ----
  "act-dash": (p) => {
    spans(p, C.leather, [[4, 8, 10], [5, 8, 10], [6, 8, 10], [7, 8, 10], [8, 8, 11], [9, 8, 13], [10, 8, 13]]);
    p.r(8, 3, 3, 1, C.hide);
    p.r(8, 11, 6, 1, C.bark);
    p.r(2, 5, 4, 1, p.accent);
    p.r(1, 8, 5, 1, p.accent);
    p.r(3, 11, 3, 1, p.accent);
  },
  "act-disengage": (p) => {
    // A sign-style running figure, solid in the accent, heading left with speed lines behind.
    spans(p, p.accent, [[0, 5, 6], [1, 4, 7], [2, 4, 7], [3, 5, 6], [4, 4, 8], [5, 2, 11], [6, 1, 2], [6, 5, 8], [6, 11, 11], [7, 1, 1], [7, 5, 8], [8, 5, 9], [9, 6, 10], [10, 4, 6], [10, 10, 11], [11, 3, 4], [11, 11, 12], [12, 3, 4], [12, 12, 13], [13, 2, 3], [13, 13, 13], [14, 2, 2], [14, 13, 14], [15, 1, 2]]);
    p.r(11, 2, 5, 1, p.accent);
    p.r(14, 6, 2, 1, p.accent);
    p.r(12, 8, 4, 1, p.accent);
  },
  "act-jump": (p) => {
    p.l(2, 12, 4, 6, p.accent);
    p.l(4, 6, 8, 3, p.accent);
    p.l(8, 3, 12, 6, p.accent);
    p.l(12, 6, 13, 11, p.accent);
    p.l(13, 11, 10, 9, p.accent);
    p.l(13, 11, 15, 8, p.accent);
    p.r(0, 14, 5, 1, C.bark);
    p.r(11, 14, 5, 1, C.bark);
  },
  "act-shove": (p) => {
    spans(p, K.skin, [[6, 4, 9], [7, 4, 10], [8, 4, 10], [9, 4, 10], [10, 4, 10], [11, 5, 9], [12, 6, 8]]);
    p.r(4, 3, 1, 3, K.skin);
    p.r(6, 2, 1, 4, K.skin);
    p.r(8, 2, 1, 4, K.skin);
    p.r(10, 4, 1, 3, K.skin);
    p.r(5, 9, 4, 1, K.skinDark);
    p.r(12, 5, 3, 1, p.accent);
    p.r(13, 8, 2, 1, p.accent);
    p.r(12, 11, 3, 1, p.accent);
  },
  "act-help": (p) => {
    p.r(7, 2, 2, 8, p.accent);
    p.l(4, 5, 7, 2, p.accent);
    p.l(11, 5, 8, 2, p.accent);
    p.r(2, 12, 12, 2, C.steel);
    p.r(2, 11, 3, 1, K.skin);
  },
  "act-flee": (p) => {
    // The way out: a dark doorway, and an arrow running for it.
    p.r(9, 1, 6, 1, C.wood);
    p.r(9, 2, 1, 12, C.wood);
    p.r(14, 2, 1, 12, C.wood);
    p.r(10, 2, 4, 12, C.dark);
    p.r(1, 7, 9, 2, p.accent);
    p.l(8, 4, 11, 7, p.accent);
    p.l(8, 11, 11, 8, p.accent);
    p.r(0, 14, 16, 1, C.bark);
  },
  // ---- things thrown ----
  "item-flask": (p) => {
    p.r(7, 1, 2, 1, C.bark);
    p.r(7, 2, 2, 3, K.glass);
    spans(p, K.glass, [[5, 5, 10], [6, 4, 11], [7, 4, 11], [8, 4, 11], [9, 4, 11], [10, 4, 11], [11, 5, 10], [12, 6, 9]]);
    spans(p, p.accent, [[8, 5, 10], [9, 5, 10], [10, 5, 10], [11, 6, 9]]);
    p.r(5, 6, 1, 2, C.shine);
  },
  // Poison: a round-bellied flask with a skull on it, and a wisp of fumes off the cork. (Acid is the tall vial below.)
  "item-poison": (p) => {
    p.r(7, 2, 2, 1, C.bark);
    p.r(7, 3, 2, 2, K.glass);
    spans(p, K.glass, [[5, 5, 10], [6, 4, 11], [7, 3, 12], [8, 3, 12], [9, 3, 12], [10, 3, 12], [11, 4, 11], [12, 5, 10]]);
    spans(p, p.accent, [[7, 4, 11], [8, 4, 11], [9, 4, 11], [10, 4, 11], [11, 5, 10]]);
    spans(p, C.bone, [[7, 6, 9], [8, 5, 10], [9, 6, 9], [10, 6, 6], [10, 9, 9]]);
    p.r(6, 8, 1, 1, C.dark);
    p.r(9, 8, 1, 1, C.dark);
    p.r(4, 6, 1, 2, C.shine);
    p.r(9, 1, 1, 1, p.accent);
    p.r(10, 0, 1, 1, p.accent);
  },
  // Acid: a tall, narrow vial, bubbling, with a drop running down its side and eating a hole where it lands.
  "item-acid": (p) => {
    p.r(6, 0, 3, 1, C.bark);
    spans(p, K.glass, [[1, 6, 8], [2, 6, 8], [3, 5, 9], [4, 5, 9], [5, 5, 9], [6, 5, 9], [7, 5, 9], [8, 5, 9], [9, 5, 9], [10, 5, 9], [11, 5, 9], [12, 6, 8]]);
    spans(p, p.accent, [[6, 6, 8], [7, 6, 8], [8, 6, 8], [9, 6, 8], [10, 6, 8], [11, 6, 8]]);
    p.r(7, 4, 1, 1, p.accent);
    p.r(6, 5, 1, 1, C.shine);
    p.r(8, 7, 1, 1, C.shine);
    p.r(10, 9, 1, 3, p.accent);
    p.r(10, 13, 1, 1, p.accent);
    spans(p, C.dark, [[15, 8, 12]]);
    spans(p, p.accent, [[14, 8, 8], [14, 12, 12]]);
  },
  "item-bomb": (p) => {
    spans(p, C.dark, [[6, 6, 10], [7, 5, 11], [8, 4, 12], [9, 4, 12], [10, 4, 12], [11, 5, 11], [12, 6, 10]]);
    p.r(6, 8, 2, 1, C.iron);
    p.r(7, 5, 3, 1, C.iron);
    p.l(9, 4, 11, 2, C.bark);
    p.r(11, 1, 2, 2, p.accent);
    p.r(13, 0, 1, 1, K.flame);
  },
  "item-torch": (p) => {
    // A stick bound with pitch-soaked rag at its head, alight.
    p.l(5, 14, 9, 7, C.bark);
    p.l(6, 14, 10, 7, C.wood);
    spans(p, C.hide, [[5, 9, 12], [6, 9, 12], [7, 8, 11]]);
    spans(p, p.accent, [[1, 11, 11], [2, 10, 12], [3, 9, 13], [4, 9, 13]]);
    spans(p, K.flame, [[0, 11, 11], [2, 11, 11], [3, 10, 12]]);
  },
  // A charter (the id keeps the item's first name, charter): a sheet of parchment on its two rollers, a few
  // lines of ink on it, and a wax seal with its ribbon at the foot (the accent: plain tallow on a blank one, then
  // brown wax, red wax and gold as the charter says more).
  "item-charter": (p) => {
    p.r(3, 3, 10, 10, C.paper);
    p.r(3, 3, 10, 1, K.paperDark);
    p.r(3, 12, 10, 1, K.paperDark);
    p.r(12, 4, 1, 8, K.paperDark);
    for (const y of [1, 13]) {
      p.r(2, y, 12, 2, C.paper);
      p.r(3, y, 10, 1, C.shine);
      p.r(1, y, 2, 2, C.leather);
      p.r(13, y, 2, 2, C.leather);
    }
    p.r(5, 5, 6, 1, C.bark);
    p.r(5, 7, 5, 1, C.bark);
    p.r(5, 9, 3, 1, C.bark);
    p.r(9, 13, 1, 3, p.shade);
    p.r(12, 13, 1, 3, p.shade);
    spans(p, p.accent, [[9, 10, 11], [10, 9, 12], [11, 9, 12], [12, 10, 11]]);
    p.r(10, 10, 1, 1, C.shine);
  },
  "item-waterskin": (p) => {
    p.r(7, 1, 2, 1, C.bark);
    p.r(7, 2, 2, 2, C.hide);
    spans(p, C.leather, [[4, 6, 9], [5, 5, 10], [6, 4, 11], [7, 4, 11], [8, 4, 11], [9, 4, 11], [10, 5, 10], [11, 6, 9]]);
    p.l(4, 6, 2, 3, C.bark);
    p.r(7, 6, 1, 1, p.accent);
    p.r(7, 7, 2, 3, p.accent);
    p.r(5, 5, 1, 2, C.hide);
  },
};
