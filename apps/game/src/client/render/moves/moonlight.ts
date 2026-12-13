// Moonlight (Sage): the Sage lifts a hand, a pale moon glows into being high over the hexes aimed at, and ONE broad
// moonbeam pours down from it over the whole area at once: a single shaft and a single pool of silver light on the
// ground covering every hex, motes of moonlight drifting down through it. Everyone in it is struck together; those that
// fail to brace are lit (the Guiding Light look is the condition's own).
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { LightShaft } from "../fx/lightShaft";
import { defineMove } from "./types";

const SILVER = "#bcd7ff";
const PALE = "#e8f1ff";
const WHITE = "#ffffff";

const RISE = 0.45; // the moon glows into being
const POUR = 0.22; // the beam comes down to the ground
const STRIKE = RISE + POUR;
const HOLD = 0.75; // the beam stands
const FADE = 0.55; // and fades
const MOON_UP = 5.2; // how high the moon hangs over the area
const BRIGHT = 0.55; // how strongly the beam and its pool show

export const move = defineMove({
  gesture: "cast",
  strikes: "manual",
  lasts: 2.4,
  play(ctx) {
    const centre = ctx.areaCentre.clone();
    const radius = Math.max(0.9, ctx.areaRadius + 0.35);
    const moonAt = centre.clone().add(new THREE.Vector3(0, MOON_UP, 0));
    const hand = ctx.caster.hand.clone();

    // 1. A pale glow at the Sage's raised hand, and the moon glowing into being high over the area.
    ctx.sound("rise", centre);
    ctx.fx.flash(hand, SILVER, 0.7);
    ctx.particles.emit({ shape: { kind: "point", at: hand }, texture: "sparkle", burst: 0, rate: 30, duration: RISE, spread: Math.PI, speed: [0.3, 0.9], rise: 0.6, lifetime: [0.3, 0.6], size: [0.14, 0.02], color: [WHITE, SILVER] });
    ctx.particles.emit({ shape: { kind: "point", at: moonAt }, texture: "glow", burst: 0, rate: 24, duration: RISE + POUR + HOLD, lifetime: [0.3, 0.5], size: [1.2, 1.7], color: [PALE, SILVER], opacity: [0, 0.6, 0] });
    ctx.particles.emit({ shape: { kind: "sphere", at: moonAt, radius: 1.4, shell: true }, texture: "sparkle", burst: 0, rate: 30, duration: RISE, outward: [-1.4, -0.8], lifetime: [0.3, 0.5], size: [0.05, 0.22, 0.03], color: [WHITE, SILVER], opacity: [0, 1, 1] });

    const shaft = new LightShaft({ foot: radius, top: radius * 1.2, height: MOON_UP, color: SILVER });
    shaft.group.position.copy(centre);
    shaft.set(0, 0, 0);
    ctx.add(shaft.group);

    // 2. The beam lands: the whole area floods with moonlight at once, and everyone in it is struck together.
    ctx.after(STRIKE, () => {
      ctx.strikeAll();
      ctx.sound("pour", centre);
      ctx.fx.ring(centre, radius + 0.3, SILVER, 0.55);
      ctx.fx.flash(centre.clone().setY(centre.y + 0.3), PALE, 0.8 + radius * 0.3);
      // Motes of moonlight drifting down over every hex of it, and a shimmer off the ground.
      ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [0.6, 3.6] }, texture: "sparkle", burst: 6, rate: 10, duration: HOLD, direction: new THREE.Vector3(0, -1, 0), spread: 0.2, speed: [0.5, 1.1], turbulence: 0.3, lifetime: [0.8, 1.3], size: [0.04, 0.2, 0.03], spin: [-1.2, 1.2], color: [WHITE, PALE, SILVER], opacity: [0, 1, 0] });
      ctx.particles.emit({ shape: { kind: "disc", at: centre.clone().setY(centre.y + 0.08), radius }, texture: "glow", burst: 14, rise: 0.5, lifetime: [0.5, 0.9], size: [0.3, 0.06], color: [PALE, SILVER], opacity: [0, 0.8, 0] });
      // A glint on each one it lights.
      for (const t of ctx.targets) {
        if (t.outcome === "saved" || t.outcome === "missed") continue;
        ctx.particles.emit({ shape: { kind: "point", at: t.chest.clone() }, texture: "sparkle", burst: 1, lifetime: [0.4, 0.5], speed: 0, size: [0.15, 1, 0], color: WHITE, opacity: [1, 1, 0], follow: t.follow });
      }
    });

    ctx.every((_dt, age) => {
      const pour = Math.max(0, Math.min(1, (age - RISE) / POUR));
      const glowIn = Math.min(1, age / RISE);
      const t = age - STRIKE;
      const fade = t < HOLD ? 1 : Math.max(0, 1 - (t - HOLD) / FADE);
      const shimmer = 1 + 0.06 * Math.sin(age * 9);
      const pool = Math.max(0, Math.min(1, t / 0.25));
      shaft.set(pour * pour, BRIGHT * (0.35 + 0.65 * pour) * glowIn * fade * shimmer, pool);
      return t < HOLD + FADE;
    });

    return () => {
      ctx.remove(shaft.group);
      shaft.dispose();
    };
  },
});

export const sounds = defineSounds({
  impact: {
    length: 0.7,
    render: (k) => {
      k.tone(0, { type: "sine", freq: 1320 * k.wobble(0.02), decay: 0.5, gain: 0.12 });
      k.noise(0, { filter: "highpass", freq: 5000, decay: 0.25, gain: 0.12 });
    },
    play: { reverb: 0.5 },
  },
  cues: {
    // A cool, rising shimmer as the moon glows into being.
    rise: {
      length: 0.9,
      render: (k) => {
        const f = 440 * k.wobble(0.02);
        k.tone(0, { type: "sine", freq: f, freqTo: f * 2, attack: 0.35, decay: 0.4, gain: 0.1 });
        k.tone(0.05, { type: "triangle", freq: f * 3, freqTo: f * 4, attack: 0.3, decay: 0.3, gain: 0.04 });
        k.noise(0, { filter: "highpass", freq: 4000, freqTo: 8000, attack: 0.4, decay: 0.2, gain: 0.05 });
      },
      play: { reverb: 0.6 },
    },
    // The beam pouring down: a soft silver chord with a breath of air under it.
    pour: {
      length: 1.6,
      render: (k) => {
        const f = 659 * k.wobble(0.02);
        for (const r of [1, 1.2, 1.5, 2]) k.tone(0, { type: "sine", freq: f * r, attack: 0.02, decay: 1.2, gain: 0.07 });
        k.noise(0, { filter: "bandpass", freq: 2400, q: 0.7, attack: 0.05, decay: 0.6, gain: 0.18 });
      },
      play: { reverb: 0.7 },
    },
  },
});
