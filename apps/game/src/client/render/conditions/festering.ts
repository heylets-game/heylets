// Festering: a wound that will not close. A dull, sickly green-brown haze hangs round the core of the body (placed by the
// creature's anchors, so it fits a wolf as well as a hero), dark red-green flecks of rot lift off the spots over it,
// a dark drop falls now and then, and the haze swells and dims slowly, like something breathing badly. When a heal
// lands on its bearer (`heal` events) it is shown coming in weak: bright motes rise as for any heal, stall halfway up,
// and go out, while dark flecks sink back out of them.

import { defineLookSounds } from "../../audio/moveSounds";
import { bodySize } from "../fx/anchors";
import { defineLook } from "./types";

const ROT_GREEN = "#8fae2f";
const BILE = "#4f5d1b";
const DRIED_RED = "#6a1f22";
const HEAL_GREEN = "#9bf0b0";

export const look = defineLook({
  attach(ctx) {
    // Sized against a person (1.7 tall), set over the creature's own shape.
    const u = Math.min(2, Math.max(0.4, bodySize(ctx.anchors()) / 1.7));
    // The haze: a slow dull cloud kept about the middle of the body.
    const haze = ctx.emit({
      shape: { kind: "around", at: () => ctx.anchors()?.core ?? null, radius: 0.35 * u },
      texture: "smoke", blend: "normal", rate: 4, rise: 0.1 * u, turbulence: 0.25 * u,
      lifetime: [1.1, 1.8], size: [0.3 * u, 0.55 * u, 0.65 * u], sizeJitter: 0.3,
      color: [BILE, "#5d6a20", DRIED_RED], opacity: [0, 0.38, 0],
    });
    // Flecks of rot lifting off the body and fading.
    const rot = ctx.emit({
      shape: { kind: "spots", anchors: ctx.anchors, spread: 0.4 },
      texture: "speck", blend: "normal", rate: 3, rise: 0.45 * u, turbulence: 0.4 * u,
      lifetime: [0.8, 1.3], size: [0.07 * u, 0.04 * u], color: [ROT_GREEN, DRIED_RED], opacity: [0, 0.9, 0],
    });
    // A dark drop, now and then.
    const drips = ctx.emit({
      shape: { kind: "spots", anchors: ctx.anchors, spread: 0.35 },
      texture: "droplet", blend: "normal", rate: 0.9, gravity: 5 * u, speed: [0, 0.3 * u],
      lifetime: [0.5, 0.8], size: [0.08 * u, 0.05 * u], color: [DRIED_RED, "#3a1517"], opacity: [1, 1, 0],
    });
    ctx.every((_dt, age) => haze.setRate(4 + 2.5 * Math.sin(age * 1.6)));
    // A heal that lands on it: bright motes lift, stall and go out, and dark flecks sink where the other half would have been.
    ctx.onEvent((ev) => {
      if (ev.t !== "heal" || ev.target !== ctx.unitId || ev.amount <= 0) return;
      const at = () => ctx.anchors()?.core ?? null;
      ctx.emit({ shape: { kind: "around", at, radius: 0.3 * u }, texture: "sparkle", burst: 6, speed: [0.3 * u, 0.7 * u], spread: 0.5, lifetime: [0.35, 0.55], size: [0.1 * u, 0.04 * u], color: [HEAL_GREEN, "#e8ffe8"], opacity: [0, 1, 0] });
      ctx.emit({ shape: { kind: "around", at, radius: 0.3 * u }, texture: "speck", burst: 7, gravity: 3 * u, speed: [0.1 * u, 0.5 * u], spread: Math.PI, lifetime: [0.5, 0.8], size: [0.08 * u, 0.04 * u], color: [BILE, DRIED_RED], opacity: [0, 1, 0] });
      ctx.sound("weak", { gainDb: -8 });
    });
    return {
      stop() {
        haze.stop();
        rot.stop();
        drips.stop();
      },
    };
  },
});

export const sounds = defineLookSounds({
  // A low wet sag as the wound takes hold.
  gain: {
    length: 0.6,
    render: (k) => {
      k.tone(0, { type: "sine", freq: 170 * k.wobble(0.08), freqTo: 80, decay: 0.3, gain: 0.25 });
      k.noise(0.04, { filter: "bandpass", freq: 600, freqTo: 220, q: 2, attack: 0.04, decay: 0.3, gain: 0.16 });
    },
  },
  cues: {
    // A heal coming in weak: a small rise that gives out.
    weak: {
      length: 0.4,
      render: (k) => {
        k.tone(0, { type: "sine", freq: 520 * k.wobble(0.05), freqTo: 700, decay: 0.12, gain: 0.1 });
        k.tone(0.1, { type: "sine", freq: 380, freqTo: 200, decay: 0.2, gain: 0.1 });
      },
    },
  },
});
