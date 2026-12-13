// drawHeld: what a hero holds in each hand, item by item.

import * as THREE from "three";
import type { Look } from "../looks";
import { Biped } from "./biped";
import { spike } from "./draw";
import { Pt } from "./geometry";
import { heldGear, outward } from "./heldGear";
import { HOLD, gear } from "./hold";
import { GEAR, HALF_PI, Rot, tone } from "./palette";
import { Part } from "./part";
import { ACCORDION_ARMS, Carry, FLUTE_ARMS, LUTE_ARMS, carryLeft, drawAccordion, drawFlute, drawLute, handAt, layAlong, sling } from "./sling";
import { lowPoly, m, rodInHand } from "./state";

/**
 * What is carried, in the frame of the hand that carries it: the grip at the origin, up along +y.
 * Returns how far forward the arm rests and how the thing is tipped, where it is not held upright at the side.
 */
export function drawHeld(id: string, b: Biped, trim: string, look: Look, shield: boolean, icon?: string): Carry {
  // Low-poly, a weapon with an icon is held as that icon's model: what is in the hand is what is in the bag.
  const fromIcon = lowPoly && icon ? heldGear(icon, b, trim, shield) : null;
  if (fromIcon) return fromIcon;
  const w = b.heldR;
  const shaft = (c: string, h: number, y: number) => w.cyl(c, 0.42, 0.42, h, 0, y, 0, 6);
  const dagger = (p: Part) => {
    p.box(GEAR.wood, 0.7, 1.6, 0.7, 0, 0.1, 0);
    p.box(trim, 0.9, 0.5, 2, 0, 1, 0);
    p.box(GEAR.steel, 0.4, 3.4, 0.9, 0, 2.9, 0);
    p.box(GEAR.shine, 0.4, 0.9, 0.5, 0, 5, 0);
  };
  /** Two points mirrored across the blade's flat (x), `t` either side of it. */
  const flat = (t: number, y: number, z: number): Pt[] => [[t, y, z], [-t, y, z]];
  const axe = (band: string) => {
    if (lowPoly && gear(w, "foghorn-axe", band, HOLD["foghorn-axe"])) {
      return;
    }
    shaft(GEAR.wood, 14, 3.4);
    w.box(GEAR.steel, 0.5, 4, 2.6, 0, 9.4, 1.7);
    w.box(GEAR.shine, 0.52, 5, 0.8, 0, 9.4, 3.2);
    w.box(GEAR.iron, 0.5, 1.4, 1.2, 0, 9.4, -0.9);
    w.cyl(band, 0.6, 0.6, 0.8, 0, 7, 0, 6);
  };
  const lantern = (y: number, z: number) => {
    if (lowPoly) {
      // A round iron base, glowing glass between four slim posts, a band and a domed roof with a knob.
      w.loft(GEAR.iron, [[y - 1.35, 0.95, 0.95], [y - 0.95, 1.02, 1.02]], 8, 0, 0, z);
      w.glowLoft("#ffd98a", [[y - 0.95, 0.72, 0.72], [y + 0.95, 0.72, 0.72]], 8, 0, 0, z);
      for (let k = 0; k < 4; k++) {
        const a = ((k + 0.5) * Math.PI) / 2;
        w.cyl(GEAR.iron, 0.12, 0.12, 1.9, Math.sin(a) * 0.82, y, z + Math.cos(a) * 0.82, 6);
      }
      w.loft(GEAR.iron, [[y + 0.95, 1.02, 1.02], [y + 1.25, 0.95, 0.95], [y + 1.75, 0.55, 0.55], [y + 2.05, 0.15, 0.15]], 8, 0, 0, z);
      w.ball(GEAR.iron, 0.24, 0, y + 2.15, z, 0);
      return;
    }
    w.box(GEAR.iron, 1.7, 0.4, 1.7, 0, y + 1.2, z);
    w.cone(GEAR.iron, 1, 0.7, 0, y + 1.7, z);
    w.glowBox("#ffd98a", 1.3, 1.9, 1.3, 0, y, z);
    for (const [x, zz] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) w.box(GEAR.iron, 0.25, 2, 0.25, x, y, z + zz);
    w.box(GEAR.iron, 1.7, 0.4, 1.7, 0, y - 1.2, z);
  };
  switch (id) {
    case "sword":
      w.box(GEAR.wood, 0.8, 1.8, 0.8, 0, 0.2, 0);
      w.box(look.accent, 1, 1, 1, 0, -0.9, 0);
      // Edge forward, the guard fore and aft.
      w.box(look.accent, 1, 0.6, 3.2, 0, 1.3, 0);
      w.box(GEAR.steel, 0.45, 7.5, 1.1, 0, 5.3, 0);
      w.box(GEAR.shine, 0.5, 7.5, 0.35, 0, 5.3, 0);
      w.box(GEAR.steel, 0.45, 0.9, 0.7, 0, 9.5, 0);
      return { tilt: 0.55 };
    case "cutlass":
      w.box(GEAR.wood, 0.9, 2.6, 0.9, 0, 0.4, 0);
      w.box(trim, 1.2, 1.2, 1.2, 0, -1.2, 0);
      w.box(GEAR.gold, 1.1, 0.7, 4.6, 0, 1.9, 0);
      w.box(GEAR.steel, 0.5, 11, 1.7, 0, 7.8, 0);
      w.box(GEAR.shine, 0.56, 10.6, 0.5, 0, 7.8, 0);
      w.box(GEAR.steel, 0.5, 1, 1, 0, 13.6, 0);
      return { tilt: 0.4 };
    case "ritual_dagger": {
      // A ceremonial dagger: a short grip wound in cord, a gold guard with a red stone, and a wavy blade (a kris's) in steel.
      w.box(GEAR.wood, 0.7, 1.7, 0.7, 0, 0.1, 0);
      w.box(look.coatTrim ?? look.accent, 0.9, 0.4, 0.9, 0, -0.7, 0);
      w.box(GEAR.gold, 0.9, 0.6, 2.6, 0, 1.1, 0);
      w.glowBall("#c4362e", 0.32, 0, 1.1, 0.95);
      for (let i = 0; i < 5; i++) {
        const z = (i % 2 ? -1 : 1) * 0.28;
        w.box(GEAR.steel, 0.36, 1.1, 0.8 - i * 0.1, 0, 2.2 + i * 1.05, z);
      }
      w.box(GEAR.shine, 0.4, 0.8, 0.3, 0, 7.4, 0);
      return { tilt: 0.6 };
    }
    case "staff":
      shaft(GEAR.wood, 17, 3.2);
      w.cyl(GEAR.gold, 0.75, 0.75, 0.6, 0, 11.6, 0, 6);
      for (const s of [-1, 1]) w.box(GEAR.gold, 0.35, 1.9, 0.35, s * 1.35, 12.7, 0);
      w.glowBall(trim, 1.4, 0, 13.1, 0);
      return {};
    case "driftwood_staff":
      shaft(GEAR.wood, 16, 2.8);
      w.box(GEAR.wood, 0.7, 3.4, 0.7, -0.9, 12, 0, [0, 0, 0.35]);
      w.box(GEAR.wood, 0.7, 4, 0.7, 1, 12.3, 0, [0, 0, -0.4]);
      w.glowBall(trim, 0.8, 0, 12.6, 0);
      w.box("#a6d06a", 1.5, 0.4, 0.9, 2.2, 14.3, 0);
      w.box("#a6d06a", 1.1, 0.4, 0.8, -1.9, 13.6, 0.2);
      return {};
    case "crooked_staff": {
      // A hag's staff: a bent, knotted shaft with a crook at the top, hung with charms from the crook on bits of cord: a
      // few small bones, a pair of feathers, a little bag of herbs and a green stone that glows faintly.
      shaft(GEAR.wood, 16, 2.6);
      w.box(GEAR.wood, 0.9, 3.6, 0.9, 0.5, 11.6, 0, [0, 0, -0.3]);
      w.box(GEAR.wood, 0.8, 3, 0.8, 1.9, 13.2, 0, [0, 0, -1]);
      w.box(GEAR.wood, 0.7, 2.2, 0.7, 2.6, 11.7, 0, [0, 0, 0.25]);
      w.box(GEAR.wood, 1.1, 0.5, 1.1, 0, 5.5, 0);
      w.box(GEAR.wood, 1.1, 0.5, 1.1, 0, 8.2, 0);
      for (const [x, y, h, tilt] of [[2.7, 10.2, 2.2, 0.15], [3.3, 9.9, 1.6, -0.2]] as const) {
        w.box(GEAR.dark, 0.14, h, 0.14, x, y, 0.1);
        w.box("#e6e0cc", 0.5, 1.1, 0.5, x, y - h / 2 - 0.4, 0.1, [0, 0, tilt]);
      }
      for (const [z, y, c] of [[-0.9, 11.4, "#7b6a8a"], [0.9, 10.9, "#a9b98a"]] as const) {
        w.box(GEAR.dark, 0.12, 2.4, 0.12, 0, y, z);
        w.box(c, 0.3, 2.2, 0.8, 0, y - 2.2, z, [0.2, 0, 0.1]);
      }
      w.box(GEAR.dark, 0.12, 1.9, 0.12, -0.6, 11.4, 0.3);
      w.ball("#6b5a3e", 0.65, -0.6, 9.9, 0.3, 0, [1, 1.1, 1]);
      w.box("#3d3326", 0.9, 0.3, 0.9, -0.6, 10.5, 0.3);
      w.glowBall("#9fe05a", 0.4, 0.6, 14.1, 0);
      return {};
    }
    case "undertow_staff":
      shaft(GEAR.dark, 16, 2.8);
      w.ring(GEAR.dark, 1.5, 0.42, 0, 12.4, 0);
      w.glowBall(trim, 0.65, 0, 12.4, 0);
      return {};
    case "mace":
      shaft(GEAR.wood, 8, 2.5);
      w.cyl(trim, 0.62, 0.62, 0.7, 0, 5.4, 0, 6);
      w.ball(GEAR.iron, 1.9, 0, 7.5, 0);
      w.box(GEAR.steel, 0.5, 2.6, 4.3, 0, 7.5, 0);
      w.box(GEAR.steel, 4.3, 2.6, 0.5, 0, 7.5, 0);
      return { tilt: 0.4 };
    case "ships_anchor":
      // An anchor upside down: the shank, a stock across it, and the crown with its arms hanging to the flukes.
      shaft(GEAR.iron, 13, 3);
      w.box(GEAR.wood, 0.6, 0.6, 4.6, 0, 1.4, 0);
      w.box(trim, 0.9, 0.5, 0.9, 0, 0.4, 0);
      w.box(GEAR.iron, 6.4, 0.9, 0.9, 0, 10.6, 0);
      for (const s of [-1, 1]) w.box(GEAR.steel, 2.4, 1.3, 0.7, s * 3.6, 9.8, 0, [0, 0, -s * 0.6]);
      return { tilt: 0.2 };
    case "foghorn_axe":
      axe(trim);
      return { tilt: 0.25 };
    case "sickle":
      shaft(GEAR.wood, 4.4, 1);
      w.box(trim, 0.9, 0.9, 0.9, 0, -1.4, 0);
      w.box(GEAR.steel, 0.4, 2.8, 0.8, 0, 4.4, 0);
      w.box(GEAR.steel, 0.4, 0.8, 3.2, 0, 5.9, 1.3);
      w.box(GEAR.shine, 0.4, 1.7, 0.8, 0, 5, 2.9);
      return { tilt: 0.4 };
    case "gutting_knives": {
      // One in each fist (the second unless a shield is there), both tipped forward the same and angled out
      // from the body, up and away from the hands.
      dagger(outward(w, 1));
      if (!shield) {
        dagger(outward(b.heldL, -1));
        carryLeft(b, 0.7);
      }
      return { tilt: 0.7 };
    }
    case "shortbow":
    case "bow": {
      // Held beside the fist, the belly forward and the string toward the arm.
      for (let i = -2; i <= 2; i++) w.box(GEAR.wood, 0.6, 2.6, 0.6, -1.4, i * 2.2, 0.3 - Math.abs(i) * 0.85, [i * 0.3, 0, 0]);
      w.box(id === "bow" ? look.accent : GEAR.paper, 0.2, 9.4, 0.2, -1.4, 0, -1.5);
      w.box(id === "bow" ? GEAR.leather : trim, 0.9, 1.6, 0.9, -1.4, 0, 0.3);
      return {};
    }
    case "logbook":
      w.box(trim, 1.3, 4.2, 3.2, 0, -0.4, 0.4);
      w.box(GEAR.paper, 0.9, 3.8, 3.3, 0, -0.4, 0.5);
      w.box(GEAR.dark, 1.35, 4.2, 0.5, 0, -0.4, -1.1);
      w.box(GEAR.gold, 1.4, 0.6, 0.5, 0, -0.4, 2);
      b.emits(trim, [0, 2, 0.4]);
      return {};
    case "grimoire": {
      // Held open in front, the pages alight.
      const cover = look.weapon === "grimoire" && trim === look.accent ? "#3a2a4a" : GEAR.dark;
      const page = trim === look.accent ? look.accent : "#6dff9e";
      for (const s of [-1, 1]) {
        w.box(cover, 2.6, 0.5, 3.4, s * 1.3, 0.9, 0.6, [0, 0, s * 0.3]);
        w.glowBox(page, 2.2, 0.3, 3, s * 1.25, 1.3, 0.6, [0, 0, s * 0.3]);
      }
      w.box(trim, 0.6, 0.6, 3.5, 0, 0.6, 0.6);
      // The pages give off motes of their own light (see makeMotes).
      b.emits(page, [0, 1.6, 0.6]);
      return { arm: -0.9 };
    }
    case "lute":
      if (lowPoly) {
        // Played across the body: its belly in front of the waist by the strumming hand, the neck reaching up
        // and across to the other hand, raised to hold it near the head. Laid from where that hand is, so it
        // grips the neck however broad the shoulders.
        const grip = handAt(1, LUTE_ARMS.left, 0.1);
        const belly = new THREE.Vector3(-1.4, 2, 2.25 * m.girth + 1.35);
        const along = grip.clone().sub(belly).normalize();
        belly.copy(grip).addScaledVector(along, -6.8);
        const lute = new Part(b.torso.joint);
        layAlong(lute.joint, belly, along);
        drawLute(lute, trim);
        // And the same lute slung across the back, for while they walk: its belly behind the right hip, the
        // neck up past the left shoulder, clear of the head (turned about, so it faces out behind).
        const back = new Part(b.torso.joint, -1, 2, -(1.9 * m.girth + 1.25));
        back.joint.rotation.set(0, Math.PI, 0.75);
        drawLute(back, trim);
        return sling(b, lute, back, LUTE_ARMS, "lute", 6.8, trim);
      }
      w.ball(GEAR.leather, 2.3, 0, -2.2, 1.1, 1, [1, 1.25, 0.55]);
      w.cyl(GEAR.dark, 0.7, 0.7, 0.2, 0, -2, 2.4, 8, [HALF_PI, 0, 0]);
      w.box(GEAR.wood, 0.7, 5.4, 0.6, 0, 2.6, 1.1);
      w.box(trim, 1.2, 1.3, 0.8, 0, 5.6, 1.1);
      w.box(GEAR.paper, 0.3, 6.4, 0.1, 0, 1.6, 1.5);
      return {};
    case "bosuns_pipe":
      if (lowPoly) {
        // Held across the chest in both hands, the lower end in the right, the upper in the left.
        const low = handAt(-1, FLUTE_ARMS.right, -0.1);
        const high = handAt(1, FLUTE_ARMS.left, 0.1);
        const span = high.clone().sub(low);
        const flute = new Part(b.torso.joint);
        layAlong(flute.joint, low, span);
        drawFlute(flute, trim, span.length());
        // Slung across the back while they walk, the mouthpiece up past the left shoulder.
        const back = new Part(b.torso.joint, -0.6, 2.6, -(1.9 * m.girth + 0.55));
        back.joint.rotation.set(0, Math.PI, 0.85);
        drawFlute(back, trim, 8.5);
        return sling(b, flute, back, FLUTE_ARMS, "bosuns_pipe", span.length(), trim);
      }
      w.cyl(GEAR.paper, 0.38, 0.38, 8, 0, 2.6, 0, 6);
      for (const y of [1.5, 3, 4.5]) w.box(GEAR.dark, 0.3, 0.4, 0.3, 0, y, 0.3);
      w.cyl(trim, 0.5, 0.5, 0.8, 0, 6.8, 0, 6);
      return { tilt: 0.6 };
    case "squeeze_box":
      if (lowPoly) {
        // Held before the chest by an end board in each hand, the bellows between.
        const right = handAt(-1, ACCORDION_ARMS.right, -0.1);
        const left = handAt(1, ACCORDION_ARMS.left, 0.1);
        const span = left.clone().sub(right);
        const box = new Part(b.torso.joint);
        layAlong(box.joint, right, span);
        drawAccordion(box, trim, span.length());
        // Slung across the back while they walk, lying along the shoulders.
        const back = new Part(b.torso.joint, -4, 2.6, -(1.9 * m.girth + 1.4));
        back.joint.rotation.set(0, Math.PI, HALF_PI - 0.12);
        drawAccordion(back, trim, 8);
        return sling(b, box, back, ACCORDION_ARMS, "squeeze_box", span.length(), trim);
      }
      w.box("#b8333a", 2.4, 2.6, 1.6, 0, 1.4, 0.6);
      w.box(GEAR.paper, 2, 2.2, 1.4, 0, 3.6, 0.6);
      w.box("#b8333a", 2.4, 2.6, 1.6, 0, 5.8, 0.6);
      w.box(trim, 0.4, 7, 0.5, 1.3, 3.6, 0);
      return { arm: -0.9 };
    case "orb":
      shaft(GEAR.wood, 6, 0.6);
      w.cyl(GEAR.gold, 1, 0.5, 0.9, 0, 4, 0, 6);
      w.glowBall(trim, 1.7, 0, 6, 0);
      w.glowBox("#ffffff", 0.5, 0.5, 0.5, -0.6, 6.7, 1.2);
      return { arm: -0.5 };
    case "scepter":
      w.cyl(GEAR.gold, 0.36, 0.36, 9, 0, 2, 0, 6);
      w.cyl(GEAR.gold, 0.9, 0.5, 0.8, 0, 6.6, 0, 6);
      w.ball(trim, 1.25, 0, 7.9, 0);
      for (const s of [-1, 1]) w.cone(GEAR.gold, 0.4, 1.3, s * 1.3, 7.6, 0);
      return { tilt: 0.3 };
    case "club":
      if (lowPoly) {
        // A knobbly cudgel, thin at the grip and swelling to a rounded head, with knots in it.
        w.loft(GEAR.wood, [[-1.2, 0.45, 0.45], [1.5, 0.5, 0.5], [3.6, 0.78, 0.75], [5.4, 1.05, 1], [6.2, 1.12, 1.08], [6.45, 0.6, 0.6]], 8);
        for (const [r, x, y, z] of [[0.42, 0.85, 5, 0.35], [0.38, -0.8, 3.9, -0.4], [0.35, 0.2, 5.75, -0.95]]) w.ball(tone(GEAR.wood, -0.12), r, x, y, z, 0);
        return { tilt: 0.5 };
      }
      w.cyl(GEAR.wood, 1, 0.45, 7.6, 0, 2.6, 0, 6);
      w.box(tone(GEAR.wood, -0.1), 0.6, 0.6, 0.6, 0.8, 5.2, 0.3);
      w.box(tone(GEAR.wood, -0.1), 0.6, 0.6, 0.6, -0.7, 4, -0.4);
      return { tilt: 0.5 };
    case "rod": {
      // A fishing rod held out over the water: cork grip and reel, a long tapering blank, the line hanging
      // from its tip with a float on the end.
      w.cyl("#b8875a", 0.5, 0.5, 2.4, 0, 0.6, 0, 6);
      w.cyl(GEAR.iron, 0.8, 0.8, 0.5, 0.7, 1.4, 0, 8, [0, 0, HALF_PI]);
      w.cyl(rodInHand === "gilded" ? GEAR.gold : "#3a2a1c", 0.18, 0.38, 15, 0, 9.3, 0, 5);
      // The line: from the tip of the blank (y 16.8) down to the float, so the two meet at both ends.
      {
        const tip = new THREE.Vector3(0, 16.8, 0);
        const float = new THREE.Vector3(0, 11.4, 4.3);
        const mid = tip.clone().add(float).multiplyScalar(0.5);
        const run = float.clone().sub(tip);
        w.box("#e8eef2", 0.12, run.length(), 0.12, mid.x, mid.y, mid.z, [Math.atan2(-run.z, -run.y), 0, 0]);
        w.ball("#d8352a", 0.5, float.x, float.y, float.z);
      }
      return { arm: -0.85, tilt: 0.75 };
    }
    case "lantern":
      w.ring(GEAR.iron, 0.6, 0.18, 0, -0.9, 0.9, [0, HALF_PI, 0]);
      lantern(-3.4, 0.9);
      return { arm: -0.7 };
    case "scroll": {
      // Rolled plans under the other arm, tied with blue.
      const p = b.heldL;
      p.cyl(GEAR.paper, 0.8, 0.8, 6, -0.3, 1.2, 0.6, 8, [HALF_PI, 0, 0]);
      p.cyl("#3f6fa8", 0.88, 0.88, 1, -0.3, 1.2, 0.6, 8, [HALF_PI, 0, 0]);
      for (const s of [-1, 1]) {
        if (lowPoly) p.ball("#c9b58a", 0.55, -0.3, 1.2, 0.6 + s * 3.2, 1);
        else p.cyl("#c9b58a", 0.5, 0.5, 0.3, -0.3, 1.2, 0.6 + s * 3, 8, [HALF_PI, 0, 0]);
      }
      return {};
    }
    case "pack": {
      // A big pack on the back, with a rolled blanket on top.
      const t = b.torso;
      if (lowPoly) {
        // A rounded leather sack on the back, a flap over its top, a bedroll strapped on above, straps over the
        // shoulders and down the chest.
        const strap = "#5f3f24";
        t.loft("#7a5230", [[0.7, 2.3, 1.05], [2.2, 2.75, 1.35], [4.4, 2.7, 1.35], [5.9, 2.05, 1.05], [6.25, 1, 0.6]], 10, 0, 0, -3.25);
        const flapPts: Pt[] = [];
        for (const [y, rx, rz] of [[6.15, 1.65, 1], [5.6, 2.35, 1.3], [4.2, 2.8, 1.45]]) {
          for (let deg = 110; deg <= 250; deg += 28) {
            const a = (deg / 180) * Math.PI;
            flapPts.push([Math.sin(a) * rx, y, Math.cos(a) * rz - 3.25]);
          }
        }
        t.shape(strap, flapPts);
        t.ball(GEAR.gold, 0.4, 0, 4.15, -4.78, 0);
        t.cyl(look.accent, 1.05, 1.05, 5.6, 0, 6.95, -3, 10, [0, 0, HALF_PI]);
        for (const x of [-1.6, 1.6]) t.cyl(strap, 1.13, 1.13, 0.35, x, 6.95, -3, 10, [0, 0, HALF_PI]);
        for (const s of [-1, 1]) {
          t.shape(strap, [[s * 1.8, 6, -1.7], [s * 2.4, 6, -1.7], [s * 1.85, 6.68, 0], [s * 2.45, 6.58, 0], [s * 1.8, 6, 1.6], [s * 2.4, 6, 1.6], [s * 1.85, 6.86, 0], [s * 2.45, 6.76, 0]]);
          t.shape(strap, [[s * 1.75, 5.75, 1.82], [s * 2.35, 5.75, 1.72], [s * 1.75, 3, 2.18], [s * 2.35, 3, 2.08], [s * 1.75, 5.75, 2.02], [s * 2.35, 5.75, 1.92], [s * 1.75, 3, 2.38], [s * 2.35, 3, 2.28]]);
        }
        return {};
      }
      t.box("#7a5230", 5.4, 5.6, 2.6, 0, 3.2, -3.2);
      t.box("#5f3f24", 5.5, 2, 2.7, 0, 5, -3.2);
      t.cyl(look.accent, 1.1, 1.1, 5.8, 0, 6.8, -3.1, 8, [0, 0, HALF_PI]);
      t.box(GEAR.gold, 0.8, 0.8, 0.3, 0, 3.8, -4.6);
      for (const s of [-1, 1]) t.box("#5f3f24", 0.6, 5.4, 0.3, s * 2.3, 3.3, 2);
      return {};
    }
    case "smith_hammer":
      // A forging hammer: a short ash handle and a heavy iron head across it, a flat face one side and a peen the other.
      shaft(GEAR.wood, 8.6, 2.6);
      w.cyl(GEAR.iron, 0.5, 0.5, 0.7, 0, 6.6, 0, 6);
      w.box(GEAR.iron, 1.5, 1.6, 2.4, 0, 7.6, 0.5);
      w.box(GEAR.steel, 1.6, 1.7, 0.4, 0, 7.6, 1.8);
      w.box(GEAR.iron, 0.6, 1.0, 1.2, 0, 7.6, -1.3);
      return { tilt: 0.5 };
    case "cleaver":
      // The cook's cleaver: a short dark handle with brass rivets and a broad, heavy blade standing off it on the side
      // the forging hammer's face is, so the same blow that lands a hammer flat lands this edge down. The edge is
      // ground bright; a hole at the corner to hang it by.
      shaft("#4a321c", 4.0, 0.6);
      for (const y of [-0.5, 0.9]) w.ball(GEAR.gold, 0.22, 0.46, y, 0, 0);
      w.box(GEAR.iron, 0.34, 5.2, 3.1, 0, 5.3, 0.5);
      w.box(GEAR.steel, 0.36, 5.2, 0.5, 0, 5.3, 1.82);
      w.box("#2a2623", 0.38, 0.5, 0.5, 0, 7.3, -0.5);
      return { tilt: 0.5 };
    case "dop":
      // The chartmaker's dop: a short turned stick with a brass ferrule, a lump of dark wax on its end and the stone
      // being cut set in the wax. It is what she holds the stone to the wheel with.
      w.cyl("#8a6a44", 0.34, 0.42, 4.6, 0, 1.9, 0, 6);
      w.cyl(GEAR.gold, 0.46, 0.46, 0.5, 0, 4.2, 0, 6);
      w.ball("#3a2a22", 0.6, 0, 4.9, 0, 0);
      w.glowBall(look.accent, 0.42, 0, 5.5, 0);
      return { tilt: 0.3 };
    case "magnifier":
      // The chartmaker's magnifying glass: a turned handle with a brass ferrule, and a broad brass ring at its end
      // with the glass in it, the ring's face across the handle's length so the glass lies flat over a chart held out.
      w.cyl("#5a3d22", 0.36, 0.44, 3.4, 0, 1.1, 0, 6);
      w.cyl(GEAR.gold, 0.5, 0.5, 0.5, 0, 3.0, 0, 6);
      w.ring(GEAR.gold, 1.5, 0.3, 0, 4.7, 0, [0, HALF_PI, 0]);
      w.cyl("#cfe8f2", 1.35, 1.35, 0.12, 0, 4.7, 0, 12, [0, 0, HALF_PI]);
      w.glowBall("#ffffff", 0.22, 0.12, 5.1, 0.5);
      return { tilt: 0.3 };
    case "paddle":
      // A brewer's paddle, taller than he is: a long shaft of pale, scrubbed ash, a dark band where it is gripped,
      // and a broad blade on the end, stained green where it goes into the brew. Pale so it shows against the
      // dark of the pot and his green coat.
      w.cyl("#efe2c4", 0.55, 0.55, 21, 0, 6, 0, 6);
      w.cyl("#5a3d22", 0.6, 0.6, 2.2, 0, 0.4, 0, 6);
      w.box("#f6ecd4", 0.6, 4.4, 2.4, 0, 16, 0);
      w.box("#9fe08a", 0.62, 1.4, 2.45, 0, 17.4, 0);
      return {};
    case "basket": {
      // A basket of greens on the other arm.
      const p = b.heldL;
      if (lowPoly) {
        // A woven bowl, banded, with a rim and a round handle, full of greens.
        const wicker = "#b98b5a";
        p.loft(wicker, [[-2.75, 1.45, 1.45], [-1.6, 1.95, 1.95], [-0.55, 2.1, 2.1]], 10, 0, 0, 0.8);
        for (const y of [-2.05, -1.3]) p.loft(tone(wicker, -0.12), [[y, 1.86, 1.86], [y + 0.25, 1.92, 1.92]], 10, 0, 0, 0.8);
        p.loft("#8a6a44", [[-0.72, 2.18, 2.18], [-0.32, 2.18, 2.18]], 10, 0, 0, 0.8);
        p.ring("#8a6a44", 1.7, 0.2, 0, -0.4, 0.8);
        for (const [x, z] of [[-0.8, 0.4], [0.7, 0.5], [0, 1.5]]) p.ball("#6fae4a", 0.9, x, -0.35, z, 1, [1, 0.75, 1]);
        return {};
      }
      p.cyl("#b98b5a", 2, 1.6, 2.2, 0, -1.6, 0.8, 8);
      p.cyl("#8a6a44", 2.05, 2.05, 0.5, 0, -1, 0.8, 8);
      p.ring("#8a6a44", 1.7, 0.2, 0, -0.4, 0.8);
      for (const [x, z] of [[-0.8, 0.4], [0.7, 0.5], [0, 1.5]]) p.ball("#6fae4a", 0.9, x, -0.4, z);
      return {};
    }
    case "axe_shield":
    case "sword_shield": {
      // A big axe (or, for a knight, a broadsword) in the right hand, a tower shield on the left arm.
      if (id === "sword_shield") {
        w.box(GEAR.wood, 0.8, 2, 0.8, 0, 0.1, 0);
        w.ball(look.accent, 0.7, 0, -1.1, 0);
        w.box(GEAR.iron, 1, 0.7, 4.6, 0, 1.4, 0);
        w.box(GEAR.steel, 0.5, 10.5, 1.5, 0, 7, 0);
        w.box(GEAR.shine, 0.54, 10, 0.4, 0, 7, 0.1);
        w.box(GEAR.steel, 0.5, 1.4, 0.9, 0, 12.7, 0);
      } else axe(look.accent);
      const s = b.shield();
      if (lowPoly) {
        // A tall shield, rounded at the shoulders and pointed at the foot: a steel rim, its face in the accent,
        // a steel band across it.
        const turn: Rot = [0, 0.35, 0];
        const outline: [number, number][] = [[-2.3, 3.9], [2.3, 3.9], [2.55, 3.1], [2.55, -3.4], [1.9, -4.1], [0, -4.45], [-1.9, -4.1], [-2.55, -3.4], [-2.55, 3.1]];
        const plate = (k: number, z0: number, z1: number): Pt[] => outline.flatMap(([x, y]): Pt[] => [[x * k, y * k, z0], [x * k, y * k, z1]]);
        s.shape("#6f7480", plate(1, -0.35, 0.15), 0.4, -2.6, 1.9, turn);
        s.shape(look.accent, plate(0.84, 0.12, 0.36), 0.4, -2.6, 1.9, turn);
        s.shape(GEAR.steel, [[-2.2, 0.55, 0.3], [2.2, 0.55, 0.3], [-2.2, 1.3, 0.3], [2.2, 1.3, 0.3], [-2.2, 0.55, 0.5], [2.2, 0.55, 0.5], [-2.2, 1.3, 0.5], [2.2, 1.3, 0.5]], 0.4, -2.6, 1.9, turn);
        // A look with spikes has them all round the rim, a serrated edge, standing out of the face's plane and outward.
        if (look.spikes) {
          const cos = Math.cos(0.35), sin = Math.sin(0.35);
          const at = (x: number, y: number, z: number): Pt => [0.4 + x * cos + z * sin, -2.6 + y, 1.9 - x * sin + z * cos];
          for (let i = 0; i < outline.length; i++) {
            const [x, y] = outline[i], [nx, ny] = outline[(i + 1) % outline.length];
            for (const t of [0.25, 0.75]) {
              const px = x + (nx - x) * t, py = y + (ny - y) * t;
              // Outward from the middle of the shield, a little forward.
              const out = new THREE.Vector2(px, py + 0.2).normalize();
              const base = at(px * 1.02, py * 1.02, 0.1);
              spike(s, look.spikes, base, [out.x * cos + 0.25 * sin, out.y, -out.x * sin + 0.25 * cos], 1.15, 0.28);
            }
          }
        }
        return { tilt: 0.25 };
      }
      s.box("#6f7480", 4.8, 8.4, 0.7, 0.4, -2.6, 1.9, [0, 0.35, 0]);
      s.box(look.accent, 3.2, 6.6, 0.3, 0.3, -2.6, 2.35, [0, 0.35, 0]);
      s.box(GEAR.steel, 3.4, 0.8, 0.35, 0.3, -2.4, 2.45, [0, 0.35, 0]);
      return { tilt: 0.25 };
    }
    // The signature weapons.
    case "chainshot_flail":
      shaft(GEAR.wood, 6.4, 1.6);
      w.cyl(trim, 0.62, 0.62, 0.7, 0, 4.4, 0, 6);
      // The Chainshot Flail: three chains from the head, a small cannon ball on each.
      for (const [y, z] of [[5.3, 0.5], [5.7, 1.3], [5.3, 2.1]]) w.box(GEAR.iron, 0.5, 0.5, 0.6, 0.6, y, z);
      for (const [y, z] of [[4.8, 0.5], [4.2, 1.2], [3.5, 1.8]]) w.box(GEAR.iron, 0.5, 0.5, 0.6, -0.6, y, z);
      w.ball(GEAR.iron, 0.95, 0.7, 4.6, 3.0, 1);
      w.ball(GEAR.iron, 0.95, -0.7, 2.6, 2.5, 1);
      w.ball(GEAR.iron, 0.95, 0, 3.3, 4.3, 1);
      return { tilt: 0.3 };
    case "barometer_rod":
      shaft(GEAR.wood, 15, 2.4);
      for (const y of [10.1, 13.7]) w.cyl(GEAR.gold, 0.95, 0.95, 0.5, 0, y, 0, 6);
      w.glowBox("#8fd3ff", 0.9, 3.1, 0.9, 0, 11.9, 0);
      for (const s of [-1, 1]) w.box(GEAR.gold, 0.25, 3.2, 0.25, s * 0.75, 11.9, 0);
      w.ball(trim, 0.75, 0, 14.6, 0);
      return {};
    case "gaff_hook": {
      const hook = (p: Part) => {
        p.cyl(GEAR.wood, 0.42, 0.42, 4.6, 0, 1.2, 0, 6);
        p.cyl(trim, 0.6, 0.6, 0.6, 0, 3.2, 0, 6);
        p.box(GEAR.steel, 0.4, 2.2, 0.6, 0, 4.5, 0);
        p.box(GEAR.steel, 0.4, 0.6, 2.2, 0, 5.6, 0.8);
        p.box(GEAR.shine, 0.4, 1.7, 0.6, 0, 4.9, 1.8);
      };
      hook(w);
      if (!shield) {
        hook(b.heldL);
        carryLeft(b, 0);
      }
      return { tilt: 0.5 };
    }
    case "coral_staff": {
      const coral = "#ff8f7a";
      shaft(GEAR.wood, 16, 2.8);
      w.box(coral, 0.8, 2.8, 0.8, -1, 12, 0, [0, 0, 0.4]);
      w.box(coral, 0.8, 3.4, 0.8, 1, 12.4, 0, [0, 0, -0.35]);
      w.box(tone(coral, 0.08), 0.6, 1.6, 0.6, 2, 14.2, 0, [0, 0, -0.9]);
      w.box(tone(coral, 0.08), 0.6, 1.4, 0.6, -2, 13.5, 0, [0, 0, 0.9]);
      w.glowBall(trim, 0.7, 0, 12.4, 0);
      return {};
    }
    case "ships_bell":
      w.box(GEAR.wood, 0.8, 1.8, 0.8, 0, -0.2, 0);
      w.cyl(GEAR.gold, 0.7, 2.1, 2.6, 0, -2.6, 0.2, 8);
      w.cyl("#b88a1e", 2.3, 2.3, 0.4, 0, -3.9, 0.2, 8);
      w.ball(trim, 0.55, 0, -4.4, 0.2);
      return { arm: -0.7 };
    case "astrolabe":
      w.cyl(GEAR.gold, 0.32, 0.32, 3, 0, 1, 0, 6);
      w.ring(GEAR.gold, 2, 0.3, 0, 4.8, 0);
      w.box(GEAR.gold, 3.6, 0.3, 0.3, 0, 4.8, 0);
      w.box(GEAR.gold, 0.3, 3.6, 0.3, 0, 4.8, 0);
      w.box(GEAR.steel, 0.3, 4.2, 0.36, 0, 4.8, 0.05, [0, 0, 0.7]);
      w.glowBall(trim, 0.6, 0, 4.8, 0.2);
      return { arm: -0.5 };
    case "boarding_pike":
      shaft(GEAR.wood, 15, 3.4);
      w.cyl(trim, 0.6, 0.6, 0.8, 0, 6, 0, 6);
      w.cyl(GEAR.iron, 0.55, 0.55, 1.2, 0, 10.8, 0, 6);
      w.box(GEAR.iron, 3.4, 0.5, 0.5, 0, 11.6, 0);
      w.cone(GEAR.steel, 0.95, 4.8, 0, 14, 0, 4);
      return { tilt: 0.15 };
    case "bilge_chalice": {
      w.cyl(GEAR.gold, 0.36, 0.36, 2.4, 0, 1.2, 0, 6);
      w.cyl(GEAR.gold, 1.7, 0.8, 2.2, 0, 3.4, 0, 8);
      w.cyl(trim, 1.78, 1.78, 0.4, 0, 4.2, 0, 8);
      w.glowBox("#6dff9e", 2.2, 0.2, 2.2, 0, 4.55, 0);
      // What it brims with bubbles up off it (see makeMotes).
      b.emits("#6dff9e", [0, 4.8, 0]);
      return { arm: -0.9 };
    }
  }
  return {};
}
