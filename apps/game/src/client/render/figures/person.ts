// A person: a hero, townsperson or humanoid enemy, dressed from their look and outfit.

import * as THREE from "three";
import { GARB_PREFIX, RARITY_COLOR, WEAPONS, type Outfit, type Slot, wearsLanternHelm } from "@heylets/world";
import type { Look } from "../looks";
import { BIPED_GET_UP } from "./acts";
import { lowCape, lowDiverPlate, lowGreatcoat, lowHauberk, mailCourses } from "./armor";
import { strut } from "./beastKit";
import { KNEE, biped } from "./biped";
import { TOP_OVER, blockyBoots, blockyKilt, blockyLegs, blockyTop, blockyTopArm } from "./blocky";
import { lowBoots } from "./boots";
import { hang } from "./braids";
import { chestRings, onChest } from "./chest";
import { stooped } from "./giants";
import { drawHat, drawHead, drawHood, drawShield, drawTorch, spike } from "./draw";
import { Pt } from "./geometry";
import { lowHead, ringAt } from "./head";
import { HOODS, WORN_HATS, blockyHat, isHood, lowHat, lowLanternHelm, lowWornHelmet } from "./headwear";
import { drawHeld } from "./held";
import { OFF_HAND_CARRY, STOCK_ICON } from "./hold";
import { inkPart, tattooPart } from "./ink";
import { lowAmulet, lowRing } from "./jewellery";
import { lowLegArmor } from "./legwear";
import { lowBareFoot, lowBareLeg, lowHand, lowHook, lowLeg, lowPegLeg, lowShoe } from "./limbs";
import { BIG_HEAD } from "./measures";
import { DIVE_BRASS, DIVE_IRON, GEAR, GHOST_SHADE, HALF_PI, tone } from "./palette";
import { Part } from "./part";
import { LIGHT } from "./poses";
import { Rig } from "./rig";
import { FOLD_OVERLAP, SKIRT_EASE, SKIRT_PIVOT, coatHem, hipSkirts, lowApronSkirt, lowGhostCape, lowKilt, tatters } from "./skirts";
import { apply } from "./sling";
import { TIER, chosen, extraParts, figureKind, lowPoly, m, rodInHand, setTier, skirts } from "./state";
import { LONG_TOPS, TOP_CLOTH, lowTop, lowTopArm } from "./tops";
import { SLEEVE, around, coatPanel, lowBareArm, lowMantle, lowRolledSleeve, lowSleeve, lowTorso, lowUndershirt, thighReach } from "./torso";

/**
 * A person: a class in its own clothes, a townsperson, or an enemy. With an
 * `outfit`, a hero wearing what they have equipped: helmet or hood on the
 * head (the class's own hat shows until one is worn), armor on the chest,
 * arms and legs, boots, a ring and an amulet, the weapon in the right hand
 * and a shield on the left arm.
 */
export function person(top: THREE.Group, look: Look, outfit: Outfit | undefined, asleep: boolean): Rig {
  const parts: Part[] = [];
  const b = biped(top, parts);
  const trim = (slot: Slot) => RARITY_COLOR[outfit![slot]!.rarity];
  const { torso, head, armL, armR } = b;
  // Starting clothes are items like any other (garb, gear/garb.ts): worn, they are the class's own look; taken off
  // a hero who chose how they look, what is under them shows. Anything else in a slot is armor.
  const garb = (slot: Slot) => !!outfit?.[slot]?.ref.startsWith(GARB_PREFIX);
  const bare = (slot: Slot) => !!chosen && !outfit?.[slot];
  const armor = (slot: Slot) => (garb(slot) ? undefined : outfit?.[slot]);

  // Legs and feet.
  const legs = armor("legs");
  const boots = armor("boots");
  const sides = [
    [b.legR, b.thighR, b.shinR, b.footR],
    [b.legL, b.thighL, b.shinL, b.footL],
  ] as const;
  // Under the hem of whatever is worn on the body.
  setTier(TIER.legs);
  for (const [leg, thigh, shin, foot] of sides) {
    // A peg in place of this shin and foot (see LEGS): the thigh dressed as ever, and nothing worn below the knee.
    const peg = lowPoly && m.peg !== 0 && thigh === (m.peg < 0 ? b.thighR : b.thighL);
    if (peg) lowPegLeg(shin);
    const below = peg ? null : shin;
    if (lowPoly && !legs) {
      if (bare("legs")) {
        lowBareLeg(thigh, below, look.skin);
        if (chosen?.ink) {
          const right = thigh === b.thighR;
          inkPart(thigh, right ? "thighR" : "thighL", chosen.ink);
          if (below) inkPart(below, right ? "shinR" : "shinL", chosen.ink);
        }
      }
      else lowLeg(thigh, below, look.legs);
    }
    else if (lowPoly && legs) lowLegArmor(thigh, below, legs.ref, trim("legs"), thigh === b.thighR ? -1 : 1, look.skin);
    else if (legs && blockyLegs(leg, thigh, shin, legs.ref, trim("legs"), look.skin, thigh === b.thighR ? -1 : 1)) {
      // Drawn by its ref (see blockyLegs).
    } else if (legs?.ref === "trousers") {
      // Sailcloth: pale, loose, tied at the shin.
      const cloth = "#d8cfb4";
      leg.box(cloth, 3, 4.4, 3.1, 0, -2.2, 0);
      leg.box(tone(cloth, -0.1), 1, 1.2, 0.3, 0.4, -2.4, 1.6);
      leg.box(trim("legs"), 3.15, 0.6, 3.25, 0, -3.9, 0);
      leg.box(look.legs, 2.2, 0.8, 2.4, 0, -4.4, 0);
    } else if (legs) {
      // Greaves: plate over the thigh, the knee and the shin.
      leg.box(GEAR.iron, 2.6, 5, 2.8, 0, -2.5, 0);
      leg.box(GEAR.steel, 2.8, 1.3, 0.7, 0, -1.9, 1.3);
      leg.box(GEAR.steel, 2.2, 1.7, 0.5, 0, -3.6, 1.35);
      leg.box(trim("legs"), 2.8, 0.6, 3, 0, -0.5, 0);
    } else {
      leg.box(look.legs, 2.4, 5, 2.6, 0, -2.5, 0);
    }
    if (peg) continue;
    if (lowPoly && !boots) {
      if (bare("boots")) lowBareFoot(foot, look.skin);
      else if (look.boots) lowBoots(foot, shin, "sea", look.boots, look.skin, legs?.ref ?? "");
      else lowShoe(foot, GEAR.dark);
    }
    else if (lowPoly && boots) lowBoots(foot, shin, boots.ref, trim("boots"), look.skin, legs?.ref ?? "");
    else if (boots && blockyBoots(leg, shin, boots.ref, trim("boots"), look.skin, legs?.ref ?? "")) {
      // Drawn by its ref (see blockyBoots).
    } else if (boots?.ref === "treads") {
      // Short and iron-shod.
      leg.box("#5a4632", 2.9, 1.8, 3.2, 0, -4, 0.1);
      leg.box("#5a4632", 2.9, 1.1, 1.3, 0, -4.35, 2);
      leg.box(GEAR.iron, 3.1, 0.7, 4.7, 0, -4.8, 0.6);
      leg.box(trim("boots"), 3, 0.5, 3.3, 0, -3.1, 0.1);
    } else if (boots) {
      // Tall sea boots, turned down at the top.
      leg.box(GEAR.leather, 2.9, 2.7, 3.2, 0, -3.6, 0.1);
      leg.box(GEAR.leather, 2.9, 1.2, 1.3, 0, -4.35, 2);
      leg.box(tone(GEAR.leather, 0.08), 3.2, 0.8, 3.5, 0, -2.2, 0.1);
      leg.box(trim("boots"), 3.25, 0.4, 3.55, 0, -2.8, 0.1);
      leg.box(GEAR.dark, 3, 0.4, 4.5, 0, -4.95, 0.6);
    } else {
      leg.box(GEAR.dark, 2.6, 1.2, 3.5, 0, -4.4, 0.4);
    }
  }

  setTier(TIER.body);
  // The Kilt hangs from the hips over the tops of the legs, with its sporran on the front.
  if (legs?.ref === "kilt") {
    if (lowPoly) lowKilt(b, torso, trim("legs"));
    else blockyKilt(torso, trim("legs"));
  }

  // Chest, belt and coat-tails.
  const body = armor("body");
  const undressed = bare("body");
  const greatcoat = body?.ref === "greatcoat";
  const oilskin = "#b1933c";
  const ghostsail = body?.ref === "ghostsail";
  // A coat to below the knee, its skirts hung from the hips (see the skirts below).
  const longTop = body ? LONG_TOPS[body.ref] : undefined;
  const longCoat = !!longTop;
  const cloth = greatcoat ? oilskin : body ? (TOP_CLOTH[body.ref] ?? GEAR.iron) : look.body;
  let front = 1.95;
  if (!lowPoly) torso.box(look.skin, 2.6, 0.8, 2.6, 0, 6.1, 0);
  // The torso is as stout as chosen (box armor is as broad as the shoulders it sits on).
  torso.skin.scale.set(lowPoly ? m.girth : m.shoulders, 1, m.girth);
  if (lowPoly && !greatcoat && !body) {
    if (undressed) lowUndershirt(torso, look.skin, m.shoulders / m.girth);
    else lowTorso(torso, look, m.shoulders / m.girth);
  } else if (lowPoly && greatcoat) {
    front = lowGreatcoat(torso, look.skin, oilskin, m.shoulders / m.girth, trim("body"));
  } else if (lowPoly && body?.ref === "diving_plate") {
    front = lowDiverPlate(torso, look.skin, m.shoulders / m.girth, trim("body"));
  } else if (lowPoly && body && body.ref in TOP_CLOTH) {
    front = lowTop(torso, body.ref, look.skin, m.shoulders / m.girth, trim("body")) ?? front;
  } else if (lowPoly && body) {
    front = lowHauberk(torso, look.skin, m.shoulders / m.girth, trim("body"));
  } else if (greatcoat) {
    torso.box(oilskin, 7.2, 6, 4, 0, 3, 0);
    torso.box(tone(oilskin, -0.1), 7.5, 1.2, 4.5, 0, 5.6, -0.2);
    for (const s of [-1, 1]) torso.box(tone(oilskin, 0.08), 1.3, 3.2, 0.3, s * 1.3, 3.9, 2.1);
    for (const y of [1.9, 3.1, 4.3]) torso.box(GEAR.gold, 0.6, 0.6, 0.3, 0, y, 2.15);
    torso.box(GEAR.dark, 7.4, 0.9, 4.2, 0, 1, 0);
    torso.box(trim("body"), 1.2, 1.1, 0.4, 0, 1, 2.2);
    front = 2.2;
  } else if (body && body.ref in TOP_CLOTH) {
    front = blockyTop(torso, body.ref, trim("body")) ?? front;
  } else if (body) {
    // A hauberk: mail, with a breastplate over it and a gold belt.
    torso.box(GEAR.iron, 7, 6, 3.8, 0, 3, 0);
    torso.box(GEAR.steel, 5.6, 3.4, 0.6, 0, 4, 1.9);
    torso.box(GEAR.steel, 5.6, 3.4, 0.5, 0, 4, -1.9);
    torso.box(trim("body"), 1.4, 1.4, 0.5, 0, 4.2, 2.3);
    torso.box(tone(GEAR.iron, -0.1), 7.3, 1.4, 4.1, 0, 0.1, 0);
    torso.box(GEAR.gold, 7.4, 0.9, 4.2, 0, 1.3, 0);
    front = 2.3;
  } else {
    torso.box(look.body, 7, 6, 3.8, 0, 3, 0);
    torso.box(tone(look.body, 0.07), 1, 3.6, 0.2, 0, 3.9, 1.95);
    torso.box(tone(look.body, -0.07), 7.2, 1, 4, 0, 0.3, 0);
    torso.box(look.accent, 7.3, 1, 4.1, 0, 1.3, 0);
    torso.box(GEAR.gold, 1.2, 1, 0.3, 0, 1.3, 2.15);
  }
  if (longCoat || (look.coat && !body && !undressed)) {
    // A long coat, open at the front, down over the legs (the Ghostsail Cloak's edged in shade, ragged at the hem).
    const edgeColor = longTop ? (longTop.edge === "trim" ? trim("body") : longTop.edge) : look.coatTrim ?? look.accent;
    const open = longTop?.open ?? 0.42;
    if (lowPoly) {
      // Each side's skirt hangs from the hip on a joint of its own and turns with the leg on that side (see
      // skirts), so the legs stride under the coat instead of through it: hinged level with the hip joints, so
      // skirt and leg turn about the same line, and standing a little off the leg. It is the torso's girth, as the
      // torso's own cloth is.
      for (const s of [-1, 1]) {
        const skirt = new Part(torso.joint, 0, SKIRT_PIVOT, 0);
        skirt.skin.position.y = -SKIRT_PIVOT;
        skirt.skin.scale.set(m.girth, 1, m.girth);
        const coatCloth = longCoat ? cloth : look.coatColor ?? cloth;
        const thigh = (s > 0 ? b.thighL : b.thighR).joint;
        // Folded at the knee: the upper skirt turns with the thigh, and below the knee a second piece, hinged
        // there, bends with the shin, so the hem follows the lower leg as it kicks back.
        // The two overlap round the knee, the lower just inside the upper, so a bend slides one under the other
        // instead of opening a gap between them.
        const knee = KNEE * m.legs;
        coatPanel(skirt, coatCloth, s, open, Math.PI + 0.05, SKIRT_EASE, [1.4, knee - FOLD_OVERLAP]);
        coatPanel(skirt, edgeColor, s, open - 0.04, open + 0.1, SKIRT_EASE + 0.06, [1.4, knee - FOLD_OVERLAP]);
        // A flap pocket on each skirt, at the hip (the greatcoat's).
        if (longTop?.pocket) coatPanel(skirt, tone(coatCloth, -0.1), s, 0.8, 1.3, SKIRT_EASE + 0.1, [0, -0.5]);
        const fold = new Part(skirt.joint, 0, knee - SKIRT_PIVOT, 0);
        fold.skin.position.y = -knee;
        fold.skin.scale.set(m.girth, 1, m.girth);
        coatPanel(fold, coatCloth, s, open, Math.PI + 0.05, SKIRT_EASE - 0.14, [knee + FOLD_OVERLAP, coatHem()]);
        coatPanel(fold, edgeColor, s, open - 0.04, open + 0.1, SKIRT_EASE - 0.08, [knee + FOLD_OVERLAP, coatHem()]);
        if (ghostsail) tatters(fold, coatCloth, s, open, Math.PI + 0.05, SKIRT_EASE - 0.14, 9);
        extraParts.push(skirt, fold);
        skirts.push({ joint: skirt.joint, thigh, fold: fold.joint, shin: (s > 0 ? b.shinL : b.shinR).joint });
      }
    } else {
      for (const s of [-1, 1]) {
        torso.box(longCoat ? cloth : look.coatColor ?? cloth, 2.7, 4.6, 4.3, s * 2.4, -2, 0);
        torso.box(edgeColor, 0.5, 4.6, 0.4, s * 1.25, -2, 2.05);
        // Tatters below the hem.
        if (ghostsail) for (const [x, z, h] of [[1.6, 1.6, 1.2], [3.2, 1.2, 0.8], [3.6, -0.6, 1.3], [2.4, -1.9, 1]] as const) torso.box(GHOST_SHADE, 0.7, h, 0.4, s * x, -4.3 - h / 2, z);
      }
      torso.box(longCoat ? cloth : look.coatColor ?? cloth, 7.3, 4.6, 1, 0, -2, -1.7);
    }
  }
  // The Stoker's Apron's skirt, hung from the hips so the legs stride under it.
  if (lowPoly && body?.ref === "stoker_apron") hipSkirts(b, lowApronSkirt);
  if (look.apron && !body && !undressed) {
    // An apron over the clothes: a bib on the chest with a strap over each shoulder, a darker tape round the
    // waist, and a skirt hanging a little clear of the thighs to the knees, a pocket on it.
    const apron = look.apron;
    torso.box(apron, 4.2, 3.4, 0.4, 0, 3.7, 2.08);
    for (const s of [-1, 1]) torso.box(tone(apron, -0.1), 0.5, 1.8, 0.3, s * 1.55, 5.75, 1.72, [-0.6, 0, -s * 0.12]);
    torso.box(tone(apron, -0.14), 5.8, 0.6, 0.45, 0, 1.75, 2.14);
    torso.box(apron, 5.6, 5.2, 0.4, 0, -0.9, 2.45, [-0.07, 0, 0]);
    torso.box(tone(apron, -0.08), 2.4, 1.4, 0.3, 0, -0.5, 2.52, [-0.07, 0, 0]);
  }
  if (look.corselet && !body && !undressed) {
    // A diver's brass corselet: a plate over the shoulders and the top of the chest and back, up to a collar
    // the helmet seats on, with a ring of bolts round it.
    const c = look.corselet;
    if (lowPoly) {
      const rings = chestRings(m.shoulders / m.girth);
      torso.loft(c, [around(rings, 3.9, 0.12, 0.02), around(rings, 4.8, 0.28, 0.02), around(rings, 5.7, 0.3, 0), [6.45, 2.1, 1.85, 0], [6.9, 1.75, 1.6, 0]]);
      torso.loft(tone(c, -0.2), [around(rings, 3.75, 0.16, 0.02), around(rings, 4.05, 0.16, 0.02)]);
      const at = ringAt(rings, 4.85);
      for (let i = 0; i < 10; i++) {
        const a = ((i + 0.5) / 10) * Math.PI * 2;
        torso.ball(tone(c, 0.12), 0.24, Math.sin(a) * (at.rx + 0.38), 4.85, Math.cos(a) * (at.rz + 0.38) + at.dz, 0);
      }
    } else {
      torso.box(c, 7.8, 1.8, 4.6, 0, 5.3, 0);
      torso.box(tone(c, -0.2), 7.9, 0.4, 4.7, 0, 4.4, 0);
    }
  }
  if (lowPoly && !body && !undressed) {
    const rings = chestRings(m.shoulders / m.girth);
    if (look.coat) {
      // The coat's front edges, trimmed, carried up from the skirts over the chest to the collar: the same line as
      // the skirts' edge, so it reads as one coat from the hem to the neck.
      const trimEdge = look.coatTrim ?? look.accent;
      for (const s of [-1, 1]) {
        const line = [1.3, 2.4, 3.5, 4.5, 5.3, 5.95].map((y, i, ys): Pt => {
          const r = ringAt(rings, y);
          // It turns out a little toward the shoulder at the top, a lapel opening round the neck.
          const a = 0.47 + 0.25 * Math.max(0, (i - (ys.length - 3)) / 2);
          return [s * Math.sin(a) * (r.rx + 0.16), y, Math.cos(a) * (r.rz + 0.16) + r.dz];
        });
        for (let i = 0; i + 1 < line.length; i++) strut(torso, trimEdge, line[i], line[i + 1], 0.17);
      }
    }
    if (look.coat && look.coatColor) {
      // The coat over the chest, all round the back and up over the shoulders to a collar at the neck, open down
      // the front where the shirt shows.
      for (const s of [-1, 1]) {
        const pts: Pt[] = [];
        for (const y of [0.4, 2.4, 4.4, 5.3, 5.9, 6.3]) {
          const r = ringAt(rings, y);
          for (const deg of [s * 28, s * 60, s * 95, s * 130, s * 160, s * 180]) {
            const a = (deg / 180) * Math.PI;
            pts.push([Math.sin(a) * (r.rx + 0.14), y, Math.cos(a) * (r.rz + 0.14) + r.dz]);
          }
        }
        torso.shape(look.coatColor, pts);
      }
    }
    if (look.vines) {
      // Kelp growing up round the torso: three vines from the waist, each winding half round the body as it climbs
      // to the shoulders, a little wavy, thinning toward the top, with a frond off it here and there.
      const out = (a: number, y: number, by: number): Pt => {
        const r = ringAt(rings, y);
        return [Math.sin(a) * (r.rx + by), y, Math.cos(a) * (r.rz + by) + r.dz];
      };
      for (let v = 0; v < 3; v++) {
        const start = (v / 3) * Math.PI * 2 + 0.4;
        const pts: Pt[] = [];
        for (let i = 0; i <= 8; i++) {
          const t = i / 8;
          const y = 0.6 + t * 5.2;
          pts.push(out(start + t * Math.PI * (v % 2 ? -1 : 1) + 0.18 * Math.sin(t * 9 + v), y, 0.14));
        }
        for (let i = 0; i + 1 < pts.length; i++) strut(torso, i % 2 ? tone(look.vines, -0.08) : look.vines, pts[i], pts[i + 1], 0.26 - i * 0.014, 0.25 - i * 0.014);
        // Fronds: long, flat blades sprouting off the vine, lying along the body.
        for (const i of [2, 4, 6]) {
          const a = start + (i / 8) * Math.PI * (v % 2 ? -1 : 1) + (i % 4 ? 0.28 : -0.28);
          torso.ball(tone(look.vines, 0.12), 0.32, ...out(a, 0.6 + (i / 8) * 5.2 + 0.35, 0.2), 0, [0.7, 1.7, 0.35]);
        }
      }
    }
    if (look.stripes) {
      // Bands round the chest, like a lighthouse's.
      for (const [y0, y1] of [[1.9, 2.7], [3.5, 4.3]]) torso.loft(look.stripes, [around(rings, y0, 0.07), around(rings, y1, 0.08)]);
    }
    if (look.vest) {
      // A vest over the shirt, open down the front: the shirt shows in a strip between its fronts.
      torso.loft(look.vest, [around(rings, 0.7, 0.1), around(rings, 3.6, 0.12), around(rings, 5.45, 0.12), around(rings, 5.95, 0.08)]);
      const f = (y: number) => onChest(rings, 0, y, 0.16).at;
      torso.shape(look.body, [[-0.55, 5.6, f(5.6)[2] - 0.3], [0.55, 5.6, f(5.6)[2] - 0.3], [-0.45, 0.8, f(0.8)[2] - 0.2], [0.45, 0.8, f(0.8)[2] - 0.2], [-0.5, 5.6, f(5.6)[2]], [0.5, 5.6, f(5.6)[2]], [-0.4, 0.8, f(0.8)[2]], [0.4, 0.8, f(0.8)[2]]]);
      for (const y of [2.2, 3.3]) for (const s of [-1, 1]) torso.ball(GEAR.gold, 0.16, ...onChest(rings, s * 0.75, y, 0.18).at, 0);
    }
    if (look.straps) {
      // A strap from the right shoulder across the chest to the left hip, buckled; a belt with a pouch on each hip.
      const pts = [0, 0.25, 0.5, 0.75, 1].map((t) => onChest(rings, -2.2 + 4.2 * t, 5.2 - 4 * t, 0.16).at);
      for (let i = 0; i + 1 < pts.length; i++) strut(torso, look.straps, pts[i], pts[i + 1], 0.24);
      torso.box(GEAR.iron, 0.6, 0.6, 0.2, ...onChest(rings, -0.1, 3.2, 0.32).at);
      torso.loft(look.straps, [around(rings, 0.25, 0.14, 0.02), around(rings, 0.75, 0.14, 0.02)]);
      torso.box(GEAR.iron, 0.75, 0.6, 0.25, ...onChest(rings, 0, 0.5, 0.2).at);
      for (const s of [-1, 1]) {
        const p = onChest(rings, s * 0.85 * ringAt(rings, 0).rx, -0.1, 0.3);
        torso.box(tone(look.straps, -0.08), 1, 1.1, 0.6, ...p.at, [0, p.yaw, 0]);
      }
    }
    if (look.teeth) {
      // Teeth strung round the throat, pointing down, with a stone at the middle.
      for (let i = 0; i < 9; i++) {
        const x = -1.7 + (3.4 * i) / 8;
        const y = 5.55 - 0.35 * Math.cos((x / 1.7) * HALF_PI);
        // Over a hood's mantle, where there is one, and low enough to clear its tie.
        const p = onChest(rings, x, y - (look.hat === "hood" ? 0.9 : 0), look.hat === "hood" ? 1.05 : 0.12);
        torso.cone(GEAR.bone, 0.18, 0.7, p.at[0], p.at[1] - 0.35, p.at[2], 6, [Math.PI, p.yaw, 0]);
      }
      torso.glowBall(look.teeth, 0.3, ...onChest(rings, 0, look.hat === "hood" ? 4.2 : 5.1, look.hat === "hood" ? 1.15 : 0.22).at);
    }
  }
  if (look.mask && lowPoly && !body && !undressed) {
    // The scarf's end, hanging from the throat down the chest.
    const rings = chestRings(m.shoulders / m.girth);
    const p = onChest(rings, 0.4, 5.6, 0.12);
    const q = onChest(rings, 0.7, 3.4, 0.12);
    torso.shape(look.mask, [[p.at[0] - 0.7, 6.1, p.at[2]], [p.at[0] + 0.7, 6.1, p.at[2]], [q.at[0] - 0.45, 3.4, q.at[2]], [q.at[0] + 0.5, 3.1, q.at[2]], [p.at[0], 6, p.at[2] - 0.2], [q.at[0], 3.3, q.at[2] - 0.2]]);
  }
  if (look.sash && !body && !undressed) {
    // A sash wound tight round the waist over the belt, knotted on the left hip, its two ends hanging to the
    // thigh and swinging as the figure moves (see swingBraids).
    const sash = look.sash;
    if (lowPoly) {
      const rings = chestRings(m.shoulders / m.girth);
      torso.loft(sash, [around(rings, 0.45, 0.13, 0.02), around(rings, 1.15, 0.15, 0.03), around(rings, 1.95, 0.13, 0.05)]);
      // The fold where it is wound round a second time.
      torso.loft(tone(sash, -0.16), [around(rings, 1.08, 0.17, 0.03), around(rings, 1.24, 0.17, 0.03)]);
      const knot = onChest(rings, 0.78 * ringAt(rings, 1.1).rx, 1.1, 0.35);
      torso.ball(tone(sash, -0.06), 0.8, ...knot.at, 0, [1.1, 0.85, 0.7]);
      // The ends hang from under the knot, a little proud of the hip, turned to lie along it.
      for (const [n, len, lean] of [[0, 2.4, 0.1], [1, 1.8, -0.12]] as const) {
        const root = new Part(torso.joint, knot.at[0] * m.girth + (n ? -0.2 : 0.15), knot.at[1] - 0.3, knot.at[2] * m.girth + 0.15 + n * 0.15);
        root.skin.rotation.set(0, knot.yaw, lean);
        root.loft(sash, [[0.35, 0.55, 0.14, 0], [-len * 0.35, 0.68, 0.15, 0.14], [-len * 0.7, 0.74, 0.15, -0.06], [-len - 0.1, 0.78, 0.15, 0.1]], 6);
        const end = new Part(root.joint, Math.sin(lean) * len, -len, 0);
        end.skin.rotation.set(0, knot.yaw, -lean * 0.5);
        const tail = len * 0.85;
        end.loft(tone(sash, -0.05), [[0.15, 0.78, 0.15, 0.1], [-tail * 0.4, 0.84, 0.15, -0.14], [-tail * 0.8, 0.88, 0.14, 0.12], [-tail, 0.84, 0.13, 0]], 6);
        // A fringe of gold thread at the end.
        end.loft(GEAR.gold, [[-tail - 0.05, 0.85, 0.13], [-tail - 0.4, 0.78, 0.1]], 6);
        // The body it hangs over: a long coat's skirts (flaring over the hips and out to the shin), or the hips
        // and tops of the thighs; a little thicker than the cloth so the sash lies on it.
        const hip = m.hips;
        const g = m.girth;
        const section = (y: number): [number, number, number] => {
          if (look.coat) {
            const t = Math.min(1, Math.max(0, (1.4 - y) / 6));
            return [(2.85 * (1 + hip) * 0.5 + (Math.max(3.5 * hip, thighReach(0.2) + 0.25) - 2.85 * (1 + hip) * 0.5) * t) * g + 0.25, (2 + 0.7 * t) * g + 0.25, 0.05 * (1 - t) - 0.2 * t];
          }
          return [Math.max(2.85 * hip, thighReach(y)) * g + 0.2, (1.95 + (hip - 1) * 0.6) * g + 0.2, 0];
        };
        hang(root, end, 1.5 + n * 2, 0, b.thighL.joint, { at: [root.joint.position.x, root.joint.position.y, root.joint.position.z], lengths: [len, tail], section });
      }
    } else {
      torso.box(sash, 7.4, 1.5, 4.15, 0, 1.1, 0);
      torso.ball(tone(sash, -0.1), 0.85, 3.2, 1, 1.4, 1, [1, 1, 0.8]);
      for (const [k, x] of [[0, 3.4], [1, 3.9]] as const) {
        for (let i = 0; i < 3 - k; i++) torso.box(i % 2 ? tone(sash, -0.07) : sash, 1.1, 1.4, 0.35, x + Math.sin(i + k) * 0.3, 0.1 - i * 1.2, 1.4 + k * 0.3);
      }
    }
  }
  const amulet = outfit?.amulet;
  // Low-poly, it lies over whatever is worn (a hauberk's plates, a greatcoat's buttons, a tunic's placket), and
  // is drawn once the head is, in case a long beard is in its way.
  const amuletOver = longCoat ? 0.45 : body ? (TOP_OVER[body.ref] ?? 0.36) : undressed ? 0.04 : 0.14;
  if (amulet && !lowPoly) {
    torso.box(GEAR.gold, 3.4, 0.4, 0.3, 0, 5.3, front + 0.1);
    if (amulet.ref === "lighthouse_key") {
      // A key on its cord.
      torso.box(GEAR.gold, 0.5, 1.9, 0.3, 0, 4.2, front + 0.15);
      torso.box(GEAR.gold, 1, 0.4, 0.3, 0.4, 3.5, front + 0.15);
      torso.box(trim("amulet"), 1.1, 0.9, 0.35, 0, 5, front + 0.2);
    } else if (amulet.ref === "badge") {
      // A badge pinned over the heart.
      torso.box(trim("amulet"), 1.5, 1.5, 0.35, 1.8, 4.3, front + 0.15, [0, 0, Math.PI / 4]);
      torso.box(GEAR.gold, 0.7, 0.7, 0.4, 1.8, 4.3, front + 0.25);
    } else {
      torso.box(trim("amulet"), 1.1, 1.1, 0.4, 0, 4.5, front + 0.2);
    }
  }

  // Arms and hands.
  // A hero with ink on either arm wears the tunic with both sleeves rolled up.
  const inkedArms = !!chosen?.ink && (["armR.f", "armR.b", "armL.f", "armL.b"] as const).some((side) => !!chosen?.ink?.[side]);
  const helmet = armor("helmet");
  // A hood, worn or the class's own: its mantle covers the shoulders (see lowMantle).
  // A lantern helm on the head (the Lantern Helm on anyone, or any starter hat on a Paladin: wearsLanternHelm, the
  // same rule that lights the dark round them) is drawn as one, and is no hood.
  const lantern = !!outfit?.helmet && wearsLanternHelm(figureKind, outfit);
  const hood = helmet ? isHood(helmet) : !bare("helmet") && !lantern && look.hat === "hood";
  for (const [arm, s] of [[armR, -1], [armL, 1]] as const) {
    if (lowPoly) {
      // An iron hook in place of this hand (see ARMS), or the hand.
      if (m.hook === s) lowHook(arm);
      else lowHand(arm, look.skin, s);
      if (!greatcoat && !body) {
        const region = s < 0 ? "armR" : "armL";
        if (undressed || look.sleeveless) {
          // Bare arms: undressed, or a shirt with no sleeves.
          lowBareArm(arm, look.skin);
          if (chosen?.ink) inkPart(arm, region, chosen.ink);
          else if (look.tattoos) tattooPart(arm, region, look.tattoos);
        } else if (inkedArms) {
          // Sleeves rolled up, to show off the ink on the forearms.
          lowRolledSleeve(arm, look.skin, cloth);
          inkPart(arm, region, chosen!.ink!);
        } else lowSleeve(arm, look.coat && look.coatColor ? look.coatColor : cloth, look.accent);
        if (look.shell && !undressed) {
          // A scallop shell on the outside of each shoulder: a ribbed fan, its hinge low, opening upward.
          const x = s * 1.45;
          const rim = (k: number, a: number, out: number): Pt => [x + s * out, 1.9 * k * Math.cos(a), 1.9 * k * Math.sin(a)];
          const fan: Pt[] = [[x, -0.2, 0], [x + s * 0.25, -0.2, 0]];
          for (let i = 0; i <= 8; i++) {
            const a = -1.15 + (2.3 * i) / 8;
            fan.push(rim(1, a, 0), rim(1, a, 0.3));
          }
          arm.shape(look.shell, fan);
          for (let i = 0; i <= 6; i++) {
            const a = -1 + (2 * i) / 6;
            strut(arm, tone(look.shell, -0.18), [x + s * 0.32, -0.1, 0], rim(0.97, a, 0.34), 0.07, 0.09);
          }
          arm.ball(tone(look.shell, -0.2), 0.3, x + s * 0.2, -0.2, 0, 0);
        }
        if (look.epaulettes && !undressed) {
          // A gold pad over the shoulder, fringed all along its edge.
          arm.box(look.epaulettes, 2.3, 0.4, 2.5, s * 0.35, 1.35, 0);
          for (let i = 0; i < 6; i++) arm.box(tone(look.epaulettes, -0.08), 0.16, 0.85, 0.16, s * 1.45, 0.85, -1 + (2 * i) / 5);
          for (let i = 0; i < 3; i++) arm.box(tone(look.epaulettes, -0.08), 0.16, 0.85, 0.16, s * (1.0 - i * 0.45), 0.85, 1.2);
        }
        if (look.spikes && !undressed) {
          // Spiked pauldrons: a big domed plate over the shoulder with a fan of spikes standing off the top and outside, and
          // short ones along the gauntlet's back.
          arm.ball(tone(cloth, 0.05), 1.55, s * 0.35, 0.85, 0, 1, [1.15, 0.7, 1.1]);
          for (const [dx, dy, dz, len] of [[0.55, 1, 0, 1.9], [1, 0.55, 0.2, 1.6], [0.2, 1, 0.7, 1.4], [0.2, 1, -0.7, 1.4], [1, 0.4, -0.5, 1.2]] as const) {
            spike(arm, look.spikes, [s * (0.35 + dx * 0.9), 0.85 + dy * 0.45, dz * 0.9], [s * dx, dy, dz], len, 0.3);
          }
          for (const z of [-0.45, 0.45]) spike(arm, look.spikes, [0, -3.5, z], [s * 0.35, -0.2, z * 1.4], 0.9, 0.2);
        }
        if (look.barnacles && !undressed) {
          // Barnacles crusted over the top of the shoulder, and a sprig of red coral among them.
          for (const [x, z, r] of [[0.35, 0.3, 0.34], [0.75, -0.25, 0.28], [0.1, -0.45, 0.24], [0.95, 0.45, 0.22], [-0.2, 0.55, 0.2]] as const) {
            arm.ball(r > 0.25 ? "#cfc6b0" : "#b3ab95", r, s * x, 1.25, z, 0, [1, 0.75, 1]);
          }
          strut(arm, "#c4604f", [s * 0.45, 1.3, 0.1], [s * 0.6, 2.2, 0.25], 0.12, 0.07);
          strut(arm, "#c4604f", [s * 0.52, 1.75, 0.16], [s * 0.95, 2.15, 0], 0.08, 0.05);
        }
        continue;
      }
      if (greatcoat) {
        // Oilskin sleeves, cuffed in the coat's trim.
        lowSleeve(arm, oilskin, trim("body"));
      } else {
        if (body && body.ref in TOP_CLOTH) {
          lowTopArm(arm, body.ref, s, trim("body"), hood);
          continue;
        }
        if (body?.ref === "diving_plate") {
          // Riveted iron sleeves, a big round pauldron rimmed in brass with a boss of the trim, and an iron
          // vambrace banded in brass.
          lowSleeve(arm, tone(DIVE_IRON, -0.08), DIVE_BRASS);
          if (!hood) {
            arm.ball(DIVE_IRON, 1.75, s * 0.3, 0.35, 0, 1, [1.05, 0.78, 1.12]);
            arm.loft(DIVE_BRASS, [[-0.55, 1.72, 1.72], [-0.2, 1.72, 1.72]], 10, s * 0.25);
            arm.ball(trim("body"), 0.4, s * 1.65, 0.75, 0, 0);
          }
          arm.loft(DIVE_IRON, [[-3.75, 1.18, 1.18], [-2.55, 1.24, 1.24]], 8);
          arm.loft(DIVE_BRASS, [[-2.75, 1.3, 1.3], [-2.5, 1.3, 1.3]], 8);
          continue;
        }
        // Mail sleeves in courses of rings, a steel pauldron over the shoulder edged in the trim (under a hood's
        // mantle, none), and a steel vambrace.
        lowSleeve(arm, GEAR.iron, GEAR.steel);
        mailCourses(arm, SLEEVE, -1.1, -2.7, 0.03, 0.5, 6);
        if (!hood) {
          arm.ball(GEAR.steel, 1.55, s * 0.25, 0.35, 0, 0, [1.05, 0.72, 1.15]);
          arm.loft(trim("body"), [[-0.75, 1.5, 1.5], [-0.45, 1.5, 1.5]], 8, s * 0.2);
        }
        arm.loft(GEAR.steel, [[-3.75, 1.12, 1.12], [-2.75, 1.18, 1.18]], 8);
      }
      continue;
    } else {
      arm.box(cloth, 2, 4.6, 2.4, 0, -2.1, 0);
      arm.box(look.skin, 1.8, 1.5, 2, 0, -5, 0);
    }
    if (greatcoat) {
      arm.box(trim("body"), 2.3, 0.8, 2.7, 0, -3.9, 0);
      arm.box(tone(oilskin, -0.1), 2.6, 1, 3, s * 0.1, 0.1, 0);
    } else if (body && blockyTopArm(arm, body.ref, s, trim("body"))) {
      // Drawn by its ref (see blockyTopArm).
    } else if (body) {
      arm.box(GEAR.steel, 2.9, 1.5, 3.3, s * 0.2, 0.2, 0);
      arm.box(trim("body"), 3, 0.4, 3.4, s * 0.2, -0.7, 0);
      arm.box(GEAR.steel, 2.3, 1.5, 2.7, 0, -3.5, 0);
    } else {
      arm.box(look.accent, 2.2, 0.7, 2.6, 0, -4, 0);
    }
  }
  const ring = outfit?.ring;
  if (ring && lowPoly) {
    lowRing(armR, armL, ring.ref, trim("ring"), m.hook);
  } else if (ring?.ref === "bands") {
    for (const arm of [armR, armL]) arm.box(trim("ring"), 2.4, 0.6, 2.8, 0, -4.2, 0);
  } else if (ring) {
    armR.box(GEAR.gold, 2, 0.4, 2.2, 0, -5.1, 0);
    armR.box(trim("ring"), 0.7, 0.7, 0.5, 0, -5.1, 1.2);
  }

  // Head.
  if (lowPoly) {
    head.joint.scale.setScalar(BIG_HEAD * m.head);
    // Something on the head: worn headgear, or the class's own hat on a figure that has no choice in it.
    // (The starting hat is the class's own, so it covers the hair only if the class has one.)
    const hatted = (!!outfit?.helmet && !garb("helmet")) || lantern || ((!chosen || garb("helmet")) && look.hat !== "none");
    lowHead(head, look, asleep, hatted);
  } else drawHead(head, look, asleep);
  // Over the hair and the head.
  setTier(TIER.headgear);
  if (lowPoly && helmet) {
    lowWornHelmet(head, helmet, trim("helmet"), look);
  } else if (helmet && isHood(helmet)) {
    drawHood(head, HOODS[helmet.ref] ?? GEAR.leather, trim("helmet"));
  } else if (helmet && blockyHat(head, helmet.ref, trim("helmet"), look)) {
    // A hat drawn by its ref (see blockyHat).
  } else if (helmet?.ref === "visor" || helmet?.icon === "brutal-helm") {
    // A lookout's leather cap banded in brass, flaps over the ears, goggles, and a spyglass over one eye alight at its end.
    head.box("#7a4a2a", 7.1, 3, 6.7, 0, 5.4, 0);
    head.box(DIVE_BRASS, 7.3, 0.7, 6.9, 0, 4.1, 0);
    for (const s of [-1, 1]) head.box("#7a4a2a", 0.7, 2.8, 2.6, s * 3.45, 2.4, -0.1);
    head.box("#5a3520", 7.2, 0.5, 6.8, 0, 2.9, -0.3);
    head.box(DIVE_BRASS, 1.5, 1.5, 0.6, 1.5, 2.9, 3.5);
    head.box(GEAR.dark, 1, 1, 0.2, 1.5, 2.9, 3.85);
    head.cyl(DIVE_BRASS, 0.75, 0.75, 0.6, -1.5, 2.9, 3.6, 6, [HALF_PI, 0, 0]);
    head.cyl(tone(DIVE_BRASS, 0.18), 0.55, 0.55, 1, -1.6, 2.9, 4.4, 6, [HALF_PI, 0, 0]);
    head.cyl(DIVE_BRASS, 0.85, 0.7, 1.2, -1.75, 2.9, 5.4, 6, [HALF_PI, 0, 0]);
    head.glowBox(trim("helmet"), 1, 1, 0.2, -1.75, 2.9, 6.05);
  } else if (helmet) {
    // A diving helm: a steel dome with a crest, cheek plates and a nasal.
    head.box(GEAR.steel, 7.1, 3.4, 6.7, 0, 5.2, 0);
    head.box(GEAR.shine, 5.4, 0.8, 5.2, 0, 7.2, 0);
    head.box(GEAR.gold, 7.2, 0.6, 6.8, 0, 3.9, 0);
    for (const s of [-1, 1]) {
      head.box(GEAR.steel, 0.8, 3.2, 3.6, s * 3.45, 2.3, 0.6);
      head.box(GEAR.gold, 0.6, 0.6, 0.3, s * 2.5, 5.4, 3.4);
    }
    head.box(GEAR.steel, 0.9, 2.4, 0.5, 0, 3.2, 3.2);
    head.box(GEAR.steel, 7.1, 2.6, 1, 0, 2.6, -3);
    head.box(trim("helmet"), 1.2, 1.6, 5.2, 0, 8.2, -0.2);
  } else if (lowPoly && lantern) {
    // A lantern helm, whatever the wearer's class (it can be passed on through the crew's chest): it lights the dark
    // round them in the caves. Its cap is in their colours.
    lowLanternHelm(head, look.accent);
  } else if (!bare("helmet")) {
    // No helmet equipped: the class keeps its own hat (a hero who chose their look wears it as an item).
    if (lowPoly) lowHat(head, look);
    else drawHat(head, look);
  }
  // A hood's mantle lies on the shoulders, over what is worn on the body and under the hood.
  if (lowPoly && hood) {
    setTier(TIER.mantle);
    lowMantle(torso, helmet ? (HOODS[helmet.ref] ?? GEAR.leather) : (look.hatColor ?? look.body), amuletOver, helmet ? trim("helmet") : look.accent, helmet ? trim("helmet") : undefined);
  } else if (lowPoly && longTop?.cape) {
    // A short cape (the greatcoat's), where no hood's mantle covers the shoulders already.
    setTier(TIER.mantle);
    lowCape(torso, cloth, amuletOver);
  } else if (lowPoly && ghostsail) {
    // The cloak's cape, and its hood down behind the neck where a diving helm's bowl leaves room for it.
    setTier(TIER.mantle);
    lowGhostCape(torso, amuletOver, !helmet || WORN_HATS.has(helmet.ref) || helmet.ref === "visor" || helmet.icon === "brutal-helm", trim("body"));
  }
  setTier(TIER.body);

  if (amulet && lowPoly) lowAmulet(torso, amulet.ref, trim("amulet"), m.shoulders / m.girth, amuletOver);

  // Hands: a hero's weapon (signature weapons that have no shape of their own are drawn as the one they are like).
  const shield = outfit?.off_hand;
  if (shield?.icon === "torch") drawTorch(b.aloft());
  else if (shield) {
    const carry = lowPoly ? OFF_HAND_CARRY[shield.icon] : undefined;
    drawShield(carry === "aloft" ? b.aloft() : carry === "across" ? b.across() : b.shield(), shield.ref, shield.icon, trim("off_hand"));
  }
  if (rodInHand) {
    // A townsperson, or a hero with nothing in hand, has no trim for it: the look's accent instead.
    apply(b, drawHeld("rod", b, outfit?.main_hand ? trim("main_hand") : look.accent, look, !!shield));
  } else if (outfit) {
    const held = outfit.main_hand;
    if (held) {
      const like = WEAPONS[held.ref]?.looksLike;
      const grips = extraParts.length;
      apply(b, drawHeld(held.ref, b, trim("main_hand"), look, !!shield, held.icon));
      // Nothing drawn for it (no model, no shape of its own): drawn as the weapon it is like.
      if (b.heldR.empty && extraParts.length === grips && like) apply(b, drawHeld(like, b, trim("main_hand"), look, !!shield));
    }
  } else if (look.weapon !== "none") {
    apply(b, drawHeld(look.weapon, b, look.accent, look, false, STOCK_ICON[look.weapon]));
  }
  // How what is in hand strikes: by the weapon (its own, or the one it is drawn as), its icon, or the stock look's.
  const main = outfit?.main_hand;
  const light = outfit ? (main ? (LIGHT[main.ref] ?? LIGHT[WEAPONS[main.ref]?.looksLike ?? ""] ?? LIGHT[main.icon]) : LIGHT.none) : LIGHT[look.weapon];
  return { parts, animate: look.stoop ? stooped(b, look.stoop, 0) : b.animate, hands: [b.heldR.joint, b.heldL.joint], head: b.head.joint, carried: b.carried, loose: b.loose, acts: true, light, plays: b.plays(), twin: b.twin(), fires: b.fires(), long: b.longGun(), getUp: BIPED_GET_UP };
}
