// Frozen: the figure stands locked in a crust of pale-blue ice. Faceted shards ring the feet and legs and creep up the
// body as it closes, cold mist sinks off it and spills along the ground, glints twinkle on the ice, and when it ends
// the ice cracks and falls away in shards and a puff of frost. Meshes ride `ctx.group`; the rest is particles.

import * as THREE from "three";
import { defineLookSounds } from "../../audio/moveSounds";
import { bodySize, onEllipse } from "../fx/anchors";
import { defineLook } from "./types";

const ICE = "#bfe8ff";
const ICE_DEEP = "#7dd3fc";
const FROST = "#e8f6ff";
const SHARDS = 22;
const GROW = 0.7; // seconds for the ice to close over the figure

export const look = defineLook({
  attach(ctx) {
    // The crust is sized and set by the creature's own shape (fx/anchors.ts): the shell wraps its body, crystals sit
    // over its spots, spikes push up round its footprint, and the cold hangs over the ground it stands on.
    const a0 = ctx.anchors();
    const h = bodySize(a0);
    const geo = new THREE.ConeGeometry(1, 1, 4, 1); // a faceted four-sided crystal, base on y = 0
    geo.translate(0, 0.5, 0);
    const mat = new THREE.MeshStandardMaterial({ color: ICE, emissive: ICE_DEEP, emissiveIntensity: 0.35, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.62, flatShading: true, depthWrite: false });
    const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: FROST, emissive: ICE_DEEP, emissiveIntensity: 0.25, transparent: true, opacity: 0.2, flatShading: true, depthWrite: false }));
    ctx.group.add(shell);

    // Crystals: one set on each spot of the body (low ones first), low and fat near the ground, taller and thinner
    // higher up, each leaning out a little.
    const shards: { mesh: THREE.Mesh; full: THREE.Vector3; spot: number; angle: number; reach: number }[] = [];
    for (let i = 0; i < SHARDS; i++) {
      const t = i / (SHARDS - 1);
      const a = i * 2.399 + Math.sin(i * 7.1) * 0.4; // golden angle: even round the body
      const mesh = new THREE.Mesh(geo, mat);
      const height = h * (0.22 + 0.1 * Math.sin(i * 3.7) ** 2 + (1 - t) * 0.08);
      const width = h * (0.09 - t * 0.03);
      mesh.rotation.set(Math.sin(a) * 0.35, a, -Math.cos(a) * 0.35);
      mesh.rotateY(i);
      ctx.group.add(mesh);
      shards.push({ mesh, full: new THREE.Vector3(width, height, width), spot: i, angle: a, reach: 1 - t * 0.3 });
      mesh.scale.setScalar(0.001);
    }
    // A few big spikes pushing out of the ground round the footprint.
    const spikes: { mesh: THREE.Mesh; angle: number }[] = [];
    for (let i = 0; i < 5; i++) {
      const a = i * 1.26 + 0.4;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
      ctx.group.add(mesh);
      shards.push({ mesh, full: new THREE.Vector3(h * 0.1, h * (0.3 + 0.05 * (i % 3)), h * 0.1), spot: -1, angle: a, reach: 0 });
      spikes.push({ mesh, angle: a });
      mesh.scale.setScalar(0.001);
    }

    // Cold mist sinking off the ice and spilling over the ground it stands on.
    const mist = ctx.emit({ shape: { kind: "footprint", anchors: ctx.anchors, scale: 0.9 }, texture: "smoke", blend: "normal", rate: 9, lifetime: [1, 1.8], outward: [0.2, 0.7], rise: -0.1, drag: 1.2, turbulence: 0.2, size: [h * 0.2, h * 0.5], color: [FROST, "#cfeaff"], opacity: [0, 0.35, 0] });
    // Glints twinkling over the whole figure.
    const glints = ctx.emit({ shape: { kind: "spots", anchors: ctx.anchors, spread: 0.9 }, texture: "sparkle", rate: 7, lifetime: [0.4, 0.9], speed: 0, size: [0, h * 0.1, 0], spin: [-1, 1], color: ["#ffffff", ICE], opacity: [0, 1, 0] });
    ctx.emit({ shape: { kind: "spots", anchors: ctx.anchors, spread: 1.1 }, texture: "flake", rate: 4, lifetime: [1, 1.8], gravity: 0.2, drag: 1, size: h * 0.05, color: FROST });

    // Where it stood last, for the shatter (the figure may be gone by then).
    const last = { core: new THREE.Vector3(), ground: new THREE.Vector3(), radius: a0?.bodyRadius ?? 0.3, reach: Math.max(a0?.groundRx ?? 0.3, a0?.groundRz ?? 0.3), h };
    const v = new THREE.Vector3();
    ctx.every((_dt, age) => {
      const a = ctx.anchors();
      if (!a) return;
      last.core.copy(a.core);
      last.ground.copy(a.ground);
      last.radius = a.bodyRadius;
      last.reach = Math.max(a.groundRx, a.groundRz);
      const o = ctx.group.position;
      const grow = Math.min(1, age / GROW);
      // The shell wraps the body: round it, and as long and as wide as its footprint, turned as it is.
      shell.position.set(a.core.x - o.x, a.core.y - o.y, a.core.z - o.z);
      shell.rotation.y = a.yaw;
      shell.scale.set(Math.max(a.bodyRadius * 1.55, a.groundRx * 0.85), Math.max(a.bodyRadius * 1.2, a.height * 0.5), Math.max(a.bodyRadius * 1.55, a.groundRz * 0.85));
      const n = a.spots.length;
      for (const s of shards) {
        let at = 0;
        if (s.spot >= 0 && n > 0) {
          const p = a.spots[s.spot % n];
          const r = a.bodyRadius * 0.55 * s.reach;
          s.mesh.position.set(p.x - o.x + Math.cos(s.angle) * r, p.y - o.y, p.z - o.z + Math.sin(s.angle) * r);
          at = Math.min(0.8, Math.max(0, (p.y - a.ground.y) / a.height) * 0.8);
        }
        const k = Math.min(1, Math.max(0, (grow - at * 0.6) / 0.4));
        const e = 1 - (1 - k) ** 3;
        s.mesh.scale.set(s.full.x * Math.max(e, 0.001), s.full.y * Math.max(e, 0.001), s.full.z * Math.max(e, 0.001));
      }
      // The spikes stand on the ground round the footprint (round the body, for a flier over it).
      for (const sp of spikes) {
        onEllipse(a, sp.angle, 1.05, v);
        sp.mesh.position.set(v.x - o.x, (a.afloat > 0 ? a.core.y - a.bodyRadius * 0.6 : a.ground.y) - o.y, v.z - o.z);
      }
      mat.emissiveIntensity = 0.35 + Math.sin(age * 3) * 0.12; // a slow glimmer
      mat.opacity = 0.62 * Math.min(1, grow + 0.2);
      (shell.material as THREE.MeshStandardMaterial).opacity = 0.2 * grow;
    });

    return {
      update: (stacks) => glints.setRate(7 + 3 * stacks),
      stop() {
        mist.stop();
        // The ice cracks and falls away: shards where it stood (the group is gone by now, so they are made from particles).
        const { core, ground, radius, reach, h: hh } = last;
        const at = core.clone();
        ctx.particles.emit({ shape: { kind: "sphere", at, radius: radius * 1.2 }, texture: "chip", blend: "normal", burst: 26, speed: [0.8, 2.6], outward: [0.5, 2], gravity: 7, lifetime: [0.6, 1.1], size: [hh * 0.1, hh * 0.05], spin: [-6, 6], color: [ICE, ICE_DEEP, "#9ad4f5"] });
        ctx.particles.emit({ shape: { kind: "sphere", at, radius: radius * 1.3 }, texture: "sparkle", burst: 18, speed: [0.5, 2], spread: Math.PI, gravity: 1, lifetime: [0.4, 0.9], size: [hh * 0.12, 0], color: ["#ffffff", ICE] });
        ctx.particles.emit({ shape: { kind: "disc", at: ground.clone(), radius: Math.max(reach, radius) }, texture: "smoke", blend: "normal", burst: 10, outward: [0.8, 2], rise: 0.3, drag: 1.5, lifetime: [0.8, 1.4], size: [hh * 0.25, hh * 0.6], color: FROST, opacity: [0.5, 0] });
        ctx.sound("shatter");
        geo.dispose();
        mat.dispose();
        shell.geometry.dispose();
        (shell.material as THREE.Material).dispose();
      },
    };
  },
});

export const sounds = defineLookSounds({
  // Ice crackling closed: brittle high ticks over a cold hiss.
  gain: {
    length: 0.7,
    render: (k) => {
      k.noise(0, { filter: "highpass", freq: 5000, decay: 0.5, gain: 0.12, attack: 0.1 });
      for (let i = 0; i < 6; i++) k.noise(0.04 + i * 0.09 * k.wobble(0.3), { filter: "bandpass", freq: 3200 * k.wobble(0.4), q: 6, decay: 0.04, gain: 0.3 });
      k.tone(0.1, { type: "triangle", freq: 1800 * k.wobble(0.1), freqTo: 900, decay: 0.3, gain: 0.08 });
    },
    play: { gainDb: -4, pitch: [-1, 1] },
  },
  cues: {
    shatter: {
      length: 0.9,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 1800, q: 1.5, decay: 0.12, gain: 0.5 });
        for (let i = 0; i < 9; i++) k.noise(0.03 + i * 0.05 * k.wobble(0.3), { filter: "highpass", freq: 4500 * k.wobble(0.3), decay: 0.07, gain: 0.25 });
        k.tone(0.02, { type: "triangle", freq: 2400, freqTo: 600, decay: 0.4, gain: 0.1 });
      },
    },
  },
});
