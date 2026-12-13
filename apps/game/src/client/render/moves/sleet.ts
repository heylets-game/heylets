// Sleet (Mage): a tight dark-blue cloud knots over the WHOLE area, then a hard volley of ice pellets and streaks drives
// down at a steep slant across every hex at once, bouncing and shattering on the ground. The ground glazes over with a
// pale-blue sheen and cracked ice that lingers and blends into the frozen ground drawn by render/TacticsLayer.ts.
// Everyone there is struck together at the heaviest moment of the volley. (Those that fail get the Frozen look,
// render/conditions/frozen.ts.) Hard, fast and glassy, unlike Snowstorm's soft blowing snow.
// Sounds: the move's own `impact` is kept over the manifest's `impact.sleet` recordings (move events are spread last).
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const ICE = "#bfeaff";
const WHITE = "#ffffff";
const DEEP = "#27456b";
const SLATE = "#3d5f88";

const GATHER = 0.4; // the cloud knots before the volley
const VOLLEY = 0.55; // how long the volley drives
const HEAVY = 0.25; // into the volley, its heaviest moment: everyone is struck
const SHOW = 1.6; // how long the glaze lingers after the volley begins

export const move = defineMove({
  gesture: "cast",
  strikes: "manual",
  lasts: 2.2,
  play(ctx) {
    const centre = ctx.areaCentre.clone();
    const radius = ctx.areaRadius + 0.8;
    // A steep slant: down and a little across.
    const slant = new THREE.Vector3(0.45, -1, 0.2).normalize();
    const slantYaw = Math.atan2(slant.x, slant.z);

    // 1. The cloud knots tight and dark above every hex.
    ctx.sound("hiss", centre);
    ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [2.3, 2.9] }, texture: "smoke", blend: "normal", burst: 2, rate: 5, duration: GATHER + VOLLEY, speed: [0, 0.3], turbulence: 0.3, lifetime: [0.6, 1], size: [0.4, 1.2, 1.3], spin: [-0.5, 0.5], color: [SLATE, DEEP, DEEP], opacity: [0, 0.75, 0] });
    ctx.particles.emit({ shape: { kind: "point", at: ctx.caster.hand.clone() }, texture: "sparkle", burst: 10, speed: [1, 3], spread: 1.4, lifetime: [0.25, 0.45], size: [0.12, 0.04], color: [WHITE, ICE] });

    // The glaze: a pale sheen with crack lines, drawn on the ground over the area.
    const sheenGeo = new THREE.CircleGeometry(radius, 36);
    sheenGeo.rotateX(-Math.PI / 2);
    const sheenMat = new THREE.MeshBasicMaterial({ color: ICE, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const sheen = new THREE.Mesh(sheenGeo, sheenMat);
    sheen.position.copy(centre).add(new THREE.Vector3(0, 0.07, 0));
    sheen.visible = false;
    ctx.add(sheen);

    // Cracks: a few jagged lines running out from points scattered over the area.
    const pts: number[] = [];
    const jag = (x: number, z: number, ang: number, len: number) => {
      let px = x;
      let pz = z;
      for (let s = 0; s < 3; s++) {
        const a = ang + (Math.random() - 0.5) * 0.9;
        const nx = px + Math.cos(a) * len;
        const nz = pz + Math.sin(a) * len;
        pts.push(px, 0, pz, nx, 0, nz);
        px = nx;
        pz = nz;
      }
    };
    for (let i = 0; i < 9; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * radius * 0.7;
      jag(Math.cos(a) * r, Math.sin(a) * r, Math.random() * Math.PI * 2, 0.22 + Math.random() * 0.2);
    }
    const crackGeo = new THREE.BufferGeometry();
    crackGeo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    const crackMat = new THREE.LineBasicMaterial({ color: WHITE, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const cracks = new THREE.LineSegments(crackGeo, crackMat);
    cracks.position.copy(sheen.position).add(new THREE.Vector3(0, 0.01, 0));
    cracks.visible = false;
    ctx.add(cracks);

    // 2. The volley drives down across the whole area; the heaviest moment strikes everyone together.
    ctx.after(GATHER, () => {
      sheen.visible = true;
      cracks.visible = true;
      ctx.sound("clatter", centre);
      const top: [number, number] = [2.2, 2.8];
      // Dozens of hard pellets.
      ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: top }, texture: "chip", burst: 8, rate: 40, duration: VOLLEY, direction: slant.clone(), spread: 0.08, speed: [11, 15], lifetime: [0.2, 0.3], size: [0.1, 0.06], spin: [-8, 8], color: [WHITE, ICE] });
      // Glinting streaks of sleet.
      ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: top }, texture: "streak", burst: 4, rate: 26, duration: VOLLEY, direction: slant.clone(), spread: 0.05, speed: [14, 19], lifetime: [0.15, 0.25], size: [0.9, 0.06], angle: slantYaw, color: [WHITE, ICE], opacity: [0, 1, 0.8] });
      ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [0.1, 1.2] }, texture: "sparkle", burst: 3, rate: 14, duration: VOLLEY, speed: [0, 0.5], lifetime: [0.1, 0.25], size: [0.14, 0.04], color: WHITE });
      // Pellets bouncing and shattering on the ground, with a hiss of fine ice mist.
      ctx.after(0.1, () => {
        ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [0.05, 0.15] }, texture: "chip", burst: 5, rate: 30, duration: VOLLEY, direction: new THREE.Vector3(0, 1, 0), spread: 0.8, speed: [1.5, 3.5], gravity: 12, lifetime: [0.25, 0.45], size: [0.08, 0.04], spin: [-8, 8], color: [WHITE, ICE] });
        ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [0.05, 0.4] }, texture: "smoke", blend: "normal", burst: 1, rate: 8, duration: VOLLEY, speed: [0.2, 0.7], rise: 0.4, lifetime: [0.5, 0.8], size: [0.3, 0.8], color: ["#dff3ff", ICE], opacity: [0, 0.35, 0] });
      });
      // Heaviest moment: the whole area is struck at once.
      ctx.after(HEAVY, () => {
        ctx.strikeAll();
        ctx.sound("crack", centre);
        ctx.fx.ring(centre, radius, ICE, 0.45);
        ctx.particles.emit({ shape: { kind: "disc", at: centre.clone().add(new THREE.Vector3(0, 0.08, 0)), radius: 0.4 }, texture: "sparkle", flat: true, burst: 40, outward: [1, 3], speed: 0, drag: 1, lifetime: [0.5, 1], size: [0.1, 0.24, 0.05], color: [WHITE, ICE], opacity: [0, 1, 0] });
        for (const t of ctx.targets) {
          ctx.particles.emit({ shape: { kind: "point", at: t.chest.clone() }, texture: "chip", burst: 12, speed: [2, 5], spread: Math.PI, gravity: 8, lifetime: [0.3, 0.6], size: [0.1, 0.04], spin: [-8, 8], color: [WHITE, ICE] });
          ctx.particles.emit({ shape: { kind: "point", at: t.chest.clone() }, texture: "sparkle", burst: 8, speed: [1, 3], spread: Math.PI, lifetime: [0.2, 0.4], size: [0.16, 0.04], color: WHITE });
        }
      });
    });

    ctx.every((_dt, age) => {
      const t = age - GATHER;
      if (t < 0) return true;
      const glaze = Math.min(1, t / 0.5);
      const s = 0.2 + 0.8 * (1 - (1 - glaze) ** 3);
      sheen.scale.set(s, 1, s);
      const fade = Math.max(0, 1 - Math.max(0, t - 0.5) / (SHOW - 0.5));
      sheenMat.opacity = 0.3 * glaze * fade;
      crackMat.opacity = 0.9 * glaze * fade;
      return t < SHOW;
    });

    return () => {
      ctx.remove(sheen);
      ctx.remove(cracks);
      sheenGeo.dispose();
      sheenMat.dispose();
      crackGeo.dispose();
      crackMat.dispose();
    };
  },
});

export const sounds = defineSounds({
  // A sharp hiss as the cast is made.
  attack: {
    length: 0.5,
    render: (k) => {
      k.noise(0, { filter: "highpass", freq: 3000, freqTo: 7000, attack: 0.25, decay: 0.15, gain: 0.25 });
      k.tone(0, { type: "sine", freq: 1400, freqTo: 3000, attack: 0.25, decay: 0.15, gain: 0.05 });
    },
    play: { gainDb: -6 },
  },
  // Hard pellets rattling on them, a glassy tick on top.
  impact: {
    length: 0.7,
    render: (k) => {
      for (let i = 0; i < 7; i++) k.noise(i * 0.035 + k.rnd() * 0.02, { filter: "bandpass", freq: 3500 + k.rnd() * 3000, q: 4, decay: 0.05, gain: 0.25 });
      k.noise(0, { filter: "highpass", freq: 5000, decay: 0.25, gain: 0.2 });
      k.tone(0.04, { type: "triangle", freq: 3400 * k.wobble(0.05), decay: 0.3, gain: 0.07 });
    },
    play: { reverb: 0.3 },
  },
  miss: {
    length: 0.5,
    render: (k) => {
      k.noise(0, { filter: "highpass", freq: 4500, decay: 0.3, gain: 0.2 });
      for (let i = 0; i < 3; i++) k.noise(0.05 + i * 0.06, { filter: "bandpass", freq: 4000 + k.rnd() * 2000, q: 4, decay: 0.04, gain: 0.15 });
    },
    play: { reverb: 0.3 },
  },
  cues: {
    // A sharp rising hiss.
    hiss: {
      length: 0.9,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 2500, freqTo: 7000, q: 1.5, attack: 0.35, decay: 0.15, gain: 0.3 });
        k.tone(0, { type: "sine", freq: 900 * k.wobble(0.03), freqTo: 2600, attack: 0.35, decay: 0.15, gain: 0.05 });
      },
      play: { reverb: 0.3 },
    },
    // A rattling clatter of hard ice pellets hitting the ground.
    clatter: {
      length: 1.0,
      render: (k) => {
        for (let i = 0; i < 26; i++) k.noise(i * 0.022 + k.rnd() * 0.015, { filter: "bandpass", freq: 2500 + k.rnd() * 4500, q: 5, decay: 0.03 + k.rnd() * 0.03, gain: 0.18 });
        k.noise(0, { filter: "highpass", freq: 5000, decay: 0.55, gain: 0.15 });
      },
      play: { reverb: 0.4 },
    },
    // Glassy cracking as the ground freezes.
    crack: {
      length: 1.0,
      render: (k) => {
        for (let i = 0; i < 5; i++) {
          k.noise(i * 0.08 + k.rnd() * 0.03, { filter: "bandpass", freq: 3000 + k.rnd() * 3000, q: 8, decay: 0.05, gain: 0.3 });
          k.tone(i * 0.08, { type: "sine", freq: 2400 + k.rnd() * 2000, decay: 0.3, gain: 0.04 });
        }
      },
      play: { reverb: 0.5, gainDb: -3 },
    },
  },
});
