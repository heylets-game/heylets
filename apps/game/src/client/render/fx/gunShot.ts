// What a gun shot looks like on the map, apart from the figure's own part in it: the figure levels and fires the gun it
// carries (Figure.fire), kicking and puffing smoke from the muzzle itself; the pieces here are the rest, put together
// by any move that shoots, for any shooter. A Gunner's Pistol Shot and Headshot use them; a hero's gun, or another
// enemy's, can too.
//
// - `muzzleOf`: where the shot leaves the gun, from the shooter's fist.
// - `gunShot`: the flare at the muzzle, a tracer streaking to the target, and the burst where it lands.
// - `aimLine`: a dotted line of light laid from the muzzle onto the mark, brightening as the aim steadies.
// - `dizzySwirl`: a ring of motes spiralling round a head, for a target left reeling.
//
// Each only needs what a stage lends (`later` and `spawnFx`), so it plays in a fight and in the figure lab alike. Nothing
// here is placed by hand on a body: the target's head comes from its anchors (fx/anchors.ts) and is handed in.

import * as THREE from "three";
import type { Figure } from "../figures";
import type { MoveStage } from "../signatureMoves";
import { AMBER, PALE_GOLD, SAND, WARM_WHITE, WHITE, YELLOW } from "../fxPalette";

/** The part of a stage these effects use. */
export type GunFxStage = Pick<MoveStage, "later" | "spawnFx">;

/** How a shot is drawn: the light of the powder, the tracer's speed, and how much bigger a heavy shot is. */
export const GUN_SHOT = {
  /** The flash at the muzzle, and the glow round it. */
  flash: WARM_WHITE,
  glow: AMBER,
  /** The tracer: its colour, and how fast it goes (world units a second), within the least and most time it may take. */
  tracer: PALE_GOLD,
  speed: 40,
  least: 0.07,
  most: 0.2,
  /** What a heavy shot makes bigger, and by how much. */
  heavy: 1.5,
};

/** How long a tracer takes to cover `far` world units. */
export const tracerTime = (far: number) => Math.min(GUN_SHOT.most, Math.max(GUN_SHOT.least, far / GUN_SHOT.speed));

/**
 * Where a shot leaves the gun held in a figure's right fist, a little out along `ahead` (a unit way along the ground
 * toward the target) from the fist. The figure's own flash and smoke come from the barrel's end; this is as near as the
 * fx can be told without reaching into the figure. The fist's middle if it has none (a creature has no gun).
 */
export function muzzleOf(figure: Figure, ahead: THREE.Vector3): THREE.Vector3 {
  const fist = figure.hands()?.[0];
  const at = (fist ?? figure.root).getWorldPosition(new THREE.Vector3());
  return at.addScaledVector(ahead, 0.45).setY(at.y + 0.05);
}

/** The flare as a gun goes off: a white flash with a wider glow behind it, and sparks thrown forward. `big` scales it. */
export function muzzleFlare(stage: GunFxStage, at: THREE.Vector3, ahead: THREE.Vector3, flip: boolean, big = 1) {
  stage.spawnFx("burst", GUN_SHOT.flash, flip, { from: at, to: at, life: 0.1, size: [0.55 * big, 1.1 * big], spin: 0.3, fade: true });
  stage.spawnFx("burst", GUN_SHOT.glow, !flip, { from: at, to: at, life: 0.16, size: [0.4 * big, 1.5 * big], spin: -0.4, fade: true });
  for (let i = 0; i < 3 + Math.round(2 * big); i++) {
    const out = at.clone().addScaledVector(ahead, 0.5 + Math.random() * 0.5 * big).add(new THREE.Vector3((Math.random() - 0.5) * 0.4, (Math.random() - 0.3) * 0.35, (Math.random() - 0.5) * 0.4));
    stage.spawnFx("spark", i % 2 ? GUN_SHOT.glow : GUN_SHOT.flash, flip, { from: at, to: out, life: 0.14 + Math.random() * 0.08, size: [0.22, 0.06], spin: 0, fade: true });
  }
}

/** What a ball does where it lands: a flash, sparks and chips flung back out of the mark, and dust where it was struck. `big` scales it. */
export function shotImpact(stage: GunFxStage, at: THREE.Vector3, back: THREE.Vector3, flip: boolean, crit: boolean, big = 1) {
  const colour = crit ? YELLOW : GUN_SHOT.flash;
  stage.spawnFx("burst", colour, flip, { from: at, to: at, life: 0.2, size: [0.6 * big, 1.7 * big], spin: 0.5, fade: true });
  stage.spawnFx("burst", crit ? YELLOW : GUN_SHOT.glow, !flip, { from: at, to: at, life: 0.28, size: [0.3 * big, 1.1 * big], spin: -0.6, fade: true });
  for (let i = 0; i < 4 + Math.round(3 * big); i++) {
    const out = at.clone().addScaledVector(back, 0.3 + Math.random() * 0.5 * big).add(new THREE.Vector3((Math.random() - 0.5) * 0.7 * big, (Math.random() - 0.2) * 0.6 * big, (Math.random() - 0.5) * 0.7 * big));
    stage.spawnFx(i % 3 ? "spark" : "fleck", i % 2 ? colour : SAND, flip, { from: at, to: out, life: 0.22 + Math.random() * 0.14, size: [0.24, 0.07], spin: Math.random() * 2, fade: true });
  }
  stage.spawnFx("dust", SAND, flip, { from: at, to: at.clone().addScaledVector(back, 0.35).setY(at.y + 0.25), life: 0.4, size: [0.45 * big, 1 * big], spin: 0, fade: true });
}

export interface GunShotOpts {
  /** Where the shot leaves (`muzzleOf`) and where it goes. */
  from: THREE.Vector3;
  to: THREE.Vector3;
  /** Left or right as the viewer sees it, which way the sprites are mirrored. */
  flip: boolean;
  /** A critical hit: what lands is drawn gold. */
  crit?: boolean;
  /** A heavier shot: a bigger flare, a fatter tracer and a harder burst where it lands. */
  heavy?: boolean;
  /** Runs when the ball lands, with the burst. */
  onLand?: () => void;
}

/**
 * A shot going off and landing: the flare at the muzzle, a tracer streaking at the target (a pale streak with sparks
 * thrown off behind it), and the burst where it lands. The caller times it to the figure's own shot (`Figure.fire`
 * returns the seconds until the gun goes off). Returns the seconds the ball is in the air, so a move can place what
 * follows (a jolt, the told blow) against it.
 */
export function gunShot(stage: GunFxStage, o: GunShotOpts): number {
  const big = o.heavy ? GUN_SHOT.heavy : 1;
  const way = o.to.clone().sub(o.from);
  const far = way.length();
  const ahead = way.clone().setY(0);
  if (ahead.lengthSq() < 1e-6) ahead.set(o.flip ? -1 : 1, 0, 0);
  ahead.normalize();
  muzzleFlare(stage, o.from, ahead, o.flip, big);
  const fly = tracerTime(far);
  // The streak itself, and a second behind it that is thinner and a beat late, so it reads as a line, not a dot.
  stage.spawnFx("streak", GUN_SHOT.tracer, o.flip, { from: o.from, to: o.to, life: fly, size: [1.3 * big, 1.3 * big], spin: 0, fade: false });
  stage.spawnFx("streak", GUN_SHOT.glow, o.flip, { from: o.from, to: o.to, life: fly * 1.25, size: [0.9 * big, 0.9 * big], spin: 0, fade: true });
  // Sparks left hanging along the way, thrown off the ball as it passes.
  for (let i = 1; i <= 4; i++) {
    const k = i / 5;
    const at = o.from.clone().lerp(o.to, k);
    stage.later(() => stage.spawnFx("spark", GUN_SHOT.flash, o.flip, { from: at, to: at.clone().add(new THREE.Vector3(0, -0.15 - Math.random() * 0.15, 0)), life: 0.2, size: [0.18, 0.05], spin: 0, fade: true }), fly * k);
  }
  stage.later(() => {
    shotImpact(stage, o.to, ahead.clone().negate(), o.flip, !!o.crit, big);
    o.onLand?.();
  }, fly);
  return fly;
}

export interface AimLineOpts {
  from: THREE.Vector3;
  to: THREE.Vector3;
  flip: boolean;
  /** How long the line takes to build up, in seconds. */
  over: number;
  /** The colour of the points of light, and of the glint where it ends. */
  color?: string;
  /** How many points it has. */
  points?: number;
}

/**
 * A dotted line of light laid from the muzzle onto the mark, point after point from the gun outward, each a little
 * brighter and bigger than the last, and a glint where it ends: the aim steadying. Drawn over `over` seconds, ending on the
 * glint, which is where the shot will land (the move times its shot to follow).
 */
export function aimLine(stage: GunFxStage, o: AimLineOpts) {
  const color = o.color ?? WHITE;
  const n = o.points ?? 7;
  for (let i = 0; i < n; i++) {
    const k = (i + 1) / n;
    const at = o.from.clone().lerp(o.to, k);
    stage.later(() => stage.spawnFx("mote", i % 2 ? color : GUN_SHOT.glow, o.flip, { from: at, to: at, life: Math.max(0.12, o.over * (1 - k) + 0.1), size: [0.12 + 0.12 * k, 0.1], spin: 0, fade: true }), o.over * k * 0.8);
  }
  // The glint on the mark: a cross of light that swells and dies.
  stage.later(() => stage.spawnFx("burst", color, o.flip, { from: o.to, to: o.to, life: Math.max(0.2, o.over * 0.5), size: [0.2, 0.8], spin: 0.4, fade: true }), o.over * 0.8);
}

export interface SwirlOpts {
  /** The middle of the ring: a head's top, from its anchors. */
  at: THREE.Vector3;
  flip: boolean;
  /** Its radius in world units, how many turns it makes, and how long it goes on, in seconds. */
  radius?: number;
  turns?: number;
  over?: number;
  color?: string;
}

/**
 * A ring of motes spiralling round a head and rising a little as they go, a dizzy swirl: each mote is a short curl of
 * the path, laid one after another so the whole turns about the head. No stars: only pale motes going round.
 */
export function dizzySwirl(stage: GunFxStage, o: SwirlOpts) {
  const radius = o.radius ?? 0.45;
  const turns = o.turns ?? 1.5;
  const over = o.over ?? 0.7;
  const color = o.color ?? PALE_GOLD;
  const steps = Math.round(turns * 14);
  const point = (a: number, rise: number) => o.at.clone().add(new THREE.Vector3(Math.cos(a) * radius, rise, Math.sin(a) * radius * 0.6));
  for (let i = 0; i < steps; i++) {
    const a = (i / 14) * Math.PI * 2;
    const rise = 0.08 + 0.12 * (i / steps);
    stage.later(() => stage.spawnFx("mote", i % 3 ? color : WHITE, o.flip, { from: point(a, rise), to: point(a + 0.5, rise + 0.03), life: 0.3, size: [0.22, 0.09], spin: 0, fade: true }), (over * i) / steps);
  }
}
