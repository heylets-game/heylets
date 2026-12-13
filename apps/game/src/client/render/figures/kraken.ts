// The kraken and its arms.

import * as THREE from "three";
import { Anim, KRAKEN_SNAP, TENTACLE_COIL, TENTACLE_LASH, along } from "./acts";
import { spot, strut } from "./beastKit";
import { HALF_PI, OUTLINE } from "./palette";
import { Part } from "./part";
import { Rig } from "./rig";

/**
 * A Kraken hauled up onto a ship's rail by its arms on her mast (EnemyDef `climbs`), in its own units: where its body
 * sits (`sit` above the rail's height, its front `front` back from the rail), how far it leans onto her deck, how far
 * down its lesser arms hang, and its two anchoring arms (straight down, and stretched so much more long).
 */
const ABOARD = { sit: -3, front: 2.5, lean: 0.3, hangDip: 1.0, anchorDip: 1.35, anchorStretch: 1.6 };
/**
 * A kraken's colours, one skin for its body, its arms and the coils they wind round what they hold (SpellFx.coil): its
 * skin, its dark mottling (and the middles of its suckers), and its pale suckers.
 */
export const KRAKEN_LOOK = { skin: "#5d3a5e", dark: "#35203a", pale: "#c99ab0" } as const;
/**
 * A kraken, up out of the deep beside a ship: a great domed mantle, mottled and ridged, two huge eyes under heavy brows
 * at the waterline, a hooked beak between them, and the roots of its arms spread out round it in the water. It rides
 * the swell low and slow, and rears up to strike.
 */
export function kraken(top: THREE.Group): Rig {
  const { skin, dark, pale } = KRAKEN_LOOK;
  const body = new Part(top, 0, 0, 0);
  // The mantle: broad at the water, swelling, then narrowing to a blunt crown leaning back.
  body.loft(skin, [[-1, 6.2, 5.6], [3, 7.4, 6.8], [8, 7, 6.4], [13, 5.6, 5.2], [17.5, 3.6, 3.4], [20.5, 1.6, 1.5], [21.6, 0.3, 0.3]], 12, 0, 0, -1.2);
  // Ridges down its back, and dark mottling.
  for (let i = 0; i < 5; i++) body.ball(dark, 0.9 - i * 0.08, 0, 6 + i * 3.1, -6.1 + i * 0.6, 1, [0.6, 1.6, 0.6]);
  for (let i = 0; i < 9; i++) spot(body, dark, 1 - (i % 3) * 0.2, 0.25, 0.4, (i % 2 ? 1 : -1) * (2 + (i % 4)), 4 + i * 1.6, -5.4 + (i % 3) * 0.6);
  // The eyes: huge, a hot amber, slit-pupilled and glaring: a heavy lid slants down across the top of each toward
  // the middle, under a ridged brow slanting the same way, so it scowls; a red rim round the bottom of each.
  for (const s of [-1, 1]) {
    body.ball("#f29a2e", 1.7, s * 3.4, 4.2, 5.3, 1, [1, 1, 0.55]);
    body.ball("#b8321e", 1.75, s * 3.4, 3.95, 5.2, 1, [1, 0.75, 0.5]);
    body.ball("#f29a2e", 1.45, s * 3.4, 4.3, 5.55, 1, [1, 0.95, 0.5]);
    body.ball(OUTLINE, 1.15, s * 3.45, 4.15, 6.15, 1, [0.2, 1, 0.35]);
    // The lid, low at the inner corner and higher at the outer, its edge cutting across the eye.
    strut(body, dark, [s * 5.3, 5.8, 5.4], [s * 1.7, 4.75, 6.05], 0.8, 0.7);
    // The brow over it, the same slant, standing out from the head.
    strut(body, dark, [s * 5.8, 6.7, 5.0], [s * 1.4, 5.35, 6.1], 0.95, 0.8);
  }
  // The beak, hooked down, between and below the eyes: its two halves on parts of their own, to gape and snap shut.
  const upper = new Part(body.joint, 0, 2.6, 6.4);
  upper.shape("#2b2420", [[-1.1, 0, 0], [1.1, 0, 0], [0, -2.2, 1.2]], 0, 0, 0);
  const lower = new Part(body.joint, 0, 1.2, 6.6);
  lower.shape("#2b2420", [[-0.8, 0, 0], [0.8, 0, 0], [0, -1.8, 0.6]], 0, 0, 0);
  /** How far short of whoever it bites its beak closes, in the world's units. */
  const SNAP_SHORT = 0.7;
  /** When it was last drawn, and how far it has sunk, dead: 0 as it dies, 1 gone under. */
  let was = -1;
  let sinking = 0;
  /** How far it is hauled up onto her rail (0 in the sea, 1 up), and where it was last hauled to, to ease back down from. */
  let aboard = 0;
  let last = { up: -2, z: 0 };
  /** Where its beak closes, in its own frame: what its bite brings to whoever it bites. */
  const BEAK = { y: 1.0, z: 7.4 };
  // Its lesser arms, spread round it in the water: each thick at the root and tapering to a fine tip that curls up out
  // of the sea, suckers along the inside of the curl, a chain of segments bent joint by joint (posed in `animate`, so
  // they writhe). None in front of its face, where its beak is.
  // (Its body sits 2 down in the water, so the sea is about 2 up its body: they root just under that, from its side,
  // and lie along the surface. Its eyes are a little either side of its front, so `gap` keeps them clear of those.)
  const SMALL = { count: 8, segs: 9, len: 1.7, root: 1.7, tip: 0.26, gap: 1.35, out: 6.2, up: 1.85 };
  const small: { segs: Part[]; curl: number; dip: number; phase: number; anchor: boolean }[] = [];
  for (let i = 0; i < SMALL.count; i++) {
    const a = Math.PI / 2 + SMALL.gap + ((Math.PI * 2 - SMALL.gap * 2) * i) / (SMALL.count - 1);
    // Laid out along the water, away from its body: its own +y runs outward, its -z up.
    const holder = new THREE.Group();
    holder.position.set(Math.cos(a) * SMALL.out, SMALL.up, Math.sin(a) * SMALL.out);
    holder.rotation.y = Math.PI / 2 - a;
    body.joint.add(holder);
    const segs: Part[] = [];
    let parent: THREE.Object3D = holder;
    for (let j = 0; j < SMALL.segs; j++) {
      const part = new Part(parent, 0, j === 0 ? 0 : SMALL.len, 0);
      if (j === 0) part.joint.rotation.x = Math.PI / 2;
      const [r0, r1] = [j / SMALL.segs, (j + 1) / SMALL.segs].map((k) => SMALL.root + (SMALL.tip - SMALL.root) * k);
      strut(part, skin, [0, 0, 0], [0, SMALL.len * 1.08, 0], r0, r1);
      // Suckers in a row down the inside of its curl, smaller toward the tip.
      if (j >= 1) part.ball(pale, r0 * 0.38, 0, SMALL.len * 0.5, -r0 * 0.78, 1, [1, 0.7, 0.6]);
      segs.push(part);
      parent = part.joint;
    }
    // Each its own: how steeply it runs down into the sea from its root (`dip`, radians), and how far its tip curls back up.
    // The two at its back (nearest straight behind it) anchor it: hauled up on her rail, they reach down into the sea.
    const anchor = Math.abs(Math.atan2(Math.sin(a - Math.PI * 1.5), Math.cos(a - Math.PI * 1.5))) < 0.45;
    small.push({ segs, curl: 0.75 + ((i * 37) % 10) / 20, dip: [0.3, 0.55, 0.4, 0.6, 0.25, 0.5, 0.45, 0.58][i % 8], phase: i * 1.7, anchor });
  }
  const animate = (a: Anim) => {
    const dt = was < 0 ? 0 : Math.min(0.1, Math.max(0, a.t - was));
    was = a.t;
    // Hauled up onto her rail (Anim.holding: a Kraken whose arms hold her mast, EnemyDef `climbs`), eased up and back.
    aboard += ((!a.lying && a.holding ? 1 : 0) - aboard) * Math.min(1, dt * 1.4);
    // Its lesser arms writhe: each lies a little down into the sea at the root and curls up toward its tip, the curl
    // and a sideways sway running along it as a slow wave. Limp, lying down. Up on her rail, they hang down, and the
    // two at its back reach right down into the sea, long and straight, to anchor it.
    for (const arm of small) {
      const reachDown = arm.anchor ? aboard : 0;
      const stretch = 1 + reachDown * ABOARD.anchorStretch;
      arm.segs.forEach((part, j) => {
        const k = j / (SMALL.segs - 1);
        const wave = Math.sin(a.t * 1.3 + arm.phase - j * 0.55);
        // Angled down into the sea from the root, so most of it is under the water and only some of it, and the curl
        // of its tip, shows; the wave lifts a little more of it out now and then.
        const dip = arm.dip + aboard * ((arm.anchor ? ABOARD.anchorDip : ABOARD.hangDip) - arm.dip);
        const bend = a.lying ? 0.04 : j === 0 ? dip + wave * 0.05 : -(k * k * arm.curl * 0.3 * (1 - reachDown) + wave * 0.08 * (0.2 + k));
        if (j === 0) part.joint.rotation.set(Math.PI / 2 + bend, 0, 0);
        else {
          part.joint.rotation.set(bend, 0, a.lying ? 0 : Math.sin(a.t * 0.9 + arm.phase + j * 0.4) * 0.07);
          part.joint.position.y = SMALL.len * stretch;
        }
        part.skin.scale.y = stretch;
      });
    }
    // Lying (Rig.ownFall): knocked flat, it slumps back in the water; dead (Anim.down), it goes on to sink slowly out of
    // sight where it is, tipping back as it goes, over three seconds or so.
    if (a.lying) {
      sinking = a.down ? Math.min(1, sinking + dt / 3.2) : 0;
      top.rotation.set(-0.3 - sinking * 0.35, 0, 0.12 + sinking * 0.1);
      top.position.set(0, -2.6 - sinking * sinking * 30, 0);
      return;
    }
    sinking = 0;
    // Low in the water, rising and falling slowly with the swell; it rears up and forward to strike. Hauled up on her
    // rail, its body lies over it, leaning onto her deck (its front at the rail, its base at her deck's height).
    const swell = Math.sin(a.t * 0.9) * 0.6 - 2;
    const hauled = a.holding ? { up: a.holding.up * a.scale + ABOARD.sit, z: Math.max(0, a.holding.across * a.scale - ABOARD.front) } : last;
    last = hauled;
    const base = { y: swell + (hauled.up - swell) * aboard, z: hauled.z * aboard, pitch: ABOARD.lean * aboard };
    const snap = a.act?.kind === "snap" ? a.act.t : -1;
    if (snap < 0) {
      top.rotation.set(base.pitch - a.strike * 0.25 + Math.sin(a.t * 0.7) * 0.03, 0, Math.sin(a.t * 0.5) * 0.04);
      top.position.set(0, base.y + a.strike * 2, base.z);
      upper.joint.position.y = 2.6;
      lower.joint.position.y = 1.2;
      lower.joint.rotation.x = 0;
      return;
    }
    // Its bite (KRAKEN_SNAP): reared up and back, then heaved forward over her rail, its beak brought to whoever it
    // bites (Anim.aim, in its own units: it faces them), its head pitched down onto them.
    const pitch = base.pitch + along(KRAKEN_SNAP.pitch, snap);
    const rise = along(KRAKEN_SNAP.rise, snap) * 5;
    const reach = along(KRAKEN_SNAP.reach, snap);
    const shake = along(KRAKEN_SNAP.shake, snap) * Math.sin(a.t * 38) * 0.035;
    const gape = along(KRAKEN_SNAP.gape, snap);
    const [c, s] = [Math.cos(pitch), Math.sin(pitch)];
    // Where its beak is with its head pitched so, and where it must be: at them, or a little ahead with nobody said.
    const beak = { y: BEAK.y * c - BEAK.z * s, z: BEAK.y * s + BEAK.z * c };
    // It bites at them from just in front, so its head does not swallow them from sight.
    const to = a.aim ? { y: a.aim.up * a.scale, z: Math.max(0, a.aim.across - SNAP_SHORT) * a.scale } : { y: BEAK.y + 3, z: BEAK.z + 4 };
    const restY = base.y + rise;
    top.rotation.set(pitch, 0, shake);
    top.position.set(0, restY + (to.y - beak.y - restY) * reach, base.z + Math.max(0, to.z - beak.z - base.z) * reach);
    upper.joint.position.y = 2.6 + gape * 0.5;
    lower.joint.position.y = 1.2 - gape * 1.1;
    lower.joint.rotation.x = -gape * 0.35;
  };
  return { parts: [body, upper, lower, ...small.flatMap((arm) => arm.segs)], animate, clean: true, snaps: true, ownFall: 0 };
}
/**
 * One of a kraken's arms, up out of the water beside a ship: a great tentacle rising and curling over at its tip, its
 * suckers along the inside of the curl. It sways, and whips forward to strike.
 */
export function krakenArm(top: THREE.Group): Rig {
  // One skin, its body's (KRAKEN_LOOK), from the water to its tip.
  const { skin, dark, pale } = KRAKEN_LOOK;
  const body = new Part(top, 0, 0, 0);
  // Its line: up out of the water a little behind where it stands, high over her rail, and arching on over the deck,
  // its tip hanging down toward whoever it is reaching for (the way it faces). A long reach, so it clears the bulwark.
  const N = 32;
  /**
   * Where segment `i` starts along it (0 where it breaks the surface, 1 at its tip): set closer together low down, so its
   * rise out of the water curves smoothly, and starting well under the surface, so its foot is never seen.
   */
  const DEEP = 0.22;
  const tOf = (i: number) => -DEEP + (1 + DEEP) * Math.pow(i / N, 1.2);
  /** How many of its segments, at the tip, hang loose: they trail the rest as it moves. */
  const LOOSE = 10;
  const at = (t: number): THREE.Vector3 => {
    // Below the surface (t under 0) it runs on straight down into the deep.
    if (t < 0) return new THREE.Vector3(0, t * 60 - 2, -5 + t * 8);
    const up = Math.sin(t * Math.PI * 0.78) * 34 + t * 4;
    const reach = -5 + t * 26 - Math.pow(t, 3) * 4;
    return new THREE.Vector3(Math.sin(t * 4) * 1.4, up - 2, reach);
  };
  // Each segment is a part of its own, drawn along its own length from its foot, and posed every frame: where its foot
  // is, which way it lies, and how long it is drawn (never thicker). So the arm can be laid along any line: its own
  // shape as it stands and strikes, its loose tip trailing; or, holding someone, out of the sea and over her rail down
  // onto them (`held`).
  const UP_Y = new THREE.Vector3(0, 1, 0);
  const segs: { part: Part; a: THREE.Vector3; dir: THREE.Vector3; len: number }[] = [];
  for (let i = 0; i < N; i++) {
    const [t0, t1] = [tOf(i), tOf(i + 1)];
    const thick = 3.6 * (1 - Math.max(0, t0) * 0.72);
    const [a, b] = [at(t0), at(t1)];
    const along = b.clone().sub(a);
    const len = along.length();
    const part = new Part(body.joint, a.x, a.y, a.z);
    part.skin.quaternion.setFromUnitVectors(UP_Y, along.clone().normalize());
    strut(part, skin, [0, 0, 0], [0, len, 0], thick);
    // Suction cups in two rows down the inside of its curve, in the segment's own frame (its length along y, the
    // inside of the curve toward +z): smaller toward the tip, each a pale ring with a dark middle.
    if (i >= 1) {
      for (const [k, side] of [[0.3, -1], [0.75, 1]] as const) {
        const cup = thick * 0.34;
        part.ball(pale, cup, side * thick * 0.42, len * k, thick * 0.82, 1, [1, 0.7, 1]);
        part.ball(dark, cup * 0.45, side * thick * 0.42, len * k, thick * 0.82 + cup * 0.4, 1, [1, 0.6, 1]);
      }
    }
    if (i === N - 1) strut(part, skin, [0, len, 0], [0, len + 3, 1.5], 0.45);
    segs.push({ part, a, dir: along.normalize(), len });
  }
  const FIRST_LOOSE = N - LOOSE;
  // How each loose segment trails: a lagging copy of the arm's lean, each further up slower; its bend is the gap.
  const trail = Array.from({ length: LOOSE }, () => 0);
  let was = -1;
  /** How far it leans as drawn: its moves' poses as they go, and eased between them. */
  let shown = 0;
  /** How far it has gone over to holding someone (0: its own shape; 1: laid over her rail onto them). */
  let holdK = 0;
  /** How far it has sunk, down (Anim.down) and lying: 0 as it dies, 1 gone under. */
  let sinking = 0;
  const q = new THREE.Quaternion();
  const q2 = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const w = new THREE.Vector3();
  /** Turn a direction about the arm's crosswise axis (x), as a lean forward is turned. */
  const tip = (d: THREE.Vector3, by: number) => v.set(d.x, d.y * Math.cos(by) - d.z * Math.sin(by), d.y * Math.sin(by) + d.z * Math.cos(by));
  /** Its own shape, its loose tip bent by `bends` (one for each loose segment, adding up), into `out`: each segment's foot and way. */
  const ownShape = (bends: number[], out: { at: THREE.Vector3; dir: THREE.Vector3; len: number }[]) => {
    let turned = 0;
    const end = new THREE.Vector3();
    segs.forEach((g, i) => {
      if (i < FIRST_LOOSE) {
        out[i].at.copy(g.a);
        out[i].dir.copy(g.dir);
      } else {
        turned += bends[i - FIRST_LOOSE];
        out[i].at.copy(end);
        out[i].dir.copy(tip(g.dir, turned));
      }
      out[i].len = g.len;
      end.copy(out[i].at).addScaledVector(out[i].dir, g.len);
    });
  };
  /**
   * Holding someone `ahead` across and `up` high from its foot (in its own units): laid out of the sea, barely over her
   * rail, and down onto them. Held from somewhere else (`from`, in its own units: a kraken's body hauled up on her
   * rail), it runs from there instead, over and down onto them, and none of it is left in the sea.
   */
  const heldShape = (ahead: number, up: number, out: { at: THREE.Vector3; dir: THREE.Vector3; len: number }[], from?: THREE.Vector3) => {
    // A smooth curve: from deep under the water below it (or from `from`), up, cresting a little above them a short way
    // out from them (the rail), and coming down onto their middle.
    const p0 = from ? from.clone() : new THREE.Vector3(0, -16, -6);
    const p1 = from ? new THREE.Vector3(from.x * 0.7, Math.max(from.y, up) + 6, from.z + (ahead - from.z) * 0.25) : new THREE.Vector3(0, up + 6, ahead * 0.15);
    const p2 = from ? new THREE.Vector3(from.x * 0.2, up + 7, from.z + (ahead - from.z) * 0.75) : new THREE.Vector3(0, up + 9, ahead * 0.75);
    const p3 = new THREE.Vector3(0, up, ahead);
    const point = (u: number, o: THREE.Vector3) => {
      const r = 1 - u;
      return o.set(0, 0, 0).addScaledVector(p0, r * r * r).addScaledVector(p1, 3 * r * r * u).addScaledVector(p2, 3 * r * u * u).addScaledVector(p3, u * u * u);
    };
    // Its segments laid along it end to end, each its own share of the curve's length (as long a share as it has of the arm's).
    const SAMPLES = 64;
    const pts = Array.from({ length: SAMPLES + 1 }, (_, k) => point(k / SAMPLES, new THREE.Vector3()));
    const cum = [0];
    for (let k = 1; k <= SAMPLES; k++) cum.push(cum[k - 1] + pts[k].distanceTo(pts[k - 1]));
    const total = cum[SAMPLES];
    const whole = segs.reduce((n, g) => n + g.len, 0);
    const atLength = (d: number, o: THREE.Vector3) => {
      let k = 1;
      while (k < SAMPLES && cum[k] < d) k++;
      const f = (d - cum[k - 1]) / Math.max(1e-6, cum[k] - cum[k - 1]);
      return o.copy(pts[k - 1]).lerp(pts[k], Math.max(0, Math.min(1, f)));
    };
    let gone = 0;
    segs.forEach((g, i) => {
      const from = (gone / whole) * total;
      gone += g.len;
      const to = (gone / whole) * total;
      atLength(from, out[i].at);
      atLength(to, w);
      out[i].len = Math.max(0.01, w.distanceTo(out[i].at));
      out[i].dir.copy(w).sub(out[i].at).normalize();
    });
  };
  const own = segs.map(() => ({ at: new THREE.Vector3(), dir: new THREE.Vector3(), len: 0 }));
  const hold = segs.map(() => ({ at: new THREE.Vector3(), dir: new THREE.Vector3(), len: 0 }));
  const animate = (a: Anim) => {
    const dt = was < 0 ? 0 : Math.min(0.1, Math.max(0, a.t - was));
    was = a.t;
    const lash = a.act?.kind === "lash" ? a.act.t : -1;
    const coil = a.act?.kind === "coil" ? a.act.t : -1;
    // Holding someone (and doing nothing else), it lays itself over her rail onto them and holds still.
    const held = !a.lying && !!a.holding && lash < 0 && coil < 0;
    holdK += ((held ? 1 : 0) - holdK) * Math.min(1, dt * 3);
    // Its slap (TENTACLE_LASH) and its grip (TENTACLE_COIL) are posed from their keys: drawn back away from her, then
    // thrown forward over her deck. Anything else it leans into; holding someone, it stands straight, its line laid out.
    const want = a.lying ? -HALF_PI * 0.7 : lash >= 0 ? along(TENTACLE_LASH.pose, lash) : coil >= 0 ? along(TENTACLE_COIL.pose, coil) : held ? 0 : a.strike * 0.45;
    shown = lash >= 0 || coil >= 0 ? want : shown + (want - shown) * Math.min(1, dt * 3);
    const lean = shown;
    const shake = lash >= 0 ? along(TENTACLE_LASH.shake, lash) * Math.sin(a.t * 40) * 0.04 : 0;
    const twist = coil >= 0 ? along(TENTACLE_COIL.twist, coil) * Math.sin(a.t * 9) * 0.18 : 0;
    const lift = lash >= 0 ? along(TENTACLE_LASH.lift, lash) * 3 : 0;
    // Its idle sway and bob, gone while it holds someone: then it holds still, locked on them.
    const idle = 1 - holdK;
    const sway = Math.sin(a.t * 1.3) * 0.07 * idle;
    top.rotation.set(lean + shake + sway, Math.sin(a.t * 0.6) * 0.12 * idle + twist, Math.sin(a.t * 1.1) * 0.06 * idle + shake);
    // Dead (Rig.ownFall), it goes limp and slides down into the sea where it stands, over a second and a half or so.
    // Knocked flat and not down, it slumps back across the water and lies there.
    sinking = a.lying && a.down ? Math.min(1, sinking + dt / 1.6) : 0;
    top.position.set(0, a.lying ? -2 - sinking * sinking * 42 : Math.sin(a.t * 1.5) * 0.5 * idle - 2 + lift, 0);
    // The loose tip trails the arm: drawn back, it hangs on forward a moment then follows back further; thrown forward,
    // it lags and then whips over. A little droop of its own weight, and a ripple running up it.
    const bends = trail.map((_, i) => {
      trail[i] += (lean - trail[i]) * Math.min(1, dt * Math.max(1.2, 5.5 - i * 0.45));
      return (trail[i] - lean) * (0.5 + i * 0.12) * 0.35 + 0.02 + Math.sin(a.t * 2.4 - i * 0.7) * 0.02 * idle;
    });
    ownShape(bends, own);
    if (holdK > 0.001 && a.holding) {
      // Where they are, in its own frame (its foot is set 2 down as it stands), to their middle.
      const f = a.holding.from;
      heldShape(a.holding.across * a.scale, (a.holding.up + 0.5) * a.scale + 2, hold, f ? new THREE.Vector3(f.side * a.scale, f.up * a.scale + 2, f.across * a.scale) : undefined);
    }
    segs.forEach((g, i) => {
      const o = own[i];
      const h = holdK > 0.001 && a.holding ? hold[i] : o;
      v.copy(o.at).lerp(h.at, holdK);
      g.part.joint.position.copy(v);
      q.setFromUnitVectors(UP_Y, o.dir);
      q2.setFromUnitVectors(UP_Y, h.dir);
      g.part.skin.quaternion.copy(q).slerp(q2, holdK);
      g.part.skin.scale.set(1, (o.len + (h.len - o.len) * holdK) / g.len, 1);
    });
  };
  return { parts: [body, ...segs.map((g) => g.part)], animate, clean: true, tentacle: true, reshapes: true, ownFall: 0, holdReached: () => holdK };
}
