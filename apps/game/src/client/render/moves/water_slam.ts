// Water Slam (Druid, in Water Elemental Form): the elemental's crushing overhead blow. The rig rears up and crashes
// down (gesture "blow"); as it lands a huge fist of water drops from above onto the target, bursts into a crown
// splash with a ring of foam rolling out along the ground, sheets of spray and flung chunks, and leaves a dark wet
// splat that fades. On a miss the fist smashes into the ground beside them, smaller.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const SEA = "#4fc3f7";
const FOAM = "#ffffff";
const PALE = "#c8efff";
const DEEP = "#1a6a95";

const FALL = 0.16; // the fist drops
const LIFE = 0.8;

export const move = defineMove({
  gesture: "blow",
  strikes: "manual",
  lasts: 1.6,
  play(ctx) {
    const target = ctx.targets[0];
    const hit = !target || (target.outcome !== "missed" && target.outcome !== "saved");
    const scale = hit ? 1 : 0.65;
    const base = (ctx.aimedGround ?? target?.ground ?? ctx.caster.ground).clone();
    // A miss lands beside them, away from the caster.
    const away = base.clone().sub(ctx.caster.ground).setY(0);
    if (away.lengthSq() < 1e-4) away.set(1, 0, 0);
    away.normalize();
    const at = hit ? base : base.clone().add(away.clone().multiplyScalar(0.7)).add(new THREE.Vector3(-away.z, 0, away.x).multiplyScalar(0.35));
    const ground = (y = 0.06) => at.clone().add(new THREE.Vector3(0, y, 0));
    const up = new THREE.Vector3(0, 1, 0);

    // The fist: a heavy mass of water, a flat palm with a row of knuckles, hung over the target.
    const group = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: SEA, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const geos: THREE.BufferGeometry[] = [];
    const part = (geo: THREE.BufferGeometry, x: number, y: number, z: number) => {
      geos.push(geo);
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      group.add(m);
    };
    part(new THREE.SphereGeometry(0.62, 18, 14), 0, 0, 0);
    for (let i = 0; i < 4; i++) part(new THREE.SphereGeometry(0.22, 12, 10), (i - 1.5) * 0.3, -0.5, 0.18);
    part(new THREE.SphereGeometry(0.3, 12, 10), 0, 0.5, -0.1);
    group.scale.setScalar(scale);
    group.rotation.y = Math.atan2(away.x, away.z);
    const top = 3;
    group.position.copy(at).add(new THREE.Vector3(0, top, 0));
    ctx.add(group);

    // The wet splat on the ground: a dark sheen with a pale rim, fading.
    const splatGeo = new THREE.CircleGeometry(1.05 * scale, 32);
    splatGeo.rotateX(-Math.PI / 2);
    const splatMat = new THREE.MeshBasicMaterial({ color: DEEP, transparent: true, opacity: 0, depthWrite: false });
    const splat = new THREE.Mesh(splatGeo, splatMat);
    splat.position.copy(ground(0.05));
    splat.visible = false;
    ctx.add(splat);

    ctx.sound("whoosh", at);
    // Water streaming off the fist as it falls.
    ctx.particles.emit({ shape: { kind: "disc", at: at.clone().add(new THREE.Vector3(0, top, 0)), radius: 0.4 * scale }, texture: "streak", rate: 90, duration: FALL, direction: new THREE.Vector3(0, 1, 0), spread: 0.2, speed: [2, 5], lifetime: [0.1, 0.18], size: [0.9, 0.1], color: [FOAM, SEA], opacity: [0.8, 0] });

    ctx.after(FALL, () => {
      group.visible = false;
      splat.visible = true;
      ctx.sound("crash", at);
      ctx.after(0.1, () => ctx.sound("patter", at));
      ctx.strikeAll();

      const crown = { shape: { kind: "ring" as const, at: ground(0.1), radius: 0.35 * scale, width: 0.2 }, texture: "droplet" as const };
      // Crown splash all round: a thick wall of water thrown up and out.
      ctx.particles.emit({ ...crown, burst: Math.round(46 * scale), direction: up.clone(), spread: 0.55, speed: [3, 7 * scale + 1], outward: [1.5, 3.5], gravity: 13, lifetime: [0.4, 0.8], size: [0.3, 0.08], color: [FOAM, SEA, DEEP] });
      // Sheets of spray.
      ctx.particles.emit({ shape: { kind: "ring", at: ground(0.15), radius: 0.4 * scale, width: 0.3 }, texture: "streak", burst: Math.round(26 * scale), direction: up.clone(), spread: 1.2, outward: [3, 6], speed: [1, 4], gravity: 9, lifetime: [0.25, 0.5], size: [1, 0.1], color: [FOAM, PALE], opacity: [0.9, 0.5, 0] });
      ctx.particles.emit({ shape: { kind: "disc", at: ground(0.2), radius: 0.5 * scale }, texture: "smoke", blend: "normal", burst: 8, speed: [0.3, 1], outward: [0.8, 2], rise: 0.6, lifetime: [0.5, 0.9], size: [0.5, 1.5], color: ["#eaf8ff", PALE], opacity: [0, 0.45, 0] });
      // A few chunks of water flung off the splash.
      ctx.particles.emit({ shape: { kind: "point", at: ground(0.3) }, texture: "bubble", burst: hit ? 9 : 5, direction: up.clone(), spread: 1.1, speed: [4, 8], outward: [0.5, 2.5], gravity: 15, lifetime: [0.5, 0.9], size: [0.34, 0.2], color: [PALE, SEA], opacity: [1, 1, 0.3] });
      // Foam ring rolling outward along the ground.
      ctx.particles.emit({ shape: { kind: "disc", at: ground(0.07), radius: 0.3 * scale }, texture: "ring", flat: true, burst: 5, speed: 0, outward: [2, 4.5], drag: 0.5, lifetime: [0.5, 0.8], size: [0.5, 2.4 * scale], color: [FOAM, SEA], opacity: [0.9, 0.5, 0] });
      ctx.fx.ring(at, 1.3 * scale, FOAM, 0.5);
      ctx.after(0.1, () => ctx.fx.ring(at, 2.2 * scale, SEA, 0.6));
      ctx.fx.flash(ground(0.4), PALE, 2 * scale);
    });

    ctx.every((_dt, age) => {
      if (age < FALL) {
        const t = age / FALL;
        group.position.y = at.y + top * (1 - t * t) + 0.5 * t * t;
        mat.opacity = 0.55 * Math.min(1, age / 0.04);
        // Stretches as it falls.
        group.scale.set(scale * (1 - 0.15 * t), scale * (1 + 0.35 * t), scale * (1 - 0.15 * t));
      } else {
        const p = age - FALL;
        const k = Math.min(1, p / 0.06);
        splatMat.opacity = 0.5 * k * Math.max(0, 1 - Math.max(0, p - 0.15) / (LIFE - FALL - 0.15));
        splat.scale.setScalar(0.6 + 0.4 * k);
      }
      return age < LIFE;
    });

    return () => {
      ctx.remove(group);
      ctx.remove(splat);
      for (const g of geos) g.dispose();
      mat.dispose();
      splatGeo.dispose();
      splatMat.dispose();
    };
  },
});

export const sounds = defineSounds({
  // The elemental rears up: water gathering.
  attack: {
    length: 0.5,
    render: (k) => {
      k.noise(0, { filter: "lowpass", freq: 400, freqTo: 1300, attack: 0.25, decay: 0.2, gain: 0.3 });
      k.tone(0, { type: "sine", freq: 110, freqTo: 180, attack: 0.25, decay: 0.2, gain: 0.1 });
    },
    play: { gainDb: -6 },
  },
  // A huge wet slap with a low thump, then falling water.
  impact: {
    length: 1,
    render: (k) => {
      k.noise(0, { filter: "lowpass", freq: 2200, freqTo: 350, decay: 0.4, gain: 0.55 });
      k.noise(0.01, { filter: "bandpass", freq: 3000 * k.wobble(0.1), q: 0.7, decay: 0.25, gain: 0.3 });
      k.tone(0, { type: "sine", freq: 95, freqTo: 40, decay: 0.4, gain: 0.4 });
      for (let i = 0; i < 6; i++) k.noise(0.2 + i * 0.07 + k.rnd() * 0.04, { filter: "bandpass", freq: 2500 + k.rnd() * 2500, q: 2, decay: 0.07, gain: 0.1 });
    },
    play: { reverb: 0.3 },
  },
  // It smashes into the ground beside them.
  miss: {
    length: 0.8,
    render: (k) => {
      k.noise(0, { filter: "lowpass", freq: 1800, freqTo: 350, decay: 0.3, gain: 0.4 });
      k.tone(0, { type: "sine", freq: 90, freqTo: 45, decay: 0.3, gain: 0.25 });
      for (let i = 0; i < 4; i++) k.noise(0.15 + i * 0.07, { filter: "bandpass", freq: 2500 + k.rnd() * 2000, q: 2, decay: 0.07, gain: 0.08 });
    },
    play: { reverb: 0.3 },
  },
  cues: {
    // A deep watery whoosh as it comes down.
    whoosh: {
      length: 0.4,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 300, freqTo: 1500, q: 0.8, attack: 0.1, decay: 0.08, gain: 0.4 });
        k.tone(0, { type: "sine", freq: 160, freqTo: 70, attack: 0.1, decay: 0.1, gain: 0.12 });
      },
    },
    // The crash itself.
    crash: {
      length: 0.7,
      render: (k) => {
        k.noise(0, { filter: "lowpass", freq: 1500, freqTo: 300, decay: 0.4, gain: 0.35 });
        k.tone(0, { type: "sine", freq: 80, freqTo: 38, decay: 0.45, gain: 0.35 });
      },
      play: { gainDb: -4 },
    },
    // Water splattering down after.
    patter: {
      length: 0.7,
      render: (k) => {
        for (let i = 0; i < 9; i++) k.noise(i * 0.05 + k.rnd() * 0.03, { filter: "bandpass", freq: 2000 + k.rnd() * 3000, q: 2.5, decay: 0.06, gain: 0.1 * (1 - i / 12) });
      },
      play: { reverb: 0.3 },
    },
  },
});
