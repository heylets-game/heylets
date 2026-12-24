// Coral Burst (Druid): a crest of sharp coral bursts up along each row of the cone, the second taller and wider than the
// first and the third than the second, each in its own place and all but at once: a hair after the one before, so it reads
// as one eruption going away from the Druid. Earth and splinters are thrown up along each. Everyone in the cone is struck
// together as the last is up. They stand a moment, then sink. About 1.1 s. The coral is fx/coralGrowth.ts.
import * as THREE from "three";
import { hexDistance } from "@heylets/core";
import { defineSounds } from "../../audio/moveSounds";
import { CoralGrowth, SPINES } from "../fx/coralGrowth";
import { defineMove } from "./types";

const CORAL = SPINES.color;
const PALE = SPINES.tip;
const EARTH = "#7a5f43";
const DUST = "#c9b08a";
const UP = new THREE.Vector3(0, 1, 0);

/** Seconds from one row bursting up to the next. */
const STAGGER = 0.06;
const RISE = 0.18;
const HOLD = 0.5;
const SINK = 0.3;

/** How high a row stands `t` seconds after it bursts up: up fast and a little past its height, held, and back down. */
function height(t: number): number {
  if (t <= 0) return 0;
  if (t < RISE) return 1 + 2.4 * (t / RISE - 1) ** 3 + 1.4 * (t / RISE - 1) ** 2;
  const sunk = Math.min(1, Math.max(0, (t - RISE - HOLD) / SINK));
  return 1 - sunk * sunk;
}

export const move = defineMove({
  gesture: "cast",
  strikes: "manual",
  lasts: 1.4,
  play(ctx) {
    // The cone's hexes, by how many off the Druid they are.
    const rows: THREE.Vector3[][] = [];
    ctx.covered.forEach((h, i) => (rows[hexDistance(ctx.caster.hex, h) - 1] ??= []).push(ctx.area[i]));
    const lines = rows.filter((r) => r?.length > 0);
    const coral = new CoralGrowth(ctx.area, ctx.caster.ground, SPINES, lines);
    const last = (lines.length - 1) * STAGGER;
    const end = last + RISE + HOLD + SINK;
    coral.stand([]);
    ctx.add(coral.group);

    ctx.sound("burst", ctx.areaCentre);
    lines.forEach((_, row) => {
      const size = lines.length > 1 ? row / (lines.length - 1) : 1;
      const feet = coral.feet.filter((f) => f.row === row).map((f) => f.at);
      const some = (every: number) => feet.filter((_f, i) => i % every === 0);
      const delay = row * STAGGER;
      ctx.particles.emit({ shape: { kind: "hexes", centres: some(2), size: 0.25 }, texture: "chip", blend: "normal", burst: 1, delay, direction: ctx.facing.clone().multiplyScalar(0.5).add(UP), spread: 0.6, speed: [2, 3.5 + size * 2.5], gravity: 9, lifetime: [0.35, 0.7], size: [0.1, 0.05], color: [EARTH, DUST] });
      ctx.particles.emit({ shape: { kind: "hexes", centres: some(4), size: 0.4 }, texture: "smoke", blend: "normal", burst: 1, delay, direction: UP, spread: 1, speed: [0.4, 1.2], rise: 0.4, lifetime: [0.5, 0.9], size: [0.3, 0.6 + size * 0.5], color: [DUST, EARTH], opacity: [0.4, 0] });
      ctx.particles.emit({ shape: { kind: "hexes", centres: some(3), size: 0.3, height: [0.3, 0.6 + size * 0.6] }, texture: "chip", blend: "normal", burst: 1, delay: delay + RISE * 0.6, direction: UP, spread: 0.9, speed: [2, 4.5], gravity: 9, lifetime: [0.3, 0.6], size: [0.08, 0.04], spin: [-10, 10], color: [PALE, CORAL] });
      ctx.after(delay + RISE + HOLD, () => ctx.particles.emit({ shape: { kind: "hexes", centres: some(3), size: 0.3, height: [0.1, 0.3 + size * 0.5] }, texture: "chip", blend: "normal", burst: 1, speed: [0.2, 0.8], spread: Math.PI, gravity: 6, lifetime: [0.3, 0.55], size: [0.08, 0.04], color: [CORAL, PALE] }));
    });
    ctx.after(last + RISE * 0.6, () => {
      ctx.strikeAll();
      ctx.sound("crash", ctx.areaCentre);
    });
    ctx.every((_dt, age) => {
      coral.stand(lines.map((_, row) => height(age - row * STAGGER)));
      if (age < end) return true;
      ctx.remove(coral.group);
      coral.dispose();
      return false;
    });
    return () => coral.dispose();
  },
});

export const sounds = defineSounds({
  attack: {
    length: 0.4,
    render: (k) => {
      k.tone(0, { type: "sine", freq: 150, freqTo: 60, decay: 0.25, gain: 0.35 });
      k.noise(0, { filter: "lowpass", freq: 900, freqTo: 250, decay: 0.25, gain: 0.3 });
    },
  },
  impact: {
    length: 0.4,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 2600 * k.wobble(0.15), q: 2, decay: 0.06, gain: 0.35 });
      k.noise(0.02, { filter: "lowpass", freq: 700, freqTo: 200, decay: 0.2, gain: 0.35 });
    },
  },
  cues: {
    // Three crests tearing up out of the ground, one right on another, each heavier than the last.
    burst: {
      length: 0.7,
      render: (k) => {
        for (let n = 0; n < 3; n++) {
          const at = n * 0.06;
          k.noise(at, { filter: "lowpass", freq: 700 * k.wobble(0.1), freqTo: 1500 - n * 250, attack: 0.03, decay: 0.25, gain: 0.25 + n * 0.08 });
          k.tone(at, { type: "sine", freq: 130 - n * 22, freqTo: 50, decay: 0.28, gain: 0.25 + n * 0.08 });
        }
        for (let i = 0; i < 12; i++) k.noise(0.02 * i + k.rnd() * 0.02, { filter: "bandpass", freq: 1300 + k.rnd() * 1800, q: 5, decay: 0.03, gain: 0.13 });
      },
    },
    // The last is up: a sharp brittle crash, with a shell's ring in it.
    crash: {
      length: 0.7,
      render: (k) => {
        k.noise(0, { filter: "highpass", freq: 2800, decay: 0.09, gain: 0.45 });
        k.tone(0, { type: "sine", freq: 105, freqTo: 48, decay: 0.3, gain: 0.45 });
        for (const f of [1450, 2170, 3120]) k.tone(0.01, { type: "sine", freq: f * k.wobble(0.03), decay: 0.3, gain: 0.05 });
      },
      play: { reverb: 0.25 },
    },
  },
});
