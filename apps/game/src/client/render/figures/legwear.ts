// Armour and clothing for the legs.

import { strut } from "./beastKit";
import { Pt, Ring, sym } from "./geometry";
import { facet, grown, ringAt } from "./head";
import { SHIN, THIGH, lowLeg } from "./limbs";
import { DIVE_BRASS, DIVE_IRON, GEAR, HALF_PI, Rot, STOCKING, tone } from "./palette";
import { Part } from "./part";
import { around } from "./torso";
import { cord, glowStroke, onRing, ribbon } from "./trim";

/**
 * Armor on the legs, low-poly. Boots come up over the shin to just under the knee, so what tells one from another
 * is on the thigh and the knee, and over the top of the boot. `s` is the side (-1 right, 1 left). On a peg leg's
 * side (no `shin`), only what is over the thigh.
 */
export function lowLegArmor(thigh: Part, shin: Part | null, ref: string, trim: string, s: number, skin = "#f1c9a5") {
  const outside = (rings: readonly Ring[], y: number, by: number): Pt => [s * (ringAt(rings, y).rx + by), y, 0];
  if (ref === "diving_legs") {
    // Riveted Leggings: dark canvas, a riveted iron plate down the front of the thigh, a round iron knee plate
    // rimmed in brass with rivets round it and a boss of the trim, and a brass band round the top of the boot.
    const canvas = "#4d4a3e";
    const legs = grown(THIGH, 0.12);
    thigh.loft(canvas, legs, 6);
    shin?.loft(canvas, grown(SHIN, 0.1), 6);
    thigh.shape(DIVE_IRON, sym([[0.82, -0.35, 1.42], [0.78, -2.2, 1.22], [0, -0.3, 1.78], [0, -2.25, 1.55]]));
    for (const y of [-0.6, -1.45, -2.05]) for (const x of [-0.55, 0.55]) thigh.ball(tone(DIVE_IRON, 0.22), 0.13, x, y, 1.58 + (y + 0.35) * 0.11);
    // A seam down the outside of the canvas.
    strut(thigh, tone(canvas, -0.12), outside(legs, -2.5, 0.02), outside(legs, -0.2, 0.02), 0.08);
    if (!shin) return;
    // The plate over a brass lip a little wider than it, which shows round its edge.
    shin.ball(DIVE_BRASS, 1.1, 0, 0.1, 0.72, 1, [1.24, 1.06, 0.72]);
    shin.ball(DIVE_IRON, 1.0, 0, 0.1, 0.82, 1, [1.2, 1.02, 0.82]);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      shin.ball(tone(DIVE_IRON, 0.22), 0.12, Math.cos(a) * 0.72, 0.1 + Math.sin(a) * 0.72, 1.52);
    }
    shin.ball(trim, 0.3, 0, 0.1, 1.68);
    shin.loft(DIVE_BRASS, [[-0.62, 1.58, 1.62], [-0.3, 1.58, 1.62]], 8);
    return;
  }
  if (ref === "trousers") {
    // Sailcloth Trousers: loose pale canvas, sewn in panels with a seam down the outside, a patch on the knee,
    // bloused out over the top of the boot and tied there with a cord in the trim, knotted with its ends hanging.
    const cloth = "#d8cfb4";
    const legs = grown(THIGH, 0.22);
    thigh.loft(cloth, legs, 6);
    strut(thigh, tone(cloth, -0.12), outside(legs, -2.8, 0.02), outside(legs, 0.2, 0.02), 0.08);
    thigh.box(tone(cloth, -0.1), 0.9, 1.1, 0.3, 0.45, -1.7, 1.52);
    if (!shin) return;
    // Under the boot it is a plain leg (it shows above a short boot); over the boot top it billows out.
    shin.loft(cloth, [[-2.15, 1.12, 1.18], [-1, 1.26, 1.32, -0.05], [-0.72, 1.66, 1.7], [-0.25, 1.74, 1.78], [0.45, 1.48, 1.52]], 6);
    shin.loft(trim, [[-0.82, 1.62, 1.66], [-0.6, 1.64, 1.68]], 6);
    const knot: Pt = [s * 0.75, -0.7, 1.55];
    shin.ball(tone(trim, -0.06), 0.24, ...knot, 0);
    for (const k of [-1, 1]) strut(shin, trim, knot, [knot[0] + s * 0.12 * (k + 2), knot[1] - 0.75, knot[2] + 0.05], 0.08, 0.06);
    return;
  }
  // Stripes down a leg: one down the middle of each face of a six-sided loft through `rings`, from `y0` up to `y1`.
  const stripes = (part: Part, color: string, rings: readonly Ring[], ys: readonly number[], r: number) => {
    for (let k = 0; k < 6; k++) cord(part, color, ys.map((y): Pt => {
      const f = facet(rings, 6, y, k, 0.02);
      return [f.x, y, f.z];
    }), r);
  };
  if (ref === "breeches") {
    // Striped Breeches: navy breeches striped down the leg in cream, buttoned at the knee under a band of the trim,
    // and pale stockings below them.
    const cloth = "#2f4a6e";
    const legs = grown(THIGH, 0.16);
    thigh.loft(cloth, legs, 6);
    stripes(thigh, "#e8e0c8", legs, [-2.75, -1.4, 0.2, 0.75], 0.13);
    if (!shin) return;
    shin.loft(STOCKING, grown(SHIN, 0.03), 6);
    const knee: Ring[] = [[-0.65, 1.3, 1.34, -0.04], [0.4, 1.3, 1.32]];
    shin.loft(cloth, knee, 6);
    stripes(shin, "#e8e0c8", knee, [-0.6, 0.35], 0.12);
    shin.loft(trim, [[-0.75, 1.38, 1.42, -0.04], [-0.5, 1.39, 1.43, -0.04]], 6);
    for (const y of [-0.3, 0.1]) shin.ball(GEAR.gold, 0.15, s * 1.36, y, 0.3);
    return;
  }
  if (ref === "chaps") {
    // Leather Chaps: brown leather over the front and the outside of each leg, from the hip to the boot, fringed down
    // its outer edge and studded with silver conchos round a boss of the trim, over dark trousers.
    const under = "#3a3634";
    const hide = "#8a5a34";
    const turn: Rot = [0, s * 0.55, 0];
    thigh.loft(under, grown(THIGH, 0.06), 6);
    const chap = grown(THIGH, 0.2);
    thigh.frontLoft(hide, chap, 1.9, 8, turn);
    // The fringe, standing out along the outer edge, and the conchos.
    const edge = s * (0.55 + 1.82);
    for (let y = -2.6; y < 0.3; y += 0.38) strut(thigh, tone(hide, -0.1), onRing(chap, y, edge, -0.05), onRing(chap, y - 0.25, edge, 0.4), 0.07, 0.05);
    for (const y of [-0.4, -1.6]) {
      const at = onRing(chap, y, s * 1.35, 0.06);
      thigh.ball(GEAR.steel, 0.26, ...at, 0, [1, 1, 0.5]);
      thigh.ball(trim, 0.13, at[0] + s * 0.12, at[1], at[2], 0);
    }
    if (!shin) return;
    shin.loft(under, grown(SHIN, 0.06), 6);
    const lower = grown(SHIN, 0.18);
    shin.frontLoft(hide, lower, 1.9, 8, turn);
    for (let y = -2.0; y < 0.3; y += 0.38) strut(shin, tone(hide, -0.1), onRing(lower, y, edge, -0.05), onRing(lower, y - 0.25, edge, 0.4), 0.07, 0.05);
    return;
  }
  if (ref === "kilt") {
    // Kilt: the kilt itself hangs from the hips (see lowKilt); below it bare knees, and wool socks turned down under
    // the knee with a flash of the trim on the outside.
    lowLeg(thigh, shin, skin);
    if (!shin) return;
    const sock = "#e2d8c0";
    shin.loft(sock, [[-2.3, 1.0, 1.04], [-1, 1.22, 1.27, -0.05], [-0.78, 1.22, 1.27, -0.05]], 6);
    shin.loft(tone(sock, -0.08), [[-0.95, 1.3, 1.35, -0.05], [-0.55, 1.3, 1.35, -0.05]], 6);
    for (const k of [-1, 1]) shin.shape(trim, [[s * 1.3, -0.95, k * 0.12 + 0.1], [s * 1.38, -0.95, k * 0.12 + 0.2], [s * 1.3, -1.65, k * 0.28 + 0.1], [s * 1.38, -1.65, k * 0.28 + 0.2]]);
    return;
  }
  if (ref === "sea_legs") {
    // Sea-Legs Slops: wide navy bell-bottoms flaring out over the feet (so a boot's shaft is not drawn under them: see
    // lowBoots), a darker hem, a stripe of the trim down the outside, and brass buttons on the front flap.
    const navy = "#22365a";
    const legs = grown(THIGH, 0.24);
    thigh.loft(navy, legs, 8);
    strut(thigh, trim, outside(legs, -2.8, 0.03), outside(legs, 0.3, 0.03), 0.09);
    for (const y of [-0.6, -0.05]) thigh.ball(GEAR.gold, 0.15, -s * 0.45, y, ringAt(legs, y).rz * 0.93 + 0.08);
    if (!shin) return;
    const bell: Ring[] = [[-2.15, 1.85, 2.0, 0.35], [-1.6, 1.62, 1.72, 0.2], [-0.6, 1.48, 1.52, 0.05], [0.45, 1.52, 1.55]];
    shin.loft(navy, bell, 8);
    shin.loft(tone(navy, -0.14), [around(bell, -2.2, 0.03), around(bell, -1.95, 0.03)], 8);
    strut(shin, trim, outside(bell, -1.95, 0.03), outside(bell, 0.4, 0.03), 0.09);
    return;
  }
  if (ref === "kelp_greaves") {
    // Kelpwoven Greaves: thick sea-grass woven tight over the leg, darker bands of the weave round it, a pale shell
    // knee cop, and a strap of the trim binding the shin over the boot.
    const [kelp, weave, shell] = ["#3f6b3a", "#2c4f2a", "#e6dcc4"];
    const legs = grown(THIGH, 0.1);
    thigh.loft(kelp, legs, 6);
    for (const y of [-2.2, -1.4, -0.6]) thigh.loft(weave, [around(legs, y - 0.12, 0.04), around(legs, y + 0.12, 0.04)], 6);
    if (!shin) return;
    const lower = grown(SHIN, 0.1);
    shin.loft(kelp, lower, 6);
    for (const y of [-1.9, -1.3]) shin.loft(weave, [around(lower, y - 0.12, 0.04), around(lower, y + 0.12, 0.04)], 6);
    shin.ball(shell, 0.9, 0, 0.1, 0.9, 1, [1.15, 1, 0.75]);
    shin.ball("#fff6e4", 0.2, 0, 0.35, 1.62);
    shin.loft(trim, [[-0.98, 1.56, 1.6], [-0.74, 1.56, 1.6]], 8);
    return;
  }
  if (ref === "pathfinders") {
    // Pathfinder's Breeches: green-brown breeches with a big pocket on the outside of each thigh, its flap buttoned
    // with the trim, buckled below the knee; and below that, puttees wound round the shin to the ankle.
    const cloth = "#5f5a3a";
    const wrap = "#8a7a58";
    const legs = grown(THIGH, 0.16);
    thigh.loft(cloth, legs, 6);
    const side = outside(legs, -1.35, 0.06);
    thigh.box(tone(cloth, -0.08), 0.35, 1.35, 1.3, side[0], -1.4, 0.1);
    thigh.box(tone(cloth, -0.16), 0.45, 0.42, 1.38, side[0] + s * 0.04, -0.7, 0.1);
    thigh.ball(trim, 0.15, side[0] + s * 0.24, -0.78, 0.1, 0);
    strut(thigh, tone(cloth, -0.12), outside(legs, -2.8, 0.02), outside(legs, 0.2, 0.02), 0.07);
    if (!shin) return;
    for (let i = 0; i < 7; i++) {
      const y = -2.2 + i * 0.27;
      const r = ringAt(SHIN, y);
      shin.loft(i % 2 ? wrap : tone(wrap, -0.08), [[-0.16, r.rx + 0.1, r.rz + 0.1], [0.16, r.rx + 0.1, r.rz + 0.1]], 6, 0, y, r.dz, [0, 0, 0.22]);
    }
    shin.loft(cloth, [[-0.45, 1.3, 1.34, -0.04], [0.4, 1.28, 1.32]], 6);
    shin.loft(GEAR.leather, [[-0.5, 1.36, 1.4, -0.04], [-0.3, 1.36, 1.4, -0.04]], 6);
    shin.box(GEAR.gold, 0.3, 0.3, 0.2, s * 0.75, -0.4, 1.15, [0, s * 0.6, 0]);
    return;
  }
  if (ref === "windrunners") {
    // Windrunner Leggings: sleek pale leggings seamed down the side, a band of the trim round each knee and at the
    // hip, and from each a pair of ribbons of the trim streaming out behind.
    const pale = "#e3e8ef";
    const legs = grown(THIGH, 0.04);
    thigh.loft(pale, legs, 6);
    strut(thigh, tone(pale, -0.14), outside(legs, -2.8, 0.02), outside(legs, 0.4, 0.02), 0.06);
    const hip = onRing(legs, 0.2, s * 1.4, 0.06);
    thigh.ball(trim, 0.28, ...hip, 0);
    ribbon(thigh, trim, hip, [hip[0] + s * 0.35, -0.6, hip[2] - 1.6], 0.42, 0.22);
    ribbon(thigh, tone(trim, 0.12), [hip[0] + s * 0.35, -0.6, hip[2] - 1.6], [hip[0] + s * 0.5, -1.5, hip[2] - 2.8], 0.22, 0.1);
    ribbon(thigh, tone(trim, -0.1), hip, [hip[0] + s * 0.5, -1.0, hip[2] - 1.2], 0.34, 0.12);
    if (!shin) return;
    shin.loft(pale, grown(SHIN, 0.04), 6);
    const knee: Ring[] = [[0.0, 1.18, 1.22], [0.28, 1.17, 1.21]];
    shin.loft(trim, knee, 6);
    const tie = onRing(knee, 0.14, s * 1.6, 0.05);
    ribbon(shin, trim, tie, [tie[0] + s * 0.3, -0.7, tie[2] - 1.4], 0.32, 0.16);
    ribbon(shin, tone(trim, 0.12), [tie[0] + s * 0.3, -0.7, tie[2] - 1.4], [tie[0] + s * 0.4, -1.4, tie[2] - 2.4], 0.16, 0.08);
    return;
  }
  if (ref === "tassets") {
    // Plated Tassets: dark leather over the leg, and over the front and outside of the thigh three steel lames hung
    // from the belt, each lapping the one below, the last edged in the trim; a steel knee cop and greave below.
    const leather = "#4a3a2c";
    const legs = grown(THIGH, 0.06);
    thigh.loft(leather, legs, 6);
    const turn: Rot = [0, s * 0.45, 0];
    for (const [i, top] of [[0, 0.45], [1, -0.3], [2, -1.05]] as const) {
      thigh.frontLoft(i % 2 ? GEAR.iron : GEAR.steel, [around(legs, top - 0.95, 0.14 + 0.06 * i), around(legs, top, 0.18 + 0.06 * i)], 2.3, 8, turn);
    }
    thigh.frontLoft(trim, [around(legs, -2.08, 0.32), around(legs, -1.9, 0.32)], 2.3, 8, turn);
    for (const a of [-0.55, 0.55]) thigh.ball(GEAR.gold, 0.12, ...onRing(legs, 0.25, s * 0.45 + a, 0.24), 0);
    if (!shin) return;
    shin.loft(GEAR.iron, grown(SHIN, 0.08), 6);
    shin.ball(GEAR.steel, 0.95, 0, 0.1, 0.9, 1, [1.15, 1, 0.8]);
    shin.shape(GEAR.steel, sym([[0.95, -0.35, 1.4], [0.85, -1.85, 1.3], [0, -0.3, 1.82], [0, -1.95, 1.68]]));
    return;
  }
  if (ref === "chausses") {
    // Mail Chausses: mail from the hip to the ankle, rows of its rings showing over it, a leather garter of the trim
    // buckled below the knee.
    const mail = "#9aa3ae";
    const links = (part: Part, rings: readonly Ring[], y0: number, y1: number) => {
      for (let y = y0, row = 0; y < y1; y += 0.45, row++) {
        for (let k = 0; k < 7; k++) part.ball(tone(mail, -0.22), 0.07, ...onRing(rings, y, ((k + (row % 2) * 0.5) / 7) * Math.PI * 2, 0.02), 0);
      }
    };
    const legs = grown(THIGH, 0.08);
    thigh.loft(mail, legs, 8);
    links(thigh, legs, -2.6, 0.3);
    if (!shin) return;
    const lower = grown(SHIN, 0.06);
    shin.loft(mail, lower, 8);
    links(shin, lower, -2.1, 0.3);
    shin.loft(trim, [around(lower, -0.45, 0.04), around(lower, -0.22, 0.04)], 8);
    shin.box(GEAR.gold, 0.28, 0.28, 0.16, ...onRing(lower, -0.34, s * 0.6, 0.1), [0, s * 0.6, 0]);
    return;
  }
  if (ref === "oilskin_trousers") {
    // Oilskin Trousers: loose yellow oilskin, seamed down the outside and patched on one knee, the legs turned up in
    // a deep cuff over the boot with a band of the trim above it.
    const oil = "#d8b13a";
    const legs = grown(THIGH, 0.2);
    thigh.loft(oil, legs, 6);
    strut(thigh, tone(oil, -0.14), outside(legs, -2.8, 0.02), outside(legs, 0.2, 0.02), 0.08);
    if (s > 0) thigh.box(tone(oil, -0.12), 0.9, 1.0, 0.3, 0.4, -1.7, 1.5);
    if (!shin) return;
    shin.loft(oil, [[-2.15, 1.12, 1.18], [-1, 1.3, 1.36, -0.05], [-0.65, 1.42, 1.48], [0.45, 1.46, 1.5]], 6);
    shin.loft(tone(oil, -0.15), [[-0.95, 1.5, 1.56], [-0.55, 1.54, 1.6]], 6);
    shin.loft(trim, [[-0.5, 1.5, 1.56], [-0.32, 1.51, 1.57]], 6);
    return;
  }
  if (ref === "waders") {
    // Tidepool Waders: olive waders in one piece to the top of the thigh, a band of the trim round the top with a
    // brass buckle, worn patches over the knees.
    const wade = "#5c6b4a";
    const legs = grown(THIGH, 0.14);
    thigh.loft(wade, legs, 6);
    thigh.loft(trim, [around(legs, 0.0, 0.04), around(legs, 0.3, 0.04)], 6);
    thigh.box(GEAR.gold, 0.32, 0.32, 0.16, ...onRing(legs, 0.15, s * 0.5, 0.1), [0, s * 0.5, 0]);
    strut(thigh, tone(wade, -0.12), outside(legs, -2.8, 0.02), outside(legs, 0.0, 0.02), 0.07);
    if (!shin) return;
    shin.loft(wade, grown(SHIN, 0.12), 6);
    shin.ball(tone(wade, -0.12), 0.85, 0, 0.1, 0.85, 1, [1.12, 1, 0.65]);
    return;
  }
  if (ref === "star_hose") {
    // Astronomer's Hose: close-fitting indigo hose scattered with little stars that glow, a band of the trim at the
    // knee.
    const ind = "#2c2a5a";
    const stars = (part: Part, rings: readonly Ring[], at: readonly [number, number][]) => {
      for (const [y, a] of at) part.glowBall("#ffe27a", 0.085, ...onRing(rings, y, s * a, 0.03));
    };
    const legs = grown(THIGH, 0.04);
    thigh.loft(ind, legs, 6);
    stars(thigh, legs, [[-0.2, 0.3], [-0.9, 1.4], [-1.5, -0.4], [-2.2, 0.9], [-0.5, 2.4], [-2.6, -1.2], [0.1, -1.6]]);
    if (!shin) return;
    const lower = grown(SHIN, 0.03);
    shin.loft(ind, lower, 6);
    stars(shin, lower, [[-0.9, 0.6], [-1.5, -0.7], [-2.0, 1.5], [-1.2, 2.5]]);
    shin.loft(trim, [around(lower, -0.05, 0.04), around(lower, 0.2, 0.04)], 6);
    return;
  }
  if (ref === "storm_trousers") {
    // Stormcloth Trousers: dark slate trousers, a bolt of the trim zigzagging down the outside of each leg, glowing.
    const slate = "#3c4250";
    const zig = (part: Part, rings: readonly Ring[], y0: number, y1: number) => {
      const pts: Pt[] = [];
      for (let y = y1, i = 0; y >= y0; y -= 0.5, i++) pts.push(onRing(rings, y, s * (HALF_PI + (i % 2 ? 0.2 : -0.2)), 0.03));
      for (let i = 0; i + 1 < pts.length; i++) glowStroke(part, trim, pts[i], pts[i + 1], s * HALF_PI, 0.09);
    };
    const legs = grown(THIGH, 0.16);
    thigh.loft(slate, legs, 6);
    zig(thigh, legs, -2.7, 0.3);
    if (!shin) return;
    const lower: Ring[] = [[-2.15, 1.12, 1.18], [-1, 1.26, 1.32, -0.05], [0.45, 1.42, 1.46]];
    shin.loft(slate, lower, 6);
    zig(shin, lower, -1.9, 0.3);
    return;
  }
  if (ref === "padded_trousers") {
    // Padded Trousers: thick quilted trousers in pale brown, rows of quilting round each leg, a patch of the trim over
    // each knee.
    const pad = "#b39a72";
    const quilt = (part: Part, rings: readonly Ring[], ys: readonly number[]) => {
      for (const y of ys) part.loft(tone(pad, -0.12), [around(rings, y, 0.02), around(rings, y + 0.1, 0.02)], 6);
    };
    const legs = grown(THIGH, 0.2);
    thigh.loft(pad, legs, 6);
    quilt(thigh, legs, [-2.4, -1.7, -1.0, -0.3]);
    if (!shin) return;
    const lower = grown(SHIN, 0.16);
    shin.loft(pad, lower, 6);
    quilt(shin, lower, [-1.8, -1.1]);
    shin.ball(trim, 0.72, 0, 0.1, 0.98, 1, [1.15, 1, 0.5]);
    return;
  }
  // Deckhand Greaves: iron over the thigh with a steel lame across it, a domed steel knee cop with a wing on the
  // outside, and a steel greave down the front of the shin, buckled on over the boot with a strap in the trim.
  const legs = grown(THIGH, 0.06);
  thigh.loft(GEAR.iron, legs, 6);
  thigh.loft(GEAR.steel, [around(legs, -1.75, 0.05), around(legs, -1.2, 0.07)], 6);
  thigh.loft(tone(GEAR.iron, -0.15), [around(legs, -0.7, 0.04), around(legs, -0.5, 0.04)], 6);
  if (!shin) return;
  shin.loft(GEAR.iron, grown(SHIN, 0.08), 6);
  shin.ball(GEAR.steel, 0.95, 0, 0.1, 0.9, 1, [1.15, 1, 0.8]);
  shin.ball(GEAR.shine, 0.18, 0, 0.35, 1.68);
  // The wing: a fan of steel on the outside of the knee.
  shin.shape(GEAR.steel, [[s * 1.05, 0.75, 0.55], [s * 1.05, -0.55, 0.55], [s * 1.55, 0.1, 0.25], [s * 1.25, 0.1, 0.95], [s * 1.2, 0.6, 0.2], [s * 1.2, -0.4, 0.2]]);
  shin.shape(GEAR.steel, sym([[0.95, -0.35, 1.4], [0.85, -1.85, 1.3], [0, -0.3, 1.82], [0, -1.95, 1.68]]));
  shin.loft(trim, [[-0.98, 1.56, 1.6], [-0.74, 1.56, 1.6]], 8);
  shin.box(GEAR.gold, 0.4, 0.4, 0.2, s * 0.9, -0.86, 1.3, [0, s * 0.6, 0]);
}
