// Blinded: a small ring of dazzle sparkles and pale star glints spins round the head (its anchor), more of them with more stacks,
// with an odd glint popping in front of the eyes. Meshes ride `ctx.group`; the glints are particles.

import * as THREE from "three";
import { defineLookSounds } from "../../audio/moveSounds";
import { defineLook } from "./types";

const GOLD = "#fff2a8";

export const look = defineLook({
  attach(ctx) {
    // A ring at the head, as wide as the body is: its size goes by how big the creature's head is (a person's, 22 tall, is 0.26 of its height).
    const headReach = () => (ctx.anchors()?.bodyRadius ?? 0.3) * 1.25;
    const h = headReach() / 0.26;
    const mat = new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const geo = new THREE.PlaneGeometry(1, 1); // a four-point star made of two crossed slivers
    const ring = new THREE.Group();
    ctx.group.add(ring);
    const stars: THREE.Group[] = [];
    const build = (n: number) => {
      for (const s of stars) ring.remove(s);
      stars.length = 0;
      for (let i = 0; i < 3 + n * 2; i++) {
        const s = new THREE.Group();
        for (const rot of [0, Math.PI / 2]) {
          const m = new THREE.Mesh(geo, mat);
          m.scale.set(h * 0.1, h * 0.012, 1);
          m.rotation.z = rot;
          s.add(m);
        }
        ring.add(s);
        stars.push(s);
      }
    };
    build(ctx.stacks);
    const glints = ctx.emit({ shape: { kind: "around", at: () => ctx.anchors()?.head ?? null, radius: h * 0.15, shell: true }, texture: "sparkle", rate: 3 + 2 * ctx.stacks, lifetime: [0.3, 0.6], speed: 0, size: [0, h * 0.09, 0], spin: [-1, 1], color: ["#ffffff", GOLD], opacity: [0, 1, 0] });

    ctx.every((_dt, age) => {
      const a = ctx.anchors();
      if (a) ring.position.set(a.head.x - ctx.group.position.x, a.head.y - ctx.group.position.y + h * 0.02, a.head.z - ctx.group.position.z);
      const r = h * 0.26;
      stars.forEach((s, i) => {
        const a = age * 2.6 + (i / stars.length) * Math.PI * 2;
        s.position.set(Math.cos(a) * r, Math.sin(age * 3 + i) * h * 0.02, Math.sin(a) * r);
        s.rotation.set(0, -a, age * 3 + i);
        s.scale.setScalar(0.7 + 0.5 * Math.abs(Math.sin(age * 5 + i * 1.9)));
      });
    });

    return {
      update(stacks) {
        build(stacks);
        glints.setRate(3 + 2 * stacks);
      },
      stop() {
        glints.stop();
        geo.dispose();
        mat.dispose();
      },
    };
  },
});

export const sounds = defineLookSounds({
  // A short dazed ringing.
  gain: {
    length: 0.8,
    render: (k) => {
      const f = 2600 * k.wobble(0.03);
      k.tone(0, { type: "sine", freq: f, decay: 0.6, gain: 0.1 });
      k.tone(0, { type: "sine", freq: f * 1.01, decay: 0.6, gain: 0.08 });
      k.tone(0.05, { type: "sine", freq: f * 1.5, decay: 0.3, gain: 0.05 });
    },
    play: { gainDb: -5, pitch: [-1, 1] },
  },
});
