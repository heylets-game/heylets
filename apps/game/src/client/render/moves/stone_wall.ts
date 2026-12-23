// Stone Wall (Warden): the Warden slams the ground and a crack races through the earth, from them to the first picked
// hex and on from hex to hex in the order they were laid, glowing faintly at its seams. At each hex in a quick rolling
// sequence (0.15 s apart) the ground heaves and splits, rubble and clods burst up and a rough slab of stone grinds up
// out of it, shedding pebbles, dust rolling out along its base, so by the end dust and rubble run the length of the
// wall. A heavy settling thud shakes a dust ring out from the whole wall. The slabs are a touch smaller than the lasting
// wall the view draws on the same hexes (TacticsLayer `stones`), so they rise inside it; in a fight the slabs hand
// over to that wall on the thud (`handsOver`). About 1.6 s.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const SAND = "#c9b48a";
const DARK = "#7a6a4f";
const UP = new THREE.Vector3(0, 1, 0);

const CRACK = 0.15; // the crack takes this long over each stretch
const START = 0.2; // the slam, then the crack sets off
const RISE = 0.3; // a slab climbs this long
const HEIGHT = 0.9; // a little under the lasting wall's height, so it stays inside it

export const move = defineMove({
  gesture: "burst",
  magic: false,
  strikes: "manual",
  lasts: 2,
  handsOver: true,
  play(ctx) {
    const spots = (ctx.pickedGround.length ? ctx.pickedGround : [ctx.areaCentre]).map((g) => g.clone());
    const n = spots.length;
    const lift = (v: THREE.Vector3, y: number) => v.clone().add(new THREE.Vector3(0, y, 0));
    const ground = ctx.caster.ground.clone();
    const arrive = (i: number) => START + CRACK * (i + 1); // when the crack reaches hex i

    ctx.sound("rumble", ground);
    ctx.after(START, () => {
      ctx.fx.ring(ground, 1.3, DARK, 0.4);
      ctx.particles.emit({ shape: { kind: "ring", at: ground, radius: 0.4, width: 0.2 }, texture: "smoke", blend: "normal", burst: 12, outward: [1.5, 3], lifetime: [0.4, 0.7], size: [0.3, 0.7], color: [SAND, DARK], opacity: [0.5, 0] });
      ctx.particles.emit({ shape: { kind: "disc", at: lift(ground, 0.05), radius: 0.5 }, texture: "chip", blend: "normal", burst: 8, direction: UP, spread: 0.6, speed: [1.5, 3], gravity: 9, lifetime: [0.4, 0.6], size: [0.09, 0.05], color: [SAND, DARK] });
    });

    // The crack: from the Warden to the first hex, then hex to hex, a dark seam with a faint glow.
    let from = ground;
    spots.forEach((to, i) => {
      const a = from.clone();
      const b = to.clone();
      const delay = START + CRACK * i;
      ctx.particles.emit({ shape: { kind: "line", from: lift(a, 0.04), to: lift(b, 0.04) }, texture: "speck", blend: "normal", burst: 0, rate: 150, delay, duration: CRACK, flat: true, lifetime: [0.7, 1], speed: 0, size: [0.13, 0.1], color: [DARK, "#4a402e"], opacity: [1, 0.9, 0] });
      ctx.particles.emit({ shape: { kind: "line", from: lift(a, 0.06), to: lift(b, 0.06) }, texture: "glow", burst: 0, rate: 60, delay, duration: CRACK, flat: true, lifetime: [0.3, 0.5], speed: 0, size: [0.3, 0.2], color: [SAND, "#ffe9b8"], opacity: [0.35, 0] });
      from = to;
    });

    // Each slab: heaves, splits, grinds up; rubble and dust.
    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.translate(0, 0.5, 0);
    const mat = new THREE.MeshLambertMaterial({ color: new THREE.Color(SAND).offsetHSL(0, -0.1, -0.06), flatShading: true });
    const slabs = spots.map((g, i) => {
      const next = spots[i + 1] ?? spots[i - 1] ?? g.clone().add(UP);
      const dx = next.x - g.x;
      const dz = next.z - g.z;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(g);
      mesh.rotation.y = Math.atan2(-dz, dx) + (Math.random() - 0.5) * 0.08;
      mesh.scale.set(1.2, 0.01, 0.4);
      mesh.visible = false;
      ctx.add(mesh);
      return { mesh, g, born: arrive(i) };
    });
    spots.forEach((g, i) => {
      ctx.after(arrive(i), () => {
        ctx.sound("grind", g);
        ctx.fx.ring(g, 0.9, DARK, 0.3);
        ctx.particles.emit({ shape: { kind: "disc", at: lift(g, 0.05), radius: 0.55 }, texture: "chip", blend: "normal", burst: 14, direction: UP, spread: 0.7, speed: [2, 4.5], gravity: 10, lifetime: [0.4, 0.8], size: [0.12, 0.05], color: [SAND, DARK, "#5a4d37"], spin: [-8, 8] });
        ctx.particles.emit({ shape: { kind: "disc", at: lift(g, 0.1), radius: 0.5 }, texture: "smoke", blend: "normal", burst: 8, direction: UP, spread: 0.8, speed: [0.5, 1.6], outward: [0.3, 1.4], lifetime: [0.6, 1], size: [0.35, 0.9], color: [DARK, SAND], opacity: [0.55, 0.3, 0] });
        // Pebbles shed from the slab as it climbs, and dust rolling out along its base.
        ctx.particles.emit({ shape: { kind: "disc", at: lift(g, 0.7), radius: 0.4 }, texture: "chip", blend: "normal", burst: 0, rate: 30, duration: RISE + 0.2, gravity: 8, speed: [0, 0.6], lifetime: [0.3, 0.5], size: [0.06, 0.04], color: [SAND, DARK] });
        ctx.particles.emit({ shape: { kind: "ring", at: lift(g, 0.1), radius: 0.6, width: 0.3 }, texture: "smoke", blend: "normal", burst: 0, rate: 22, duration: 0.7, outward: [0.4, 1.2], rise: 0.3, lifetime: [0.7, 1.1], size: [0.4, 0.9], color: [SAND, DARK], opacity: [0.35, 0.3, 0] });
        const next = spots[i + 1];
        if (next) {
          ctx.particles.emit({ shape: { kind: "line", from: lift(g, 0.1), to: lift(next, 0.1) }, texture: "smoke", blend: "normal", burst: 0, rate: 16, duration: CRACK, lifetime: [0.7, 1], speed: [0, 0.4], rise: 0.4, size: [0.35, 0.8], color: [SAND, DARK], opacity: [0.35, 0] });
        }
        ctx.sound("crumble", g, { gainDb: -6 });
      });
    });

    // The settling thud once the last slab is up.
    const THUD = arrive(n - 1) + RISE;
    // In a fight the lasting wall takes over from the slabs on the thud; elsewhere (the dev toolbox) they stand a moment longer.
    const stands = ctx.leaves ? Infinity : THUD + 0.35;
    ctx.after(THUD, () => {
      if (ctx.leaves) ctx.handOver(() => slabs.forEach((s) => ctx.remove(s.mesh)));
      ctx.sound("boom", ctx.areaCentre);
      ctx.strikeAll();
      const R = ctx.areaRadius + 0.6;
      ctx.fx.ring(ctx.areaCentre, R + 0.8, SAND, 0.5);
      ctx.particles.emit({ shape: { kind: "hexes", centres: spots, size: 1.2 }, texture: "smoke", blend: "normal", burst: 4, outward: [1, 2.6], rise: 0.3, lifetime: [0.7, 1.2], size: [0.5, 1.2], color: [SAND, DARK], opacity: [0.5, 0.3, 0] });
      ctx.particles.emit({ shape: { kind: "hexes", centres: spots, size: 1.2 }, texture: "chip", blend: "normal", burst: 5, direction: UP, spread: 0.8, speed: [1, 3], gravity: 9, lifetime: [0.4, 0.7], size: [0.08, 0.05], color: [SAND, DARK] });
      ctx.particles.emit({ shape: { kind: "ring", at: lift(ctx.areaCentre, 0.1), radius: R, width: 0.4 }, texture: "smoke", blend: "normal", burst: 16, outward: [1.2, 2.6], lifetime: [0.7, 1.1], size: [0.5, 1], color: [SAND, DARK], opacity: [0.4, 0] });
      ctx.fx.flash(lift(ctx.areaCentre, 0.6), "#e8d9b0", 0.8);
    });

    ctx.every((_dt, age) => {
      for (const s of slabs) {
        const t = Math.max(0, Math.min(1, (age - s.born) / RISE));
        s.mesh.visible = t > 0 && age < stands;
        const e = 1 - (1 - t) * (1 - t);
        s.mesh.scale.y = Math.max(0.01, HEIGHT * e);
        // A slab shudders as it grinds up, and settles dead still.
        s.mesh.position.x = s.g.x + (t > 0 && t < 1 ? (Math.random() - 0.5) * 0.03 : 0);
      }
      return age < THUD + 0.4;
    });
    return () => {
      for (const s of slabs) ctx.remove(s.mesh);
      geo.dispose();
      mat.dispose();
    };
  },
});

export const sounds = defineSounds({
  attack: {
    // The slam of a fist on the ground.
    length: 0.5,
    render: (k) => {
      k.tone(0, { type: "sine", freq: 110, freqTo: 45, decay: 0.3, gain: 0.45 });
      k.noise(0, { filter: "lowpass", freq: 900, freqTo: 200, decay: 0.3, gain: 0.35 });
    },
  },
  impact: {
    length: 0.4,
    render: (k) => {
      k.noise(0, { filter: "lowpass", freq: 700 * k.wobble(0.15), freqTo: 150, decay: 0.3, gain: 0.4 });
      k.tone(0, { type: "sine", freq: 90, freqTo: 40, decay: 0.3, gain: 0.35 });
    },
  },
  cues: {
    // A deep earthquake rumble building under the crack.
    rumble: {
      length: 1.2,
      render: (k) => {
        k.noise(0, { filter: "lowpass", freq: 120, freqTo: 260, attack: 0.5, decay: 0.7, gain: 0.55 });
        k.tone(0, { type: "sawtooth", freq: 38, freqTo: 55, attack: 0.5, decay: 0.7, gain: 0.14, cut: 160 });
        for (let i = 0; i < 6; i++) k.noise(0.1 * i + k.rnd() * 0.05, { filter: "bandpass", freq: 300 + k.rnd() * 400, q: 1, decay: 0.08, gain: 0.08 });
      },
    },
    // Stone scraping upward out of the ground.
    grind: {
      length: 0.5,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 250 * k.wobble(0.2), freqTo: 700, q: 3, attack: 0.04, decay: 0.3, gain: 0.3 });
        k.noise(0, { filter: "bandpass", freq: 1100, freqTo: 500, q: 6, attack: 0.05, decay: 0.28, gain: 0.1 });
        k.tone(0, { type: "sawtooth", freq: 70 * k.wobble(0.1), freqTo: 110, attack: 0.05, decay: 0.28, gain: 0.08, cut: 300 });
      },
    },
    // Rubble and pebbles tumbling.
    crumble: {
      length: 0.6,
      render: (k) => {
        for (let i = 0; i < 9; i++) k.noise(0.03 * i + k.rnd() * 0.08, { filter: "bandpass", freq: 1200 + k.rnd() * 2600, q: 2, decay: 0.03 + k.rnd() * 0.04, gain: 0.06 + k.rnd() * 0.07 });
        k.noise(0.05, { filter: "lowpass", freq: 500, decay: 0.2, gain: 0.12 });
      },
    },
    // The heavy settling thud.
    boom: {
      length: 1,
      render: (k) => {
        k.tone(0, { type: "sine", freq: 80, freqTo: 28, attack: 0.005, decay: 0.7, gain: 0.7 });
        k.noise(0, { filter: "lowpass", freq: 600, freqTo: 100, attack: 0.005, decay: 0.55, gain: 0.55 });
        for (let i = 0; i < 6; i++) k.noise(0.12 + 0.05 * i + k.rnd() * 0.05, { filter: "bandpass", freq: 1500 + k.rnd() * 2000, q: 2, decay: 0.05, gain: 0.05 });
      },
    },
  },
});
