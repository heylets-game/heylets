// How each weapon, shield and tool is held, and gear(), which puts the model of an item's icon into a hand.

import * as THREE from "three";
import { WEAPON_ICON } from "@heylets/world";
import { buildLowPoly, disposeLowPoly, type Dangle, type Spin } from "../gearModels";
import { Dangling, Link, SPIN_SPEED } from "./dangle";
import { Pt } from "./geometry";
import { HALF_PI, Rot } from "./palette";
import { Part } from "./part";
import { Carry } from "./sling";
import { dangles, extraParts, flickers, spinners } from "./state";

// ---------- gear in hand ----------

/** How a gear model (gearModels.ts) is held: it is built upright, its front toward +z, in its icon's units. */
interface Hold {
  /** The point of the model the hand closes on, in its own units. */
  grip: Pt;
  /** Its units to the figure's: one for all three ways, or across, along and through it. */
  scale: number | Pt;
  /** How it is turned in the hand, about the grip. */
  turn?: Rot;
  /** Where the grip goes in the part's frame (a hand's fist is at its origin). */
  at?: Pt;
  /** How the arm carries it (see drawHeld). */
  pose?: Carry;
}
/** Turns a model's +x (an axe's blade, a bow's belly, a book's fore-edge) to the front, its face out from the right hand. */
const FORWARD: Rot = [0, -HALF_PI, 0];
/** A shield's turn on the forearm: a little out from the body. */
export const ON_ARM: Rot = [0, 0.35, 0];
/** Turns a gun (its barrel up the model, its grip and stock toward -x) to point ahead, grip down. */
const GUN: Rot = [HALF_PI, HALF_PI, 0];
/** And a crossbow (its top toward +z) to point ahead, top up. */
const BOLT: Rot = [-HALF_PI, 0, Math.PI];
/** Each held icon's grip, scaled to stand with the figure: hilts and hafts in the fist, the foot of a staff clear of the ground. */
export const HOLD: Record<string, Hold> = {
  // Every blade is held edge forward, its guard fore and aft, so a cut leads with the edge: the models are made
  // flat to the front, and turned in the hand.
  broadsword: { grip: [0, 0.3, 0], scale: 0.72, turn: FORWARD, pose: { tilt: 0.4 } },
  "hammer-drop": { grip: [0, -4, 0], scale: 0.6, turn: FORWARD, pose: { tilt: 0.4 } },
  "wizard-staff": { grip: [0, -3.5, 0], scale: 0.8 },
  "driftwood-staff": { grip: [0, -4.2, 0], scale: 0.8 },
  // Held low on its wrapped grip, so the whirlpool at its head rides above a hat's brim.
  "undertow-staff": { grip: [0, -6, 0], scale: 0.8 },
  "scroll-unfurled": { grip: [0, 1.2, 0], scale: 0.33, turn: FORWARD },
  // Held up in front on the palm, its sigil to the front.
  grimoire: { grip: [0, -6.5, 0], scale: 0.33, at: [0, 0, 0.6], pose: { arm: -0.9 } },
  // Beside the fist, the belly forward and the arrow pointing ahead.
  crossbow: { grip: [3.2, 0, 0], scale: 0.6, turn: FORWARD, at: [-1.4, 0, 0.35] },
  sickle: { grip: [0, -4.5, 0], scale: 0.5, turn: FORWARD, pose: { tilt: 0.4 } },
  orb: { grip: [0, -5, 0], scale: 0.45, pose: { arm: -0.5 } },
  scepter: { grip: [0, -5.5, 0], scale: 0.55, pose: { tilt: 0.3 } },
  "foghorn-axe": { grip: [0, -6.5, 0], scale: 0.65, turn: FORWARD, pose: { tilt: 0.25 } },
  ships_anchor: { grip: [0, -9, 0], scale: 0.65, turn: FORWARD, pose: { tilt: 0.2 } },
  // Sea blades, edge forward like the sword; a knuckle bow comes round in front of the fist.
  cutlass: { grip: [0, 0.3, 0], scale: 0.74, turn: FORWARD, pose: { tilt: 0.4 } },
  sabre: { grip: [0, 0.3, 0], scale: 0.7, turn: FORWARD, pose: { tilt: 0.4 } },
  rapier: { grip: [0, 0.2, 0], scale: 0.72, turn: FORWARD, pose: { tilt: 0.55 } },
  dirk: { grip: [0, 0.5, 0], scale: 0.72, turn: FORWARD, pose: { tilt: 0.6 } },
  // Guns and the crossbow: a pistol in the fist, pointing ahead with its muzzle up a little; the long ones
  // gripped at the wrist of the stock and carried across the chest (see LONG_GUNS and heldGear).
  pistol: { grip: [-2.3, -4.8, 0], scale: 0.58, turn: GUN, pose: { tilt: -0.4 } },
  blunderbuss: { grip: [-1.7, -6.6, 0], scale: 0.62, turn: GUN },
  "harpoon-gun": { grip: [-2.4, -6.6, 0], scale: 0.62, turn: GUN },
  "heavy-crossbow": { grip: [0, -6, 0], scale: 0.62, turn: BOLT },
  // One in each fist (see heldGear).
  gutting_knives: { grip: [0, -1.8, 0], scale: 0.53, turn: FORWARD, pose: { tilt: 0.7 } },
  dirks: { grip: [0, 0.5, 0], scale: 0.58, turn: FORWARD, pose: { tilt: 0.7 } },
  // In the lute's own frame (see drawLute): the belly at the origin.
  lute: { grip: [0, -3, 0], scale: 0.5 },
  // The signature weapons.
  "chainshot-flail": { grip: [0, -3.8, 0], scale: 0.75, turn: FORWARD, pose: { tilt: 0.3 } },
  "barometer-rod": { grip: [0, -3.5, 0], scale: 0.8 },
  // One in each fist, like the daggers, the hooks curling forward.
  "gaff-hook": { grip: [0, -2.2, 0], scale: 0.55, turn: FORWARD, pose: { tilt: 0.5 } },
  "coral-staff": { grip: [0, -4.2, 0], scale: 0.8 },
  // Rung: held up by the handle, the bell hanging below the fist.
  "ships-bell": { grip: [0, 5.6, 0], scale: 0.5, pose: { arm: -0.7 } },
  astrolabe: { grip: [0, -4.2, 0], scale: 0.45, pose: { arm: -0.5 } },
  "boarding-pike": { grip: [0, -6.5, 0], scale: 0.65, turn: FORWARD, pose: { tilt: 0.15 } },
  // Held up by its handle, the mug out in front of the fist (its handle toward +x, turned to face ahead).
  "bilge-chalice": { grip: [4.6, 0.4, 0], scale: 0.5, at: [0, 0, 0.4], turn: [0, HALF_PI, 0], pose: { arm: -0.9 } },
  "round-shield": { grip: [0, 0, 0], scale: 0.39, at: [0.5, -3.4, 1.9], turn: ON_ARM },
  shield: { grip: [0, -0.5, 0], scale: 0.43, at: [0.5, -2.9, 1.95], turn: ON_ARM },
  "hatch-shield": { grip: [0, 0, 0], scale: 0.4, at: [0.5, -3, 1.95], turn: ON_ARM },
  // Slung on the forearm like a shield, ready to throw.
  lifebuoy: { grip: [0, 0, 0], scale: 0.36, at: [0.5, -3.2, 1.95], turn: ON_ARM },
  // Off-hand pieces held in the fist (see OFF_HAND_CARRY): held up by the bail, the neck, the rim; or across the body.
  "signal-lantern": { grip: [0, 8.2, 0], scale: 0.36 },
  "bottled-storm": { grip: [0, 5, 0], scale: 0.36 },
  "cursed-doubloon": { grip: [0, -4.6, 0], scale: 0.26 },
  tambourine: { grip: [0, -4.6, 0], scale: 0.33 },
  conch: { grip: [0, -1, 0], scale: 0.36, turn: [0, 0, 0.5] },
  spyglass: { grip: [0, -1, 0], scale: 0.4, turn: [0.35, 0, -1.0] },
  "message-bottle": { grip: [0, -1, 0], scale: 0.36, turn: [0, 0, 1.2] },
  "hand-drum": { grip: [0, 0, 0], scale: 0.62, at: [0, 0, 1.4] },
};
/**
 * How the left hand carries an off-hand piece that is not worn on the forearm (a shield's way), by its icon: held up
 * in the fist (a torch's way: a lantern, a tambourine) or across the front of the body (a bow's way: a conch, a drum).
 */
export const OFF_HAND_CARRY: Record<string, "aloft" | "across"> = {
  "signal-lantern": "aloft",
  "bottled-storm": "aloft",
  "cursed-doubloon": "aloft",
  tambourine: "aloft",
  conch: "across",
  spyglass: "across",
  "message-bottle": "across",
  "hand-drum": "across",
};
/** What a bard plays (see Biped.instrument). */
export type Instrument = "lute" | "bosuns_pipe" | "bell" | "squeeze_box";
/** Icons held one in each fist (see heldGear). */
export const PAIRED = new Set(["gutting_knives", "dirks", "gaff-hook"]);
/** The icon (so the model) a stock look's weapon is drawn as: a class weapon's own, or the one most like it. */
export const STOCK_ICON: Record<string, string> = { ...WEAPON_ICON, sword: "broadsword", bow: "crossbow", cutlass: "cutlass", dirk: "dirk", pistol: "pistol" };
/** Put an icon's model in a part, held as `hold` says, in the trim colour. False when the icon has no model. */
export function gear(p: Part, icon: string, trim: string, hold: Hold, inHand = false): boolean {
  const built = buildLowPoly(icon, trim, inHand);
  if (!built) return false;
  const scale = typeof hold.scale === "number" ? new THREE.Vector3().setScalar(hold.scale) : new THREE.Vector3(...hold.scale);
  const at = new THREE.Matrix4().compose(new THREE.Vector3(...(hold.at ?? [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(hold.turn ?? [0, 0, 0]))), scale);
  at.multiply(new THREE.Matrix4().makeTranslation(-hold.grip[0], -hold.grip[1], -hold.grip[2]));
  // What hangs loose (a flail's ball, a lantern) goes on a joint of its own at its pivot, to swing (see
  // swingDangles); one built inside another hangs from its end, a second joint down the same chain.
  const loose: THREE.Object3D[] = [];
  built.model.traverse((o) => {
    if (o.userData.dangle) loose.push(o);
  });
  const outer = new Map<THREE.Object3D, THREE.Object3D | null>();
  for (const group of loose) {
    let up = group.parent;
    while (up && !up.userData.dangle) up = up.parent;
    outer.set(group, up);
  }
  for (const group of loose) group.removeFromParent();
  const made = new Map<THREE.Object3D, { part: Part; pivot: THREE.Vector3; chain: Dangling }>();
  for (const group of loose) {
    const d = group.userData.dangle as Dangle;
    const pivot = new THREE.Vector3(...d.pivot).applyMatrix4(at);
    const rest = new THREE.Vector3(...d.bob).applyMatrix4(at).sub(pivot);
    const above = outer.get(group) ? made.get(outer.get(group)!) : undefined;
    // Each joint is placed in the one above it, which is the hand's frame moved to its own pivot.
    const from = above ? pivot.clone().sub(above.pivot) : pivot;
    const part = new Part(above ? above.part.joint : p.joint, from.x, from.y, from.z);
    part.model(group, new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z).multiply(at));
    disposeLowPoly(group);
    extraParts.push(part);
    const link: Link = { joint: part.joint, rest, size: (d.size ?? 0) * scale.x, weight: d.mass ?? 1, at: new THREE.Vector3(), was: new THREE.Vector3() };
    const clear = d.clear && { from: new THREE.Vector3(...d.clear.from).applyMatrix4(at), to: new THREE.Vector3(...d.clear.to).applyMatrix4(at), r: d.clear.r * scale.x };
    let chain: Dangling;
    if (above) {
      chain = above.chain;
      chain.links.push(link);
      chain.clear = clear ?? chain.clear;
    } else {
      chain = { links: [link], limit: d.limit, clear, placed: false, pivot: new THREE.Vector3() };
      dangles.push(chain);
    }
    made.set(group, { part, pivot, chain });
  }
  // What turns freely (an armillary sphere's inner rings) goes on a joint of its own at its pivot, turned about
  // its axis each frame (see turnSpinners).
  const turning: THREE.Object3D[] = [];
  built.model.traverse((o) => {
    if (o.userData.spin) turning.push(o);
  });
  for (const group of turning) {
    group.removeFromParent();
    const sp = group.userData.spin as Spin;
    const pivot = new THREE.Vector3(...sp.pivot).applyMatrix4(at);
    const axis = new THREE.Vector3(...sp.axis).transformDirection(at);
    const part = new Part(p.joint, pivot.x, pivot.y, pivot.z);
    part.model(group, new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z).multiply(at));
    disposeLowPoly(group);
    extraParts.push(part);
    const own = sp.speed ?? SPIN_SPEED;
    spinners.push({ joint: part.joint, axis, angle: 0, speed: own, own, was: new THREE.Quaternion(), seen: false });
  }
  // What flashes (a bolt of lightning, in several forks) goes on joints of its own, one shown at a time or none
  // (see flashBolts).
  const flashing: THREE.Object3D[] = [];
  built.model.traverse((o) => {
    if (o.userData.flicker) flashing.push(o);
  });
  if (flashing.length > 0) {
    const set: THREE.Object3D[] = [];
    for (const group of flashing) {
      group.removeFromParent();
      const part = new Part(p.joint);
      part.model(group, at);
      disposeLowPoly(group);
      extraParts.push(part);
      set.push(part.joint);
    }
    flickers.push(set);
  }
  p.model(built.model, at);
  disposeLowPoly(built.model);
  return true;
}
