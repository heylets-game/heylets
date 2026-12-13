// Venom: a poison that eats at its bearer, a share of its HP each turn. Violet-green veins (thin streaks) and motes pulse
// over the body at the creature's anchors, so they fit a wolf as well as a hero, with a sickly haze round the core; the
// more stacks it bears, the more of them there are. When it ticks (`tick` events of this kind) the veins flare, a spray
// of green motes lifts off and a few dark drops fall.

import { defineLookSounds } from "../../audio/moveSounds";
import { bodySize } from "../fx/anchors";
import { defineLook } from "./types";

const VENOM_GREEN = "#9be15d";
const VENOM_VIOLET = "#7a4fb8";
const VENOM_DEEP = "#2f5a2a";
const VENOM_PALE = "#e2ffc4";
/** The most stacks the look grows with: more bear the same. */
const MOST = 6;

export const look = defineLook({
  attach(ctx) {
    // Sized against a person (1.7 tall), set over the creature's own shape.
    const u = Math.min(2, Math.max(0.4, bodySize(ctx.anchors()) / 1.7));
    const rateOf = (stacks: number) => 1.5 + 1.2 * Math.min(MOST, Math.max(1, stacks));
    // Veins: thin streaks lying over the body, green running to violet, slowly fading.
    const veins = ctx.emit({
      shape: { kind: "spots", anchors: ctx.anchors, spread: 0.35 },
      texture: "streak", blend: "normal", rate: rateOf(ctx.stacks),
      lifetime: [0.9, 1.4], size: [0.4 * u, 0.4 * u], sizeJitter: 0.35, angle: [-1.1, 1.1], spin: 0,
      color: [VENOM_GREEN, VENOM_VIOLET], opacity: [0, 0.8, 0],
    });
    // Motes of it rising off the body.
    const motes = ctx.emit({
      shape: { kind: "spots", anchors: ctx.anchors, spread: 0.4 },
      texture: "speck", blend: "normal", rate: rateOf(ctx.stacks) * 0.6, rise: 0.5 * u, turbulence: 0.3 * u,
      lifetime: [0.7, 1.2], size: [0.07 * u, 0.04 * u], color: [VENOM_GREEN, VENOM_PALE], opacity: [0, 0.9, 0],
    });
    // A sickly haze about the middle of the body, swelling and dimming as it works.
    const haze = ctx.emit({
      shape: { kind: "around", at: () => ctx.anchors()?.core ?? null, radius: 0.3 * u },
      texture: "smoke", blend: "normal", rate: 3, rise: 0.1 * u, turbulence: 0.2 * u,
      lifetime: [1, 1.6], size: [0.28 * u, 0.5 * u, 0.6 * u], sizeJitter: 0.3,
      color: [VENOM_DEEP, VENOM_VIOLET], opacity: [0, 0.3, 0],
    });
    ctx.every((_dt, age) => haze.setRate(2.5 + 1.8 * Math.sin(age * 2.2)));
    // It ticks: the veins flare, a spray of motes lifts and dark drops fall.
    ctx.onEvent((ev) => {
      if (ev.t !== "tick" || ev.target !== ctx.unitId || ev.kind !== "venom") return;
      const at = () => ctx.anchors()?.core ?? null;
      ctx.emit({ shape: { kind: "around", at, radius: 0.3 * u }, texture: "streak", blend: "add", burst: 6, spread: 0.6, lifetime: [0.3, 0.5], size: [0.5 * u, 0.5 * u], angle: [-1.2, 1.2], spin: 0, color: [VENOM_PALE, VENOM_GREEN], opacity: [0, 1, 0] });
      ctx.emit({ shape: { kind: "around", at, radius: 0.35 * u }, texture: "speck", burst: 8, speed: [0.2 * u, 0.8 * u], spread: Math.PI, lifetime: [0.4, 0.7], size: [0.09 * u, 0.04 * u], color: [VENOM_GREEN, VENOM_VIOLET], opacity: [0, 1, 0] });
      ctx.emit({ shape: { kind: "around", at, radius: 0.35 * u }, texture: "droplet", blend: "normal", burst: 3, gravity: 5 * u, speed: [0, 0.3 * u], lifetime: [0.5, 0.8], size: [0.09 * u, 0.05 * u], color: [VENOM_DEEP, VENOM_GREEN], opacity: [1, 1, 0] });
      ctx.sound("work", { gainDb: -8 });
    });
    return {
      update(stacks) {
        veins.setRate(rateOf(stacks));
        motes.setRate(rateOf(stacks) * 0.6);
      },
      stop() {
        veins.stop();
        motes.stop();
        haze.stop();
      },
    };
  },
});

export const sounds = defineLookSounds({
  // A thin, wet hiss as the venom takes hold.
  gain: {
    length: 0.6,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 3200, freqTo: 1200, q: 3, attack: 0.02, decay: 0.3, gain: 0.14 });
      k.tone(0.04, { type: "sine", freq: 300 * k.wobble(0.08), freqTo: 150, decay: 0.25, gain: 0.12 });
    },
  },
  cues: {
    // The venom working: a short sizzle.
    work: {
      length: 0.35,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 2600, freqTo: 1400, q: 2, attack: 0.01, decay: 0.2, gain: 0.12 });
      },
    },
  },
});
