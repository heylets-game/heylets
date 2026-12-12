// Smoke Bomb (Rogue): a small round clay bomb with a short fuse is lobbed in a high arc, spinning, trailing a thin
// grey smoke and fuse sparks. It pops on the ground in the middle of the area with a flash and clay shards, and thick
// charcoal-and-grey smoke rolls outward along the ground in a fast ring until it fills every hex, then swells upward
// into the lasting smoke (drawn by TacticsLayer, "smoke rolling up off it"). Everyone inside is struck together.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const GREY = "#a8b0ba";
const CHARCOAL = "#4a4f57";
const FLIGHT = 0.55;

/** A small round grey-black clay bomb with a short fuse. */
function buildBomb(): THREE.Group {
  const g = new THREE.Group();
  const clay = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 1), new THREE.MeshLambertMaterial({ color: "#3a3d44", flatShading: true }));
  const ink = new THREE.Mesh(clay.geometry.clone(), new THREE.MeshBasicMaterial({ color: "#101114", side: THREE.BackSide }));
  ink.scale.setScalar(1.12);
  const fuse = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.08, 0.02), new THREE.MeshLambertMaterial({ color: "#c9a46a", flatShading: true }));
  fuse.position.y = 0.17;
  fuse.rotation.z = 0.3;
  const tip = new THREE.Mesh(new THREE.IcosahedronGeometry(0.03, 0), new THREE.MeshBasicMaterial({ color: "#ffd27a" }));
  tip.position.set(-0.025, 0.215, 0);
  g.add(clay, ink, fuse, tip);
  return g;
}

export const move = defineMove({
  gesture: "cast",
  magic: false,
  strikes: "manual",
  lasts: 2,
  play(ctx) {
    const from = ctx.caster.hand.clone();
    const to = (ctx.aimedGround ?? ctx.areaCentre).clone();
    const bomb = buildBomb();
    bomb.position.copy(from);
    ctx.add(bomb);
    ctx.sound("fuse");
    let shed = 0;
    let t = 0;
    const lift = Math.max(1.6, from.distanceTo(to) * 0.35);
    ctx.every((dt) => {
      t += dt / FLIGHT;
      if (t >= 1) {
        ctx.remove(bomb);
        bomb.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) {
            m.geometry.dispose();
            (m.material as THREE.Material).dispose();
          }
        });
        return false;
      }
      const at = ctx.arc(from, to, lift, t);
      bomb.position.copy(at);
      bomb.rotation.z += dt * 14;
      bomb.rotation.x += dt * 9;
      const tip = at.clone().add(new THREE.Vector3(0, 0.22, 0));
      ctx.particles.emit({ shape: { kind: "point", at: tip }, texture: "sparkle", burst: 1, spread: Math.PI, speed: [0.5, 1.4], gravity: 2, lifetime: [0.12, 0.25], size: [0.12, 0.02], color: ["#fff1c9", "#ffb25a"] });
      shed -= dt;
      if (shed <= 0) {
        shed = 0.035;
        ctx.particles.emit({ shape: { kind: "point", at: tip }, texture: "smoke", blend: "normal", burst: 1, speed: [0.05, 0.3], rise: 0.3, lifetime: [0.5, 0.8], size: [0.1, 0.34], color: [GREY, CHARCOAL], opacity: [0.7, 0] });
      }
      return true;
    });

    ctx.after(FLIGHT, () => {
      const c = to.clone();
      const radius = Math.max(ctx.areaRadius, 1);
      ctx.sound("pop");
      ctx.sound("billow", undefined, { delay: 0.08 });
      // The pop: a flash, shards of clay, a sharp ring along the ground.
      ctx.fx.flash(c.clone().setY(c.y + 0.2), "#ffffff", 1.6);
      ctx.fx.ring(c, 0.8, GREY, 0.25);
      ctx.particles.emit({ shape: { kind: "point", at: c.clone().setY(c.y + 0.15) }, texture: "chip", blend: "normal", burst: 14, spread: Math.PI * 0.6, direction: new THREE.Vector3(0, 1, 0), speed: [2, 4.5], gravity: 11, lifetime: [0.4, 0.7], size: [0.1, 0.07], color: ["#4a4d55", "#2a2c31"], spin: [-8, 8] });
      // Billowing smoke races out along the ground to the edge of the area (a shell of big puffs, faster outward).
      ctx.particles.emit({ shape: { kind: "disc", at: c.clone().setY(c.y + 0.1), radius: 0.3 }, texture: "smoke", blend: "normal", burst: 46, outward: [radius * 2.2, radius * 3.6], drag: 2.4, rise: 0.4, turbulence: 0.5, lifetime: [0.9, 1.3], size: [0.5, 1.5], sizeJitter: 0.3, color: [CHARCOAL, GREY, GREY], opacity: [0.9, 0.8, 0], spin: [-1, 1] });
      // Then the whole area swells upward into the lasting smoke.
      ctx.after(0.3, () => {
        ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area }, texture: "smoke", blend: "normal", burst: 3, speed: [0.1, 0.5], rise: 1.4, turbulence: 0.5, lifetime: [0.8, 1.3], size: [0.8, 1.7], color: [GREY, CHARCOAL], opacity: [0, 0.7, 0] });
      });
      ctx.after(0.1, () => ctx.strikeAll()); // everyone in the cloud, together
    });
    return () => {
      ctx.remove(bomb);
    };
  },
});

export const sounds = defineSounds({
  attack: {
    length: 0.3,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 1400 * k.wobble(0.1), q: 0.7, attack: 0.04, decay: 0.15, gain: 0.07 });
    },
  },
  impact: { length: 0.3, render: (k) => k.noise(0, { filter: "lowpass", freq: 700, decay: 0.2, gain: 0.2 }) },
  miss: { length: 0.3, render: (k) => k.noise(0, { filter: "lowpass", freq: 600, decay: 0.2, gain: 0.12 }) },
  cues: {
    // A fizzing fuse through the throw.
    fuse: {
      length: 0.6,
      render: (k) => {
        k.noise(0, { filter: "highpass", freq: 3500, freqTo: 5500, attack: 0.03, decay: 0.5, gain: 0.12 });
        for (let i = 0; i < 10; i++) k.noise(0.04 * i + k.rnd() * 0.03, { filter: "bandpass", freq: 4500 + k.rnd() * 3000, q: 3, decay: 0.03, gain: 0.07 + k.rnd() * 0.05 });
      },
    },
    // The sharp pop of the clay cracking.
    pop: {
      length: 0.35,
      render: (k) => {
        k.noise(0, { filter: "highpass", freq: 1800, attack: 0.002, decay: 0.08, gain: 0.5 });
        k.noise(0, { filter: "bandpass", freq: 1000 * k.wobble(0.1), q: 1, attack: 0.002, decay: 0.2, gain: 0.35 });
        k.tone(0, { type: "sine", freq: 180, freqTo: 70, attack: 0.002, decay: 0.2, gain: 0.35 });
      },
    },
    // A big whooshing hiss of smoke billowing out.
    billow: {
      length: 1.2,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 900, freqTo: 3000, q: 0.5, attack: 0.15, decay: 0.8, gain: 0.3 });
        k.noise(0, { filter: "highpass", freq: 4000, attack: 0.2, decay: 0.7, gain: 0.1 });
        k.noise(0.1, { filter: "lowpass", freq: 300, freqTo: 800, attack: 0.2, decay: 0.7, gain: 0.2 });
      },
    },
  },
});
