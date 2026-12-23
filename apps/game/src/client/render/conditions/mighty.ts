// Mighty (given to every ally in reach of a Might Aura): a faint red-gold ember shimmer rises off the shoulders, with
// a few slow sparks, and a low warm glow at the feet. The same for the Paladin as for the allies.
import { defineLookSounds } from "../../audio/moveSounds";
import { bodySize } from "../fx/anchors";
import { defineLook } from "./types";

export const look = defineLook({
  attach(ctx) {
    // Embers off the top of the body (its upper spots: shoulders on a person, the back on a beast), a warm glow on its footprint.
    const u = Math.min(2, Math.max(0.4, bodySize(ctx.anchors()) / 1.7));
    const embers = ctx.emit({
      shape: { kind: "spots", anchors: ctx.anchors, spread: 0.4 },
      texture: "ember", rate: 6, rise: 0.9 * u, turbulence: 0.4 * u,
      lifetime: [0.7, 1.2], size: [0.1 * u, 0.02 * u], color: ["#ffe2b0", "#ffb35c", "#d9452b"], opacity: [0, 0.8, 0],
    });
    const glow = ctx.emit({
      shape: { kind: "footprint", anchors: ctx.anchors, scale: 0.9 },
      texture: "glow", rate: 2.5, rise: 0.1 * u,
      lifetime: [1, 1.5], size: [0.5 * u, 0.7 * u, 0.3 * u], color: ["#d9452b", "#ffb35c"], opacity: [0, 0.35, 0],
    });
    return {
      update: (stacks) => embers.setRate(6 * Math.max(1, stacks)),
      stop: () => {
        embers.stop();
        glow.stop();
      },
    };
  },
});

export const sounds = defineLookSounds({
  gain: {
    length: 0.4,
    render: (k) => {
      k.tone(0, { type: "triangle", freq: 220, freqTo: 330, attack: 0.05, decay: 0.3, gain: 0.08 });
      k.noise(0.05, { filter: "highpass", freq: 4000, decay: 0.12, gain: 0.06 });
    },
  },
});
