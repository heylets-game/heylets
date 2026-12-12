// Summon Sea Monster (Warlock): the Warlock raises a hand wreathed in sickly green-violet light. Under every hex the
// monster will fill the ground turns to churning dark water (a pool of deep teal-black with a green glow from below,
// spread over the whole footprint), bubbles boil up, a few tentacle tips break the surface, curl and slip back, then
// the surface heaves and erupts in a column of spray and ink-dark murk as the monster surges up; water cascades off it
// and splashes down over the footprint, ripples running outward. The monster's own figure is added by the fight; moves
// cannot see when it appears, so the eruption is timed at ERUPT (a guess, the same way Summon Sea Snake guesses its
// burst) so the figure seems to rise out of it. About 2 s.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const GREEN = "#c3ff5c";
const TEAL = "#0f3b3a";
const VIOLET = "#6d28d9";
const FOAM = "#e4fff0";
const UP = new THREE.Vector3(0, 1, 0);

const ERUPT = 1.1; // the monster surges up (guessed)
const END = ERUPT + 0.9;

export const move = defineMove({
  gesture: "cast",
  magic: true,
  strikes: "manual",
  lasts: 2.4,
  play(ctx) {
    // The monster's whole footprint (the hexes it fills, from the fight's own word of where it landed), not the Warlock's
    // own hex that the spell is cast round; its middle is where the column goes up.
    const hexes = (ctx.summonArea.length > 0 ? ctx.summonArea : ctx.area.length > 0 ? ctx.area : [(ctx.aimedGround ?? ctx.areaCentre)]).map((p) => p.clone());
    const at = hexes.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(hexes.length);
    const lift = (v: THREE.Vector3, y: number) => v.clone().add(new THREE.Vector3(0, y, 0));
    const rad = Math.max(0.9, ...hexes.map((p) => p.distanceTo(at) + 0.6));

    // The raised hand: green-violet light gathering, motes drawn up.
    ctx.sound("drone", ctx.caster.ground);
    ctx.particles.emit({ shape: { kind: "point", at: ctx.caster.hand }, texture: "glow", burst: 0, rate: 30, duration: 0.5, speed: [0.2, 0.8], spread: Math.PI, lifetime: [0.3, 0.5], size: [0.3, 0.05], color: [GREEN, VIOLET], opacity: [0.8, 0] });
    ctx.particles.emit({ shape: { kind: "sphere", at: ctx.caster.hand, radius: 0.5 }, texture: "sparkle", burst: 0, rate: 24, duration: 0.5, outward: [-1.5, -0.5], lifetime: [0.3, 0.4], size: [0.12, 0.03], color: [GREEN, "#d9b8ff"] });

    // The ground turns to churning dark water over the whole footprint, a green glow under it.
    ctx.after(0.15, () => {
      ctx.fx.ring(at, rad + 0.4, VIOLET, 0.9);
      ctx.particles.emit({ shape: { kind: "hexes", centres: hexes, size: 1 }, texture: "smoke", blend: "normal", burst: 0, rate: 14, duration: ERUPT - 0.1, flat: true, speed: 0, swirl: { speed: 1.6, pull: 0 }, lifetime: [0.6, 0.9], size: [0.9, 1.2], color: [TEAL, "#071f22"], opacity: [0, 0.6, 0.6, 0] });
      ctx.particles.emit({ shape: { kind: "hexes", centres: hexes, size: 1 }, texture: "glow", burst: 0, rate: 10, duration: ERUPT - 0.1, flat: true, speed: 0, lifetime: [0.5, 0.8], size: [0.8, 1.1], color: [GREEN, TEAL], opacity: [0, 0.35, 0] });
      ctx.particles.emit({ shape: { kind: "hexes", centres: hexes, size: 0.9 }, texture: "ring", burst: 0, rate: 5, duration: ERUPT - 0.1, flat: true, speed: 0, lifetime: [0.7, 1], size: [0.1, 0.8], color: [GREEN, TEAL], opacity: [0.6, 0] });
    });

    // Bubbles boil up all over it.
    ctx.after(0.35, () => {
      ctx.sound("bubbles", at);
      ctx.particles.emit({ shape: { kind: "hexes", centres: hexes, size: 0.9 }, texture: "bubble", burst: 0, rate: 9, duration: ERUPT - 0.35, rise: 1.2, speed: [0, 0.3], lifetime: [0.4, 0.8], size: [0.1, 0.2], color: [FOAM, GREEN] });
    });

    // A few tentacle tips break the surface, curl, and slip back. Each is a curved tube raised out of a hex.
    const geos: THREE.BufferGeometry[] = [];
    const mats: THREE.Material[] = [];
    const tips: { g: THREE.Group; start: number; life: number; phase: number }[] = [];
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.02, 0.35, 0), new THREE.Vector3(0.12, 0.65, 0), new THREE.Vector3(0.3, 0.8, 0), new THREE.Vector3(0.45, 0.72, 0)]);
    const geo = new THREE.TubeGeometry(curve, 16, 0.07, 6, false);
    geos.push(geo);
    const n = Math.min(4, Math.max(3, hexes.length));
    for (let i = 0; i < n; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: i % 2 ? "#1e6b52" : "#3a2a78", transparent: true, opacity: 0.95 });
      mats.push(mat);
      const g = new THREE.Group();
      const base = hexes[i % hexes.length].clone();
      base.x += (Math.sin(i * 2.1) * 0.25);
      base.z += (Math.cos(i * 1.7) * 0.25);
      g.position.copy(base).setY(base.y + 0.02);
      g.rotation.y = i * 2.4;
      g.scale.set(0.001, 0.001, 0.001);
      g.add(new THREE.Mesh(geo, mat));
      ctx.add(g);
      tips.push({ g, start: 0.45 + i * 0.13, life: 0.55, phase: i * 1.3 });
    }
    ctx.every((dt, age) => {
      for (const t of tips) {
        const k = (age - t.start) / t.life;
        if (k < 0 || k > 1) {
          t.g.visible = k >= 0 && k <= 1;
          continue;
        }
        t.g.visible = true;
        const rise = Math.sin(k * Math.PI);
        t.g.scale.set(1, rise * 0.9 + 0.01, 1);
        t.g.rotation.z = Math.sin(age * 5 + t.phase) * 0.25;
      }
      return age < ERUPT;
    });
    ctx.after(ERUPT, () => {
      for (const t of tips) ctx.remove(t.g);
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    });

    // The surface heaves just before it goes.
    ctx.after(ERUPT - 0.3, () => {
      ctx.sound("heave", at);
      ctx.fx.ring(at, rad + 0.2, GREEN, 0.4);
      ctx.particles.emit({ shape: { kind: "hexes", centres: hexes, size: 0.9 }, texture: "droplet", burst: 3, direction: UP, spread: 0.3, speed: [1, 2.2], gravity: 8, lifetime: [0.3, 0.5], size: [0.1, 0.04], color: [FOAM, TEAL] });
    });

    // The eruption: a column of spray and ink-dark murk, the figure beneath it.
    ctx.after(ERUPT, () => {
      ctx.sound("erupt", at);
      ctx.sound("groan", at, { delay: 0.15 });
      ctx.strikeAll();
      ctx.fx.flash(lift(at, 0.8), GREEN, 1);
      ctx.fx.ring(at, rad + 1.2, FOAM, 0.5);
      ctx.fx.ring(at, rad + 0.5, VIOLET, 0.6);
      ctx.particles.emit({ shape: { kind: "hexes", centres: hexes, size: 0.8 }, texture: "droplet", burst: 22, direction: UP, spread: 0.4, speed: [4, 8], gravity: 11, lifetime: [0.8, 1.3], size: [0.16, 0.05], color: [FOAM, "#7fd6c0", TEAL] });
      ctx.particles.emit({ shape: { kind: "disc", at: lift(at, 0.1), radius: rad * 0.6 }, texture: "smoke", blend: "normal", burst: 26, direction: UP, spread: 0.4, speed: [2, 5], outward: [0, 1], lifetime: [0.7, 1.3], size: [0.6, 1.5], color: ["#0b2a2e", "#1c1240", TEAL], opacity: [0.8, 0] });
      ctx.particles.emit({ shape: { kind: "hexes", centres: hexes, size: 0.8 }, texture: "glow", burst: 3, direction: UP, spread: 0.3, speed: [2, 4], lifetime: [0.4, 0.7], size: [0.7, 0.2], color: [GREEN, VIOLET], opacity: [0.7, 0] });
      ctx.particles.emit({ shape: { kind: "ring", at: lift(at, 0.08), radius: rad, width: 0.3 }, texture: "smoke", blend: "normal", burst: 22, outward: [2, 4], lifetime: [0.5, 0.9], size: [0.4, 0.8], color: [FOAM, TEAL], opacity: [0.45, 0] });
      for (let i = 0; i < 3; i++) ctx.after(0.15 * (i + 1), () => ctx.fx.ring(at, rad + 0.6 + i * 0.8, TEAL, 0.5));
    });

    // Water cascades off it and splashes down over the footprint, the ripples running out.
    ctx.after(ERUPT + 0.35, () => {
      ctx.sound("cascade", at);
      ctx.particles.emit({ shape: { kind: "hexes", centres: hexes, size: 1 }, texture: "droplet", burst: 14, direction: new THREE.Vector3(0, -1, 0), spread: 0.4, speed: [1, 3], gravity: 9, lifetime: [0.4, 0.7], size: [0.12, 0.05], color: [FOAM, TEAL] });
      ctx.particles.emit({ shape: { kind: "hexes", centres: hexes, size: 1 }, texture: "ring", burst: 2, flat: true, speed: 0, lifetime: [0.6, 0.9], size: [0.2, 1.1], color: [FOAM, TEAL], opacity: [0.7, 0] });
      ctx.particles.emit({ shape: { kind: "hexes", centres: hexes, size: 1 }, texture: "glow", burst: 0, rate: 8, duration: 0.5, flat: true, speed: 0, lifetime: [0.5, 0.8], size: [0.8, 1.1], color: [TEAL, GREEN], opacity: [0.3, 0] });
    });

    ctx.after(END, () => ctx.strikeAll());
  },
});

export const sounds = defineSounds({
  attack: {
    // The hand raised: a thin eerie rising whine.
    length: 0.5,
    render: (k) => {
      k.tone(0, { type: "sine", freq: 320, freqTo: 620, attack: 0.25, decay: 0.2, gain: 0.12 });
      k.noise(0, { filter: "bandpass", freq: 1800, freqTo: 3200, q: 3, attack: 0.2, decay: 0.2, gain: 0.08 });
    },
  },
  cues: {
    // A low ominous droning rumble from the deep.
    drone: {
      length: 1.2,
      render: (k) => {
        k.tone(0, { type: "sawtooth", freq: 52, freqTo: 46, attack: 0.5, decay: 0.7, gain: 0.2 });
        k.tone(0, { type: "sine", freq: 78, freqTo: 70, attack: 0.5, decay: 0.7, gain: 0.18 });
        k.noise(0, { filter: "lowpass", freq: 160, freqTo: 100, attack: 0.5, decay: 0.7, gain: 0.25 });
      },
    },
    // Boiling bubbles.
    bubbles: {
      length: 0.8,
      render: (k) => {
        for (let i = 0; i < 14; i++) k.tone(0.05 * i + k.rnd() * 0.04, { type: "sine", freq: 220 + k.rnd() * 300, freqTo: 600 + k.rnd() * 500, decay: 0.06, gain: 0.1 });
        k.noise(0, { filter: "lowpass", freq: 600, freqTo: 1000, attack: 0.3, decay: 0.4, gain: 0.15 });
      },
    },
    // The heaving swell before it goes.
    heave: {
      length: 0.4,
      render: (k) => {
        k.noise(0, { filter: "lowpass", freq: 300, freqTo: 900, attack: 0.25, decay: 0.15, gain: 0.3 });
        k.tone(0, { type: "sine", freq: 60, freqTo: 110, attack: 0.25, decay: 0.15, gain: 0.25 });
      },
    },
    // A huge surging eruption of water.
    erupt: {
      length: 1.2,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 700 * k.wobble(0.1), freqTo: 2400, q: 0.7, attack: 0.08, decay: 0.8, gain: 0.55 });
        k.noise(0, { filter: "lowpass", freq: 400, freqTo: 120, decay: 0.9, gain: 0.5 });
        k.tone(0, { type: "sine", freq: 130, freqTo: 40, decay: 0.7, gain: 0.45 });
      },
    },
    // A deep guttural groan: a low detuned saw with a slow pitch bend.
    groan: {
      length: 1.4,
      render: (k) => {
        k.tone(0, { type: "sawtooth", freq: 70, freqTo: 42, attack: 0.2, decay: 1, gain: 0.22 });
        k.tone(0, { type: "sawtooth", freq: 73.5, freqTo: 44, attack: 0.2, decay: 1, gain: 0.2 });
        k.noise(0.1, { filter: "lowpass", freq: 260, freqTo: 140, attack: 0.2, decay: 0.9, gain: 0.2 });
      },
    },
    // Cascading splashes.
    cascade: {
      length: 1,
      render: (k) => {
        k.noise(0, { filter: "highpass", freq: 2500, freqTo: 1500, attack: 0.05, decay: 0.7, gain: 0.25 });
        for (let i = 0; i < 12; i++) k.noise(0.04 * i + k.rnd() * 0.05, { filter: "bandpass", freq: 1500 + k.rnd() * 2500, q: 1.5, decay: 0.07, gain: 0.1 });
      },
    },
  },
});
