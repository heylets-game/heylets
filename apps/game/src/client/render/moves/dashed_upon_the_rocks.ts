// Dashed Upon the Rocks (Warlock): a green-blue wave rises under the enemy, catches them up and hurls them away from
// the Warlock, then jagged grey rocks burst up out of the ground where they land with spray and flying stone chips.
// The rules choose the way (an aimed push) and tell the move where the target ended (`target.shove`), so the wave runs
// that way to that hex (two hexes, one on a save); with no word of it (the dev toolbox) it runs straight away from
// the caster as far as the push goes. On a save the wave is small and the rocks only
// stir. Struck together as it crashes down.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const SEA = "#7dd3fc";
const DEEP = "#1d6fa5";
const FOAM = "#ffffff";
const STONE = ["#6b7280", "#4b5563", "#9ca3af", "#52525b", "#78716c"];

const RISE = 0.3; // the wave swells under them
const CARRY = 0.5; // and hurls them on
const LAND = RISE + CARRY;
const LIFE = 1.7;

export const move = defineMove({
  gesture: "cast",
  strikes: "manual",
  lasts: 2.2,
  play(ctx) {
    const target = ctx.targets[0];
    const faint = !!target && (target.outcome === "saved" || target.outcome === "missed");
    const start = (target?.ground ?? ctx.aimedGround ?? ctx.areaCentre).clone();
    const aimedHex = ctx.aimed ?? target?.hex ?? ctx.caster.hex;
    const step = ctx.hexPoint({ q: aimedHex.q + 1, r: aimedHex.r }).distanceTo(ctx.hexPoint(aimedHex)) || 1.7;
    // The way the rules sent them and where they ended (the fight's own say of it); else straight away from the caster, as far as the push goes.
    const shove = target?.shove?.to ? target.shove : null;
    const dir = (shove ? shove.dir.clone() : start.clone().sub(ctx.caster.ground).setY(0));
    if (dir.lengthSq() < 1e-4) dir.set(1, 0, 0);
    dir.normalize();
    const scale = faint ? 0.6 : 1;
    const dest = shove ? shove.pathGround[shove.pathGround.length - 1]!.clone() : start.clone().addScaledVector(dir, step * (faint ? 1 : 2));
    const yaw = Math.atan2(dir.x, dir.z);
    const up = new THREE.Vector3(0, 1, 0);

    const mats: THREE.Material[] = [];
    const geos: THREE.BufferGeometry[] = [];

    // The wave: a curling half-pipe of water, open toward the way it travels.
    const waveGeo = new THREE.CylinderGeometry(0.75, 0.75, 1.8, 20, 1, true, -0.25, Math.PI * 1.15);
    waveGeo.rotateZ(Math.PI / 2);
    const waveMat = new THREE.MeshBasicMaterial({ color: SEA, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const coreGeo = waveGeo.clone();
    const coreMat = new THREE.MeshBasicMaterial({ color: DEEP, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
    geos.push(waveGeo, coreGeo);
    mats.push(waveMat, coreMat);
    const wave = new THREE.Group();
    wave.add(new THREE.Mesh(coreGeo, coreMat), new THREE.Mesh(waveGeo, waveMat));
    wave.rotation.y = yaw;
    wave.position.copy(start);
    wave.visible = false;
    ctx.add(wave);

    // The rocks: jagged cones round where they land, grey in several tones.
    const rocks: { mesh: THREE.Mesh; h: number; delay: number }[] = [];
    const rockN = faint ? 4 : 8;
    for (let i = 0; i < rockN; i++) {
      const h = (0.7 + Math.random() * 0.8) * (faint ? 0.55 : 1);
      const geo = new THREE.ConeGeometry(0.16 + Math.random() * 0.14, h, 5);
      geo.translate(0, h / 2, 0);
      const mat = new THREE.MeshBasicMaterial({ color: STONE[i % STONE.length] });
      geos.push(geo);
      mats.push(mat);
      const mesh = new THREE.Mesh(geo, mat);
      const a = (i / rockN) * Math.PI * 2 + Math.random() * 0.5;
      const r = i === 0 ? 0 : 0.35 + Math.random() * 0.45;
      mesh.position.set(dest.x + Math.cos(a) * r, dest.y, dest.z + Math.sin(a) * r);
      mesh.rotation.set((Math.random() - 0.5) * 0.7, Math.random() * 6, (Math.random() - 0.5) * 0.7);
      mesh.scale.set(1, 0.001, 1);
      mesh.visible = false;
      ctx.add(mesh);
      rocks.push({ mesh, h, delay: Math.random() * 0.06 });
    }

    ctx.sound("surge", start);
    // The wave gathers: water welling up under their feet.
    ctx.particles.emit({ shape: { kind: "disc", at: start.clone(), radius: 0.7 * scale }, texture: "bubble", rate: 60, duration: RISE, direction: up, spread: 0.5, speed: [1, 2.5], lifetime: [0.3, 0.6], size: [0.18, 0.05], color: [FOAM, SEA] });
    ctx.fx.ring(start.clone().setY(start.y + 0.08), 0.8 * scale, SEA, 0.4);

    const pos = new THREE.Vector3();
    const smooth = (x: number) => x * x * (3 - 2 * x);
    let landed = false;
    let spray = 0;
    ctx.every((dt, age) => {
      if (age <= LAND + 0.05) {
        wave.visible = true;
        const swell = smooth(Math.min(1, age / RISE));
        const e = age < RISE ? 0.12 * swell : 0.12 + 0.88 * smooth(Math.min(1, (age - RISE) / CARRY));
        pos.lerpVectors(start, dest, e);
        wave.position.copy(pos);
        const fade = age > LAND ? Math.max(0, 1 - (age - LAND) / 0.05) : 1;
        wave.scale.set(scale, scale * (0.3 + 0.9 * swell), scale * (0.6 + 0.4 * swell));
        waveMat.opacity = 0.55 * fade;
        coreMat.opacity = 0.35 * fade;
        // A crest of spray flying off its top as it runs.
        spray += dt * 80;
        const n = Math.floor(spray);
        spray -= n;
        if (n > 0 && age > RISE * 0.5) {
          const top = pos.clone().addScaledVector(up, 0.75 * scale).addScaledVector(dir, 0.3);
          ctx.particles.emit({ shape: { kind: "sphere", at: top, radius: 0.35 * scale }, texture: "droplet", burst: n, direction: dir.clone().add(up).normalize(), spread: 0.8, speed: [0.8, 2.2], gravity: 5, lifetime: [0.3, 0.6], size: [0.16, 0.05], color: [FOAM, SEA] });
        }
      } else wave.visible = false;

      if (!landed && age >= LAND) {
        landed = true;
        ctx.strikeAll();
        ctx.sound("crash", dest);
        ctx.after(0.05, () => ctx.sound(faint ? "wash" : "crunch", dest));
        ctx.fx.ring(dest.clone().setY(dest.y + 0.08), faint ? 0.7 : 1.4, SEA, 0.35);
        ctx.fx.flash(dest.clone().setY(dest.y + 0.6), SEA, faint ? 0.6 : 1.4);
        ctx.particles.emit({ shape: { kind: "disc", at: dest.clone().setY(dest.y + 0.1), radius: 0.5 * scale }, texture: "droplet", burst: faint ? 14 : 40, direction: up, spread: 1, speed: [2, 5], gravity: 9, lifetime: [0.4, 0.9], size: [0.2, 0.05], color: [FOAM, SEA, DEEP] });
        ctx.particles.emit({ shape: { kind: "disc", at: dest.clone().setY(dest.y + 0.1), radius: 0.7 * scale }, texture: "smoke", blend: "normal", burst: faint ? 3 : 9, direction: up, spread: 1.2, speed: [0.3, 1.2], lifetime: [0.5, 0.9], size: [0.5, 1.4], color: ["#e0f2fe", "#94a3b8"], opacity: [0.5, 0] });
        if (!faint) ctx.particles.emit({ shape: { kind: "disc", at: dest.clone().setY(dest.y + 0.2), radius: 0.5 }, texture: "chip", blend: "normal", burst: 22, direction: up, spread: 1.1, speed: [2, 5.5], gravity: 11, spin: [-8, 8], lifetime: [0.5, 0.9], size: [0.16, 0.1], color: ["#9ca3af", "#52525b"] });
        for (const r of rocks) r.mesh.visible = true;
      }
      if (landed) {
        const t = age - LAND;
        for (const r of rocks) {
          const u = Math.min(1, Math.max(0, (t - r.delay) / 0.12));
          const sink = Math.max(0, (t - 0.8) / 0.6);
          r.mesh.scale.y = Math.max(0.001, smooth(u) * (1 - sink));
        }
      }
      return age < LIFE;
    });

    return () => {
      ctx.remove(wave);
      for (const r of rocks) ctx.remove(r.mesh);
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    };
  },
});

export const sounds = defineSounds({
  // The wave rises: a rushing water swell.
  attack: {
    length: 0.8,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 300, freqTo: 1600, q: 0.9, attack: 0.4, decay: 0.3, gain: 0.3 });
      k.tone(0, { type: "sine", freq: 90, freqTo: 220, attack: 0.3, decay: 0.4, gain: 0.15 });
    },
    play: { gainDb: -4 },
  },
  // A heavy watery crash with a low thump.
  impact: {
    length: 0.9,
    render: (k) => {
      k.noise(0, { filter: "lowpass", freq: 1800, freqTo: 400, decay: 0.5, gain: 0.55 });
      k.noise(0, { filter: "highpass", freq: 3500, decay: 0.3, gain: 0.2 });
      k.tone(0, { type: "sine", freq: 140, freqTo: 40, decay: 0.35, gain: 0.4 });
    },
    play: { reverb: 0.25 },
  },
  // A softer wash.
  miss: {
    length: 0.6,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 900, freqTo: 400, q: 0.8, attack: 0.08, decay: 0.35, gain: 0.2 });
    },
  },
  cues: {
    surge: {
      length: 0.8,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 250, freqTo: 1800, q: 1, attack: 0.45, decay: 0.25, gain: 0.3 });
        for (let i = 0; i < 6; i++) k.tone(0.1 + i * 0.06, { type: "sine", freq: 400 + k.rnd() * 500, freqTo: 900 + k.rnd() * 400, decay: 0.05, gain: 0.05 });
      },
      play: { gainDb: -5 },
    },
    crash: {
      length: 1,
      render: (k) => {
        k.noise(0, { filter: "lowpass", freq: 2200, freqTo: 300, decay: 0.55, gain: 0.5 });
        k.noise(0.02, { filter: "highpass", freq: 4000, decay: 0.35, gain: 0.18 });
      },
      play: { reverb: 0.2 },
    },
    crunch: {
      length: 0.6,
      render: (k) => {
        k.tone(0, { type: "sine", freq: 110, freqTo: 45, decay: 0.2, gain: 0.35 });
        for (let i = 0; i < 6; i++) k.noise(i * 0.025 + k.rnd() * 0.02, { filter: "bandpass", freq: 700 + k.rnd() * 1800, q: 2.5, decay: 0.05, gain: 0.28 });
        k.noise(0.1, { filter: "bandpass", freq: 1500, q: 1, decay: 0.25, gain: 0.12 });
      },
    },
    wash: {
      length: 0.6,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 1000, freqTo: 450, q: 0.8, attack: 0.05, decay: 0.35, gain: 0.18 });
      },
    },
  },
});
