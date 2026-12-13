// Hurricane (Mage): a storm summoned. Heavy bruise-grey cloud roils in and spins together over the WHOLE area, the sky
// darkening under it, lightning flickering soft inside the cloud; then a forked bolt cracks to the ground in the middle
// and the rain slams down across every hex at once in slanting sheets, splashes bursting up all over the area, spray
// whipped round in a ring and a sheen of water spreading over the ground. Everyone in it is struck together as the rain
// lands. The cast's extra violence then settles, handing over to the lasting hurricane drawn by render/TacticsLayer.ts
// (a storm cloud of spiral bands wheeling round a calm eye, pouring rain). Those that fail get Reeling, drawn by the view.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const RAIN = "#9fc3d9";
const CLOUD = "#3a4656";
const DARK = "#222c3a";
const WHITE = "#ffffff";
const BOLT = "#eaf4ff";
const UP = new THREE.Vector3(0, 1, 0);

const GATHER = 0.95; // the cloud builds, then the rain slams down
const SETTLE = 1.0; // how long the slam's extra violence takes to die down
const CLOUD_Y = 3.6;

export const move = defineMove({
  gesture: "cast",
  strikes: "manual",
  lasts: 2.4,
  play(ctx) {
    const at = ctx.areaCentre.clone();
    const R = Math.max(2, ctx.areaRadius + 0.8);
    const slant = new THREE.Vector3(0.35, -1, 0.15).normalize();
    const ground = (extra = 0.08) => at.clone().add(new THREE.Vector3(0, extra, 0));

    ctx.sound("gather", at);

    // 1. The cloud: dense dark smoke over every hex, spun together about the middle, with a darkened sky under it.
    const cloudAt = at.clone().setY(at.y + CLOUD_Y);
    ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [CLOUD_Y - 0.5, CLOUD_Y + 0.6] }, texture: "smoke", blend: "normal", burst: 2, rate: 7, duration: GATHER + 0.4, speed: [0, 0.3], swirl: { speed: 1.6, pull: 0, axis: UP, about: cloudAt }, turbulence: 0.4, lifetime: [1, 1.6], size: [0.8, 2.2, 2.4], spin: [-0.5, 0.5], color: [CLOUD, DARK, CLOUD], opacity: [0, 0.75, 0.5] });
    // Wind whipping spray in towards the middle, spinning up into the funnel.
    ctx.particles.emit({ shape: { kind: "ring", at: ground(0.2), radius: R + 0.6, width: 0.5 }, texture: "streak", burst: 0, rate: 40, duration: GATHER, lifetime: [0.3, 0.5], size: [0.5, 0.04], swirl: { speed: 6, pull: 0.6, axis: UP, about: at }, rise: 0.8, color: [RAIN, WHITE] });

    // The gloom: a dark disc over the ground that deepens as the sky darkens.
    const gloomGeo = new THREE.CircleGeometry(R + 0.4, 40);
    gloomGeo.rotateX(-Math.PI / 2);
    const gloomMat = new THREE.MeshBasicMaterial({ color: "#0b121c", transparent: true, opacity: 0, depthWrite: false });
    const gloom = new THREE.Mesh(gloomGeo, gloomMat);
    gloom.position.copy(ground(0.06));
    ctx.add(gloom);

    // The water: a sheen spreading over the hexes as the rain lands.
    const sheenGeo = new THREE.CircleGeometry(R, 40);
    sheenGeo.rotateX(-Math.PI / 2);
    const sheenMat = new THREE.MeshBasicMaterial({ color: RAIN, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const sheen = new THREE.Mesh(sheenGeo, sheenMat);
    sheen.position.copy(ground(0.09));
    sheen.visible = false;
    ctx.add(sheen);

    // A forked bolt, drawn as jagged lines from the cloud to the ground in the middle.
    const boltMat = new THREE.LineBasicMaterial({ color: BOLT, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const boltGeos: THREE.BufferGeometry[] = [];
    const bolt = new THREE.Group();
    bolt.visible = false;
    const jag = (from: THREE.Vector3, to: THREE.Vector3, segs: number, wob: number) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= segs; i++) {
        const p = from.clone().lerp(to, i / segs);
        if (i > 0 && i < segs) p.add(new THREE.Vector3((Math.random() - 0.5) * wob, 0, (Math.random() - 0.5) * wob));
        pts.push(p);
      }
      const g = new THREE.BufferGeometry().setFromPoints(pts);
      boltGeos.push(g);
      bolt.add(new THREE.Line(g, boltMat));
      return pts;
    };
    const top = cloudAt.clone().add(new THREE.Vector3(0.2, -0.3, 0));
    const trunk = jag(top, ground(0.1), 9, 0.9);
    for (const i of [3, 5, 7]) {
      const from = trunk[i]!;
      jag(from, from.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2.4, -(0.8 + Math.random() * 1.1), (Math.random() - 0.5) * 2.4)), 4, 0.5);
    }
    ctx.add(bolt);

    // Soft lightning flashes lighting the cloud from within.
    const inside = () => cloudAt.clone().add(new THREE.Vector3((Math.random() - 0.5) * R, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * R));
    for (const t of [0.3, 0.55, 0.78]) {
      ctx.after(t, () => {
        ctx.fx.flash(inside(), "#bcd6ee", 2.6);
        ctx.particles.emit({ shape: { kind: "point", at: inside() }, texture: "glow", burst: 1, speed: 0, lifetime: 0.18, size: [3, 4.5], color: ["#dcecff", "#7f9cc0"], opacity: [0.9, 0] });
      });
    }

    // The fork cracks to the ground a beat before the rain.
    ctx.after(GATHER - 0.18, () => {
      ctx.sound("crack", at);
      bolt.visible = true;
      ctx.fx.flash(ground(0.3), WHITE, 2.2);
      ctx.fx.flash(cloudAt.clone(), "#dcecff", 3.4);
    });

    // 2. The rain slams down on the whole area at once, everyone struck together.
    ctx.after(GATHER, () => {
      ctx.sound("downpour", at);
      ctx.strikeAll();
      sheen.visible = true;
      ctx.fx.ring(ground(0.1), R, RAIN, 0.55);
      ctx.fx.ring(ground(0.1), R * 0.55, WHITE, 0.4);
      // Slanting sheets of rain across every hex.
      ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [CLOUD_Y - 0.4, CLOUD_Y + 0.3] }, texture: "streak", burst: 6, rate: 38, duration: 0.7, direction: slant.clone(), spread: 0.08, speed: [14, 20], lifetime: [0.18, 0.28], size: [0.7, 0.05], angle: 0.35, color: [RAIN, WHITE], opacity: [0, 1, 0.6] });
      // Splashes bursting up off the ground all over the area.
      ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [0.05, 0.2] }, texture: "droplet", burst: 7, rate: 40, duration: 0.8, direction: UP, spread: 0.7, speed: [1.5, 4], gravity: 9, lifetime: [0.3, 0.6], size: [0.14, 0.05], color: [WHITE, RAIN] });
      ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [0.05, 0.15] }, texture: "ring", flat: true, burst: 2, rate: 22, duration: 0.8, speed: 0, lifetime: [0.3, 0.5], size: [0.1, 0.55], color: RAIN, opacity: [0.8, 0] });
      // Spray whipped round in a ring as the funnel spins down.
      ctx.particles.emit({ shape: { kind: "ring", at: ground(0.2), radius: R * 0.8, width: 0.6 }, texture: "smoke", blend: "normal", burst: 22, outward: [1, 2.5], swirl: { speed: 7, pull: 0, axis: UP, about: at }, rise: 0.6, lifetime: [0.5, 0.9], size: [0.4, 1.1], color: ["#dfeaf2", RAIN], opacity: [0.6, 0] });
      ctx.particles.emit({ shape: { kind: "ring", at: ground(0.3), radius: R * 0.6, width: 0.3 }, texture: "streak", burst: 0, rate: 60, duration: 0.7, lifetime: [0.3, 0.5], size: [0.4, 0.04], swirl: { speed: 11, pull: -0.2, axis: UP, about: at }, rise: 1.4, color: [WHITE, RAIN] });
      // A burst of water off each enemy, together.
      for (const t of ctx.targets) {
        ctx.particles.emit({ shape: { kind: "body", feet: t.ground, height: 1.3, radius: 0.35 }, texture: "droplet", burst: 14, direction: UP, spread: 1, speed: [1.5, 3.5], gravity: 8, lifetime: [0.4, 0.7], size: [0.13, 0.04], color: [WHITE, RAIN] });
        ctx.particles.emit({ shape: { kind: "point", at: t.ground.clone().add(new THREE.Vector3(0, 0.1, 0)) }, texture: "ring", flat: true, burst: 1, speed: 0, lifetime: 0.4, size: [0.2, 1.3], color: RAIN, opacity: [0.9, 0] });
      }
    });

    // 3. The extra violence settles into the lasting storm: a lighter rain and a few drifting wisps.
    ctx.after(GATHER + 0.5, () => {
      ctx.sound("settle", at);
      ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [CLOUD_Y - 0.3, CLOUD_Y] }, texture: "streak", burst: 0, rate: 14, duration: SETTLE - 0.3, direction: slant.clone(), spread: 0.08, speed: [10, 14], lifetime: [0.25, 0.35], size: [0.5, 0.04], angle: 0.35, color: RAIN, opacity: [0, 0.8, 0.4] });
    });

    ctx.every((_dt, age) => {
      const dark = Math.min(1, age / GATHER);
      const out = Math.max(0, (age - GATHER - 0.4) / (SETTLE - 0.2));
      gloomMat.opacity = 0.34 * dark * (1 - Math.min(1, out));
      // The bolt flickers for a few frames, then is gone.
      const b = age - (GATHER - 0.18);
      if (b >= 0) {
        boltMat.opacity = b < 0.3 ? (Math.sin(b * 90) > -0.3 ? 1 - b / 0.35 : 0.2) : 0;
        bolt.visible = b < 0.3;
      }
      // The sheen spreads from the middle and thins away.
      const s = age - GATHER;
      if (s >= 0) {
        const grow = Math.min(1, s / 0.45);
        const k = 0.15 + 0.85 * (1 - (1 - grow) ** 3);
        sheen.scale.set(k, 1, k);
        sheenMat.opacity = 0.3 * Math.max(0, 1 - Math.max(0, s - 0.3) / (SETTLE + 0.3));
      }
      return age < GATHER + SETTLE + 0.4;
    });

    return () => {
      ctx.remove(gloom);
      ctx.remove(sheen);
      ctx.remove(bolt);
      gloomGeo.dispose();
      gloomMat.dispose();
      sheenGeo.dispose();
      sheenMat.dispose();
      boltMat.dispose();
      for (const g of boltGeos) g.dispose();
    };
  },
});

export const sounds = defineSounds({
  // A deep roll of thunder and wind as the cast begins.
  attack: {
    length: 0.6,
    render: (k) => {
      k.noise(0, { filter: "lowpass", freq: 300, freqTo: 700, attack: 0.3, decay: 0.3, gain: 0.3 });
      k.tone(0, { type: "sine", freq: 70, freqTo: 110, attack: 0.3, decay: 0.3, gain: 0.2 });
    },
    play: { gainDb: -6 },
  },
  // Rain slamming down on them.
  impact: {
    length: 0.6,
    render: (k) => {
      k.noise(0, { filter: "highpass", freq: 3500, decay: 0.3, gain: 0.3 });
      k.noise(0, { filter: "bandpass", freq: 1000 * k.wobble(0.12), q: 1, decay: 0.25, gain: 0.35 });
      k.tone(0, { type: "sine", freq: 110, freqTo: 55, decay: 0.3, gain: 0.25 });
    },
    play: { reverb: 0.3 },
  },
  miss: {
    length: 0.5,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 2200, freqTo: 900, q: 1, decay: 0.35, gain: 0.2 });
    },
    play: { reverb: 0.3 },
  },
  cues: {
    // A deep rumbling build of wind and thunder.
    gather: {
      length: 1.1,
      render: (k) => {
        k.noise(0, { filter: "lowpass", freq: 200, freqTo: 600, attack: 0.9, decay: 0.2, gain: 0.45 });
        k.noise(0, { filter: "bandpass", freq: 400, freqTo: 1500, q: 3, attack: 0.9, decay: 0.2, gain: 0.2 });
        k.tone(0, { type: "sawtooth", freq: 50 * k.wobble(0.03), freqTo: 90, attack: 0.9, decay: 0.2, gain: 0.1, cut: 400 });
        for (const t of [0.3, 0.55, 0.78]) k.noise(t, { filter: "lowpass", freq: 250, decay: 0.2, gain: 0.2 });
      },
      play: { reverb: 0.4 },
    },
    // The crack of thunder with the bolt.
    crack: {
      length: 1.4,
      render: (k) => {
        k.noise(0, { filter: "highpass", freq: 2500, decay: 0.08, gain: 0.5 });
        k.noise(0.02, { filter: "lowpass", freq: 900, freqTo: 120, decay: 1.1, gain: 0.6 });
        k.tone(0.02, { type: "sine", freq: 90, freqTo: 35, decay: 0.9, gain: 0.45 });
      },
      play: { reverb: 0.5 },
    },
    // A roaring downpour hitting the ground, with the wind howling over it.
    downpour: {
      length: 1.5,
      render: (k) => {
        k.noise(0, { filter: "highpass", freq: 2500, freqTo: 5500, attack: 0.05, decay: 1.2, gain: 0.4 });
        k.noise(0, { filter: "bandpass", freq: 1200, q: 0.6, attack: 0.05, decay: 1.2, gain: 0.35 });
        k.noise(0, { filter: "bandpass", freq: 500, freqTo: 1100, q: 5, attack: 0.3, decay: 1.0, gain: 0.18 });
        k.tone(0, { type: "sine", freq: 130, freqTo: 55, decay: 0.5, gain: 0.3 });
      },
      play: { reverb: 0.4 },
    },
    // The wind howling on as it settles into the lasting storm.
    settle: {
      length: 1.0,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 900 * k.wobble(0.1), freqTo: 400, q: 4, attack: 0.1, decay: 0.8, gain: 0.2 });
        k.tone(0, { type: "sine", freq: 520 * k.wobble(0.03), freqTo: 300, attack: 0.1, decay: 0.8, gain: 0.05 });
      },
      play: { reverb: 0.4 },
    },
  },
});
