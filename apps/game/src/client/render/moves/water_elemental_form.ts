// Water Elemental Form (Druid): the Druid sweeps their hands and a spiralling ribbon of seawater streams to the ally
// (or rises from the Druid's own feet if cast on themselves). At the ally a column of water erupts and wraps them from
// the feet up in a tight spinning spiral, foaming and churning, hiding them for a beat; it bursts outward in a ring of
// spray and the elemental stands revealed. The figure's swap (the form condition reaching the picture) is timed to the
// strike, which is called when the column is at its fullest, so it happens under the cover of the water. The form's
// end is render/conditions/water_elemental.ts.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";
import { PaintedTexture, penFor } from "../paintedTexture";

const WATER = "#4fc3f7";
const DEEP = "#1f86c4";
const FOAM = "#ffffff";

const TRAVEL = 0.65; // seconds for the ribbon to reach the ally
const GROW = 0.5; // seconds for the column to rise
const COVER = 0.4; // seconds it stands full, hiding the figure, before it bursts
const FADE = 0.3; // seconds the burst's shell takes to go

/** A diagonal band texture for the column's skin, scrolled round it to read as a spinning spiral. */
function bands(): PaintedTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = penFor(c);
  g.fillStyle = "#2a9ad8";
  g.fillRect(0, 0, 128, 128);
  for (let i = -2; i < 6; i++) {
    g.fillStyle = i % 2 ? "rgba(255,255,255,0.75)" : "rgba(180,235,255,0.35)";
    g.beginPath();
    g.moveTo(i * 32, 128);
    g.lineTo(i * 32 + 16, 128);
    g.lineTo(i * 32 + 16 + 64, 0);
    g.lineTo(i * 32 + 64, 0);
    g.fill();
  }
  const tex = new PaintedTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

export const move = defineMove({
  gesture: "cast",
  strikes: "manual",
  lasts: 3,
  play(ctx) {
    const tgt = ctx.targets[0];
    const self = !tgt || tgt.id === ctx.caster.id;
    const ground = (tgt?.ground ?? ctx.aimedGround ?? ctx.caster.ground).clone();
    const from = self ? ctx.caster.ground.clone().setY(ctx.caster.ground.y + 0.1) : ctx.caster.hand.clone();
    const toward = self ? ground.clone().setY(ground.y + 0.2) : ground.clone().setY(ground.y + 0.4);
    const dir = new THREE.Vector3().subVectors(toward, from).setY(0);
    const dist = Math.max(0.5, dir.length());
    dir.normalize();
    const side = new THREE.Vector3(-dir.z, 0, dir.x);

    // The ribbon: two strands of water braided round the line from the hands to the ally, with foam in it.
    // Self-cast it is a spiral rising from the Druid's own feet.
    const travel = self ? 0.45 : TRAVEL;
    const start = self ? 0 : 0;
    const pos = new THREE.Vector3();
    const strands = [0, 1].map((i) => {
      const phase = i * Math.PI;
      const at = (age: number): THREE.Vector3 => {
        const t = Math.min(1, age / travel);
        const e = t * t * (3 - 2 * t);
        const a = phase + t * 9;
        if (self) {
          const r = 0.9 * (1 - e) + 0.3;
          return pos.set(ground.x + Math.cos(a) * r, ground.y + 0.1 + e * 0.9, ground.z + Math.sin(a) * r);
        }
        const base = from.clone().lerp(toward, e);
        base.y += Math.sin(t * Math.PI) * Math.min(1.1, dist * 0.18);
        const r = 0.4 * Math.sin(t * Math.PI);
        return pos.copy(base).addScaledVector(side, Math.cos(a) * r).addScaledVector(new THREE.Vector3(0, 1, 0), Math.sin(a) * r);
      };
      const clock = { age: start };
      const at0 = at(0).clone();
      const water = ctx.particles.emit({ shape: { kind: "point", at: at0 }, texture: "droplet", rate: 90, duration: travel, lifetime: [0.3, 0.55], size: [0.2, 0.07], color: [WATER, "#8fdcff", DEEP], opacity: [0, 1, 0], follow: () => (clock.age > travel ? null : at(clock.age).clone()) });
      const foam = ctx.particles.emit({ shape: { kind: "point", at: at0 }, texture: "bubble", rate: 24, duration: travel, lifetime: [0.4, 0.7], speed: [0.1, 0.5], rise: 0.3, size: [0.14, 0.05], color: [FOAM, "#d8f3ff"], follow: () => (clock.age > travel ? null : at(clock.age).clone()) });
      return { clock, water, foam };
    });
    ctx.every((_dt, age) => {
      for (const s of strands) s.clock.age = age;
      return age < travel + 0.1;
    });
    ctx.sound("flow", from);
    ctx.fx.flash(from, WATER, 0.6);

    // The column: wraps the ally from the feet up in a spinning spiral, hiding them.
    const rise = travel - 0.1;
    const full = rise + GROW;
    const burstAt = full + COVER;
    const tex = bands();
    const geo = new THREE.CylinderGeometry(0.62, 0.78, 1, 20, 1, true);
    geo.translate(0, 0.5, 0);
    const skin = new THREE.MeshBasicMaterial({ map: tex, color: "#ffffff", transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.NormalBlending });
    const column = new THREE.Mesh(geo, skin);
    column.position.copy(ground);
    column.scale.set(1, 0.01, 1);
    column.visible = false;
    ctx.add(column);
    const inner = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: DEEP, transparent: true, opacity: 0, side: THREE.BackSide, depthWrite: false }));
    inner.position.copy(ground);
    inner.visible = false;
    ctx.add(inner);

    const swirl = (n: number, height: number) => ctx.particles.emit({ shape: { kind: "body", feet: ground, height, radius: 0.55, shell: true }, texture: "droplet", rate: n, duration: burstAt - rise, lifetime: [0.4, 0.7], swirl: { speed: 7, pull: 0 }, rise: 1.4, size: [0.2, 0.06], color: [WATER, FOAM], opacity: [0, 1, 0], delay: rise });
    const swirls = [swirl(80, 2.0), ctx.particles.emit({ shape: { kind: "ring", at: ground, radius: 0.7, width: 0.2 }, texture: "bubble", rate: 40, duration: burstAt - rise, delay: rise, lifetime: [0.4, 0.8], swirl: { speed: 6, pull: 0.2 }, rise: 2.2, size: [0.16, 0.05], color: [FOAM, "#d8f3ff"] })];

    ctx.after(rise, () => {
      column.visible = true;
      inner.visible = true;
      ctx.sound("wrap", ground);
      ctx.fx.ring(ground, 1.2, WATER, 0.5);
      ctx.particles.emit({ shape: { kind: "disc", at: ground, radius: 0.8 }, texture: "droplet", burst: 22, speed: [1, 3], spread: 0.5, gravity: 6, lifetime: [0.4, 0.8], size: [0.2, 0.06], color: [WATER, FOAM] });
    });

    ctx.every((dt, age) => {
      if (age < rise) return true;
      const up = Math.min(1, (age - rise) / GROW);
      const e = 1 - (1 - up) ** 3;
      const gone = age > burstAt ? Math.min(1, (age - burstAt) / FADE) : 0;
      column.scale.set(1 + gone * 0.9, Math.max(0.01, e * 2.0) * (1 - gone * 0.3), 1 + gone * 0.9);
      inner.scale.copy(column.scale).multiplyScalar(0.96);
      inner.scale.y = column.scale.y;
      column.rotation.y += dt * 9;
      inner.rotation.y -= dt * 4;
      tex.offset.y -= dt * 1.6;
      skin.opacity = 0.85 * Math.min(1, up * 2) * (1 - gone);
      (inner.material as THREE.MeshBasicMaterial).opacity = 0.7 * Math.min(1, up * 2) * (1 - gone);
      return age < burstAt + FADE;
    });

    // The swap happens here, with the column at its fullest.
    ctx.after(full - 0.1, () => ctx.strikeAll());

    // The burst: a ring of spray and droplets out from the feet, and the elemental revealed.
    ctx.after(burstAt, () => {
      ctx.sound("burst", ground);
      ctx.fx.ring(ground, 3.0, WATER, 0.55);
      ctx.fx.ring(ground, 1.8, FOAM, 0.4);
      ctx.fx.flash(ground.clone().setY(ground.y + 0.9), "#bdeaff", 2.2);
      ctx.particles.emit({ shape: { kind: "ring", at: ground, radius: 0.5, width: 0.2 }, texture: "droplet", burst: 60, outward: [2, 4.5], speed: [0.5, 2.5], spread: 0.6, gravity: 7, lifetime: [0.5, 0.9], size: [0.22, 0.07], color: [WATER, FOAM, "#8fdcff"] });
      ctx.particles.emit({ shape: { kind: "body", feet: ground, height: 1.6, radius: 0.5 }, texture: "bubble", burst: 24, outward: [0.5, 2.5], speed: [0.5, 2], gravity: 2, lifetime: [0.5, 1], size: [0.2, 0.06], color: [FOAM, "#d8f3ff"] });
      ctx.particles.emit({ shape: { kind: "disc", at: ground, radius: 1.0 }, texture: "smoke", blend: "normal", burst: 12, outward: [1.2, 2.6], rise: 0.4, drag: 1.5, lifetime: [0.6, 1.1], size: [0.4, 1.0], color: ["#e8f8ff", "#bfe8ff"], opacity: [0.5, 0] });
      ctx.particles.emit({ shape: { kind: "ring", at: ground, radius: 1.2, width: 0.3 }, texture: "ring", flat: true, burst: 2, lifetime: 0.8, size: [0.6, 4], color: WATER, opacity: [0.7, 0] });
    });

    return () => {
      for (const s of strands) {
        s.water.stop();
        s.foam.stop();
      }
      for (const s of swirls) s.stop();
      geo.dispose();
      skin.dispose();
      (inner.material as THREE.Material).dispose();
      tex.dispose();
    };
  },
});

export const sounds = defineSounds({
  attack: {
    length: 0.5,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 700, freqTo: 1800, q: 1.2, attack: 0.15, decay: 0.25, gain: 0.07 });
    },
  },
  heal: {
    length: 0.5,
    render: (k) => {
      k.tone(0, { type: "sine", freq: 520, freqTo: 780, decay: 0.3, gain: 0.05 });
      k.tone(0.08, { type: "sine", freq: 1040, decay: 0.25, gain: 0.025 });
    },
  },
  cues: {
    // A rushing gurgle as the ribbon flows: bubbling pops over a running-water hiss.
    flow: {
      length: 1.0,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 1500, freqTo: 3000, q: 1.5, attack: 0.15, decay: 0.7, gain: 0.07 });
        for (let i = 0; i < 9; i++) k.tone(0.05 + i * 0.08, { type: "sine", freq: (350 + k.rnd() * 300) * k.wobble(0.1), freqTo: 900, decay: 0.07, gain: 0.05 });
      },
    },
    // A roaring watery whoosh as the column wraps the ally.
    wrap: {
      length: 1.2,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 350, freqTo: 1600, q: 0.8, attack: 0.4, decay: 0.7, gain: 0.2 });
        k.noise(0.1, { filter: "highpass", freq: 3000, attack: 0.35, decay: 0.6, gain: 0.07 });
        k.tone(0, { type: "sawtooth", freq: 110, freqTo: 220, attack: 0.4, decay: 0.7, gain: 0.05, cut: 500 });
      },
    },
    // A big splash as it bursts: a thump, a wash of noise and scattered drips.
    burst: {
      length: 1.3,
      render: (k) => {
        k.tone(0, { type: "sine", freq: 130, freqTo: 45, attack: 0.005, decay: 0.3, gain: 0.3 });
        k.noise(0, { filter: "bandpass", freq: 1400, freqTo: 600, q: 0.7, decay: 0.5, gain: 0.35 });
        k.noise(0.02, { filter: "highpass", freq: 4500, decay: 0.35, gain: 0.15 });
        for (let i = 0; i < 8; i++) k.tone(0.2 + i * 0.07 * k.wobble(0.3), { type: "sine", freq: (900 + k.rnd() * 900), freqTo: 400, decay: 0.06, gain: 0.05 });
      },
    },
  },
});
