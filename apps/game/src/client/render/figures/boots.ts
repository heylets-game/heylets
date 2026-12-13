// Every pair of boots.

import * as THREE from "three";
import { spot, strut } from "./beastKit";
import { Pt, Ring, sym } from "./geometry";
import { ringAt } from "./head";
import { puff } from "./hover";
import { SHIN, lowBareFoot, lowShoe } from "./limbs";
import { CLOG_WOOD, CLOUD, CORK, DIVE_BRASS, GEAR, HALF_PI, ROPE, SKY, STOCKING, tone } from "./palette";
import { Part } from "./part";
import { around } from "./torso";
import { bootShaft, cord, glowStroke, onRing, overFoot, ribbon } from "./trim";

/**
 * Boots, low-poly, by the ref worn. `skin` shows through what is open (sandals); `under` is what is worn on the legs
 * (a ref, or "" for none): wide slops hang down over a boot's shaft, so only the foot is drawn under them, and bare
 * shins (none) show the stockings that go with low shoes.
 */
export function lowBoots(foot: Part, leg: Part, ref: string, trim: string, skin = "#f1c9a5", under = "") {
  // Under the Sea-Legs Slops only the foot shows: what goes on the shin is drawn on a part that is never built.
  const shin = under === "sea_legs" ? new Part(new THREE.Group()) : leg;
  if (ref === "clogs") {
    // Cork Clogs: a deep clog of pale wood on a thick cork sole, its toe rounded and turned up, a band of the trim
    // painted over the toe; a wool sock rolled at the ankle above it.
    foot.shape(CORK, sym([[1.34, 0, -1.45], [1.42, 0, 1.4], [1.02, 0, 2.7], [0, 0, 3.0], [1.34, 0.52, -1.45], [1.42, 0.52, 1.4], [1.02, 0.6, 2.75], [0, 0.72, 3.1]]));
    foot.shape(CLOG_WOOD, sym([[1.3, 0.45, -1.4], [1.38, 0.45, 1.4], [1.0, 0.55, 2.65], [0, 0.7, 3.05], [1.22, 1.62, -1.2], [1.28, 1.5, 0.45], [0.95, 1.3, 1.95], [0.35, 1.35, 3.0], [0, 1.4, 3.3]]));
    foot.loft(tone(CLOG_WOOD, -0.16), [[1.5, 1.02, 1.08, -0.45], [1.72, 1.02, 1.08, -0.45]], 8);
    spot(foot, trim, 0.5, 0.32, 0.14, 0, 1.38, 2.4, [-1.0, 0, 0]);
    shin.loft("#d7cdb2", [[-2.35, 1.02, 1.06], [-1.75, 1.1, 1.14]], 6);
    shin.loft(tone("#d7cdb2", -0.08), [[-1.85, 1.2, 1.24], [-1.55, 1.2, 1.24]], 6);
    return;
  }
  if (ref === "sandals") {
    // Rope Sandals: the bare foot on a plaited rope sole, a strap over the toes and two crossing over the instep,
    // and cords wound crossing up the ankle, knotted at the front with a bead of the trim.
    lowBareFoot(foot, skin);
    foot.shape(ROPE, sym([[1.08, 0, -1.15], [1.18, 0, 1.35], [0.82, 0, 2.38], [0, 0, 2.62], [1.08, 0.32, -1.15], [1.18, 0.32, 1.35], [0.82, 0.32, 2.38], [0, 0.32, 2.62]]));
    cord(foot, ROPE, [[-0.95, 0.3, 1.55], [-0.5, 0.74, 1.6], [0.5, 0.74, 1.6], [0.95, 0.3, 1.55]], 0.12);
    for (const s of [-1, 1]) cord(foot, tone(ROPE, -0.06), [[s * 1.0, 0.3, 0.65], [0, 1.08, 0.05], [-s * 0.9, 1.05, -0.75]], 0.11);
    const ankle: Ring[] = [[-2.5, 0.9, 0.96], ...SHIN];
    for (const turn of [-1, 1]) {
      const pts: Pt[] = [];
      for (let i = 0; i <= 10; i++) pts.push(onRing(ankle, -2.3 + i * 0.1, turn * (i / 10) * Math.PI * 2.5, 0.12));
      cord(shin, tone(ROPE, turn > 0 ? 0 : -0.08), pts, 0.09);
    }
    shin.ball(trim, 0.22, ...onRing(ankle, -1.25, 0, 0.18), 0);
    return;
  }
  if (ref === "buckled_shoes") {
    // Buckled Shoes: low black shoes on a heel of the trim, a tongue up the front with a big square brass buckle on
    // it; pale stockings above (on bare shins: under anything worn on the legs, those show).
    const black = "#26232b";
    lowShoe(foot, black);
    foot.box(trim, 2.7, 0.5, 1.15, 0, 0.25, -0.9);
    foot.shape(black, sym([[0.55, 0.9, 0.35], [0.55, 1.75, 0.15], [0.5, 0.8, 1.35], [0.5, 1.7, 0.75]]));
    const [tl, tr, br, bl]: Pt[] = [[-0.46, 1.55, 0.92], [0.46, 1.55, 0.92], [0.46, 0.98, 1.36], [-0.46, 0.98, 1.36]];
    cord(foot, GEAR.gold, [tl, tr, br, bl, tl], 0.1);
    strut(foot, tone(GEAR.gold, 0.15), [0, 1.55, 0.92], [0, 0.98, 1.36], 0.06);
    if (!under) shin.loft(STOCKING, [[-2.35, 1.0, 1.04], [-1, 1.2, 1.25, -0.05], [-0.6, 1.2, 1.25, -0.05]], 6);
    return;
  }
  if (ref === "cleats") {
    // Ice Cleats: stout dark boots, a thick cuff of pale fur round the top, a strap of the trim over the instep, and
    // small iron spikes standing out under the sole round its edge.
    const hide = "#5a3d2a";
    lowShoe(foot, hide);
    overFoot(foot, trim, 0.55, 0.13, 1.3);
    for (const [x, z] of [[1.1, -1.15], [1.22, 0.1], [1.15, 1.3], [0.7, 2.3], [0, 2.6], [0, -1.3]] as const) {
      for (const k of x ? [-1, 1] : [0]) foot.cone(GEAR.iron, 0.17, 0.45, k * x, 0.02, z, 4, [Math.PI, 0, 0]);
    }
    const shaft = bootShaft(shin, hide, -1.2, 0.06);
    shin.loft(tone(hide, -0.12), [around(shaft, -2.0, 0.04), around(shaft, -1.85, 0.04)], 6);
    shin.loft("#e6dccb", [[-1.4, 1.5, 1.55], [-1.0, 1.66, 1.7], [-0.55, 1.5, 1.55]], 8);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      shin.ball(tone("#e6dccb", i % 2 ? -0.07 : 0.04), 0.42, Math.sin(a) * 1.58, -1.0 + (i % 3) * 0.12 - 0.12, Math.cos(a) * 1.62, 0, [1, 0.8, 1]);
    }
    return;
  }
  if (ref === "springheels") {
    // Springheel Boots: tall brown leather boots, their heels raised on coiled brass springs (the toe on the
    // ground), a brass buckle up each side, and a cuff with a band of the trim at the top.
    const hide = "#7a4a2a";
    const lift = 0.75;
    // Raised at the heel, sloping to the toe on the ground.
    const up = (pts: Pt[]): Pt[] => pts.map(([x, y, z]) => [x, y + lift * Math.max(0, Math.min(1, (1.9 - z) / 3)), z]);
    foot.shape(hide, sym(up([[1.22, 0, -1.3], [1.3, 0, 1.4], [0.9, 0, 2.45], [0, 0, 2.7], [1.05, 1.35, -1.05], [1.1, 1.15, 0.7], [0.75, 0.75, 2.15], [0, 0.85, 2.4]])));
    foot.shape(tone(hide, -0.16), sym(up([[1.3, 0, -1.4], [1.38, 0, 1.45], [0.95, 0, 2.55], [0, 0, 2.8], [1.3, 0.3, -1.4], [1.38, 0.3, 1.45], [0.95, 0.3, 2.55], [0, 0.3, 2.8]])));
    foot.cyl(DIVE_BRASS, 0.56, 0.56, 0.12, 0, 0.06, -0.85, 8);
    for (let k = 0; k < 4; k++) foot.ring(k % 2 ? tone(DIVE_BRASS, 0.15) : DIVE_BRASS, 0.42, 0.09, 0, 0.2 + k * 0.15, -0.85, [HALF_PI, 0, 0.12]);
    const shaft = bootShaft(shin, hide, -0.3, 0.02);
    shin.loft(tone(hide, 0.1), [[-0.45, 1.46, 1.5, -0.05], [-0.05, 1.5, 1.54, -0.05]], 6);
    shin.loft(trim, [around(shaft, -0.62, 0.05), around(shaft, -0.42, 0.05)], 6);
    for (const y of [-1.9, -1.2]) {
      const r = ringAt(shaft, y);
      for (const s of [-1, 1]) shin.box(GEAR.gold, 0.15, 0.36, 0.42, s * (r.rx + 0.08), y, 0);
    }
    return;
  }
  if (ref === "couriers") {
    // Courier's Shoes: light pale running shoes on a thin sole of the trim, a pale sock above, and a small wing of
    // the trim on each side of the ankle, swept back.
    const pale = "#ece6d6";
    lowShoe(foot, pale);
    foot.shape(tone(trim, -0.05), sym([[1.32, 0, -1.42], [1.4, 0, 1.45], [0.96, 0, 2.56], [0, 0, 2.82], [1.32, 0.2, -1.42], [1.4, 0.2, 1.45], [0.96, 0.2, 2.56], [0, 0.2, 2.82]]));
    overFoot(foot, tone(pale, -0.12), 0.9, 0.08, 1.22);
    overFoot(foot, tone(pale, -0.12), 0.3, 0.08, 1.28);
    shin.loft("#f1ede4", [[-2.35, 1.0, 1.04], [-1.75, 1.08, 1.12]], 6);
    for (const s of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const root: Pt = [s * 1.05, -1.95 + k * 0.05, 0.1 - k * 0.1];
        const tip: Pt = [s * (1.25 + k * 0.06), -1.45 + k * 0.25, -1.0 - k * 0.22];
        ribbon(shin, k === 1 ? tone(trim, 0.15) : trim, root, tip, 0.34 - k * 0.04, 0.12);
      }
    }
    return;
  }
  if (ref === "sneaks") {
    // Soft-Sole Sneaks: slippers of dark felt with no sole to speak of, a soft point at the toe, bound up the ankle
    // with wraps of felt crossing one way and the other, the end tucked under a tie of the trim.
    const felt = "#3a3442";
    foot.shape(felt, sym([[1.15, 0, -1.25], [1.22, 0, 1.3], [0.82, 0, 2.45], [0, 0, 2.85], [1.0, 1.2, -1.0], [1.0, 1.0, 0.7], [0.6, 0.62, 2.2], [0, 0.66, 2.65]]));
    foot.shape(tone(felt, -0.16), sym([[1.2, 0, -1.3], [1.27, 0, 1.33], [0.85, 0, 2.5], [0, 0, 2.9], [1.2, 0.16, -1.3], [1.27, 0.16, 1.33], [0.85, 0.16, 2.5], [0, 0.16, 2.9]]));
    overFoot(foot, tone(felt, 0.1), 0.2, 0.12, 1.25);
    for (let i = 0; i < 6; i++) {
      const y = -2.2 + i * 0.3;
      const r = ringAt(SHIN, y);
      shin.loft(tone(felt, i % 2 ? 0.12 : 0.04), [[-0.13, r.rx + 0.1, r.rz + 0.1], [0.13, r.rx + 0.1, r.rz + 0.1]], 6, 0, y, r.dz, [0, 0, (i % 2 ? 1 : -1) * 0.2]);
    }
    shin.ball(trim, 0.22, ...onRing(SHIN, -0.5, 0.4, 0.15), 0);
    strut(shin, trim, onRing(SHIN, -0.5, 0.4, 0.15), onRing(SHIN, -0.95, 0.55, 0.16), 0.08, 0.05);
    return;
  }
  if (ref === "cloudsteps") {
    // Cloudstep Boots: white boots with sky-blue shafts banded in gold, a soft white cuff, a stone of the trim at
    // the front, and puffs of cloud all round the soles (the wearer floats a little: see HOVER).
    lowShoe(foot, CLOUD);
    overFoot(foot, GEAR.gold, 0.8, 0.09, 1.22);
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      puff(foot, i % 2 ? CLOUD : "#e1edf9", 0.42 + 0.1 * (i % 3), Math.sin(a) * 1.45, 0.15, 0.7 + Math.cos(a) * 2.25);
    }
    const shaft = bootShaft(shin, SKY, -0.55);
    shin.loft(GEAR.gold, [around(shaft, -0.75, 0.06), around(shaft, -0.55, 0.06)], 6);
    shin.loft(CLOUD, [[-0.55, 1.44, 1.48, -0.05], [-0.15, 1.48, 1.52, -0.05]], 6);
    shin.glowBall(trim, 0.24, ...onRing(shaft, -1.25, 0, 0.08));
    return;
  }
  if (ref === "phase_treads") {
    // Phase Treads: dark violet boots, runes in the trim glowing down the front and sides of the shafts and a line of
    // it along the toe.
    const violet = "#3b2a55";
    lowShoe(foot, violet);
    foot.glowBox(trim, 0.12, 0.08, 1.3, 0, 1.0, 1.55, [-0.42, 0, 0]);
    const shaft = bootShaft(shin, violet, -0.5);
    shin.loft(tone(violet, 0.12), [[-0.7, 1.42, 1.46, -0.05], [-0.25, 1.46, 1.5, -0.05]], 6);
    for (const a of [0, 1.45, -1.45]) {
      const p = (y: number, da: number) => onRing(shaft, y, a + da, 0.03);
      glowStroke(shin, trim, p(-2.0, 0), p(-1.0, 0), a);
      glowStroke(shin, trim, p(-1.75, -0.22), p(-1.35, 0), a);
      glowStroke(shin, trim, p(-1.35, 0), p(-1.1, 0.22), a);
    }
    return;
  }
  if (ref === "lead_boots") {
    // Lead Boots: heavy and dark, a brass cap over the toe, tall shafts with a brass band, a strap in the trim.
    lowShoe(foot, "#3d3f44");
    foot.shape(DIVE_BRASS, sym([[1.32, 0.3, 0.9], [1.0, 0.3, 2.55], [0, 0.3, 2.85], [1.1, 1.1, 0.9], [0.8, 0.85, 2.3], [0, 0.95, 2.55]]));
    foot.shape(tone("#3d3f44", -0.1), sym([[1.45, -0.05, -1.5], [1.5, -0.05, 1.5], [1.05, -0.05, 2.75], [0, -0.05, 3], [1.45, 0.45, -1.5], [1.5, 0.45, 1.5], [1.05, 0.45, 2.75], [0, 0.45, 3]]));
    shin.loft("#3d3f44", [[-2.35, 1.22, 1.26], [-1.2, 1.36, 1.4], [-0.55, 1.4, 1.44]], 6);
    shin.loft(DIVE_BRASS, [[-1, 1.48, 1.52], [-0.55, 1.5, 1.54]], 6);
    shin.loft(trim, [[-1.75, 1.36, 1.4], [-1.5, 1.37, 1.41]], 6);
    return;
  }
  if (ref === "treads") {
    lowShoe(foot, "#5a4632");
    foot.shape(GEAR.iron, sym([[1.42, -0.05, -1.5], [1.5, -0.05, 1.5], [1.02, -0.05, 2.7], [0, -0.05, 2.95], [1.42, 0.4, -1.5], [1.5, 0.4, 1.5], [1.02, 0.4, 2.7], [0, 0.4, 2.95]]));
    shin.loft("#5a4632", [[-2.35, 1.06, 1.1], [-1.75, 1.1, 1.14]], 6);
    shin.loft(trim, [[-1.8, 1.14, 1.18], [-1.5, 1.14, 1.18]], 6);
    return;
  }
  if (ref === "wading_boots") {
    // Wading Boots: tall green waterproof boots up to the knee on a thick sole, the top turned down, a band of the trim
    // below it.
    const rub = "#3e5a48";
    lowShoe(foot, rub);
    foot.shape(tone(rub, -0.18), sym([[1.42, -0.05, -1.5], [1.48, -0.05, 1.5], [1.02, -0.05, 2.7], [0, -0.05, 2.95], [1.42, 0.42, -1.5], [1.48, 0.42, 1.5], [1.02, 0.42, 2.7], [0, 0.42, 2.95]]));
    const shaft = bootShaft(shin, rub, 0.25, 0.04);
    shin.loft(tone(rub, 0.12), [[-0.2, 1.52, 1.56, -0.05], [0.45, 1.62, 1.66, -0.05]], 6);
    shin.loft(trim, [around(shaft, -0.55, 0.05), around(shaft, -0.32, 0.05)], 6);
    return;
  }
  if (ref === "dock_boots") {
    // Dockhand's Boots: broad dark work boots to the ankle on a thick sole, an iron cap over the toe, a strap of the
    // trim across the instep, and a rolled cuff at the top.
    const hide = "#4a3a2c";
    lowShoe(foot, hide);
    foot.shape("#211b17", sym([[1.45, -0.05, -1.5], [1.5, -0.05, 1.5], [1.05, -0.05, 2.75], [0, -0.05, 3], [1.45, 0.45, -1.5], [1.5, 0.45, 1.5], [1.05, 0.45, 2.75], [0, 0.45, 3]]));
    foot.shape(GEAR.iron, sym([[1.3, 0.35, 1.6], [1.0, 0.35, 2.6], [0, 0.35, 2.9], [1.1, 1.05, 1.6], [0.8, 0.85, 2.3], [0, 0.95, 2.55]]));
    overFoot(foot, trim, 0.9, 0.09, 1.3);
    const shaft = bootShaft(shin, hide, -0.9);
    shin.loft("#6a5440", [around(shaft, -1.25, 0.08), around(shaft, -0.95, 0.1)], 6);
    return;
  }
  if (ref === "hobnails") {
    // Hobnail Boots: stout brown boots to the shin, laced up the front in the trim, iron nail heads all round the
    // edge of the thick sole.
    const hide = "#6a4a30";
    lowShoe(foot, hide);
    foot.shape("#2e2a2a", sym([[1.4, -0.05, -1.48], [1.47, -0.05, 1.48], [1.0, -0.05, 2.65], [0, -0.05, 2.9], [1.4, 0.38, -1.48], [1.47, 0.38, 1.48], [1.0, 0.38, 2.65], [0, 0.38, 2.9]]));
    for (const [x, z] of [[1.47, -1.1], [1.5, -0.1], [1.5, 0.9], [1.3, 1.9], [0.8, 2.6]] as const) for (const s of [-1, 1]) foot.ball(GEAR.steel, 0.12, s * x, 0.18, z, 0);
    foot.ball(GEAR.steel, 0.12, 0, 0.18, 2.95, 0);
    overFoot(foot, trim, 1.05, 0.07, 1.22);
    const shaft = bootShaft(shin, hide, -1.0);
    shin.loft(tone(hide, -0.15), [around(shaft, -1.15, 0.05), around(shaft, -0.92, 0.05)], 6);
    for (const y of [-2.05, -1.7, -1.35]) for (const s of [-1, 1]) strut(shin, trim, onRing(shaft, y, s * 0.35, 0.04), onRing(shaft, y + 0.22, -s * 0.35, 0.04), 0.05);
    return;
  }
  if (ref === "reef_walkers") {
    // Reef Walkers: snug sea-green shoes on a pale ridged sole, a strap of the trim over the instep with a little
    // pink shell on its side.
    const sea = "#3f8f8a";
    lowShoe(foot, sea);
    foot.shape("#d9d0b8", sym([[1.36, -0.02, -1.44], [1.42, -0.02, 1.46], [0.98, -0.02, 2.6], [0, -0.02, 2.86], [1.36, 0.26, -1.44], [1.42, 0.26, 1.46], [0.98, 0.26, 2.6], [0, 0.26, 2.86]]));
    for (const [w, z] of [[1.46, -1.1], [1.48, 0], [1.46, 1.1], [1.15, 2.1]] as const) foot.box("#b8ac8e", w * 2, 0.12, 0.22, 0, 0.06, z);
    overFoot(foot, trim, 1.0, 0.14, 1.26);
    foot.ball("#f2b8a8", 0.2, 1.38, 0.95, 1.0, 0, [0.5, 1, 1]);
    shin.loft(sea, [[-2.35, 1.0, 1.04], [-2.05, 1.05, 1.09]], 6);
    return;
  }
  if (ref === "slippers") {
    // Storm Slippers: soft slate slippers with a pointed toe curled up, a glowing zigzag of the trim along each side.
    const blue = "#3a4466";
    foot.shape(blue, sym([[1.15, 0, -1.25], [1.22, 0, 1.3], [0.72, 0, 2.6], [0, 0, 3.05], [1.0, 1.15, -1.0], [1.02, 0.95, 0.7], [0.5, 0.55, 2.35], [0, 0.6, 2.8]]));
    foot.shape(tone(blue, -0.18), sym([[1.2, 0, -1.3], [1.27, 0, 1.33], [0.76, 0, 2.65], [0, 0, 3.12], [1.2, 0.14, -1.3], [1.27, 0.14, 1.33], [0.76, 0.14, 2.65], [0, 0.14, 3.12]]));
    foot.cone(blue, 0.26, 0.9, 0, 0.66, 3.22, 6, [0.6, 0, 0]);
    foot.glowBall(trim, 0.13, 0, 1.05, 3.48);
    for (const s of [-1, 1]) {
      const zig: Pt[] = [-0.9, -0.3, 0.3, 0.9, 1.5].map((z, i): Pt => [s * 1.14, i % 2 ? 0.75 : 0.35, z]);
      for (let i = 0; i + 1 < zig.length; i++) glowStroke(foot, trim, zig[i], zig[i + 1], s * HALF_PI, 0.08);
    }
    shin.loft(tone(blue, 0.1), [[-2.35, 0.98, 1.02], [-2.1, 1.0, 1.04]], 6);
    return;
  }
  if (ref === "felt_boots") {
    // Felt Boots: thick grey felt boots to mid-calf, rounded and seamless, a pale cuff, and an embroidered band of the
    // trim with pale stitches round it.
    const felt = "#a49c90";
    foot.shape(felt, sym([[1.28, 0, -1.32], [1.36, 0, 1.38], [0.98, 0, 2.42], [0, 0, 2.68], [1.14, 1.45, -1.05], [1.18, 1.25, 0.7], [0.88, 0.9, 2.1], [0, 1.0, 2.38]]));
    foot.shape(tone(felt, -0.18), sym([[1.32, 0, -1.36], [1.4, 0, 1.42], [1.0, 0, 2.48], [0, 0, 2.74], [1.32, 0.18, -1.36], [1.4, 0.18, 1.42], [1.0, 0.18, 2.48], [0, 0.18, 2.74]]));
    const shaft = bootShaft(shin, felt, -0.6, 0.08);
    shin.loft(tone(felt, 0.12), [[-0.75, 1.5, 1.55, -0.05], [-0.3, 1.56, 1.6, -0.05]], 6);
    shin.loft(trim, [around(shaft, -1.6, 0.04), around(shaft, -1.3, 0.04)], 6);
    for (let i = 0; i < 6; i++) shin.ball(tone(felt, 0.22), 0.1, ...onRing(shaft, -1.45, (i / 6) * Math.PI * 2, 0.08), 0);
    return;
  }
  if (ref === "dancing_shoes") {
    // Dancing Shoes: light cream shoes on a thin brown sole, pale stockings, and ribbons of the trim wound crossing up
    // the ankle, tied in a bow at the front.
    const cream = "#e8dcc8";
    foot.shape(cream, sym([[1.12, 0, -1.2], [1.2, 0, 1.3], [0.8, 0, 2.35], [0, 0, 2.6], [0.95, 0.95, -0.95], [1.0, 0.8, 0.7], [0.65, 0.55, 2.1], [0, 0.6, 2.35]]));
    foot.shape("#7a4a2a", sym([[1.16, -0.02, -1.24], [1.24, -0.02, 1.33], [0.83, -0.02, 2.4], [0, -0.02, 2.65], [1.16, 0.12, -1.24], [1.24, 0.12, 1.33], [0.83, 0.12, 2.4], [0, 0.12, 2.65]]));
    if (!under) shin.loft(STOCKING, [[-2.35, 0.98, 1.02], [-1, 1.18, 1.23, -0.05], [-0.6, 1.18, 1.23, -0.05]], 6);
    const ankle: Ring[] = [[-2.5, 0.9, 0.96], ...SHIN];
    for (const turn of [-1, 1]) {
      const pts: Pt[] = [];
      for (let i = 0; i <= 10; i++) pts.push(onRing(ankle, -2.3 + i * 0.12, turn * (i / 10) * Math.PI * 2, 0.12));
      cord(shin, turn > 0 ? trim : tone(trim, -0.08), pts, 0.08);
    }
    for (const s of [-1, 1]) shin.ball(trim, 0.17, ...onRing(ankle, -1.05, s * 0.28, 0.2), 0, [1.2, 0.7, 0.6]);
    return;
  }
  lowShoe(foot, GEAR.leather);
  shin.loft(GEAR.leather, [[-2.35, 1.1, 1.14], [-1, 1.3, 1.34, -0.05], [-0.5, 1.32, 1.36]], 6);
  shin.loft(tone(GEAR.leather, 0.08), [[-0.85, 1.44, 1.48], [-0.2, 1.48, 1.52]], 6);
  shin.loft(trim, [[-1.15, 1.36, 1.4], [-0.92, 1.37, 1.41]], 6);
}
