// Focus Light (Sage): light is drawn in from all round the Sage's raised hand into one hard white pinpoint, like sun
// through a lens, while a ring closes in on the ground under the enemy as the aim narrows. Then a single needle-thin
// beam: on a hit the point it touches flares white-hot and throws embers (the Burning it may set is the condition's own
// look); on a miss it goes past them and fizzles out on the ground.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const GOLD = "#fff3a8";
const WHITE = "#ffffff";
const HOT = "#ffb347";

const GATHER = 0.45; // the light draws in to a point
const BEAM = 0.09; // how wide the beam is

export const move = defineMove({
  gesture: "cast",
  strikes: "manual",
  lasts: 1.4,
  play(ctx) {
    const target = ctx.targets[0];
    const facing = ctx.facing.clone().setY(0);
    if (facing.lengthSq() < 1e-6) facing.set(0, 0, 1);
    const lens = ctx.caster.hand.clone().addScaledVector(facing.normalize(), 0.35);
    const ground = target?.ground ?? ctx.aimedGround ?? ctx.areaCentre;
    const missed = target?.outcome === "missed" || target?.outcome === "saved";

    // 1. Light drawn in from all round to one hard point before the hand, and the aim narrowing on the enemy.
    ctx.sound("gather", lens);
    ctx.particles.emit({ shape: { kind: "sphere", at: lens, radius: 0.9, shell: true }, texture: "streak", burst: 0, rate: 70, duration: GATHER, outward: [-2.4, -1.6], lifetime: [0.25, 0.4], size: [0.25, 0.03], color: [WHITE, GOLD], opacity: [0, 1, 1] });
    ctx.particles.emit({ shape: { kind: "point", at: lens }, texture: "glow", burst: 0, rate: 30, duration: GATHER, lifetime: [0.15, 0.25], size: [0.5, 0.12], color: [GOLD, WHITE], opacity: [0.3, 1, 0.3] });
    ctx.fx.focus(ground, GOLD);

    // 2. The beam: one needle of light to the enemy (or past them).
    ctx.after(GATHER, () => {
      const at = target?.follow() ?? target?.chest ?? ground.clone().setY(ground.y + 1);
      // A miss goes by them and ends on the ground beyond.
      const end = missed ? at.clone().add(at.clone().sub(lens).setY(0).normalize().multiplyScalar(1.2)).setY(ground.y + 0.05).add(new THREE.Vector3(0.35, 0, -0.35)) : at;
      ctx.fx.flash(lens, WHITE, 0.9);
      ctx.fx.beam(lens, end, GOLD, BEAM);
      ctx.sound("beam", lens);
      // (All of it, not the target alone: aimed at a crate there is none, and the crate's damage waits on this.)
      ctx.strikeAll();
      if (missed) {
        ctx.particles.emit({ shape: { kind: "point", at: end }, texture: "sparkle", burst: 6, speed: [0.4, 1.2], spread: Math.PI, rise: 0.4, lifetime: [0.3, 0.6], size: [0.12, 0.02], color: [WHITE, GOLD] });
        ctx.particles.emit({ shape: { kind: "point", at: end }, texture: "smoke", burst: 2, rise: 0.6, lifetime: [0.6, 0.9], size: [0.2, 0.5], color: "#d8d2c0", opacity: [0.4, 0.2, 0] });
        return;
      }
      const ride = target ? { follow: target.follow } : {};
      // A hit: the point it touches flares white-hot and throws embers.
      ctx.fx.flash(at, WHITE, 1.1);
      ctx.particles.emit({ shape: { kind: "point", at }, texture: "sparkle", burst: 1, lifetime: [0.35, 0.45], speed: 0, size: [0.2, 1.1, 0], color: WHITE, opacity: [1, 1, 0], ...ride });
      ctx.particles.emit({ shape: { kind: "point", at }, texture: "streak", burst: 10, speed: [1.5, 3.5], spread: Math.PI, lifetime: [0.15, 0.3], size: [0.3, 0.03], color: [WHITE, GOLD] });
      ctx.particles.emit({ shape: { kind: "sphere", at, radius: 0.15 }, texture: "ember", burst: 10, rate: 14, duration: 0.4, speed: [0.3, 1], rise: 1.2, turbulence: 0.5, lifetime: [0.5, 0.9], size: [0.12, 0.03], color: [GOLD, HOT], ...ride });
      ctx.particles.emit({ shape: { kind: "point", at }, texture: "smoke", burst: 2, rate: 4, duration: 0.4, rise: 0.8, lifetime: [0.6, 1], size: [0.15, 0.45], color: "#cfc8b8", opacity: [0.35, 0.2, 0], ...ride });
      ctx.after(0.15, () => ctx.sound("sizzle", at));
    });
  },
});

export const sounds = defineSounds({
  impact: {
    length: 0.5,
    render: (k) => {
      k.noise(0, { filter: "highpass", freq: 4000, decay: 0.15, gain: 0.25 });
      k.tone(0, { type: "sine", freq: 1980 * k.wobble(0.02), decay: 0.3, gain: 0.12 });
    },
    play: { reverb: 0.3 },
  },
  miss: {
    length: 0.4,
    render: (k) => k.noise(0, { filter: "bandpass", freq: 2500, q: 1, decay: 0.25, gain: 0.15 }),
  },
  cues: {
    // A rising, tightening whine as the light is drawn to a point.
    gather: {
      length: 0.6,
      render: (k) => {
        const f = 600 * k.wobble(0.02);
        k.tone(0, { type: "sine", freq: f, freqTo: f * 3, attack: 0.35, decay: 0.1, gain: 0.1 });
        k.tone(0, { type: "triangle", freq: f * 2, freqTo: f * 5, attack: 0.38, decay: 0.08, gain: 0.04 });
      },
      play: { reverb: 0.3 },
    },
    // A sharp, thin zap.
    beam: {
      length: 0.45,
      render: (k) => {
        k.tone(0, { type: "sawtooth", freq: 2400 * k.wobble(0.02), freqTo: 1600, decay: 0.25, gain: 0.06 });
        k.tone(0, { type: "sine", freq: 3200, decay: 0.3, gain: 0.08 });
        k.noise(0, { filter: "highpass", freq: 6000, decay: 0.12, gain: 0.18 });
      },
      play: { gainDb: -3 },
    },
    // A soft hiss of heat where it touched.
    sizzle: {
      length: 0.7,
      render: (k) => k.noise(0, { filter: "highpass", freq: 3000, attack: 0.02, decay: 0.55, gain: 0.12 }),
      play: { gainDb: -4 },
    },
  },
});
