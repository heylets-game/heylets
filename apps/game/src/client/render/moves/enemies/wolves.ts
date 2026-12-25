// The moves of the wolf kind: the Dire Wolf, its Pack Leader, the Scarred and the Frost Wolf, and the Ember Hound.

import * as THREE from "three";
import { ENEMY_ABILITIES } from "@heylets/world";
import { PARCHMENT, SAND } from "../../fxPalette";
import { BREATHE, type Figure } from "../../figures";
import { type FigureCtx, type MoveStage, POUNCE, type FigureMove, waveReaches } from "../../figureStage";
import { CRIT_GLINT, DUST, FIRE, FIRE_DEEP, FIRE_FLASH, FLAME, HEX, ICE, ICE_CORE, ICE_DEEP, LUNGE_BITE, QUICK_BITE, ROCK_PALE, SMOKE, STREAK_EVERY, STREAK_PALE, TEETH, aheadOf, coneRows, jaws, offset } from "../../fx/enemyPieces";

/** A wolf's plain bite: a snap forward, and its jaws close on the target. */
function wolfBite(stage: MoveStage, ctx: FigureCtx) {
  stage.lunge();
  jaws(stage, ctx, QUICK_BITE, 0.3, () => {
    stage.spawnFx("burst", ctx.crit ? CRIT_GLINT : TEETH, false, { from: ctx.hitAt, to: ctx.hitAt, life: 0.18, size: [0.5, 1.2], spin: 0.5, fade: true });
    stage.jolt();
    ctx.onImpact();
  });
}

/**
 * A wolf's lunge: it gathers itself and leaps at the target (from up to 3 hexes off, if it sprang from there), kicking dust back off the ground as it goes and throwing
 * speed lines off itself the whole way through the air. Its jaws close on the target as it comes down, with a flash
 * and lines bursting out round it; the target is jolted and dust is thrown up at its feet. The wolf holds there a
 * moment, then hops back (or settles onto the hex it took). The blow is told when the jaws meet.
 */
function wolfLunge(stage: MoveStage, ctx: FigureCtx) {
  lunge(stage, ctx, false);
}

/**
 * A Pack Leader's Great Lunge: a Dire Wolf's Lunge (wolfLunge) with more weight behind it. Thicker speed lines, red
 * among the pale, stream off it through the air; where it lands the ground shakes, a shock rolling out over it with
 * dust after, a ring of dust and grit thrown up all round, a second, bigger flash and the target jolted again.
 */
function greatLunge(stage: MoveStage, ctx: FigureCtx) {
  lunge(stage, ctx, true);
}

/** A lunge (wolfLunge); `great`, a Pack Leader's (greatLunge). */
function lunge(stage: MoveStage, ctx: FigureCtx, great: boolean) {
  const { figure, hitAt, dir, crit, onImpact } = ctx;
  const flip = dir < 0;
  // Where the wolf's body is just now, wherever the leap has carried it.
  const body = () => {
    const at = figure.root.getWorldPosition(hitAt.clone());
    at.y += 0.5;
    return at;
  };
  // Away from the target, along the ground: the way what it throws off goes.
  const back = body().sub(hitAt).setY(0).normalize();
  const lands = stage.pounce();
  if (lands > 0) {
    // Off the ground: dust kicked back from its feet.
    stage.later(() => {
      const at = body();
      const feet = at.setY(at.y - 0.45);
      for (const lift of [0.15, 0.35]) stage.spawnFx("dust", SAND, !flip, { from: feet, to: feet.clone().addScaledVector(back, 0.7).setY(feet.y + lift), life: 0.4, size: [0.8, 1.4], spin: 0, fade: true });
    }, POUNCE.crouch);
    // Through the air: speed lines streaming off behind it.
    for (let s = POUNCE.crouch; s < lands; s += STREAK_EVERY) {
      stage.later(() => {
        const at = body();
        for (let i = 0; i < (great ? 3 : 2); i++) {
          const from = at.clone().setY(at.y - 0.3 + Math.random() * (great ? 0.9 : 0.65)).addScaledVector(back, 0.2 + Math.random() * 0.25);
          const color = crit ? CRIT_GLINT : great && i === 2 ? SAVAGE_RED : STREAK_PALE;
          stage.spawnFx("streak", color, flip, { from, to: from.clone().addScaledVector(back, great ? 0.8 : 0.55), life: 0.16, size: great ? [1.5, 0.9] : [1.1, 0.7], spin: 0, fade: true });
        }
      }, s);
    }
  }
  stage.later(() => {
    jaws(stage, ctx, LUNGE_BITE, 0.4, () => {
      const color = crit ? CRIT_GLINT : TEETH;
      stage.spawnFx("burst", color, false, { from: hitAt, to: hitAt, life: 0.26, size: [0.9, 2.4], spin: 0.6, fade: true });
      // Lines bursting out from where the jaws met, either side.
      for (const side of [false, true]) for (const turn of [-0.55, -0.15, 0.25, 0.6]) stage.spawnFx("streak", color, side, { from: hitAt, to: hitAt, life: 0.2, size: [0.6, 1.9], turn: side ? -turn : turn, spin: 0, fade: true });
      const feet = hitAt.clone().setY(hitAt.y - 0.45);
      for (const side of [-1, 1]) stage.spawnFx("dust", SAND, side > 0, { from: feet, to: feet.clone().setX(feet.x + side * 0.55).setY(feet.y + 0.3), life: 0.4, size: [0.6, 1.1], spin: 0, fade: true });
      stage.jolt();
      stage.later(() => stage.jolt(), 0.05);
      if (great) {
        // The ground shakes where it lands: a shock rolling out with dust after, dust and grit thrown up all round,
        // a second, bigger flash, and the target jolted again.
        const floor = feet.clone().setY(feet.y + 0.05);
        stage.wave({ at: floor, radius: 2.2, life: 0.42, color: crit ? CRIT_GLINT : PARCHMENT, width: 0.1 });
        stage.later(() => stage.wave({ at: floor, radius: 1.9, life: 0.5, color: DUST, width: 0.3 }), 0.05);
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2 + Math.random() * 0.3;
          const far = 0.7 + Math.random() * 0.4;
          stage.spawnFx("dust", DUST, Math.cos(a) < 0, { from: feet, to: offset(feet, Math.cos(a) * far, 0.2 + Math.random() * 0.3, Math.sin(a) * far * 0.6), life: 0.5 + Math.random() * 0.2, size: [0.7, 1.6], spin: 0, fade: true });
        }
        for (let i = 0; i < 7; i++) {
          const to = offset(feet, (Math.random() - 0.5) * 1.3, 0.4 + Math.random() * 0.5, (Math.random() - 0.5) * 0.4);
          stage.spawnFx("fleck", ROCK_PALE, Math.random() < 0.5, { from: feet, to, life: 0.35, size: [0.4, 0.3], spin: 0, fade: true });
        }
        stage.later(() => {
          stage.spawnFx("burst", crit ? CRIT_GLINT : SAVAGE_RED, false, { from: hitAt, to: hitAt, life: 0.3, size: [1.2, 3.1], spin: -0.5, fade: true });
          stage.jolt();
        }, 0.09);
      }
      onImpact();
    });
  }, Math.max(0, lands - LUNGE_BITE));
}

const SAVAGE_RED = "#e0322b";
const SAVAGE_DEEP = "#8f1414";

/**
 * A Pack Leader's Savage Bite: a snap forward, wide red jaws closing hard on the target. As they meet, a red flash
 * with a deeper one swelling after it, red lines bursting out either side, and the target jolted twice.
 */
function savageBite(stage: MoveStage, ctx: FigureCtx) {
  const { hitAt, crit, onImpact } = ctx;
  const red = crit ? CRIT_GLINT : SAVAGE_RED;
  const deep = crit ? CRIT_GLINT : SAVAGE_DEEP;
  stage.lunge();
  jaws(stage, ctx, LUNGE_BITE, 0.48, () => {
    stage.spawnFx("burst", red, false, { from: hitAt, to: hitAt, life: 0.24, size: [0.8, 2.3], spin: 0.6, fade: true });
    stage.later(() => stage.spawnFx("burst", deep, true, { from: hitAt, to: hitAt, life: 0.32, size: [1, 2.8], spin: -0.4, fade: true }), 0.06);
    for (const side of [false, true]) for (const [n, turn] of [-0.5, -0.1, 0.3].entries()) stage.spawnFx("streak", n === 1 ? TEETH : red, side, { from: hitAt, to: hitAt, life: 0.2, size: [0.6, 1.9], turn: side ? -turn : turn, spin: 0, fade: true });
    stage.jolt();
    stage.later(() => stage.jolt(), 0.07);
    onImpact();
  }, SAVAGE_RED);
}

/**
 * A Howl's sound waves: how far out each spreads over the ground (just past every ally 3 hexes off, its reach, at a
 * hex's width of √3 apiece), how long it takes, and how many there are, how far apart.
 */
const HOWL_WAVES = { radius: 5.6, life: 0.95, count: 5, every: 0.17 };


/**
 * A Pack Leader's Howl: it sits back on its haunches and throws its head up at the sky (figures.ts HOWL). As the howl
 * rings out, red sound waves pulse out from it one after another, rings spreading over the ground round it, with a red
 * flare at its mouth and lines bursting off its head with each wave. It
 * reaches its own side, not the other, so nobody is jolted; what it does to them is told as it rings out.
 */
function howlMove(stage: MoveStage, { figure, crit, onImpact }: FigureCtx) {
  const peak = Math.max(0, figure.howl());
  const feet = figure.root.getWorldPosition(new THREE.Vector3());
  const ground = feet.clone().setY(feet.y + 0.08);
  // Its muzzle, thrown up: about as high over its feet as its head is when it sits back.
  const mouth = () => figure.root.getWorldPosition(new THREE.Vector3()).setY(feet.y + 1.35);
  const red = crit ? CRIT_GLINT : SAVAGE_RED;
  const deep = crit ? CRIT_GLINT : SAVAGE_DEEP;
  stage.later(() => {
    const at = mouth();
    stage.spawnFx("burst", red, false, { from: at, to: at, life: 0.3, size: [0.6, 1.9], spin: 0.5, fade: true });
    for (let n = 0; n < HOWL_WAVES.count; n++) {
      stage.later(() => {
        stage.wave({ at: ground, radius: HOWL_WAVES.radius, life: HOWL_WAVES.life, color: n % 2 ? deep : red, width: 0.06 });
        // Lines bursting off its head with each wave, either side, fanned up from level: the first the fullest.
        const head = mouth();
        const turns = n === 0 ? [-0.2, 0.15, 0.5, 0.85, 1.2] : [0.1, 0.55, 1];
        for (const side of [false, true]) for (const [k, turn] of turns.entries()) stage.spawnFx("streak", k % 2 ? TEETH : n % 2 ? deep : red, side, { from: head, to: head, life: 0.22, size: n === 0 ? [0.7, 2.3] : [0.5, 1.6], turn: side ? -turn : turn, spin: 0, fade: true });
      }, n * HOWL_WAVES.every);
    }
    onImpact();
  }, peak);
}

/**
 * Where a beast's mouth is as it breathes or bites (just ahead of its middle, toward `ahead`, at its head's height):
 * near enough for what comes out of it to look as if it does.
 */
function muzzle(figure: Figure, feet: THREE.Vector3, ahead: THREE.Vector3): THREE.Vector3 {
  const box = new THREE.Box3().setFromObject(figure.root);
  const long = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
  return feet.clone().addScaledVector(ahead, long * 0.42).setY(box.min.y + (box.max.y - box.min.y) * 0.62);
}

/**
 * Frost laid over the ground in a fan (a cone's spread, `spread` radians wide) from `from` along `ahead`: it runs out
 * to `reach` over `grow` seconds, holds for `hold`, and fades over `fade`. Its step, for MoveStage.lay.
 */
function frostFan(from: THREE.Vector3, ahead: THREE.Vector3, o: { reach: number; spread: number; grow: number; hold: number; fade: number; color: string; opacity: number }) {
  return (group: THREE.Object3D) => {
    const material = new THREE.MeshBasicMaterial({ color: o.color, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
    // A sector about +x, laid flat (x stays x, y goes to -z), then turned to face the way it goes.
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(1, 28, -o.spread / 2, o.spread).rotateX(-Math.PI / 2), material);
    mesh.position.copy(from);
    mesh.rotation.y = Math.atan2(-ahead.z, ahead.x);
    mesh.renderOrder = 7;
    group.add(mesh);
    let age = 0;
    return (dt: number) => {
      age += dt;
      const k = Math.min(1, age / o.grow);
      const r = 0.2 + (o.reach - 0.2) * (1 - (1 - k) * (1 - k));
      mesh.scale.set(r, 1, r);
      const gone = Math.max(0, age - o.grow - o.hold) / o.fade;
      material.opacity = o.opacity * Math.min(1, k * 2) * Math.max(0, 1 - gone);
      if (gone < 1) return true;
      group.remove(mesh);
      mesh.geometry.dispose();
      material.dispose();
      return false;
    };
  };
}

/**
 * A Frost Breath: how far it reaches (to the far row of its cone, its reach's `spread`), how wide it spreads (a
 * three-row cone on hexes is a sixth of a turn), and how long the frost it lays stays and fades.
 */
export const FROST_BREATH = { reach: HEX * ((coneRows(ENEMY_ABILITIES.frost_breath) ?? 3) - 0.05), spread: Math.PI / 3, hold: 0.7, fade: 0.9 };

/**
 * A Frost Wolf's Frost Breath: it draws breath, front lifted and head thrown back, as cold motes are pulled in to its
 * jaws, then thrusts its head out and down and breathes (figures.ts BREATHE). A pale flash bursts at its mouth, and a
 * blast of freezing mist pours out over the whole cone, billowing wider as it goes, frost motes and glints streaming
 * through it and ice shards spat out ahead. Frost runs out over the ground under it to the far row, a paler core
 * inside it, and lies there glinting before it fades. Everyone in it is told (and flinches) as the breath reaches the
 * far row, a frost ring spreading at the end of it.
 */
function frostBreath(stage: MoveStage, { figure, hitAt, crit, onImpact }: FigureCtx) {
  const { reach, spread, hold, fade } = FROST_BREATH;
  const wait = Math.max(0, figure.strike("breathe"));
  const pour = BREATHE.pour;
  const { feet, ahead } = aheadOf(figure, hitAt);
  const ground = feet.clone().setY(feet.y + 0.07);
  const cold = crit ? CRIT_GLINT : ICE;
  const core = crit ? CRIT_GLINT : ICE_CORE;
  const deep = crit ? CRIT_GLINT : ICE_DEEP;
  // Across the way it breathes, along the ground.
  const across = new THREE.Vector3(-ahead.z, 0, ahead.x);
  /** A point `d` out along the cone, `side` of the way to its edge (-1 to 1), `up` off the ground. */
  const inCone = (d: number, side: number, up: number) => ground.clone().addScaledVector(ahead, d).addScaledVector(across, Math.tan(spread / 2) * d * side).setY(ground.y + up);
  // Drawing breath: cold motes pulled in to its jaws from all round in front of it.
  for (let s = 0; s < wait; s += 0.03) {
    stage.later(() => {
      const mouth = muzzle(figure, feet, ahead);
      const a = (Math.random() - 0.5) * Math.PI * 1.4;
      const way = ahead.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), a);
      const from = mouth.clone().addScaledVector(way, 1 + Math.random() * 0.6).setY(mouth.y + (Math.random() - 0.4) * 0.7);
      stage.spawnFx("mote", Math.random() < 0.5 ? core : cold, way.x > 0, { from, to: mouth, life: 0.26, size: [0.32, 0.1], spin: 0, fade: true });
    }, s);
  }
  stage.later(() => {
    const mouth = muzzle(figure, feet, ahead);
    stage.spawnFx("burst", core, false, { from: mouth, to: mouth, life: 0.22, size: [0.6, 1.8], spin: 0.5, fade: true });
    stage.later(() => stage.spawnFx("burst", deep, true, { from: mouth, to: mouth, life: 0.32, size: [0.7, 2], spin: -0.4, fade: true }), 0.04);
    // Frost running out over the ground to the far row, with a paler core inside it.
    stage.lay(frostFan(ground, ahead, { reach, spread, grow: pour * 0.7, hold, fade, color: cold, opacity: 0.5 }));
    stage.lay(frostFan(ground.clone().setY(ground.y + 0.01), ahead, { reach: reach * 0.8, spread: spread * 0.6, grow: pour * 0.8, hold: hold * 0.8, fade, color: core, opacity: 0.4 }));
    // The blast itself: billows of freezing mist poured out over the cone, motes and glints streaming through them,
    // all the while it breathes.
    for (let s = 0; s < pour; s += 0.022) {
      stage.later(() => {
        const from = muzzle(figure, feet, ahead);
        const side = (Math.random() * 2 - 1) * 0.9;
        const far = reach * (0.75 + Math.random() * 0.3);
        const to = inCone(far, side, 0.15 + Math.random() * 0.45);
        const left = to.x < from.x;
        stage.spawnFx("dust", Math.random() < 0.35 ? core : FROST_MIST, left, { from, to, life: 0.5 + Math.random() * 0.2, size: [0.35, 1.6 + Math.random() * 0.6], spin: (Math.random() - 0.5) * 2, fade: true });
        if (Math.random() < 0.7) stage.spawnFx("mote", Math.random() < 0.5 ? core : cold, left, { from, to: inCone(far * 0.9, side * 0.8, 0.3 + Math.random() * 0.5), life: 0.32, size: [0.4, 0.14], spin: 0, fade: true });
        if (Math.random() < 0.35) stage.spawnFx("spark", core, left, { from, to: inCone(far, side, 0.2), life: 0.38, size: [0.35, 0.15], spin: 3, fade: true });
        // Now and then a shard of ice spat out ahead.
        if (Math.random() < 0.18) stage.spawnFx("fleck", cold, left, { from, to: inCone(far, side * 0.6, 0.05), life: 0.4, size: [0.3, 0.22], spin: 4, fade: true, arc: 0.25 });
      }, s);
    }
    // It reaches the far row: everyone caught is told, and a ring of frost spreads there.
    stage.later(() => {
      stage.wave({ at: inCone(reach * 0.8, 0, 0), radius: HEX * 1.4, life: 0.55, color: cold, width: 0.14 });
      stage.jolt();
      onImpact();
    }, pour * 0.55);
    // Frost glinting on the ground where it lies, until it fades.
    for (let s = pour * 0.6; s < pour + hold; s += 0.07) {
      stage.later(() => {
        const at = inCone(0.6 + Math.random() * (reach - 0.6), Math.random() * 2 - 1, 0.05);
        stage.spawnFx("spark", Math.random() < 0.5 ? core : cold, Math.random() < 0.5, { from: at, to: offset(at, 0, 0.25, 0), life: 0.4, size: [0.35, 0.1], spin: 2, fade: true });
      }, s);
    }
  }, wait);
}

/** The freezing mist a Frost Breath billows out in: a pale, cold white. */
const FROST_MIST = "#dcefff";

/**
 * A Frost Wolf's Rime Bite: a snap forward, cold breath trailing from its jaws, jaws of ice closing on the target as
 * two pale blue arches. As they meet, a cold flash with a deeper blue swelling after it, frost streaks bursting out
 * either side, shards of ice flung off, frost glinting and drifting down, a ring of frost spreading at their feet,
 * and the target jolted.
 */
function rimeBite(stage: MoveStage, ctx: FigureCtx) {
  const { figure, hitAt, dir, crit, onImpact } = ctx;
  const cold = crit ? CRIT_GLINT : ICE;
  const core = crit ? CRIT_GLINT : ICE_CORE;
  const deep = crit ? CRIT_GLINT : ICE_DEEP;
  stage.lunge();
  for (let s = 0; s < 0.12; s += 0.03) {
    stage.later(() => {
      const from = hitAt.clone().setY(hitAt.y + (Math.random() - 0.5) * 0.4);
      stage.spawnFx("mote", core, dir < 0, { from, to: offset(from, -dir * 0.5, 0.15, 0), life: 0.25, size: [0.3, 0.1], spin: 0, fade: true });
    }, s);
  }
  jaws(stage, ctx, QUICK_BITE, 0.34, () => {
    stage.spawnFx("burst", core, false, { from: hitAt, to: hitAt, life: 0.2, size: [0.6, 1.7], spin: 0.5, fade: true });
    stage.later(() => stage.spawnFx("burst", deep, true, { from: hitAt, to: hitAt, life: 0.34, size: [0.8, 2.2], spin: -0.4, fade: true }), 0.05);
    for (const side of [false, true]) for (const [n, turn] of [-0.45, 0, 0.45].entries()) stage.spawnFx("streak", n === 1 ? core : cold, side, { from: hitAt, to: hitAt, life: 0.2, size: [0.5, 1.6], turn: side ? -turn : turn, spin: 0, fade: true });
    // Shards of ice flung off, and frost glinting, then drifting slowly down.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.random() * 0.4;
      const to = offset(hitAt, Math.cos(a) * (0.4 + Math.random() * 0.35), Math.sin(a) * 0.35 - 0.2, 0.05);
      stage.spawnFx(i % 3 ? "spark" : "fleck", i % 2 ? core : cold, Math.cos(a) < 0, { from: hitAt, to, life: 0.5 + Math.random() * 0.25, size: [0.35, 0.15], spin: 3, fade: true, arc: i % 3 ? 0 : 0.25 });
    }
    const feet = figure.root.getWorldPosition(new THREE.Vector3());
    stage.wave({ at: hitAt.clone().setY(feet.y + 0.06), radius: 1.2, life: 0.45, color: cold, width: 0.14 });
    stage.jolt();
    onImpact();
  }, ICE);
}

// ---------- a Mangey Wolf's ----------

/** The sickly colours of a festering wound: dark dried red, bile green, and the rot between. */
const FESTER_RED = "#5a1a1c";
const FESTER_GREEN = "#8fae2f";
const FESTER_ROT = "#3f4a17";

/**
 * A Mangey Wolf's Festering Bite: a snap forward heavier than a plain bite, its jaws (dark red) closing on the target
 * and then WORRYING it, a second, shorter shut a moment after the first. As they meet, a dark red flash with a
 * sickly green swell behind it, short dark streaks either side and a ring rolling out over the ground. The bite is left
 * on the target as a festering wound: two dark arches (the marks of the jaws) that linger and fade slowly, bile-green
 * motes lifting off them and a few dark drops sinking, and the target is jolted twice.
 */
function festeringBite(stage: MoveStage, ctx: FigureCtx) {
  const { figure, hitAt, dir, crit, onImpact } = ctx;
  const red = crit ? CRIT_GLINT : FESTER_RED;
  const green = crit ? CRIT_GLINT : FESTER_GREEN;
  const rot = crit ? CRIT_GLINT : FESTER_ROT;
  stage.lunge();
  // The wound: two arches where the jaws were, left on the target and fading slowly.
  const wound = () => {
    const flat = dir < 0 ? -Math.PI / 4 : Math.PI / 4;
    for (const upper of [false, true]) {
      const at = hitAt.clone().setY(hitAt.y + (upper ? 1 : -1) * 0.07);
      stage.spawnFx("slash", upper ? red : rot, dir < 0, { from: at, to: at, life: 1.1, size: [1.5, 1.2], turn: upper ? flat : flat + Math.PI, spin: 0, fade: true });
    }
    for (let i = 0; i < 6; i++) {
      stage.later(() => {
        const from = offset(hitAt, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.3, 0);
        stage.spawnFx("mote", green, Math.random() < 0.5, { from, to: offset(from, 0, 0.7 + Math.random() * 0.3, 0), life: 0.7, size: [0.3, 0.08], spin: 0, fade: true });
      }, 0.1 + i * 0.1);
    }
    for (let i = 0; i < 3; i++) {
      stage.later(() => {
        const from = offset(hitAt, (Math.random() - 0.5) * 0.4, -0.1, 0);
        stage.spawnFx("drop", red, Math.random() < 0.5, { from, to: offset(from, 0, -0.8, 0), life: 0.5, size: [0.2, 0.12], spin: 0, fade: true });
      }, 0.15 + i * 0.16);
    }
  };
  jaws(stage, ctx, LUNGE_BITE, 0.36, () => {
    stage.spawnFx("burst", red, false, { from: hitAt, to: hitAt, life: 0.22, size: [0.7, 1.9], spin: 0.5, fade: true });
    stage.later(() => stage.spawnFx("burst", green, true, { from: hitAt, to: hitAt, life: 0.4, size: [0.8, 2.2], spin: -0.4, fade: true }), 0.05);
    for (const side of [false, true]) for (const [n, turn] of [-0.45, 0, 0.45].entries()) stage.spawnFx("streak", n === 1 ? green : red, side, { from: hitAt, to: hitAt, life: 0.2, size: [0.5, 1.5], turn: side ? -turn : turn, spin: 0, fade: true });
    const feet = figure.root.getWorldPosition(new THREE.Vector3());
    stage.wave({ at: hitAt.clone().setY(feet.y + 0.06), radius: 1.15, life: 0.42, color: red, width: 0.16 });
    stage.jolt();
    wound();
    // Worried: it shakes the bite, and the jaws shut again, tighter, with the second jolt.
    stage.later(() => {
      jaws(stage, ctx, QUICK_BITE, 0.16, () => {
        stage.spawnFx("burst", rot, true, { from: hitAt, to: hitAt, life: 0.2, size: [0.5, 1.3], spin: 0.5, fade: true });
        stage.jolt();
        onImpact();
      }, red);
    }, 0.16);
  }, red);
}

/**
 * An Ember Burst: how far its fire rolls out (just past every hero its reach away: its reach's `range`, ENEMY_BURST
 * when not said), how long each ring takes, the seconds between them, and how bright its eyes and coat flare as it
 * gathers itself (`held`) and as it lets go (`flash`), back to their own over `fade` seconds (Figure.setGlow).
 */
export const EMBER_BURST = { radius: HEX * ((r) => (r.kind === "around" ? r.range : 2))(ENEMY_ABILITIES.ember_burst.reach) + 0.5, life: 0.55, apart: 0.1, held: 2.4, flash: 4, fade: 0.7 };
/** The scorched glow left on the ground round it. */
const EMBER_SCORCH = "#3a1a10";

/**
 * An Ember Hound's Ember Burst: it hunkers down, legs splayed and head low, trembling harder and harder (figures.ts
 * FLARE), as embers are drawn in to it off the ground all round, the glow in it burning brighter, and smoke curling
 * off its back. Then it springs up stiff-legged and the fire in it bursts out: a white-hot flash on it, three rings of
 * flame rolling out over the ground one after another, flame tongues licking up off the ground as the first passes,
 * embers flung out every way in arcs, a glowing scorch spread out under it and left to fade, and smoke rising after.
 * Each hero caught is jolted, with flame bursting up at their feet, as the first ring reaches them.
 */
function emberBurst(stage: MoveStage, { figure, hitAt, crit, onImpact, echo, alone }: FigureCtx) {
  const feet = figure.root.getWorldPosition(new THREE.Vector3());
  const ground = feet.clone().setY(feet.y + 0.07);
  const { radius, life, apart, held, flash, fade } = EMBER_BURST;
  const flame = crit ? CRIT_GLINT : FLAME;
  const fire = crit ? CRIT_GLINT : FIRE;
  const deep = crit ? CRIT_GLINT : FIRE_DEEP;
  // Only the first plays the burst: by the time the others are told, it has already gone out.
  const wait = echo ? 0 : Math.max(0, figure.strike("flare"));
  if (!echo) {
    // Gathering itself: embers drawn in off the ground to it, the glow in it building, smoke curling off its back.
    for (let s = 0; s < wait; s += 0.03) {
      const k = s / wait;
      stage.later(() => {
        figure.setGlow(1 + (held - 1) * k * k);
        const a = Math.random() * Math.PI * 2;
        const far = 0.9 + Math.random() * 1.4;
        const from = offset(ground, Math.cos(a) * far, 0.05, Math.sin(a) * far * 0.7);
        stage.spawnFx("mote", Math.random() < 0.5 ? flame : fire, Math.cos(a) < 0, { from, to: offset(feet, Math.cos(a) * 0.2, 0.7, Math.sin(a) * 0.15), life: 0.3, size: [0.3, 0.12], spin: 0, fade: true });
        if (Math.random() < 0.25) {
          const back = offset(feet, (Math.random() - 0.5) * 0.6, 1, 0);
          stage.spawnFx("dust", SMOKE, Math.random() < 0.5, { from: back, to: offset(back, 0, 0.6, 0), life: 0.6, size: [0.4, 1], spin: 0, fade: true });
        }
      }, s);
    }
    stage.later(() => {
      const heart = offset(feet, 0, 0.8, 0);
      stage.spawnFx("burst", crit ? CRIT_GLINT : FIRE_FLASH, false, { from: heart, to: heart, life: 0.2, size: [1, 3], spin: 0.6, fade: true });
      stage.spawnFx("burst", fire, true, { from: heart, to: heart, life: 0.36, size: [1, 3.2], spin: -0.5, fade: true });
      for (let s = 0; s <= fade; s += 0.03) stage.later(() => figure.setGlow(1 + (flash - 1) * (1 - s / fade) ** 2), s);
      stage.later(() => figure.setGlow(1), fade + 0.05);
      // Three rings of flame rolling out over the ground, and the scorch spread out under them (a fan all the way round).
      [flame, fire, deep].forEach((color, n) => stage.later(() => stage.wave({ at: ground, radius: radius * (1 - n * 0.07), life, color, width: n ? 0.2 : 0.12 }), n * apart));
      const round = new THREE.Vector3(1, 0, 0);
      stage.lay(frostFan(ground.clone().setY(ground.y - 0.01), round, { reach: radius * 0.92, spread: Math.PI * 2, grow: life * 0.8, hold: 0.5, fade: 0.9, color: crit ? CRIT_GLINT : EMBER_SCORCH, opacity: 0.45 }));
      stage.lay(frostFan(ground, round, { reach: radius * 0.85, spread: Math.PI * 2, grow: life * 0.8, hold: 0.15, fade: 0.6, color: deep, opacity: 0.3 }));
      // Flame tongues licking up off the ground as the first ring passes over it.
      for (let i = 0; i < 26; i++) {
        const a = Math.random() * Math.PI * 2;
        const far = 0.5 + Math.sqrt(Math.random()) * (radius - 0.7);
        stage.later(() => {
          const at = offset(ground, Math.cos(a) * far, 0, Math.sin(a) * far);
          stage.spawnFx("streak", Math.random() < 0.5 ? fire : flame, Math.random() < 0.5, { from: at, to: offset(at, 0, 0.55 + Math.random() * 0.45, 0), life: 0.3 + Math.random() * 0.15, size: [0.8, 0.45], turn: Math.PI / 2, spin: 0, fade: true });
          if (Math.random() < 0.5) stage.spawnFx("burst", fire, Math.random() < 0.5, { from: at, to: offset(at, 0, 0.3, 0), life: 0.28, size: [0.3, 0.8], spin: 0.5, fade: true });
        }, waveReaches(far, radius, life));
      }
      // Embers flung out every way in arcs, and heat lines bursting off it.
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + Math.random() * 0.3;
        const far = radius * (0.45 + Math.random() * 0.4);
        stage.spawnFx("fleck", i % 2 ? fire : flame, Math.cos(a) < 0, { from: offset(feet, 0, 0.7, 0), to: offset(ground, Math.cos(a) * far, 0, Math.sin(a) * far), life: 0.5 + Math.random() * 0.25, size: [0.4, 0.25], spin: 0, fade: true, arc: 0.6 + Math.random() * 0.5 });
      }
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        stage.spawnFx("streak", i % 2 ? flame : FIRE_FLASH, Math.cos(a) < 0, { from: offset(feet, 0, 0.8, 0), to: offset(feet, Math.cos(a) * 1.3, 0.8 + Math.sin(a) * 0.8, 0), life: 0.26, size: [0.7, 1.6], turn: a, spin: 0, fade: true });
      }
      // Smoke rising after, slow.
      stage.later(() => {
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + Math.random() * 0.5;
          const at = offset(ground, Math.cos(a) * radius * 0.4, 0.2, Math.sin(a) * radius * 0.3);
          stage.spawnFx("dust", SMOKE, Math.cos(a) < 0, { from: at, to: offset(at, Math.cos(a) * 0.3, 1.1, 0), life: 1.1, size: [1, 2.4], spin: 0, fade: true });
        }
      }, 0.2);
    }, wait);
  }
  if (alone) return stage.later(onImpact, wait);
  // Whoever it reaches is caught as the first ring passes under them.
  const far = Math.hypot(hitAt.x - feet.x, hitAt.z - feet.z);
  stage.later(() => {
    const at = hitAt.clone().setY(hitAt.y - 0.45);
    stage.spawnFx("burst", fire, false, { from: at, to: offset(at, 0, 0.5, 0), life: 0.32, size: [0.6, 1.6], spin: 0.5, fade: true });
    for (const side of [-1, 1]) stage.spawnFx("streak", flame, side > 0, { from: at, to: offset(at, side * 0.2, 0.7, 0), life: 0.3, size: [0.8, 0.5], turn: Math.PI / 2, spin: 0, fade: true });
    stage.jolt();
    onImpact();
  }, wait + waveReaches(far, radius, life));
}

/**
 * An Ember Hound's Searing Bite: a snap forward, smoke and embers trailing from its jaws, jaws of glowing embers
 * closing on the target as two orange arches. As they meet, a white-hot flash with a burst of fire swelling after it,
 * heat streaks either side, flame tongues licking up off the target, embers flung off in arcs, smoke curling up, a ring
 * of fire at their feet, and the target jolted.
 */
function searingBite(stage: MoveStage, ctx: FigureCtx) {
  const { figure, hitAt, dir, crit, onImpact } = ctx;
  const flame = crit ? CRIT_GLINT : FLAME;
  const fire = crit ? CRIT_GLINT : FIRE;
  stage.lunge();
  for (let s = 0; s < 0.12; s += 0.03) {
    stage.later(() => {
      const from = hitAt.clone().setY(hitAt.y + (Math.random() - 0.5) * 0.4);
      const smoke = Math.random() < 0.4;
      stage.spawnFx(smoke ? "dust" : "mote", smoke ? SMOKE : fire, dir < 0, { from, to: offset(from, -dir * 0.5, 0.2, 0), life: 0.25, size: [0.3, 0.2], spin: 0, fade: true });
    }, s);
  }
  jaws(stage, ctx, QUICK_BITE, 0.34, () => {
    stage.spawnFx("burst", crit ? CRIT_GLINT : FIRE_FLASH, false, { from: hitAt, to: hitAt, life: 0.18, size: [0.6, 1.6], spin: 0.5, fade: true });
    stage.later(() => stage.spawnFx("burst", fire, true, { from: hitAt, to: hitAt, life: 0.34, size: [0.8, 2.2], spin: -0.4, fade: true }), 0.05);
    for (const side of [false, true]) for (const [n, turn] of [-0.45, 0, 0.45].entries()) stage.spawnFx("streak", n === 1 ? FIRE_FLASH : flame, side, { from: hitAt, to: hitAt, life: 0.2, size: [0.5, 1.6], turn: side ? -turn : turn, spin: 0, fade: true });
    // Flame tongues licking up off them, one after another.
    for (let i = 0; i < 5; i++) {
      stage.later(() => {
        const at = offset(hitAt, (Math.random() - 0.5) * 0.5, -0.2 + Math.random() * 0.3, 0.05);
        stage.spawnFx("streak", Math.random() < 0.5 ? fire : flame, Math.random() < 0.5, { from: at, to: offset(at, 0, 0.5 + Math.random() * 0.3, 0), life: 0.3, size: [0.7, 0.35], turn: Math.PI / 2, spin: 0, fade: true });
      }, 0.04 + i * 0.05);
    }
    // Embers flung off in arcs, and smoke curling up after.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.random() * 0.4;
      const to = offset(hitAt, Math.cos(a) * (0.4 + Math.random() * 0.35), Math.sin(a) * 0.35 - 0.25, 0.05);
      stage.spawnFx("fleck", i % 2 ? flame : fire, Math.cos(a) < 0, { from: hitAt, to, life: 0.45 + Math.random() * 0.25, size: [0.35, 0.2], spin: 0, fade: true, arc: 0.3 });
    }
    stage.later(() => {
      for (let i = 0; i < 3; i++) {
        const at = offset(hitAt, (i - 1) * 0.25, 0.1, 0);
        stage.spawnFx("dust", SMOKE, i % 2 === 0, { from: at, to: offset(at, (i - 1) * 0.15, 0.8, 0), life: 0.8, size: [0.5, 1.3], spin: 0, fade: true });
      }
    }, 0.15);
    const feet = figure.root.getWorldPosition(new THREE.Vector3());
    stage.wave({ at: hitAt.clone().setY(feet.y + 0.06), radius: 1.2, life: 0.45, color: fire, width: 0.16 });
    stage.jolt();
    onImpact();
  }, FLAME);
}

export const moves: Record<string, FigureMove> = {
  frost_breath: { who: "frost_wolf", blurb: "Draws breath with its front lifted and head thrown back, cold motes pulled in to its jaws, then thrusts its head out low and breathes: a pale flash at its mouth, freezing mist billowing out over the whole cone with frost motes, glints and shards of ice streaming through it, frost running out over the ground to the far row and lying there glinting, and a ring of frost where it ends.", perform: frostBreath },
  ember_burst: { who: "ember_hound", blurb: "Hunkers down, legs splayed and head low, trembling harder and harder as embers are drawn in to it and the glow in it burns brighter, then springs up stiff-legged and the fire in it bursts out: a white-hot flash, three rings of flame rolling out over the ground, flames licking up as they pass, embers flung every way, a glowing scorch left under it and smoke rising after; each hero is jolted, flame bursting up at their feet, as the first ring reaches them.", perform: emberBurst },
  searing_bite: { who: "ember_hound", blurb: "A snap forward, smoke and embers trailing from its jaws, jaws of glowing embers closing on the target as two orange arches: a white-hot flash and a burst of fire, heat streaks either side, flames licking up off the target, embers flung off, smoke curling up and a ring of fire at their feet.", perform: searingBite },
  festering_bite: { who: "scarred_wolf", blurb: "A snap forward heavier than a plain bite, dark red jaws closing on the target and then worrying it, a second tighter shut after the first: a dark red flash with a sickly green swell behind it, streaks either side and a ring rolling out over the ground. The bite is left as a festering wound, two dark arches that linger and fade slowly, green motes lifting off them and dark drops sinking; the target is jolted twice.", perform: festeringBite },
  rime_bite: { who: "frost_wolf", blurb: "A snap forward, cold breath trailing from its jaws, jaws of ice closing on the target as two pale blue arches: a cold flash and a deeper blue one, frost streaks either side, shards of ice flung off, frost drifting down and a ring of frost at their feet.", perform: rimeBite },
  wolf_bite: { who: "wolf", only: ["wolf", "scarred_wolf"], blurb: "A snap forward, jaws closing on the target as two white arches.", perform: wolfBite },
  howl: { who: "pack_leader", blurb: "Sits back on its haunches and throws its head up at the sky: red sound waves pulse out one after another, rings spreading over the ground round it, a red flare at its mouth and lines bursting off its head with each wave.", perform: howlMove },
  savage_bite: { who: "pack_leader", blurb: "A snap forward, wide red jaws closing hard on the target: a red flash and a deeper one after it, red lines bursting out, and the target jolted twice.", perform: savageBite },
  great_lunge: { who: "pack_leader", blurb: "A Lunge with more weight behind it: thicker speed lines, red among them, and where it lands a shock rolling over the ground, dust and grit thrown up all round, and a second, bigger red flash.", carries: true, perform: greatLunge },
  wolf_lunge: { who: "wolf", blurb: "A crouch and a leap through the air (from up to 3 hexes off, taking the hex beside its target), dust kicked back and speed lines streaming off it the whole way, jaws snapping shut on the target with a flash as it lands.", carries: true, perform: wolfLunge },
};
