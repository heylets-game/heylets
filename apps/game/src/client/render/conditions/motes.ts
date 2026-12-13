// Motes of Light: one warm golden orb for each mote left slowly orbits the bearer's chest, each trailing a soft glow and
// shedding a tiny sparkle now and then. update(stacks) takes one away as it is spent: it darts up in a small golden
// flash, and flies on to the enemy it was spent on: the look hears the bearer's blow (a `hit` by the bearer, ctx.onEvent)
// and sends a bolt of light from where the mote left to each enemy struck, whichever of the two is shown first.

import * as THREE from "three";
import { defineLookSounds } from "../../audio/moveSounds";
import { defineLook } from "./types";

const GOLD = "#fff7c2";
const AMBER = "#ffd978";
const WHITE = "#ffffff";

export const look = defineLook({
  attach(ctx) {
    // Sized as for a person (22 tall, a body radius of 4.5): by the creature's body radius, orbiting its core, round a long body as long as it is.
    const h = (ctx.anchors()?.bodyRadius ?? 0.3) * (22 / 4.5);
    const radius = h * 0.32;
    const o = new THREE.Vector3();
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
    // The mote spent, and the enemies the blow it was spent on struck, whichever is shown first: it flies from the one to the others.
    let clock = 0;
    let spent: { from: THREE.Vector3; at: number } | null = null;
    let struck: { id: string; at: number }[] = [];
    const WINDOW = 1.5;
    const fly = (from: THREE.Vector3, id: string) => {
      const to = ctx.renderer.unitAnchors(id)?.core;
      if (to) ctx.fx.launch("bolt", from, to.clone(), GOLD, () => ctx.fx.flash(to.clone(), GOLD, 0.8));
    };
    ctx.onEvent((ev) => {
      if (ev.t !== "hit" || ev.actor !== ctx.unitId || ev.target === ctx.unitId || ev.splash) return;
      if (spent && clock - spent.at < WINDOW) fly(spent.from, ev.target);
      else struck = [...struck.filter((s) => clock - s.at < WINDOW), { id: ev.target, at: clock }];
    });
    const drop = () => {
      const o = orbs.pop();
      if (!o) return;
      o.trail.stop();
      o.mesh.getWorldPosition(world);
      spent = { from: world.clone(), at: clock };
      for (const s of struck) if (clock - s.at < WINDOW) fly(world.clone(), s.id);
      struck = [];
      // The spent mote leaves in a small golden flash.
      ctx.particles.emit({ shape: { kind: "point", at: world.clone() }, texture: "sparkle", burst: 8, speed: [0.5, 1.6], spread: Math.PI, gravity: -0.4, drag: 1, lifetime: [0.3, 0.6], size: [h * 0.1, 0], color: [WHITE, GOLD, AMBER] });
      ctx.particles.emit({ shape: { kind: "point", at: world.clone() }, texture: "glow", burst: 1, speed: 0, lifetime: 0.25, size: [h * 0.1, h * 0.3], color: GOLD, opacity: [0.9, 0] });
      ctx.group.remove(o.mesh);
    };
    const sparkles = ctx.emit({ shape: { kind: "around", at: () => ctx.anchors()?.core ?? null, radius }, texture: "sparkle", rate: 2 * ctx.stacks, lifetime: [0.4, 0.8], speed: 0, size: [0, h * 0.06, 0], color: [WHITE, GOLD], opacity: [0, 1, 0] });

    for (let i = 0; i < ctx.stacks; i++) add();
    ctx.every((_dt, age) => {
      clock = age;
      const an = ctx.anchors();
      if (!an) return;
      const n = orbs.length;
      // The orbit is an ellipse round the core, as long and wide as the footprint if that is more (a snake, a mass), turned as the body is.
      const rx = Math.max(radius, an.groundRx * 0.8);
      const rz = Math.max(radius, an.groundRz * 0.8);
      const c = Math.cos(an.yaw);
      const s = Math.sin(an.yaw);
      o.set(an.core.x - ctx.group.position.x, an.core.y - ctx.group.position.y, an.core.z - ctx.group.position.z);
      orbs.forEach((orb, i) => {
        const a = age * 1.6 + (i / n) * Math.PI * 2;
        const x = Math.cos(a) * rx;
        const z = Math.sin(a) * rz;
        orb.mesh.position.set(o.x + x * c + z * s, o.y + h * 0.05 + Math.sin(age * 2 + i * 2) * h * 0.05 + Math.sin(a) * h * 0.05, o.z - x * s + z * c);
        orb.mesh.scale.setScalar(1 + 0.12 * Math.sin(age * 5 + i));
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
