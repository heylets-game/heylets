// Deluge (Druid): a heavy slate cloud swells low over the WHOLE area, then bursts: a solid torrent, a thick falling
// curtain of water, slams down over every hex at once, with a splash crown, rings of water slopping out over the edge of
// the area, and spray and mist billowing. Everyone there is struck together as it lands. The torrent thins to a heavy
// drizzle as the cloud breaks up, leaving a sheen and ripples. A focused vertical pour, unlike Hurricane's wide storm.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const SEA = "#38bdf8";
const FOAM = "#ffffff";
const PALE = "#bfe9ff";
const DEEP = "#1e5b86";
const SLATE = "#4a5a6e";
const DARK = "#2b3645";

const SWELL = 0.55; // the cloud swells before it bursts
const POUR = 0.7; // the full torrent
const DRIZZLE = 0.6; // it thins out
const TOP = 2.6; // the cloud's height

export const move = defineMove({
  gesture: "cast",
  strikes: "manual",
  lasts: 2.4,
  play(ctx) {
    const centre = ctx.areaCentre.clone();
    const radius = ctx.areaRadius + 0.6;
    const down = new THREE.Vector3(0, -1, 0);
    const ground = (y = 0.08) => centre.clone().add(new THREE.Vector3(0, y, 0));

    // 1. The cloud swells, dark and heavy, low over every hex.
    ctx.sound("rumble", centre);
    ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [TOP - 0.3, TOP + 0.3] }, texture: "smoke", blend: "normal", burst: 2, rate: 7, duration: SWELL + POUR, speed: [0, 0.3], turbulence: 0.3, lifetime: [0.7, 1.1], size: [0.5, 1.4, 1.6], spin: [-0.4, 0.4], color: [SLATE, DARK, DARK], opacity: [0, 0.85, 0.7, 0] });
    ctx.particles.emit({ shape: { kind: "point", at: ctx.caster.hand.clone() }, texture: "droplet", burst: 10, speed: [1, 3], spread: 1.4, gravity: 6, lifetime: [0.3, 0.5], size: [0.14, 0.05], color: [FOAM, SEA] });

    // The torrent: a solid translucent curtain of water, a tube the width of the area falling from the cloud.
    const height = TOP;
    const tubeGeo = new THREE.CylinderGeometry(radius * 0.95, radius, height, 28, 1, true);
    const tubeMat = new THREE.MeshBasicMaterial({ color: SEA, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const tube = new THREE.Mesh(tubeGeo, tubeMat);
    tube.position.copy(centre).add(new THREE.Vector3(0, height / 2, 0));
    tube.visible = false;
    ctx.add(tube);

    // The pooled sheen on the ground, with ripples.
    const sheenGeo = new THREE.CircleGeometry(radius, 36);
    sheenGeo.rotateX(-Math.PI / 2);
    const sheenMat = new THREE.MeshBasicMaterial({ color: PALE, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const sheen = new THREE.Mesh(sheenGeo, sheenMat);
    sheen.position.copy(ground(0.07));
    sheen.visible = false;
    ctx.add(sheen);

    const top: [number, number] = [TOP - 0.2, TOP];

    // 2. The burst: the torrent slams down over the whole area.
    ctx.after(SWELL, () => {
      tube.visible = true;
      sheen.visible = true;
      ctx.sound("crash", centre);
      // Thick falling water: dense long streaks and droplets straight down over every hex.
      ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: top }, texture: "streak", burst: 8, rate: 70, duration: POUR, direction: down.clone(), spread: 0.03, speed: [13, 18], lifetime: [0.16, 0.24], size: [1.5, 0.12], color: [FOAM, SEA], opacity: [0, 1, 0.9] });
      ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: top }, texture: "droplet", burst: 6, rate: 50, duration: POUR, direction: down.clone(), spread: 0.06, speed: [10, 15], lifetime: [0.18, 0.28], size: [0.2, 0.16], color: [PALE, SEA] });
      // Splash crown and spray at the foot of it, mist billowing.
      ctx.after(0.1, () => {
        ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [0.05, 0.2] }, texture: "droplet", burst: 4, rate: 40, duration: POUR, direction: new THREE.Vector3(0, 1, 0), spread: 0.9, speed: [2, 5], gravity: 11, lifetime: [0.3, 0.6], size: [0.18, 0.06], color: [FOAM, SEA] });
        ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [0.05, 0.5] }, texture: "smoke", blend: "normal", burst: 1, rate: 12, duration: POUR + 0.3, speed: [0.3, 1], outward: [0.3, 1.2], rise: 0.5, lifetime: [0.6, 1], size: [0.4, 1.2], color: ["#eaf8ff", PALE], opacity: [0, 0.4, 0] });
      });
      // The moment it lands: everyone struck together, ground waves out over the edge.
      ctx.after(0.12, () => {
        ctx.strikeAll();
        ctx.sound("slosh", centre);
        ctx.fx.ring(centre, radius * 1.1, SEA, 0.5);
        ctx.after(0.12, () => ctx.fx.ring(centre, radius * 1.5, PALE, 0.6));
        ctx.after(0.26, () => ctx.fx.ring(centre, radius * 1.9, FOAM, 0.7));
        ctx.fx.flash(ground(0.5), PALE, 3);
        ctx.particles.emit({ shape: { kind: "disc", at: ground(), radius: Math.max(0.5, radius * 0.5) }, texture: "ring", flat: true, burst: 6, outward: [1.5, 3.5], speed: 0, drag: 0.8, lifetime: [0.6, 1], size: [0.3, 1.4], color: [FOAM, SEA], opacity: [0.8, 0.5, 0] });
        ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [0.1, 0.3] }, texture: "droplet", burst: 10, direction: new THREE.Vector3(0, 1, 0), spread: 1.1, speed: [3, 6], gravity: 10, lifetime: [0.4, 0.8], size: [0.22, 0.06], color: [FOAM, SEA] });
        for (const t of ctx.targets) {
          ctx.particles.emit({ shape: { kind: "point", at: t.chest.clone() }, texture: "droplet", burst: 16, speed: [2, 5], spread: Math.PI, gravity: 8, lifetime: [0.3, 0.6], size: [0.2, 0.06], color: [FOAM, SEA] });
        }
      });
    });

    // 3. It thins to a heavy drizzle and the cloud breaks up.
    ctx.after(SWELL + POUR, () => {
      ctx.sound("drip", centre);
      ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: top }, texture: "droplet", burst: 2, rate: 22, duration: DRIZZLE, direction: down.clone(), spread: 0.05, speed: [8, 11], lifetime: [0.25, 0.35], size: [0.14, 0.1], color: [PALE, SEA] });
      ctx.particles.emit({ shape: { kind: "disc", at: ground(), radius: Math.max(0.5, radius * 0.9) }, texture: "ring", flat: true, burst: 2, rate: 10, duration: DRIZZLE, speed: 0, lifetime: [0.5, 0.8], size: [0.1, 0.5], color: [FOAM, PALE], opacity: [0.7, 0.4, 0] });
    });

    ctx.every((_dt, age) => {
      const p = age - SWELL;
      // The curtain grows in on the burst, thins to nothing as the drizzle begins.
      const rise = p < 0 ? 0 : Math.min(1, p / 0.1);
      const thin = p < POUR ? 1 : Math.max(0, 1 - (p - POUR) / 0.25);
      const flicker = 0.85 + 0.15 * Math.sin(age * 55);
      tubeMat.opacity = 0.34 * rise * thin * flicker;
      tube.scale.set(1, rise, 1);
      tube.position.y = centre.y + (height * rise) / 2;
      const fade = p < 0 ? 0 : Math.max(0, 1 - Math.max(0, p - POUR) / (DRIZZLE + 0.3));
      sheenMat.opacity = 0.32 * Math.min(1, p / 0.2) * fade;
      return p < POUR + DRIZZLE + 0.3;
    });

    return () => {
      ctx.remove(tube);
      ctx.remove(sheen);
      tubeGeo.dispose();
      tubeMat.dispose();
      sheenGeo.dispose();
      sheenMat.dispose();
    };
  },
});

export const sounds = defineSounds({
  // The cast: water gathering.
  attack: {
    length: 0.6,
    render: (k) => {
      k.noise(0, { filter: "lowpass", freq: 500, freqTo: 1400, attack: 0.3, decay: 0.25, gain: 0.3 });
      k.tone(0, { type: "sine", freq: 220, freqTo: 420, attack: 0.3, decay: 0.25, gain: 0.08 });
    },
    play: { gainDb: -6 },
  },
  // A heavy wet slam on them.
  impact: {
    length: 0.8,
    render: (k) => {
      k.noise(0, { filter: "lowpass", freq: 1800, freqTo: 400, decay: 0.45, gain: 0.5 });
      k.noise(0.02, { filter: "bandpass", freq: 2600 * k.wobble(0.1), q: 0.8, decay: 0.3, gain: 0.3 });
      k.tone(0, { type: "sine", freq: 120, freqTo: 60, decay: 0.3, gain: 0.25 });
    },
    play: { reverb: 0.3 },
  },
  miss: {
    length: 0.5,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 2200, q: 0.8, decay: 0.3, gain: 0.25 });
    },
    play: { reverb: 0.3 },
  },
  cues: {
    // A low rumbling swell of the cloud.
    rumble: {
      length: 0.9,
      render: (k) => {
        k.noise(0, { filter: "lowpass", freq: 160, freqTo: 320, attack: 0.5, decay: 0.35, gain: 0.5 });
        k.tone(0, { type: "sawtooth", freq: 52 * k.wobble(0.04), freqTo: 70, attack: 0.5, decay: 0.35, gain: 0.1 });
      },
      play: { reverb: 0.4 },
    },
    // A huge crashing waterfall roar as it slams down.
    crash: {
      length: 1.5,
      render: (k) => {
        k.noise(0, { filter: "lowpass", freq: 2400, attack: 0.04, decay: 1.3, gain: 0.55 });
        k.noise(0, { filter: "bandpass", freq: 1200, q: 0.5, attack: 0.05, decay: 1.2, gain: 0.35 });
        k.noise(0.02, { filter: "highpass", freq: 5000, attack: 0.05, decay: 0.9, gain: 0.2 });
        k.tone(0, { type: "sine", freq: 90, freqTo: 45, decay: 0.5, gain: 0.3 });
      },
      play: { reverb: 0.4 },
    },
    // Heavy splashing slosh as the water spreads.
    slosh: {
      length: 1.0,
      render: (k) => {
        for (let i = 0; i < 6; i++) k.noise(i * 0.09 + k.rnd() * 0.04, { filter: "bandpass", freq: 700 + k.rnd() * 900, freqTo: 300, q: 1.5, decay: 0.2, gain: 0.3 });
        k.noise(0, { filter: "lowpass", freq: 900, decay: 0.7, gain: 0.3 });
      },
      play: { reverb: 0.4 },
    },
    // Dripping as it thins.
    drip: {
      length: 1.2,
      render: (k) => {
        for (let i = 0; i < 9; i++) {
          const at = i * 0.11 + k.rnd() * 0.06;
          k.tone(at, { type: "sine", freq: 1200 + k.rnd() * 900, freqTo: 600, decay: 0.07, gain: 0.1 });
          k.noise(at, { filter: "bandpass", freq: 3000 + k.rnd() * 2000, q: 4, decay: 0.03, gain: 0.08 });
        }
      },
      play: { reverb: 0.5 },
    },
  },
});
