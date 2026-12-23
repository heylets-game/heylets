// Motes of Light (Sage): the Sage cups their hands and three warm golden motes kindle there; three more spin off and
// fly in a curving, playful arc to the chosen ally and settle round them. The motes that then stay round each bearer
// (one for each left) are the condition's own look (conditions/motes.ts), which this leads into.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const GOLD = "#fff7c2";
const AMBER = "#ffd978";
const WHITE = "#ffffff";
const COUNT = 3;
const KINDLE = 0.5; // the motes gather in the hands
const FLY = 0.65; // and fly to the ally

export const move = defineMove({
  gesture: "cast",
  strikes: "manual",
  lasts: 2.2,
  play(ctx) {
    const hand = ctx.caster.hand.clone();
    const allies = ctx.targets.filter((t) => t.id !== ctx.caster.id);
    const aimed = ctx.aimedGround ? ctx.aimedGround.clone().add(new THREE.Vector3(0, 1, 0)) : null;
    const dest = (): THREE.Vector3 => allies[0]?.follow() ?? allies[0]?.chest ?? aimed ?? hand;

    // 1. Three motes kindle over the cupped hands, with a warm glow and a few sparkles.
    ctx.sound("kindle", hand);
    ctx.fx.flash(hand.clone(), GOLD, 0.9);
    ctx.particles.emit({ shape: { kind: "sphere", at: hand.clone(), radius: 0.45 }, texture: "glow", burst: 10, speed: [-0.6, -1.2], lifetime: [0.3, 0.5], size: [0.2, 0.04], color: [GOLD, AMBER] });
    ctx.particles.emit({ shape: { kind: "point", at: hand.clone() }, texture: "sparkle", burst: 0, rate: 30, duration: KINDLE, spread: Math.PI, speed: [0.2, 0.9], lifetime: [0.3, 0.6], size: [0.14, 0.02], color: [WHITE, GOLD] });

    const mat = new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const geo = new THREE.SphereGeometry(0.1, 12, 8);
    const orbs: THREE.Mesh[] = [];
    for (let i = 0; i < COUNT; i++) {
      const o = new THREE.Mesh(geo, mat);
      o.visible = false;
      ctx.add(o);
      orbs.push(o);
    }
    // Per-orb trail: a soft glow shed behind it while it is out.
    const trails = orbs.map((o) => ctx.particles.emit({ shape: { kind: "point", at: hand.clone() }, texture: "glow", rate: 50, lifetime: [0.2, 0.4], size: [0.16, 0.02], color: [GOLD, AMBER], spread: 0.5, speed: [0, 0.3], follow: () => (o.visible ? o.position : null) }));

    // The hovering motes over the hands, then the flight: each takes its own curve, leaving a beat apart.
    const flightAt = (i: number) => KINDLE + i * 0.1;
    const settleAt = flightAt(COUNT - 1) + FLY;
    let settled = false;
    ctx.every((_dt, age) => {
      for (let i = 0; i < COUNT; i++) {
        const o = orbs[i]!;
        const a = (i / COUNT) * Math.PI * 2 + age * 5;
        if (age < flightAt(i)) {
          const grow = Math.min(1, age / (KINDLE * 0.8));
          o.visible = true;
          o.scale.setScalar(grow);
          o.position.set(hand.x + Math.cos(a) * 0.16 * grow, hand.y + 0.05 + Math.sin(age * 8 + i) * 0.03, hand.z + Math.sin(a) * 0.16 * grow);
          continue;
        }
        const t = Math.min(1, (age - flightAt(i)) / FLY);
        if (t >= 1) {
          o.visible = false;
          continue;
        }
        const e = t * t * (3 - 2 * t);
        const to = dest();
        const p = ctx.arc(hand, to, 0.9 + i * 0.4, e);
        // a playful corkscrew round the line of flight
        const wob = Math.sin(t * Math.PI) * 0.45;
        o.position.set(p.x + Math.cos(t * 9 + i * 2.1) * wob * 0.5, p.y + Math.sin(t * 9 + i * 2.1) * wob * 0.5, p.z + Math.sin(t * 7 + i) * wob * 0.3);
        o.scale.setScalar(1 + 0.3 * Math.sin(t * Math.PI));
      }
      if (!settled && age >= settleAt) {
        settled = true;
        for (const tr of trails) tr.stop();
        const to = dest();
        ctx.sound("settle", to);
        ctx.strikeAll();
        ctx.fx.ring(allies[0]?.ground ?? ctx.aimedGround ?? to, 1.1, GOLD, 0.5);
        ctx.fx.flash(to.clone(), GOLD, 1.1);
        ctx.particles.emit({ shape: { kind: "point", at: to.clone() }, texture: "sparkle", burst: 16, speed: [0.6, 1.8], spread: Math.PI, gravity: -0.5, drag: 1, lifetime: [0.5, 1], size: [0.2, 0.03], color: [WHITE, GOLD, AMBER], follow: () => allies[0]?.follow() ?? null });
        // lead into the lasting orbit: a slow ring of light closing round the bearer
        ctx.particles.emit({ shape: { kind: "ring", at: to.clone(), radius: 0.7 }, texture: "glow", burst: 12, swirl: { speed: 4, pull: 0.5 }, lifetime: [0.5, 0.8], size: [0.16, 0.03], color: [GOLD, AMBER], follow: () => allies[0]?.follow() ?? null });
      }
      return age < settleAt + 0.1;
    });
    ctx.sound("fly", hand, { delay: KINDLE });
    return () => {
      geo.dispose();
      mat.dispose();
      for (const tr of trails) tr.dispose();
    };
  },
});

export const sounds = defineSounds({
  cues: {
    // A soft warm hum under a small bell as they kindle.
    kindle: {
      length: 1.0,
      render: (k) => {
        const f = 392 * k.wobble(0.01);
        k.tone(0, { type: "sine", freq: f, freqTo: f * 1.5, attack: 0.2, decay: 0.6, gain: 0.14 });
        k.tone(0, { type: "triangle", freq: f * 2, attack: 0.25, decay: 0.5, gain: 0.05 });
        k.tone(0.12, { type: "sine", freq: 1568 * k.wobble(0.01), decay: 0.7, gain: 0.14 });
        k.tone(0.12, { type: "sine", freq: 1568 * 2.76, decay: 0.3, gain: 0.04 });
      },
      play: { reverb: 0.5, gainDb: -2 },
    },
    // Three light airy whooshes as they fly off one after another.
    fly: {
      length: 1.0,
      render: (k) => {
        for (let i = 0; i < 3; i++) {
          const t = i * 0.1;
          k.noise(t, { filter: "bandpass", freq: 1500 * k.wobble(0.2), freqTo: 3800, q: 1.2, attack: 0.12, decay: 0.35, gain: 0.16 });
          k.tone(t, { type: "sine", freq: 1100 * (1 + i * 0.12), freqTo: 1800, attack: 0.1, decay: 0.3, gain: 0.05 });
        }
      },
      play: { reverb: 0.3 },
    },
    // A gentle chime, a little arpeggio, as they settle.
    settle: {
      length: 1.3,
      render: (k) => {
        const f = 1318 * k.wobble(0.01);
        k.tone(0, { type: "sine", freq: f, decay: 0.9, gain: 0.2 });
        k.tone(0.09, { type: "sine", freq: f * 1.25, decay: 0.8, gain: 0.14 });
        k.tone(0.18, { type: "sine", freq: f * 1.5, decay: 0.8, gain: 0.12 });
        k.tone(0, { type: "sine", freq: f * 2.76, decay: 0.3, gain: 0.04 });
        k.noise(0, { filter: "highpass", freq: 6000, decay: 0.25, gain: 0.06 });
      },
      play: { reverb: 0.6 },
    },
  },
});
