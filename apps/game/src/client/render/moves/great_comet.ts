// Great Comet (Sage): a glowing blue-white comet gathers at the Sage's hand, then streaks low down the whole line. Its
// long tail of pale light and ice crystals streams behind it until it lies along every hex at once. Each hex it passes
// flashes white as it passes; where there is water on the ground it freezes (frost crackles over the hex, fading to the
// pale ice the rules leave), and the rest of the ground is left bare. Everyone in the line is struck together as the head reaches the far end; shards and snowflakes spray off.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const ICE = "#cfe9ff";
const CORE = "#ffffff";
const CYAN = "#9fe3f5";
const DEEP = "#5fb4e8";

const FORM = 0.3; // the comet gathers
const RUN = 0.5; // the comet crosses the line
const FADE = 0.7; // the tail and frost let go after it lands

const hexShape = new THREE.CircleGeometry(0.62, 6);

export const move = defineMove({
  gesture: "cast",
  strikes: "manual",
  lasts: 2.2,
  play(ctx) {
    const hand = ctx.caster.hand.clone();
    const base = (ctx.caster.feet() ?? ctx.caster.ground).clone();
    const lift = hand.y - base.y;
    // The hexes in order of how far along the line they are, and the far end.
    const along = (p: THREE.Vector3) => (p.x - base.x) * ctx.facing.x + (p.z - base.z) * ctx.facing.z;
    const hexes = ctx.area.map((p, i) => ({ p, d: along(p), wet: ctx.ground[i]?.surface === "water" })).sort((a, b) => a.d - b.d);
    const far = hexes.length ? hexes[hexes.length - 1]!.d + 0.4 : 5;
    const low = Math.min(lift, 0.7);
    const at = (d: number) => base.clone().addScaledVector(ctx.facing, d).add(new THREE.Vector3(0, low, 0));
    const start = at(0.4);

    // 1. The comet forms: a ball of light drawing frost in at the Sage's hand.
    ctx.sound("form", start);
    ctx.fx.flash(start, CORE, 1.1);
    ctx.particles.emit({ shape: { kind: "sphere", at: start.clone(), radius: 0.9, shell: true }, texture: "sparkle", burst: 14, speed: [-1.8, -0.8], lifetime: [0.25, 0.35], size: [0.02, 0.18, 0.02], color: [CORE, ICE] });
    ctx.fx.ring(base, 1.1, ICE, 0.4);

    const headMat = new THREE.MeshBasicMaterial({ color: CORE, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 10), headMat);
    const haloMat = new THREE.MeshBasicMaterial({ color: ICE, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
    head.add(new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), haloMat));
    head.visible = false;
    ctx.add(head);

    // The tail: a long taper of pale light from the head back to where the comet began, laid flat on the facing.
    const tailMat = new THREE.MeshBasicMaterial({ color: CYAN, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const tailGeo = new THREE.BufferGeometry();
    tailGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(9 * 2), 3));
    const tail = new THREE.Mesh(tailGeo, tailMat);
    tail.frustumCulled = false;
    tail.visible = false;
    ctx.add(tail);
    const side = new THREE.Vector3(-ctx.facing.z, 0, ctx.facing.x);
    const setTail = (headD: number, width: number) => {
      const a = at(headD), b = at(Math.max(0.4, headD - 5.6));
      const pos = tailGeo.getAttribute("position") as THREE.BufferAttribute;
      // Two triangles: a wide mouth at the head tapering to a point behind, one lying flat and one standing up.
      const v = [a.clone().addScaledVector(side, width), a.clone().addScaledVector(side, -width), b, a.clone().add(new THREE.Vector3(0, width, 0)), a.clone().add(new THREE.Vector3(0, -width * 0.4, 0)), b];
      v.forEach((p, i) => pos.setXYZ(i, p.x, p.y, p.z));
      pos.needsUpdate = true;
      tailGeo.computeBoundingSphere();
    };

    // Frost on the hexes with water on them (the cold freezes water and nothing else: surfaces.ts chill); the rest the comet just passes over.
    // Frost on each, flashing white as the comet reaches it, then settling to pale ice and fading.
    const tiles = hexes.map((h) => {
      const mat = new THREE.MeshBasicMaterial({ color: CORE, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const m = new THREE.Mesh(hexShape, mat);
      m.rotation.x = -Math.PI / 2;
      m.position.copy(h.p).add(new THREE.Vector3(0, 0.06, 0));
      m.visible = false;
      ctx.add(m);
      return { m, mat, d: h.d, born: -1, p: h.p, wet: h.wet };
    });

    let trail: { stop(): void } | null = null;
    let landed = false;
    ctx.after(FORM, () => {
      ctx.sound("whoosh", start);
      head.visible = true;
      tail.visible = true;
      // The comet sheds ice crystals and light behind it, and a rushing wake of snow.
      const follow = () => (head.visible ? head.position : null);
      trail = ctx.particles.emit({ shape: { kind: "sphere", at: start.clone(), radius: 0.3 }, texture: "glow", rate: 160, lifetime: [0.25, 0.5], size: [0.5, 0.05], color: [CORE, ICE, DEEP], follow, speed: [0, 0.6] });
      const crystals = ctx.particles.emit({ shape: { kind: "sphere", at: start.clone(), radius: 0.35 }, texture: "flake", rate: 90, lifetime: [0.5, 0.9], spread: Math.PI, speed: [0.6, 1.8], gravity: 1.5, drag: 1, spin: [-4, 4], size: [0.2, 0.06], color: [CORE, ICE], follow });
      const snow = ctx.particles.emit({ shape: { kind: "sphere", at: start.clone(), radius: 0.3 }, texture: "sparkle", rate: 70, lifetime: [0.3, 0.7], speed: [0.5, 1.6], spread: Math.PI, size: [0.02, 0.16, 0.02], color: [CORE, CYAN], follow });
      let lastStep = 0;
      ctx.every((_dt, age) => {
        const t = Math.min(1, (age - FORM) / RUN);
        if (t < 0) return;
        const e = t * t * (3 - 2 * t * 0.9); // fast through the middle
        const d = 0.4 + (far - 0.4) * Math.min(1, e);
        head.position.copy(at(d));
        head.scale.setScalar(1 + 0.12 * Math.sin(age * 40));
        setTail(d, 0.55 * Math.min(1, t * 3));
        tailMat.opacity = 0.5 * Math.min(1, t * 4);
        // Every hex the head has reached freezes now.
        for (const tile of tiles) {
          if (tile.born < 0 && tile.d <= d) {
            tile.born = age;
            tile.m.visible = tile.wet;
            ctx.particles.emit({ shape: { kind: "hexes", centres: [tile.p], height: [0, 0.2] }, texture: "sparkle", burst: 9, speed: [0.4, 1.8], spread: Math.PI * 0.45, gravity: 1.8, drag: 0.8, lifetime: [0.4, 0.9], size: [0.2, 0.03], color: [CORE, ICE, CYAN] });
            if (tile.wet) ctx.particles.emit({ shape: { kind: "hexes", centres: [tile.p], size: 1.1 }, texture: "ring", flat: true, burst: 2, lifetime: [0.7, 1], size: [0.4, 1.2], color: [CORE, ICE], opacity: [0.7, 0] });
            // Shards and snowflakes thrown to either side.
            ctx.particles.emit({ shape: { kind: "point", at: tile.p.clone().add(new THREE.Vector3(0, 0.15, 0)) }, texture: "chip", burst: 3, direction: side, speed: [1.5, 3], spread: 0.5, gravity: 5, lifetime: [0.3, 0.6], size: [0.14, 0.05], color: [ICE, CYAN] });
            ctx.particles.emit({ shape: { kind: "point", at: tile.p.clone().add(new THREE.Vector3(0, 0.15, 0)) }, texture: "chip", burst: 3, direction: side.clone().negate(), speed: [1.5, 3], spread: 0.5, gravity: 5, lifetime: [0.3, 0.6], size: [0.14, 0.05], color: [ICE, CYAN] });
            if (tile.wet && age - lastStep > 0.07) {
              lastStep = age;
              ctx.sound("frost", tile.p, { gainDb: -6 });
            }
          }
        }
        if (t < 1) return true;
        // 3. The head reaches the far end: everyone in the line is struck together.
        trail?.stop();
        crystals.stop();
        snow.stop();
        head.visible = false;
        landed = true;
        const end = at(far);
        ctx.strikeAll();
        ctx.sound("hit", end);
        ctx.fx.flash(end, CORE, 1.8);
        ctx.fx.ring(ctx.hexPoint(ctx.covered[ctx.covered.length - 1] ?? ctx.caster.hex), 1.7, ICE, 0.6);
        ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [0, 0.3] }, texture: "sparkle", burst: 5, speed: [0.6, 2.2], gravity: 1.6, drag: 0.8, lifetime: [0.5, 1], size: [0.2, 0.03], color: [CORE, ICE] });
        ctx.particles.emit({ shape: { kind: "point", at: end }, texture: "streak", burst: 14, speed: [2.5, 5], spread: Math.PI, gravity: 3, lifetime: [0.3, 0.6], size: [0.22, 0.02], color: [CORE, ICE, CYAN] });
        return false;
      });
    });

    // 4. The tail and frost fade, leaving the cold to the ice that lies on the water.
    ctx.every((_dt, age) => {
      for (const tile of tiles) {
        if (tile.born < 0) continue;
        const t = age - tile.born;
        const flash = Math.max(0, 1 - t / 0.18);
        tile.mat.color.set(CORE).lerp(new THREE.Color(ICE), 1 - flash);
        const hold = landed ? Math.max(0, 1 - (age - (FORM + RUN)) / FADE) : 1;
        tile.mat.opacity = (0.25 + 0.65 * flash) * hold * Math.min(1, t / 0.04);
      }
      if (landed) {
        const k = Math.max(0, 1 - (age - (FORM + RUN)) / FADE);
        tailMat.opacity = 0.5 * k;
        return k > 0;
      }
      return true;
    });

    return () => {
      headMat.dispose();
      haloMat.dispose();
      head.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
      tailGeo.dispose();
      tailMat.dispose();
      for (const tile of tiles) tile.mat.dispose();
    };
  },
});

export const sounds = defineSounds({
  attack: {
    // A rising icy shimmer as it forms.
    length: 0.5,
    render: (k) => {
      const f = 1400 * k.wobble(0.02);
      for (let i = 0; i < 5; i++) k.tone(i * 0.05, { type: "sine", freq: f * 1.2 ** i, decay: 0.25, gain: 0.09, attack: 0.01 });
      k.noise(0, { filter: "highpass", freq: 3500, freqTo: 9000, attack: 0.25, decay: 0.2, gain: 0.1 });
    },
    play: { reverb: 0.4 },
  },
  impact: {
    // A cold glassy ring.
    length: 1.2,
    render: (k) => {
      const f = 1568 * k.wobble(0.02);
      k.tone(0, { type: "sine", freq: f, decay: 0.9, gain: 0.2 });
      k.tone(0, { type: "sine", freq: f * 2.76, decay: 0.5, gain: 0.1 });
      k.tone(0, { type: "sine", freq: f * 4.1, decay: 0.3, gain: 0.05 });
      k.noise(0, { filter: "bandpass", freq: 4200, decay: 0.08, gain: 0.2 });
    },
    play: { reverb: 0.5 },
  },
  miss: {
    length: 0.6,
    render: (k) => {
      k.tone(0, { type: "sine", freq: 2000 * k.wobble(0.03), decay: 0.5, gain: 0.1 });
      k.noise(0, { filter: "highpass", freq: 5000, decay: 0.2, gain: 0.1 });
    },
    play: { reverb: 0.4 },
  },
  cues: {
    form: {
      length: 0.5,
      render: (k) => {
        k.tone(0, { type: "sine", freq: 600, freqTo: 2400, attack: 0.1, decay: 0.3, gain: 0.1 });
        k.noise(0, { filter: "highpass", freq: 4000, freqTo: 9000, attack: 0.25, decay: 0.2, gain: 0.07 });
      },
      play: { reverb: 0.3 },
    },
    // A rushing, roaring whoosh down the line.
    whoosh: {
      length: 0.9,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 300, freqTo: 1800, attack: 0.15, decay: 0.55, gain: 0.5 });
        k.noise(0, { filter: "highpass", freq: 2500, freqTo: 6000, attack: 0.2, decay: 0.45, gain: 0.18 });
        k.tone(0, { type: "sawtooth", freq: 90, freqTo: 220, attack: 0.15, decay: 0.5, gain: 0.12 });
      },
      play: { reverb: 0.3 },
    },
    // A crystalline crackle as frost spreads.
    frost: {
      length: 0.3,
      render: (k) => {
        for (let i = 0; i < 4; i++) k.tone(i * 0.025 + k.rnd() * 0.02, { type: "sine", freq: 3000 + k.rnd() * 3500, decay: 0.07, gain: 0.07 });
        k.noise(0, { filter: "highpass", freq: 6000, decay: 0.08, gain: 0.12 });
      },
      play: { cooldown: 0.05 },
    },
    hit: {
      length: 0.5,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 1000, decay: 0.14, gain: 0.3 });
        k.tone(0, { type: "sine", freq: 120, freqTo: 60, decay: 0.3, gain: 0.25 });
      },
      play: { reverb: 0.3 },
    },
  },
});
