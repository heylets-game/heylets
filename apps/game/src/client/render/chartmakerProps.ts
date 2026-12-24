// The fittings of Charter & Trade (the Chartmaker, in the code: packages/world/src/keepers.ts), laid out as a shop
// with an aisle up the middle. On the left, Tilda Meridian's charters: racks of rolled charts, a plan chest with a
// globe on it, a chart desk and a great table of the sea, a counter laid with charts, and scrolls everywhere. On
// the right, Hollis Crane's materials: racks along the wall stacked with what he buys and sells, a shelf of each
// (`GOODS`), crates of it about him, and a counter with his ledger and his scales. Never sold, and never moved.
// Built like the rest of the furniture (props.ts spreads these into its models): each sits on the origin of its
// hex and faces +z.

import * as THREE from "three";
import { standProud } from "./apart";
import type { Builder } from "./props";
import { seaChartTexture } from "./seaChart";

const WOOD = "#8a6a44";
const DARK_WOOD = "#5a3d22";
const PALE_WOOD = "#b98b5a";
const IRON = "#6f7480";
const BRASS = "#c79a3e";
const CLOTH = "#e8dcc0";
const INK = "#3b2f25";
const WAX = "#a8322a";
/** Parchment in the shades it comes in, new to old. */
const PARCHMENT = ["#f1e6c8", "#e8d9b0", "#d9c48f", "#cdb47c"];
/** The ribbons charts are tied with. */
const RIBBONS = ["#8b2a2a", "#2f4f7a", "#3f6b3a", "#7a5a2a"];

/** A long counter's length: from a side wall to the aisle, two and a half hexes across. */
const COUNTER_LENGTH = 2.5 * Math.sqrt(3);
/** How high a long counter's top is: low enough for a keeper to work over it (an anvil's face is 0.44, a cauldron's rim 0.61). */
const COUNTER_TOP = 0.57;

/** A fat candle with its flame, standing on `y`, and the light it gives. */
function candle(b: Builder, x: number, y: number, z: number) {
  b.post(CLOTH, 0.04, 0.045, 0.14, x, y, z, 6);
  b.flame("#ffd98a", 0.04, 0.07, 0.04, x, y + 0.14, z);
  b.light("candle", x, y + 0.24, z);
}

/** A rolled chart lying with its length along x (or turned by `turn`), its middle at the point, tied with a ribbon. */
function scroll(b: Builder, i: number, radius: number, length: number, x: number, y: number, z: number, turn = 0) {
  const roll = b.roll(PARCHMENT[i % PARCHMENT.length], radius, length, x, y, z, 7);
  roll.rotation.y = turn;
  const tie = b.roll(RIBBONS[i % RIBBONS.length], radius * 1.08, 0.025, x, y, z, 7);
  tie.rotation.y = turn;
}

/** A rolled chart pointing straight out at you (its length along z), as it lies in a rack. */
function scrollEnd(b: Builder, i: number, radius: number, length: number, x: number, y: number, z: number) {
  const roll = b.roll(PARCHMENT[i % PARCHMENT.length], radius, length, x, y, z, 7);
  roll.rotation.set(Math.PI / 2, 0, 0);
  // The dark of the roll's hollow end, a hair proud of it so the two do not fight over the same depth.
  b.post("#8a7650", radius * 0.45, radius * 0.45, 0.004, x, y, z + length / 2 + 0.004, 6).rotation.x = Math.PI / 2;
}

/**
 * A chart laid flat, its middle at (x, y, z), `w` across and `d` deep: a sheet of the sea drawn as the atlas draws
 * it (seaChart.ts), a different stretch of sea for each `i`, on a sheet of parchment a shade bigger.
 */
function chart(b: Builder, i: number, w: number, d: number, x: number, y: number, z: number, turn = 0) {
  const g = new THREE.Group();
  const paper = b.box(PARCHMENT[i % PARCHMENT.length], w + 0.03, 0.006, d + 0.03, 0, 0, 0);
  b.group.remove(paper);
  g.add(paper);
  const sheet = new THREE.Mesh(standProud(new THREE.PlaneGeometry(w, d), b.group.children.length + 1), new THREE.MeshLambertMaterial({ map: seaChartTexture(`charter-${i}`) }));
  sheet.rotation.x = -Math.PI / 2;
  sheet.position.y = 0.007;
  g.add(sheet);
  g.position.set(x, y, z);
  g.rotation.y = turn;
  b.group.add(g);
}

/** A pair of brass dividers lying open on a chart. */
function dividers(b: Builder, x: number, y: number, z: number, turn = 0) {
  for (const s of [-1, 1]) b.box(BRASS, 0.012, 0.012, 0.2, x + s * 0.03, y, z).rotation.y = turn + s * 0.18;
}

/** An inkwell with a quill standing in it. */
function inkwell(b: Builder, x: number, y: number, z: number) {
  b.post("#1e1c24", 0.035, 0.045, 0.05, x, y, z, 8);
  const quill = b.box(CLOTH, 0.012, 0.22, 0.03, x + 0.03, y + 0.04, z);
  quill.rotation.z = -0.35;
}

/** A table on four legs, `w` by `d`, its top at `h`. */
function table(b: Builder, w: number, d: number, h: number, top = WOOD, legs = DARK_WOOD) {
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box(legs, 0.08, h - 0.06, 0.08, (x * (w - 0.14)) / 2, 0, (z * (d - 0.14)) / 2);
  for (const z of [-1, 1]) b.box(legs, w - 0.2, 0.06, 0.04, 0, 0.14, (z * (d - 0.14)) / 2);
  b.box(top, w, 0.06, d, 0, h - 0.06, 0);
}

/**
 * A long counter, `COUNTER_LENGTH` across with its middle on the origin: a panelled front to the customer, a
 * thick top, and, on the keeper's side, an open shelf under the top. What is laid on it is each keeper's own.
 */
function counter(b: Builder, body: string, top: string, panel: string) {
  const L = COUNTER_LENGTH;
  b.box(body, L, COUNTER_TOP - 0.07, 0.56);
  b.box(top, L + 0.06, 0.07, 0.66, 0, COUNTER_TOP - 0.07);
  b.box(DARK_WOOD, L, 0.05, 0.5, 0, 0.02, 0);
  // Panels along the front, one to each half a hex or so, with a rail under the top.
  const n = 7;
  for (let k = 0; k < n; k++) b.box(panel, L / n - 0.12, COUNTER_TOP - 0.28, 0.02, -L / 2 + (k + 0.5) * (L / n), 0.1, 0.282);
  b.box(top, L, 0.04, 0.03, 0, COUNTER_TOP - 0.13, 0.29);
}

// ---------- Hollis's goods ----------

/** How each material he trades is stacked on a shelf: `w` across and `d` deep, standing on y = 0, its middle at x. */
type Stack = (b: Builder, x: number, y: number, w: number, d: number) => void;

const GOODS: Record<string, Stack> = {
  // Logs, cut to length and stacked in a pyramid, their pale ends out, and a plank or two on top.
  wood(b, x, y, w) {
    for (let row = 0; row < 3; row++) {
      for (let k = 0; k < 4 - row; k++) {
        const lx = x - w * 0.3 + k * 0.17 + row * 0.085;
        const log = b.roll("#7a5230", 0.075, 0.3, lx, y + 0.075 + row * 0.13, 0, 7);
        log.rotation.set(Math.PI / 2, 0, 0);
        b.post("#d8b07a", 0.06, 0.06, 0.004, lx, y + 0.075 + row * 0.13, 0.152, 7).rotation.x = Math.PI / 2;
      }
    }
    b.box("#a77a48", 0.34, 0.03, 0.12, x + w * 0.28, y, 0.02);
    b.box("#b98b5a", 0.34, 0.03, 0.12, x + w * 0.28, y + 0.03, -0.01);
  },
  // Dressed blocks of grey stone, two courses of them.
  stone(b, x, y, w) {
    for (let row = 0; row < 2; row++) for (let k = 0; k < 3 - row; k++) b.stone("#c4c8cf", 0.24, 0.17, 0.24, x - w * 0.27 + k * 0.27 + row * 0.13, y + row * 0.175, 0);
  },
  // Iron ingots, stacked crosswise in layers, grey and bright on their tops.
  iron(b, x, y) {
    ingots(b, "#9aa1ad", "#c9d1dc", x, y);
  },
  // Copper the same, its orange catching the light.
  copper(b, x, y) {
    ingots(b, "#b8652e", "#e08a4c", x, y);
  },
  // Pelts, folded soft and piled, each a different brown, a striped one on top and a bushy tail hanging over the edge.
  fur(b, x, y, w) {
    const tones = ["#a0683a", "#7a4e2a", "#c08a5a", "#5e3f26"];
    for (let k = 0; k < 4; k++) b.ball(tones[k], 0.2, x - w * 0.14 + (k % 2) * 0.05, y + 0.04 + k * 0.07, (k % 2) * 0.02, 1).scale.set(1.45, 0.3, 0.75);
    for (let k = 0; k < 3; k++) b.box("#3a2618", 0.05, 0.012, 0.18, x - w * 0.14 - 0.12 + k * 0.12, y + 0.3, 0.02);
    const tail = b.post("#c08a5a", 0.025, 0.06, 0.26, x - w * 0.14 + 0.28, y - 0.02, 0.12, 6);
    tail.rotation.z = 0.5;
    b.post("#f1e6c8", 0.004, 0.025, 0.06, x - w * 0.14 + 0.4, y - 0.08, 0.12, 6).rotation.z = 0.5;
    b.ball("#d8c4a0", 0.13, x + w * 0.32, y + 0.04, 0, 1).scale.set(1, 0.4, 1);
    b.ball("#8f6a4a", 0.12, x + w * 0.32, y + 0.1, 0.01, 1).scale.set(1, 0.4, 1);
  },
  // Bones: a bundle of long ones tied with twine, a heap of short ones, and a horned skull.
  bone(b, x, y, w) {
    for (let k = 0; k < 5; k++) {
      const bx = x - w * 0.22 + (k % 3) * 0.06;
      const by = y + 0.04 + Math.floor(k / 3) * 0.06;
      b.roll("#eee6cf", 0.022, 0.4, bx + 0.12, by, -0.04 + (k % 2) * 0.05, 5);
      for (const s of [-1, 1]) b.ball("#f4eedb", 0.035, bx + 0.12 + s * 0.2, by, -0.04 + (k % 2) * 0.05, 0);
    }
    b.roll("#8a6a44", 0.05, 0.03, x - w * 0.1, y + 0.08, 0, 6);
    // The skull, with a pair of horns.
    const sx = x + w * 0.3;
    b.ball("#f4eedb", 0.1, sx, y + 0.1, 0, 1).scale.set(1, 0.85, 1.15);
    for (const s of [-1, 1]) {
      b.ball("#2a2420", 0.025, sx + s * 0.04, y + 0.12, 0.1, 0);
      const horn = b.cone("#d8ccb0", 0.03, 0.18, sx + s * 0.1, y + 0.13, -0.02, 5);
      horn.rotation.z = -s * 0.9;
    }
  },
  // Herbs: bunches hung heads down from the shelf above, and a flat basket of them.
  herbs(b, x, y, w) {
    const greens = ["#6fae4a", "#5e9a3a", "#8ab84f", "#4a7d3a"];
    for (let k = 0; k < 4; k++) {
      const hx = x - w * 0.32 + k * 0.2;
      b.box("#c9a877", 0.012, 0.08, 0.012, hx, y + 0.34, 0.02);
      const bunch = b.cone(greens[k], 0.065, 0.2, hx, y + 0.14, 0.02, 5);
      bunch.rotation.x = Math.PI;
    }
    basket(b, x + w * 0.05, y, 0.36, 0.06);
    for (let k = 0; k < 5; k++) b.ball(greens[k % greens.length], 0.05, x + w * 0.05 - 0.13 + k * 0.065, y + 0.08, (k % 2) * 0.05 - 0.02, 0);
  },
  // A basket heaped with red-capped mushrooms, and a few more at its foot.
  mushrooms(b, x, y, w) {
    basket(b, x - w * 0.1, y, 0.5, 0.14);
    for (let k = 0; k < 9; k++) {
      const mx = x - w * 0.1 - 0.18 + (k % 5) * 0.09;
      const mz = -0.06 + Math.floor(k / 5) * 0.1;
      mushroom(b, mx, y + 0.12 + (k % 2) * 0.02, mz, 0.05 + (k % 3) * 0.008);
    }
    for (let k = 0; k < 3; k++) mushroom(b, x + w * 0.3 + (k - 1) * 0.08, y, 0.04 * (k % 2), 0.045);
  },
  // Slime in stoppered glass jars, glowing green, one tipped open on its side with a puddle at its lip.
  slime(b, x, y, w) {
    for (let k = 0; k < 3; k++) {
      const jx = x - w * 0.3 + k * 0.17;
      b.glow(k === 1 ? "#8cff3a" : "#65d40d", new THREE.CylinderGeometry(0.055, 0.055, 0.16, 8), jx, y + 0.09, 0);
      b.glass(b.post("#cfeaff", 0.065, 0.065, 0.2, jx, y, 0, 8), 0.35);
      b.post(DARK_WOOD, 0.04, 0.04, 0.04, jx, y + 0.2, 0, 6);
    }
    const tipped = b.glass(b.post("#cfeaff", 0.06, 0.06, 0.18, x + w * 0.3, y + 0.06, 0, 8), 0.35);
    tipped.rotation.z = Math.PI / 2;
    b.glow("#8cff3a", new THREE.CylinderGeometry(0.1, 0.1, 0.01, 10), x + w * 0.3 - 0.14, y + 0.005, 0.04);
  },
};

/** Ingots in three layers, each laid across the one under it. */
function ingots(b: Builder, side: string, top: string, x: number, y: number) {
  for (let layer = 0; layer < 3; layer++) {
    for (let k = 0; k < 3; k++) {
      const along = (k - 1) * 0.1;
      const bar = b.box(layer === 2 ? top : side, 0.3, 0.075, 0.1, layer % 2 ? x : x + along * 1.2, y + layer * 0.075, layer % 2 ? along * 1.2 : 0);
      if (layer % 2) bar.rotation.y = Math.PI / 2;
    }
  }
}

/** A wicker basket, `w` across and `h` high, standing on y. */
function basket(b: Builder, x: number, y: number, w: number, h: number) {
  b.box("#b08a52", w, h, 0.26, x, y, 0);
  for (let k = 0; k < 3; k++) b.box("#8a6a3a", w + 0.01, 0.015, 0.27, x, y + (k + 0.5) * (h / 3), 0);
}

/** A mushroom: a pale stem and a red cap with white spots. */
function mushroom(b: Builder, x: number, y: number, z: number, cap: number) {
  b.post("#efe6d2", cap * 0.35, cap * 0.45, cap * 1.2, x, y, z, 5);
  const top = b.ball("#b8452f", cap, x, y + cap * 1.2, z, 0);
  top.scale.y = 0.6;
  b.ball("#f4eedb", cap * 0.18, x + cap * 0.4, y + cap * 1.45, z + cap * 0.3, 0);
}

/**
 * A rack of open shelves to head height, three of them, each stacked with one of the materials Hollis trades
 * (`kinds`, bottom shelf first), so anyone can see from the door what he deals in.
 */
function goodsRack(b: Builder, kinds: readonly string[]) {
  const [W, D, Z] = [0.98, 0.36, -0.14];
  for (const x of [-W / 2 + 0.04, W / 2 - 0.04]) b.box(DARK_WOOD, 0.07, 1.5, D, x, 0, Z);
  b.box("#4a321c", W + 0.06, 0.06, D + 0.04, 0, 1.5, Z);
  b.box("#3a2a1c", W - 0.1, 1.44, 0.03, 0, 0.04, Z - D / 2 + 0.02);
  kinds.forEach((kind, k) => {
    const y = 0.04 + k * 0.48;
    b.box(WOOD, W - 0.06, 0.04, D, 0, y, Z);
    // Its own name burnt into a board on the shelf's lip, for the look of a store-room.
    b.box(PALE_WOOD, 0.22, 0.05, 0.015, 0.3, y + 0.0, Z + D / 2 + 0.008);
    GOODS[kind]?.(b, 0, y + 0.04, W - 0.16, D);
  });
}

/** A crate, its slats and a lid, `s` across, standing on (x, y, z). */
function crate(b: Builder, s: number, x: number, y: number, z: number, turn = 0) {
  const parts = [
    b.box(PALE_WOOD, s, s * 0.76, s, x, y, z),
    b.box(WOOD, s + 0.02, s * 0.1, s + 0.02, x, y + s * 0.06, z),
    b.box(WOOD, s + 0.02, s * 0.1, s + 0.02, x, y + s * 0.56, z),
    b.box(DARK_WOOD, s + 0.04, s * 0.08, s + 0.04, x, y + s * 0.76, z),
  ];
  for (const p of parts) p.rotation.y = turn;
}

export const CHARTMAKER_MODELS: Record<string, (b: Builder) => void> = {
  // ---------- Tilda's charters ----------

  /**
   * A rack of pigeonholes to head height against the back wall, every hole stuffed with rolled charts pointing out,
   * one or two pulled half out with their ribbons hanging, and a cupboard at the foot.
   */
  scroll_rack(b) {
    scrollRack(b);
  },
  // The same, with a fat candle on top: the light on her side of the room.
  scroll_rack_lit(b) {
    scrollRack(b);
    candle(b, 0.3, 1.56, -0.04);
  },
  /**
   * A plan chest of wide, shallow drawers, two of them pulled open on charts laid flat; on top a globe on its brass
   * stand and a heap of rolled charts.
   */
  map_chest(b) {
    b.box(DARK_WOOD, 1.0, 0.8, 0.5, 0, 0, -0.1);
    b.box("#4a321c", 1.06, 0.05, 0.56, 0, 0.8, -0.1);
    for (let k = 0; k < 5; k++) {
      const y = 0.06 + k * 0.145;
      const out = k === 1 ? 0.22 : k === 3 ? 0.12 : 0;
      b.box(WOOD, 0.92, 0.12, 0.03, 0, y, 0.15 + out);
      b.box(BRASS, 0.12, 0.02, 0.02, 0, y + 0.05, 0.172 + out);
      if (!out) continue;
      b.box(WOOD, 0.92, 0.03, out, 0, y, 0.15 + out / 2);
      chart(b, k, 0.86, out - 0.02, 0, y + 0.03, 0.15 + out / 2);
    }
    // The globe: the sea in blue, a band of brass round it, on a turned stand.
    b.post(BRASS, 0.08, 0.1, 0.04, -0.22, 0.85, -0.12, 8);
    b.post(BRASS, 0.02, 0.02, 0.1, -0.22, 0.89, -0.12, 6);
    const globe = b.ball("#3f6f9a", 0.17, -0.22, 1.16, -0.12, 2);
    globe.rotation.z = 0.4;
    for (const [lx, ly, lz] of [[0.08, 0.06, 0.13], [-0.1, -0.04, 0.12], [0.02, -0.1, 0.13]]) b.ball("#b8a878", 0.06, -0.22 + lx, 1.16 + ly, -0.12 + lz, 0).scale.set(1, 0.7, 0.35);
    const band = b.ring(BRASS, 0.2, 0.012, -0.22, 1.16, -0.12);
    band.rotation.set(0, Math.PI / 2, 0.4);
    // Rolled charts heaped beside it.
    for (let k = 0; k < 5; k++) scroll(b, k, 0.04, 0.46, 0.22, 0.89 + Math.floor(k / 3) * 0.075, -0.2 + (k % 3) * 0.085 + Math.floor(k / 3) * 0.04, 0.15 - k * 0.07);
  },
  /**
   * Her chart desk, at the end of her counter: a tall desk with a sloping top, a chart pinned out on it half drawn,
   * her dividers and rule, an inkwell and quill, and a lamp on an arm throwing its light down on the page.
   */
  chart_desk(b) {
    for (const [x, z] of [[-0.36, -0.26], [0.36, -0.26], [-0.36, 0.2], [0.36, 0.2]]) b.box(DARK_WOOD, 0.07, z < 0 ? 0.92 : 0.74, 0.07, x, 0, z);
    b.box(DARK_WOOD, 0.7, 0.05, 0.04, 0, 0.16, -0.26);
    b.box(WOOD, 0.8, 0.22, 0.5, 0, 0.6, -0.03);
    // The sloping top, high at the back, with a lip along its foot to stop the pen rolling off.
    const top = new THREE.Group();
    const slope = b.box(PALE_WOOD, 0.86, 0.04, 0.6, 0, 0, 0);
    b.group.remove(slope);
    top.add(slope);
    top.position.set(0, 0.86, -0.04);
    top.rotation.x = 0.32;
    b.group.add(top);
    b.box(DARK_WOOD, 0.86, 0.05, 0.04, 0, 0.74, 0.26);
    chart(b, 2, 0.6, 0.42, 0, 0.92, -0.06);
    b.group.children[b.group.children.length - 1].rotation.x = 0.32;
    // A pin at each corner of the chart, her dividers and rule across it, and the ink at the corner.
    dividers(b, 0.18, 0.93, 0.02, 0.6);
    b.box(PALE_WOOD, 0.4, 0.012, 0.03, -0.12, 0.91, 0.14).rotation.set(0.32, 0.2, 0);
    inkwell(b, 0.34, 0.79, 0.2);
    // The lamp on its arm, from the back corner out over the page.
    b.box(BRASS, 0.03, 0.62, 0.03, -0.38, 0.92, -0.28);
    b.box(BRASS, 0.3, 0.025, 0.025, -0.25, 1.52, -0.2).rotation.y = 0.6;
    b.post(BRASS, 0.05, 0.1, 0.1, -0.12, 1.42, -0.1, 8);
    b.flame("#ffd98a", 0.035, 0.06, 0.035, -0.12, 1.4, -0.1);
    b.light("lamp", -0.1, 1.3, 0.05);
    // Charts she has done with, rolled and stood in a bin under the desk.
    for (let k = 0; k < 4; k++) {
      const s = b.roll(PARCHMENT[k], 0.035, 0.5, -0.2 + k * 0.09, 0.28, -0.12, 7);
      s.rotation.set(0, 0, Math.PI / 2 - 0.15 + k * 0.1);
    }
  },
  /**
   * Her great table of the sea, at her elbow: a long table with a chart spread across it and held flat by weights,
   * a second half-unrolled over its end, the dividers and a rule laid on it, a sextant, a candle.
   */
  cartography_table(b) {
    table(b, 1.3, 0.8, 0.74);
    chart(b, 0, 1.1, 0.66, 0, 0.745, 0);
    for (const [x, z] of [[-0.5, -0.28], [0.5, -0.28], [-0.5, 0.28], [0.5, 0.28]]) b.box("#4a4e58", 0.06, 0.04, 0.06, x, 0.75, z);
    // A second chart half-unrolled over the end, its roll at the table's edge.
    chart(b, 3, 0.3, 0.5, 0.48, 0.752, -0.02, 0.2);
    scroll(b, 3, 0.04, 0.52, 0.62, 0.79, -0.02, Math.PI / 2 + 0.2);
    dividers(b, -0.1, 0.76, 0.06, 0.4);
    b.box(PALE_WOOD, 0.5, 0.012, 0.035, 0.1, 0.752, -0.18).rotation.y = -0.3;
    // A sextant: a brass arc and its arm, lying on its side.
    const arc = b.ring(BRASS, 0.1, 0.01, -0.32, 0.77, 0.12);
    arc.rotation.x = Math.PI / 2;
    b.box(BRASS, 0.18, 0.012, 0.012, -0.32, 0.77, 0.08).rotation.y = 0.5;
    b.post(BRASS, 0.06, 0.05, 0.02, 0.5, 0.75, 0.3, 8);
    candle(b, 0.5, 0.77, 0.3);
  },
  /**
   * Her counter, from the wall to the aisle, where she works: the chart she is going over with her glass in front of
   * her, another put out for a customer, a heap of rolled ones, a wax-sealed charter waiting, the stick of wax and
   * her seal, a small balance for the gems she buys, a candle.
   */
  chart_counter(b) {
    counter(b, WOOD, DARK_WOOD, PALE_WOOD);
    const y = COUNTER_TOP;
    // The chart she is going over, on her side of the counter under her glass (she stands right of its middle),
    // and another put out for the customer.
    chart(b, 2, 0.62, 0.36, 0.32, y, -0.13, -0.03);
    chart(b, 1, 0.66, 0.42, -0.75, y, 0.04, 0.1);
    for (let k = 0; k < 6; k++) scroll(b, k, 0.04, 0.5, -1.75 + (k % 3) * 0.05, y + 0.04 + Math.floor(k / 3) * 0.075, -0.16 + (k % 3) * 0.085, 1.4 + k * 0.05);
    // A charter rolled and sealed: a ribbon round it and a blob of red wax.
    scroll(b, 0, 0.045, 0.46, 1.0, y + 0.045, 0.1, 0.2);
    b.ball(WAX, 0.035, 1.01, y + 0.08, 0.15, 0).scale.set(1, 0.5, 1);
    // The seal and the stick of wax beside it.
    b.post(DARK_WOOD, 0.02, 0.025, 0.1, 1.22, y, -0.14, 6);
    b.post(BRASS, 0.035, 0.035, 0.025, 1.22, y, -0.14, 8);
    b.box(WAX, 0.14, 0.022, 0.022, 1.3, y, -0.02).rotation.y = 0.5;
    inkwell(b, -0.15, y, -0.18);
    // The balance for gems: a post, a beam and two pans, a gem in one.
    b.post(BRASS, 0.02, 0.03, 0.26, 1.6, y, -0.1, 6);
    b.box(BRASS, 0.34, 0.02, 0.02, 1.6, y + 0.24, -0.1);
    for (const x of [1.44, 1.76]) {
      b.box(BRASS, 0.008, 0.1, 0.008, x, y + 0.14, -0.1);
      b.post(BRASS, 0.07, 0.05, 0.02, x, y + 0.12, -0.1, 8);
    }
    b.glow("#ff7ae0", new THREE.OctahedronGeometry(0.03, 0), 1.44, y + 0.17, -0.1).scale.y = 1.3;
    b.post(BRASS, 0.07, 0.06, 0.02, 1.98, y, -0.18, 8);
    candle(b, 1.98, y + 0.02, -0.18);
  },
  // Charts rolled and stood in a tall wicker basket, at all angles, too many to count.
  scroll_basket(b) {
    b.post("#b08a52", 0.3, 0.24, 0.5, 0, 0, 0, 10);
    for (const y of [0.08, 0.26, 0.44]) b.post("#8a6a3a", 0.31 - y * 0.12, 0.31 - y * 0.12, 0.03, 0, y, 0, 10);
    for (let k = 0; k < 11; k++) {
      const a = (k / 11) * Math.PI * 2;
      const r = k % 3 === 0 ? 0.05 : 0.17;
      const roll = b.post(PARCHMENT[k % PARCHMENT.length], 0.035, 0.035, 0.6 + (k % 4) * 0.08, Math.cos(a) * r, 0.12, Math.sin(a) * r, 7);
      roll.rotation.set(Math.sin(a) * 0.22, 0, -Math.cos(a) * 0.22);
    }
  },
  /** A table out front for customers to pore over: a chart of the near waters held flat by stones, and a magnifying glass. */
  map_table(b) {
    table(b, 1.1, 0.74, 0.7, PALE_WOOD, WOOD);
    chart(b, 2, 0.96, 0.6, 0, 0.705, 0, 0.05);
    for (const [x, z] of [[-0.42, -0.24], [0.42, 0.24], [0.4, -0.25]]) b.ball("#7b8088", 0.04, x, 0.73, z, 0);
    b.ring(BRASS, 0.06, 0.01, -0.2, 0.72, 0.12).rotation.x = Math.PI / 2;
    b.box(DARK_WOOD, 0.12, 0.02, 0.025, -0.32, 0.715, 0.18).rotation.y = 0.6;
    for (let k = 0; k < 3; k++) scroll(b, k + 1, 0.035, 0.44, 0.1 + k * 0.04, 0.14 + k * 0.07, 0.2 - k * 0.03, 0.2 * k);
  },

  // ---------- Hollis's materials ----------

  // A shelf each: stone, iron and copper, bottom to top.
  goods_rack_ore(b) {
    goodsRack(b, ["stone", "iron", "copper"]);
  },
  // Logs and planks, pelts, and bones; and a lantern on top, the light on his wall.
  goods_rack_hide(b) {
    goodsRack(b, ["wood", "fur", "bone"]);
    b.post(DARK_WOOD, 0.08, 0.09, 0.03, 0, 1.56, -0.1, 6);
    b.glass(b.post("#ffe6a8", 0.07, 0.07, 0.18, 0, 1.59, -0.1, 6), 0.4);
    b.flame("#ffd98a", 0.035, 0.07, 0.035, 0, 1.63, -0.1);
    b.post(DARK_WOOD, 0.05, 0.08, 0.05, 0, 1.77, -0.1, 6);
    b.light("lamp", 0, 1.5, 0.45);
  },
  // A basket of mushrooms, bunches of herbs, and jars of slime glowing on the top shelf.
  goods_rack_forage(b) {
    goodsRack(b, ["mushrooms", "herbs", "slime"]);
  },
  // Crates of goods, one on another and one beside, the top one's lid off on a heap of iron and a sack against them.
  crate_stack(b) {
    crate(b, 0.56, -0.16, 0, -0.08);
    crate(b, 0.48, -0.14, 0.46, -0.06, 0.2);
    crate(b, 0.44, 0.3, 0, 0.12, -0.3);
    ingots(b, "#9aa1ad", "#c9d1dc", 0.3, 0.34);
    const sack = b.ball("#c9b28a", 0.2, 0.22, 0.16, -0.26, 1);
    sack.scale.set(1, 0.85, 0.9);
  },
  /**
   * His counter, from the aisle to the wall: a ship's lantern on its end by the aisle, an open ledger and his
   * quill, stacks of coin, a great balance for weighing what is brought in, and samples of the goods (a plank, an
   * ingot, a pelt, herbs).
   */
  trade_counter(b) {
    counter(b, DARK_WOOD, "#4a321c", WOOD);
    const y = COUNTER_TOP;
    // The ledger, open, and the quill across it.
    b.box("#6b2f2a", 0.46, 0.03, 0.32, -1.3, y, -0.02).rotation.y = 0.1;
    for (const s of [-1, 1]) b.box(CLOTH, 0.21, 0.012, 0.28, -1.3 + s * 0.11, y + 0.03, -0.02).rotation.set(0, 0.1, s * 0.06);
    for (let k = 0; k < 5; k++) b.box(INK, 0.15, 0.003, 0.006, -1.4, y + 0.045, -0.12 + k * 0.05);
    b.box(CLOTH, 0.012, 0.012, 0.26, -1.16, y + 0.05, 0.02).rotation.y = 0.7;
    // Coin, in stacks.
    for (const [x, z, n] of [[-0.8, 0.08, 5], [-0.71, 0.0, 3], [-0.83, -0.06, 7]] as const) for (let k = 0; k < n; k++) b.post("#e3b757", 0.045, 0.045, 0.014, x, y + k * 0.015, z, 10);
    // The great balance: a post, a beam and two broad pans on chains, an ingot weighed against a brass weight.
    b.post(IRON, 0.03, 0.05, 0.5, -0.2, y, -0.12, 6);
    b.box(IRON, 0.6, 0.025, 0.025, -0.2, y + 0.48, -0.12);
    for (const x of [-0.48, 0.08]) {
      for (const s of [-1, 1]) b.box(IRON, 0.006, 0.26, 0.006, x + s * 0.05, y + 0.22, -0.12);
      b.post(BRASS, 0.12, 0.1, 0.025, x, y + 0.2, -0.12, 10);
    }
    b.box("#9aa1ad", 0.16, 0.05, 0.07, -0.48, y + 0.225, -0.12);
    b.post(BRASS, 0.04, 0.05, 0.06, 0.08, y + 0.225, -0.12, 8);
    // Samples: a plank, an ingot of copper, a folded pelt, a bunch of herbs.
    b.box("#a77a48", 0.5, 0.03, 0.12, 0.5, y, 0.1).rotation.y = -0.15;
    b.box("#c8743a", 0.2, 0.06, 0.08, 0.85, y, -0.12);
    b.box("#a0683a", 0.36, 0.05, 0.26, 1.2, y, 0.02).rotation.y = 0.2;
    b.cone("#6fae4a", 0.06, 0.2, 1.5, y + 0.03, 0.1, 5).rotation.z = Math.PI / 2;
    // A ship's lantern on the counter's end by the aisle, lighting the way up it: an iron frame round its glass, a
    // fat flame, a cap and a ring to carry it by.
    const lx = -COUNTER_LENGTH / 2 + 0.16;
    b.post(IRON, 0.11, 0.12, 0.04, lx, y, 0, 6);
    b.glass(b.post("#ffe6a8", 0.09, 0.09, 0.24, lx, y + 0.04, 0, 6), 0.4);
    for (let k = 0; k < 3; k++) b.box(IRON, 0.015, 0.24, 0.015, lx + Math.cos((k / 3) * Math.PI * 2) * 0.09, y + 0.04, Math.sin((k / 3) * Math.PI * 2) * 0.09);
    b.flame("#ffd98a", 0.045, 0.1, 0.045, lx, y + 0.08, 0);
    b.post(IRON, 0.05, 0.11, 0.07, lx, y + 0.28, 0, 6);
    b.ring(IRON, 0.05, 0.012, lx, y + 0.4, 0);
    b.light("lamp", lx, y + 0.42, 0.2);
  },
};

/** The pigeonholes, shared by the plain rack and the one with a candle. */
function scrollRack(b: Builder) {
  const [W, D, Z] = [0.98, 0.36, -0.14];
  // Open-fronted: a back, two sides and a cupboard at the foot, so the holes and the charts in them show.
  b.box(DARK_WOOD, W, 1.5, 0.03, 0, 0, Z - D / 2 + 0.015);
  for (const x of [-W / 2 + 0.025, W / 2 - 0.025]) b.box(DARK_WOOD, 0.05, 1.5, D, x, 0, Z);
  b.box(DARK_WOOD, W, 0.32, D, 0, 0, Z);
  b.box("#4a321c", W + 0.06, 0.06, D + 0.04, 0, 1.5, Z);
  // The cupboard at the foot.
  for (const x of [-0.23, 0.23]) {
    b.box(WOOD, 0.42, 0.26, 0.03, x, 0.05, Z + D / 2 + 0.01);
    b.ball(BRASS, 0.022, x * 0.25, 0.18, Z + D / 2 + 0.03, 0);
  }
  // Four rows of four holes, lined dark, and the dividers between them.
  const [cols, rows, x0, y0, cw, ch] = [4, 4, -0.42, 0.36, 0.21, 0.27];
  b.box("#241c14", W - 0.08, rows * ch, 0.04, 0, y0, Z - 0.04);
  for (let c = 0; c <= cols; c++) b.box(WOOD, 0.025, rows * ch, D - 0.04, x0 + c * cw, y0, Z);
  for (let r = 0; r <= rows; r++) b.box(WOOD, W - 0.08, 0.025, D - 0.04, 0, y0 + r * ch, Z);
  let i = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const [cx, cy] = [x0 + (c + 0.5) * cw, y0 + r * ch + 0.03];
      // Two or three charts to a hole, standing out past the rack's face (level with it, their ends and the face
      // flicker), one in four of them pulled a little further out.
      const n = 2 + ((r + c) % 2);
      for (let k = 0; k < n; k++) {
        const out = (r * 4 + c + k) % 5 === 0 ? 0.12 : 0;
        scrollEnd(b, i++, 0.04, 0.32, cx - 0.05 + (k % 2) * 0.1, cy + 0.04 + Math.floor(k / 2) * 0.08, Z + 0.09 + out);
      }
    }
  }
  // A chart that has slipped half out of a hole, its ribbon hanging.
  b.box(RIBBONS[0], 0.02, 0.2, 0.005, x0 + 1.5 * cw, y0 + 2 * ch - 0.12, Z + D / 2 + 0.19);
}
