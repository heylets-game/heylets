// Dashed Upon the Rocks (Warlock): a green-blue wave rises under the enemy, catches them up and hurls them away along
// the line the Warlock picked, ending in a crash of spray where they land.
// The rules choose the line (an aimed push, any way round) and tell the move the hexes the target crossed
// (`target.shove.path`), so the wave runs over exactly those hex centres, from the target's own hex to the one they land
// on (two hexes, one on a save); with no word of it (a toolbox that does not fake one) it runs straight away from the
// caster as far as the push goes. On a save the wave is small. Struck together as it crashes down.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const SEA = "#7dd3fc";
const DEEP = "#1d6fa5";
const FOAM = "#ffffff";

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
    // The middle of the hex itself (ctx.hexPoint with no lift), so the wave sits on the hex the target stands on, not a step off it.
    const start = (target ? ctx.hexPoint(target.hex) : ctx.aimedGround ?? ctx.areaCentre).clone();
    const aimedHex = ctx.pointed ?? target?.hex ?? ctx.caster.hex;
    const step = ctx.hexPoint({ q: aimedHex.q + 1, r: aimedHex.r }).distanceTo(ctx.hexPoint(aimedHex)) || 1.7;
    // The way the rules sent them: over the middle of every hex they crossed, the last where they ended; else straight away from the caster, as far as the push goes.
    const shove = target?.shove?.to ? target.shove : null;
    const scale = faint ? 0.6 : 1;
    const away = start.clone().sub(ctx.caster.ground).setY(0);
    if (away.lengthSq() < 1e-4) away.set(1, 0, 0);
    away.normalize();
    // One that held its ground (a save made, no push told) is not carried: the wave rises under them and breaks where they stand.
    const held = faint && !shove && ctx.told;
    const route: THREE.Vector3[] = [start, ...(shove ? shove.path.map((h) => ctx.hexPoint(h)) : held ? [] : [start.clone().addScaledVector(away, step * (faint ? 1 : 2))])];
    const dest = route[route.length - 1]!;
    // How far along the route each leg ends, so the wave can run its whole length and face the way of the leg it is on.
    const ends: number[] = [];
    let total = 0;
    for (let i = 1; i < route.length; i++) ends.push((total += route[i]!.distanceTo(route[i - 1]!)));
    const headingOf = (i: number) => route[i + 1]!.clone().sub(route[i]!).setY(0).normalize();
    const dir = total > 1e-4 ? headingOf(0) : away.clone();
    const along = (e: number, out: THREE.Vector3, face: THREE.Vector3) => {
      const d = e * total;
      let i = 0;
      while (i < ends.length - 1 && d > ends[i]!) i++;
      const from = i === 0 ? 0 : ends[i - 1]!;
      if (total > 1e-4) out.lerpVectors(route[i]!, route[i + 1]!, Math.min(1, Math.max(0, (d - from) / Math.max(1e-4, ends[i]! - from))));
      else out.copy(route[0]!);
      face.copy(total > 1e-4 ? headingOf(i) : dir);
    };
    const facing = dir.clone();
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
    wave.rotation.y = Math.atan2(dir.x, dir.z);
    wave.position.copy(start);
    wave.visible = false;
    ctx.add(wave);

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
        along(e, pos, facing);
        wave.position.copy(pos);
        wave.rotation.y = Math.atan2(facing.x, facing.z);
        const fade = age > LAND ? Math.max(0, 1 - (age - LAND) / 0.05) : 1;
        wave.scale.set(scale, scale * (0.3 + 0.9 * swell), scale * (0.6 + 0.4 * swell));
        waveMat.opacity = 0.55 * fade;
        coreMat.opacity = 0.35 * fade;
        // A crest of spray flying off its top as it runs.
        spray += dt * 80;
        const n = Math.floor(spray);
        spray -= n;
        if (n > 0 && age > RISE * 0.5) {
          const top = pos.clone().addScaledVector(up, 0.75 * scale).addScaledVector(facing, 0.3);
          ctx.particles.emit({ shape: { kind: "sphere", at: top, radius: 0.35 * scale }, texture: "droplet", burst: n, direction: facing.clone().add(up).normalize(), spread: 0.8, speed: [0.8, 2.2], gravity: 5, lifetime: [0.3, 0.6], size: [0.16, 0.05], color: [FOAM, SEA] });
        }
      } else wave.visible = false;

      if (!landed && age >= LAND) {
        landed = true;
        ctx.strikeAll();
        ctx.sound("crash", dest);
        if (faint) ctx.after(0.05, () => ctx.sound("wash", dest));
        ctx.fx.ring(dest.clone().setY(dest.y + 0.08), faint ? 0.7 : 1.4, SEA, 0.35);
        ctx.fx.flash(dest.clone().setY(dest.y + 0.6), SEA, faint ? 0.6 : 1.4);
        ctx.particles.emit({ shape: { kind: "disc", at: dest.clone().setY(dest.y + 0.1), radius: 0.5 * scale }, texture: "droplet", burst: faint ? 14 : 40, direction: up, spread: 1, speed: [2, 5], gravity: 9, lifetime: [0.4, 0.9], size: [0.2, 0.05], color: [FOAM, SEA, DEEP] });
        ctx.particles.emit({ shape: { kind: "disc", at: dest.clone().setY(dest.y + 0.1), radius: 0.7 * scale }, texture: "smoke", blend: "normal", burst: faint ? 3 : 9, direction: up, spread: 1.2, speed: [0.3, 1.2], lifetime: [0.5, 0.9], size: [0.5, 1.4], color: ["#e0f2fe", "#94a3b8"], opacity: [0.5, 0] });
      }
      return age < LIFE;
    });

    return () => {
      ctx.remove(wave);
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
    wash: {
      length: 0.6,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 1000, freqTo: 450, q: 0.8, attack: 0.05, decay: 0.35, gain: 0.18 });
      },
    },
  },
});
