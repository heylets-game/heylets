// Motes of Light: one warm golden orb for each mote left slowly orbits the bearer's chest, each trailing a soft glow and
// shedding a tiny sparkle now and then. update(stacks) takes one away as it is spent: it darts up in a small golden
// flash. (The look is told only how many are left, not what was struck, so it cannot fly the mote into the enemy.)

import * as THREE from "three";
import { defineLookSounds } from "../../audio/moveSounds";
import { defineLook } from "./types";

const GOLD = "#fff7c2";
const AMBER = "#ffd978";
const WHITE = "#ffffff";

export const look = defineLook({
  attach(ctx) {
    const h = ctx.height();
    const radius = h * 0.32;
    const geo = new THREE.SphereGeometry(h * 0.045, 12, 8);
    const mat = new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const halo = new THREE.MeshBasicMaterial({ color: AMBER, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false });
    const haloGeo = new THREE.SphereGeometry(h * 0.09, 10, 6);
    const world = new THREE.Vector3();

    interface Orb { mesh: THREE.Mesh; trail: { stop(): void }; }
    const orbs: Orb[] = [];
    const add = () => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.add(new THREE.Mesh(haloGeo, halo));
      ctx.group.add(mesh);
      const trail = ctx.emit({
        shape: { kind: "point", at: ctx.group.position.clone() },
        follow: () => mesh.getWorldPosition(world),
        texture: "glow", rate: 14, lifetime: [0.3, 0.5], size: [h * 0.09, h * 0.01], speed: [0, 0.1], color: [GOLD, AMBER], opacity: [0.7, 0],
      });
      orbs.push({ mesh, trail });
    };
    const drop = () => {
      const o = orbs.pop();
      if (!o) return;
      o.trail.stop();
      o.mesh.getWorldPosition(world);
      // The spent mote leaves in a small golden flash.
      ctx.particles.emit({ shape: { kind: "point", at: world.clone() }, texture: "sparkle", burst: 8, speed: [0.5, 1.6], spread: Math.PI, gravity: -0.4, drag: 1, lifetime: [0.3, 0.6], size: [h * 0.1, 0], color: [WHITE, GOLD, AMBER] });
      ctx.particles.emit({ shape: { kind: "point", at: world.clone() }, texture: "glow", burst: 1, speed: 0, lifetime: 0.25, size: [h * 0.1, h * 0.3], color: GOLD, opacity: [0.9, 0] });
      ctx.group.remove(o.mesh);
    };
    const sparkles = ctx.emit({ shape: { kind: "body", feet: (ctx.feet() ?? ctx.group.position).clone(), height: h, radius: radius }, texture: "sparkle", rate: 2 * ctx.stacks, lifetime: [0.4, 0.8], speed: 0, size: [0, h * 0.06, 0], color: [WHITE, GOLD], opacity: [0, 1, 0] });

    for (let i = 0; i < ctx.stacks; i++) add();
    ctx.every((_dt, age) => {
      const n = orbs.length;
      orbs.forEach((o, i) => {
        const a = age * 1.6 + (i / n) * Math.PI * 2;
        o.mesh.position.set(Math.cos(a) * radius, h * 0.55 + Math.sin(age * 2 + i * 2) * h * 0.05 + Math.sin(a) * h * 0.05, Math.sin(a) * radius);
        o.mesh.scale.setScalar(1 + 0.12 * Math.sin(age * 5 + i));
      });
    });

    return {
      update(stacks) {
        while (orbs.length > stacks) drop();
        while (orbs.length < stacks) add();
        sparkles.setRate(2 * Math.max(1, stacks));
      },
      stop() {
        while (orbs.length) drop();
        sparkles.stop();
        geo.dispose();
        haloGeo.dispose();
        mat.dispose();
        halo.dispose();
      },
    };
  },
});

export const sounds = defineLookSounds({
  // A soft chime as the motes settle round the bearer.
  gain: {
    length: 1.0,
    render: (k) => {
      const f = 1174 * k.wobble(0.01);
      k.tone(0, { type: "sine", freq: f, decay: 0.7, gain: 0.16 });
      k.tone(0.08, { type: "sine", freq: f * 1.5, decay: 0.6, gain: 0.1 });
      k.tone(0, { type: "sine", freq: f * 2.76, decay: 0.2, gain: 0.03 });
    },
    play: { reverb: 0.5, gainDb: -3 },
  },
});
