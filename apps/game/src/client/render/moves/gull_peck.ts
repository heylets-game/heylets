// Peck (Druid, a summoned seagull's attack): a quick dive-peck. A trail of white-grey feathers streams along the
// gull's swoop onto the target, and as the beak lands a puff of feathers bursts and drifts down, with a small yellow
// beak-glint streak. Under a second; a miss sweeps the feathers past the target instead.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const BEAK = "#e8b534";
const FEATHER = ["#ffffff", "#d9dde2", "#9aa3ad"];

const DIVE = 0.3; // the swoop reaches the target
const LIFE = 0.75;

export const move = defineMove({
  gesture: "blow",
  strikes: "manual",
  lasts: 1.2,
  play(ctx) {
    const up = new THREE.Vector3(0, 1, 0);
    const from = ctx.caster.hand.clone();
    const target = ctx.targets[0];
    const to = (target ? target.chest : ctx.aimedGround ? ctx.aimedGround.clone().setY(ctx.aimedGround.y + 0.7) : from).clone();
    const miss = !target || target.outcome === "missed" || target.outcome === "saved";
    // A missed dive flaps on past the target.
    const through = to.clone().addScaledVector(to.clone().sub(from).setY(0).normalize(), miss ? 1.3 : 0).add(new THREE.Vector3(0, miss ? 0.5 : 0, 0));

    ctx.sound("dive", from);
    const tip = new THREE.Vector3().copy(from);
    let landed = false;
    ctx.every((dt, age) => {
      if (age < DIVE) {
        const s = age / DIVE;
        // A short arc: up and back, then down onto the target.
        tip.copy(ctx.arc(from, through, 0.8, s * s * (3 - 2 * s)));
        ctx.particles.emit({ shape: { kind: "point", at: tip.clone() }, texture: "feather", burst: Math.ceil(dt * 70), direction: up.clone(), spread: 1.4, speed: [0.2, 0.9], gravity: 1.2, drag: 1, lifetime: [0.3, 0.5], size: [0.2, 0.12], spin: [-5, 5], color: FEATHER, blend: "normal" });
        ctx.particles.emit({ shape: { kind: "point", at: tip.clone() }, texture: "streak", burst: Math.ceil(dt * 40), speed: [0, 0.3], lifetime: [0.1, 0.2], size: [0.5, 0.1], color: ["#ffffff", "#d9dde2"], opacity: [0.7, 0] });
      } else if (!landed) {
        landed = true;
        if (miss) {
          ctx.sound("flap", through);
          ctx.strikeAll();
          ctx.particles.emit({ shape: { kind: "point", at: through.clone() }, texture: "feather", burst: 6, direction: up.clone(), spread: 1.6, speed: [0.6, 1.6], gravity: 1.5, drag: 0.8, lifetime: [0.5, 0.9], size: [0.22, 0.12], spin: [-5, 5], color: FEATHER, blend: "normal" });
        } else {
          ctx.sound("tap", to);
          ctx.strikeAll();
          // The feather puff bursts and drifts down.
          ctx.particles.emit({ shape: { kind: "point", at: to.clone() }, texture: "feather", burst: 16, direction: up.clone(), spread: Math.PI * 0.7, speed: [1, 3], gravity: 2.2, drag: 1.6, lifetime: [0.5, 0.9], size: [0.28, 0.14], spin: [-6, 6], color: FEATHER, blend: "normal" });
          ctx.particles.emit({ shape: { kind: "point", at: to.clone() }, texture: "smoke", burst: 4, speed: [0.3, 0.9], lifetime: [0.2, 0.35], size: [0.4, 0.8], color: ["#ffffff", "#d9dde2"], opacity: [0.5, 0] });
          // The beak-glint.
          ctx.particles.emit({ shape: { kind: "point", at: to.clone() }, texture: "streak", burst: 5, direction: up.clone(), spread: Math.PI, speed: [2.5, 5], lifetime: [0.1, 0.2], size: [0.7, 0.09], color: [BEAK, "#fff4c4"], opacity: [1, 0] });
          ctx.particles.emit({ shape: { kind: "point", at: to.clone() }, texture: "sparkle", burst: 3, speed: [0.2, 0.8], lifetime: [0.15, 0.3], size: [0.35, 0.05], color: [BEAK, "#ffffff"] });
          ctx.fx.flash(to, BEAK, 0.7);
        }
      }
      return age < LIFE;
    });
  },
});

export const sounds = defineSounds({
  // The gull cry as it dives, with a flap of wings.
  attack: {
    length: 0.5,
    render: (k) => {
      k.tone(0, { type: "triangle", freq: 1500 * k.wobble(0.08), freqTo: 2200, attack: 0.02, decay: 0.12, gain: 0.14 });
      k.tone(0.11, { type: "triangle", freq: 2100, freqTo: 1300, decay: 0.16, gain: 0.12 });
      k.noise(0.02, { filter: "bandpass", freq: 700, freqTo: 1800, q: 0.8, attack: 0.1, decay: 0.12, gain: 0.2 });
    },
    play: { gainDb: -4 },
  },
  // A sharp peck: a hard tap with a little crack.
  impact: {
    length: 0.3,
    render: (k) => {
      k.tone(0, { type: "square", freq: 1100 * k.wobble(0.06), freqTo: 500, decay: 0.05, gain: 0.2 });
      k.noise(0, { filter: "highpass", freq: 2500, decay: 0.06, gain: 0.3 });
      k.noise(0, { filter: "lowpass", freq: 500, decay: 0.1, gain: 0.25 });
    },
  },
  // A flap past and away.
  miss: {
    length: 0.5,
    render: (k) => {
      for (let i = 0; i < 3; i++) k.noise(i * 0.09, { filter: "bandpass", freq: 600 + i * 150, freqTo: 1500, q: 0.8, attack: 0.03, decay: 0.09, gain: 0.2 });
    },
  },
  cues: {
    dive: {
      length: 0.4,
      render: (k) => {
        k.noise(0.04, { filter: "bandpass", freq: 1800, freqTo: 500, q: 0.9, attack: 0.08, decay: 0.15, gain: 0.22 });
      },
    },
    tap: {
      length: 0.15,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 3200, q: 2, decay: 0.03, gain: 0.2 });
      },
    },
    flap: {
      length: 0.4,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 900, freqTo: 400, q: 0.8, attack: 0.04, decay: 0.2, gain: 0.2 });
      },
    },
  },
});
