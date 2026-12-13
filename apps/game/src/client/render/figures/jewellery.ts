// Amulets and rings.

import { spot, strut } from "./beastKit";
import { AMULET_LOOKS, Pendant, chestRings, onChest } from "./chest";
import { Pt, Ring } from "./geometry";
import { GEAR, ROPE, Rot, darker } from "./palette";
import { Part } from "./part";
import { beardFront } from "./state";

export function lowAmulet(torso: Part, ref: string, trim: string, sh: number, over: number) {
  const look = AMULET_LOOKS[ref] ?? AMULET_LOOKS.lanyard;
  const rings = chestRings(sh);
  const lift = over + 0.2;
  // The part it is drawn on, where on it the pendant hangs from (or the badge is pinned), and which way that
  // faces; `put` is a frame there: `dx` across, `dy` up, `dz` out.
  const beard = beardFront;
  const on = beard?.part ?? torso;
  const { at, yaw } = beard ? { at: [beard.at[0], beard.at[1], beard.at[2] + 0.1] as Pt, yaw: 0 } : "badge" in look ? onChest(rings, 1.75, 3.05, lift) : onChest(rings, 0, 3.2, lift);
  const rot: Rot = [0, yaw, 0];
  const put = (dx: number, dy: number, dz: number): [number, number, number] => [at[0] + Math.cos(yaw) * dx + Math.sin(yaw) * dz, at[1] + dy, at[2] - Math.sin(yaw) * dx + Math.cos(yaw) * dz];
  if ("badge" in look) {
    // The Harbormaster's Badge: a crowned heart on a gold boss, facing out.
    spot(on, GEAR.gold, 1.05, 1.15, 0.3, ...put(0, 0, 0), rot);
    // A heart: two lobes and a point, a little proud of the boss.
    for (const s of [-1, 1]) on.glowBall(trim, 0.38, ...put(s * 0.3, 0.12, 0.25));
    on.glowBox(trim, 0.6, 0.6, 0.25, ...put(0, -0.2, 0.25), [0, yaw, Math.PI / 4]);
    // Its crown: three gold points over the top.
    for (const s of [-1, 0, 1]) on.cone(GEAR.gold, 0.2, s === 0 ? 0.6 : 0.45, ...put(s * 0.42, 1.05 + (s === 0 ? 0.08 : 0), 0.2), 4, rot);
    return;
  }
  const thick = look.cord ? 0.13 : 0.17;
  if (beard) {
    // Over a beard, the chain comes out from under it at the top.
    for (const s of [-1, 1]) strut(on, look.chain, put(s * 0.95, 1.6, -0.15), put(0, 0, 0), thick);
  } else {
    // The chain: from either shoulder, close round the neck, down over the chest to where the pendant hangs.
    const path: [number, number][] = [[1.45, 5.85], [1.4, 5.1], [1.15, 4.2], [0.65, 3.45], [0, 3.2]];
    for (const s of [-1, 1]) {
      for (let i = 0; i + 1 < path.length; i++) {
        const a = onChest(rings, s * path[i][0], path[i][1], lift - 0.05).at;
        const b = onChest(rings, s * path[i + 1][0], path[i + 1][1], lift - 0.05).at;
        strut(torso, look.chain, a, b, thick);
        // Beads strung along it (a string of shells), at each bend below the collar.
        if (look.beads && i > 0) torso.ball(look.beads, 0.22, ...b);
      }
    }
  }
  pendant(on, look.pendant, trim, put, rot);
}
/** What hangs at the foot of an amulet's chain, by its kind (see lowAmulet: `put` is the frame there). */
function pendant(on: Part, kind: Pendant, trim: string, put: (dx: number, dy: number, dz: number) => [number, number, number], rot: Rot) {
  const yaw = rot[1];
  const turned = (z: number): Rot => [0, yaw, z];
  switch (kind) {
    case "key":
      // The Lighthouse Key, hanging by its bow: a gold ring with the stone in it, a shaft, and two teeth.
      on.ring(GEAR.gold, 0.55, 0.18, ...put(0, -0.5, 0.05), rot);
      on.glowBall(trim, 0.4, ...put(0, -0.5, 0.1));
      on.box(GEAR.gold, 0.34, 1.25, 0.3, ...put(0, -1.55, 0), rot);
      on.box(GEAR.gold, 0.55, 0.3, 0.3, ...put(0.4, -2, 0), rot);
      on.box(GEAR.gold, 0.4, 0.3, 0.3, ...put(0.33, -1.62, 0), rot);
      return;
    case "rock":
      // A smooth grey stone, bound round its middle.
      on.ball("#7c8088", 0.72, ...put(0, -0.9, 0.05), 1, [1, 1.15, 0.7]);
      on.box(trim, 1.5, 0.2, 1.05, ...put(0, -0.8, 0.05), rot);
      return;
    case "anchor":
      on.ring(trim, 0.17, 0.07, ...put(0, -0.35, 0.1), rot);
      on.box(trim, 0.2, 1.2, 0.2, ...put(0, -1.05, 0.1), rot);
      on.box(GEAR.iron, 0.85, 0.16, 0.22, ...put(0, -0.65, 0.1), rot);
      on.box(trim, 1, 0.18, 0.2, ...put(0, -1.62, 0.1), rot);
      for (const s of [-1, 1]) on.cone(trim, 0.13, 0.35, ...put(s * 0.5, -1.42, 0.1), 4, turned(s * 0.35));
      return;
    case "shell":
      // A scallop, its ridges darker.
      spot(on, trim, 0.62, 0.55, 0.25, ...put(0, -0.8, 0.05), rot);
      for (const s of [-1, 0, 1]) on.box(darker(trim, 0.7), 0.07, 0.75, 0.08, ...put(s * 0.28, -0.8, 0.2), turned(-s * 0.35));
      return;
    case "wood":
      // A bead, and a twist of driftwood hung crosswise below it.
      on.ball(trim, 0.24, ...put(0, -0.35, 0.12));
      on.box("#a89880", 1.5, 0.28, 0.28, ...put(0, -0.85, 0.1), turned(0.15));
      on.box("#a89880", 0.16, 0.5, 0.16, ...put(0.35, -1.12, 0.1), turned(0.5));
      return;
    case "locket":
      // A round gold locket, an eight-pointed star glowing on its lid.
      spot(on, GEAR.gold, 0.66, 0.66, 0.32, ...put(0, -0.85, 0), rot);
      for (const z of [0, Math.PI / 4]) on.glowBox(trim, 0.36, 0.36, 0.1, ...put(0, -0.85, 0.2), turned(z));
      return;
    case "bolt":
      // A bolt of lightning, in three strokes.
      on.glowBox(trim, 0.2, 0.6, 0.14, ...put(0.12, -0.55, 0.12), turned(-0.5));
      on.glowBox(trim, 0.45, 0.16, 0.14, ...put(0, -0.86, 0.12), turned(0.3));
      on.glowBox(trim, 0.18, 0.65, 0.14, ...put(-0.1, -1.2, 0.12), turned(-0.5));
      return;
    case "compass":
      // A brass compass, open: its card, and the needle's north end glowing.
      spot(on, GEAR.gold, 0.68, 0.68, 0.32, ...put(0, -0.85, 0), rot);
      spot(on, GEAR.paper, 0.52, 0.52, 0.1, ...put(0, -0.85, 0.16), rot);
      on.glowBox(trim, 0.1, 0.4, 0.06, ...put(0, -0.68, 0.24), rot);
      on.box(GEAR.dark, 0.1, 0.34, 0.06, ...put(0, -1.03, 0.24), rot);
      return;
    case "tooth":
      // A whale's tooth hung point down from a leather cap, a line scratched on it.
      on.cyl(GEAR.leather, 0.3, 0.3, 0.16, ...put(0, -0.45, 0.1), 6, rot);
      on.cone(GEAR.bone, 0.3, 1.05, ...put(0, -1.05, 0.1), 6, turned(Math.PI));
      on.box(trim, 0.32, 0.07, 0.06, ...put(0, -0.8, 0.36), rot);
      return;
    case "whistle":
      // A tin whistle hung mouthpiece up, a band of colour below the mouth.
      on.box(GEAR.iron, 0.3, 0.3, 0.3, ...put(0, -0.45, 0.12), rot);
      on.cyl(GEAR.steel, 0.13, 0.13, 1.1, ...put(0, -1.1, 0.12), 6, rot);
      on.cyl(trim, 0.16, 0.16, 0.18, ...put(0, -0.7, 0.12), 6, rot);
      return;
    case "medallion":
      // A broad gold disc, a disc of colour in its middle.
      spot(on, GEAR.gold, 0.88, 0.88, 0.3, ...put(0, -1, 0), rot);
      spot(on, trim, 0.48, 0.48, 0.1, ...put(0, -1, 0.16), rot);
      return;
    case "stone":
      // The Lucky Lanyard: a stone in a gold setting.
      spot(on, GEAR.gold, 0.75, 0.9, 0.3, ...put(0, -0.7, 0), rot);
      on.glowBall(trim, 0.55, ...put(0, -0.7, 0.2));
  }
}
/** What sits on the outside of a worn ring (see RING_LOOKS). */
type RingTop = "stone" | "seal" | "glass" | "blade" | "coral" | "knot" | "inlay" | "scroll" | "link" | "whipping" | "stripe";
/** How a ring is worn on the low-poly mitt, by its ref: its band's colour ("trim", the rarity's), and what is on it. */
interface RingLook {
  band: string;
  /** One on each hand (the Mooring Bands); else on the right. */
  both?: boolean;
  /** A broad band, taller and thicker. */
  broad?: boolean;
  top?: RingTop;
}
const RING_LOOKS: Record<string, RingLook> = {
  ring: { band: GEAR.gold, top: "stone" },
  bands: { band: "trim", both: true },
  chain_ring: { band: GEAR.iron, top: "link" },
  hawser_ring: { band: ROPE, broad: true, top: "whipping" },
  signet: { band: GEAR.gold, top: "seal" },
  whalebone_ring: { band: GEAR.bone, broad: true, top: "inlay" },
  coral_ring: { band: GEAR.gold, top: "coral" },
  stormglass_ring: { band: GEAR.steel, top: "glass" },
  cutpurse_ring: { band: "#4a4f5c", top: "blade" },
  seaglass_ring: { band: GEAR.steel, top: "stone" },
  fiddlers_ring: { band: GEAR.gold, top: "scroll" },
  hornpipe_band: { band: "#c87a4a", both: true, broad: true, top: "stripe" },
  knot_ring: { band: GEAR.leather, top: "knot" },
};
/**
 * A ring on the low-poly mitt (lowHand), round the knuckles below the thumb, as RING_LOOKS has it: a band on the
 * right hand (or one on each), with whatever sits on its outside out to the side and a little forward.
 */
export function lowRing(armR: Part, armL: Part, ref: string, trim: string, hook = 0) {
  const look = RING_LOOKS[ref] ?? RING_LOOKS.ring;
  const band = look.band === "trim" ? trim : look.band;
  const rings: Ring[] = look.broad ? [[-5.95, 1.2, 1.15, 0.15], [-5.62, 1.32, 1.27, 0.14], [-5.28, 1.22, 1.17, 0.13]] : [[-5.82, 1.2, 1.15, 0.15], [-5.42, 1.26, 1.2, 0.13]];
  // A hook has no fingers to wear one on (see lowHook): a pair on the hand there is, a single ring on the left.
  const hands = look.both ? ([[armR, -1], [armL, 1]] as const).filter(([, s]) => hook !== s) : [hook === -1 ? ([armL, 1] as const) : ([armR, -1] as const)];
  for (const [arm, s] of hands) {
    arm.loft(band, rings, 8);
    if (look.top) ringTop(arm, look.top, s, band, trim);
  }
}
/** What sits on the outside of a ring on the hand `s` (the right is -1: outward is -x), by its kind. */
function ringTop(arm: Part, top: RingTop, s: number, band: string, trim: string) {
  const a = 0.75;
  const y = -5.62;
  /** A point `r` out from the finger's middle at `a` round from straight ahead (outward). */
  const on = (r: number, at = a, dy = 0): [number, number, number] => [s * Math.sin(at) * r, y + dy, Math.cos(at) * r * 0.94 + 0.14];
  const facing: Rot = [0, s * a, 0];
  switch (top) {
    case "stone":
      arm.ball(band, 0.44, ...on(1.3));
      arm.glowBall(trim, 0.42, ...on(1.6));
      return;
    case "seal":
      arm.box(band, 0.85, 0.85, 0.35, ...on(1.42), facing);
      arm.glowBox(trim, 0.55, 0.55, 0.1, ...on(1.62), facing);
      return;
    case "glass":
      arm.ball(band, 0.36, ...on(1.3));
      arm.glowBall(trim, 0.4, ...on(1.62));
      arm.glowBall(trim, 0.28, ...on(1.95));
      return;
    case "blade":
      arm.box(GEAR.steel, 0.16, 0.26, 0.85, ...on(1.65), facing);
      arm.glowBall(trim, 0.26, ...on(1.35, 0.15));
      return;
    case "coral":
      for (const [dx, lean] of [[-0.18, 0.4], [0.05, 0], [0.22, -0.45]] as const) {
        const [x, , z] = on(1.4);
        arm.cone("#e0604e", 0.13, 0.65, x + dx, y + 0.3, z, 4, [0, 0, lean]);
      }
      arm.ball(trim, 0.26, ...on(1.5, a, 0.05));
      return;
    case "knot":
      arm.ball(trim, 0.42, ...on(1.4));
      for (const dy of [-0.25, 0.25]) arm.ball(trim, 0.22, ...on(1.5, a + 0.3, dy));
      return;
    case "inlay":
      arm.glowBox(trim, 0.6, 0.3, 0.12, ...on(1.36), facing);
      return;
    case "scroll":
      arm.ring(GEAR.wood, 0.3, 0.11, ...on(1.55, a, 0.1), [0, s * a + Math.PI / 2, 0]);
      arm.glowBall(trim, 0.2, ...on(1.55, a, 0.1));
      return;
    case "link":
      arm.ring(trim, 0.32, 0.1, ...on(1.62), facing);
      return;
    case "whipping": {
      // Turns of twine bound round the rope, across it.
      const [tx, tz] = [s * Math.cos(a), -Math.sin(a)];
      arm.ring(trim, 0.3, 0.12, ...on(1.24), [0, Math.atan2(tx, tz), 0]);
      return;
    }
    case "stripe":
      arm.loft(trim, [[-5.72, 1.36, 1.31, 0.14], [-5.52, 1.37, 1.32, 0.14]], 8);
  }
}
