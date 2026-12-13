// Imbue Vigor (Bard): the slow, sustained blessing. The Bard plays a low steady phrase and three ribbons of warm golden
// light, braided with little notes, stream out and spiral in toward the ally, then wind round them from the feet up;
// the ally glows with a warm light that beats like a heartbeat three times, embers of vigor drifting up. (The lasting
// look of the Vigor itself is render/conditions/vigor.ts.)
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const GOLD = "#ffcf5a";
const ORANGE = "#ff9f43";
const PALE = "#fff3c9";

const TRAVEL = 0.75; // seconds for a ribbon to reach the ally
const WIND = 0.65; // seconds it takes to wind up the ally
const BEATS = [1.5, 1.85, 2.2]; // heartbeat times (cast ~1.5 s to the first beat, then it lingers)

export const move = defineMove({
  gesture: "cast",
  strikes: "manual",
  lasts: 3,
  play(ctx) {
    const from = ctx.caster.hand.clone();
    const tgt = ctx.targets[0];
    const dest = (): THREE.Vector3 => tgt?.feet() ?? tgt?.ground ?? ctx.aimedGround ?? ctx.caster.ground;
    const dir = new THREE.Vector3().subVectors(dest(), from).setY(0);
    const dist = Math.max(0.5, dir.length());
    dir.normalize();
    const side = new THREE.Vector3(-dir.z, 0, dir.x);

    ctx.sound("hum", ctx.caster.ground);
    ctx.fx.flash(from, GOLD, 0.7);

    // Three ribbons braided round the line to the ally, winding in, then up the ally's body.
    const ribbons = [0, 1, 2].map((i) => {
      const phase = (i / 3) * Math.PI * 2;
      const pos = new THREE.Vector3();
      const at = (age: number): THREE.Vector3 => {
        const end = dest();
        if (age < TRAVEL) {
          const t = age / TRAVEL;
          const e = t * t * (3 - 2 * t);
          const base = from.clone().lerp(end.clone().setY(end.y + 0.3), e);
          base.y += Math.sin(t * Math.PI) * Math.min(1.2, dist * 0.2);
          const r = (1 - t) * 0.55 * Math.min(1, t * 6);
          const a = phase + t * 7;
          return pos.copy(base).addScaledVector(side, Math.cos(a) * r).addScaledVector(new THREE.Vector3(0, 1, 0), Math.sin(a) * r);
        }
        const w = Math.min(1, (age - TRAVEL) / WIND);
        const a = phase + w * Math.PI * 4;
        return pos.set(end.x + Math.cos(a) * 0.42, end.y + 0.25 + w * 1.25, end.z + Math.sin(a) * 0.42);
      };
      const start = at(0).clone();
      const clock = { age: 0 };
      const trail = ctx.particles.emit({ shape: { kind: "point", at: start }, texture: "glow", rate: 70, duration: TRAVEL + WIND, lifetime: [0.35, 0.6], size: [0.16, 0.05], color: [PALE, GOLD, ORANGE], opacity: [0, 0.9, 0], follow: () => (clock.age > TRAVEL + WIND ? null : at(clock.age)) });
      const notes = ctx.particles.emit({ shape: { kind: "point", at: start }, texture: "sparkle", rate: 16, duration: TRAVEL + WIND, lifetime: [0.5, 0.9], speed: [0.1, 0.4], rise: 0.4, size: [0.18, 0.05], color: [PALE, GOLD], follow: () => (clock.age > TRAVEL + WIND ? null : at(clock.age)) });
      return { clock, trail, notes };
    });
    ctx.every((_dt, age) => {
      for (const r of ribbons) r.clock.age = age;
      return age < TRAVEL + WIND + 0.1;
    });

    // The swirl as the ribbons wind in.
    ctx.after(TRAVEL - 0.1, () => ctx.sound("swirl", dest()));

    // The ally glows and beats like a heartbeat three times.
    const lit = TRAVEL + WIND - 0.1;
    ctx.after(lit, () => {
      ctx.strikeAll();
      for (const t of ctx.targets) {
        ctx.particles.emit({ shape: { kind: "body", feet: t.ground, height: 1.5, radius: 0.35 }, texture: "ember", rate: 16, duration: 1.4, rise: 1.1, turbulence: 0.5, lifetime: [0.7, 1.3], size: [0.14, 0.02], color: [PALE, GOLD, ORANGE], follow: t.feet });
      }
    });
    BEATS.forEach((when, i) => {
      ctx.after(when - 0.4, () => {
        if (i === 0) ctx.sound("heartbeat", dest());
        for (const t of ctx.targets) {
          const c = t.follow() ?? t.chest;
          ctx.fx.flash(c, i === 2 ? ORANGE : GOLD, 1.3 - i * 0.15);
          ctx.fx.ring(t.ground, 0.9 + i * 0.25, i === 1 ? ORANGE : GOLD, 0.5);
          ctx.particles.emit({ shape: { kind: "body", feet: t.ground, height: 1.4, radius: 0.3 }, texture: "glow", burst: 2, lifetime: [0.4, 0.6], size: [0.5, 1.0], color: [GOLD, ORANGE], opacity: [0, 0.6, 0], follow: t.feet });
        }
      });
    });
    if (!tgt) ctx.after(lit, () => ctx.fx.ring(dest(), 1, GOLD, 0.6));

    return () => {
      for (const r of ribbons) {
        r.trail.stop();
        r.notes.stop();
      }
    };
  },
});

export const sounds = defineSounds({
  attack: {
    length: 0.5,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 600, freqTo: 1200, q: 1.5, attack: 0.15, decay: 0.2, gain: 0.05 });
    },
  },
  heal: {
    length: 0.8,
    render: (k) => {
      k.tone(0, { type: "triangle", freq: 440, freqTo: 660, attack: 0.05, decay: 0.6, gain: 0.07 });
      k.tone(0.1, { type: "sine", freq: 1320, decay: 0.4, gain: 0.035 });
    },
  },
  cues: {
    // A warm low horn-like note that rises to a fifth.
    hum: {
      length: 1.6,
      render: (k) => {
        const f = 130.8 * k.wobble(0.01);
        k.tone(0, { type: "sawtooth", freq: f, attack: 0.3, decay: 1.1, gain: 0.05, cut: 900 });
        k.tone(0, { type: "triangle", freq: f * 2, attack: 0.3, decay: 1.1, gain: 0.05 });
        k.tone(0.55, { type: "sawtooth", freq: f * 1.5, attack: 0.25, decay: 0.9, gain: 0.045, cut: 900 });
        k.tone(0.55, { type: "triangle", freq: f * 3, attack: 0.25, decay: 0.9, gain: 0.04 });
      },
    },
    // A soft shimmering swirl.
    swirl: {
      length: 1.0,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 2500, freqTo: 6000, q: 2, attack: 0.3, decay: 0.6, gain: 0.05 });
        for (let i = 0; i < 6; i++) k.tone(0.08 * i, { type: "sine", freq: 1046 * 2 ** ((i % 4) / 4), decay: 0.3, gain: 0.025 });
      },
    },
    // A gentle double thump, lub-dub.
    heartbeat: {
      length: 2.0,
      render: (k) => {
        for (const t of [0, 0.35, 0.7]) {
          k.tone(t, { type: "sine", freq: 90, freqTo: 55, attack: 0.005, decay: 0.16, gain: 0.16 });
          k.tone(t + 0.14, { type: "sine", freq: 75, freqTo: 48, attack: 0.005, decay: 0.14, gain: 0.11 });
        }
      },
    },
  },
});
