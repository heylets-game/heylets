// Water Elemental (Water Elemental Form): while the form lasts a faint drip and a sparkle of seawater fall off the
// figure and a mist of spray hangs at its feet. When it ends, the elemental slumps into a puddle burst: a splash of
// droplets and foam, and the hero is revealed. (The cast that puts the form on is render/moves/water_elemental_form.ts.)
import * as THREE from "three";
import { defineLookSounds } from "../../audio/moveSounds";
import { bodySize } from "../fx/anchors";
import { defineLook } from "./types";

const WATER = "#4fc3f7";
const FOAM = "#ffffff";

export const look = defineLook({
  attach(ctx) {
    // Set over the figure's own body spots, so it drips and glints on any shape (the elemental's column, or a creature wearing it).
    const a0 = ctx.anchors();
    const h = bodySize(a0);
    const drips = ctx.emit({ shape: { kind: "spots", anchors: ctx.anchors, spread: 0.6 }, texture: "droplet", rate: 5, gravity: h * 3.5, lifetime: [0.4, 0.8], speed: 0, size: [h * 0.09, h * 0.035], color: [WATER, FOAM], opacity: [0, 1, 0] });
    const glints = ctx.emit({ shape: { kind: "spots", anchors: ctx.anchors, spread: 1 }, texture: "sparkle", rate: 3, lifetime: [0.4, 0.8], speed: 0, size: [0, h * 0.08, 0], color: [FOAM, WATER], opacity: [0, 1, 0] });
    // Where it stood last, for the collapse (the figure is gone by then).
    const last = { core: new THREE.Vector3(), ground: new THREE.Vector3(), radius: a0?.bodyRadius ?? 0.3, reach: Math.max(a0?.groundRx ?? 0.3, a0?.groundRz ?? 0.3), h };
    if (a0) { last.core.copy(a0.core); last.ground.copy(a0.ground); }
    ctx.every(() => {
      const a = ctx.anchors();
      if (!a) return;
      last.core.copy(a.core);
      last.ground.copy(a.ground);
      last.radius = a.bodyRadius;
      last.reach = Math.max(a.groundRx, a.groundRz);
      last.h = bodySize(a);
    });
    return {
      stop() {
        drips.stop();
        glints.stop();
        // The figure's gone by now, so the collapse is made of particles where it stood.
        const { core, ground, radius, reach, h: hh } = last;
        const r = Math.max(radius, reach * 0.8);
        ctx.particles.emit({ shape: { kind: "sphere", at: core.clone(), radius: r * 1.1 }, texture: "droplet", burst: 40, outward: [0.5, 2.2], speed: [0.2, 2], gravity: 7, lifetime: [0.5, 0.9], size: [hh * 0.14, hh * 0.05], color: [WATER, FOAM, "#8fdcff"] });
        ctx.particles.emit({ shape: { kind: "disc", at: ground.clone(), radius: Math.max(reach, radius) }, texture: "bubble", burst: 16, outward: [0.8, 2], rise: 0.5, drag: 1.2, lifetime: [0.5, 1], size: [hh * 0.12, hh * 0.04], color: [FOAM, "#d8f3ff"] });
        ctx.particles.emit({ shape: { kind: "ring", at: ground.clone(), radius: Math.max(reach, radius) * 0.8, width: 0.1 }, texture: "ring", flat: true, burst: 2, lifetime: 0.7, size: [hh * 0.4, hh * 2.4], color: WATER, opacity: [0.7, 0] });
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
