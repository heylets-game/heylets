// Frozen: the figure stands locked in a crust of pale-blue ice. Faceted shards ring the feet and legs and creep up the
// body as it closes, cold mist sinks off it and spills along the ground, glints twinkle on the ice, and when it ends
// the ice cracks and falls away in shards and a puff of frost. Meshes ride `ctx.group`; the rest is particles.

import * as THREE from "three";
import { defineLookSounds } from "../../audio/moveSounds";
import { defineLook } from "./types";

const ICE = "#bfe8ff";
const ICE_DEEP = "#7dd3fc";
const FROST = "#e8f6ff";
const SHARDS = 22;
const GROW = 0.7; // seconds for the ice to close over the figure

export const look = defineLook({
  attach(ctx) {
    const h = ctx.height();
    const geo = new THREE.ConeGeometry(1, 1, 4, 1); // a faceted four-sided crystal, base on y = 0
    geo.translate(0, 0.5, 0);
    const mat = new THREE.MeshStandardMaterial({ color: ICE, emissive: ICE_DEEP, emissiveIntensity: 0.35, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.62, flatShading: true, depthWrite: false });
    const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: FROST, emissive: ICE_DEEP, emissiveIntensity: 0.25, transparent: true, opacity: 0.2, flatShading: true, depthWrite: false }));
    shell.scale.set(h * 0.32, h * 0.5, h * 0.32);
    shell.position.y = h * 0.5;
    ctx.group.add(shell);

    // Crystals: low and fat round the feet, taller and thinner higher up, each leaning out a little.
    const shards: { mesh: THREE.Mesh; full: THREE.Vector3; at: number }[] = [];
    for (let i = 0; i < SHARDS; i++) {
      const t = i / (SHARDS - 1); // 0 at the feet, 1 at the shoulders
      const a = i * 2.399 + Math.sin(i * 7.1) * 0.4; // golden angle: even round the body
      const r = h * (0.2 - t * 0.06);
      const mesh = new THREE.Mesh(geo, mat);
      const height = h * (0.22 + 0.1 * Math.sin(i * 3.7) ** 2 + (1 - t) * 0.08);
      const width = h * (0.09 - t * 0.03);
      const y = h * (t * 0.62);
      mesh.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      mesh.rotation.set(Math.sin(a) * 0.35, a, -Math.cos(a) * 0.35);
      mesh.rotateY(i);
      ctx.group.add(mesh);
      shards.push({ mesh, full: new THREE.Vector3(width, height, width), at: t * 0.8 });
      mesh.scale.setScalar(0.001);
    }
    // A few big spikes pushing out of the ground at the feet.
    for (let i = 0; i < 5; i++) {
      const a = i * 1.26 + 0.4;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(Math.cos(a) * h * 0.26, 0, Math.sin(a) * h * 0.26);
      mesh.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
      ctx.group.add(mesh);
      shards.push({ mesh, full: new THREE.Vector3(h * 0.1, h * (0.3 + 0.05 * (i % 3)), h * 0.1), at: 0 });
      mesh.scale.setScalar(0.001);
    }

    const feet = () => ctx.feet() ?? ctx.group.position;
    // Cold mist sinking off the ice and spilling over the ground.
    const mist = ctx.emit({ shape: { kind: "disc", at: feet().clone(), radius: h * 0.3 }, follow: ctx.feet, texture: "smoke", blend: "normal", rate: 9, lifetime: [1, 1.8], outward: [0.2, 0.7], rise: -0.1, drag: 1.2, turbulence: 0.2, size: [h * 0.2, h * 0.5], color: [FROST, "#cfeaff"], opacity: [0, 0.35, 0] });
    // Glints twinkling over the whole figure.
    const glints = ctx.emit({ shape: { kind: "body", feet: feet().clone(), height: h, radius: h * 0.2, shell: true }, texture: "sparkle", rate: 7, lifetime: [0.4, 0.9], speed: 0, size: [0, h * 0.1, 0], spin: [-1, 1], color: ["#ffffff", ICE], opacity: [0, 1, 0] });
    ctx.emit({ shape: { kind: "body", feet: feet().clone(), height: h, radius: h * 0.25 }, texture: "flake", rate: 4, lifetime: [1, 1.8], gravity: 0.2, drag: 1, size: h * 0.05, color: FROST });

    let last = { at: feet().clone(), h };
    ctx.every((dt, age) => {
      const f = ctx.feet();
      if (f) last = { at: f.clone(), h: ctx.height() };
      const grow = Math.min(1, age / GROW);
      for (const s of shards) {
        const k = Math.min(1, Math.max(0, (grow - s.at * 0.6) / 0.4));
        const e = 1 - (1 - k) ** 3;
        s.mesh.scale.set(s.full.x * Math.max(e, 0.001), s.full.y * Math.max(e, 0.001), s.full.z * Math.max(e, 0.001));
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
        const { at, h: hh } = last;
        ctx.particles.emit({ shape: { kind: "body", feet: at, height: hh * 0.8, radius: hh * 0.22 }, texture: "chip", blend: "normal", burst: 26, speed: [0.8, 2.6], outward: [0.5, 2], gravity: 7, lifetime: [0.6, 1.1], size: [hh * 0.1, hh * 0.05], spin: [-6, 6], color: [ICE, ICE_DEEP, "#9ad4f5"] });
        ctx.particles.emit({ shape: { kind: "body", feet: at, height: hh * 0.9, radius: hh * 0.2 }, texture: "sparkle", burst: 18, speed: [0.5, 2], spread: Math.PI, gravity: 1, lifetime: [0.4, 0.9], size: [hh * 0.12, 0], color: ["#ffffff", ICE] });
        ctx.particles.emit({ shape: { kind: "disc", at, radius: hh * 0.25 }, texture: "smoke", blend: "normal", burst: 10, outward: [0.8, 2], rise: 0.3, drag: 1.5, lifetime: [0.8, 1.4], size: [hh * 0.25, hh * 0.6], color: FROST, opacity: [0.5, 0] });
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
