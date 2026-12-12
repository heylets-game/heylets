// Blinding Light (Paladin): the Paladin's lantern flares and a fan of white-gold light blasts out filling the WHOLE cone
// at once: a solid sheet from the Paladin to the cone's far edge, rays streaking through it, a flash that whitens it for
// an instant. Lens-flare glints pop over every enemy inside as all are struck together, and dazzling sparkles hang in the
// air of the cone and fade. (Those that fail get the Blinded look, render/conditions/blinded.ts.)
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const GOLD = "#fff2a8";
const WHITE = "#ffffff";
const WARM = "#ffd45a";

const CHARGE = 0.4; // the lantern flares
const BLAST = CHARGE; // the light bursts out and everyone is struck
const HALF = 0.55; // half the cone's angle, radians
const SHOW = 0.9; // how long the sheet lingers

/** A flat fan lying on the ground from the apex out `reach`, bright at the apex and fading to its far edge. */
function fanGeometry(reach: number): THREE.BufferGeometry {
  const steps = 20;
  const pos: number[] = [0, 0, 0];
  const col: number[] = [1, 1, 1];
  for (let i = 0; i <= steps; i++) {
    const a = -HALF + (i / steps) * HALF * 2;
    pos.push(Math.sin(a) * reach, 0, Math.cos(a) * reach);
    const edge = 1 - Math.abs(a) / HALF; // dimmer toward the sides
    const v = 0.25 + 0.35 * edge;
    col.push(v, v * 0.95, v * 0.7);
  }
  const idx: number[] = [];
  for (let i = 1; i <= steps; i++) idx.push(0, i + 1, i);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

export const move = defineMove({
  gesture: "cast",
  strikes: "manual",
  lasts: 1.6,
  play(ctx) {
    const from = ctx.caster.ground.clone();
    const hand = ctx.caster.hand.clone();
    const dir = ctx.facing.clone().setY(0);
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
    dir.normalize();
    let reach = 2.5;
    for (const p of ctx.area) reach = Math.max(reach, Math.hypot(p.x - from.x, p.z - from.z) + 0.6);
    const yaw = Math.atan2(dir.x, dir.z);

    // 1. The lantern flares: a bright shimmer gathers at the hand.
    ctx.sound("charge", from);
    ctx.fx.flash(hand.clone(), WHITE, 0.9);
    ctx.particles.emit({ shape: { kind: "sphere", at: hand.clone(), radius: 0.7, shell: true }, texture: "sparkle", burst: 0, rate: 60, duration: CHARGE, outward: [-1.6, -1.2], lifetime: [0.25, 0.4], size: [0.04, 0.2, 0.02], color: [WHITE, GOLD], opacity: [0, 1, 1] });
    ctx.particles.emit({ shape: { kind: "point", at: hand.clone() }, texture: "glow", burst: 0, rate: 20, duration: CHARGE, lifetime: [0.2, 0.3], size: [0.2, 0.7], color: [GOLD, WHITE], opacity: [0.3, 0.9, 0.3] });

    // The cone: a solid sheet of additive light, pivoting at the Paladin, plus rays through it.
    const sheetMat = new THREE.MeshBasicMaterial({ vertexColors: true, color: WHITE, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const sheetGeo = fanGeometry(reach);
    const rig = new THREE.Group();
    rig.position.copy(from).add(new THREE.Vector3(0, 0.12, 0));
    rig.rotation.y = yaw;
    rig.visible = false;
    const sheet = new THREE.Mesh(sheetGeo, sheetMat);
    rig.add(sheet);
    const flashMat = new THREE.MeshBasicMaterial({ color: WHITE, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const flashMesh = new THREE.Mesh(sheetGeo, flashMat);
    flashMesh.position.y = 0.02;
    rig.add(flashMesh);
    const rayGeo = new THREE.PlaneGeometry(1, 1);
    rayGeo.rotateX(-Math.PI / 2);
    rayGeo.translate(0, 0, 0.5); // base at the apex, length along +z
    const rayMat = new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const rays: { mesh: THREE.Mesh; len: number; slow: number }[] = [];
    for (let i = 0; i < 9; i++) {
      const a = -HALF * 0.92 + (i / 8) * HALF * 1.84 + Math.sin(i * 5.3) * 0.04;
      const mesh = new THREE.Mesh(rayGeo, rayMat);
      mesh.rotation.y = a;
      mesh.position.y = 0.03;
      rig.add(mesh);
      rays.push({ mesh, len: reach * (0.75 + 0.25 * Math.abs(Math.sin(i * 2.1))), slow: 0.7 + 0.3 * Math.abs(Math.cos(i * 1.7)) });
    }
    ctx.add(rig);

    // 2. The blast: the whole cone floods at once; everyone in it is struck together.
    ctx.after(BLAST, () => {
      ctx.strikeAll();
      ctx.sound("blast", from);
      ctx.fx.flash(hand.clone(), WHITE, 2.4);
      ctx.fx.ring(from, 1.6, GOLD, 0.35);
      rig.visible = true;
      // Streaking rays spreading through the cone, and sparkles over every hex of it.
      ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [0.1, 1.4] }, texture: "streak", burst: 3, speed: [0, 0.4], lifetime: [0.25, 0.5], size: [0.5, 0.08], color: [WHITE, GOLD], angle: yaw, opacity: [0, 1, 0] });
      ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [0.1, 1.6] }, texture: "sparkle", burst: 6, rate: 5, duration: 0.6, speed: [0, 0.5], rise: 0.25, turbulence: 0.4, lifetime: [0.6, 1.3], size: [0.04, 0.22, 0.03], spin: [-1.5, 1.5], color: [WHITE, GOLD, WARM], opacity: [0, 1, 0] });
      ctx.particles.emit({ shape: { kind: "point", at: from.clone().add(new THREE.Vector3(0, 0.9, 0)) }, texture: "streak", burst: 18, speed: [4, 8], direction: dir.clone(), spread: HALF, lifetime: [0.2, 0.4], size: [0.4, 0.05], color: [WHITE, GOLD], angle: yaw });
      // Lens-flare glints pop over every enemy inside, all together.
      for (const t of ctx.targets) {
        const at = t.chest.clone();
        ctx.fx.flash(at, WHITE, 1.6);
        ctx.particles.emit({ shape: { kind: "point", at }, texture: "sparkle", burst: 2, lifetime: [0.4, 0.55], speed: 0, size: [0.2, 1.3, 0], spin: [-0.4, 0.4], color: WHITE, opacity: [1, 1, 0] });
        ctx.particles.emit({ shape: { kind: "point", at }, texture: "sparkle", burst: 1, lifetime: [0.35, 0.45], speed: 0, size: [0.1, 0.7, 0], angle: Math.PI / 4, color: [WHITE, GOLD], opacity: [1, 0.8, 0] });
        ctx.particles.emit({ shape: { kind: "point", at }, texture: "streak", burst: 8, speed: [1.5, 3], spread: Math.PI, lifetime: [0.2, 0.4], size: [0.3, 0.03], color: [WHITE, GOLD] });
      }
      ctx.after(0.3, () => ctx.sound("ring", from));
    });

    ctx.every((_dt, age) => {
      const t = age - BLAST;
      if (t < 0) return true;
      const sweep = Math.min(1, t / 0.12); // the sheet floods outward almost at once
      const fade = Math.max(0, 1 - Math.max(0, t - 0.1) / (SHOW - 0.1));
      sheet.scale.set(1, 1, 0.55 + 0.45 * (1 - (1 - sweep) ** 3));
      sheetMat.opacity = fade * (0.75 + 0.2 * Math.sin(t * 40));
      flashMat.opacity = Math.max(0, 1 - t / 0.16) * 0.9; // whitens the cone for an instant
      rayMat.opacity = fade * 0.6;
      for (const r of rays) r.mesh.scale.set(0.09 + 0.05 * Math.sin(t * 25 + r.len), 1, r.len * Math.min(1, (t / 0.15) * r.slow + 0.2));
      return t < SHOW;
    });

    return () => {
      ctx.remove(rig);
      sheetGeo.dispose();
      sheetMat.dispose();
      flashMat.dispose();
      rayGeo.dispose();
      rayMat.dispose();
    };
  },
});

export const sounds = defineSounds({
  attack: {
    length: 0.5,
    render: (k) => {
      k.tone(0, { type: "sine", freq: 600 * k.wobble(0.02), freqTo: 1500, attack: 0.1, decay: 0.3, gain: 0.12 });
    },
    play: { gainDb: -6 },
  },
  impact: {
    length: 0.6,
    render: (k) => {
      k.noise(0, { filter: "highpass", freq: 3500, decay: 0.2, gain: 0.25 });
      k.tone(0, { type: "sine", freq: 1760 * k.wobble(0.02), decay: 0.45, gain: 0.18 });
    },
    play: { reverb: 0.3 },
  },
  miss: {
    length: 0.5,
    render: (k) => {
      k.tone(0, { type: "sine", freq: 2200 * k.wobble(0.02), decay: 0.4, gain: 0.1 });
    },
    play: { reverb: 0.3 },
  },
  cues: {
    // A bright rising shimmer as the lantern charges.
    charge: {
      length: 0.6,
      render: (k) => {
        const f = 700 * k.wobble(0.02);
        for (let i = 0; i < 6; i++) k.tone(i * 0.06, { type: "sine", freq: f * 1.26 ** i, decay: 0.22, gain: 0.1, attack: 0.01 });
        k.tone(0, { type: "triangle", freq: 500, freqTo: 2400, attack: 0.25, decay: 0.15, gain: 0.08 });
        k.noise(0, { filter: "highpass", freq: 3500, freqTo: 9000, attack: 0.3, decay: 0.1, gain: 0.06 });
      },
      play: { reverb: 0.4 },
    },
    // A sharp radiant blast: a bright chord with a noise burst.
    blast: {
      length: 1.0,
      render: (k) => {
        const f = 523 * k.wobble(0.02);
        for (const r of [1, 1.25, 1.5, 2]) k.tone(0, { type: "sawtooth", freq: f * r, decay: 0.5, gain: 0.07 });
        for (const r of [2, 3, 4]) k.tone(0, { type: "sine", freq: f * r, decay: 0.7, gain: 0.1 });
        k.noise(0, { filter: "bandpass", freq: 3000, q: 0.8, decay: 0.18, gain: 0.5 });
        k.noise(0, { filter: "highpass", freq: 6000, decay: 0.35, gain: 0.2 });
      },
      play: { reverb: 0.5 },
    },
    // A fading crystalline ring.
    ring: {
      length: 1.8,
      render: (k) => {
        const f = 2093 * k.wobble(0.02);
        k.tone(0, { type: "sine", freq: f, decay: 1.5, gain: 0.12 });
        k.tone(0, { type: "sine", freq: f * 1.5, decay: 1.2, gain: 0.07 });
        k.tone(0.03, { type: "sine", freq: f * 2.76, decay: 0.8, gain: 0.05 });
      },
      play: { reverb: 0.7, gainDb: -3 },
    },
  },
});
