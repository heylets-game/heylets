// Poisoned: the figure looks sickened. Green bubbles rise off the body and pop, a low green-purple haze swirls and
// wobbles on the ground under it (its footprint), and now and then a dark droplet drips down. Poison does not stack, but the look still
// thickens a little if it ever does.

import { defineLookSounds } from "../../audio/moveSounds";
import { bodySize } from "../fx/anchors";
import { defineLook } from "./types";

export const look = defineLook({
  attach(ctx) {
    // Sized against a person (1.7 tall), set over the creature's own shape: bubbles over its spots, the haze on its footprint.
    const u = Math.min(2, Math.max(0.4, bodySize(ctx.anchors()) / 1.7));
    const scale = (stacks: number) => 1 + 0.4 * (Math.max(1, stacks) - 1);

    // Bubbles lifting off the body, slowly, fading as they pop.
    const bubbles = ctx.emit({
      shape: { kind: "spots", anchors: ctx.anchors, spread: 0.45 },
      texture: "bubble", blend: "normal", rate: 4, rise: 0.7 * u, turbulence: 0.5 * u,
      lifetime: [0.9, 1.6], size: [0.09 * u, 0.14 * u, 0.02 * u], sizeJitter: 0.4,
      color: ["#a3e635", "#84cc16", "#bef264"], opacity: [0.8, 0.8, 0],
    });
    // The haze: a low swirl of toxic smoke at the feet.
    const haze = ctx.emit({
      shape: { kind: "footprint", anchors: ctx.anchors, scale: 0.9 },
      texture: "smoke", blend: "normal", rate: 5, rise: 0.15 * u, flat: false,
      swirl: { speed: 1.2, pull: 0.1 }, turbulence: 0.3 * u,
      lifetime: [1.2, 2], size: [0.35 * u, 0.6 * u, 0.7 * u], sizeJitter: 0.3,
      color: ["#4d7c0f", "#6b3a8a", "#3b2a4a"], opacity: [0, 0.4, 0],
    });
    // A dark-green droplet, now and then, falling from the body.
    const drips = ctx.emit({
      shape: { kind: "spots", anchors: ctx.anchors, spread: 0.4 },
      texture: "droplet", blend: "normal", rate: 1.2, gravity: 5 * u, speed: [0, 0.3 * u],
      lifetime: [0.5, 0.8], size: [0.08 * u, 0.05 * u], color: ["#4d7c0f", "#365314"], opacity: [1, 1, 0],
    });

    // The haze breathes in and out, queasily; a sparse bubbling cue.
    let next = 2 + Math.random() * 3;
    ctx.every((_dt, age) => {
      const k = scale(ctx.stacks);
      haze.setRate((4 + 2.5 * Math.sin(age * 2.2)) * k);
      if (age > next) {
        next = age + 4 + Math.random() * 5;
        ctx.sound("bubble", { gainDb: -12 });
      }
    });

    return {
      update: (stacks) => {
        const k = scale(stacks);
        bubbles.setRate(4 * k);
        drips.setRate(1.2 * k);
      },
    };
  },
});

export const sounds = defineLookSounds({
  gain: {
    length: 0.5,
    render: (k) => {
      k.tone(0, { type: "sine", freq: 200 * k.wobble(0.1), freqTo: 480, decay: 0.12, gain: 0.25 });
      k.tone(0.14, { type: "sine", freq: 150, freqTo: 380, decay: 0.14, gain: 0.22 });
      k.noise(0.05, { filter: "bandpass", freq: 500, freqTo: 1400, q: 2, attack: 0.05, decay: 0.3, gain: 0.18 });
    },
  },
  cues: {
    bubble: {
      length: 0.25,
      render: (k) => {
        k.tone(0, { type: "sine", freq: 260 * k.wobble(0.25), freqTo: 620, decay: 0.08, gain: 0.12 });
        k.noise(0.04, { filter: "bandpass", freq: 1200, q: 3, decay: 0.08, gain: 0.05 });
      },
    },
  },
});
