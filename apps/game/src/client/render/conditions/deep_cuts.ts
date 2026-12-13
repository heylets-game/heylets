// Deep Cuts: wounds opened by claws. Red claw marks, three parallel rakes at a time, lie across the bearer's body (placed
// by the creature's anchors, so they fit a wolf as well as a hero) and fade slowly, new ones tearing across as it goes;
// the more stacks it bears, the more marks lie there, and the more often one more is torn. Dark red drops fall
// from the cuts now and then. When a blow lands on the bearer (`hit` events) a few fresh marks flash across it.

import { defineLookSounds } from "../../audio/moveSounds";
import { bodySize } from "../fx/anchors";
import { defineLook } from "./types";

const CUT_RED = "#c2403a";
const CUT_DEEP = "#7a1d1f";
const CUT_PALE = "#ffd9d0";
/** The most stacks the look grows with: more bear the same. */
const MOST = 6;
/** How far each rake of three is turned (radians): a slant from the top left down to the bottom right. */
const SLANT = -0.55;

export const look = defineLook({
  attach(ctx) {
    // Sized against a person (1.7 tall), set over the creature's own shape.
    const u = Math.min(2, Math.max(0.4, bodySize(ctx.anchors()) / 1.7));
    const rateOf = (stacks: number) => 0.9 + 0.7 * Math.min(MOST, Math.max(1, stacks));
    // The marks: slow streaks lying over the body at its anchors, each a rake of three torn one after another.
    const marks = ctx.emit({
      shape: { kind: "spots", anchors: ctx.anchors, spread: 0.3 },
      texture: "streak", blend: "normal", rate: rateOf(ctx.stacks), burst: 0,
      lifetime: [1.4, 2], size: [0.55 * u, 0.55 * u], sizeJitter: 0.15, angle: [SLANT - 0.12, SLANT + 0.12], spin: 0,
      color: [CUT_RED, CUT_DEEP], opacity: [0, 0.95, 0.8, 0],
    });
    // A pale glint where each one is torn.
    const glints = ctx.emit({
      shape: { kind: "spots", anchors: ctx.anchors, spread: 0.3 },
      texture: "sparkle", rate: rateOf(ctx.stacks) * 0.5,
      lifetime: [0.2, 0.35], size: [0.14 * u, 0.04 * u], color: [CUT_PALE, CUT_RED], opacity: [0, 0.8, 0],
    });
    // A dark drop, now and then.
    const drips = ctx.emit({
      shape: { kind: "spots", anchors: ctx.anchors, spread: 0.3 },
      texture: "droplet", blend: "normal", rate: 0.6,
      gravity: 5 * u, speed: [0, 0.3 * u], lifetime: [0.5, 0.8], size: [0.08 * u, 0.05 * u], color: [CUT_DEEP, "#3a1517"], opacity: [1, 1, 0],
    });
    // A blow that lands on it opens the cuts a little: a few fresh marks flash across.
    ctx.onEvent((ev) => {
      if (ev.t !== "hit" || ev.target !== ctx.unitId || ev.amount <= 0) return;
      const at = () => ctx.anchors()?.core ?? null;
      ctx.emit({ shape: { kind: "around", at, radius: 0.3 * u }, texture: "streak", blend: "normal", burst: 3, spread: 0.2, lifetime: [0.5, 0.8], size: [0.6 * u, 0.6 * u], angle: [SLANT - 0.1, SLANT + 0.1], spin: 0, color: [CUT_RED, CUT_DEEP], opacity: [0, 1, 0] });
      ctx.sound("open", { gainDb: -8 });
    });
    return {
      update(stacks) {
        marks.setRate(rateOf(stacks));
        glints.setRate(rateOf(stacks) * 0.5);
      },
      stop() {
        marks.stop();
        glints.stop();
        drips.stop();
      },
    };
  },
});

export const sounds = defineLookSounds({
  // A wet tearing as the cuts open.
  gain: {
    length: 0.5,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 2400, freqTo: 900, q: 2, attack: 0.01, decay: 0.16, gain: 0.2 });
      k.tone(0.02, { type: "sawtooth", freq: 240 * k.wobble(0.08), freqTo: 120, decay: 0.2, gain: 0.12 });
    },
  },
  cues: {
    // A blow into a wound already open: a short wet snap.
    open: {
      length: 0.3,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 1500, freqTo: 600, q: 2, attack: 0.005, decay: 0.12, gain: 0.14 });
      },
    },
  },
});
