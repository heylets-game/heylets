// The models of what is adrift, by kind (voyage/seathings.ts).

import * as THREE from "three";
import type { SeaThingId } from "@heylets/world";
import { enemySize } from "../../render/WorldRenderer";
import { makeFigure, type Figure } from "../../render/figures";
import { lookFor } from "../../render/sprites";
import { DARK_WOOD, IRON, STONE, WOOD } from "./measures";

const GLASS = new THREE.MeshLambertMaterial({ color: "#6fb38f" });
const ROPE_SOLID = new THREE.MeshLambertMaterial({ color: "#c9b383" });
const RAIDER = new THREE.MeshLambertMaterial({ color: "#2a2230" });
const RAIDER_FACE = new THREE.MeshLambertMaterial({ color: "#c79a78" });
const TORN_SAIL = new THREE.MeshLambertMaterial({ color: "#a89a82", side: THREE.DoubleSide });
const DEEP = new THREE.MeshBasicMaterial({ color: "#0d1a24", transparent: true, opacity: 0.55, depthWrite: false });
const SQUID_SKIN = new THREE.MeshLambertMaterial({ color: "#b8485a" });
const RIPPLE = new THREE.MeshBasicMaterial({ color: "#dff3ff", transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide });
/** A powder keg's band: red, so it reads from far off as something to keep clear of (or to shoot). */
const POWDER_RED = new THREE.MeshLambertMaterial({ color: "#c42a1c", emissive: "#3a0804" });

/** Where the band stands on a raft (its own frame), the pole being at 0.2, 0.35: as many as it carries, up to these. */
const RAFT_SPOTS: readonly [number, number][] = [[-0.5, -0.45], [0.45, -0.5], [-0.45, 0.55], [0.6, 0.85]];
/**
 * What each thing adrift looks like: a few plain solids, sat in the water. One entry per kind (voyage/seathings.ts).
 * `crew` the kinds aboard it, where it carries any (a raiders' raft).
 */
export const MODELS: Record<SeaThingId, (crew?: readonly string[]) => THREE.Object3D> = {
  driftwood: () => {
    const g = new THREE.Group();
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.1, 7), WOOD);
    log.rotation.z = Math.PI / 2;
    const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.5, 6), DARK_WOOD);
    branch.position.set(0.15, 0.08, 0.2);
    branch.rotation.set(Math.PI / 2.4, 0, 0.5);
    g.add(log, branch);
    return g;
  },
  crate: () => {
    const g = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.5, 0.62), WOOD);
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.08, 0.66), DARK_WOOD);
    band.position.y = 0.12;
    g.add(box, band);
    g.rotation.set(0.12, 0.4, -0.1);
    return g;
  },
  barrel: () => {
    const g = new THREE.Group();
    const cask = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.6, 10), WOOD);
    cask.rotation.z = Math.PI / 2;
    for (const x of [-0.18, 0.18]) {
      const hoop = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.255, 0.05, 10), IRON);
      hoop.rotation.z = Math.PI / 2;
      hoop.position.x = x;
      g.add(hoop);
    }
    g.add(cask);
    return g;
  },
  // A keg of gunpowder: a small cask lying in the water, iron-hooped, with a broad red band round its middle and its
  // bung on top (voyage/seathings.ts `powder`: it goes up when struck).
  powder: () => {
    const g = new THREE.Group();
    const cask = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.52, 10), DARK_WOOD);
    cask.rotation.z = Math.PI / 2;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.235, 0.2, 10), POWDER_RED);
    band.rotation.z = Math.PI / 2;
    for (const x of [-0.2, 0.2]) {
      const hoop = new THREE.Mesh(new THREE.CylinderGeometry(0.232, 0.232, 0.04, 10), IRON);
      hoop.rotation.z = Math.PI / 2;
      hoop.position.x = x;
      g.add(hoop);
    }
    const bung = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.05, 6), IRON);
    bung.position.y = 0.235;
    g.add(cask, band, bung);
    return g;
  },
  bottle: () => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.3, 8), GLASS);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.16, 6), GLASS);
    neck.position.y = 0.22;
    g.add(body, neck);
    g.rotation.z = 1.1;
    return g;
  },
  wreckage: () => {
    const g = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(1.5 - i * 0.2, 0.07, 0.24), i % 2 ? DARK_WOOD : WOOD);
      plank.position.set((i % 2 ? 0.1 : -0.1) * i, 0.02 * i, (i - 1.5) * 0.27);
      plank.rotation.y = (i - 1.5) * 0.12;
      g.add(plank);
    }
    const spar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.1, 6), DARK_WOOD);
    spar.position.set(0.1, 0.4, 0);
    spar.rotation.z = 0.5;
    g.add(spar);
    // Lashed together: two turns of rope round the bundle (a cannon blows it apart: blastAdrift).
    for (const x of [-0.38, 0.32]) {
      const lashing = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 1.18), ROPE_SOLID);
      lashing.position.set(x, 0.07, 0);
      lashing.userData.lashing = true;
      g.add(lashing);
    }
    return g;
  },
  rock: () => {
    const g = new THREE.Group();
    for (const [x, z, s] of [[0, 0, 0.7], [0.5, 0.2, 0.45], [-0.45, -0.25, 0.5]]) {
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(s * 0.7, s * 1.5, 5), STONE);
      tooth.position.set(x, s * 0.45, z);
      tooth.rotation.y = x * 3 + z;
      g.add(tooth);
    }
    return g;
  },
  // A raiders' raft (voyage/trouble.ts): logs lashed side by side, a pole stepped in them with a torn sail on it, and
  // the band standing on it, dark against the sea, so it reads from far off as trouble coming down its lane.
  raft: (crew) => {
    const g = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.17, 2.2 + (i % 2) * 0.25, 7), i % 2 ? DARK_WOOD : WOOD);
      log.rotation.x = Math.PI / 2;
      log.position.set((i - 2.5) * 0.31, 0.05, (i % 3) * 0.06);
      g.add(log);
    }
    for (const z of [-0.75, 0.75]) {
      const lashing = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.06, 0.08), ROPE_SOLID);
      lashing.position.set(0, 0.2, z);
      g.add(lashing);
    }
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 2.2, 6), DARK_WOOD);
    pole.position.set(0.2, 1.25, 0.35);
    g.add(pole);
    const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.3, 5), DARK_WOOD);
    yard.rotation.z = Math.PI / 2;
    yard.position.set(0.2, 2.2, 0.38);
    g.add(yard);
    g.add(tornSail(1.2, 1.35, 0.2, 2.17, 0.4));
    // The band that will come aboard, as they will be seen on her deck, standing on the logs facing the way it drifts
    // (toward her): each a figure as the map draws it, kept in `userData.crew` for the layer to pose each frame.
    if (crew && crew.length > 0) {
      const figures: Figure[] = [];
      crew.slice(0, RAFT_SPOTS.length).forEach((kind, i) => {
        const figure = makeFigure(kind, lookFor(kind));
        figure.setSize(enemySize(kind));
        const [x, z] = RAFT_SPOTS[i];
        figure.root.position.set(x, 0.2, z);
        figure.root.rotation.y = (i % 2 ? -1 : 1) * 0.25;
        g.add(figure.root);
        figures.push(figure);
      });
      g.userData.crew = figures;
      return g;
    }
    // (Who is on it not known: figures in dark coats, one with a blade raised.)
    for (const [x, z, h] of [[-0.55, -0.35, 1], [0.05, -0.6, 0.92], [-0.35, 0.55, 0.96]]) {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.62 * h, 6), RAIDER);
      body.position.set(x, 0.2 + 0.31 * h, z);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 5), RAIDER_FACE);
      head.position.set(x, 0.2 + 0.7 * h, z);
      const hat = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.16, 6), RAIDER);
      hat.position.set(x, 0.2 + 0.82 * h, z);
      g.add(body, head, hat);
    }
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.55, 0.03), IRON);
    blade.position.set(-0.4, 1.15, -0.35);
    blade.rotation.z = 0.5;
    g.add(blade);
    return g;
  },
  // Something under the water (a squid, voyage/trouble.ts): a long dark shape just below the surface, the tips of
  // its arms breaking it, and rings spreading where it moves.
  lurker: () => {
    const g = new THREE.Group();
    const shape = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6).scale(0.75, 0.12, 1.35), DEEP);
    shape.position.y = -0.06;
    g.add(shape);
    for (let i = 0; i < 4; i++) {
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.32, 5), SQUID_SKIN);
      tip.position.set((i - 1.5) * 0.28, 0.1, -1.1 - (i % 2) * 0.2);
      tip.rotation.x = -0.6;
      g.add(tip);
    }
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.05, 28), RIPPLE);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    ring.userData.ripple = true;
    g.add(ring);
    return g;
  },
  // A kraken coming up: a great dark shape under the water, the tips of its arms breaking the surface all round it,
  // and two wide rings of ripples spreading off it.
  deep: () => {
    const g = new THREE.Group();
    const shape = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 6).scale(1.5, 0.14, 2.1), DEEP);
    shape.position.y = -0.1;
    g.add(shape);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.55, 6), SQUID_SKIN);
      tip.position.set(Math.sin(a) * 1.7, 0.12, Math.cos(a) * 2.2);
      // Curling up out of the water, leaning outward.
      tip.rotation.set(Math.cos(a) * 0.7, 0, -Math.sin(a) * 0.7);
      g.add(tip);
    }
    for (const r of [1.9, 2.5]) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.12, 36), RIPPLE);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.02;
      ring.userData.ripple = true;
      g.add(ring);
    }
    return g;
  },
};

/** A sail torn ragged along its foot: `wide` across, hanging `deep` from (x, y, z) of its head. */
function tornSail(wide: number, deep: number, x: number, y: number, z: number): THREE.Mesh {
  const pos: number[] = [];
  const steps = 6;
  // Head straight; foot ragged, every other point torn higher.
  for (let i = 0; i < steps; i++) {
    const [a, b] = [-wide / 2 + (wide * i) / steps, -wide / 2 + (wide * (i + 1)) / steps];
    const [da, db] = [deep * (i % 2 ? 0.55 : 0.95), deep * ((i + 1) % 2 ? 0.55 : 0.95)];
    pos.push(a, 0, 0, b, 0, 0, b, -db, 0.12, a, 0, 0, b, -db, 0.12, a, -da, 0.12);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  const sail = new THREE.Mesh(geo, TORN_SAIL);
  sail.position.set(x, y, z);
  return sail;
}
