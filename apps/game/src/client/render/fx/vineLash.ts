// A vine lashed out of a hand at something, drawn the same for anything that does it (a Shambler's Wall of Vines): a
// thorny strand grows out through the air toward where it is aimed, writhing as it goes, and holds there a moment, wrapped
// round what it caught, then draws back into the hand. It does not jolt the target or tell the blow: the move that lays it
// does that when the vine arrives.

import * as THREE from "three";

/** What a lashed vine is made of and how long each part of it takes. */
export interface VineLashOpts {
  /** Where the hand it comes out of is now (asked each frame, so the vine stays in it as it moves). */
  hand: () => THREE.Vector3;
  /** Where it reaches. */
  to: THREE.Vector3;
  /** Seconds to wait before it is lashed out. */
  after: number;
  /** Seconds it takes to reach, to hold there, and to draw back. */
  fly: number;
  hold: number;
  back: number;
  /** The strand's colour and its thorns'. */
  bark: string;
  thorn: string;
  /** How thick it is at the hand, in world units. */
  thick?: number;
}

const SEGMENTS = 16;
const UP = new THREE.Vector3(0, 1, 0);

/**
 * The step to give a stage's `lay`: lays the vine in the group it is given and takes it away again once it has drawn all the
 * way back. Every frame it is as far out as the time says, laid along a sagging line with a ripple running out along it that
 * dies away as it arrives, thinning to its tip, with a thorn standing out of every third piece.
 */
export function vineLash(o: VineLashOpts): (group: THREE.Object3D) => (dt: number) => boolean {
  return (group) => {
    const bark = new THREE.MeshLambertMaterial({ color: o.bark, flatShading: true });
    const thorn = new THREE.MeshLambertMaterial({ color: o.thorn, flatShading: true });
    const piece = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true);
    const spike = new THREE.ConeGeometry(0.04, 0.18, 4);
    const pieces = Array.from({ length: SEGMENTS }, () => new THREE.Mesh(piece, bark));
    const spikes = pieces.map((_, i) => (i % 3 === 1 ? new THREE.Mesh(spike, thorn) : null));
    for (const m of [...pieces, ...spikes]) {
      if (!m) continue;
      m.visible = false;
      group.add(m);
    }
    const thick = o.thick ?? 0.08;
    let age = 0;
    const clean = () => {
      for (const m of [...pieces, ...spikes]) if (m) group.remove(m);
      piece.dispose();
      spike.dispose();
      bark.dispose();
      thorn.dispose();
    };
    return (dt) => {
      age += dt;
      const t = age - o.after;
      if (t >= o.fly + o.hold + o.back) {
        clean();
        return false;
      }
      if (t < 0) return true;
      const from = o.hand();
      const out = t < o.fly ? t / o.fly : t < o.fly + o.hold ? 1 : 1 - (t - o.fly - o.hold) / o.back;
      const reach = from.clone().lerp(o.to, out);
      const way = reach.clone().sub(from);
      const side = new THREE.Vector3(-way.z, 0, way.x).normalize();
      // Writhing while it flies, settling as it arrives.
      const ripple = t < o.fly ? 0.22 : 0.22 * Math.max(0, 1 - (t - o.fly) / 0.2);
      const at = (k: number) => {
        const p = from.clone().addScaledVector(way, k);
        p.y += Math.sin(k * Math.PI) * 0.18 * Math.min(1, out * 1.4);
        return p.addScaledVector(side, Math.sin(k * 9 - t * 26) * ripple * Math.sin(k * Math.PI) * Math.min(1, out * 1.5));
      };
      pieces.forEach((m, i) => {
        const a = at(i / SEGMENTS);
        const b = at((i + 1) / SEGMENTS);
        const dir = b.clone().sub(a);
        const len = dir.length();
        m.visible = len > 0.001;
        m.position.copy(a).add(b).multiplyScalar(0.5);
        m.quaternion.setFromUnitVectors(UP, dir.normalize());
        const w = thick * (1 - 0.65 * (i / SEGMENTS));
        m.scale.set(w, len * 1.12, w);
        const s = spikes[i];
        if (s) {
          s.visible = m.visible;
          s.position.copy(m.position);
          s.quaternion.setFromUnitVectors(UP, new THREE.Vector3(side.x * (i % 2 ? 1 : -1), 0.6, side.z * (i % 2 ? 1 : -1)).normalize());
          s.position.addScaledVector(new THREE.Vector3(0, 1, 0), 0.02);
        }
      });
      return true;
    };
  };
}
