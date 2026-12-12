// Vigor (Go for it!, Imbue Vigor): a faint warm golden ember glow pulsing slowly at the chest, with a few motes rising
// off the shoulders. More stacks make it livelier.
import { defineLookSounds } from "../../audio/moveSounds";
import { defineLook } from "./types";

export const look = defineLook({
  attach(ctx) {
    const feet = ctx.feet() ?? ctx.group.position;
    const h = ctx.height();
    const glow = ctx.emit({
      shape: { kind: "body", feet, height: h * 0.6, radius: 0.15 },
      texture: "glow", rate: 1.2, lifetime: [1.2, 1.6], size: [0.5, 0.8, 0.5], color: ["#ff9f43", "#ffcf5a"], opacity: [0, 0.4, 0],
    });
    const motes = ctx.emit({
      shape: { kind: "body", feet, height: h * 0.9, radius: 0.28 },
      texture: "ember", rate: 3, rise: 0.8, turbulence: 0.4, lifetime: [0.8, 1.3], size: [0.1, 0.02], color: ["#fff3c9", "#ffcf5a", "#ff9f43"], opacity: [0, 0.8, 0],
    });
    return {
      update: (stacks) => {
        const s = Math.max(1, stacks);
        glow.setRate(1.2 * s);
        motes.setRate(3 * s);
      },
      stop: () => {
        glow.stop();
        motes.stop();
      },
    };
  },
});

export const sounds = defineLookSounds({
  gain: {
    length: 0.5,
    render: (k) => {
      k.tone(0, { type: "triangle", freq: 330, freqTo: 495, attack: 0.05, decay: 0.35, gain: 0.07 });
      k.tone(0.06, { type: "sine", freq: 1320, decay: 0.25, gain: 0.03 });
    },
  },
});
