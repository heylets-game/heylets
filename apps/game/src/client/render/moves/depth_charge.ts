// Depth Charge (Warden). Setting it: the Warden heaves a heavy, barnacle-crusted iron mine (horned, chain stub
// trailing) in a short low arc onto the hex. It lands with a thunk, a ring of dust, a bounce or two and a settle,
// chain links rattling, and a small red light blinks on it once; it then hands over to the lasting mine drawn by
// render/TacticsLayer.ts (the same iron ball with its horns and red crown), which sits where this one comes to rest and,
// in a fight, is held out of sight until then (`laysImage`).
//
// Going off (`detonation`, played when a mine is set off by someone shoved or pulled into it): a flash and a ground
// shockwave, a towering geyser of white water over the mine's hex with a column on each of the six hexes round it,
// iron fragments and barnacle chips flung out, smoke, then the spray crashing back down over all seven hexes at once.
// Nothing here strikes one enemy at a time: the hexes are filled together and who saves is shown by the log.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const IRON = "#7d8a96";
const DARK_IRON = "#4f5964";
const RUST = "#6b4a36";
const WATER = "#ffffff";
const SPRAY = "#cfe8ff";
const FLASH = "#ffb347";
const SHELL = "#d9d2bd";
const UP = new THREE.Vector3(0, 1, 0);

const FLIGHT = 0.5;
/** Rest height of the mine's middle over its hex's top: the same as the lasting mine drawn by TacticsLayer. */
const REST = 0.42;

function material(color: string) {
  return new THREE.MeshLambertMaterial({ color, flatShading: true });
}

/** A round iron mine: horns all over it, a belt, barnacle crust, a red light on its crown and a chain stub. */
function buildMine(): { group: THREE.Group; light: THREE.Mesh; chain: THREE.Group } {
  const group = new THREE.Group();
  const iron = material(new THREE.Color(IRON).offsetHSL(0, 0, -0.18).getStyle());
  const band = material(new THREE.Color(IRON).offsetHSL(0, 0, -0.3).getStyle());
  const horn = material(new THREE.Color(IRON).offsetHSL(0, 0, 0.08).getStyle());
  const crust = material(SHELL);
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 1), iron);
  const ink = new THREE.Mesh(body.geometry, new THREE.MeshBasicMaterial({ color: "#0e1013", side: THREE.BackSide }));
  ink.scale.setScalar(1.06);
  body.add(ink, new THREE.Mesh(new THREE.CylinderGeometry(0.355, 0.355, 0.07, 14), band));
  const hornGeo = new THREE.ConeGeometry(0.06, 0.16, 5);
  hornGeo.translate(0, 0.08, 0);
  for (let k = 0; k < 12; k++) {
    const a = ((k % 6) + (k < 6 ? 0 : 0.5)) / 6 * Math.PI * 2;
    const d = new THREE.Vector3(Math.cos(a), k < 6 ? 0.55 : -0.45, Math.sin(a)).normalize();
    const h = new THREE.Mesh(hornGeo, horn);
    h.position.copy(d).multiplyScalar(0.31);
    h.quaternion.setFromUnitVectors(UP, d);
    body.add(h);
  }
  // Barnacles: little pale clusters crusted on the iron between the horns.
  const barn = new THREE.ConeGeometry(0.035, 0.05, 5);
  for (let k = 0; k < 9; k++) {
    const a = k * 2.4;
    const d = new THREE.Vector3(Math.cos(a), Math.sin(k * 1.7) * 0.8, Math.sin(a)).normalize();
    const b = new THREE.Mesh(barn, crust);
    b.position.copy(d).multiplyScalar(0.33);
    b.quaternion.setFromUnitVectors(UP, d);
    body.add(b);
  }
  const light = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: "#5a1a14" }));
  light.position.set(0, 0.35, 0);
  body.add(light);
  // A chain stub: a few links hanging off the underside, each turned across the one above.
  const chain = new THREE.Group();
  const link = new THREE.TorusGeometry(0.05, 0.016, 5, 8);
  for (let k = 0; k < 3; k++) {
    const l = new THREE.Mesh(link, band);
    l.position.set(0, -0.36 - k * 0.075, 0);
    l.rotation.y = k % 2 ? Math.PI / 2 : 0;
    chain.add(l);
  }
  body.add(chain);
  group.add(body);
  return { group, light, chain };
}

function dispose(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mat.dispose();
  });
}

export const move = defineMove({
  gesture: "cast",
  magic: false,
  strikes: "manual",
  lasts: 1.6,
  laysImage: true,
  play(ctx) {
    const from = ctx.caster.hand.clone();
    const to = (ctx.aimedGround ?? ctx.areaCentre).clone();
    const rest = to.clone().setY(to.y + REST);
    const { group, light, chain } = buildMine();
    group.position.copy(from);
    ctx.add(group);
    ctx.sound("heave");
    const lift = Math.max(0.9, from.distanceTo(to) * 0.22);
    let t = 0;
    let landed = 0;
    ctx.every((dt) => {
      if (landed === 0) {
        t += dt / FLIGHT;
        if (t < 1) {
          group.position.copy(ctx.arc(from, rest, lift, t));
          group.rotation.x += dt * 3.5;
          group.rotation.z += dt * 2.2;
          chain.rotation.z = Math.sin(t * 14) * 0.6;
          return true;
        }
        landed = 0.0001;
        group.position.copy(rest);
        group.rotation.set(0, group.rotation.y, 0);
      }
      landed += dt;
      // Two bounces and a settle, the chain swinging itself still.
      const bounce = landed < 0.16 ? Math.sin((landed / 0.16) * Math.PI) * 0.22 : landed < 0.28 ? Math.sin(((landed - 0.16) / 0.12) * Math.PI) * 0.08 : 0;
      group.position.y = rest.y + bounce;
      chain.rotation.z = Math.sin(landed * 30) * 0.5 * Math.exp(-landed * 4);
      // The red light blinks once.
      (light.material as THREE.MeshBasicMaterial).color.set(landed > 0.4 && landed < 0.58 ? "#ff3a2a" : "#5a1a14");
      if (landed < 0.9) return true;
      // Settled: in a fight the lasting mine takes over in this frame; elsewhere this one stays till the move ends.
      if (ctx.imageHeld) {
        group.visible = false;
        ctx.revealImage();
      }
      return false;
    });
    ctx.after(FLIGHT, () => {
      const c = to.clone().setY(to.y + 0.08);
      ctx.sound("thunk");
      ctx.sound("beep", undefined, { delay: 0.4 });
      ctx.fx.ring(c, 1.1, "#b9b2a2", 0.3);
      // Dust thrown out along the ground, and a few bits of grit.
      ctx.particles.emit({ shape: { kind: "disc", at: c, radius: 0.3 }, texture: "smoke", blend: "normal", burst: 12, outward: [1.2, 2.2], drag: 2.2, rise: 0.3, lifetime: [0.4, 0.7], size: [0.3, 0.7], color: ["#b9b2a2", "#8d887c"], opacity: [0.7, 0] });
      ctx.particles.emit({ shape: { kind: "point", at: c }, texture: "chip", blend: "normal", burst: 8, direction: UP, spread: 1.1, speed: [1.5, 3], gravity: 12, lifetime: [0.3, 0.55], size: [0.07, 0.05], color: [SHELL, DARK_IRON], spin: [-8, 8] });
      ctx.fx.flash(c.clone().setY(c.y + 0.1), "#ffffff", 0.5);
    });
    ctx.after(0.4 + FLIGHT, () => ctx.fx.flash(rest.clone().setY(rest.y + 0.38), "#ff3a2a", 0.35));
    return () => dispose(group);
  },
});

/** Going off: see the head of the file. `covered[0]` is the mine's hex, then the six round it. */
export const detonation = defineMove({
  gesture: "none",
  strikes: "manual",
  lasts: 2.2,
  play(ctx) {
    const c = ctx.area[0]!.clone();
    const round = ctx.area.slice(1);
    const all = ctx.area;
    const reach = Math.max(2.6, ctx.areaRadius + 0.9);
    ctx.sound("boom");
    ctx.sound("geyser", undefined, { delay: 0.05 });
    // Flash, shockwave along the ground, and the hex's own ground washed white.
    ctx.fx.flash(c.clone().setY(c.y + 0.5), FLASH, 3.4);
    ctx.fx.flash(c.clone().setY(c.y + 0.5), WATER, 1.8);
    ctx.fx.ring(c.clone().setY(c.y + 0.06), reach, SPRAY, 0.55);
    ctx.fx.ring(c.clone().setY(c.y + 0.06), reach * 0.65, FLASH, 0.35);
    ctx.particles.emit({ shape: { kind: "disc", at: c.clone().setY(c.y + 0.1), radius: 0.3 }, texture: "ring", burst: 3, flat: true, outward: [reach * 1.6, reach * 2.2], drag: 2.4, lifetime: [0.5, 0.7], size: [0.5, 2.4], color: [WATER, SPRAY], opacity: [0.8, 0] });
    // The geyser: a tall white column over the mine's hex, heavy water and spray in it.
    ctx.particles.emit({ shape: { kind: "disc", at: c.clone().setY(c.y + 0.1), radius: 0.35 }, texture: "smoke", blend: "normal", burst: 46, direction: UP, spread: 0.12, speed: [6, 10], gravity: 9, drag: 0.3, lifetime: [0.9, 1.3], size: [0.5, 0.9], color: [WATER, SPRAY, "#a9cce6"], opacity: [0.95, 0.85, 0] });
    ctx.particles.emit({ shape: { kind: "disc", at: c.clone().setY(c.y + 0.1), radius: 0.5 }, texture: "droplet", burst: 70, direction: UP, spread: 0.35, speed: [5, 11], gravity: 11, lifetime: [0.9, 1.5], size: [0.2, 0.08], color: [WATER, SPRAY], turbulence: 0.5 });
    // A column on each hex round it, a beat behind, so the burst rolls outward.
    ctx.particles.emit({ shape: { kind: "hexes", centres: round, size: 0.7 }, texture: "smoke", blend: "normal", delay: 0.06, burst: 7, direction: UP, spread: 0.2, speed: [4, 8], gravity: 9, lifetime: [0.8, 1.2], size: [0.4, 0.8], color: [WATER, SPRAY], opacity: [0.9, 0.8, 0] });
    ctx.particles.emit({ shape: { kind: "hexes", centres: round, size: 0.8 }, texture: "droplet", delay: 0.06, burst: 16, direction: UP, spread: 0.4, speed: [3.5, 8], gravity: 11, lifetime: [0.8, 1.3], size: [0.17, 0.07], color: [WATER, SPRAY] });
    // Iron fragments and barnacle chips flying every way, smoke and embers.
    ctx.particles.emit({ shape: { kind: "point", at: c.clone().setY(c.y + 0.4) }, texture: "chip", blend: "normal", burst: 22, direction: UP, spread: 1.5, speed: [4, 9], gravity: 14, lifetime: [0.7, 1.2], size: [0.14, 0.1], color: [IRON, DARK_IRON, RUST], spin: [-10, 10] });
    ctx.particles.emit({ shape: { kind: "point", at: c.clone().setY(c.y + 0.4) }, texture: "chip", blend: "normal", burst: 16, direction: UP, spread: 1.6, speed: [3, 7], gravity: 12, lifetime: [0.6, 1], size: [0.08, 0.05], color: [SHELL], spin: [-12, 12] });
    ctx.particles.emit({ shape: { kind: "point", at: c.clone().setY(c.y + 0.3) }, texture: "ember", burst: 18, spread: Math.PI, speed: [2, 6], gravity: 6, lifetime: [0.3, 0.6], size: [0.16, 0.03], color: ["#fff1c9", FLASH, "#7a2a10"] });
    ctx.particles.emit({ shape: { kind: "disc", at: c.clone().setY(c.y + 0.3), radius: 0.4 }, texture: "smoke", blend: "normal", burst: 16, speed: [0.2, 1], outward: [0.5, 1.8], rise: 1.4, turbulence: 0.5, lifetime: [1, 1.6], size: [0.6, 1.6], color: ["#4a4f57", "#8d949c"], opacity: [0.8, 0.6, 0] });
    // The crash: the spray comes back down over all seven hexes at once, a wash of foam left on the ground.
    ctx.after(0.55, () => {
      ctx.sound("downpour");
      ctx.particles.emit({ shape: { kind: "hexes", centres: all, size: 1, height: [2.4, 3.6] }, texture: "droplet", burst: 14, direction: new THREE.Vector3(0, -1, 0), spread: 0.15, speed: [1, 3], gravity: 8, lifetime: [0.5, 0.8], size: [0.15, 0.07], color: [WATER, SPRAY] });
      ctx.particles.emit({ shape: { kind: "hexes", centres: all, size: 1, height: [1.6, 3] }, texture: "smoke", blend: "normal", burst: 3, direction: new THREE.Vector3(0, -1, 0), speed: [1, 2.5], gravity: 6, lifetime: [0.5, 0.8], size: [0.5, 0.9], color: [WATER, SPRAY], opacity: [0, 0.8, 0] });
    });
    ctx.after(0.8, () => {
      ctx.particles.emit({ shape: { kind: "hexes", centres: all, size: 1, height: [0.05, 0.2] }, texture: "smoke", blend: "normal", burst: 3, speed: [0.1, 0.4], outward: [0.2, 0.8], rise: 0.4, lifetime: [0.6, 1], size: [0.6, 1.1], color: [WATER, SPRAY], opacity: [0.6, 0] });
      ctx.fx.ring(c.clone().setY(c.y + 0.05), reach * 0.9, WATER, 0.5);
    });
  },
});

export const sounds = defineSounds({
  // A heavy grunt-like whoosh as it is heaved.
  attack: {
    length: 0.5,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 300 * k.wobble(0.1), freqTo: 1100, q: 0.8, attack: 0.12, decay: 0.3, gain: 0.3 });
      k.tone(0, { type: "sawtooth", freq: 150 * k.wobble(0.08), freqTo: 90, attack: 0.03, decay: 0.2, gain: 0.12, cut: 700 });
    },
  },
  impact: { length: 0.3, render: (k) => k.noise(0, { filter: "lowpass", freq: 700, decay: 0.2, gain: 0.2 }) },
  miss: { length: 0.3, render: (k) => k.noise(0, { filter: "lowpass", freq: 600, decay: 0.2, gain: 0.12 }) },
  cues: {
    heave: {
      length: 0.5,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 250, freqTo: 900, q: 0.9, attack: 0.15, decay: 0.3, gain: 0.25 });
        k.noise(0.1, { filter: "highpass", freq: 3200, attack: 0.1, decay: 0.2, gain: 0.04 });
      },
    },
    // Iron landing: a deep clang-thunk, then chain links rattling to rest.
    thunk: {
      length: 0.9,
      render: (k) => {
        k.tone(0, { type: "sine", freq: 120, freqTo: 55, attack: 0.002, decay: 0.3, gain: 0.5 });
        k.noise(0, { filter: "lowpass", freq: 500, attack: 0.002, decay: 0.12, gain: 0.5 });
        k.tone(0, { type: "square", freq: 330 * k.wobble(0.05), freqTo: 300, attack: 0.002, decay: 0.35, gain: 0.07, cut: 1800 });
        k.tone(0, { type: "sine", freq: 523 * k.wobble(0.05), attack: 0.002, decay: 0.4, gain: 0.08 });
        for (let i = 0; i < 9; i++) k.noise(0.12 + i * 0.045 + k.rnd() * 0.03, { filter: "bandpass", freq: 3200 + k.rnd() * 2500, q: 4, attack: 0.001, decay: 0.04, gain: 0.1 * (1 - i / 11) });
      },
    },
    // A small warning beep.
    beep: {
      length: 0.25,
      render: (k) => {
        k.tone(0, { type: "square", freq: 1760, attack: 0.004, decay: 0.12, gain: 0.07, cut: 3500 });
      },
    },
    // The detonation: a deep, underwater-style boom.
    boom: {
      length: 1.6,
      render: (k) => {
        k.tone(0, { type: "sine", freq: 90, freqTo: 28, attack: 0.004, decay: 1.2, gain: 0.8 });
        k.noise(0, { filter: "lowpass", freq: 900, freqTo: 120, attack: 0.003, decay: 1, gain: 0.7 });
        k.noise(0, { filter: "bandpass", freq: 1500, q: 0.6, attack: 0.002, decay: 0.15, gain: 0.35 });
        k.tone(0.05, { type: "triangle", freq: 55, freqTo: 35, attack: 0.01, decay: 0.9, gain: 0.35, cut: 300 });
      },
    },
    // The geyser's roaring rush.
    geyser: {
      length: 1.6,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 700, freqTo: 2600, q: 0.5, attack: 0.25, decay: 1.2, gain: 0.35 });
        k.noise(0.1, { filter: "highpass", freq: 3500, attack: 0.3, decay: 1, gain: 0.12 });
        k.noise(0, { filter: "lowpass", freq: 300, freqTo: 600, attack: 0.3, decay: 1.1, gain: 0.25 });
      },
    },
    // The spray splashing down.
    downpour: {
      length: 1.4,
      render: (k) => {
        k.noise(0, { filter: "highpass", freq: 2500, attack: 0.1, decay: 1.1, gain: 0.2 });
        k.noise(0, { filter: "bandpass", freq: 1400, q: 0.7, attack: 0.15, decay: 1, gain: 0.2 });
        for (let i = 0; i < 22; i++) k.noise(k.rnd() * 0.9, { filter: "bandpass", freq: 2000 + k.rnd() * 4000, q: 2.5, attack: 0.002, decay: 0.05 + k.rnd() * 0.05, gain: 0.05 + k.rnd() * 0.07 });
      },
    },
  },
});
