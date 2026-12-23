// Water Whip (Druid, in Water Elemental Form): the elemental draws an arm back and a long whip of water snaps across
// the whole cone in ONE sweep, from one edge to the other. The whip is two crossed ribbons (a tall one and a flat one)
// with a wave running down their length; a sheet of water slaps down over the cone behind the tip, droplets fly off
// it, and at the far edge the tip cracks with a burst of spray. Everyone in the cone is struck together at the crack;
// those pushed get a splash streak in the way they are shoved.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const PALE = "#7dd3fc";
const FOAM = "#ffffff";
const DEEP = "#2b86b8";

const WIND = 0.22; // the arm draws back
const SWEEP = 0.3; // one pass across the cone
const CRACK = WIND + SWEEP;
const LIFE = 0.9;
const SEGS = 26; // points along the whip
const SLICES = 18; // slices of the water sheet

export const move = defineMove({
  gesture: "cast",
  strikes: "manual",
  lasts: 1.6,
  play(ctx) {
    const origin = ctx.caster.hand.clone();
    const floor = ctx.caster.ground.clone();
    const base = Math.atan2(ctx.facing.x, ctx.facing.z);
    // How wide the cone is and how far it reaches, read off the hexes it covers.
    let half = 0.5;
    let reach = 2.2;
    for (const p of ctx.area) {
      const dx = p.x - floor.x;
      const dz = p.z - floor.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.2) continue;
      let da = Math.atan2(dx, dz) - base;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      half = Math.max(half, Math.abs(da) + 0.12);
      reach = Math.max(reach, d + 0.45);
    }
    half = Math.min(half, 1.2);
    const dir = (phi: number, out = new THREE.Vector3()) => out.set(Math.sin(phi), 0, Math.cos(phi));

    // The whip: a tall ribbon and a flat one, sharing one set of points.
    const mats: THREE.Material[] = [];
    const geos: THREE.BufferGeometry[] = [];
    const makeStrip = (color: string) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array((SEGS + 1) * 2 * 3), 3));
      const idx: number[] = [];
      for (let i = 0; i < SEGS; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      geo.setIndex(idx);
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      geos.push(geo);
      mats.push(mat);
      return { mesh, geo, mat };
    };
    const tall = makeStrip(PALE);
    const flat = makeStrip(FOAM);
    ctx.add(tall.mesh);
    ctx.add(flat.mesh);

    // The sheet of water slapped down over the cone, uncovered as the whip passes.
    const sheetGeo = new THREE.BufferGeometry();
    const sheetPos = new Float32Array((SLICES + 1) * 2 * 3);
    sheetGeo.setAttribute("position", new THREE.BufferAttribute(sheetPos, 3));
    const sIdx: number[] = [];
    for (let i = 0; i < SLICES; i++) sIdx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    sheetGeo.setIndex(sIdx);
    for (let i = 0; i <= SLICES; i++) {
      const phi = base - half + (2 * half * i) / SLICES;
      const d = dir(phi);
      const set = (k: number, r: number) => {
        sheetPos[(i * 2 + k) * 3] = floor.x + d.x * r;
        sheetPos[(i * 2 + k) * 3 + 1] = floor.y + 0.07;
        sheetPos[(i * 2 + k) * 3 + 2] = floor.z + d.z * r;
      };
      set(0, 0.35);
      set(1, reach);
    }
    sheetGeo.setDrawRange(0, 0);
    const sheetMat = new THREE.MeshBasicMaterial({ color: DEEP, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
    const sheet = new THREE.Mesh(sheetGeo, sheetMat);
    sheet.frustumCulled = false;
    ctx.add(sheet);

    const tip = new THREE.Vector3();
    const pt = new THREE.Vector3();
    const side = new THREE.Vector3();
    const place = (age: number) => {
      const wind = Math.min(1, age / WIND);
      const sw = Math.min(1, Math.max(0, (age - WIND) / SWEEP));
      const eased = sw * sw * (3 - 2 * sw);
      // The arm draws back past the edge, then the whip goes across.
      const angle = age < WIND ? base - half - 0.25 * wind : base - half - 0.25 + (2 * half + 0.25) * eased;
      const extent = age < WIND ? 0.35 + 0.35 * wind : 0.7 + 0.3 * Math.min(1, sw * 3);
      const lag = age < WIND ? 0.1 : 0.7 * (1 - sw * sw) * Math.sin(Math.min(1, sw * 1.2) * Math.PI * 0.5 + 0.2);
      const fade = age < CRACK ? 1 : Math.max(0, 1 - (age - CRACK) / (LIFE - CRACK));
      const calm = age < CRACK ? 1 : 0.3;
      for (let i = 0; i <= SEGS; i++) {
        const s = i / SEGS;
        const phi = angle - lag * s * s;
        const r = Math.max(0.1, reach * extent * s);
        dir(phi, pt);
        side.set(pt.z, 0, -pt.x); // across the whip, along the ground
        const wave = Math.sin(s * 10 - age * 34) * 0.2 * s * calm * (age < WIND ? 0.5 : 1);
        const arch = Math.sin(Math.min(1, s * 1.1) * Math.PI) * 0.35 + 0.95 - 0.55 * s;
        const x = floor.x + pt.x * r + side.x * wave;
        const z = floor.z + pt.z * r + side.z * wave;
        const y = floor.y + arch * (age < CRACK ? 1 : 1 - 0.5 * (1 - fade)) + Math.cos(s * 10 - age * 34) * 0.07 * s;
        const w = 0.16 * (1 - s * 0.85) + 0.02; // tapers to the tip
        const t = tall.geo.attributes.position as THREE.BufferAttribute;
        t.setXYZ(i * 2, x, y + w, z);
        t.setXYZ(i * 2 + 1, x, y - w, z);
        const f = flat.geo.attributes.position as THREE.BufferAttribute;
        f.setXYZ(i * 2, x + side.x * w * 1.1, y, z + side.z * w * 1.1);
        f.setXYZ(i * 2 + 1, x - side.x * w * 1.1, y, z - side.z * w * 1.1);
        if (i === SEGS) tip.set(x, y, z);
      }
      (tall.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (flat.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      tall.mat.opacity = 0.75 * fade * Math.min(1, age / 0.05);
      flat.mat.opacity = 0.6 * fade * Math.min(1, age / 0.05);
      // The sheet is laid up to where the whip has got to.
      const slices = age < WIND ? 0 : Math.ceil(eased * SLICES);
      sheetGeo.setDrawRange(0, slices * 6);
      sheetMat.opacity = age < WIND ? 0 : 0.42 * Math.min(1, (age - WIND) / 0.08) * fade;
    };

    ctx.sound("swing", origin);
    // Water gathering at the hand as the arm draws back.
    ctx.particles.emit({ shape: { kind: "point", at: origin }, texture: "droplet", rate: 70, duration: WIND, direction: new THREE.Vector3(0, 1, 0), spread: Math.PI, speed: [0.6, 1.6], gravity: 4, lifetime: [0.2, 0.4], size: [0.16, 0.05], color: [FOAM, PALE] });

    let flung = 0;
    let cracked = false;
    ctx.every((_dt, age) => {
      place(age);
      // Droplets thrown off the whip as it passes over the cone.
      if (age >= WIND && age < CRACK) {
        flung += _dt * 120;
        const n = Math.floor(flung);
        flung -= n;
        if (n > 0) ctx.particles.emit({ shape: { kind: "point", at: tip.clone() }, texture: "droplet", burst: n, direction: new THREE.Vector3(0, 1, 0), spread: 1.3, speed: [1.5, 4], outward: [0.5, 2], gravity: 11, lifetime: [0.25, 0.5], size: [0.2, 0.05], color: [FOAM, PALE] });
        ctx.particles.emit({ shape: { kind: "point", at: tip.clone() }, texture: "streak", burst: 1, direction: new THREE.Vector3(0, 1, 0), spread: 0.8, speed: [0.5, 1.5], lifetime: [0.12, 0.2], size: [0.6, 0.1], color: [FOAM, PALE], opacity: [0.7, 0] });
      }
      if (!cracked && age >= CRACK) {
        cracked = true;
        ctx.sound("crack", tip);
        ctx.after(0.05, () => ctx.sound("slap", ctx.areaCentre));
        ctx.strikeAll();
        const up = new THREE.Vector3(0, 1, 0);
        // The tip cracks at the far edge: a burst of spray.
        ctx.particles.emit({ shape: { kind: "point", at: tip.clone() }, texture: "droplet", burst: 34, direction: up.clone(), spread: Math.PI * 0.6, speed: [3, 7], gravity: 11, lifetime: [0.3, 0.65], size: [0.3, 0.07], color: [FOAM, PALE, DEEP] });
        ctx.particles.emit({ shape: { kind: "point", at: tip.clone() }, texture: "streak", burst: 14, direction: up.clone(), spread: Math.PI, speed: [3, 6], lifetime: [0.12, 0.25], size: [0.9, 0.1], color: [FOAM, PALE], opacity: [0.9, 0] });
        ctx.fx.ring(tip.clone().setY(floor.y + 0.1), 0.9, FOAM, 0.35);
        ctx.fx.flash(tip.clone(), PALE, 1.4);
        // The sheet slaps the whole cone: spray off every hex.
        ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area }, texture: "droplet", burst: 4, direction: up.clone(), spread: 0.7, speed: [1.5, 3.5], gravity: 9, lifetime: [0.3, 0.6], size: [0.22, 0.05], color: [FOAM, PALE] });
        ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area }, texture: "smoke", blend: "normal", burst: 1, speed: [0.2, 0.6], rise: 0.5, lifetime: [0.4, 0.7], size: [0.5, 1.1], color: ["#eaf8ff", PALE], opacity: [0, 0.35, 0] });
        // Whoever was pushed gets a splash streak the way they go.
        for (const t of ctx.targets) {
          if (t.outcome === "saved" || t.outcome === "missed") continue;
          const away = t.ground.clone().sub(floor).setY(0);
          if (away.lengthSq() < 1e-4) continue;
          away.normalize();
          const from = t.chest.clone();
          ctx.particles.emit({ shape: { kind: "point", at: from }, texture: "streak", burst: 8, direction: away, spread: 0.3, speed: [4, 7], gravity: 3, lifetime: [0.2, 0.35], size: [1, 0.1], color: [FOAM, PALE], opacity: [0.9, 0] });
          ctx.particles.emit({ shape: { kind: "point", at: from }, texture: "droplet", burst: 10, direction: away, spread: 0.6, speed: [2, 5], gravity: 9, lifetime: [0.3, 0.5], size: [0.25, 0.06], color: [FOAM, PALE] });
        }
      }
      return age < LIFE;
    });

    return () => {
      ctx.remove(tall.mesh);
      ctx.remove(flat.mesh);
      ctx.remove(sheet);
      for (const g of geos) g.dispose();
      sheetGeo.dispose();
      for (const m of mats) m.dispose();
      sheetMat.dispose();
    };
  },
});

export const sounds = defineSounds({
  // The arm draws back: a wet, rising rush.
  attack: {
    length: 0.5,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 500, freqTo: 1800, q: 0.9, attack: 0.18, decay: 0.15, gain: 0.3 });
      k.tone(0.05, { type: "sine", freq: 140, freqTo: 260, attack: 0.15, decay: 0.15, gain: 0.08 });
    },
    play: { gainDb: -6 },
  },
  // Water slapping on whoever it strikes.
  impact: {
    length: 0.6,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 2200 * k.wobble(0.1), q: 0.7, decay: 0.2, gain: 0.4 });
      k.noise(0, { filter: "lowpass", freq: 1200, freqTo: 300, decay: 0.25, gain: 0.3 });
      for (let i = 0; i < 4; i++) k.noise(0.12 + i * 0.06 + k.rnd() * 0.03, { filter: "bandpass", freq: 2500 + k.rnd() * 2500, q: 2, decay: 0.06, gain: 0.08 });
    },
    play: { reverb: 0.25 },
  },
  // It lashes past them.
  miss: {
    length: 0.4,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 1500, freqTo: 700, q: 1, decay: 0.2, gain: 0.25 });
    },
  },
  cues: {
    // A wet whooshing swing across the cone.
    swing: {
      length: 0.5,
      render: (k) => {
        k.noise(0.18, { filter: "bandpass", freq: 600, freqTo: 3000, q: 0.8, attack: 0.15, decay: 0.15, gain: 0.4 });
        k.noise(0.18, { filter: "highpass", freq: 3500, attack: 0.15, decay: 0.12, gain: 0.1 });
      },
    },
    // The sharp watery crack at the tip.
    crack: {
      length: 0.4,
      render: (k) => {
        k.noise(0, { filter: "highpass", freq: 3200, decay: 0.07, gain: 0.55 });
        k.noise(0, { filter: "bandpass", freq: 4500 * k.wobble(0.08), q: 1.5, decay: 0.12, gain: 0.35 });
        k.tone(0, { type: "triangle", freq: 1800, freqTo: 500, decay: 0.08, gain: 0.15 });
      },
      play: { gainDb: -2 },
    },
    // The sheet slapping across the cone, then spray pattering down.
    slap: {
      length: 0.8,
      render: (k) => {
        k.noise(0, { filter: "lowpass", freq: 2000, freqTo: 400, decay: 0.3, gain: 0.35 });
        for (let i = 0; i < 7; i++) k.noise(0.05 + i * 0.05 + k.rnd() * 0.03, { filter: "bandpass", freq: 2000 + k.rnd() * 3000, q: 2.5, decay: 0.06, gain: 0.09 * (1 - i / 10) });
      },
      play: { reverb: 0.3 },
    },
  },
});
