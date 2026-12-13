// The water elemental.

import * as THREE from "three";
import type { Look } from "../looks";
import { bubbleAt, dropAt, makeSpray, sway, throwSpray, waterShades } from "../waterBody";
import { Act, Anim, CAST, Keys, SWING, along } from "./acts";
import { lengthwise } from "./beastKit";
import { Pt, Ring, sym } from "./geometry";
import { ringAt } from "./head";
import { HALF_PI } from "./palette";
import { Part } from "./part";
import { ACT_HIT, ACT_OVER, FLINCH } from "./poses";
import { Rig } from "./rig";

/**
 * A water elemental (Water Elemental Form: drawn in place of whoever is in it), facing +z: a body of living seawater.
 * It stands out of a whirl of three counter-turning tiers, foam crests curling round their rims, and rises through a
 * hip, a waist and a broad chest (each a piece of its own, so a ripple climbs it) to a rounded head with a breaking
 * crest of foam, slit eyes of pale light (no mouth), a bright heart of light on its chest tinted by the
 * hero within. Its arms are surges of water in three links, ending in broad fists with drips off their knuckles; foam
 * bands turn about its hips and chest, and bubbles swell up its sides. It never stops flowing; it glides, leaning into
 * the way it goes, the whirl spinning faster; it rears up and crashes down for a blow (Water Slam), gathers and
 * thrusts a jet from its fists with a ring of foam spinning out of its feet for a spell (Gush, Whirlpool, Water Whip), and
 * ripples and throws spray when hit. Down, it sinks into a puddle.
 */
export function waterElemental(top: THREE.Group, look?: Look): Rig {
  const w = waterShades(look?.accent);
  const parts: Part[] = [];
  const part = (parent: THREE.Object3D, x: number, y: number, z: number) => (parts[parts.length] = new Part(parent, x, y, z));
  const at = (a: number, r: number, y: number): Pt => [Math.sin(a) * r, y, Math.cos(a) * r];
  const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
  // It is modelled 16 units to the crown; drawn half again as big, it stands a head over a person (22).
  const BIG = 1.5;

  // The whirl it stands in: three tiers, each turning its own way, with a curling crest of foam round the rim (trailing
  // the way it turns), and a ring of foam on the ground that breathes out and in.
  const tiers = [
    { y: 0, r0: 4.9, r1: 4.2, h: 1.3, color: w.abyss, crest: w.shallow, n: 6, speed: 2.1 },
    { y: 1.0, r0: 4.2, r1: 3.4, h: 1.5, color: w.deep, crest: w.crest, n: 5, speed: -2.9 },
    { y: 2.2, r0: 3.4, r1: 2.7, h: 1.4, color: w.mid, crest: w.foam, n: 5, speed: 3.6 },
  ].map((tier, k) => {
    const p = part(top, 0, tier.y, 0);
    const mid = (tier.r0 + tier.r1) / 2;
    p.loft(tier.color, [[0, tier.r0, tier.r0], [tier.h * 0.5, mid + 0.25, mid + 0.25], [tier.h, tier.r1, tier.r1]], 7);
    const trail = -Math.sign(tier.speed);
    for (let i = 0; i < tier.n; i++) {
      const a = ((i + (k % 2) * 0.5) / tier.n) * Math.PI * 2 + k;
      const half = 0.3;
      p.shape(tier.crest, [at(a - half, mid + 0.2, 0.2), at(a + half, mid + 0.2, 0.2), at(a, mid - 0.9, tier.h * 0.5), at(a + trail * 0.6, mid + 0.4, tier.h + 0.9 + (i % 2) * 0.5)]);
    }
    return { p, speed: tier.speed };
  });
  const wake = part(top, 0, 0, 0);
  wake.ring(w.foam, 5.3, 0.2, 0, 0.25, 0, [HALF_PI, 0, 0]);
  for (let i = 0; i < 7; i++) wake.ball(w.foam, 0.4 + (i % 3) * 0.15, Math.sin(i * 0.9) * 5.3, 0.3, Math.cos(i * 0.9) * 5.3, 0);

  // Hips, waist and chest, one on the other, each swaying a beat behind the one below.
  const hipRings: Ring[] = [[-2.2, 2.7, 2.4], [-0.6, 3.2, 2.8], [1.2, 2.9, 2.5], [2.6, 2.4, 2.1]];
  const waistRings: Ring[] = [[-2.6, 2.4, 2.1], [-0.8, 2.2, 1.9], [1, 2.5, 2.2], [2.6, 3, 2.5]];
  const chestRings: Ring[] = [[-2.4, 2.8, 2.3], [-0.3, 3.5, 2.7], [1.5, 3.9, 2.8], [2.7, 3.1, 2.4], [3.5, 1.8, 1.6], [3.9, 1.4, 1.3]];
  const hips = part(top, 0, 2.2, 0);
  hips.loft(w.deep, hipRings, 8);
  const waist = part(hips.joint, 0, 2.8, 0);
  waist.loft(w.mid, waistRings, 8);
  const chest = part(waist.joint, 0, 2.8, 0);
  chest.loft(w.shallow, chestRings, 8);
  const column = [hips, waist, chest];
  // Foam bands, a circle a little inside the body's breadth, so the foam churns out of it and back; they turn.
  const band = (parent: Part, y: number, r: number, color: string, n: number) => {
    const p = part(parent.joint, 0, y, 0);
    p.ring(color, r, 0.3, 0, 0, 0, [HALF_PI, 0, 0]);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + y;
      p.ball(color, 0.5 + (i % 2) * 0.3, Math.sin(a) * r, 0.1, Math.cos(a) * r, 0, [1, 0.8, 1]);
    }
    return p;
  };
  const bands = [
    { p: band(hips, -0.2, 3.1, w.crest, 5), speed: -1.7 },
    { p: band(chest, 0.9, 3.3, w.foam, 6), speed: 1.4 },
    { p: band(chest, 2.9, 2.4, w.crest, 4), speed: -2.3 },
  ];
  // Broad swells for shoulders, foam on them and across the chest; the bright heart on its front, ringed in foam.
  for (const s of [-1, 1]) {
    chest.ball(w.shallow, 1.9, s * 3.7, 1.7, 0, 1);
    chest.shape(w.foam, [[s * 2.2, 3.1, 0.2], [s * 5.4, 2.4, 0.6], [s * 3.2, 3.8, -0.6], [s * 3.6, 3.3, 1.2]]);
  }
  chest.ball(w.crest, 1, 0, 0.2, 2.2, 0, [2, 0.4, 0.5]);
  const core = part(chest.joint, 0, 0.5, 2.15);
  core.glowBall(w.glow, 1.15);
  core.ring(w.foam, 1.7, 0.18, 0, 0, 0.1);
  // The head: a round of water with a breaking crest of foam and eyes of slit light; no mouth.
  const head = part(chest.joint, 0, 4.9, 0.2);
  head.ball(w.shallow, 2.1, 0, 0, 0, 1, [1.05, 1.08, 0.95]);
  head.shape(w.foam, sym([[0.3, 1.5, -2], [0.3, 1.9, 0.8], [0.25, 3.3, 2.4], [0.2, 1.8, 2.2]]));
  head.ball(w.crest, 0.9, 0, 2.1, -1, 0, [0.7, 1.2, 1.5]);
  head.ball(w.crest, 0.6, 0, 2.7, 0.7, 0);
  for (const s of [-1, 1]) {
    // Slanting down to the middle (inner ends low), so it glares rather than droops.
    head.glowBox(w.glow, 1.1, 0.45, 0.45, s * 0.85, 0.35, 2, [0, 0, s * 0.3]);
    head.ball(w.foam, 0.4, s * 2.2, -0.2, 0.2, 0, [0.6, 1.8, 1]);
  }
  // Bubbles that swell out of the water as they climb a piece of the column and pop at the top of it.
  const bubbles = column.flatMap((seg, i) => {
    const rings = [hipRings, waistRings, chestRings][i];
    return [0, 1].map((j) => {
      const b = part(seg.joint, 0, 0, 0);
      b.glowBall(w.bubble, 0.42 + j * 0.12);
      return { p: b, rings, phase: i * 0.31 + j * 0.5 };
    });
  });

  // Its arms: a swell from the shoulder, a surge down the forearm, and a broad fist, each link its own joint.
  const arm = (s: number) => {
    const up = part(chest.joint, s * 4.1, 1.6, 0);
    up.ball(w.shallow, 1.5, s * 0.2, -1.6, 0.1, 1, [1, 1.35, 1]);
    const fore = part(up.joint, s * 0.4, -3.1, 0.2);
    fore.ball(w.mid, 1.45, 0, -1, 0.2, 1, [1, 1.4, 1]);
    fore.shape(w.crest, [[s * 1.3, 0.2, -0.6], [s * 1.9, -1, 0.4], [s * 1.2, -2.2, 0.2], [s * 0.4, -0.6, 0.9]]);
    const hand = part(fore.joint, s * 0.1, -2.5, 0.3);
    hand.ball(w.shallow, 1.75, 0, -0.9, 0.2, 1, [1.1, 1.15, 1.3]);
    hand.ball(w.foam, 0.6, 0, -1.2, 1.55, 0, [2, 1, 1]);
    for (const [fx, fz] of [[-0.9, 0.5], [0, 0.9], [0.9, 0.4]]) hand.cone(w.crest, 0.45, 2, fx, -2.6, fz, 5, [Math.PI + 0.1, 0, 0]);
    return { s, up, fore, hand };
  };
  const arms = [arm(1), arm(-1)];

  // A jet it thrusts from its fists, and the ring of foam it throws out of its feet: unseen but at a spell or a blow.
  const jet = part(top, 0, 8.2, 2.2);
  lengthwise(jet, w.crest, [[0, 0.7, 0.7], [3, 1.5, 1.5], [8, 2.3, 2.3], [13, 1.4, 1.4], [15, 0.2, 0.2]], 6);
  for (const z of [3, 7.5, 11]) jet.ball(w.foam, 0.7, 1.4, 0, z, 0);
  const surge = part(top, 0, 0.6, 0);
  surge.ring(w.foam, 3.6, 0.35, 0, 0, 0, [HALF_PI, 0, 0]);
  surge.ring(w.crest, 2.4, 0.25, 0, 0.2, 0, [HALF_PI, 0, 0]);
  for (let i = 0; i < 6; i++) surge.ball(w.foam, 0.6, Math.sin(i * 1.05) * 3.6, 0.2, Math.cos(i * 1.05) * 3.6, 0);
  // Spray flung off it.
  const spray = makeSpray(10, 7);
  const drops = spray.drops.map((d, i) => ({ d, p: (() => {
    const p = part(top, 0, 0, 0);
    p.glowBall(w.bubble, 0.5 + (i % 3) * 0.15);
    return p;
  })() }));

  // How it moves now (eased, so a start and a stop flow), how far it has sunk, and the turn of each spinning piece.
  let lastT = 0;
  let moving = 0;
  let level = 1;
  const turn = [0, 0, 0];
  const bandTurn = [0, 0, 0];
  let seen = -1;
  let thrown = false;
  /** One value of a blow: along `pre` (0 to 1 of the way to the hit), then along `post` (0 to 1 of the way from the hit to its end). */
  const blow = (pre: Keys, post: Keys, t: number, hit: number, over: number) => (t < hit ? along(pre, t / hit) : along(post, (t - hit) / Math.max(0.01, over - hit)));
  const BLOW = {
    pitch: [[[0, 0.1], [0.62, -3], [1, -1]], [[0, -1], [0.3, -1.1], [1, 0.1]]] as const,
    lean: [[[0, 0], [0.62, -0.4], [1, 0.55]], [[0, 0.55], [0.3, 0.45], [1, 0]]] as const,
    rise: [[[0, 0], [0.62, 1.6], [1, -0.8]], [[0, -0.8], [0.3, -0.5], [1, 0]]] as const,
    shove: [[[0, 0], [0.62, -0.6], [1, 1.8]], [[0, 1.8], [0.3, 1.4], [1, 0]]] as const,
    bend: [[[0, 0.3], [0.62, 0.5], [1, 0.1]], [[0, 0.1], [1, 0.3]]] as const,
  };
  const BLOWS = new Set<Act["kind"]>(["strike", "stab", "pounce", "heavy", "twin", "slices", "slam"]);
  const SPELL = { pitch: [[0, 0.1], [0.3, 0.9], [0.44, -1.5], [0.7, -1.4], [0.88, 0.1]] as Keys, lean: [[0, 0], [0.3, -0.3], [0.44, 0.4], [0.7, 0.3], [0.88, 0]] as Keys, twist: [[0, 0], [0.3, -0.6], [0.44, 0.35], [0.88, 0]] as Keys, rise: [[0, 0], [0.3, 1], [0.44, -0.4], [0.88, 0]] as Keys, jet: [[0, 0], [0.42, 0], [0.5, 1], [0.7, 0.85], [0.88, 0]] as Keys, sweep: [[0, 0], [0.3, 0.5], [0.44, -0.5], [0.7, -0.2], [0.88, 0]] as Keys };

  const animate = (a: Anim) => {
    const t = a.t;
    const dt = Math.min(0.1, Math.max(0, t - lastT));
    lastT = t;
    moving += ((Math.abs(a.swing) > 0.1 ? 1 : 0) - moving) * Math.min(1, dt * 7);
    level += ((a.lying ? (a.down ? 0.1 : 0.28) : 1) - level) * Math.min(1, dt * (a.lying ? 8 : 5));

    // What it is doing: lean (forward is above 0), twist, how far it rears up, shoved ahead, and its arms (pitch, elbow bend, roll out, sweep across).
    let lean = a.breath * 0.03 + moving * 0.16;
    let twist = 0;
    let rise = 0;
    let shove = 0;
    let pitch: number | null = null;
    let bend = 0.3;
    let sweep = 0;
    let jetK = 0;
    let surgeAge = -1;
    let surgeMax = 3;
    let spin = 1 + moving * 0.8;
    let wobble = 0;
    const act = a.lying ? null : a.act;
    if (act) {
      if (act.n !== seen) {
        seen = act.n;
        thrown = false;
      }
      if (BLOWS.has(act.kind)) {
        // Rears up overhead and crashes down: a ring of foam bursts out from where it lands, and spray.
        const hit = ACT_HIT[act.kind as keyof typeof ACT_HIT] ?? SWING.hit;
        const over = ACT_OVER[act.kind];
        const [P, L, R, S, B] = [BLOW.pitch, BLOW.lean, BLOW.rise, BLOW.shove, BLOW.bend].map((k) => blow(k[0], k[1], act.t, hit, over));
        pitch = P;
        lean += L;
        rise = R;
        shove = S;
        bend = B;
        surgeAge = act.t - hit;
        surgeMax = 2.4;
        spin += act.t > hit ? 1.5 * (1 - clamp01((act.t - hit) / 0.5)) : 0;
        if (!thrown && act.t >= hit) {
          thrown = true;
          throwSpray(spray, t, new THREE.Vector3(0, 2, 3.6), 1.3, 1.2, 11);
        }
      } else if (act.kind === "cast") {
        // Gathers back, then thrusts: a jet shoots from its fists, and the whirl at its feet spins out wide.
        const c = act.t;
        pitch = along(SPELL.pitch, c);
        lean += along(SPELL.lean, c);
        twist = along(SPELL.twist, c);
        rise = along(SPELL.rise, c);
        sweep = along(SPELL.sweep, c);
        jetK = along(SPELL.jet, c);
        surgeAge = c - CAST.emit;
        surgeMax = 4;
        spin += 4 * clamp01(c / CAST.emit) * (c < CAST.emit + 0.3 ? 1 : 0.3);
        if (!thrown && c >= CAST.emit) {
          thrown = true;
          throwSpray(spray, t, new THREE.Vector3(0, 8.2, 3.2), 0.4, 0.3, 16);
        }
      } else if (act.kind === "hit") {
        // Knocked back, and rippling like jelly, spray thrown off it all round.
        lean += along(FLINCH.lean, act.t) * 1.4;
        wobble = Math.sin(act.t * 42) * 0.11 * (1 - act.t / FLINCH.over);
        if (!thrown) {
          thrown = true;
          throwSpray(spray, t, new THREE.Vector3(0, 7.6, 0), Math.PI, 1, 8);
        }
      }
    }

    // The whirl and the foam bands turn, faster as it moves or strikes; the whole body flows.
    tiers.forEach((tier, i) => {
      turn[i] += dt * tier.speed * spin;
      tier.p.joint.rotation.set(-moving * 0.07 * (i + 1) + lean * 0.2, turn[i], sway(t, i, 0.03, 1.2));
    });
    bands.forEach((b, i) => {
      bandTurn[i] += dt * b.speed * spin;
      b.p.joint.rotation.set(sway(t, i * 2, 0.12, 1.1), bandTurn[i], sway(t + 2, i, 0.1, 0.9));
    });
    wake.joint.scale.set(1 + sway(t, 0, 0.05, 1.3) + moving * 0.1, 1, 1 + sway(t, 0, 0.05, 1.3) + moving * 0.1);
    column.forEach((seg, i) => {
      seg.joint.rotation.set(lean / 3 + sway(t, i, 0.05, 1, 1) + (i === 2 ? wobble : 0), twist / 3, sway(t + 1.3, i, 0.06) + a.swing * 0.05 * moving - wobble * (i - 1) * 0.5);
      const pulse = 1 + sway(t + i, i, 0.035, 1.3) + wobble * (i % 2 ? 1 : -1);
      seg.joint.scale.set(pulse, 1 + sway(t, i + 2, 0.045, 1.1) - wobble * 0.5, pulse);
    });
    for (const b of bubbles) {
      const q = bubbleAt(t, b.phase);
      const y = -1.8 + q.k * 4;
      const r = ringAt(b.rings, y);
      b.p.joint.position.set(Math.sin(q.around) * r.rx * 0.96, y, Math.cos(q.around) * r.rz * 0.96);
      b.p.joint.scale.setScalar(0.001 + q.size);
    }
    core.joint.scale.setScalar(1 + sway(t, 0, 0.12, 1.8) + (act && act.kind === "cast" ? 0.35 * jetK : 0));
    head.joint.rotation.set(-lean * 0.7 + a.breath * 0.04 + (pitch !== null && pitch < -2 ? -0.25 : 0), sway(t, 0, 0.12, 0.4, 0) + twist * 0.5, sway(t, 1, 0.05, 0.9));

    // Arms: swinging against each other as it glides, flowing as it stands, thrown as it strikes.
    arms.forEach((m, i) => {
      const flow = sway(t, i * 2 + 1, 0.1, 0.8);
      const p = pitch !== null ? pitch : 0.1 + flow - m.s * a.swing * 0.55 * moving;
      m.up.joint.rotation.set(p, m.s * sweep * 0.8, m.s * (0.2 + sway(t + i, 0, 0.06, 1.4) + (pitch !== null ? sweep * 0.5 : 0)));
      m.fore.joint.rotation.set(-(bend + sway(t, i * 2 + 2, 0.12, 1.6, 0.5)), 0, m.s * sway(t, i, 0.08, 1.3));
      m.hand.joint.rotation.set(-0.2 * bend + sway(t, i * 2 + 3, 0.15, 1.9, 0.6), 0, m.s * sway(t, i + 3, 0.1, 1.5, 0.4));
    });

    jet.joint.rotation.z = t * 12;
    jet.joint.scale.set(0.2 + jetK * 0.8, 0.2 + jetK * 0.8, 0.001 + jetK);
    jet.joint.position.set(0, 8.2 + rise * 0.2, 2.2 + shove * 0.4);
    // The ring of foam: out and thinning as the blow or the spell lands, then gone.
    const reach = surgeAge >= 0 && surgeAge < 0.5 ? clamp01(surgeAge / 0.45) : 1;
    const ringShown = surgeAge >= 0 && surgeAge < 0.5;
    surge.joint.scale.set(ringShown ? 0.5 + (surgeMax - 0.5) * reach : 0.001, ringShown ? 1.2 - reach : 0.001, ringShown ? 0.5 + (surgeMax - 0.5) * reach : 0.001);
    surge.joint.rotation.y = t * 5;

    for (const { d, p } of drops) {
      const at = dropAt(d, t);
      if (at) p.joint.position.set(at.x, at.y, at.z);
      p.joint.scale.setScalar(at ? 0.001 + at.size : 0.001);
    }

    // The whole of it: bobbing as it breathes, squashed as it crashes down, stretched as it rears up, sunk when felled.
    const sink = Math.max(0.08, level);
    const wide = 1 + (1 - level) * 0.55;
    top.scale.set(BIG * wide * (1 - rise * 0.03), BIG * sink * (1 + rise * 0.05), BIG * wide * (1 - rise * 0.03));
    top.position.set(0, BIG * (a.breath * 0.12 + moving * Math.abs(Math.sin(t * 5)) * 0.2), BIG * shove);
    top.rotation.set(0, 0, 0);
  };
  // It sinks and spreads in its own way (`animate`, level), never thrown about as a ragdoll.
  return { parts, animate, acts: true, clean: true, reshapes: true, ownFall: 0.5 };
}
