// Snowstorm (Mage): the Mage sweeps an arm and a low grey-white snow cloud billows in over the WHOLE area, then a blast
// of driving snow crosses every hex at once from the Mage's side (flakes, white wind streaks) while rime creeps out
// over the ground from the centre to the edges. Everyone inside is struck together as the blast covers them, a puff of
// snow bursting off each. The cast's extra density then thins out, handing over to the lasting snow drawn by
// render/TacticsLayer.ts. (Those that fail get the Frozen look, render/conditions/frozen.ts.)
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const SNOW = "#eef7ff";
const SHADOW = "#9fc0e0";
const GREY = "#c9d6e4";

const GATHER = 0.35; // the cloud billows in before the blast
const SHOW = 1.2; // how long the rime lingers after the blast

export const move = defineMove({
  gesture: "burst",
  strikes: "manual",
  lasts: 2,
  play(ctx) {
    const from = ctx.caster.ground.clone();
    const centre = ctx.areaCentre.clone();
    const dir = ctx.facing.clone().setY(0);
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
    dir.normalize();
    const yaw = Math.atan2(dir.x, dir.z);
    const radius = ctx.areaRadius + 0.9;

    // 1. The cloud: low puffs of grey-white smoke billowing in over every hex.
    ctx.sound("howl", from);
    ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [1.5, 2.2] }, texture: "smoke", blend: "normal", burst: 2, rate: 4, duration: GATHER + 0.5, speed: [0, 0.3], turbulence: 0.3, lifetime: [0.8, 1.3], size: [0.5, 1.5, 1.6], spin: [-0.4, 0.4], color: [GREY, SNOW, SHADOW], opacity: [0, 0.6, 0] });
    ctx.particles.emit({ shape: { kind: "point", at: ctx.caster.hand.clone() }, texture: "flake", burst: 14, speed: [1, 3], spread: 1.2, direction: dir.clone(), lifetime: [0.3, 0.5], size: [0.1, 0.05], color: SNOW });

    // The rime: a pale disc on the ground that creeps from the centre to the edges.
    const rimeGeo = new THREE.CircleGeometry(radius, 36);
    rimeGeo.rotateX(-Math.PI / 2);
    const rimeMat = new THREE.MeshBasicMaterial({ color: SNOW, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const rime = new THREE.Mesh(rimeGeo, rimeMat);
    rime.position.copy(centre).add(new THREE.Vector3(0, 0.07, 0));
    rime.visible = false;
    ctx.add(rime);

    // 2. The blast: driving snow crosses the whole area; everyone is struck together.
    ctx.after(GATHER, () => {
      ctx.strikeAll();
      ctx.sound("rush", centre);
      ctx.after(0.15, () => ctx.sound("frost", centre));
      rime.visible = true;
      ctx.fx.ring(centre, radius, SNOW, 0.5);
      // A dense wall of flakes and wind streaks crossing every hex, blown away from the Mage.
      ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [0.1, 1.8] }, texture: "flake", burst: 14, rate: 12, duration: 0.6, direction: dir.clone(), spread: 0.35, speed: [4, 8], turbulence: 0.8, lifetime: [0.4, 0.8], size: [0.12, 0.05], spin: [-4, 4], color: [SNOW, "#ffffff"] });
      ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [0.2, 1.5] }, texture: "streak", burst: 4, rate: 6, duration: 0.5, direction: dir.clone(), spread: 0.15, speed: [8, 13], lifetime: [0.2, 0.4], size: [0.8, 0.08], angle: yaw, color: ["#ffffff", SHADOW], opacity: [0, 1, 0] });
      // Frost creeping out over the ground, from the centre.
      ctx.particles.emit({ shape: { kind: "disc", at: centre.clone().add(new THREE.Vector3(0, 0.08, 0)), radius: 0.4 }, texture: "sparkle", flat: true, burst: 40, outward: [0.8, 2.6], speed: 0, drag: 1, lifetime: [0.6, 1.1], size: [0.1, 0.25, 0.05], spin: [-1, 1], color: [SNOW, SHADOW], opacity: [0, 1, 0] });
      // A puff of snow off each enemy, together.
      for (const t of ctx.targets) {
        const at = t.chest.clone();
        ctx.particles.emit({ shape: { kind: "point", at }, texture: "smoke", blend: "normal", burst: 6, speed: [0.5, 1.5], spread: Math.PI, lifetime: [0.4, 0.7], size: [0.2, 0.7], color: [SNOW, GREY], opacity: [0.9, 0] });
        ctx.particles.emit({ shape: { kind: "point", at }, texture: "flake", burst: 10, speed: [1.5, 3.5], spread: Math.PI, gravity: 2, lifetime: [0.4, 0.8], size: [0.1, 0.04], color: SNOW });
      }
      // 3. The cast's extra density thins out, handing over to the lasting weather.
      ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [0.4, 2] }, texture: "flake", burst: 0, rate: 6, duration: 0.8, speed: [0.2, 0.8], gravity: 1, turbulence: 0.6, lifetime: [0.8, 1.2], size: [0.1, 0.05], color: SNOW, opacity: [0, 1, 0] });
    });

    ctx.every((_dt, age) => {
      const t = age - GATHER;
      if (t < 0) return true;
      const creep = Math.min(1, t / 0.5);
      const s = 0.1 + 0.9 * (1 - (1 - creep) ** 3);
      rime.scale.set(s, 1, s);
      rimeMat.opacity = 0.28 * Math.max(0, 1 - Math.max(0, t - 0.3) / (SHOW - 0.3));
      return t < SHOW;
    });

    return () => {
      ctx.remove(rime);
      rimeGeo.dispose();
      rimeMat.dispose();
    };
  },
});

export const sounds = defineSounds({
  attack: {
    length: 0.5,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 1200, freqTo: 3000, q: 1.5, attack: 0.25, decay: 0.2, gain: 0.2 });
    },
    play: { gainDb: -8 },
  },
  // Driving snow and a brittle crackle as the blast covers them.
  impact: {
    length: 0.7,
    render: (k) => {
      k.noise(0, { filter: "highpass", freq: 4500, decay: 0.3, gain: 0.25 });
      k.noise(0.03, { filter: "bandpass", freq: 3200 * k.wobble(0.1), q: 3, decay: 0.08, gain: 0.3 });
      k.tone(0.08, { type: "sine", freq: 2600 * k.wobble(0.05), decay: 0.25, gain: 0.07 });
    },
    play: { reverb: 0.3 },
  },
  miss: {
    length: 0.5,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 2000, freqTo: 900, q: 1, decay: 0.35, gain: 0.2 });
    },
    play: { reverb: 0.3 },
  },
  cues: {
    // A cold rising howl of wind.
    howl: {
      length: 1.0,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 350, freqTo: 1100, q: 4, attack: 0.5, decay: 0.4, gain: 0.35 });
        k.tone(0, { type: "sine", freq: 300 * k.wobble(0.03), freqTo: 620, attack: 0.5, decay: 0.4, gain: 0.07 });
      },
      play: { reverb: 0.4 },
    },
    // A hissing rush of driving snow across the area.
    rush: {
      length: 1.0,
      render: (k) => {
        k.noise(0, { filter: "highpass", freq: 3000, freqTo: 6500, attack: 0.1, decay: 0.7, gain: 0.35 });
        k.noise(0, { filter: "bandpass", freq: 1800, freqTo: 900, q: 0.7, attack: 0.05, decay: 0.6, gain: 0.3 });
      },
      play: { reverb: 0.4 },
    },
    // A brittle crackle of frost forming.
    frost: {
      length: 1.0,
      render: (k) => {
        for (let i = 0; i < 9; i++) {
          k.noise(i * 0.07 + k.rnd() * 0.04, { filter: "bandpass", freq: 3500 + k.rnd() * 3500, q: 5, decay: 0.04, gain: 0.25 });
        }
        k.tone(0.05, { type: "sine", freq: 3200 * k.wobble(0.05), decay: 0.5, gain: 0.05 });
      },
      play: { reverb: 0.5, gainDb: -3 },
    },
  },
});
