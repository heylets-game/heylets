// Deflect (Warden): the Warden raises their shield and a ring of angled, translucent steel-blue shield facets (a kite
// shield each) whirls up round them, spinning fast with a bright rim glint sweeping round the ring, then slows and
// settles into an orbit and fades as the Deflecting look (render/conditions/deflecting.ts) takes over.
//
// A blow glancing off the Warden onto the nearest enemy is a `hit` event with what "deflect" by the Warden: heard
// through ctx.onEvent for as long as the Warden stays Deflecting, it draws a bolt of light off the shield onto that
// enemy. (It is drawn here and not by the Deflecting look because that file was being edited elsewhere when this was
// written: LookCtx.onEvent can take it over; see docs/todo/combat.md.)
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const STEEL = "#93c5fd";
const WHITE = "#ffffff";

const FACETS = 6;
const RISE = 0.45; // the shield is up: the Warden is struck (shielded)
const LIFE = 1.7; // the ring has settled and faded

/** A kite shield: broad shoulders, pointed foot, 1 wide and 1 tall about its middle. */
function kite(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 0.5);
  s.lineTo(0.32, 0.18);
  s.lineTo(0.22, -0.2);
  s.lineTo(0, -0.5);
  s.lineTo(-0.22, -0.2);
  s.lineTo(-0.32, 0.18);
  s.closePath();
  return new THREE.ShapeGeometry(s);
}

export const move = defineMove({
  gesture: "cast",
  magic: false,
  strikes: "manual",
  lasts: LIFE + 0.2,
  play(ctx) {
    const at = ctx.caster.ground.clone();
    const head = ctx.caster.head();
    const h = head ? Math.max(1, head.y - at.y) : 1.4;

    const group = new THREE.Group();
    const geo = kite();
    const edges = new THREE.EdgesGeometry(geo);
    const fill = new THREE.MeshBasicMaterial({ color: STEEL, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    const rim = new THREE.LineBasicMaterial({ color: WHITE, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    const facets: { pivot: THREE.Group; line: THREE.LineSegments }[] = [];
    for (let i = 0; i < FACETS; i++) {
      const pivot = new THREE.Group();
      const m = new THREE.Mesh(geo, fill);
      const line = new THREE.LineSegments(edges, rim.clone());
      for (const o of [m, line]) {
        o.position.set(0, 0, 0.7);
        o.scale.set(h * 0.5, h * 0.5, 1);
        o.rotation.x = -0.25; // leaning back like an angled plate
        pivot.add(o);
      }
      pivot.rotation.y = (i / FACETS) * Math.PI * 2;
      group.add(pivot);
      facets.push({ pivot, line });
    }
    group.position.copy(at);
    ctx.add(group);

    ctx.sound("shing", ctx.caster.ground);
    ctx.sound("whirr", ctx.caster.ground, { delay: 0.1 });

    // A blow glancing off the Warden: a bolt of light flies off the shield onto the enemy it is turned on, while the Warden holds Deflecting.
    const began = performance.now();
    const caster = ctx.caster.id;
    ctx.onEvent((ev) => {
      if (ev.t !== "hit" || ev.what !== "deflect" || ev.actor !== caster) return;
      const from = ctx.renderer.unitAnchors(caster)?.core;
      const to = ctx.renderer.unitAnchors(ev.target)?.core;
      if (!from || !to) return;
      const off = from.clone();
      ctx.fx.flash(off.clone(), WHITE, 1.1);
      ctx.fx.ring(ctx.caster.feet() ?? at, 1.0, STEEL, 0.3);
      ctx.sound("shing", ctx.caster.feet() ?? at);
      ctx.fx.launch("bolt", off, to.clone(), STEEL, () => {
        const now = ctx.renderer.unitAnchors(ev.target)?.core ?? to;
        ctx.fx.flash(now.clone(), WHITE, 1.0);
        ctx.particles.emit({ shape: { kind: "point", at: now.clone() }, texture: "streak", burst: 8, speed: [1.5, 3.5], spread: Math.PI, gravity: 2, lifetime: [0.2, 0.4], size: [0.18, 0.02], color: [WHITE, STEEL] });
      });
    }, () => performance.now() - began < 4000 || ctx.holds(caster, "deflecting"));

    // The shield flashes up and a ring of light runs out from the feet.
    ctx.fx.ring(at, 1.2, STEEL, 0.4);
    ctx.fx.flash(at.clone().add(new THREE.Vector3(0, h * 0.5, 0)), WHITE, 1.0);
    ctx.particles.emit({ shape: { kind: "ring", at: at.clone(), radius: 0.7, width: 0.15 }, texture: "sparkle", rate: 40, duration: RISE + 0.3, speed: 0, rise: 0.6, lifetime: [0.4, 0.7], size: [0, 0.17, 0], color: [WHITE, STEEL], opacity: [0, 1, 0], follow: () => ctx.caster.feet() });

    let spin = 0;
    ctx.every((dt, age) => {
      const k = Math.min(1, age / RISE);
      const settle = Math.min(1, Math.max(0, (age - 0.7) / 0.6)); // whirl slows to the orbit
      spin += dt * (11 * (1 - settle) + 1.6 * settle) * (1 - (1 - k) ** 2 * 0.5);
      const f = ctx.caster.feet();
      if (f) group.position.copy(f);
      const fade = age > LIFE - 0.5 ? Math.max(0, (LIFE - age) / 0.5) : 1;
      const sweep = (age * 3.2) % 1; // the glint's place round the ring
      group.position.y += h * (0.25 + 0.25 * k);
      group.rotation.y = spin;
      const radius = 1.4 - 0.4 * k;
      fill.opacity = 0.28 * Math.min(1, k * 2) * fade;
      facets.forEach((c, i) => {
        c.pivot.children.forEach((o) => o.position.z = 0.7 * radius);
        const d = Math.abs(((i / FACETS - sweep + 1.5) % 1) - 0.5); // 0 where the glint is
        (c.line.material as THREE.LineBasicMaterial).opacity = Math.min(1, (0.5 + 1.2 * Math.max(0, 1 - d * 4)) * k) * fade;
      });
      return age < LIFE;
    });

    ctx.after(RISE, () => {
      ctx.sound("hum", ctx.caster.ground);
      ctx.strikeAll();
      ctx.particles.emit({ shape: { kind: "ring", at: at.clone(), radius: 0.9, width: 0.2 }, texture: "streak", burst: 10, outward: [1, 2.2], speed: [0, 0.4], lifetime: [0.25, 0.4], size: [0.2, 0.02], color: [WHITE, STEEL] });
    });
    ctx.after(LIFE, () => {
      ctx.remove(group);
      geo.dispose();
      edges.dispose();
      fill.dispose();
      rim.dispose();
      for (const c of facets) (c.line.material as THREE.Material).dispose();
    });
  },
});

export const sounds = defineSounds({
  attack: {
    length: 0.5,
    render: (k) => {
      k.tone(0, { type: "sine", freq: 600, freqTo: 900, attack: 0.1, decay: 0.2, gain: 0.04 });
    },
  },
  cues: {
    // A metallic shing as the shield rises.
    shing: {
      length: 0.7,
      render: (k) => {
        k.noise(0, { filter: "highpass", freq: 6000, freqTo: 9000, decay: 0.35, gain: 0.18 });
        k.tone(0, { type: "sawtooth", freq: 1900 * k.wobble(0.02), freqTo: 3200, decay: 0.3, gain: 0.07 });
        k.tone(0.01, { type: "sine", freq: 4200, decay: 0.5, gain: 0.05 });
        k.noise(0, { filter: "bandpass", freq: 3000, q: 4, decay: 0.05, gain: 0.2 });
      },
    },
    // The whirring hum of the spinning facets, slowing.
    whirr: {
      length: 1.3,
      render: (k) => {
        k.tone(0, { type: "triangle", freq: 420, freqTo: 150, attack: 0.2, decay: 1.0, gain: 0.08 });
        k.tone(0, { type: "sine", freq: 840, freqTo: 300, attack: 0.2, decay: 0.9, gain: 0.04 });
        k.noise(0, { filter: "bandpass", freq: 1800, freqTo: 600, q: 2, attack: 0.25, decay: 0.9, gain: 0.07 });
      },
    },
    // A bright ringing as the shield sets.
    hum: {
      length: 0.9,
      render: (k) => {
        k.tone(0, { type: "sine", freq: 1320, decay: 0.7, gain: 0.07 });
        k.tone(0, { type: "sine", freq: 1980, decay: 0.5, gain: 0.04 });
      },
      play: { gainDb: -3 },
    },
  },
});
