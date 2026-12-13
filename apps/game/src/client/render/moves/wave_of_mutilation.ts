// Wave of Mutilation (Bard): a heavy chord slammed out in a band of sound. A towering curved wavefront of distorted
// violet sound rolls out from the Bard across the whole band (jagged dark notes caught in it, warped ring bands left
// rippling on the ground behind it, grass and dust thrown back); each enemy is struck as the front passes over them
// (a single sweep, not separate blows), jolted with a shuddering ring and violet sparks. About 1.4 seconds.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { noteTexture } from "../fx/noteTexture";
import { defineMove } from "./types";

const VIOLET = "#a78bfa";
const DEEP = "#4c1d95";
const PALE = "#ede9fe";
const WIND_UP = 0.18; // the slam before the wave leaves
const SWEEP = 0.85; // the front's trip across the band
const SLICES = 7; // emitters across the width of the front

export const move = defineMove({
  gesture: "burst",
  strikes: "manual",
  lasts: 2.2,
  play(ctx) {
    const from = ctx.caster.ground.clone();
    const fwd = ctx.facing.clone().setY(0);
    if (fwd.lengthSq() < 0.001) fwd.set(0, 0, 1);
    fwd.normalize();
    const side = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const along = (p: THREE.Vector3) => (p.x - from.x) * fwd.x + (p.z - from.z) * fwd.z;
    const across = (p: THREE.Vector3) => (p.x - from.x) * side.x + (p.z - from.z) * side.z;
    let length = 3;
    let half = 1.2;
    for (const p of ctx.area) {
      length = Math.max(length, along(p));
      half = Math.max(half, Math.abs(across(p)));
    }
    half += 0.35;
    const at = (a: number, s: number, y = 0.1) => from.clone().addScaledVector(fwd, a).addScaledVector(side, s).setY(from.y + y);

    // 1. The slam: a crouched shock at the Bard's feet before the wave leaves.
    ctx.sound("slam");
    ctx.fx.ring(from, 1.8, VIOLET, 0.4);
    ctx.fx.ring(from, 1.1, DEEP, 0.35);
    ctx.particles.emit({ shape: { kind: "disc", at: at(0, 0, 0.1), radius: 0.9 }, texture: "smoke", blend: "normal", burst: 14, outward: [1, 2.4], rise: 0.5, lifetime: [0.4, 0.8], size: [0.35, 0.8], opacity: [0.7, 0.4, 0], color: ["#c9bfa8", "#7a6f5a"] });
    ctx.particles.emit({ shape: { kind: "sphere", at: at(0.4, 0, 1), radius: 0.4 }, texture: "sparkle", burst: 14, speed: [1, 3], lifetime: [0.3, 0.6], size: [0.3, 0.04], color: [PALE, VIOLET], spread: Math.PI });

    // 2. The front: SLICES emitters across the width, the middle ahead of the edges so the front curves like a sea
    // wave; each throws a wall of violet glow, dark notes, glitching streaks and flung grass and dust.
    const front = Array.from({ length: SLICES }, () => new THREE.Vector3());
    const lead = new THREE.Vector3(); // the crest, which the sound follows
    let rolling = false;
    const place = (reach: number) => {
      for (let i = 0; i < SLICES; i++) {
        const s = (i / (SLICES - 1)) * 2 - 1;
        const a = Math.max(0, reach - Math.abs(s) * Math.abs(s) * 0.9);
        front[i].copy(at(a, s * half, 0.7 + Math.cos(s * 1.4) * 0.3));
      }
      lead.copy(at(reach, 0, 0.8));
    };
    place(0);
    const emitters: { stop(): void }[] = [];
    ctx.after(WIND_UP, () => {
      rolling = true;
      ctx.sound("roll", lead);
      for (let i = 0; i < SLICES; i++) {
        const pt = front[i];
        const follow = () => (rolling ? pt : null);
        emitters.push(
          ctx.particles.emit({ shape: { kind: "sphere", at: pt, radius: 0.35 }, texture: "glow", rate: 34, lifetime: [0.3, 0.5], size: [0.9, 0.4], opacity: [0.8, 0.6, 0], color: [PALE, VIOLET, DEEP], speed: [0, 0.4], follow }),
          ctx.particles.emit({ shape: { kind: "line", from: pt.clone().setY(pt.y - 0.5), to: pt.clone().setY(pt.y + 0.6) }, texture: "streak", rate: 22, lifetime: [0.2, 0.4], size: [0.1, 0.5], color: [VIOLET, "#f0abfc", DEEP], direction: fwd, spread: 0.35, speed: [0.5, 2], angle: Math.atan2(fwd.x, fwd.z), follow }),
          ctx.particles.emit({ shape: { kind: "point", at: pt }, texture: noteTexture(i % 2 ? "single" : "pair"), blend: "normal", rate: 9, lifetime: [0.4, 0.7], size: [0.3, 0.18], color: [DEEP, "#1e0a3c", VIOLET], speed: [0.3, 1.2], spread: Math.PI, gravity: 1, spin: [-6, 6], opacity: [1, 0.9, 0], follow }),
          ctx.particles.emit({ shape: { kind: "point", at: pt.clone().setY(from.y + 0.15) }, texture: i % 2 ? "leaf" : "smoke", blend: "normal", rate: 14, direction: new THREE.Vector3(0, 1, 0).addScaledVector(fwd, -1.2), spread: 0.6, speed: [1, 2.6], gravity: 4, lifetime: [0.4, 0.8], size: [0.18, 0.3], opacity: [0.8, 0.5, 0], color: i % 2 ? ["#6b8f3a", "#9bb860"] : ["#c9bfa8", "#7a6f5a"], spin: [-4, 4], follow: () => (rolling ? pt.clone().setY(from.y + 0.15) : null) }),
        );
      }
      // Warped ring bands left rippling on the ground behind the front, and the ground jolting under it.
      let nextBand = 0;
      ctx.every((_dt, age) => {
        const t = Math.min(age / SWEEP, 1);
        const reach = t * (length + 0.8);
        place(reach);
        while (nextBand <= reach) {
          const c = at(nextBand, 0, 0.06);
          ctx.particles.emit({ shape: { kind: "point", at: c }, texture: "ring", flat: true, burst: 1, lifetime: [0.45, 0.6], size: [half * 0.9, half * 2.2], opacity: [0.9, 0.5, 0], color: [VIOLET, DEEP], angle: Math.atan2(fwd.x, fwd.z), spin: [-0.4, 0.4], speed: 0 });
          ctx.particles.emit({ shape: { kind: "line", from: at(nextBand, -half, 0.05), to: at(nextBand, half, 0.05) }, texture: "speck", burst: 3, speed: [0.3, 1], rise: 0.8, lifetime: [0.3, 0.5], size: [0.12, 0.02], color: [PALE, VIOLET] });
          nextBand += 0.55;
        }
        if (t >= 1) {
          rolling = false;
          for (const e of emitters) e.stop();
          return false;
        }
      });
    });

    // 3. Each enemy is struck as the front reaches them: a shuddering ring and violet sparks.
    for (const target of ctx.targets) {
      const delay = WIND_UP + Math.min(Math.max(along(target.ground), 0) / (length + 0.8), 1) * SWEEP;
      ctx.after(delay, () => {
        ctx.strike(target);
        ctx.sound("hit", target.ground);
        ctx.fx.ring(target.ground, 1.2, VIOLET, 0.4);
        ctx.after(0.1, () => ctx.fx.ring(target.ground, 0.8, DEEP, 0.35));
        const chest = target.follow() ?? target.ground.clone().setY(target.ground.y + 0.8);
        ctx.particles.emit({ shape: { kind: "sphere", at: chest, radius: 0.25 }, texture: "sparkle", burst: 14, speed: [1.5, 3.5], gravity: 2, lifetime: [0.3, 0.6], size: [0.28, 0.04], color: [PALE, VIOLET], spread: Math.PI });
        ctx.particles.emit({ shape: { kind: "sphere", at: chest, radius: 0.2 }, texture: noteTexture("single"), blend: "normal", burst: 4, speed: [0.8, 2], gravity: 2, lifetime: [0.4, 0.7], size: [0.26, 0.15], color: [DEEP, VIOLET], spin: [-5, 5], spread: Math.PI });
        ctx.particles.emit({ shape: { kind: "disc", at: target.ground.clone().setY(target.ground.y + 0.1), radius: 0.4 }, texture: "smoke", blend: "normal", burst: 5, outward: [0.5, 1.5], rise: 0.4, lifetime: [0.3, 0.6], size: [0.25, 0.55], opacity: [0.6, 0.3, 0], color: ["#c9bfa8", "#7a6f5a"] });
      });
    }
  },
});

export const sounds = defineSounds({
  attack: {
    length: 0.7,
    render: (k) => {
      // A distorted power chord (root and fifth, detuned saws through a hard clip) slammed low.
      for (const f of [82.4, 123.5, 165]) {
        k.tone(0, { type: "sawtooth", freq: f * k.wobble(0.01), freqTo: f * 0.97, attack: 0.005, decay: 0.55, gain: 0.16, cut: 1400 });
        k.tone(0, { type: "square", freq: f * 1.012, freqTo: f * 0.98, attack: 0.005, decay: 0.5, gain: 0.1, cut: 1100 });
      }
      k.noise(0, { filter: "lowpass", freq: 900, decay: 0.25, gain: 0.3 });
    },
  },
  impact: {
    length: 0.4,
    render: (k) => {
      // A crunchy, discordant thud: a tritone of buzzing saws over a clipped noise burst.
      k.tone(0, { type: "sawtooth", freq: 110 * k.wobble(0.04), freqTo: 70, attack: 0.003, decay: 0.3, gain: 0.2, cut: 1600 });
      k.tone(0, { type: "square", freq: 156 * k.wobble(0.04), freqTo: 95, attack: 0.003, decay: 0.25, gain: 0.12, cut: 1800 });
      k.noise(0, { filter: "bandpass", freq: 1200 * k.wobble(0.2), q: 0.8, decay: 0.16, gain: 0.3 });
    },
  },
  miss: {
    length: 0.35,
    render: (k) => {
      k.tone(0, { type: "sawtooth", freq: 130 * k.wobble(0.04), freqTo: 90, attack: 0.01, decay: 0.25, gain: 0.12, cut: 900 });
      k.noise(0, { filter: "lowpass", freq: 700, decay: 0.2, gain: 0.18 });
    },
  },
  cues: {
    slam: {
      length: 0.8,
      render: (k) => {
        for (const f of [55, 82.4, 110]) k.tone(0, { type: "sawtooth", freq: f * k.wobble(0.01), freqTo: f * 0.9, attack: 0.004, decay: 0.6, gain: 0.2, cut: 1000 });
        k.noise(0, { filter: "lowpass", freq: 500, decay: 0.3, gain: 0.35 });
      },
    },
    // A rumbling roar that swells and fades as the wave travels.
    roll: {
      length: 1.1,
      render: (k) => {
        k.noise(0, { filter: "lowpass", freq: 250, freqTo: 900, attack: 0.3, decay: 0.7, gain: 0.4 });
        k.tone(0, { type: "sawtooth", freq: 60, freqTo: 48, attack: 0.25, decay: 0.8, gain: 0.18, cut: 500 });
        k.tone(0.05, { type: "square", freq: 64, freqTo: 50, attack: 0.25, decay: 0.75, gain: 0.1, cut: 450 });
      },
    },
    hit: {
      length: 0.4,
      render: (k) => {
        k.tone(0, { type: "square", freq: 190 * k.wobble(0.05), freqTo: 120, attack: 0.003, decay: 0.2, gain: 0.14, cut: 1800 });
        k.tone(0, { type: "sawtooth", freq: 270 * k.wobble(0.05), freqTo: 150, attack: 0.003, decay: 0.2, gain: 0.1, cut: 1800 });
        k.noise(0, { filter: "bandpass", freq: 1800, decay: 0.1, gain: 0.2 });
      },
      play: { cooldown: 0.05 },
    },
  },
});
