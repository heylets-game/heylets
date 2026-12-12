// Water Elemental (Water Elemental Form): while the form lasts a faint drip and a sparkle of seawater fall off the
// figure and a mist of spray hangs at its feet. When it ends, the elemental slumps into a puddle burst: a splash of
// droplets and foam, and the hero is revealed. (The cast that puts the form on is render/moves/water_elemental_form.ts.)
import { defineLookSounds } from "../../audio/moveSounds";
import { defineLook } from "./types";

const WATER = "#4fc3f7";
const FOAM = "#ffffff";

export const look = defineLook({
  attach(ctx) {
    const feet = () => ctx.feet() ?? ctx.group.position;
    const h = ctx.height();
    const drips = ctx.emit({ shape: { kind: "body", feet: feet().clone(), height: h * 0.8, radius: h * 0.2 }, texture: "droplet", rate: 5, gravity: 5, lifetime: [0.4, 0.8], speed: 0, size: [0.12, 0.05], color: [WATER, FOAM], opacity: [0, 1, 0] });
    const glints = ctx.emit({ shape: { kind: "body", feet: feet().clone(), height: h, radius: h * 0.22, shell: true }, texture: "sparkle", rate: 3, lifetime: [0.4, 0.8], speed: 0, size: [0, h * 0.08, 0], color: [FOAM, WATER], opacity: [0, 1, 0] });
    let last = { at: feet().clone(), h };
    ctx.every(() => {
      const f = ctx.feet();
      if (f) last = { at: f.clone(), h: ctx.height() };
    });
    return {
      stop() {
        drips.stop();
        glints.stop();
        // The figure's gone by now, so the collapse is made of particles where it stood.
        const { at, h: hh } = last;
        ctx.particles.emit({ shape: { kind: "body", feet: at, height: hh * 0.9, radius: hh * 0.22 }, texture: "droplet", burst: 40, outward: [0.5, 2.2], speed: [0.2, 2], gravity: 7, lifetime: [0.5, 0.9], size: [hh * 0.14, hh * 0.05], color: [WATER, FOAM, "#8fdcff"] });
        ctx.particles.emit({ shape: { kind: "disc", at, radius: hh * 0.25 }, texture: "bubble", burst: 16, outward: [0.8, 2], rise: 0.5, drag: 1.2, lifetime: [0.5, 1], size: [hh * 0.12, hh * 0.04], color: [FOAM, "#d8f3ff"] });
        ctx.particles.emit({ shape: { kind: "ring", at, radius: hh * 0.2, width: 0.1 }, texture: "ring", flat: true, burst: 2, lifetime: 0.7, size: [hh * 0.4, hh * 2.4], color: WATER, opacity: [0.7, 0] });
        ctx.sound("collapse");
      },
    };
  },
});

export const sounds = defineLookSounds({
  gain: {
    length: 0.5,
    render: (k) => {
      for (let i = 0; i < 4; i++) k.tone(i * 0.07, { type: "sine", freq: (500 + k.rnd() * 400) * k.wobble(0.1), freqTo: 900, decay: 0.07, gain: 0.04 });
    },
    play: { gainDb: -6 },
  },
  cues: {
    // The elemental slumping into a puddle: a heavy splash that drains away.
    collapse: {
      length: 1.2,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 1100, freqTo: 350, q: 0.7, decay: 0.7, gain: 0.3 });
        k.tone(0, { type: "sine", freq: 160, freqTo: 55, attack: 0.01, decay: 0.35, gain: 0.2 });
        for (let i = 0; i < 6; i++) k.tone(0.25 + i * 0.09, { type: "sine", freq: 700 + k.rnd() * 500, freqTo: 350, decay: 0.07, gain: 0.04 });
      },
    },
  },
});
