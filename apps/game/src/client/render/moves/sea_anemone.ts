// Sea Anemone (Druid): the Druid flicks a seed of pink light that arcs to the hex (up to 5 off). It sinks in, a small
// tide pool of seawater spreads over the hex with bubbles, and the anemone blooms up out of it: soft pink and coral
// tentacles unfurling outward and swaying (about the size and colour of the lasting anemone the weather draws in
// TacticsLayer, which takes over as this ends), a puff of pink spores drifting up and out over the hex and its
// neighbours, and a ring of sparkling bubbles. About 1.5 s.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const PINK = "#ff7ab8";
const CORAL = "#ff9a7a";
const PALE = "#ffe0ee";
const WATER = "#3fb8c8";
const DEEP = "#1f7f90";
const UP = new THREE.Vector3(0, 1, 0);

const SEED = 0.4; // the seed's flight
const BLOOM = SEED + 0.4; // the anemone blooms up
const END = BLOOM + 0.8;
const FRONDS = 16; // as many as the lasting look
const REACH = 0.42; // how far out its fronds lean, as the lasting look's do

export const move = defineMove({
  gesture: "cast",
  magic: true,
  strikes: "manual",
  lasts: 2,
  play(ctx) {
    const at = (ctx.aimedGround ?? ctx.areaCentre).clone();
    const from = ctx.caster.hand.clone();
    const lift = (v: THREE.Vector3, y: number) => v.clone().add(new THREE.Vector3(0, y, 0));
    const tmp = new THREE.Vector3();

    // The seed of pink light, arcing over to the hex.
    ctx.sound("seed", from);
    ctx.particles.emit({ shape: { kind: "point", at: from }, texture: "sparkle", burst: 8, speed: [0.5, 1.4], spread: Math.PI, lifetime: [0.25, 0.45], size: [0.14, 0.03], color: [PALE, PINK] });
    const target = lift(at, 0.1);
    ctx.every((dt, age) => {
      const t = Math.min(1, age / SEED);
      tmp.copy(ctx.arc(from, target, 1.1, t));
      ctx.particles.emit({ shape: { kind: "point", at: tmp.clone() }, texture: "glow", burst: 2, speed: [0, 0.4], spread: Math.PI, lifetime: [0.25, 0.4], size: [0.24, 0.04], color: [PALE, PINK, CORAL], opacity: [0.9, 0] });
      return t < 1;
    });

    // It sinks in; a small tide pool spreads over the hex with bubbles.
    ctx.after(SEED, () => {
      ctx.sound("pool", at);
      ctx.fx.ring(at, 0.9, WATER, 0.45);
      ctx.particles.emit({ shape: { kind: "point", at: lift(at, 0.1) }, texture: "sparkle", burst: 8, speed: [0.4, 1.2], spread: Math.PI, lifetime: [0.2, 0.4], size: [0.14, 0.03], color: [PALE, PINK] });
      ctx.particles.emit({ shape: { kind: "disc", at: lift(at, 0.04), radius: 0.7 }, texture: "glow", burst: 0, rate: 40, duration: 0.5, flat: true, speed: 0, lifetime: [0.5, 0.8], size: [0.4, 0.95], color: [DEEP, WATER], opacity: [0.3, 0.4, 0] });
      ctx.particles.emit({ shape: { kind: "disc", at: lift(at, 0.05), radius: 0.6 }, texture: "bubble", burst: 0, rate: 22, duration: 0.45, rise: 0.8, speed: [0, 0.3], lifetime: [0.4, 0.7], size: [0.1, 0.16], color: [PALE, WATER] });
    });

    // The bloom: fronds unfurl outward and sway, the same pinks as the lasting anemone, then it takes over.
    ctx.after(BLOOM, () => {
      ctx.sound("bloom", at);
      ctx.sound("spores", at, { delay: 0.2 });
      ctx.strikeAll();
      ctx.fx.ring(at, 1.9, PINK, 0.5);
      ctx.fx.flash(lift(at, 0.4), PINK, 0.7);
      ctx.particles.emit({ shape: { kind: "disc", at: lift(at, 0.08), radius: 0.15 }, texture: "droplet", burst: 14, direction: UP, spread: 0.6, speed: [1.5, 3], gravity: 9, lifetime: [0.4, 0.7], size: [0.1, 0.04], color: [PALE, WATER] });
      // Spores drifting up and out over the hex and the six round it.
      ctx.particles.emit({ shape: { kind: "disc", at: lift(at, 0.2), radius: 0.45 }, texture: "glow", burst: 40, direction: UP, spread: 0.9, speed: [0.3, 1], outward: [0.4, 1.6], rise: 0.5, turbulence: 0.8, lifetime: [0.8, 1.3], size: [0.14, 0.04], color: [PALE, PINK, CORAL], opacity: [0.9, 0.7, 0] });
      ctx.particles.emit({ shape: { kind: "ring", at: lift(at, 0.15), radius: 0.9, width: 0.8 }, texture: "speck", burst: 18, rise: 0.4, speed: [0, 0.4], turbulence: 0.6, lifetime: [0.7, 1.2], size: [0.1, 0.03], color: [PALE, PINK], opacity: [0.8, 0] });
      // A ring of sparkling bubbles.
      ctx.particles.emit({ shape: { kind: "ring", at: lift(at, 0.08), radius: 0.8, width: 0.15 }, texture: "bubble", burst: 14, rise: 0.9, speed: [0, 0.3], lifetime: [0.6, 1], size: [0.1, 0.15], color: [PALE, WATER] });
      ctx.particles.emit({ shape: { kind: "ring", at: lift(at, 0.1), radius: 0.8, width: 0.15 }, texture: "sparkle", burst: 12, speed: 0, rise: 0.5, lifetime: [0.5, 0.9], size: [0.14, 0.03], color: [PALE, CORAL] });

      // The fronds: cones that grow up and lean out, swaying, to rest where the lasting ones stand.
      const geom = new THREE.ConeGeometry(0.045, 1, 5);
      geom.translate(0, 0.5, 0);
      const mat = new THREE.MeshBasicMaterial({ vertexColors: false, transparent: true, opacity: 0.95 });
      const fronds = new THREE.InstancedMesh(geom, mat, FRONDS);
      const base = new THREE.Color(PINK);
      const tip = new THREE.Color(CORAL);
      const phase: number[] = [];
      const lean: number[] = [];
      const len: number[] = [];
      const tint = new THREE.Color();
      for (let k = 0; k < FRONDS; k++) {
        phase.push(Math.random() * Math.PI * 2);
        lean.push(0.6 + Math.random() * 0.3);
        len.push(0.32 + Math.random() * 0.16);
        fronds.setColorAt(k, tint.copy(base).lerp(tip, k % 2 ? 0.55 : 0.1).offsetHSL(0, 0, 0.06));
      }
      fronds.renderOrder = 3;
      ctx.add(fronds);
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const e = new THREE.Euler();
      const pos = new THREE.Vector3();
      const scale = new THREE.Vector3();
      const GROW = 0.45;
      const LIFE = END - BLOOM;
      ctx.every((dt, age) => {
        const grow = Math.min(1, age / GROW);
        const eased = 1 - Math.pow(1 - grow, 3);
        for (let k = 0; k < FRONDS; k++) {
          const a = (k / FRONDS) * Math.PI * 2;
          // Starts upright and tight, unfurls outward, and sways.
          const sway = Math.sin(age * 5 + phase[k]) * 0.12 * eased;
          const tilt = lean[k] * eased + sway;
          const d = (0.1 + (REACH - 0.1) * eased) * 0.8;
          q.setFromEuler(e.set(Math.sin(a) * tilt, 0, -Math.cos(a) * tilt));
          pos.set(at.x + Math.cos(a) * d, at.y + 0.12, at.z + Math.sin(a) * d);
          scale.set(1, len[k] * (0.2 + 0.8 * eased), 1);
          m.compose(pos, q, scale);
          fronds.setMatrixAt(k, m);
        }
        fronds.instanceMatrix.needsUpdate = true;
        // Hand over to the lasting anemone: fade out at the end.
        mat.opacity = 0.95 * Math.min(1, Math.max(0, (LIFE - age) / 0.25));
        if (age >= LIFE) {
          ctx.remove(fronds);
          geom.dispose();
          mat.dispose();
          fronds.dispose();
          return false;
        }
        return true;
      });
    });

    ctx.after(END, () => ctx.strikeAll());
  },
});

export const sounds = defineSounds({
  attack: {
    // A soft airy flick of the hand.
    length: 0.35,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 2200, freqTo: 3600, q: 2, attack: 0.08, decay: 0.18, gain: 0.12 });
    },
  },
  cues: {
    // A soft rising chime as the seed flies.
    seed: {
      length: 0.6,
      render: (k) => {
        k.tone(0, { type: "sine", freq: 780, freqTo: 1180, attack: 0.05, decay: 0.35, gain: 0.14 });
        k.tone(0.08, { type: "sine", freq: 1170, freqTo: 1770, attack: 0.04, decay: 0.3, gain: 0.08 });
        k.tone(0.16, { type: "triangle", freq: 1560, freqTo: 2340, attack: 0.03, decay: 0.2, gain: 0.05 });
      },
    },
    // A bubbling gurgle as the pool forms.
    pool: {
      length: 0.6,
      render: (k) => {
        k.noise(0, { filter: "lowpass", freq: 450, freqTo: 900, attack: 0.15, decay: 0.3, gain: 0.2 });
        for (let i = 0; i < 8; i++) k.tone(0.05 * i + k.rnd() * 0.04, { type: "sine", freq: 280 + k.rnd() * 400, freqTo: 700 + k.rnd() * 500, decay: 0.07, gain: 0.11 });
      },
    },
    // The wet, soft unfurling swell of the bloom.
    bloom: {
      length: 0.9,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 500, freqTo: 1800, q: 0.9, attack: 0.3, decay: 0.45, gain: 0.3 });
        k.tone(0, { type: "sine", freq: 220, freqTo: 330, attack: 0.25, decay: 0.5, gain: 0.16 });
        k.tone(0.1, { type: "sine", freq: 440, freqTo: 660, attack: 0.25, decay: 0.45, gain: 0.08 });
        for (let i = 0; i < 4; i++) k.noise(0.2 + i * 0.07, { filter: "bandpass", freq: 900 + k.rnd() * 700, q: 3, decay: 0.07, gain: 0.07 });
      },
    },
    // A gentle fizz of spores.
    spores: {
      length: 0.8,
      render: (k) => {
        k.noise(0, { filter: "highpass", freq: 5000, freqTo: 7500, attack: 0.15, decay: 0.5, gain: 0.1 });
        for (let i = 0; i < 9; i++) k.tone(0.06 * i + k.rnd() * 0.05, { type: "sine", freq: 1800 + k.rnd() * 1800, decay: 0.06, gain: 0.04 });
      },
    },
  },
});
