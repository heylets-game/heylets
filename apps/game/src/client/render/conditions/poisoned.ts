// Poisoned: the figure looks sickened. Green bubbles rise off the body and pop, a low green-purple haze swirls and
// wobbles at the feet, and now and then a dark droplet drips down. Poison does not stack, but the look still
// thickens a little if it ever does.

import { defineLookSounds } from "../../audio/moveSounds";
import { defineLook } from "./types";

export const look = defineLook({
  attach(ctx) {
    const feet = ctx.feet() ?? ctx.group.position;
    const h = ctx.height();
    const scale = (stacks: number) => 1 + 0.4 * (Math.max(1, stacks) - 1);

    // Bubbles lifting off the body, slowly, fading as they pop.
    const bubbles = ctx.emit({
      shape: { kind: "body", feet, height: h * 0.8, radius: 0.3 },
      texture: "bubble", blend: "normal", rate: 4, rise: 0.7, turbulence: 0.5,
      lifetime: [0.9, 1.6], size: [0.09, 0.14, 0.02], sizeJitter: 0.4,
      color: ["#a3e635", "#84cc16", "#bef264"], opacity: [0.8, 0.8, 0],
    });
    // The haze: a low swirl of toxic smoke at the feet.
    const haze = ctx.emit({
      shape: { kind: "disc", at: feet, radius: 0.5 },
      texture: "smoke", blend: "normal", rate: 5, rise: 0.15, flat: false,
      swirl: { speed: 1.2, pull: 0.1 }, turbulence: 0.3,
      lifetime: [1.2, 2], size: [0.35, 0.6, 0.7], sizeJitter: 0.3,
      color: ["#4d7c0f", "#6b3a8a", "#3b2a4a"], opacity: [0, 0.4, 0],
    });
    // A dark-green droplet, now and then, falling from the body.
    const drips = ctx.emit({
      shape: { kind: "body", feet, height: h * 0.6, radius: 0.25 },
      texture: "droplet", blend: "normal", rate: 1.2, gravity: 5, speed: [0, 0.3],
      lifetime: [0.5, 0.8], size: [0.08, 0.05], color: ["#4d7c0f", "#365314"], opacity: [1, 1, 0],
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
