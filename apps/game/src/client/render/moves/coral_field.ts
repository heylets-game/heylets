// Coral Field (Druid): a mote of sea-light arcs from the Druid's hand to the middle of the area, and nothing shows there
// till it lands. Then the field itself pops up: its tint, its outline and one reef burst out of the middle to the edge
// in one go, with a ring of seawater and a spray of foam and chips. That is the lasting Coral Field coming up for the
// first time (TacticsLayer riseReef), not a likeness of it: this move only hands over to it as the mote lands, and
// everyone in it is struck as it comes. (Where nothing lasting follows, the dev toolbox, it shows a reef of its own.)
// About 1 s.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { CoralGrowth, REEF, REEF_POP, middle } from "../fx/coralGrowth";
import { defineMove } from "./types";

const CORAL = REEF.color;
const PALE = REEF.tip;
const WATER = "#5fc9d6";
const FOAM = "#d8f6f4";
const UP = new THREE.Vector3(0, 1, 0);

const MOTE = 0.4; // the mote's flight
const END = MOTE + 1.4; // where nothing lasting follows

export const move = defineMove({
  gesture: "cast",
  strikes: "manual",
  lasts: 2,
  handsOver: true,
  play(ctx) {
    const centre = middle(ctx.area);
    const lift = (v: THREE.Vector3, y: number) => v.clone().setY(v.y + y);
    const from = ctx.caster.hand.clone();
    const to = lift(centre, 0.1);
    const edge = ctx.areaRadius + 0.8;

    ctx.sound("mote", from);
    ctx.every((_dt, age) => {
      const t = Math.min(1, age / MOTE);
      ctx.particles.emit({ shape: { kind: "point", at: ctx.arc(from, to, 1.2, t).clone() }, texture: "glow", burst: 2, speed: [0, 0.4], spread: Math.PI, lifetime: [0.2, 0.4], size: [0.3, 0.05], color: [FOAM, CORAL], opacity: [0.9, 0] });
      return t < 1;
    });

    ctx.after(MOTE, () => {
      ctx.strikeAll();
      if (ctx.leaves) ctx.handOver(() => {});
      ctx.sound("pop", centre);
      ctx.fx.flash(lift(centre, 0.4), CORAL, 1.2);
      ctx.fx.ring(centre, edge, WATER, REEF_POP + 0.1);
      // Foam rolling out with it, and water and chips of coral thrown up out of the middle.
      ctx.particles.emit({ shape: { kind: "ring", at: lift(centre, 0.1), radius: 0.4, width: 0.3 }, texture: "smoke", blend: "normal", burst: 28, outward: [(edge / REEF_POP) * 0.7, (edge / REEF_POP) * 1.1], drag: 1.5, lifetime: [0.35, REEF_POP + 0.15], size: [0.25, 0.7], color: [FOAM, WATER], opacity: [0.55, 0] });
      ctx.particles.emit({ shape: { kind: "disc", at: lift(centre, 0.1), radius: 0.9 }, texture: "chip", blend: "normal", burst: 26, direction: UP, spread: 0.9, speed: [2.5, 5.5], gravity: 9, lifetime: [0.4, 0.75], size: [0.1, 0.04], spin: [-8, 8], color: [CORAL, PALE, FOAM] });
    });
    ctx.after(MOTE + REEF_POP, () => {
      ctx.sound("shimmer", centre);
      ctx.particles.emit({ shape: { kind: "disc", at: lift(centre, 0.4), radius: edge }, texture: "sparkle", burst: 30, speed: [0.1, 0.5], spread: Math.PI, rise: 0.4, lifetime: [0.35, 0.7], size: [0.18, 0.03], color: [PALE, CORAL] });
    });

    if (ctx.leaves) return;
    const reef = new CoralGrowth(ctx.area, centre, REEF);
    reef.grow(0, 1);
    ctx.add(reef.group);
    ctx.every((_dt, age) => {
      reef.grow(age - MOTE, reef.reach / REEF_POP, Math.min(1, Math.max(0, (END - age) / 0.35)));
      if (age < END) return true;
      ctx.remove(reef.group);
      reef.dispose();
      return false;
    });
    return () => reef.dispose();
  },
});

export const sounds = defineSounds({
  attack: {
    length: 0.4,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 700, freqTo: 1500, q: 2, attack: 0.08, decay: 0.25, gain: 0.2 });
    },
  },
  impact: {
    length: 0.3,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 2200 * k.wobble(0.15), q: 3, decay: 0.07, gain: 0.25 });
    },
  },
  cues: {
    mote: {
      length: 0.5,
      render: (k) => {
        k.tone(0, { type: "sine", freq: 520, freqTo: 880, attack: 0.05, decay: 0.35, gain: 0.12 });
      },
      play: { reverb: 0.3 },
    },
    // The reef popping up: a watery thump, and a quick run of coral cracking open after it.
    pop: {
      length: 0.9,
      render: (k) => {
        k.tone(0, { type: "sine", freq: 170, freqTo: 55, decay: 0.3, gain: 0.5 });
        k.noise(0, { filter: "lowpass", freq: 2200, freqTo: 400, attack: 0.01, decay: 0.45, gain: 0.4 });
        for (let i = 0; i < 16; i++) k.noise(0.03 + i * 0.026 + k.rnd() * 0.02, { filter: "bandpass", freq: 1400 + k.rnd() * 1900, q: 6, decay: 0.03, gain: 0.16 - i * 0.006 });
      },
      play: { reverb: 0.2 },
    },
    shimmer: {
      length: 1,
      render: (k) => {
        [784, 988, 1175].forEach((f, i) => k.tone(i * 0.04, { type: "sine", freq: f, attack: 0.02, decay: 0.6, gain: 0.07 }));
      },
      play: { reverb: 0.45 },
    },
  },
});
