// Summon Sea Snake (Druid): the Druid traces a sinuous line in the air and a ribbon of teal light snakes along the
// ground, weaving side to side, from them to the hex (up to 3 off). There a pool of seawater spreads and starts to
// swirl, then the sea snake bursts up out of it in an S-curve with a fountain of spray and droplets, and coils down
// as the water drains away into a wet sheen, a few bubbles left rising. The snake's own figure is added by the fight at
// the hex; the burst is timed to go up under it (BURST), so it seems to rise out of the spray. This replaces the generic
// help-comes-up look; the move draws no creature of its own. About 1.9 s.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const TEAL = "#3fb8a0";
const DEEP = "#1f7f80";
const FOAM = "#f2fffb";
const UP = new THREE.Vector3(0, 1, 0);

const RIBBON = 0.5; // the ribbon takes this long to reach the hex
const POOL = 0.35; // the pool spreads and swirls this long before the burst
const BURST = RIBBON + POOL; // the snake bursts up
const END = BURST + 1.1;

export const move = defineMove({
  gesture: "cast",
  magic: true,
  strikes: "manual",
  lasts: 2,
  play(ctx) {
    // Where the snake landed (the fight's word of it), else the hex aimed at.
    const at = (ctx.summons[0]?.ground[0] ?? ctx.aimedGround ?? ctx.areaCentre).clone();
    const from = ctx.caster.ground.clone();
    const lift = (v: THREE.Vector3, y: number) => v.clone().add(new THREE.Vector3(0, y, 0));
    const dir = at.clone().sub(from);
    dir.y = 0;
    const len = dir.length();
    const side = len > 0.01 ? new THREE.Vector3(-dir.z, 0, dir.x).normalize() : new THREE.Vector3(1, 0, 0);

    // The line traced in the air, a few sparkles from the hand.
    ctx.sound("slither", from);
    ctx.particles.emit({ shape: { kind: "point", at: ctx.caster.hand }, texture: "sparkle", burst: 10, speed: [0.5, 1.4], spread: Math.PI, lifetime: [0.3, 0.5], size: [0.14, 0.03], color: [FOAM, TEAL] });

    // The ribbon: a head of light weaving along the ground, leaving a fading teal trail.
    ctx.every((dt, age) => {
      const t = Math.min(1, age / RIBBON);
      if (age > RIBBON + 0.05) return false;
      const p = from.clone().lerp(at, t);
      const wave = Math.sin(t * Math.PI * 4) * 0.45 * Math.sin(t * Math.PI);
      p.addScaledVector(side, wave);
      p.y += 0.06;
      ctx.particles.emit({ shape: { kind: "point", at: p }, texture: "glow", burst: 2, flat: true, speed: 0, lifetime: [0.35, 0.5], size: [0.28, 0.08], color: [FOAM, TEAL, DEEP], opacity: [0.9, 0.5, 0] });
      ctx.particles.emit({ shape: { kind: "point", at: lift(p, 0.05) }, texture: "speck", burst: 1, speed: [0.1, 0.5], spread: Math.PI, lifetime: [0.3, 0.5], size: [0.08, 0.02], color: [TEAL, FOAM] });
      return true;
    });

    // The pool spreads and swirls where the ribbon ends.
    ctx.after(RIBBON, () => {
      ctx.sound("swirl", at);
      ctx.fx.ring(at, 1.1, TEAL, POOL + 0.2);
      ctx.particles.emit({ shape: { kind: "disc", at: lift(at, 0.04), radius: 0.7 }, texture: "glow", burst: 0, rate: 40, duration: POOL + 0.5, flat: true, speed: 0, swirl: { speed: 4, pull: 0.1 }, lifetime: [0.5, 0.7], size: [0.5, 0.9], color: [DEEP, TEAL], opacity: [0.35, 0.4, 0] });
      ctx.particles.emit({ shape: { kind: "ring", at: lift(at, 0.06), radius: 0.7, width: 0.2 }, texture: "speck", burst: 0, rate: 60, duration: POOL + 0.4, flat: true, speed: 0, swirl: { speed: 5, pull: 0.2 }, lifetime: [0.4, 0.6], size: [0.1, 0.06], color: [FOAM, TEAL], opacity: [0.9, 0] });
      ctx.particles.emit({ shape: { kind: "disc", at: lift(at, 0.05), radius: 0.6 }, texture: "bubble", burst: 0, rate: 14, duration: POOL, rise: 0.8, speed: [0, 0.3], lifetime: [0.4, 0.7], size: [0.1, 0.16], color: [FOAM, TEAL] });
    });

    // The burst: the snake comes up in an S of spray and droplets, the figure beneath it.
    ctx.after(BURST, () => {
      ctx.sound("burst", at);
      ctx.sound("hiss", at, { delay: 0.2 });
      ctx.strikeAll();
      ctx.fx.ring(at, 1.8, FOAM, 0.4);
      ctx.fx.flash(lift(at, 0.7), TEAL, 0.9);
      ctx.particles.emit({ shape: { kind: "disc", at: lift(at, 0.1), radius: 0.35 }, texture: "droplet", burst: 40, direction: UP, spread: 0.45, speed: [3, 6], gravity: 11, lifetime: [0.6, 1], size: [0.14, 0.05], color: [FOAM, TEAL] });
      ctx.particles.emit({ shape: { kind: "disc", at: lift(at, 0.1), radius: 0.3 }, texture: "smoke", blend: "normal", burst: 10, direction: UP, spread: 0.5, speed: [1, 2.4], outward: [0, 0.8], lifetime: [0.5, 0.9], size: [0.4, 0.9], color: [FOAM, TEAL], opacity: [0.5, 0] });
      // The S-curve of the spray, a column leaning one way low and the other high.
      for (let i = 0; i < 6; i++) {
        const h = 0.2 + i * 0.22;
        const sway = Math.sin(i * 0.9) * 0.35;
        const p = lift(at, h).addScaledVector(side, sway);
        ctx.after(i * 0.03, () => ctx.particles.emit({ shape: { kind: "point", at: p }, texture: "glow", burst: 6, speed: [0.3, 1], spread: Math.PI, lifetime: [0.3, 0.5], size: [0.3, 0.1], color: [FOAM, TEAL], opacity: [0.8, 0] }));
      }
      ctx.particles.emit({ shape: { kind: "ring", at: lift(at, 0.08), radius: 0.5, width: 0.2 }, texture: "smoke", blend: "normal", burst: 12, outward: [1.5, 3], lifetime: [0.4, 0.7], size: [0.3, 0.6], color: [FOAM, TEAL], opacity: [0.4, 0] });
    });

    // It coils down; the water drains away into a wet sheen, a few bubbles rising.
    ctx.after(BURST + 0.4, () => {
      ctx.particles.emit({ shape: { kind: "disc", at: lift(at, 0.04), radius: 0.9 }, texture: "glow", burst: 0, rate: 30, duration: 0.6, flat: true, speed: 0, lifetime: [0.5, 0.8], size: [0.5, 0.8], color: [TEAL, DEEP], opacity: [0.25, 0] });
      ctx.particles.emit({ shape: { kind: "disc", at: lift(at, 0.05), radius: 0.8 }, texture: "bubble", burst: 7, rise: 0.8, speed: [0, 0.3], lifetime: [0.6, 1], size: [0.1, 0.14], color: [FOAM, TEAL] });
      ctx.particles.emit({ shape: { kind: "disc", at: lift(at, 0.06), radius: 0.8 }, texture: "sparkle", burst: 8, speed: 0, lifetime: [0.4, 0.8], size: [0.14, 0.03], color: [FOAM, TEAL] });
    });

    ctx.after(END, () => ctx.strikeAll());
  },
});

export const sounds = defineSounds({
  attack: {
    // A soft airy trace of the hand.
    length: 0.4,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 1500, freqTo: 3000, q: 2, attack: 0.1, decay: 0.2, gain: 0.15 });
    },
  },
  cues: {
    // The ribbon's hissing slither, rising and falling in waves.
    slither: {
      length: 0.7,
      render: (k) => {
        for (let i = 0; i < 4; i++) k.noise(0.12 * i, { filter: "bandpass", freq: 3200 + (i % 2) * 1200, freqTo: 2400, q: 3, attack: 0.04, decay: 0.12, gain: 0.16 });
        k.noise(0, { filter: "highpass", freq: 4500, attack: 0.2, decay: 0.4, gain: 0.08 });
      },
    },
    // The pool's bubbling swirl.
    swirl: {
      length: 0.6,
      render: (k) => {
        k.noise(0, { filter: "lowpass", freq: 500, freqTo: 1100, attack: 0.25, decay: 0.3, gain: 0.25 });
        for (let i = 0; i < 7; i++) k.tone(0.06 * i + k.rnd() * 0.04, { type: "sine", freq: 300 + k.rnd() * 500, freqTo: 800 + k.rnd() * 500, decay: 0.07, gain: 0.12 });
      },
    },
    // The splashing burst.
    burst: {
      length: 0.8,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 1400 * k.wobble(0.1), freqTo: 500, q: 0.8, decay: 0.45, gain: 0.5 });
        k.tone(0, { type: "sine", freq: 180, freqTo: 70, decay: 0.3, gain: 0.3 });
        for (let i = 0; i < 8; i++) k.noise(0.05 + 0.04 * i + k.rnd() * 0.03, { filter: "highpass", freq: 3000 + k.rnd() * 2000, decay: 0.05, gain: 0.07 });
      },
    },
    // The snake's hiss.
    hiss: {
      length: 0.7,
      render: (k) => {
        k.noise(0, { filter: "highpass", freq: 4000, freqTo: 6500, attack: 0.08, decay: 0.45, gain: 0.3 });
        k.noise(0, { filter: "bandpass", freq: 5200, q: 1.5, attack: 0.1, decay: 0.4, gain: 0.15 });
      },
    },
  },
});
