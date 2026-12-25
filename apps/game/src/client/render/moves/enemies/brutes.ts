// The moves of the great lugs: the Brute, the Ogre and the Troll.

import * as THREE from "three";
import { CRIMSON, PARCHMENT, WARM_WHITE } from "../../fxPalette";
import { type FigureCtx, type MoveStage, type FigureMove, waveReaches } from "../../figureStage";
import { CRIT_GLINT, DUST, HEX, QUICK_BITE, ROCK, ROCK_PALE, SMASH_PULSE, STREAK_EVERY, STREAK_PALE, groundSlash, jaws, offset } from "../../fx/enemyPieces";

/** A troll's Chomp: a wolf's snap forward, its jaws closing on the target as two red arches. */
function trollChomp(stage: MoveStage, ctx: FigureCtx) {
  const red = ctx.crit ? CRIT_GLINT : CRIMSON;
  stage.lunge();
  jaws(stage, ctx, QUICK_BITE, 0.3, () => {
    stage.spawnFx("burst", red, false, { from: ctx.hitAt, to: ctx.hitAt, life: 0.18, size: [0.5, 1.2], spin: 0.5, fade: true });
    stage.jolt();
    ctx.onImpact();
  }, CRIMSON);
}

/** A troll's Rake: its usual swing with a long clawed arm, leaving a red swoosh across the target. */
function trollRake(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const red = crit ? CRIT_GLINT : CRIMSON;
  const wait = figure.strike("light");
  // A creature with no swing of its own springs at the target, and the swoosh lands as it does.
  if (wait <= 0) stage.lunge();
  stage.later(() => {
    stage.spawnFx("slash", red, dir < 0, { from: hitAt, to: hitAt, life: 0.26, size: [1.3, 2.3], spin: -dir * 0.9, fade: true });
    stage.spawnFx("burst", red, dir < 0, { from: hitAt, to: hitAt, life: 0.22, size: [0.6, 1.5], spin: 0.5, fade: true });
    onImpact();
  }, Math.max(0, wait));
}

/**
 * An Ogre's Club Smash: it heaves the club right up over its head and brings it straight down on the target
 * (figures.ts SLAM). Where it lands the ground bursts like a small explosion: a flash, a pulse rolling out over the
 * ground to the hexes all round, a ring of dust thrown out and billowing up, chunks of rock flung out every way in
 * arcs, grit spraying up, and shock lines bursting out. The target is jolted twice, and the blow is told as the club
 * lands. Only the target is smashed: a hero beside it caught by the pulse just flinches (ZoneView, a `splash` hit).
 */
function clubSmash(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const wait = figure.strike("slam");
  // A creature has no slam of its own: it springs at the target, and the ground bursts as it lands.
  if (wait <= 0) stage.lunge();
  stage.later(() => {
    const ground = hitAt.clone().setY(hitAt.y - 0.45);
    const flash = crit ? CRIT_GLINT : WARM_WHITE;
    stage.spawnFx("burst", flash, false, { from: ground, to: ground, life: 0.24, size: [1, 3], spin: 0.6, fade: true });
    // The shock pulsing out over the ground to the hexes all round, where any hero beside the target is caught by it.
    const floor = ground.clone().setY(ground.y + 0.05);
    stage.wave({ at: floor, radius: SMASH_PULSE.radius, life: SMASH_PULSE.life, color: crit ? CRIT_GLINT : PARCHMENT, width: 0.1 });
    stage.later(() => stage.wave({ at: floor, radius: SMASH_PULSE.radius * 0.85, life: SMASH_PULSE.life * 1.15, color: DUST, width: 0.3 }), 0.05);
    // Shock lines bursting out from where it landed, all round.
    for (const side of [false, true]) for (const turn of [-0.7, -0.3, 0.1, 0.5]) stage.spawnFx("streak", flash, side, { from: ground, to: ground, life: 0.2, size: [0.7, 2.2], turn: side ? -turn : turn, spin: 0, fade: true });
    // A ring of dust thrown out along the ground and billowing up, then a slower cloud hanging over it.
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.random() * 0.3;
      const far = 0.7 + Math.random() * 0.35;
      const to = offset(ground, Math.cos(a) * far, 0.15 + Math.random() * 0.35, Math.sin(a) * far * 0.6);
      stage.spawnFx("dust", DUST, Math.cos(a) < 0, { from: ground, to, life: 0.45 + Math.random() * 0.2, size: [0.7, 1.6], spin: 0, fade: true });
    }
    stage.later(() => {
      for (const x of [-0.35, 0, 0.35]) {
        const at = ground.clone().setX(ground.x + x);
        stage.spawnFx("dust", DUST, x < 0, { from: at, to: at.clone().setY(at.y + 0.7), life: 0.7, size: [1.2, 2.2], spin: 0, fade: true });
      }
    }, 0.08);
    // Chunks of rock flung out every way in arcs, tumbling, and grit sprayed up between them.
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + Math.random() * 0.5;
      const far = 0.8 + Math.random() * 0.7;
      const to = offset(ground, Math.cos(a) * far, -0.05, Math.sin(a) * far * 0.6);
      const big = 0.35 + Math.random() * 0.25;
      stage.spawnFx("rock", i % 2 ? ROCK : ROCK_PALE, Math.cos(a) < 0, { from: ground, to, life: 0.4 + Math.random() * 0.2, size: [big, big * 0.8], spin: (Math.random() - 0.5) * 16, fade: false, arc: 0.4 + Math.random() * 0.5 });
    }
    for (let i = 0; i < 8; i++) {
      const to = offset(ground, (Math.random() - 0.5) * 1.4, 0.5 + Math.random() * 0.6, (Math.random() - 0.5) * 0.4);
      stage.spawnFx("fleck", ROCK_PALE, Math.random() < 0.5, { from: ground, to, life: 0.35, size: [0.4, 0.3], spin: 0, fade: true });
    }
    stage.jolt();
    stage.later(() => stage.jolt(), 0.06);
    onImpact();
  }, Math.max(0, wait));
}

/** An Ogre's Slam wave: as far as it spreads (past every hero two hexes off, ENEMY_BURST) and how long it takes. */
export const SLAM_WAVE = { radius: 3.8, life: 0.6 };

/**
 * An Ogre's Slam: it crouches, springs straight up into the air and comes down flat on its backside (figures.ts
 * SEAT_DROP). As it lands the ground pulses out from under it, a bright wave spreading over the ground with a broad
 * dusty one just behind it, and great clouds of dust rolling out after them and billowing up round it. Each hero is
 * jolted, with dust thrown up at their feet, as the wave reaches them, and the blow on them is told then.
 */
function seatSlam(stage: MoveStage, { figure, hitAt, crit, onImpact, echo, alone }: FigureCtx) {
  const feet = figure.root.getWorldPosition(new THREE.Vector3());
  const ground = feet.clone().setY(feet.y + 0.08);
  const { radius, life } = SLAM_WAVE;
  // Only the first plays the drop: by the time the others are told, it has already landed.
  const lands = echo ? 0 : Math.max(0, figure.strike("drop"));
  if (!echo) stage.later(() => {
    stage.wave({ at: ground, radius, life, color: crit ? CRIT_GLINT : PARCHMENT, width: 0.08 });
    stage.later(() => stage.wave({ at: ground, radius: radius * 0.85, life: life * 1.15, color: DUST, width: 0.3 }), 0.06);
    stage.spawnFx("burst", crit ? CRIT_GLINT : WARM_WHITE, false, { from: offset(ground, 0, 0.3, 0), to: offset(ground, 0, 0.3, 0), life: 0.24, size: [1, 3], spin: 0.6, fade: true });
    // Clouds of dust rolling out after the wave, all round, swelling as they go.
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + Math.random() * 0.25;
      const far = radius * (0.5 + Math.random() * 0.3);
      const from = offset(ground, Math.cos(a) * 0.5, 0.15, Math.sin(a) * 0.5);
      const to = offset(ground, Math.cos(a) * far, 0.25 + Math.random() * 0.25, Math.sin(a) * far);
      stage.spawnFx("dust", DUST, Math.cos(a) < 0, { from, to, life: 0.75 + Math.random() * 0.25, size: [0.9, 2.3], spin: 0, fade: true });
    }
    // And a slower cloud billowing up round its feet.
    stage.later(() => {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.random() * 0.5;
        const from = offset(ground, Math.cos(a) * 0.6, 0.1, Math.sin(a) * 0.6);
        stage.spawnFx("dust", DUST, Math.cos(a) < 0, { from, to: offset(from, Math.cos(a) * 0.4, 0.8, Math.sin(a) * 0.4), life: 1, size: [1.4, 2.8], spin: 0, fade: true });
      }
    }, 0.1);
  }, lands);
  if (alone) return stage.later(onImpact, lands);
  // Whoever it reaches is caught as the wave passes under them.
  const far = Math.hypot(hitAt.x - feet.x, hitAt.z - feet.z);
  stage.later(() => {
    const at = hitAt.clone().setY(hitAt.y - 0.45);
    for (const side of [-1, 1]) stage.spawnFx("dust", crit ? CRIT_GLINT : DUST, side > 0, { from: at, to: offset(at, side * 0.6, 0.4, 0), life: 0.45, size: [0.7, 1.4], spin: 0, fade: true });
    stage.jolt();
    onImpact();
  }, lands + waveReaches(far, radius, life));
}
const STEEL = "#dfe9ff";
/**
 * A Great Cleave's slash on the ground, laid over both rows of hexes in front of the Brute (combat.ts sweepHexes): how
 * far out its middle runs (between the near row, a hex out, and the far one, two out), how far either side of straight
 * ahead (past the middle of the near row's side hexes), how wide it is at its widest (from inside the near row's middle
 * to past the far row's), and the seconds to cut it and then to fade.
 */
export const GREAT_CLEAVE = { radius: HEX * 1.45, half: Math.PI / 3 + 0.3, width: HEX * 1.25, cut: 0.16, life: 0.55 };

/** The swing landing on one caught by a Great Cleave: a jolt as the slash reaches them. */
function cleaveHit(stage: MoveStage, { onImpact }: FigureCtx) {
  stage.jolt();
  onImpact();
}

/**
 * A Brute's Great Cleave: its great two-handed sweep from side to side (figures.ts SWEEP), carried right round
 * through both rows of hexes in front of it. As it comes across, one great steel-white slash is cut into the ground
 * over the near row and the far one together, from one side to the other (groundSlash, as a Great Bear's Rending
 * Cleave), dust kicked up along it and grit flung out past its far end. Everyone it catches is jolted as it lands.
 */
function greatCleave(stage: MoveStage, ctx: FigureCtx) {
  const { figure, hitAt, dir, crit, echo } = ctx;
  if (echo) return cleaveHit(stage, ctx);
  const wait = figure.strike("heavy");
  // A creature has no swing of its own: it springs at the target, and the sweep runs as it lands.
  if (wait <= 0) stage.lunge();
  const { radius, half, width, cut, life } = GREAT_CLEAVE;
  const feet = figure.root.getWorldPosition(new THREE.Vector3());
  const ahead = Math.atan2(hitAt.z - feet.z, hitAt.x - feet.x);
  const color = crit ? CRIT_GLINT : STEEL;
  const from = (-dir) as 1 | -1;
  const lands = Math.max(0, wait);
  stage.later(() => {
    stage.lay(groundSlash({ at: feet.clone().setY(feet.y + 0.08), radius, ahead, half, width, from, color, cut, life }));
    // Dust kicked up along it as it is cut, and grit flung on out past its far end.
    for (let i = 0; i <= 6; i++) {
      const a = ahead + half * (1 - (2 * i) / 6) * from;
      const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const at = feet.clone().addScaledVector(out, radius).setY(feet.y + 0.12);
      stage.later(() => {
        stage.spawnFx("dust", DUST, out.x < 0, { from: at, to: at.clone().addScaledVector(out, 0.5).setY(at.y + 0.35), life: 0.45, size: [0.6, 1.3], spin: 0, fade: true });
        if (i >= 4) for (let n = 0; n < 2; n++) stage.spawnFx("fleck", ROCK_PALE, out.x < 0, { from: at, to: at.clone().addScaledVector(out, 0.7 + Math.random() * 0.5).setY(at.y + 0.3), life: 0.38, size: [0.4, 0.3], spin: 0, fade: true, arc: 0.4 });
      }, (cut * i) / 6);
    }
  }, Math.max(0, lands - cut / 2));
  stage.later(() => cleaveHit(stage, ctx), lands);
}

/** A Battering Ram's charge: the least it gathers itself for, in seconds. */
export const BATTERING_RAM = { gather: 0.18 };

/**
 * A Brute's Battering Ram: it drops its shoulder and drives in at the target (figures.ts THRUST, then a spring at
 * them), dust kicked back off its heels and speed lines streaming off it. It hits like a door caving in: a big flash and a shock pulsing out over the ground,
 * shock lines bursting out ahead, and the target jolted hard. (Shoved back, it leaves a trail of dust of its own:
 * WorldRenderer.trailDust.)
 */
function batteringRam(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const flip = dir < 0;
  const color = crit ? CRIT_GLINT : WARM_WHITE;
  const feet = figure.root.getWorldPosition(new THREE.Vector3());
  // Toward the target and on past it, along the ground: the way it charges, and the way the target is driven.
  const on = hitAt.clone().sub(feet).setY(0).normalize();
  const lands = Math.max(BATTERING_RAM.gather, figure.strike("stab"));
  const heels = feet.clone().setY(feet.y + 0.12);
  for (const lift of [0.15, 0.35]) stage.spawnFx("dust", DUST, !flip, { from: heels, to: heels.clone().addScaledVector(on, -0.8).setY(heels.y + lift), life: 0.4, size: [0.8, 1.5], spin: 0, fade: true });
  stage.later(() => stage.lunge(), Math.max(0, lands - 0.12));
  for (let s = 0; s < lands; s += STREAK_EVERY) {
    stage.later(() => {
      const at = figure.root.getWorldPosition(new THREE.Vector3());
      for (let i = 0; i < 2; i++) {
        const from = at.clone().setY(at.y + 0.3 + Math.random() * 0.7).addScaledVector(on, -(0.2 + Math.random() * 0.3));
        stage.spawnFx("streak", crit ? CRIT_GLINT : STREAK_PALE, flip, { from, to: from.clone().addScaledVector(on, -0.6), life: 0.16, size: [1.1, 0.7], spin: 0, fade: true });
      }
    }, s);
  }
  stage.later(() => {
    // A big flash where the shoulder meets them, a second, slower one swelling behind it, and a shock pulsing out
    // over the ground from their feet.
    stage.spawnFx("burst", color, false, { from: hitAt, to: hitAt, life: 0.26, size: [1.2, 3.4], spin: 0.6, fade: true });
    stage.later(() => stage.spawnFx("burst", crit ? CRIT_GLINT : DUST, true, { from: hitAt, to: hitAt, life: 0.34, size: [1, 2.6], spin: -0.5, fade: true }), 0.05);
    const floor = hitAt.clone().setY(feet.y + 0.06);
    stage.wave({ at: floor, radius: 1.6, life: 0.32, color: crit ? CRIT_GLINT : PARCHMENT, width: 0.12 });
    // Shock lines bursting out ahead, the way they are going, and a few flung back the way it came.
    for (const turn of [-0.6, -0.3, 0, 0.3, 0.6]) stage.spawnFx("streak", color, flip, { from: hitAt, to: hitAt.clone().addScaledVector(on, 1.1), life: 0.24, size: [0.9, 2.4], turn, spin: 0, fade: true });
    for (const turn of [-0.4, 0.4]) stage.spawnFx("streak", color, !flip, { from: hitAt, to: hitAt.clone().addScaledVector(on, -0.5), life: 0.18, size: [0.6, 1.6], turn, spin: 0, fade: true });
    // Grit and dust thrown up off them by the blow.
    for (let i = 0; i < 6; i++) {
      const to = hitAt.clone().addScaledVector(on, 0.4 + Math.random() * 0.6).setY(hitAt.y + (Math.random() - 0.3) * 0.8);
      stage.spawnFx("fleck", ROCK_PALE, flip, { from: hitAt, to, life: 0.32, size: [0.4, 0.3], spin: 0, fade: true });
    }
    stage.jolt();
    stage.later(() => stage.jolt(), 0.06);
    stage.later(() => stage.jolt(), 0.12);
    // The dust they throw up as they are driven back is theirs, not the blow's (WorldRenderer.trailDust).
    onImpact();
  }, lands);
}

export const moves: Record<string, FigureMove> = {
  great_cleave: { who: "brute", sweeps: true, blurb: "A great two-handed sweep from side to side: one great steel-white slash is cut into the ground across both rows of hexes in front of it, dust kicked up along it and grit flung off its far end, and everyone caught is jolted.", perform: greatCleave },
  battering_ram: { who: "brute", blurb: "Drops its shoulder and charges in, dust kicked off its heels and speed lines streaming off it: a big flash, a shock pulsing over the ground, grit and shock lines bursting out ahead as it hits.", perform: batteringRam },
  slam: { who: "ogre", blurb: "Crouches, springs up into the air and lands on its backside: a wave pulses out over the ground from its feet, clouds of dust rolling out after it, and each hero is jolted as it reaches them.", perform: seatSlam },
  club_smash: { who: "ogre", blurb: "Heaves its club right up over its head and brings it straight down: the ground bursts where it lands, a pulse rolling out to the hexes round it, dust thrown out all round and chunks of rock flung every way.", perform: clubSmash },
  chomp: { who: "troll", blurb: "A snap forward, jaws closing on the target as two red arches.", perform: trollChomp },
  rake: { who: "troll", blurb: "A swing of a long clawed arm, leaving a red swoosh across the target.", perform: trollRake },
};
