// Restless: a faint violet twitch. Small arrow sparks jitter at the creature's footprint, nervous motes flicker round its
// body, and every so often a spectral footprint appears at its feet and fades. All of it is placed by the creature's anchors.

import * as THREE from "three";
import { defineLookSounds } from "../../audio/moveSounds";
import { arrowTexture, footprintTexture } from "../fx/footprintTexture";
import { defineLook } from "./types";

const VIOLET = "#9b7ad8";
const PALE = "#d8c8ff";

export const look = defineLook({
  attach(ctx) {
    const arrows = ctx.emit({ shape: { kind: "footprint", anchors: ctx.anchors, scale: 0.9 }, texture: arrowTexture(), flat: true, rate: 3, speed: 0, lifetime: [0.2, 0.4], size: [0.2, 0.16], angle: 0, spin: [-9, 9], color: [PALE, VIOLET], opacity: [0, 0.8, 0] });
    const motes = ctx.emit({ shape: { kind: "spots", anchors: ctx.anchors }, texture: "speck", rate: 7, speed: [0, 0.5], turbulence: 4, spread: Math.PI, lifetime: [0.12, 0.3], size: [0.07, 0.03], color: [PALE, VIOLET], opacity: [0, 1, 0] });
    const tex = footprintTexture();
    let next = 0.8;
    ctx.every((_dt, age) => {
      if (age < next) return;
      next = age + 1.4 + Math.random() * 1.2;
      ctx.emit({ shape: { kind: "footprint", anchors: ctx.anchors, scale: 0.7 }, texture: tex, flat: true, burst: 1, speed: 0, lifetime: [0.9, 1.2], size: [0.3, 0.26], color: [PALE, VIOLET], opacity: [0, 0.6, 0] });
    });
    return {
      stop() {
        arrows.stop();
        motes.stop();
      },
    };
  },
});

export const sounds = defineLookSounds({
  // A soft, uneasy flutter of ticks.
  gain: {
    length: 0.6,
    render: (k) => {
      for (let i = 0; i < 4; i++) k.tone(i * 0.07, { type: "triangle", freq: 900 * k.wobble(0.1), decay: 0.04, gain: 0.07 });
      k.noise(0.05, { filter: "bandpass", freq: 4200, decay: 0.3, gain: 0.05 });
    },
    play: { gainDb: -5 },
  },
});
