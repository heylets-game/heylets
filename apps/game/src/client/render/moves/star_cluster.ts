// Star Cluster: a knot of small bright stars gathers and spins above the Sage's hand, then splits into one stream
// per picked hex that arcs high and rains down over every picked hex at the same moment (a save, so all are struck
// together). Light and twinkling, many small points: no rocks, no fire. About 1.9 s.

import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const PALE = "#fff3a8";
const GOLD = "#ffd24a";
const WHITE = "#ffffff";

const GATHER = 0.7; // the knot spins up, then splits
const FLIGHT = 0.5; // the streams arc over
const LAND = GATHER + FLIGHT; // 1.2: everyone struck together

export const move = defineMove({
  strikes: "manual",
  lasts: 2.2,
  play(ctx) {
    const knot = ctx.caster.hand.clone().add(new THREE.Vector3(0, 1.1, 0));
    const spots = ctx.pickedGround.length ? ctx.pickedGround : ctx.targets.length ? ctx.targets.map((t) => t.ground) : [ctx.areaCentre];

    // Gather: stars spiral in to a tight knot that brightens.
    const gather = ctx.particles.emit({
      shape: { kind: "sphere", at: knot, radius: 1.1, shell: true },
      texture: "sparkle", burst: 0, rate: 70, duration: GATHER,
      lifetime: [0.4, 0.6], speed: 0, swirl: { speed: 7, pull: 2.2 },
      size: [0.05, 0.16], color: [PALE, WHITE], spin: [-4, 4],
    });
    const core = ctx.particles.emit({
      shape: { kind: "point", at: knot }, texture: "glow", rate: 14, duration: GATHER,
      lifetime: 0.35, speed: 0, size: [0.2, 0.9], color: [GOLD, WHITE], opacity: [0, 0.8, 0.2],
    });
    ctx.sound("gather");
    ctx.after(GATHER - 0.1, () => ctx.fx.flash(knot, PALE, 1.2));

    // Split: a stream of stars per picked hex, arcing high.
    ctx.after(GATHER, () => {
      ctx.sound("split");
      ctx.particles.emit({ shape: { kind: "point", at: knot }, texture: "sparkle", burst: 24, speed: [1, 4], spread: Math.PI, lifetime: [0.3, 0.6], size: [0.18, 0.04], color: [WHITE, GOLD] });
      spots.forEach((to, i) => {
        const pos = knot.clone();
        // Down onto the hex itself, a little above the ground (a target standing there is struck in the middle).
        const end = to.clone().add(new THREE.Vector3(0, 0.5, 0));
        const trail = ctx.particles.emit({
          shape: { kind: "point", at: pos }, texture: i % 2 ? "sparkle" : "glow", rate: 90, duration: FLIGHT,
          lifetime: [0.25, 0.5], speed: [0, 0.6], spread: Math.PI, gravity: 1.5, size: [0.16, 0.03], color: [WHITE, PALE, GOLD], follow: () => pos,
        });
        void trail;
        ctx.every((_dt, age) => {
          const t = Math.min(1, (age - GATHER) / FLIGHT);
          if (t < 0) return true;
          pos.copy(ctx.arc(knot, end, 2.2 + i * 0.3, t * t));
          return t < 1;
        });
      });
    });

    // Land: a glittering shower over the whole of each picked hex, a soft flash, dust settling.
    ctx.after(LAND, () => {
      ctx.sound("land");
      ctx.strikeAll();
      for (const g of spots) {
        const top = g.clone().add(new THREE.Vector3(0, 3, 0));
        ctx.particles.emit({
          shape: { kind: "disc", at: top, radius: 0.9 }, texture: "sparkle", burst: 0, rate: 70, duration: 0.55,
          direction: new THREE.Vector3(0, -1, 0), spread: 0.15, speed: [4, 7], lifetime: [0.35, 0.55],
          size: [0.16, 0.05], color: [WHITE, PALE, GOLD], spin: [-5, 5],
        });
        ctx.particles.emit({ shape: { kind: "disc", at: g, radius: 0.8 }, texture: "glow", burst: 8, lifetime: [0.3, 0.5], size: [0.5, 0.1], color: [PALE, GOLD], opacity: [0.7, 0] });
        ctx.particles.emit({
          shape: { kind: "disc", at: g.clone().add(new THREE.Vector3(0, 0.1, 0)), radius: 0.9 }, texture: "speck", burst: 0, rate: 20, duration: 0.8, delay: 0.2,
          rise: 0.5, speed: [0, 0.4], lifetime: [0.6, 0.9], size: [0.07, 0.03], color: [PALE, GOLD], opacity: [0.9, 0],
        });
        ctx.fx.flash(g.clone().add(new THREE.Vector3(0, 0.4, 0)), PALE, 1);
      }
      // Those who failed keep a faint sparkle as Guiding Light takes over.
      for (const t of ctx.targets) {
        if (t.outcome === "saved" || t.outcome === "missed") continue;
        ctx.particles.emit({ shape: { kind: "body", feet: t.ground, height: 1.4, radius: 0.4 }, texture: "sparkle", rate: 10, duration: 0.7, delay: 0.2, rise: 0.8, lifetime: [0.4, 0.7], size: [0.1, 0.03], color: [WHITE, PALE], follow: t.feet });
      }
    });

    return () => {
      gather.dispose();
      core.dispose();
    };
  },
});

export const sounds = defineSounds({
  cues: {
    // A rising, twinkling gather.
    gather: {
      length: 0.8,
      render: (k) => {
        k.tone(0, { type: "sine", freq: 600, freqTo: 1800, attack: 0.2, decay: 0.55, gain: 0.12 });
        for (let i = 0; i < 9; i++) k.tone(0.06 * i, { type: "sine", freq: (1200 + i * 220) * k.wobble(0.05), decay: 0.12, gain: 0.07 });
        k.noise(0.1, { filter: "highpass", freq: 4000, attack: 0.4, decay: 0.2, gain: 0.05 });
      },
    },
    // A bright scattering whoosh as it splits.
    split: {
      length: 0.5,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 1500, freqTo: 6000, q: 1.2, attack: 0.05, decay: 0.3, gain: 0.3 });
        k.tone(0, { type: "triangle", freq: 900, freqTo: 2400, decay: 0.25, gain: 0.1 });
      },
    },
    // A shimmering pitter-patter of chimes as the stars land.
    land: {
      length: 1.0,
      render: (k) => {
        const notes = [1568, 1760, 2093, 2349, 2637, 3136];
        for (let i = 0; i < 16; i++) k.tone(0.04 * i + k.rnd() * 0.03, { type: "sine", freq: notes[Math.floor(k.rnd() * notes.length)] * k.wobble(0.01), decay: 0.25 + k.rnd() * 0.2, gain: 0.05 + k.rnd() * 0.04 });
        k.noise(0, { filter: "highpass", freq: 5000, decay: 0.5, gain: 0.08 });
      },
    },
  },
});
