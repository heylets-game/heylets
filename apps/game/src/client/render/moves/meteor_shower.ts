// Meteor Shower (Sage): the sky over the areas glows orange, then a barrage of burning meteors streaks down on a
// shared slant and lands in a tight staggered rhythm over every covered hex. Each lands with a flash, a ground ring,
// rocks, embers and dust. The last, big impact in each area strikes everyone together, and glowing craters and
// drifting embers are left to fade.

import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { fallMeteor } from "../fx/fallingMeteor";
import { defineMove } from "./types";

const SLANT = new THREE.Vector3(-5, 12, -3);
const FIRE = ["#fff1c9", "#ff9a3a", "#ff3a0a"];
const FINALE = 1.55;

export const move = defineMove({
  gesture: "cast",
  strikes: "manual",
  lasts: 3.2,
  play(ctx) {
    const area = ctx.area;
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    const at = (c: THREE.Vector3, spread: number) => new THREE.Vector3(c.x + rnd(-spread, spread), c.y, c.z + rnd(-spread, spread));

    // The sky over every area glows.
    ctx.particles.emit({ shape: { kind: "hexes", centres: area, size: 1.6, height: [5, 9] }, texture: "glow", rate: 3, duration: 1.5, lifetime: [0.6, 1], size: [1.6, 2.6], color: ["#ff9a3a", "#ff5a1a"], opacity: [0, 0.3, 0] });
    ctx.sound("incoming", ctx.areaCentre);

    const crash = (p: THREE.Vector3, big: number) => {
      const s = 0.6 + big * 1.2;
      ctx.particles.emit({ shape: { kind: "point", at: p.clone().setY(p.y + 0.3) }, texture: "glow", burst: 1, lifetime: 0.25, size: [1.2 * s, 3 * s], color: ["#ffffff", "#ffb060"] });
      ctx.particles.emit({ shape: { kind: "point", at: p.clone().setY(p.y + 0.08) }, texture: "ring", flat: true, burst: 1, lifetime: 0.5, size: [0.4, 2.8 * s], color: ["#ffd27a", "#ff5a1a"] });
      ctx.particles.emit({ shape: { kind: "point", at: p }, texture: "ember", burst: 7 + big * 12, speed: [2, 6 + 3 * big], spread: 1.2, gravity: 9, lifetime: [0.4, 0.9], size: [0.2, 0.05], color: FIRE });
      ctx.particles.emit({ shape: { kind: "point", at: p }, texture: "chip", blend: "normal", burst: 4 + big * 8, speed: [2, 5], spread: 1.1, gravity: 12, lifetime: [0.5, 0.9], size: [0.16, 0.1], color: "#4a443d" });
      ctx.particles.emit({ shape: { kind: "disc", at: p, radius: 0.5 * s }, texture: "smoke", blend: "normal", burst: 2 + big * 4, outward: [0.5, 2], rise: 0.8, turbulence: 0.5, lifetime: [0.8, 1.4], size: [0.5, 1.6], color: ["#5a4a3e", "#2a2420"], opacity: [0, 0.6, 0] });
      // The crater stays, glowing, and cools.
      ctx.particles.emit({ shape: { kind: "point", at: p.clone().setY(p.y + 0.06) }, texture: "glow", flat: true, burst: 1, lifetime: [1.6, 2], size: [0.7 * s, 0.5 * s], color: ["#ff7a1a", "#a02a08", "#2a1510"], opacity: [0, 0.9, 0.5, 0] });
    };

    const drop = (landAt: number, p: THREE.Vector3, size: number, big: number, onLand?: () => void) => {
      const fall = 0.38 + size * 0.5;
      ctx.after(Math.max(0.05, landAt - fall), () =>
        fallMeteor(ctx, {
          from: p.clone().add(SLANT),
          to: p,
          time: fall,
          size,
          onLand: () => {
            crash(p, big);
            onLand?.();
          },
        }),
      );
    };

    // Two or three meteors on every hex, landing in a staggered rhythm.
    const per = Math.max(2, Math.min(3, Math.floor(30 / Math.max(1, area.length))));
    let n = 0;
    const total = area.length * per;
    for (const c of area) {
      for (let i = 0; i < per; i++, n++) {
        const landAt = 0.55 + (rnd(0, 1) * 0.5 + (n / total) * 0.5) * 0.9;
        const p = at(c, 0.6);
        drop(landAt, p, rnd(0.2, 0.42), 0, n % 3 === 0 ? () => ctx.sound("thud", p, { gainDb: -6 + rnd(-2, 2) }) : undefined);
        if (n % 4 === 0) ctx.after(landAt, () => ctx.fx.ring(p, 1.1, "#ff9a3a", 0.35));
      }
    }

    // The great ones: one in the middle of every placed area, together, and everyone is struck with them.
    const mids = ctx.pickedGround.length ? ctx.pickedGround : [ctx.areaCentre];
    mids.forEach((m, i) =>
      drop(FINALE + i * 0.04, m.clone(), 0.7, 1, () => {
        ctx.fx.ring(m, 2.8, "#ff7a2a", 0.5);
        ctx.fx.flash(m.clone().setY(m.y + 0.4), "#ffb060", 3.4);
        if (i === 0) {
          ctx.sound("crash", ctx.areaCentre);
          ctx.strikeAll();
        }
      }),
    );

    // Embers drift up off the scorched ground, fading over a second or two.
    ctx.after(FINALE, () =>
      ctx.particles.emit({ shape: { kind: "hexes", centres: area, size: 1.1, height: [0, 0.3] }, texture: "ember", rate: 3, duration: 0.9, lifetime: [0.8, 1.6], rise: 1.4, turbulence: 0.7, size: [0.16, 0.03], color: ["#ffd27a", "#ff5a1a", "#401208"] }),
    );
    ctx.after(FINALE + 0.1, () => ctx.sound("embers", ctx.areaCentre));
  },
});

export const sounds = defineSounds({
  impact: {
    length: 0.7,
    render: (k) => {
      k.tone(0, { type: "sine", freq: 90, freqTo: 35, decay: 0.5, gain: 0.7 });
      k.noise(0, { filter: "lowpass", freq: 900 * k.wobble(0.2), decay: 0.4, gain: 0.6 });
    },
  },
  cues: {
    // Incoming meteors: a rising whistle and roar.
    incoming: {
      length: 1.7,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 500, freqTo: 3200, q: 1.5, attack: 0.9, decay: 0.7, gain: 0.3 });
        k.noise(0, { filter: "lowpass", freq: 150, freqTo: 600, attack: 1.1, decay: 0.5, gain: 0.5 });
        for (let i = 0; i < 4; i++) k.tone(0.2 + i * 0.25, { type: "sine", freq: (1400 + 500 * k.rnd()) * 1.2, freqTo: 400, attack: 0.05, decay: 0.45, gain: 0.05 });
      },
      play: { reverb: 0.3 },
    },
    // One meteor landing: a heavy thud and gravel.
    thud: {
      length: 0.5,
      takes: 4,
      render: (k) => {
        k.tone(0, { type: "sine", freq: 110 * k.wobble(0.2), freqTo: 40, decay: 0.3, gain: 0.55 });
        k.noise(0, { filter: "lowpass", freq: 700 * k.wobble(0.3), decay: 0.25, gain: 0.5 });
        k.noise(0.02, { filter: "highpass", freq: 2500, decay: 0.12, gain: 0.2 });
      },
      play: { cooldown: 0.05, reverb: 0.2 },
    },
    // The last great impact, layered with a rumble.
    crash: {
      length: 2.2,
      render: (k) => {
        k.tone(0, { type: "sine", freq: 80, freqTo: 28, decay: 0.9, gain: 0.9 });
        k.tone(0, { type: "sawtooth", freq: 60, freqTo: 30, decay: 0.6, gain: 0.3, cut: 400 });
        k.noise(0, { filter: "lowpass", freq: 1500, freqTo: 200, decay: 0.8, gain: 0.8 });
        k.noise(0.05, { filter: "bandpass", freq: 3000, decay: 0.25, gain: 0.3 });
        k.noise(0.1, { filter: "lowpass", freq: 120, attack: 0.1, decay: 1.8, gain: 0.5 });
      },
      play: { reverb: 0.4 },
    },
    // Embers crackling over the scorched ground.
    embers: {
      length: 1.3,
      render: (k) => {
        for (let i = 0; i < 14; i++) k.noise(k.rnd() * 1.1, { filter: "highpass", freq: 2500 + 3000 * k.rnd(), decay: 0.03 + 0.04 * k.rnd(), gain: 0.18 * (1 - i / 20) });
        k.noise(0, { filter: "bandpass", freq: 900, decay: 1.0, gain: 0.1 });
      },
    },
  },
});
