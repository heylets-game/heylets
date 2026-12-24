// What a hand carries and how: the long guns, the open book, and heldGear() which picks a carried item's pose.

import { ACROSS_ARM, BOW_CANT, BOW_OUT, Biped } from "./biped";
import { GUNS, GUN_PORT, MOTES } from "./effects";
import { HOLD, PAIRED, gear } from "./hold";
import { GEAR, HALF_PI, Rot, tone } from "./palette";
import { Part } from "./part";
import { FOCUS } from "./poses";
import { Carry, carryLeft } from "./sling";
import { extraParts } from "./state";

/** A grip in a fist angled out from the body (`s` 1 for the right hand, -1 the left), for a dagger or a hook. */
export function outward(hand: Part, s: number): Part {
  const grip = new Part(hand.joint);
  grip.joint.rotation.z = s * 0.38;
  extraParts.push(grip);
  return grip;
}
/** The long guns and the crossbow, by icon: too long for one hand, carried across the chest in two (see heldGear). */
const LONG_GUNS = new Set(["blunderbuss", "harpoon-gun", "heavy-crossbow"]);
/** The long hafts, by icon: carried slanting across the body in both hands, and struck with in both (see biped's `brace`). */
const HAFTED = new Set(["wizard-staff", "driftwood-staff", "coral-staff", "undertow-staff", "boarding-pike"]);
/**
 * The books carried open (see openBook), by icon: the covers' colour, and whether what is written on the pages
 * glows in the trim (a grimoire's sigils) or is plain ink (a logbook's lines).
 */
const BOOKS: Record<string, { cover: string; glows: boolean }> = {
  grimoire: { cover: "#2e2440", glows: true },
  "scroll-unfurled": { cover: "#6b4a2b", glows: false },
};
/**
 * A book held open before the chest on the right hand, level, its far edge a little raised so the pages show:
 * two boards meeting in a shallow V at the spine, a block of pages on each, lines of writing across them and a
 * ribbon down the gutter. Motes rise off the open pages (see makeMotes), and a spell is cast with the other hand
 * waved over them (see biped's `reads`).
 */
function openBook(b: Biped, cover: string, glows: boolean, trim: string): Carry {
  // Out from the fist to the middle of the chest: the hand has it by its near corner, and the other can reach over it.
  const book = new Part(b.before().joint, 2.4, 1.25, 1.7);
  book.joint.rotation.x = -0.4;
  extraParts.push(book);
  b.reads(book.joint);
  const paper = "#efe6cf";
  for (const s of [-1, 1]) {
    const lie: Rot = [0, 0, s * 0.17];
    book.box(cover, 2.35, 0.24, 3.4, s * 1.16, 0.2, 0, lie);
    book.box(paper, 2.1, 0.34, 3.05, s * 1.12, 0.46, 0, lie);
    // What is written: a sigil's glowing strokes, or a few lines in ink.
    for (const [i, z] of [-0.9, -0.3, 0.3, 0.9].entries()) {
      const wide = 1.5 - ((i + (s > 0 ? 1 : 0)) % 3) * 0.3;
      if (glows) book.glowBox(trim, wide, 0.06, 0.16, s * 1.12, 0.66 + 0.19 * 0.0, z, lie);
      else book.box("#5a4a3a", wide, 0.05, 0.12, s * 1.12, 0.65, z, lie);
    }
  }
  book.box(tone(cover, -0.08), 0.5, 0.3, 3.4, 0, 0.08, 0);
  book.box(trim, 0.22, 0.06, 1.3, 0.12, 0.4, 2.0);
  b.emits(trim, [0, 0.9, 0], book.joint);
  // Held well out: the upper arm forward, the forearm level, so the book is clear of the chin.
  return { upper: -0.55, bend: -1.0 };
}
/**
 * A bow carried across the body like the lute: gripped in the left fist before the belly, its limbs slanting from the
 * right hip up past the left shoulder, flat to the body so its whole curve shows. Returns the part to draw the bow on, its
 * grip at the middle, its limbs up and down +y and curving back toward -x to their tips; then string it (stringBow).
 */
export function bowAcross(b: Biped): Part {
  const bow = new Part(b.across().joint, 0, 0, BOW_OUT);
  bow.joint.rotation.z = BOW_CANT;
  extraParts.push(bow);
  return bow;
}
/** What a bow's string and arrow are made of (stringBow): the string and shaft, the head, and the fletching. */
export interface BowLook { string?: string; shaft?: string; head?: string; fletching: string }
/**
 * String a bow drawn on `bow` (bowAcross), its tips at `tip` (x back from the grip, y up and down from it), so the figure
 * can draw it (Biped.loose): a half of string from each tip to the nock and an arrow on it pointing down and away, the
 * right hand hanging ready to draw. A knife for close work goes in that hand, out of sight until a blow is struck with
 * it. Returns how the right arm is carried.
 */
export function stringBow(b: Biped, bow: Part, tip: { x: number; y: number }, look: BowLook): Carry {
  const halves = [1, -1].map((s) => {
    const half = new Part(bow.joint, tip.x, s * tip.y, 0);
    half.cyl(look.string ?? GEAR.paper, 0.07, 0.07, 1, 0, -0.5, 0, 4);
    return half;
  });
  const arrow = new Part(bow.joint, tip.x, 0, 0.35);
  arrow.cyl(look.shaft ?? GEAR.paper, 0.14, 0.14, 6.2, 3.0, 0, 0, 5, [0, 0, HALF_PI]);
  arrow.cone(look.head ?? GEAR.steel, 0.42, 1.1, 6.6, 0, 0, 5, [0, 0, -HALF_PI]);
  for (const turn of [0, HALF_PI]) arrow.box(look.fletching, 1.4, 0.75, 0.08, 0.6, 0, 0, [turn, 0, 0]);
  extraParts.push(...halves, arrow);
  b.string({ bow, halves, arrow, tip });
  const knife = new Part(b.heldR.joint);
  if (gear(knife, "dirk", look.fletching, HOLD.dirk)) {
    extraParts.push(knife);
    b.sidearms(knife.joint);
  }
  return { arm: -0.2, bend: -0.7 };
}
/**
 * A low-poly hero's weapon as its icon's model, and how the arm carries it; null when it has none, or is played
 * across the body (the lute, flute and squeeze box: drawHeld lays those out).
 */
export function heldGear(icon: string, b: Biped, trim: string, shield: boolean): Carry | null {
  const hold = HOLD[icon];
  if (!hold || icon === "lute") return null;
  if (BOOKS[icon]) return openBook(b, BOOKS[icon].cover, BOOKS[icon].glows, trim);
  if (LONG_GUNS.has(icon)) {
    // Carried low at the ready: the right hand on the grip before the belly, the barrel out ahead and to the
    // left, clear of the head, standing as the body does; the left hand has it by the barrel (see biped's
    // `steady`; a shield arm stays put).
    const gun = new Part(b.before().joint, 0.2, 0.2, 0.2);
    gun.joint.rotation.order = "YXZ";
    gun.joint.rotation.set(GUN_PORT.pitch, GUN_PORT.yaw, 0);
    if (!gear(gun, icon, trim, hold)) return null;
    extraParts.push(gun);
    b.armed(true, gun.joint, GUNS[icon].muzzle, GUNS[icon].smoke);
    if (!shield) Object.assign(b.rest, { armL: ACROSS_ARM.arm, bendL: ACROSS_ARM.bend, twistL: ACROSS_ARM.twist });
    return { upper: -0.1, bend: -1.15 };
  }
  if (icon === "crossbow" && !shield) {
    const bow = bowAcross(b);
    if (!gear(bow, icon, trim, { grip: hold.grip, scale: hold.scale }, true)) return null;
    const k = hold.scale as number;
    return stringBow(b, bow, { x: (-0.5 - hold.grip[0]) * k, y: 8 * k }, { fletching: trim });
  }
  if (PAIRED.has(icon)) {
    // One in each fist (the second unless a shield is there), both tipped forward the same.
    if (!gear(outward(b.heldR, 1), icon, trim, hold, true)) return null;
    if (!shield) {
      gear(outward(b.heldL, -1), icon, trim, hold, true);
      carryLeft(b, hold.pose?.tilt ?? 0);
    }
    return hold.pose ?? {};
  }
  // A flail is held with its chain hanging straight, to swing (its picture curls it round).
  if (!gear(b.heldR, icon, trim, hold, icon === "chainshot-flail")) return null;
  // Held as it is made (nothing with an edge is: see HOLD), a thing is flat to the front and its sides lead.
  if (!hold.turn) b.cutsAlong("x");
  if (HAFTED.has(icon) && !shield) b.hafts();
  const motes = MOTES[icon];
  if (motes) b.emits(motes.color ?? trim, motes.at);
  if (GUNS[icon]) b.armed(false, b.heldR.joint, GUNS[icon].muzzle, GUNS[icon].smoke);
  // A bell is rung for a song, as a lute is strummed.
  if (icon === "ships-bell") b.instrument("bell", b.heldR, 0, trim);
  if (FOCUS.has(icon)) b.focuses();
  return hold.pose ?? {};
}
