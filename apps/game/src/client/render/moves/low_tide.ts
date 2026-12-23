// Low Tide (Warden): the sea drawing back round the Warden. A ring of seawater wells up foaming at the outer edge of
// the area, then rushes inward across every hex toward the Warden (a converging ring wave with spray, sand and
// pebbles dragged along, seaweed caught in it); every enemy is struck together as the water reaches them, foam and
// drag marks trailing behind them toward the Warden, and the water pools and settles round the Warden's hex with
// ripples spreading back out. No spinning, so it reads apart from the whirlpools. About 1.7 seconds.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const SEA = "#38bdf8";
const DEEP = "#0369a1";
const FOAM = "#f0f9ff";
const SAND = "#d8c08a";
const WELL = 0.4; // the water welling up at the edge
const RUSH = 0.7; // the trip inward
const PEAKS = 14; // emitters round the converging ring

export const move = defineMove({
  gesture: "burst",
  strikes: "manual",
  lasts: 2.4,
  play(ctx) {
    const from = ctx.caster.ground.clone();
    let R = 2;
    for (const p of ctx.area) R = Math.max(R, Math.hypot(p.x - from.x, p.z - from.z));
    R += 0.4;
    const ring = (r: number, a: number, y = 0.15) => from.clone().add(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));

    // 1. The sea wells up all round the outer edge: foaming water and a swelling ring on the ground.
    ctx.sound("swell");
    ctx.particles.emit({ shape: { kind: "ring", at: from.clone().setY(from.y + 0.1), radius: R, width: 0.5 }, texture: "bubble", burst: 40, speed: [0.3, 1], lifetime: [0.3, 0.6], size: [0.15, 0.3], color: [FOAM, SEA], opacity: [0.9, 0.7, 0] });
    ctx.particles.emit({ shape: { kind: "ring", at: from.clone().setY(from.y + 0.1), radius: R, width: 0.4 }, texture: "droplet", burst: 40, direction: new THREE.Vector3(0, 1, 0), spread: 0.5, speed: [1, 2.5], gravity: 6, lifetime: [0.3, 0.6], size: [0.14, 0.08], color: [FOAM, SEA] });
    ctx.particles.emit({ shape: { kind: "point", at: from.clone().setY(from.y + 0.06) }, texture: "ring", flat: true, burst: 1, lifetime: WELL + 0.2, size: [R * 2.1, R * 2.1], opacity: [0, 0.8, 0.4], color: [SEA, DEEP], speed: 0 });

    // 2. The rush: PEAKS emitters pulled in from the edge to the Warden, each trailing foam, spray, sand, pebbles, weed.
    const heads = Array.from({ length: PEAKS }, () => new THREE.Vector3());
    const spin0 = Math.random() * Math.PI;
    let radius = R;
    let running = false;
    const place = () => {
      for (let i = 0; i < PEAKS; i++) heads[i].copy(ring(radius, spin0 + (i / PEAKS) * Math.PI * 2, 0.35));
    };
    place();
    const emitters: { stop(): void }[] = [];
    ctx.after(WELL, () => {
      running = true;
      ctx.sound("draw", from);
      for (let i = 0; i < PEAKS; i++) {
        const pt = heads[i];
        const inward = from.clone().sub(pt).setY(0).normalize();
        const follow = () => (running ? pt : null);
        const low = () => (running ? pt.clone().setY(from.y + 0.12) : null);
        emitters.push(
          ctx.particles.emit({ shape: { kind: "sphere", at: pt, radius: 0.3 }, texture: "glow", rate: 26, lifetime: [0.25, 0.45], size: [0.8, 0.4], opacity: [0.7, 0.5, 0], color: [FOAM, SEA, DEEP], speed: [0, 0.3], follow }),
          ctx.particles.emit({ shape: { kind: "point", at: pt }, texture: "droplet", rate: 22, direction: new THREE.Vector3(0, 1, 0).addScaledVector(inward, 0.8), spread: 0.6, speed: [1, 3], gravity: 6, lifetime: [0.3, 0.6], size: [0.13, 0.06], color: [FOAM, SEA], follow }),
          ctx.particles.emit({ shape: { kind: "point", at: pt }, texture: "smoke", blend: "normal", rate: 6, direction: inward, spread: 0.3, speed: [0.3, 1], rise: 0.4, lifetime: [0.3, 0.6], size: [0.25, 0.55], opacity: [0.5, 0.3, 0], color: [FOAM, "#bae6fd"], follow }),
          ctx.particles.emit({ shape: { kind: "point", at: pt }, texture: i % 2 ? "speck" : "chip", blend: i % 2 ? "add" : "normal", rate: 9, direction: inward, spread: 0.5, speed: [0.5, 1.6], gravity: 3, lifetime: [0.3, 0.6], size: [0.1, 0.05], color: [SAND, "#a8915f"], spin: [-4, 4], follow: low }),
          ctx.particles.emit({ shape: { kind: "point", at: pt }, texture: "leaf", blend: "normal", rate: i % 3 === 0 ? 5 : 0, direction: inward, spread: 0.6, speed: [0.4, 1.2], gravity: 2, lifetime: [0.4, 0.7], size: [0.2, 0.14], color: ["#3f7d4a", "#1f4d2e"], spin: [-5, 5], follow }),
        );
      }
      // The converging bands of water on the ground, one shrinking ring after another.
      let bandAt = 0;
      ctx.every((_dt, age) => {
        const t = Math.min(age / RUSH, 1);
        radius = R - (R - 0.5) * (t * t * (3 - 2 * t));
        place();
        if (age >= bandAt) {
          bandAt += 0.14;
          ctx.particles.emit({ shape: { kind: "point", at: from.clone().setY(from.y + 0.07) }, texture: "ring", flat: true, burst: 1, lifetime: 0.35, size: [radius * 2.2, radius * 1.2], opacity: [0.8, 0.5, 0], color: [FOAM, SEA], speed: 0 });
        }
        if (t >= 1) {
          running = false;
          for (const e of emitters) e.stop();
          return false;
        }
      });
    });

    // 3. Everyone in the area is struck together as the water reaches them; foam and drag marks trail toward the Warden.
    ctx.after(WELL + RUSH * 0.55, () => {
      ctx.strikeAll();
      ctx.sound("hit", from);
      for (const target of ctx.targets) {
        const chest = target.follow() ?? target.ground.clone().setY(target.ground.y + 0.8);
        const toward = from.clone().sub(target.ground).setY(0);
        const dist = toward.length();
        if (dist > 0.05) toward.divideScalar(dist);
        ctx.particles.emit({ shape: { kind: "sphere", at: chest, radius: 0.3 }, texture: "droplet", burst: 18, speed: [1.5, 3.5], gravity: 6, lifetime: [0.3, 0.6], size: [0.16, 0.05], color: [FOAM, SEA], spread: Math.PI });
        ctx.particles.emit({ shape: { kind: "line", from: target.ground.clone().setY(target.ground.y + 0.1), to: target.ground.clone().addScaledVector(toward, Math.min(dist, 1.8)).setY(target.ground.y + 0.1) }, texture: "streak", burst: 8, direction: toward, spread: 0.25, speed: [1, 2.5], lifetime: [0.3, 0.5], size: [0.08, 0.5], angle: Math.atan2(toward.x, toward.z), color: [FOAM, SAND] });
        ctx.particles.emit({ shape: { kind: "line", from: target.ground.clone().setY(target.ground.y + 0.1), to: target.ground.clone().addScaledVector(toward, Math.min(dist, 1.8)).setY(target.ground.y + 0.1) }, texture: "smoke", blend: "normal", burst: 6, direction: toward, speed: [0.3, 1], lifetime: [0.4, 0.7], size: [0.25, 0.5], opacity: [0.6, 0.3, 0], color: [FOAM, "#bae6fd"] });
        ctx.fx.ring(target.ground, 1.1, SEA, 0.4);
      }
    });

    // 4. The water pools and settles round the Warden, ripples spreading back out.
    ctx.after(WELL + RUSH, () => {
      ctx.sound("settle", from);
      ctx.particles.emit({ shape: { kind: "disc", at: from.clone().setY(from.y + 0.1), radius: 1 }, texture: "droplet", burst: 30, direction: new THREE.Vector3(0, 1, 0), spread: 0.6, speed: [1.5, 3.5], gravity: 7, lifetime: [0.4, 0.8], size: [0.15, 0.06], color: [FOAM, SEA] });
      ctx.particles.emit({ shape: { kind: "disc", at: from.clone().setY(from.y + 0.1), radius: 0.8 }, texture: "smoke", blend: "normal", burst: 8, outward: [0.5, 1.5], rise: 0.3, lifetime: [0.4, 0.8], size: [0.3, 0.7], opacity: [0.6, 0.3, 0], color: [FOAM, "#bae6fd"] });
      for (let i = 0; i < 3; i++) {
        ctx.after(i * 0.18, () => {
          ctx.particles.emit({ shape: { kind: "point", at: from.clone().setY(from.y + 0.07) }, texture: "ring", flat: true, burst: 1, lifetime: 0.7, size: [0.6, R * 1.1], opacity: [0.8, 0.4, 0], color: [FOAM, SEA], speed: 0 });
        });
      }
      ctx.fx.ring(from, 1.8, SEA, 0.5);
    });
  },
});

export const sounds = defineSounds({
  attack: {
    length: 0.5,
    render: (k) => {
      k.noise(0, { filter: "lowpass", freq: 300, freqTo: 900, attack: 0.25, decay: 0.25, gain: 0.3 });
    },
  },
  impact: {
    length: 0.5,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 1100 * k.wobble(0.2), q: 0.7, decay: 0.3, gain: 0.35 });
      k.tone(0, { type: "sine", freq: 150 * k.wobble(0.05), freqTo: 80, attack: 0.005, decay: 0.3, gain: 0.2 });
    },
  },
  miss: {
    length: 0.5,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 800, q: 0.6, decay: 0.3, gain: 0.2 });
    },
  },
  cues: {
    // A low swelling rush building at the edges.
    swell: {
      length: 0.6,
      render: (k) => {
        k.noise(0, { filter: "lowpass", freq: 200, freqTo: 700, attack: 0.35, decay: 0.25, gain: 0.3 });
        k.tone(0, { type: "sine", freq: 70, freqTo: 95, attack: 0.3, decay: 0.3, gain: 0.15 });
      },
    },
    // The big sucking draw-back roar as it pulls in.
    draw: {
      length: 1,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 500, freqTo: 2200, q: 0.8, attack: 0.15, decay: 0.8, gain: 0.4 });
        k.noise(0, { filter: "lowpass", freq: 300, freqTo: 120, attack: 0.1, decay: 0.85, gain: 0.35 });
        k.tone(0, { type: "sawtooth", freq: 120, freqTo: 55, attack: 0.1, decay: 0.8, gain: 0.1, cut: 400 });
      },
    },
    hit: {
      length: 0.5,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 1500, q: 0.5, decay: 0.25, gain: 0.35 });
        k.noise(0.05, { filter: "highpass", freq: 3500, decay: 0.2, gain: 0.15 });
      },
      play: { cooldown: 0.05 },
    },
    // Splashes and a settling slosh with gentle ripples.
    settle: {
      length: 1.1,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 1800, q: 0.7, decay: 0.18, gain: 0.3 });
        k.noise(0.12, { filter: "lowpass", freq: 600, freqTo: 300, attack: 0.05, decay: 0.5, gain: 0.25 });
        for (const [at, f] of [[0.25, 520], [0.5, 440], [0.78, 380]] as const) k.tone(at, { type: "sine", freq: f * k.wobble(0.03), freqTo: f * 0.8, attack: 0.02, decay: 0.2, gain: 0.07 });
      },
    },
  },
});
