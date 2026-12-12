// Burning: flame tongues lick over the body (set on its anchor spots), embers and sparks drift off, a dark wisp of smoke trails above. All of it
// grows with the stacks. The tongues are meshes on the unit's group, the rest particles that ride the body.

import { defineLookSounds } from "../../audio/moveSounds";
import { bodySize } from "../fx/anchors";
import { figureFlames } from "../fx/figureFlames";
import { defineLook } from "./types";

export const look = defineLook({
  attach(ctx) {
    // Everything is sized by the body and set over its spots (a snake burns along its length, a mass across its heap,
    // a gull on its body in the air), not stood up from the feet.
    const h0 = bodySize(ctx.anchors());
    const flames = figureFlames(10);
    ctx.group.add(flames.group);
    const body = { kind: "spots", anchors: ctx.anchors, spread: 0.55 } as const;

    // Hot glow hugging the figure, flickering light on it.
    const glow = ctx.emit({ shape: body, texture: "glow", rate: 6, lifetime: [0.4, 0.7], size: [h0 * 0.5, h0 * 0.25], color: ["#ff7a24", "#ff3a08"], opacity: [0, 0.35, 0], rise: 0.5 });
    // Embers rising and drifting.
    const embers = ctx.emit({ shape: body, texture: "ember", rate: 8, lifetime: [0.7, 1.4], size: [h0 * 0.12, h0 * 0.02], rise: h0 * 1.6, turbulence: 0.8, color: ["#fff1c9", "#ff8a2a", "#a02a08"], spread: 0.6 });
    // Quick bright sparks.
    const sparks = ctx.emit({ shape: body, texture: "sparkle", rate: 3, lifetime: [0.3, 0.6], speed: [h0 * 0.8, h0 * 1.8], gravity: h0 * 2, size: [h0 * 0.08, h0 * 0.01], color: ["#ffffff", "#ffc060"] });
    // A thin dark wisp of smoke trailing up.
    const smoke = ctx.emit({ shape: { kind: "spots", anchors: ctx.anchors, spread: 0.3 }, texture: "smoke", blend: "normal", rate: 2, lifetime: [1.2, 1.9], rise: h0 * 0.9, turbulence: 0.5, size: [h0 * 0.15, h0 * 0.4], color: ["#2a2420", "#15110f"], opacity: [0, 0.35, 0] });

    const set = (stacks: number) => {
      const s = Math.max(1, stacks);
      flames.grow(2 + s * 2, 1 + Math.min(s, 6) * 0.08);
      glow.setRate(4 + s * 2);
      embers.setRate(6 + s * 5);
      sparks.setRate(2 + s * 1.5);
      smoke.setRate(1.5 + s * 0.5);
    };
    set(ctx.stacks);

    ctx.every((_dt, age) => flames.update(age, ctx.anchors(), ctx.group.position));
    // Sparse crackle, quieter with every unit alight being its own source.
    let next = 1 + Math.random() * 2;
    ctx.every((_dt, age) => {
      if (age < next) return;
      next = age + 2.5 + Math.random() * 3;
      ctx.sound("crackle");
    });

    return {
      update: set,
      stop() {
        flames.dispose();
      },
    };
  },
});

export const sounds = defineLookSounds({
  gain: {
    length: 0.7,
    render: (k) => {
      k.noise(0, { filter: "lowpass", freq: 300, freqTo: 1800, attack: 0.12, decay: 0.45, gain: 0.5 });
      k.noise(0.05, { filter: "bandpass", freq: 2500 * k.wobble(0.2), decay: 0.25, gain: 0.15 });
      k.tone(0, { type: "sine", freq: 110, freqTo: 55, decay: 0.4, gain: 0.3 });
    },
  },
  cues: {
    crackle: {
      length: 0.25,
      render: (k) => {
        for (let i = 0; i < 3; i++) k.noise(k.rnd() * 0.15, { filter: "highpass", freq: 3000 * k.wobble(0.3), decay: 0.02 + k.rnd() * 0.03, gain: 0.18 });
      },
      play: { gainDb: -12, cooldown: 0.4 },
    },
  },
});
