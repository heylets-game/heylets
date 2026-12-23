// A wall of roots and thorny vines standing on some hexes, drawn the same for anything that raises one (a Shambler's
// Wall of Vines): on each hex a thick tangle of twisted roots bursting up out of a mound of torn earth and moss, thorns
// standing out along them, leaves hanging on them, and roots running along the ground and up between each hex and the
// next, so the hexes read as one wall. It is drawn standing; the layer that holds it grows it up out of the ground
// (growWall) when it first shows and sinks it back (witherWall) when it goes. Other colours make it another wall.

import * as THREE from "three";
import { posKey, type HexPos } from "@heylets/core";
import { OUTLINE } from "../figures";
import { inkLine } from "../fancy";

/** What a wall of roots is made of: the wood, the moss and leaves on it, and the thorns standing out of it. */
export interface WallLook {
  bark: string;
  moss: string;
  leaf: string;
  thorn: string;
}

/** The look of a Wall of Vines. */
export const VINE_LOOK: WallLook = { bark: "#4d3822", moss: "#4f6f2c", leaf: "#6e9a3a", thorn: "#cdbf8a" };

/** How tall a wall of roots stands, in world units, at its highest. */
export const WALL_HEIGHT = 1.25;
/** Seconds it takes to grow up out of the ground, and to sink and wither when it goes. */
export const WALL_GROW = 0.55;
export const WALL_WITHER = 0.8;

const SIX = [{ q: 1, r: 0 }, { q: 1, r: -1 }, { q: 0, r: -1 }, { q: -1, r: 0 }, { q: -1, r: 1 }, { q: 0, r: 1 }];
const UP = new THREE.Vector3(0, 1, 0);
// Little deterministic noise so a wall looks the same every time it is drawn, and for everyone.
const noise = (seed: number) => {
  let s = (seed * 9301 + 49297) % 233280;
  return () => ((s = (s * 9301 + 49297) % 233280) / 233280);
};

/**
 * The wall on `hexes`, standing, as a group whose feet are at ground level (`at` gives each hex's middle on the ground, in world
 * units). `userData.wall` is set, for the layer's growing and withering.
 */
export function vineWall(hexes: HexPos[], at: (p: HexPos) => THREE.Vector3, look: WallLook = VINE_LOOK): THREE.Group {
  const group = new THREE.Group();
  group.userData.wall = true;
  const wood = new THREE.MeshLambertMaterial({ color: look.bark, flatShading: true });
  const woodPale = new THREE.MeshLambertMaterial({ color: new THREE.Color(look.bark).offsetHSL(0, 0, 0.07), flatShading: true });
  const moss = new THREE.MeshLambertMaterial({ color: look.moss, flatShading: true });
  const leaf = new THREE.MeshLambertMaterial({ color: look.leaf, flatShading: true, side: THREE.DoubleSide });
  const thorn = new THREE.MeshLambertMaterial({ color: look.thorn, flatShading: true });
  const ink = inkLine(new THREE.MeshBasicMaterial({ color: OUTLINE, side: THREE.BackSide, transparent: true, opacity: 0.55 }));
  const keys = new Set(hexes.map(posKey));
  const spike = new THREE.ConeGeometry(0.045, 0.2, 4);
  const blade = new THREE.ConeGeometry(0.11, 0.32, 3);

  /** A twisted root along `points`, thick at its foot and thinning to its tip, with thorns along it. */
  const root = (points: THREE.Vector3[], radius: number, rand: () => number, material: THREE.Material, thorns = true) => {
    const curve = new THREE.CatmullRomCurve3(points);
    const geometry = new THREE.TubeGeometry(curve, 18, radius, 5, false);
    // Thinned toward the tip.
    const pos = geometry.getAttribute("position");
    const v = new THREE.Vector3();
    for (let i = 0; i <= 18; i++) {
      const p = curve.getPointAt(i / 18);
      const w = 1 - 0.7 * (i / 18);
      for (let k = 0; k <= 5; k++) {
        v.fromBufferAttribute(pos, i * 6 + k).sub(p).multiplyScalar(w).add(p);
        pos.setXYZ(i * 6 + k, v.x, v.y, v.z);
      }
    }
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    const edge = new THREE.Mesh(geometry, ink);
    edge.scale.setScalar(1.08);
    mesh.add(edge);
    group.add(mesh);
    if (!thorns) return;
    for (let j = 0; j < 4; j++) {
      const t = 0.18 + j * 0.2 + rand() * 0.06;
      const p = curve.getPointAt(t);
      const s = new THREE.Mesh(spike, thorn);
      s.position.copy(p);
      s.quaternion.setFromUnitVectors(UP, new THREE.Vector3(rand() - 0.5, 0.35 + rand() * 0.4, rand() - 0.5).normalize());
      s.scale.setScalar(1.2 - t * 0.5);
      group.add(s);
    }
  };

  hexes.forEach((hex, n) => {
    const rand = noise(hex.q * 131 + hex.r * 17 + n * 7);
    const base = at(hex);
    // A mound of torn earth and moss for them to burst out of.
    const mound = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 0), moss);
    mound.position.set(base.x, base.y + 0.05, base.z);
    mound.scale.set(1.15, 0.38, 1.05);
    group.add(mound);
    // Roots bursting up in a tangle: each leaves the mound, bends out and curls over at its top, winding round its neighbours.
    const count = 8;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rand() * 0.6;
      const r0 = 0.12 + rand() * 0.4;
      const high = WALL_HEIGHT * (0.6 + rand() * 0.4);
      const turn = (rand() < 0.5 ? -1 : 1) * (0.6 + rand() * 0.9);
      const pts = [0, 0.3, 0.6, 0.85, 1].map((t) => {
        const ang = a + turn * t;
        const r = r0 * (1 - 0.5 * t) + 0.1 * Math.sin(t * 7 + i);
        return new THREE.Vector3(base.x + Math.cos(ang) * r, base.y + 0.02 + high * t ** 0.9, base.z + Math.sin(ang) * r);
      });
      root(pts, 0.075 + rand() * 0.05, rand, i % 3 === 0 ? woodPale : wood);
    }
    // Leaves and moss hanging off the tangle.
    for (let i = 0; i < 6; i++) {
      const a = rand() * Math.PI * 2;
      const l = new THREE.Mesh(blade, i % 2 ? leaf : moss);
      l.position.set(base.x + Math.cos(a) * (0.12 + rand() * 0.35), base.y + 0.3 + rand() * (WALL_HEIGHT - 0.4), base.z + Math.sin(a) * (0.12 + rand() * 0.35));
      l.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      group.add(l);
    }
    // Roots running to each neighbouring hex of the wall, along the ground and up in a hump, so the wall is one.
    for (const d of SIX) {
      const next = { q: hex.q + d.q, r: hex.r + d.r };
      if (!keys.has(posKey(next)) || posKey(hex) > posKey(next)) continue;
      const to = at(next);
      for (let i = 0; i < 3; i++) {
        const side = (i - 1) * 0.16;
        const across = new THREE.Vector3(-(to.z - base.z), 0, to.x - base.x).normalize().multiplyScalar(side);
        const pts = [0, 0.25, 0.5, 0.75, 1].map((t) => {
          const p = base.clone().lerp(to, t).add(across);
          p.y += 0.04 + Math.sin(t * Math.PI) * (0.35 + 0.15 * i) + (rand() - 0.5) * 0.06;
          return p;
        });
        root(pts, 0.07, rand, i === 1 ? woodPale : wood, i !== 1);
      }
    }
  });
  return group;
}

/** How far up out of the ground a wall that first showed `age` seconds ago has grown, 0 to 1 and a little over as it springs up. */
export function growWall(age: number): number {
  const k = Math.min(1, Math.max(0, age / WALL_GROW));
  return k >= 1 ? 1 : 1 + 2.70158 * (k - 1) ** 3 + 1.70158 * (k - 1) ** 2;
}

/** Stand `group` (a vineWall) `k` of the way up out of the ground: squashed down into it at 0. */
export function standWall(group: THREE.Group, k: number): void {
  group.scale.set(1, Math.max(0.02, k), 1);
}

/**
 * A wall of roots laid for a move to show it going up (a Shambler's Wall of Vines): the same wall the layer then keeps standing
 * (vineWall: drawn from the same hexes, so it is the same to the root), grown up out of the ground, held `hold` seconds, and
 * sunk away. For a stage's `lay`: `after` seconds in it begins to grow. It takes itself away when it is done. `handOver`: once
 * held, it stands instead of sinking till the lasting wall takes its place (MoveCtx `handOver`).
 */
export function layVineWall(hexes: HexPos[], at: (p: HexPos) => THREE.Vector3, o: { after: number; hold: number; look?: WallLook; handOver?: (hide: () => void) => void }): (group: THREE.Object3D) => (dt: number) => boolean {
  return (group) => {
    const wall = vineWall(hexes, at, o.look);
    wall.visible = false;
    group.add(wall);
    let age = 0;
    let handing = false;
    let gone = false;
    const take = () => {
      gone = true;
      group.remove(wall);
      wall.traverse((m) => {
        if (m instanceof THREE.Mesh) {
          m.geometry.dispose();
          for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mat.dispose();
        }
      });
    };
    return (dt) => {
      age += dt;
      const t = age - o.after;
      if (o.handOver && !handing && t >= WALL_GROW + o.hold) {
        handing = true;
        o.handOver(take);
      }
      if (!o.handOver && t >= WALL_GROW + o.hold + WALL_WITHER) take();
      if (gone) return false;
      wall.visible = t >= 0;
      standWall(wall, o.handOver || t < WALL_GROW + o.hold ? growWall(t) : Math.max(0, 1 - (t - WALL_GROW - o.hold) / WALL_WITHER));
      return true;
    };
  };
}
