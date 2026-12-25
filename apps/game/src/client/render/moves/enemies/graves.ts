// The moves of the bony dead: the Skeleton, the Skeleton Archer and the Grave Hulk.

import * as THREE from "three";
import { ENEMY_ABILITIES, spreadOf } from "@heylets/world";
import { type FigureCtx, type MoveStage, type FigureMove, waveReaches } from "../../figureStage";
import { CRIT_GLINT, DUST, HEX, aheadOf, groundCracks, offset, spotWithin, upFigure, wisp } from "../../fx/enemyPieces";

/** Death's colours, for a Skeleton's Memento Mori: near black, a deep violet shadow under it, and the pale of the mark it leaves (content.ts EFFECT_INFO). */
const MORI_BLACK = "#0b0810";
const MORI_SHADE = "#2b1d3a";
const MORI_PALE = "#c4b5fd";
/** Memento Mori's dark rings: as far as they roll (past every hero beside it, its reach of 1), how long each takes, the seconds between them, and how many. */
export const MEMENTO_MORI = { radius: 2.2, life: 1.05, apart: 0.2, rings: 5 };

/**
 * A Skeleton's Memento Mori: its skull tips slowly over to one side and it starts to twitch, jerking this way and
 * that worse and worse (figures.ts SPOOK), shadow gathering into it from all round in black motes as its hollow eyes
 * glint pale violet. At its worst, still twitching: a black burst at its chest
 * with deep violet behind it, slow black rings rolling out over the ground one hex all round, one after another, each
 * thinner and more violet than the last, a dark ring through the air at its middle, and dark wisps creeping out low
 * over the ground. Each hero the first ring reaches is caught by it: black wisps circle their head with a pale flicker,
 * and they shiver. It does no harm, so there is no blow to tell, only the mark it leaves.
 */
function mementoMori(stage: MoveStage, { figure, hitAt, crit, onImpact, echo, alone }: FigureCtx) {
  const feet = figure.root.getWorldPosition(new THREE.Vector3());
  const ground = feet.clone().setY(feet.y + 0.07);
  const { radius, life, apart, rings } = MEMENTO_MORI;
  const black = MORI_BLACK;
  const shade = crit ? CRIT_GLINT : MORI_SHADE;
  const pale = crit ? CRIT_GLINT : MORI_PALE;
  // Only the first plays the gathering: by the time the others are told, it has already gone out.
  const peak = echo ? 0 : Math.max(0.35, figure.strike("spook") || figure.cast());
  if (!echo) {
    // Shadow gathering into it from all round, low and wide, as its arms open.
    for (let s = 0; s < peak; s += 0.04) {
      stage.later(() => {
        const to = upFigure(figure, 0.55 + Math.random() * 0.2);
        const a = Math.random() * Math.PI * 2;
        const from = offset(ground, Math.cos(a) * 2, 0.1 + Math.random() * 0.8, Math.sin(a) * 2);
        stage.spawnFx("mote", Math.random() < 0.7 ? black : shade, Math.cos(a) < 0, { from, to, life: 0.42, size: [0.55, 0.2], spin: 0, fade: false });
      }, s);
    }
    // Its hollow eyes glinting pale as it draws it in, quicker toward the end.
    for (let s = peak * 0.3; s < peak; s += 0.18 - 0.1 * (s / peak)) {
      stage.later(() => {
        const at = upFigure(figure, 0.86);
        stage.spawnFx("spark", pale, false, { from: at, to: offset(at, 0, 0.12, 0), life: 0.16, size: [0.3, 0.1], spin: 1.5, fade: true });
      }, s);
    }
    stage.later(() => {
      const middle = upFigure(figure, 0.55);
      stage.spawnFx("burst", black, false, { from: middle, to: middle, life: 0.5, size: [0.9, 3], spin: 0.25, fade: true });
      stage.later(() => stage.spawnFx("burst", shade, true, { from: middle, to: middle, life: 0.45, size: [0.6, 2.2], spin: -0.4, fade: true }), 0.06);
      // Slow black rings rolling out over the ground, each thinner and more violet than the last.
      for (let n = 0; n < rings; n++) {
        stage.later(() => stage.wave({ at: ground, radius: radius * (1 - n * 0.07), life, color: n < 2 ? black : n < 4 ? shade : pale, width: 0.16 - n * 0.025 }), n * apart);
      }
      // A dark ring going out level through the air at its middle.
      stage.wave({ at: middle, radius: radius * 0.85, life: life * 0.9, color: black, width: 0.06 });
      // Dark wisps creeping out low over the ground every way, curling as they go.
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2 + Math.random() * 0.3;
        const far = radius * (0.6 + Math.random() * 0.3);
        const from = offset(ground, Math.cos(a) * 0.3, 0.15 + Math.random() * 0.3, Math.sin(a) * 0.3);
        const to = offset(ground, Math.cos(a) * far, 0.1 + Math.random() * 0.35, Math.sin(a) * far);
        stage.later(() => wisp(stage, from, to, 0.3, i % 3 ? black : shade, 0.8 + Math.random() * 0.2, [0.55, 0.3]), Math.random() * 0.2);
      }
      stage.shake?.(0.02, 0.5);
    }, peak);
  }
  if (alone) return stage.later(onImpact, peak);
  // Whoever it reaches is caught as the first ring passes under them: black wisps round their head, a pale flicker.
  const far = Math.hypot(hitAt.x - feet.x, hitAt.z - feet.z);
  stage.later(() => {
    const at = offset(hitAt, 0, 0.3, 0);
    stage.spawnFx("burst", black, false, { from: at, to: at, life: 0.4, size: [0.5, 1.7], spin: 0.4, fade: true });
    stage.spawnFx("spark", pale, true, { from: at, to: offset(at, 0, 0.2, 0), life: 0.2, size: [0.35, 0.12], spin: 2, fade: true });
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const from = offset(at, Math.cos(a) * 0.45, 0.05, Math.sin(a) * 0.3);
      const to = offset(at, Math.cos(a + Math.PI * 0.8) * 0.45, 0.3, Math.sin(a + Math.PI * 0.8) * 0.3);
      wisp(stage, from, to, 0.5, k % 2 ? shade : black, 0.7, [0.4, 0.22]);
    }
    stage.jolt();
    onImpact();
  }, peak + waveReaches(far, radius, life));
}

/** A Skeleton Archer's grave-light: the pale core of it, the sickly green it glows, and the dark it fades to; and its arrow's bone and fletching. */
const GRAVE_LIGHT = { core: "#f1fbe6", light: "#a9d98c", deep: "#3c5a3a", bone: "#e8e2d0", feather: "#2a2f24" };
/**
 * A Skeleton Archer's arrows: how long one is, and how long it stands in the ground once spent. A Piercing Arrow flies as far as
 * the ability's line, flat and fast; a Bone Arrow is quicker the nearer the mark, within its least and most, a little arced.
 */
export const BONE_ARROW = {
  length: 1.3,
  stand: 0.7,
  pierce: { reach: HEX * ((spread) => (spread?.shape === "line" ? spread.length : 6))(spreadOf(ENEMY_ABILITIES.piercing_arrow)), fly: 0.3, height: 0.85 },
  shot: { perUnit: 0.05, least: 0.16, most: 0.32, arc: 0.35 },
};

/**
 * A bone arrow, point first along its own +z: a pale head, three dark feathers at the back, and a halo of grave-light round
 * it. Lay it with MoveStage.lay; `fade` (0 to 1) fades all of it out, and `dispose` lets it go.
 */
function boneArrowMesh(core: string): { arrow: THREE.Group; fade(k: number): void; dimHalo(k: number): void; dispose(): void } {
  const { length } = BONE_ARROW;
  const shapes = [
    new THREE.CylinderGeometry(0.035, 0.035, length, 5).rotateX(Math.PI / 2),
    new THREE.ConeGeometry(0.09, 0.28, 5).rotateX(Math.PI / 2).translate(0, 0, length / 2 + 0.12),
    new THREE.ConeGeometry(0.22, length * 1.15, 7).rotateX(Math.PI / 2),
    ...[0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].map((a) => new THREE.PlaneGeometry(0.14, 0.32).rotateY(Math.PI / 2).translate(0, 0.08, 0).rotateZ(a).translate(0, 0, -length / 2 + 0.16)),
  ];
  const boneMaterial = new THREE.MeshBasicMaterial({ color: GRAVE_LIGHT.bone, transparent: true });
  const tipMaterial = new THREE.MeshBasicMaterial({ color: core, transparent: true });
  const haloMaterial = new THREE.MeshBasicMaterial({ color: GRAVE_LIGHT.light, transparent: true, opacity: 0.35, depthWrite: false });
  const featherMaterial = new THREE.MeshBasicMaterial({ color: GRAVE_LIGHT.feather, side: THREE.DoubleSide, transparent: true });
  const arrow = new THREE.Group();
  arrow.add(new THREE.Mesh(shapes[0], boneMaterial), new THREE.Mesh(shapes[1], tipMaterial), new THREE.Mesh(shapes[2], haloMaterial), ...shapes.slice(3).map((g) => new THREE.Mesh(g, featherMaterial)));
  arrow.visible = false;
  return {
    arrow,
    fade: (k) => {
      for (const m of [boneMaterial, tipMaterial, featherMaterial]) m.opacity = 1 - k;
      haloMaterial.opacity = 0.35 * (1 - k);
    },
    dimHalo: (k) => (haloMaterial.opacity = 0.35 * (1 - k)),
    dispose: () => {
      for (const g of shapes) g.dispose();
      for (const m of [boneMaterial, tipMaterial, haloMaterial, featherMaterial]) m.dispose();
    },
  };
}

/** Green streaks and a dark mote shed off the back of a bone arrow at `at`, flying along `ahead`. */
function graveTrail(stage: MoveStage, at: THREE.Vector3, ahead: THREE.Vector3, core: string) {
  const tail = at.clone().addScaledVector(ahead, -BONE_ARROW.length * 0.6);
  for (let i = 0; i < 2; i++) {
    const b = offset(tail, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3);
    stage.spawnFx("streak", i ? core : GRAVE_LIGHT.light, ahead.x < 0, { from: b, to: b.clone().addScaledVector(ahead, -1.2), life: 0.2, size: [1.4, 0.4], spin: 0, fade: true });
  }
  stage.spawnFx("mote", GRAVE_LIGHT.deep, ahead.x < 0, { from: tail, to: offset(tail, 0, -0.35, 0), life: 0.5, size: [0.25, 0.1], spin: 1, fade: true });
}

/**
 * A Skeleton Archer's Bone Arrow: it draws and looses (figures.ts shoot), and a bone arrow in a faint halo of grave-light flies
 * at the target in a low arc, green motes falling off it. Where it lands, bone splinters burst off it and a curl of green
 * grave-light wisps up off the target and is gone.
 */
function boneShot(stage: MoveStage, { figure, hitAt, crit, onImpact }: FigureCtx) {
  const { perUnit, least, most, arc } = BONE_ARROW.shot;
  const loosed = figure.loose() || figure.cast();
  if (loosed <= 0) stage.lunge();
  const wait = Math.max(0.2, loosed);
  const { feet, ahead } = aheadOf(figure, hitAt);
  const core = crit ? CRIT_GLINT : GRAVE_LIGHT.core;
  const from = feet.clone().addScaledVector(ahead, 0.4).setY(feet.y + 0.85);
  const fly = Math.min(most, Math.max(least, perUnit * from.distanceTo(hitAt)));
  stage.lay((group) => {
    const look = boneArrowMesh(core);
    group.add(look.arrow);
    let age = 0;
    let trail = 0;
    const lift = (k: number) => Math.sin(k * Math.PI) * arc;
    return (dt) => {
      age += dt;
      if (age < wait) return true;
      const k = Math.min(1, (age - wait) / fly);
      const at = from.clone().lerp(hitAt, k);
      at.y += lift(k);
      look.arrow.visible = k < 1;
      look.arrow.position.copy(at);
      const next = from.clone().lerp(hitAt, Math.min(1, k + 0.05));
      next.y += lift(Math.min(1, k + 0.05));
      look.arrow.lookAt(k < 0.98 ? next : hitAt.clone().add(ahead));
      if (age >= trail) {
        trail = age + 0.02;
        graveTrail(stage, at, ahead, core);
      }
      if (k < 1) return true;
      group.remove(look.arrow);
      look.dispose();
      return false;
    };
  });
  stage.later(() => {
    stage.spawnFx("burst", GRAVE_LIGHT.light, false, { from: hitAt, to: hitAt, life: 0.22, size: [0.5, 1.3], spin: 0.4, fade: true });
    for (let i = 0; i < 7; i++) {
      const to = hitAt.clone().addScaledVector(ahead, 0.3 + Math.random() * 0.6).add(new THREE.Vector3((Math.random() - 0.5) * 0.8, (Math.random() - 0.3) * 0.7, (Math.random() - 0.5) * 0.5));
      stage.spawnFx("fleck", i % 2 ? GRAVE_LIGHT.bone : core, ahead.x < 0, { from: hitAt, to, life: 0.35, size: [0.26, 0.1], spin: (Math.random() - 0.5) * 12, fade: true, arc: 0.25 });
    }
    for (let i = 0; i < 3; i++) {
      const base = offset(hitAt, (i - 1) * 0.2, -0.1, 0);
      wisp(stage, base, offset(base, (i - 1) * 0.25, 0.8, 0), 0.4, i === 1 ? GRAVE_LIGHT.light : GRAVE_LIGHT.deep, 0.6, [0.35, 0.2]);
    }
    stage.jolt();
    onImpact();
  }, wait + fly);
}

/**
 * A Skeleton Archer's Piercing Arrow: it draws and looses (figures.ts shoot) and a bone arrow wreathed in pale green
 * grave-light flies flat and fast down the whole line, a trail of green streaks and motes behind it. Everyone along it is
 * struck together as it passes the middle: a pale flare at each, and the strength running out of them in green motes
 * sinking to the ground. It buries itself in the ground at the far end, a puff of dust and a dim ring round it, and stands
 * there a moment before it fades.
 */
function piercingArrow(stage: MoveStage, { figure, hitAt, heads, crit, onImpact }: FigureCtx) {
  const { stand } = BONE_ARROW;
  const { reach, fly, height } = BONE_ARROW.pierce;
  const loosed = figure.loose() || figure.cast();
  if (loosed <= 0) stage.lunge();
  const wait = Math.max(0.25, loosed);
  const { feet, ahead } = aheadOf(figure, hitAt);
  const core = crit ? CRIT_GLINT : GRAVE_LIGHT.core;
  const from = feet.clone().addScaledVector(ahead, 0.4).setY(feet.y + height);
  // Where it comes down: the end of the line, sunk a little into the ground, slanting in.
  const end = feet.clone().addScaledVector(ahead, reach).setY(feet.y + 0.25);
  stage.lay((group) => {
    const look = boneArrowMesh(core);
    group.add(look.arrow);
    let age = 0;
    let trail = 0;
    return (dt) => {
      age += dt;
      if (age >= wait && age < wait + fly) {
        const k = (age - wait) / fly;
        const at = from.clone().lerp(end, k * k * 0.15 + k * 0.85);
        look.arrow.visible = true;
        look.arrow.position.copy(at);
        look.arrow.lookAt(end);
        if (age >= trail) {
          trail = age + 0.015;
          graveTrail(stage, at, ahead, core);
        }
      } else if (age >= wait + fly) {
        // Stood in the ground, its halo dimming, then the whole of it fading.
        look.arrow.position.copy(end);
        look.arrow.lookAt(end.clone().add(ahead).setY(end.y - 0.35));
        const k = (age - wait - fly) / stand;
        look.dimHalo(Math.min(1, k));
        if (k > 0.6) look.fade(Math.min(1, (k - 0.6) / 0.4));
      }
      if (age < wait + fly + stand) return true;
      group.remove(look.arrow);
      look.dispose();
      return false;
    };
  });
  // Everyone along the line struck together as it passes the middle: a pale flare at each, the strength sinking out of them.
  stage.later(() => {
    for (const h of heads ?? []) {
      stage.spawnFx("burst", GRAVE_LIGHT.light, false, { from: h, to: h, life: 0.24, size: [0.45, 1.2], spin: 0.4, fade: true });
      stage.spawnFx("streak", core, ahead.x < 0, { from: h.clone().addScaledVector(ahead, -0.5), to: h.clone().addScaledVector(ahead, 0.9), life: 0.18, size: [1.6, 0.35], spin: 0, fade: true });
      for (let i = 0; i < 6; i++) {
        const off = offset(h, (Math.random() - 0.5) * 0.7, -0.1 - Math.random() * 0.4, (Math.random() - 0.5) * 0.4);
        stage.spawnFx("mote", i % 2 ? GRAVE_LIGHT.light : GRAVE_LIGHT.deep, i % 2 > 0, { from: off, to: offset(off, 0, -0.9, 0), life: 0.85, size: [0.3, 0.18], spin: 1, fade: true });
      }
    }
    stage.jolt(2);
    onImpact();
  }, wait + fly * 0.5);
  // It buries itself at the far end: dust kicked up and a dim ring.
  stage.later(() => {
    const ground = end.clone().setY(feet.y);
    stage.wave({ at: ground.clone().setY(ground.y + 0.05), radius: HEX * 0.6, life: 0.45, color: GRAVE_LIGHT.light, width: 0.1 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.random() * 0.4;
      stage.spawnFx("dust", DUST, Math.cos(a) < 0, { from: ground, to: offset(ground, Math.cos(a) * 0.5, 0.25 + Math.random() * 0.2, Math.sin(a) * 0.3), life: 0.4, size: [0.35, 0.8], spin: 0, fade: true });
    }
  }, wait + fly);
}

// ---------- a Grave Hulk's ----------

/** What a Grave Hulk's moves throw about: its bone, grave-dirt, the pale green grave-light in it, and the dry dust and heat of Desiccation. */
const HULK = { bone: "#ddd3b6", dirt: "#4a3b2c", light: "#b8f08a", pale: "#effbe0", dust: "#c9b48a", heat: "#e8c27a", steam: "#dfeef2" };
/**
 * A Grave Hulk's moves: how far Grave Roar's blast goes down its line (the ability's length) and round it (its `around`), how long
 * the blast takes to roll out; and Desiccation's reach (two hexes and a little), how long the water is drawn up, how long its
 * dry wave takes to go out, and its cracks.
 */
export const GRAVE_HULK_MOVES = {
  roar: { reach: HEX * ((spread) => (spread?.shape === "line" ? spread.length : 4))(spreadOf(ENEMY_ABILITIES.grave_roar)), ring: HEX * (spreadOf(ENEMY_ABILITIES.grave_roar)?.around ?? 1) + 0.4, roll: 0.35 },
  dry: { reach: HEX * 2.4, draw: 0.6, life: 0.5, cracks: 9, width: 0.12 },
};

/**
 * A Grave Hulk's Grave Slam: both fists heaved up overhead and driven down on the target (figures.ts pound). Where they land
 * the ground breaks: grave-dirt and chips of bone thrown up, cracks running out a little way, a dull ring of dust and a
 * pale green flicker of the grave-light in it; the view shaken.
 */
function graveSlam(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const wait = figure.strike("pound");
  if (wait <= 0) stage.lunge();
  const feet = figure.root.getWorldPosition(new THREE.Vector3());
  const floor = hitAt.clone().setY(feet.y + 0.05);
  const flip = dir < 0;
  stage.later(() => {
    stage.spawnFx("burst", crit ? CRIT_GLINT : HULK.dirt, false, { from: hitAt, to: hitAt, life: 0.3, size: [1, 2.8], spin: 0.5, fade: true });
    stage.later(() => stage.spawnFx("burst", HULK.light, true, { from: hitAt, to: hitAt, life: 0.24, size: [0.6, 1.6], spin: -0.5, fade: true }), 0.05);
    stage.lay(groundCracks(floor, { count: 6, reach: HEX * 0.8, width: 0.1, step: 0.22, wander: 0.5, fork: 0.25, start: 0.15, grow: 0.15, hold: 0.6, fade: 0.5 }));
    stage.wave({ at: floor, radius: HEX * 0.9, life: 0.35, color: crit ? CRIT_GLINT : HULK.dust, width: 0.14 });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.random() * 0.4;
      const to = offset(floor, Math.cos(a) * (0.5 + Math.random() * 0.6), 0.1, Math.sin(a) * 0.4 * (0.5 + Math.random()));
      const big = 0.2 + Math.random() * 0.2;
      stage.spawnFx(i % 3 ? "rock" : "fleck", i % 3 === 0 ? HULK.bone : HULK.dirt, flip, { from: floor, to, life: 0.4 + Math.random() * 0.2, size: [big, big * 0.8], spin: (Math.random() - 0.5) * 10, fade: false, arc: 0.5 + Math.random() * 0.5 });
    }
    stage.shake?.(0.12, 0.3);
    stage.jolt(2);
    onImpact();
  }, Math.max(0, wait));
}

/**
 * A Grave Hulk's Grave Roar: it rears back, arms flung wide (figures.ts channel), the grave-light flaring in its chest and
 * sockets, and roars. A ring of bone-dust and green shock bursts out all round it over the hexes beside it, and the blast drives
 * on down the line it faces: rings of it rolling out along the ground one after another, streaks and dust driven before it.
 * Everyone it catches, all round and down the line, is struck together as it rolls out: shaken, rings of pale green round
 * their heads and flecks of bone rattling off them.
 */
function graveRoar(stage: MoveStage, { figure, hitAt, heads, crit, onImpact }: FigureCtx) {
  const { reach, ring, roll } = GRAVE_HULK_MOVES.roar;
  const peak = Math.max(0.3, figure.strike("channel") || figure.cast());
  const { feet, ahead } = aheadOf(figure, hitAt);
  const ground = feet.clone().setY(feet.y + 0.06);
  const color = crit ? CRIT_GLINT : HULK.light;
  // The grave-light flaring up as it draws breath.
  for (let s = 0; s <= peak; s += 0.05) stage.later(() => figure.setGlow(1 + (s / peak) * 1.5), s);
  stage.later(() => figure.setGlow(1), peak + roll + 0.3);
  stage.later(() => {
    const mouth = upFigure(figure, 0.9).addScaledVector(ahead, 0.4);
    stage.spawnFx("burst", color, false, { from: mouth, to: mouth, life: 0.3, size: [0.8, 2.2], spin: 0.5, fade: true });
    // All round it, over the hexes beside it.
    stage.wave({ at: ground, radius: ring, life: roll, color: HULK.dust, width: 0.2 });
    stage.wave({ at: upFigure(figure, 0.5), radius: ring * 0.9, life: roll, color, width: 0.08 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const from = offset(ground, Math.cos(a) * 0.4, 0.2, Math.sin(a) * 0.4);
      stage.spawnFx("dust", HULK.dust, Math.cos(a) < 0, { from, to: offset(ground, Math.cos(a) * ring, 0.3 + Math.random() * 0.3, Math.sin(a) * ring), life: roll + 0.15, size: [0.4, 0.9], spin: 0, fade: true });
    }
    // Down the line: rings rolling out along it, streaks and dust driven before the blast.
    for (let n = 0; n < 4; n++) {
      const at = ground.clone().addScaledVector(ahead, (reach * (n + 1)) / 4);
      stage.later(() => stage.wave({ at, radius: HEX * (0.5 + n * 0.08), life: 0.35, color: n % 2 ? HULK.dust : color, width: 0.12 }), (roll * n) / 4);
    }
    for (let i = 0; i < 14; i++) {
      const start = mouth.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5));
      stage.later(() => stage.spawnFx(i % 3 ? "streak" : "dust", i % 3 ? color : HULK.dust, ahead.x < 0, { from: start, to: start.clone().addScaledVector(ahead, reach).setY(feet.y + 0.3 + Math.random() * 0.8), life: roll, size: [1.6, 0.5], spin: 0, fade: true }), Math.random() * 0.12);
    }
    stage.shake?.(0.06, roll + 0.2);
  }, peak);
  // Everyone it catches struck together as the blast rolls out: rattled, rings round their heads, bone flecks shaken off them.
  stage.later(() => {
    for (const h of heads ?? []) {
      stage.wave({ at: h, radius: 0.55, life: 0.3, color, width: 0.06 });
      stage.later(() => stage.wave({ at: h, radius: 0.45, life: 0.3, color: HULK.pale, width: 0.05 }), 0.1);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        stage.spawnFx("fleck", HULK.bone, Math.cos(a) < 0, { from: h, to: offset(h, Math.cos(a) * 0.5, 0.15, Math.sin(a) * 0.3), life: 0.3, size: [0.2, 0.1], spin: 10, fade: true, arc: 0.2 });
      }
    }
    stage.jolt(2);
    onImpact();
  }, peak + roll * 0.6);
}

/**
 * A Grave Hulk's Desiccation: it spreads its arms and draws, and the water all round it is pulled up off the ground in pale
 * steam and drops, streaming in to the grave-light in its chest, which burns brighter as it drinks. Then a dry wave goes out
 * from its feet two hexes all round: hot dust thrown up, the ground cracking dry as it passes, a shimmer of heat; and everyone
 * in it is struck together as it reaches its edge, dust flung up round each and the wet drawn off them in steam.
 */
function desiccation(stage: MoveStage, { figure, hitAt, crit, onImpact, echo, alone }: FigureCtx) {
  const { reach, draw, life, cracks, width } = GRAVE_HULK_MOVES.dry;
  const feet = figure.root.getWorldPosition(new THREE.Vector3());
  const ground = feet.clone().setY(feet.y + 0.06);
  const peak = echo ? draw : Math.max(draw, figure.cast());
  if (!echo) {
    // The water drawn up off the ground all round and streaming in to its chest, its grave-light flaring as it drinks.
    for (let s = 0; s < peak; s += 0.035) {
      stage.later(() => {
        const from = spotWithin(ground, reach, 0.05);
        const chest = upFigure(figure, 0.55);
        stage.spawnFx(Math.random() < 0.5 ? "drop" : "mote", Math.random() < 0.6 ? HULK.steam : "#8fc9e8", from.x < chest.x, { from, to: chest, life: 0.4, size: [0.3, 0.15], spin: 0, fade: false, arc: 0.4 });
      }, s);
      stage.later(() => figure.setGlow(1 + (s / peak) * 2), s);
    }
    stage.later(() => {
      figure.setGlow(1);
      const chest = upFigure(figure, 0.55);
      stage.spawnFx("burst", crit ? CRIT_GLINT : HULK.light, false, { from: chest, to: chest, life: 0.3, size: [0.8, 2.4], spin: 0.5, fade: true });
      // The dry wave going out from its feet: dust, heat and cracks.
      stage.wave({ at: ground, radius: reach, life, color: HULK.heat, width: 0.22 });
      stage.later(() => stage.wave({ at: ground, radius: reach * 0.92, life, color: HULK.dust, width: 0.14 }), 0.08);
      stage.lay(groundCracks(ground, { count: cracks, reach, width, step: 0.3, wander: 0.45, fork: 0.35, start: 0.4, grow: life, hold: 0.9, fade: 0.7 }));
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2 + Math.random() * 0.3;
        const far = reach * (0.5 + Math.random() * 0.45);
        const to = offset(ground, Math.cos(a) * far, 0.2 + Math.random() * 0.4, Math.sin(a) * far);
        stage.spawnFx("dust", i % 3 ? HULK.dust : HULK.heat, Math.cos(a) < 0, { from: offset(ground, Math.cos(a) * 0.5, 0.15, Math.sin(a) * 0.5), to, life: life + 0.2, size: [0.45, 1], spin: 0, fade: true });
      }
      stage.shake?.(0.04, life);
    }, peak);
  }
  if (alone) return stage.later(onImpact, peak + life * 0.8);
  // Everyone in it struck together as the wave reaches its edge: dust flung up round them and the wet drawn off them in steam.
  stage.later(() => {
    stage.spawnFx("burst", crit ? CRIT_GLINT : HULK.heat, false, { from: hitAt, to: hitAt, life: 0.25, size: [0.5, 1.5], spin: 0.4, fade: true });
    for (let i = 0; i < 5; i++) {
      const base = offset(hitAt, (Math.random() - 0.5) * 0.6, -0.2, (Math.random() - 0.5) * 0.3);
      stage.spawnFx("mote", HULK.steam, i % 2 > 0, { from: base, to: offset(base, 0, 0.9, 0), life: 0.6, size: [0.35, 0.2], spin: 0.5, fade: true });
    }
    stage.jolt();
    onImpact();
  }, peak + life * 0.8);
}

export const moves: Record<string, FigureMove> = {
  bone_arrow: { who: "skeleton_archer", blurb: "Draws and looses a bone arrow in a faint halo of pale green grave-light that flies at the target in a low arc, green motes falling off it; where it lands bone splinters burst off it and a curl of green wisps rises off the target and is gone.", perform: boneShot },
  grave_slam: { who: "grave_hulk", blurb: "Heaves both fists up overhead and drives them down on the target: grave-dirt and chips of bone thrown up, cracks running out a little way, a dull ring of dust and a pale green flicker of grave-light, and the view shaken.", perform: graveSlam },
  grave_roar: { who: "grave_hulk", blurb: "Rears back with its arms flung wide, grave-light flaring in its chest and sockets, and roars: a ring of bone-dust and green shock bursts out over the hexes all round it while the blast drives on down the line it faces in rolling rings, streaks and dust. Everyone it catches is struck together, rings of pale green round their heads and flecks of bone shaken off them.", perform: graveRoar },
  desiccation: { who: "grave_hulk", blurb: "Spreads its arms and draws: the water all round is pulled up off the ground in steam and drops and streams into its chest, the grave-light burning brighter as it drinks. Then a dry wave goes out two hexes all round, hot dust thrown up and the ground cracking dry as it passes; everyone in it is struck together, dust round them and the wet drawn off them in steam.", perform: desiccation },
  piercing_arrow: { who: "skeleton_archer", blurb: "Draws and looses a bone arrow wreathed in pale green grave-light that flies flat and fast down the whole line, green streaks and motes trailing it. Everyone along it is struck together as it passes the middle, a pale flare at each and green motes sinking off them as their strength drains away; it buries itself in the ground at the far end in a puff of dust and a dim ring, and stands there a moment before it fades.", perform: piercingArrow },
  memento_mori: { who: "skeleton", blurb: "Tips its skull slowly over to one side and starts to twitch, jerking this way and that worse and worse, as black shadow gathers into it from all round and its hollow eyes glint pale violet; at its worst, still twitching: a black burst at its chest, slow black rings rolling out over the ground one hex all round, then deep violet ones, a dark ring through the air and dark wisps creeping out low; each hero beside it gets black wisps circling their head and a shiver.", perform: mementoMori },
};
