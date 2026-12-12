// Stay Back! (Warden): a wide shield shove. The Warden braces and thrusts their shield forward: a huge translucent
// pale-blue wall of force shaped like a giant ghostly shield (faint boss and rim) bursts out and slams across both
// rows of the arc at once, with a ripple, a fan of dust and grass blasted forward off every hex and air streaks
// pointing away from the Warden. Everyone in it is struck together as the wall lands (the pushes are played by the
// view), push trails run off each enemy's hex, then the wall fades on forward.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const STEEL = "#93c5fd";
const PALE = "#e6f2ff";
const DUST = "#c9a96e";
const DARK_DUST = "#8a7348";
const UP = new THREE.Vector3(0, 1, 0);

const THRUST = 0.3; // the wall travels out and lands
const HOLD = 0.2;
const FADE = 0.4;

/** A heater-shield outline, 1 wide and 1 high with its point at the origin's foot, scaled about its middle. */
function shieldShape(s: number, cy: number): THREE.Shape {
  const w = 0.5 * s;
  const top = cy + 0.5 * s;
  const bottom = cy - 0.5 * s;
  const shape = new THREE.Shape();
  shape.moveTo(-w, top - 0.04 * s);
  shape.quadraticCurveTo(0, top + 0.1 * s, w, top - 0.04 * s);
  shape.lineTo(w, cy + 0.05 * s);
  shape.quadraticCurveTo(w * 0.9, cy - 0.3 * s, 0, bottom);
  shape.quadraticCurveTo(-w * 0.9, cy - 0.3 * s, -w, cy + 0.05 * s);
  shape.closePath();
  return shape;
}

export const move = defineMove({
  gesture: "cast",
  magic: false,
  strikes: "manual",
  lasts: 1.4,
  play(ctx) {
    const from = ctx.caster.ground.clone();
    const dir = ctx.facing.clone().setY(0).normalize();
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    // How far the arc reaches and how wide it spreads, so the wall fills every covered hex.
    let far = 1.2;
    let wide = 1.2;
    for (const p of ctx.area) {
      const d = p.clone().sub(from);
      far = Math.max(far, d.dot(dir));
      wide = Math.max(wide, Math.abs(d.dot(side)));
    }
    const W = wide * 2 + 1.4;
    const H = 2.3;
    const mid = far * 0.5 + 0.2; // the wall's resting spot: the middle of the two rows
    const startD = 0.6;
    const endD = far * 0.55 + 0.3;
    const yaw = Math.atan2(dir.x, dir.z);

    // The wall: fill, rim and boss, hung in a group so it moves and fades as one.
    const group = new THREE.Group();
    group.rotation.y = yaw;
    const mats: THREE.MeshBasicMaterial[] = [];
    const geos: THREE.BufferGeometry[] = [];
    const part = (geo: THREE.BufferGeometry, color: string, base: number, z: number) => {
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      (mat as THREE.MeshBasicMaterial & { base?: number }).base = base;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.z = z;
      mats.push(mat);
      geos.push(geo);
      group.add(mesh);
    };
    part(new THREE.ShapeGeometry(shieldShape(1, 0)), STEEL, 0.28, 0);
    const rim = shieldShape(1, 0);
    rim.holes.push(new THREE.Path(shieldShape(0.9, -0.01).getPoints(24).reverse()));
    part(new THREE.ShapeGeometry(rim), PALE, 0.7, 0.01);
    part(new THREE.CircleGeometry(0.15, 28), PALE, 0.5, 0.02);
    group.scale.set(W, H, 1);
    group.visible = false;
    group.position.copy(from);
    group.position.y += H * 0.5;
    ctx.add(group);

    const place = (d: number) => {
      group.position.set(from.x + dir.x * d, from.y + H * 0.52, from.z + dir.z * d);
    };
    place(startD);

    ctx.sound("thrust", from);
    // Air streaks and a gathering of dust at the Warden's feet as they brace and push.
    ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [0.2, 1.8] }, texture: "streak", burst: 3, direction: dir, spread: 0.12, speed: [5, 9], drag: 0.8, lifetime: [0.25, 0.45], size: [0.45, 0.05], color: [PALE, STEEL], delay: 0.1 });

    ctx.after(THRUST, () => {
      ctx.sound("boom", ctx.areaCentre);
      ctx.sound("gust", ctx.areaCentre);
      ctx.strikeAll();
      ctx.fx.ring(ctx.areaCentre, Math.max(1.6, ctx.areaRadius + 0.5), STEEL, 0.5);
      ctx.fx.flash(ctx.areaCentre.clone().add(new THREE.Vector3(0, 1.2, 0)), PALE, 1.5);
      // Dust and grass blasted forward and outward off every hex in a fan.
      ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [0, 0.3] }, texture: "smoke", blend: "normal", burst: 4, direction: dir, spread: 0.9, speed: [1.5, 3.5], outward: [0.5, 1.5], rise: 0.6, lifetime: [0.5, 0.9], size: [0.4, 0.9], color: [DUST, DARK_DUST], opacity: [0.55, 0.3, 0] });
      ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [0, 0.2] }, texture: "leaf", blend: "normal", burst: 2, direction: dir, spread: 1.0, speed: [2, 5], gravity: 3, turbulence: 0.8, spin: [-8, 8], lifetime: [0.5, 0.9], size: [0.16, 0.1], color: ["#8aa84a", "#b6a05a"] });
      ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [0, 0.2] }, texture: "chip", blend: "normal", burst: 2, direction: dir, spread: 0.8, speed: [2, 4], gravity: 9, lifetime: [0.3, 0.6], size: [0.1, 0.06], color: [DUST, DARK_DUST] });
      ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [0.3, 1.8] }, texture: "streak", burst: 2, direction: dir, spread: 0.1, speed: [8, 13], lifetime: [0.2, 0.35], size: [0.5, 0.05], color: [PALE, STEEL] });
      // Push trails running away from each enemy's hex, and dust kicked up round it.
      for (const t of ctx.targets) {
        ctx.particles.emit({ shape: { kind: "body", feet: t.ground, height: 1.4, radius: 0.35 }, texture: "streak", burst: 8, direction: dir, spread: 0.15, speed: [4, 7], lifetime: [0.25, 0.45], size: [0.4, 0.04], color: [PALE, STEEL] });
        ctx.particles.emit({ shape: { kind: "disc", at: t.ground, radius: 0.4 }, texture: "smoke", blend: "normal", burst: 7, direction: dir, spread: 0.7, speed: [1.5, 3], lifetime: [0.4, 0.7], size: [0.3, 0.7], color: [DUST, DARK_DUST], opacity: [0.5, 0.25, 0] });
      }
    });
    ctx.after(THRUST + HOLD, () => ctx.sound("fade", ctx.areaCentre));

    const TOTAL = THRUST + HOLD + FADE;
    ctx.every((_dt, age) => {
      group.visible = age > 0.02;
      let d: number;
      let o: number;
      if (age < THRUST) {
        const k = age / THRUST;
        const e = k * k; // thrusts out hard and accelerates into the hit
        d = startD + (mid - startD) * e;
        o = Math.min(1, k * 2.2);
        group.scale.set(W * (0.55 + 0.45 * e), H * (0.55 + 0.45 * e), 1);
      } else if (age < THRUST + HOLD) {
        const k = (age - THRUST) / HOLD;
        d = mid + (endD - mid) * 0.2 * k;
        o = 1;
        group.scale.set(W, H, 1);
      } else {
        const k = Math.min(1, (age - THRUST - HOLD) / FADE);
        d = mid + (endD - mid) * (0.2 + 0.8 * k);
        o = 1 - k;
        group.scale.set(W * (1 + 0.08 * k), H * (1 + 0.08 * k), 1);
      }
      place(d);
      for (const m of mats) m.opacity = (m as THREE.MeshBasicMaterial & { base: number }).base * o;
      return age < TOTAL;
    });
    return () => {
      ctx.remove(group);
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    };
  },
});

export const sounds = defineSounds({
  attack: {
    // A heavy grunt-like whoomph of the thrust.
    length: 0.5,
    render: (k) => {
      k.tone(0, { type: "sawtooth", freq: 150 * k.wobble(0.05), freqTo: 70, attack: 0.04, decay: 0.3, gain: 0.16, cut: 600 });
      k.noise(0, { filter: "lowpass", freq: 300, freqTo: 900, attack: 0.1, decay: 0.3, gain: 0.35 });
    },
  },
  impact: {
    // A deep metallic shield boom.
    length: 0.6,
    render: (k) => {
      k.tone(0, { type: "sine", freq: 110 * k.wobble(0.05), freqTo: 45, decay: 0.45, gain: 0.45 });
      k.tone(0, { type: "square", freq: 330 * k.wobble(0.03), freqTo: 250, decay: 0.3, gain: 0.07, cut: 1400 });
      k.noise(0, { filter: "bandpass", freq: 1800, freqTo: 600, q: 3, decay: 0.2, gain: 0.25 });
    },
  },
  miss: {
    length: 0.4,
    render: (k) => {
      k.tone(0, { type: "sine", freq: 130, freqTo: 70, decay: 0.3, gain: 0.2 });
      k.noise(0, { filter: "bandpass", freq: 1200 * k.wobble(0.15), freqTo: 500, q: 2, decay: 0.25, gain: 0.2 });
    },
  },
  cues: {
    thrust: {
      length: 0.45,
      render: (k) => {
        k.noise(0, { filter: "lowpass", freq: 250, freqTo: 1100, attack: 0.2, decay: 0.15, gain: 0.3 });
        k.tone(0, { type: "sine", freq: 90, freqTo: 160, attack: 0.2, decay: 0.15, gain: 0.2 });
      },
    },
    boom: {
      length: 0.7,
      render: (k) => {
        k.tone(0, { type: "sine", freq: 95, freqTo: 40, decay: 0.55, gain: 0.5 });
        k.tone(0.005, { type: "triangle", freq: 420 * k.wobble(0.03), freqTo: 300, decay: 0.4, gain: 0.1 });
        k.noise(0, { filter: "bandpass", freq: 2200, freqTo: 700, q: 4, decay: 0.15, gain: 0.2 });
      },
    },
    gust: {
      length: 0.6,
      render: (k) => {
        k.noise(0, { filter: "lowpass", freq: 500, freqTo: 3000, attack: 0.04, decay: 0.45, gain: 0.35 });
        k.noise(0.05, { filter: "bandpass", freq: 1500, freqTo: 500, q: 1.5, attack: 0.05, decay: 0.4, gain: 0.15 });
      },
    },
    fade: {
      length: 0.5,
      render: (k) => k.tone(0, { type: "sine", freq: 700 * k.wobble(0.03), freqTo: 350, attack: 0.05, decay: 0.4, gain: 0.05 }),
    },
  },
});
