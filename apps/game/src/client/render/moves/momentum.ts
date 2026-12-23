// Momentum (Warden): a heavy leap that builds a shield as it goes. The Warden crouches and launches in a burst of
// dust and pebbles kicked back from the take-off hex; sandstone dust and chips stream behind in the air, and for each
// hex crossed a low-poly stone plate (pale-blue rim glow) flies up from the ground below and snaps into an orbit
// round the Warden, so the plates grow with the distance. On landing a ground-slam shockwave with a dust ring and
// cracks rolls out, the plates clamp onto the Warden in a bright pale-blue flash and a ward shimmer settles round them.
//
// The figure's own leap is played by the view (WorldRenderer.leapUnit) from the same events, so this move begins at
// once ("none") and times its landing to the leap's own air time (WorldRenderer LEAP), as Lead the Charge does.
import * as THREE from "three";
import { defineSounds, type MoveCue } from "../../audio/moveSounds";
import { defineMove } from "./types";

const SAND = "#c9b48a";
const SAND_DARK = "#7d6a46";
const WARD = "#93c5fd";
const WARD_PALE = "#e0f0ff";

const MAX_PLATES = 4;
const FLY_IN = 0.2; // seconds a plate takes to fly in from the ground
const CLAMP = 0.22; // seconds the plates take to clamp on after landing
const SHIMMER = 0.7; // seconds the ward shimmer lasts after landing

export const move = defineMove({
  gesture: "none",
  strikes: "manual",
  lasts: 2,
  play(ctx) {
    const from = ctx.caster.ground.clone();
    const to = (ctx.aimedGround ?? ctx.areaCentre).clone();
    const hex = ctx.hexPoint({ q: 0, r: 0 }).distanceTo(ctx.hexPoint({ q: 1, r: 0 })) || 1;
    const far = from.distanceTo(to);
    const hexes = Math.max(1, Math.min(MAX_PLATES, Math.round(far / hex)));
    const AIR = Math.min(0.56, 0.3 + 0.045 * far); // as the leap itself (WorldRenderer LEAP)
    const CROUCH = 0.12;
    const LAND = CROUCH + AIR;
    const up = new THREE.Vector3(0, 1, 0);
    const toward = to.clone().sub(from).setY(0);
    if (toward.lengthSq() < 0.01) toward.set(1, 0, 0);
    toward.normalize();
    const back = toward.clone().negate();
    const lift = (p: THREE.Vector3, y: number) => p.clone().add(new THREE.Vector3(0, y, 0));

    // ---- Take-off: the Warden crouches, then launches; dust and pebbles are kicked back off the hex.
    ctx.sound("launch", from);
    ctx.particles.emit({ shape: { kind: "disc", at: from.clone(), radius: 0.5 }, texture: "smoke", blend: "normal", burst: 16, delay: CROUCH * 0.6, outward: [0.4, 1.4], speed: [0.5, 2.2], direction: back.clone().add(up.clone().multiplyScalar(0.5)).normalize(), spread: 0.7, drag: 1.2, rise: 0.4, lifetime: [0.5, 0.9], size: [0.3, 0.9], color: [SAND, SAND_DARK], opacity: [0.75, 0] });
    ctx.particles.emit({ shape: { kind: "disc", at: from.clone(), radius: 0.4 }, texture: "chip", blend: "normal", burst: 12, delay: CROUCH * 0.6, speed: [2, 5], direction: back.clone().add(up.clone().multiplyScalar(0.8)).normalize(), spread: 0.6, gravity: 12, lifetime: [0.4, 0.8], size: [0.12, 0.08], color: [SAND, "#a8946a"], spin: [-9, 9] });
    ctx.particles.emit({ shape: { kind: "ring", at: from.clone(), radius: 0.3, width: 0.1 }, texture: "ring", burst: 1, delay: CROUCH * 0.6, lifetime: [0.4, 0.45], size: [0.3, hex * 1.8], color: [SAND, SAND_DARK], opacity: [0.7, 0], flat: true });

    // ---- In the air: sandstone dust and stone chips stream behind the Warden.
    const body = () => ctx.caster.feet()?.add(new THREE.Vector3(0, 0.8, 0)) ?? null;
    ctx.particles.emit({ shape: { kind: "point", at: lift(from, 0.8) }, texture: "smoke", blend: "normal", burst: 0, rate: 40, delay: CROUCH, duration: AIR, speed: [0, 0.6], spread: 0.6, drag: 1, lifetime: [0.35, 0.6], size: [0.25, 0.6], color: [SAND, SAND_DARK], opacity: [0.6, 0], follow: body });
    ctx.particles.emit({ shape: { kind: "point", at: lift(from, 0.8) }, texture: "chip", blend: "normal", burst: 0, rate: 34, delay: CROUCH, duration: AIR, speed: [0.3, 1.4], direction: back.clone(), spread: 0.9, gravity: 6, lifetime: [0.3, 0.6], size: [0.1, 0.06], color: [SAND, "#a8946a"], spin: [-9, 9], follow: body });

    // ---- The plates: low-poly slabs with a pale-blue rim, one for each hex crossed.
    const slabGeo = new THREE.BoxGeometry(0.34, 0.46, 0.1);
    const slabMat = new THREE.MeshBasicMaterial({ color: SAND });
    const rimGeo = new THREE.BoxGeometry(0.4, 0.52, 0.15);
    const rimMat = new THREE.MeshBasicMaterial({ color: WARD, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide });
    interface Plate { group: THREE.Group; start: THREE.Vector3; born: number; slot: number; snapped: boolean; spin: number }
    const plates: Plate[] = [];
    for (let i = 0; i < hexes; i++) {
      const group = new THREE.Group();
      group.add(new THREE.Mesh(slabGeo, slabMat), new THREE.Mesh(rimGeo, rimMat));
      group.visible = false;
      ctx.add(group);
      // Born where the Warden is as that hex is crossed, from the ground below.
      const t = (i + 1) / (hexes + 1);
      const born = CROUCH + AIR * t;
      const start = from.clone().lerp(to, t);
      plates.push({ group, start, born, slot: i, snapped: false, spin: (Math.random() - 0.5) * 6 });
      ctx.after(born, () => {
        ctx.particles.emit({ shape: { kind: "disc", at: start.clone(), radius: 0.3 }, texture: "chip", blend: "normal", burst: 6, speed: [1, 3], direction: up, spread: 0.6, gravity: 10, lifetime: [0.3, 0.5], size: [0.1, 0.06], color: [SAND, "#a8946a"] });
      });
      ctx.after(born + FLY_IN, () => {
        ctx.sound(`clack${Math.min(i, 3)}`, ctx.caster.feet() ?? from);
        const at = ctx.caster.feet();
        if (at) ctx.particles.emit({ shape: { kind: "sphere", at: lift(at, 1), radius: 0.3 }, texture: "sparkle", burst: 5, speed: [0.3, 1], lifetime: [0.2, 0.4], size: [0.14, 0.02], color: [WARD_PALE, WARD] });
      });
    }
    const orbit = (p: Plate, age: number, radius: number, out: THREE.Vector3) => {
      const a = age * 5 + (p.slot / hexes) * Math.PI * 2;
      const f = ctx.caster.feet() ?? to;
      return out.set(f.x + Math.cos(a) * radius, f.y + 0.85 + Math.sin(age * 3 + p.slot) * 0.08, f.z + Math.sin(a) * radius);
    };

    // ---- Landing: ground slam, dust ring, cracks; the plates clamp on in a pale-blue flash, then a ward shimmer.
    let landedAt = -1;
    ctx.after(LAND, () => {
      landedAt = LAND;
      ctx.sound("slam", to);
      ctx.strikeAll();
      ctx.fx.flash(lift(to, 0.8), WARD_PALE, 2.4);
      ctx.fx.ring(to, hex * 2.2, SAND, 0.5);
      ctx.fx.ring(to, hex * 1.2, WARD, 0.4);
      ctx.particles.emit({ shape: { kind: "ring", at: to.clone(), radius: 0.3, width: 0.15 }, texture: "ring", burst: 2, lifetime: [0.5, 0.6], size: [0.5, hex * 4], color: [SAND, SAND_DARK], opacity: [0.9, 0], flat: true });
      ctx.particles.emit({ shape: { kind: "ring", at: to.clone(), radius: 0.4, width: 0.3 }, texture: "smoke", blend: "normal", burst: 24, outward: [hex * 1.4, hex * 2.8], rise: 0.4, drag: 1, lifetime: [0.6, 1], size: [0.35, 0.9], color: [SAND, SAND_DARK], opacity: [0.7, 0] });
      // Cracks: thin dark streaks lying on the ground, running out from the landing.
      ctx.particles.emit({ shape: { kind: "disc", at: to.clone(), radius: 0.3 }, texture: "streak", blend: "normal", burst: 9, outward: [hex * 0.4, hex * 0.9], speed: [0, 0.1], lifetime: [0.9, 1.3], size: [hex * 0.9, hex * 0.07], color: ["#3a2f1c", "#3a2f1c"], opacity: [0.9, 0.9, 0], flat: true, spin: [0, 0] });
      ctx.particles.emit({ shape: { kind: "disc", at: to.clone(), radius: 0.5 }, texture: "chip", blend: "normal", burst: 16, outward: [1, 3.5], speed: [2, 5.5], direction: up, spread: 0.7, gravity: 12, lifetime: [0.5, 0.9], size: [0.15, 0.1], color: [SAND, SAND_DARK], spin: [-8, 8] });
      ctx.after(CLAMP, () => {
        const f = ctx.caster.feet() ?? to;
        ctx.sound("hum", f);
        ctx.fx.flash(lift(f, 0.9), WARD_PALE, 2.2);
        ctx.fx.ring(f, 0.9, WARD, 0.4);
        const bodyShape = { kind: "body" as const, feet: f.clone(), height: 1.6, radius: 0.45 };
        ctx.particles.emit({ shape: bodyShape, texture: "glow", burst: 14, speed: [0, 0.4], lifetime: [0.5, 0.8], size: [0.5, 0.2], color: [WARD_PALE, WARD], opacity: [0.8, 0], follow: ctx.caster.feet });
        ctx.particles.emit({ shape: bodyShape, texture: "sparkle", burst: 0, rate: 30, duration: SHIMMER - 0.2, rise: 0.6, lifetime: [0.4, 0.8], size: [0.14, 0.03], color: [WARD_PALE, WARD], follow: ctx.caster.feet });
      });
    });

    const tmp = new THREE.Vector3();
    ctx.every((_dt, age) => {
      for (const p of plates) {
        if (age < p.born) continue;
        p.group.visible = true;
        const sinceLand = landedAt < 0 ? -1 : age - landedAt;
        if (sinceLand >= CLAMP + 0.25) {
          // Settled: the plates fade into the shimmer by shrinking away.
          const k = Math.max(0, 1 - (sinceLand - CLAMP - 0.25) / (SHIMMER - CLAMP - 0.15));
          orbit(p, age, 0.45, tmp);
          p.group.position.copy(tmp);
          p.group.scale.setScalar(k);
        } else if (sinceLand >= 0) {
          // Clamping on: the orbit draws in tight to the body.
          const c = Math.min(1, sinceLand / CLAMP);
          orbit(p, age, 0.75 - 0.3 * c, tmp);
          p.group.position.copy(tmp);
          p.group.scale.setScalar(1 + 0.3 * (1 - c));
        } else {
          const s = Math.min(1, (age - p.born) / FLY_IN);
          orbit(p, age, 0.75, tmp);
          const ease = 1 - (1 - s) * (1 - s);
          p.group.position.copy(p.start).lerp(tmp, ease);
          p.group.scale.setScalar(0.4 + 0.6 * ease);
        }
        p.group.rotation.set(0, -((age * 5 + (p.slot / hexes) * Math.PI * 2)) + Math.PI / 2, 0);
        p.group.rotateZ(age * p.spin * (age < p.born + FLY_IN ? 1 : 0.1));
        rimMat.opacity = sinceLand >= 0 && sinceLand < CLAMP + 0.2 ? 1 : 0.6;
      }
      return age < LAND + SHIMMER + 0.1;
    });
    return () => {
      for (const p of plates) ctx.remove(p.group);
      slabGeo.dispose();
      slabMat.dispose();
      rimGeo.dispose();
      rimMat.dispose();
    };
  },
});

// A stony clack for plate number `n`, each a little higher than the last.
const clack = (n: number): MoveCue => ({
  length: 0.3,
  render: (k) => {
    const f = 900 * Math.pow(1.19, n);
    k.noise(0, { filter: "bandpass", freq: f * 1.6 * k.wobble(0.04), q: 3, attack: 0.001, decay: 0.07, gain: 0.35 });
    k.tone(0, { type: "square", freq: f * k.wobble(0.02), decay: 0.05, gain: 0.07, cut: 3000 });
    k.tone(0.01, { type: "triangle", freq: f * 0.5, freqTo: f * 0.35, decay: 0.12, gain: 0.12 });
  },
});

export const sounds = defineSounds({
  attack: {
    length: 0.3,
    render: (k) => {
      k.tone(0, { type: "sawtooth", freq: 110 * k.wobble(0.05), freqTo: 80, attack: 0.02, decay: 0.2, gain: 0.1, cut: 600 });
    },
  },
  impact: {
    length: 0.5,
    render: (k) => {
      k.tone(0, { type: "sine", freq: 130 * k.wobble(0.05), freqTo: 45, attack: 0.003, decay: 0.3, gain: 0.4 });
      k.noise(0, { filter: "lowpass", freq: 1400, freqTo: 250, attack: 0.003, decay: 0.25, gain: 0.3 });
    },
  },
  cues: {
    // A grunting heavy launch: a low growl, a rush of air and a scatter of gravel.
    launch: {
      length: 0.8,
      render: (k) => {
        k.tone(0, { type: "sawtooth", freq: 120 * k.wobble(0.05), freqTo: 70, attack: 0.03, decay: 0.22, gain: 0.16, cut: 700 });
        k.noise(0.08, { filter: "bandpass", freq: 400, freqTo: 2400, q: 0.9, attack: 0.15, decay: 0.3, gain: 0.3 });
        for (let i = 0; i < 7; i++) k.noise(0.05 + k.rnd() * 0.3, { filter: "bandpass", freq: 2200 + k.rnd() * 2500, q: 4, attack: 0.001, decay: 0.03, gain: 0.1 });
      },
    },
    clack0: clack(0),
    clack1: clack(1),
    clack2: clack(2),
    clack3: clack(3),
    // The landing slam: a deep thud, a rumble and crumbling stone.
    slam: {
      length: 1,
      render: (k) => {
        k.tone(0, { type: "sine", freq: 110, freqTo: 30, attack: 0.004, decay: 0.7, gain: 0.5 });
        k.noise(0, { filter: "lowpass", freq: 1000, freqTo: 120, attack: 0.004, decay: 0.55, gain: 0.35 });
        for (let i = 0; i < 5; i++) k.noise(0.06 + k.rnd() * 0.3, { filter: "bandpass", freq: 1500 + k.rnd() * 1500, q: 3, attack: 0.001, decay: 0.05, gain: 0.07 });
      },
    },
    // A resonant shield hum as the plates lock.
    hum: {
      length: 1,
      render: (k) => {
        k.tone(0, { type: "sine", freq: 220 * k.wobble(0.01), freqTo: 246, attack: 0.04, decay: 0.8, gain: 0.14 });
        k.tone(0, { type: "triangle", freq: 440 * k.wobble(0.01), freqTo: 493, attack: 0.04, decay: 0.7, gain: 0.07 });
        k.tone(0, { type: "sine", freq: 1320, decay: 0.5, attack: 0.02, gain: 0.04 });
      },
    },
  },
});
