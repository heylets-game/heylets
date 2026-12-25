// The Shambler's moves: roots, vines and earth.

import * as THREE from "three";
import { vineLash } from "../../fx/vineLash";
import { hexToWorld } from "../../places/placing";
import { layVineWall } from "../../fx/vineWall";
import type { FigureCtx, MoveStage, FigureMove } from "../../figureStage";
import { CRIT_GLINT, DUST, HEX, SMASH_PULSE, offset, upFigure } from "../../fx/enemyPieces";

/** What a Shambler is made of, as its moves draw it: dark wood, torn earth, moss, leaves, the pale green light in it, and thorns. */
export const SHAMBLER = { bark: "#4d3822", earth: "#5a4632", moss: "#4f6f2c", leaf: "#7fae45", sap: "#c9ffb0", thorn: "#d6c98f" };

/** Leaves and flecks of bark flung up off `at`, all round, in arcs. */
function leavesFlung(stage: MoveStage, at: THREE.Vector3, n: number, far: number, crit = false) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.6;
    const to = offset(at, Math.cos(a) * far * (0.5 + Math.random() * 0.6), 0.05, Math.sin(a) * far * 0.6 * (0.5 + Math.random() * 0.6));
    stage.spawnFx("fleck", crit ? CRIT_GLINT : i % 3 === 0 ? SHAMBLER.bark : i % 3 === 1 ? SHAMBLER.leaf : SHAMBLER.moss, Math.cos(a) < 0, { from: at, to, life: 0.55 + Math.random() * 0.3, size: [0.4, 0.25], spin: (Math.random() - 0.5) * 8, fade: true, arc: 0.7 + Math.random() * 0.7 });
  }
}

/**
 * A Shambler's Root Slam: it heaves both root-club arms up overhead and brings them straight down on the target (figures.ts
 * SLAM, both arms thrown up with it). Where they land the ground bursts: a pale green-white flash, two heavy rings of earth and moss
 * rolling out over the ground, shock lines bursting out, a ring of dust thrown out and billowing up, clods of earth and splinters of
 * root flung every way in arcs, and leaves thrown up and drifting down. The target is jolted twice, and the blow is told as the clubs land.
 */
function rootSlam(stage: MoveStage, { figure, hitAt, crit, onImpact }: FigureCtx) {
  const wait = figure.strike("slam");
  // A creature has no slam of its own: it springs at the target, and the ground bursts as it lands.
  if (wait <= 0) stage.lunge();
  stage.later(() => {
    const ground = hitAt.clone().setY(hitAt.y - 0.45);
    const flash = crit ? CRIT_GLINT : SHAMBLER.sap;
    stage.spawnFx("burst", flash, false, { from: ground, to: ground, life: 0.26, size: [1.1, 3.2], spin: 0.6, fade: true });
    const floor = ground.clone().setY(ground.y + 0.05);
    stage.wave({ at: floor, radius: SMASH_PULSE.radius * 1.1, life: SMASH_PULSE.life * 1.2, color: crit ? CRIT_GLINT : SHAMBLER.earth, width: 0.14 });
    stage.later(() => stage.wave({ at: floor, radius: SMASH_PULSE.radius * 0.9, life: SMASH_PULSE.life * 1.3, color: SHAMBLER.moss, width: 0.3 }), 0.06);
    for (const side of [false, true]) for (const turn of [-0.7, -0.3, 0.1, 0.5]) stage.spawnFx("streak", turn > 0 ? flash : SHAMBLER.leaf, side, { from: ground, to: ground, life: 0.2, size: [0.7, 2.2], turn: side ? -turn : turn, spin: 0, fade: true });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.random() * 0.3;
      const far = 0.7 + Math.random() * 0.35;
      stage.spawnFx("dust", DUST, Math.cos(a) < 0, { from: ground, to: offset(ground, Math.cos(a) * far, 0.15 + Math.random() * 0.35, Math.sin(a) * far * 0.6), life: 0.45 + Math.random() * 0.2, size: [0.7, 1.6], spin: 0, fade: true });
    }
    // Clods of earth and splinters of root flung out every way in arcs, tumbling.
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + Math.random() * 0.5;
      const far = 0.8 + Math.random() * 0.7;
      const big = 0.3 + Math.random() * 0.25;
      stage.spawnFx("rock", i % 2 ? SHAMBLER.earth : SHAMBLER.bark, Math.cos(a) < 0, { from: ground, to: offset(ground, Math.cos(a) * far, -0.05, Math.sin(a) * far * 0.6), life: 0.4 + Math.random() * 0.2, size: [big, big * 0.8], spin: (Math.random() - 0.5) * 16, fade: false, arc: 0.4 + Math.random() * 0.5 });
    }
    leavesFlung(stage, ground, 12, 1.3, crit);
    stage.jolt();
    stage.later(() => stage.jolt(), 0.06);
    onImpact();
  }, Math.max(0, wait));
}

/** Wall of Vines: seconds the vine is in the air, held on the target, and drawn back; and how long the roots it raises stand in the move before the lasting wall is the picture's. */
export const WALL_OF_VINES = { fly: 0.22, hold: 0.2, back: 0.4, rootsHold: 1.1 };

/** The six ways a hex step goes, as fight rules order them (geometry.ts HEX_DIRS), for working out which way a move is aimed. */
const HEX_WAYS = [{ q: 1, r: -1 }, { q: 1, r: 0 }, { q: 0, r: 1 }, { q: -1, r: 1 }, { q: -1, r: 0 }, { q: 0, r: -1 }];

/** The hex a world point is over (cube-rounded), the inverse of hexToWorld. */
function hexAt(p: THREE.Vector3): { q: number; r: number } {
  const r = p.z / 1.5;
  const q = p.x / Math.sqrt(3) - r / 2;
  let rq = Math.round(q);
  let rr = Math.round(r);
  const rs = Math.round(-q - r);
  const dq = Math.abs(rq - q);
  const dr = Math.abs(rr - r);
  const ds = Math.abs(rs + q + r);
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  return { q: rq, r: rr };
}

/**
 * A Shambler's Wall of Vines: a vine arm lashes out of it at the target (fx/vineLash.ts), wrapped round them a moment and
 * drawn back. It bites in a pale green flash and a scatter of thorns, the target jolted, and the blow is told as it bites.
 * Then, if it landed (a miss raises no wall), roots burst up out of the ground in an arc behind them, three hexes of it on the far side from the Shambler (the
 * hex straight behind and the one either side, as the rules lay it: combat.ts behindArc), one after another: each a flash
 * of earth thrown up, clods, leaves and dust, and a tangle of roots grown up out of it (fx/vineWall.ts, the same wall the map then keeps standing).
 * Whoever stood there is shoved clear by the fight's own forced move.
 */
function wallOfVines(stage: MoveStage, { figure, hitAt, crit, onImpact, missed, lays, leaves, handOver }: FigureCtx) {
  const { fly, hold, back, rootsHold } = WALL_OF_VINES;
  const wait = Math.max(0, figure.strike("stab"));
  if (wait <= 0) stage.lunge();
  const catchAt = hitAt.clone().setY(hitAt.y + 0.05);
  const strikes = Math.max(wait, fly);
  const green = crit ? CRIT_GLINT : SHAMBLER.sap;
  stage.lay(vineLash({ hand: () => upFigure(figure, 0.5), to: catchAt, after: strikes - fly, fly, hold, back, bark: SHAMBLER.bark, thorn: SHAMBLER.thorn }));
  stage.later(() => {
    stage.sound();
    stage.spawnFx("burst", green, false, { from: catchAt, to: catchAt, life: 0.24, size: [0.8, 2], spin: 0.6, fade: true });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.random() * 0.4;
      stage.spawnFx("fleck", SHAMBLER.thorn, Math.cos(a) < 0, { from: catchAt, to: offset(catchAt, Math.cos(a) * 0.5, Math.sin(a) * 0.4, 0.05), life: 0.3, size: [0.3, 0.15], spin: 3, fade: true });
    }
    stage.wave({ at: hitAt.clone().setY(hitAt.y - 0.4), radius: 0.9, life: 0.35, color: SHAMBLER.moss, width: 0.1 });
    stage.jolt();
    onImpact();
  }, strikes);
  // A lash that missed raises no wall (combat.ts: only one that lands does), so no roots come up.
  if (missed) return;
  // The arc behind them, away from the Shambler, snapped to the way the hexes run.
  const feet = figure.root.getWorldPosition(new THREE.Vector3());
  const toward = hitAt.clone().sub(feet).setY(0);
  const world = (d: { q: number; r: number }) => ({ x: Math.sqrt(3) * (d.q + d.r / 2), z: 1.5 * d.r });
  let way = 0;
  HEX_WAYS.forEach((d, i) => {
    const w = world(d);
    const best = world(HEX_WAYS[way]);
    if (w.x * toward.x + w.z * toward.z > best.x * toward.x + best.z * toward.z) way = i;
  });
  const target = hexAt(hitAt);
  // Where the fight raised it, if it says (a hex that could not hold it gets none); else the whole arc, as the lab plays it.
  const arc = lays ?? [-1, 0, 1].map((k) => {
    const d = HEX_WAYS[(way + k + 6) % 6];
    return { q: target.q + d.q, r: target.r + d.r };
  });
  const groundY = hitAt.y - 0.45;
  const at = (p: { q: number; r: number }) => {
    const w = hexToWorld(p);
    return new THREE.Vector3(w.x, groundY, w.z);
  };
  const erupt = strikes + 0.12;
  // In a fight the lasting wall takes over once these are fully up (it is the same wall, root for root); in the lab they stand a while and sink.
  stage.lay(layVineWall(arc, at, { after: erupt, hold: leaves ? 0 : rootsHold, ...(leaves && handOver ? { handOver } : {}) }));
  arc.forEach((hex, i) => {
    stage.later(() => {
      const spot = at(hex);
      stage.spawnFx("burst", SHAMBLER.earth, false, { from: spot, to: spot, life: 0.3, size: [0.8, 2.2], spin: 0.4, fade: true });
      stage.wave({ at: spot.clone().setY(spot.y + 0.05), radius: 1.1, life: 0.4, color: SHAMBLER.moss, width: 0.2 });
      for (let j = 0; j < 5; j++) {
        const a = (j / 5) * Math.PI * 2 + Math.random() * 0.5;
        stage.spawnFx("dust", DUST, Math.cos(a) < 0, { from: spot, to: offset(spot, Math.cos(a) * 0.6, 0.25 + Math.random() * 0.3, Math.sin(a) * 0.4), life: 0.5, size: [0.6, 1.3], spin: 0, fade: true });
        stage.spawnFx("rock", j % 2 ? SHAMBLER.earth : SHAMBLER.bark, Math.cos(a) < 0, { from: spot, to: offset(spot, Math.cos(a) * 0.7, -0.05, Math.sin(a) * 0.5), life: 0.4 + Math.random() * 0.15, size: [0.3, 0.24], spin: (Math.random() - 0.5) * 12, fade: false, arc: 0.5 + Math.random() * 0.4 });
      }
      leavesFlung(stage, spot, 6, 0.9);
      stage.jolt(0.5);
    }, erupt + i * 0.08);
  });
}

/** Lashing Tendrils: how far the tendrils reach out as they whip, the seconds each lashes out, holds and draws back, and how many there are. */
export const TENDRIL_WHIP = { reach: HEX * 1.25, fly: 0.16, hold: 0.12, back: 0.3, count: 10 };

/**
 * A Shambler's Lashing Tendrils: it shudders, arms opened wide and trembling as it gathers itself (figures.ts CHANNEL) while
 * leaves and motes of pale green light are drawn in to it, and the light in the tangle where its eyes are burns brighter.
 * Then tendrils whip out of the ground all round its feet in a ring, each a thorny strand lashing out along the ground and drawing
 * back (fx/vineLash.ts), a ring of earth and a ring of moss rolling out over the ground a hex past it, and leaves flung up. (What
 * stays round it while it lasts is the map's, ZoneView, SpellFx.tendrils; and each foe it lashes is drawn a whip of its own, SpellFx.whip.)
 */
function lashingTendrils(stage: MoveStage, { figure, crit, onImpact }: FigureCtx) {
  const feet = figure.root.getWorldPosition(new THREE.Vector3());
  const ground = feet.clone().setY(feet.y + 0.07);
  const wait = figure.strike("channel") || Math.max(0.35, figure.cast());
  const green = crit ? CRIT_GLINT : SHAMBLER.sap;
  const { reach, fly, hold, back, count } = TENDRIL_WHIP;
  // Drawn in as it gathers: leaves and motes of light from all round, and its eyes burning brighter.
  for (let s = 0; s <= wait; s += 0.03) {
    const k = s / wait;
    stage.later(() => figure.setGlow(1 + 1.6 * k * k * (3 - 2 * k) * (1 + 0.18 * Math.sin(s * 22))), s);
  }
  for (let s = 0; s < wait; s += 0.06) {
    stage.later(() => {
      const a = Math.random() * Math.PI * 2;
      const to = upFigure(figure, 0.55);
      const from = offset(to, Math.cos(a) * 2, -0.5 + Math.random() * 1.2, Math.sin(a) * 2);
      stage.spawnFx(Math.random() < 0.5 ? "mote" : "fleck", Math.random() < 0.5 ? green : SHAMBLER.leaf, Math.cos(a) < 0, { from, to, life: 0.4, size: [0.3, 0.12], spin: 2, fade: true });
    }, s);
  }
  // Let go: a ring of tendrils lashing out along the ground, one after another round the ring.
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + 0.2;
    const to = offset(ground, Math.cos(a) * reach, 0.08, Math.sin(a) * reach);
    stage.lay(vineLash({ hand: () => offset(feet, Math.cos(a) * 0.3, 0.1, Math.sin(a) * 0.3), to, after: wait + (i % 2) * 0.05, fly, hold, back, bark: SHAMBLER.bark, thorn: SHAMBLER.thorn, thick: 0.07 }));
  }
  stage.later(() => {
    stage.sound();
    stage.spawnFx("burst", green, false, { from: ground, to: ground, life: 0.3, size: [1.2, 3.2], spin: 0.5, fade: true });
    stage.wave({ at: ground, radius: reach * 1.05, life: 0.5, color: SHAMBLER.earth, width: 0.16 });
    stage.later(() => stage.wave({ at: ground, radius: reach, life: 0.55, color: SHAMBLER.moss, width: 0.3 }), 0.08);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.random() * 0.4;
      stage.spawnFx("streak", i % 2 ? green : SHAMBLER.leaf, Math.cos(a) < 0, { from: ground, to: offset(ground, Math.cos(a) * reach * 0.8, 0.1, Math.sin(a) * reach * 0.8), life: 0.25, size: [0.5, 1.3], turn: a, spin: 0, fade: true });
    }
    leavesFlung(stage, ground, 10, reach, crit);
    stage.shake?.(0.04, 0.4);
    onImpact();
  }, wait);
  // Its eyes settle back to their own light.
  stage.later(() => figure.setGlow(1), wait + 0.9);
}

export const moves: Record<string, FigureMove> = {
  root_slam: { who: "shambler", blurb: "Heaves both root-club arms up overhead and brings them straight down on the target: the ground bursts where they land, a pale green flash, two heavy rings of earth and moss rolling out over the ground, shock lines and dust thrown out, clods of earth and splinters of root flung every way and leaves thrown up and drifting down; the target is jolted twice.", perform: rootSlam },
  wall_of_vines: { who: "shambler", handsOver: true, blurb: "A vine arm lashes out at the target, thorny and writhing, and wraps round them for a moment before it draws back: a pale green flash and a scatter of thorns, the target jolted. Then roots burst up out of the ground in an arc behind them, three hexes of it one after another, each an eruption of earth, dust, clods and leaves with a tangle of roots and vines growing up out of it; anyone who stood there is shoved clear.", perform: wallOfVines },
  lashing_tendrils: { who: "shambler", blurb: "Shudders, arms opened wide and trembling, leaves and motes of pale green light drawn in to it and the light in its tangle burning brighter; then tendrils whip out of the ground all round its feet in a ring, each lashing out along the ground and drawing back, rings of earth and moss rolling out a hex past it and leaves flung up. While it lasts, tendrils writhe over the ground round its feet; each foe it lashes is whipped by a vine from it.", perform: lashingTendrils },
};
