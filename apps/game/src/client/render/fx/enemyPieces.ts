// Pieces more than one family of the enemies' own moves is made of (render/moves/enemies): colours, jaws, cracks in the
// ground, wisps, and where on a figure a thing comes from. What only one family uses is in its own file.

import * as THREE from "three";
import { type EnemyAbilityDef, spreadOf } from "@heylets/world";
import { AMBER, PALE_GOLD, SAND, YELLOW } from "../fxPalette";
import { CRACK_DARK, CRACK_EDGE, type CrackOpts, crackGeometry, crackPaths } from "../cracks";
import type { Figure } from "../figures";
import type { FigureCtx, MoveStage } from "../figureStage";

export const TEETH = "#f4efe2";
/** A critical blow's glint, on whatever the move is made of. */
export const CRIT_GLINT = YELLOW;
/** How long a lunge's jaws take to close: they meet as the wolf lands. A plain bite's are quicker. */
export const LUNGE_BITE = 0.1;
export const QUICK_BITE = 0.08;
/** Seconds between each set of speed lines thrown off a leaping wolf. */
export const STREAK_EVERY = 0.03;
export const STREAK_PALE = "#d6e4ff";

/**
 * Jaws closing on the target: two arches (white, or `teeth`), the upper and the lower, `gape` apart, snapping together
 * over `life` seconds. `onShut` runs as they meet.
 */
export function jaws(stage: MoveStage, { hitAt, dir, crit }: FigureCtx, life: number, gape: number, onShut: () => void, teeth = TEETH) {
  const color = crit ? CRIT_GLINT : teeth;
  // The swipe is drawn as a quarter circle; turned an eighth it lies flat as an arch, and half a turn more turns it over.
  const flat = dir < 0 ? -Math.PI / 4 : Math.PI / 4;
  for (const upper of [false, true]) {
    const side = upper ? 1 : -1;
    const from = hitAt.clone().setY(hitAt.y + side * gape);
    const to = hitAt.clone().setY(hitAt.y + side * 0.06);
    stage.spawnFx("slash", color, dir < 0, { from, to, life, size: [1.5, 1.2], turn: upper ? flat : flat + Math.PI, spin: 0, fade: false, onEnd: upper ? onShut : undefined });
  }
}

export const DUST = SAND;
export const ROCK = "#8a8070";
export const ROCK_PALE = "#a89f8c";
/** A point so far off another. */
export const offset = (p: THREE.Vector3, x: number, y: number, z: number) => p.clone().set(p.x + x, p.y + y, p.z + z);

/** A Club Smash's pulse: as far as it spreads (just past the hexes beside the target) and how long it takes. */
export const SMASH_PULSE = { radius: 2.3, life: 0.4 };

export const FIRE = "#ff7a2a";
export const FLAME = AMBER;
export const FIRE_DEEP = "#d9381e";
export const FIRE_FLASH = PALE_GOLD;
export const SMOKE = "#5a5048";

/** A hex's width on the map, in world units (places/placing.ts hexToWorld). */
export const HEX = Math.sqrt(3);

/** How a slash laid on the ground looks (see groundSlash). */
export interface SlashOpts {
  /** The middle of the circle it is cut along, on the ground. */
  at: THREE.Vector3;
  /** How far out from `at` it runs, in world units. */
  radius: number;
  /** The way it faces, as an angle about the vertical (atan2 of z over x), and how far it runs either side of it, in radians. */
  ahead: number;
  half: number;
  /** How wide it is at its widest, the middle, in world units: it tapers to points at either end. */
  width: number;
  /** Which end it is cut from: 1 from the side clockwise of `ahead` (as seen from above), -1 from the other. */
  from: 1 | -1;
  color: string;
  /** Seconds to cut it from end to end, and then for it to fade. */
  cut: number;
  life: number;
}

/**
 * A slash laid flat on the ground (see SlashOpts): a crescent along a circle round `at`, thickest in the middle and
 * drawn on from one end to the other, then fading. Always on the plane of the ground, whichever way it is seen from.
 * Lay it with MoveStage.lay.
 */
export function groundSlash(o: SlashOpts): (group: THREE.Object3D) => (dt: number) => boolean {
  return (group) => {
    const steps = 40;
    const positions: number[] = [];
    const index: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const k = i / steps;
      // From the end it is cut from, round to the other.
      const a = o.ahead + o.half * (1 - 2 * k) * o.from;
      const w = o.width * (0.06 + 0.94 * Math.pow(Math.sin(Math.PI * k), 0.8));
      for (const r of [o.radius - w / 2, o.radius + w / 2]) positions.push(Math.cos(a) * r, 0, Math.sin(a) * r);
      if (i > 0) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(index);
    geometry.setDrawRange(0, 0);
    const material = new THREE.MeshBasicMaterial({ color: o.color, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.copy(o.at);
    mesh.renderOrder = 8;
    group.add(mesh);
    let age = 0;
    return (dt) => {
      age += dt;
      geometry.setDrawRange(0, Math.ceil(Math.min(1, age / o.cut) * steps) * 6);
      const k = Math.max(0, (age - o.cut) / o.life);
      material.opacity = 0.95 * (1 - k * k);
      if (k < 1) return true;
      group.remove(mesh);
      geometry.dispose();
      material.dispose();
      return false;
    };
  };
}

/**
 * Cracks laid on the ground at `at` (cracks.ts): spreading out from it over `grow` seconds, held `hold`, then fading
 * over `fade`. Each is drawn dark, over a paler broken edge a little wider. Lay it with MoveStage.lay.
 */
export function groundCracks(at: THREE.Vector3, o: CrackOpts & { grow: number; hold: number; fade: number }): (group: THREE.Object3D) => (dt: number) => boolean {
  return (group) => {
    const cracks = crackPaths(o);
    const parts = [
      { geometry: crackGeometry(cracks.map((c) => ({ ...c, width: c.width * 2 + 0.03 }))), color: CRACK_EDGE, full: 0.7, order: 7 },
      { geometry: crackGeometry(cracks), color: CRACK_DARK, full: 0.95, order: 8 },
    ];
    const meshes = parts.map(({ geometry, color, full, order }, n) => {
      const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: full, side: THREE.DoubleSide, depthWrite: false });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.copy(at).setY(at.y + n * 0.004);
      mesh.renderOrder = order;
      group.add(mesh);
      return { mesh, material, full };
    });
    let age = 0;
    return (dt) => {
      age += dt;
      const g = Math.min(1, age / o.grow);
      const spread = 0.04 + 0.96 * (1 - (1 - g) * (1 - g));
      const k = Math.min(1, Math.max(0, (age - o.grow - o.hold) / o.fade));
      for (const { mesh, material, full } of meshes) {
        mesh.scale.set(spread, 1, spread);
        material.opacity = full * (1 - k * k);
      }
      if (k < 1) return true;
      for (const { mesh, material } of meshes) {
        group.remove(mesh);
        mesh.geometry.dispose();
        material.dispose();
      }
      return false;
    };
  };
}

/** A random spot on the ground within `radius` of `at`, evenly over the disc. */
export function spotWithin(at: THREE.Vector3, radius: number, lift = 0): THREE.Vector3 {
  const a = Math.random() * Math.PI * 2;
  const d = Math.sqrt(Math.random()) * radius;
  return offset(at, Math.cos(a) * d, lift, Math.sin(a) * d);
}

/** Where a figure's middle and its head are, as it stands now: `share` of the way up it. */
export function upFigure(figure: Figure, share: number): THREE.Vector3 {
  const box = new THREE.Box3().setFromObject(figure.root);
  return figure.root.getWorldPosition(new THREE.Vector3()).setY(box.min.y + (box.max.y - box.min.y) * share);
}

/**
 * Wisps curling out of `from` along a bent path, in two legs (the second turned `curl` off the first), so they swirl
 * rather than fly straight: each leg a mote fading as it goes.
 */
export function wisp(stage: MoveStage, from: THREE.Vector3, to: THREE.Vector3, curl: number, color: string, life: number, size: [number, number]) {
  const mid = from.clone().lerp(to, 0.5);
  const run = to.clone().sub(from);
  // Bent off the straight line, across it and a little up.
  mid.add(new THREE.Vector3(-run.z, 0, run.x).multiplyScalar(curl)).setY(mid.y + Math.abs(curl) * 0.6);
  stage.spawnFx("mote", color, run.x < 0, { from, to: mid, life: life / 2, size, spin: 0, fade: false, onEnd: () => stage.spawnFx("mote", color, run.x < 0, { from: mid, to, life: life / 2, size: [size[1], size[1] * 0.4], spin: 0, fade: true }) });
}

/** Seconds between each set of speed lines thrown off a swooping bat. */
export const SWOOP_STREAK_EVERY = 0.025;

/** The sea off a kraken's arm, and the arm itself, for its moves. */
export const SEA_SPRAY = "#e6f3f7";
export const SEA_DEEP = "#5f8fa8";

/** A Haunt's ice: pale blue, the near white at its heart, and the deeper blue in its shadows. */
export const ICE = "#bfeaff";
export const ICE_CORE = "#f2fbff";
export const ICE_DEEP = "#4f8fc4";

/** Where a figure's feet are, and the way along the ground from them toward `at` (straight ahead, if `at` is right on them). */
export function aheadOf(figure: Figure, at: THREE.Vector3): { feet: THREE.Vector3; ahead: THREE.Vector3 } {
  const feet = figure.root.getWorldPosition(new THREE.Vector3());
  const ahead = new THREE.Vector3(at.x - feet.x, 0, at.z - feet.z);
  if (ahead.lengthSq() < 1e-6) ahead.set(1, 0, 0);
  return { feet, ahead: ahead.normalize() };
}

/** How many rows long an enemy ability's cone is (its `spread`), if it has one. */
export function coneRows(def: EnemyAbilityDef | undefined): number | undefined {
  const spread = spreadOf(def);
  return spread?.shape === "cone" ? spread.rows : undefined;
}

/** The hand a person casts from, in the world; for one with no hands, a little over its middle. */
export const castingHand = (figure: Figure) => {
  const held = figure.hands()?.[0];
  if (held) return held.getWorldPosition(new THREE.Vector3());
  const at = figure.root.getWorldPosition(new THREE.Vector3());
  return at.setY(at.y + 1.1);
};

export const CURSE_TEAL = "#7fd4c8";
export const CURSE_PALE = "#e8fffa";

/**
 * A sheet of ice laid flat over the ground round `at`, out to `radius`: it spreads out over `grow` seconds, holds, and
 * fades. Its step, for MoveStage.lay.
 */
export function iceSheet(at: THREE.Vector3, o: { radius: number; color: string; grow: number; hold: number; fade: number }) {
  return (group: THREE.Object3D) => {
    const material = new THREE.MeshBasicMaterial({ color: o.color, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
    // Seven-sided, turned at random: a rough, cracked-off edge rather than a neat circle.
    const sheet = new THREE.Mesh(new THREE.CircleGeometry(1, 7).rotateX(-Math.PI / 2), material);
    sheet.rotation.y = Math.random() * Math.PI;
    sheet.position.copy(at);
    sheet.renderOrder = 7;
    group.add(sheet);
    let age = 0;
    return (dt: number) => {
      age += dt;
      const k = Math.min(1, age / o.grow);
      const r = 0.2 + (o.radius - 0.2) * (1 - (1 - k) * (1 - k));
      sheet.scale.set(r, 1, r * 0.8);
      const gone = Math.max(0, age - o.grow - o.hold) / o.fade;
      material.opacity = 0.55 * Math.min(1, k * 2) * Math.max(0, 1 - gone);
      if (gone < 1) return true;
      group.remove(sheet);
      sheet.geometry.dispose();
      material.dispose();
      return false;
    };
  };
}
