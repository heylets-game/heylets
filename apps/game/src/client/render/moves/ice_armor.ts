// Ice Armor (Mage): ice closing over an ally. A thread of frost streams from the Mage's hand to the ally (or, cast on
// the Mage, rises from their own feet), frost spreads in a ring at the ally's feet, faceted pale-blue crystals grow up
// out of the ground round them and lean inward, and a shell of translucent ice plates closes over the body from the
// feet up with a bright glint sweeping across it, mist spilling off and frost sparkles twinkling. The shell then stays
// round the figure, thin and clean, with occasional glints on its facets, for as long as the shield does (ctx.whileShielded):
// it thins as the shield is worn down, and when the shield is spent it cracks apart in flying shards; if it is cut short
// (the Mage's ally falls, the fight ends) it thaws away to sparkles instead.
// Distinct from Frozen (render/conditions/frozen.ts): that is a crust locking someone in place; this is thinner,
// brighter and glints on its facets.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const ICE = "#bfe6ff";
const DEEP = "#7dc4f0";
const WHITE = "#f4fbff";

const THREAD = 0.4; // the frost thread reaches the ally
const CLOSE_AT = 0.45; // the shell begins to close
const CLOSED = 1.15; // and is closed: the ally is struck
const CRYSTALS = 8;

const SHELL_VERT = `
attribute float aR; attribute vec3 aB;
varying float vR; varying vec3 vB; varying vec3 vL; varying vec3 vV;
void main(){ vR = aR; vB = aB; vL = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = mv.xyz; gl_Position = projectionMatrix * mv; }`;
const SHELL_FRAG = `
varying float vR; varying vec3 vB; varying vec3 vL; varying vec3 vV;
uniform float uT; uniform float uClose; uniform float uSweep; uniform float uFade; uniform vec3 uIce; uniform vec3 uWhite;
void main(){
  vec3 n = normalize(cross(dFdx(vV), dFdy(vV)));
  float fres = pow(1.0 - abs(dot(n, normalize(-vV))), 2.0);
  float edge = 1.0 - smoothstep(0.0, 0.07, min(vB.x, min(vB.y, vB.z)));
  float reveal = 1.0 - smoothstep(uClose - 0.25, uClose, vL.y);
  float rim = smoothstep(uClose - 0.25, uClose - 0.1, vL.y) * reveal; // a bright line where the plates are closing
  float sweep = exp(-pow((vL.y + vL.x * 0.6 - uSweep) * 4.5, 2.0)) * (0.4 + vR);
  float twinkle = pow(max(0.0, sin(uT * 2.6 + vR * 41.0)), 14.0);
  float a = (0.08 + 0.1 * vR + 0.3 * fres + 0.55 * edge + 0.9 * sweep + 0.8 * twinkle + 0.9 * rim) * reveal * uFade;
  vec3 c = mix(uIce, uWhite, clamp(edge * 0.8 + sweep + twinkle + rim, 0.0, 1.0));
  gl_FragColor = vec4(c * (0.7 + 0.5 * vR), a);
}`;

/** A faceted ball, each facet tagged with a random number and each corner with its barycentric weight (for edges). */
function facetedShell(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, 1).toNonIndexed();
  const n = geo.attributes.position!.count;
  const r = new Float32Array(n);
  const b = new Float32Array(n * 3);
  for (let f = 0; f < n / 3; f++) {
    const v = Math.sin(f * 12.9898) * 43758.5453;
    const rnd = v - Math.floor(v);
    for (let k = 0; k < 3; k++) {
      r[f * 3 + k] = rnd;
      b[(f * 3 + k) * 3 + k] = 1;
    }
  }
  geo.setAttribute("aR", new THREE.BufferAttribute(r, 1));
  geo.setAttribute("aB", new THREE.BufferAttribute(b, 3));
  return geo;
}

export const move = defineMove({
  gesture: "cast",
  strikes: "manual",
  lasts: 2.2,
  play(ctx) {
    const who = ctx.targets[0];
    const id = who?.id ?? ctx.caster.id;
    const at = (who?.ground ?? ctx.caster.ground).clone();
    const feet = () => ctx.renderer.unitFeet(id) ?? at;
    const self = id === ctx.caster.id;
    const head = who?.head() ?? ctx.caster.head();
    const h = head ? Math.max(1, head.y - at.y) : 1.4;

    // 1. The thread: frost streams from the hand along an arc to the ally, or rises from the Mage's own feet.
    ctx.sound("shimmer", ctx.caster.ground);
    if (self) {
      ctx.particles.emit({ shape: { kind: "ring", at: at.clone(), radius: 0.7, width: 0.2 }, texture: "flake", rate: 60, duration: THREAD, outward: [-1.5, -0.8], rise: 1.4, lifetime: [0.3, 0.5], size: [0.1, 0.03], color: [WHITE, ICE] });
    } else {
      const to = at.clone().add(new THREE.Vector3(0, h * 0.55, 0));
      const steps = 9;
      for (let i = 0; i <= steps; i++) {
        const p = ctx.arc(ctx.caster.hand, to, 0.5, i / steps);
        const delay = (i / steps) * THREAD;
        ctx.particles.emit({ shape: { kind: "point", at: p }, delay, texture: "flake", burst: 5, speed: [0, 0.4], spread: Math.PI, lifetime: [0.25, 0.45], size: [0.12, 0.03], color: [WHITE, ICE] });
        ctx.particles.emit({ shape: { kind: "point", at: p }, delay, texture: "sparkle", burst: 2, speed: [0, 0.3], spread: Math.PI, lifetime: [0.2, 0.4], size: [0.16, 0], color: [WHITE, ICE] });
      }
      ctx.fx.flash(ctx.caster.hand.clone(), ICE, 0.7);
    }

    // 2. Frost spreads in a ring at the ally's feet.
    ctx.after(THREAD, () => {
      ctx.sound("crackle", at);
      ctx.fx.ring(at, 1.0, ICE, 0.4);
      ctx.particles.emit({ shape: { kind: "disc", at: at.clone(), radius: 0.8 }, texture: "flake", burst: 14, flat: false, speed: [0, 0.6], rise: 0.8, lifetime: [0.5, 0.9], size: [0.12, 0.03], color: [WHITE, ICE] });
    });
    // Cold mist spills off for as long as the ice is closing and a little after.
    ctx.particles.emit({ shape: { kind: "disc", at: at.clone(), radius: 0.7 }, delay: THREAD, texture: "smoke", blend: "normal", rate: 14, duration: 1.2, outward: [0.3, 0.9], rise: 0.05, drag: 1.2, lifetime: [0.8, 1.3], size: [0.3, 0.8], color: ["#f0f9ff", "#cfeaff"], opacity: [0, 0.35, 0] });
    // Sparkles twinkle round the body while it closes.
    ctx.particles.emit({ shape: { kind: "body", feet: at.clone(), height: h, radius: 0.4 }, delay: CLOSE_AT, texture: "sparkle", rate: 26, duration: CLOSED - CLOSE_AT + 0.4, speed: 0, lifetime: [0.3, 0.7], size: [0, 0.2, 0], spin: [-1, 1], color: [WHITE, ICE], opacity: [0, 1, 0], follow: () => feet() });

    let age = 0; // seconds the ice has been up
    // 3. The closing ice: it all rides one group at the ally's feet and stays for as long as the ally's shield does.
    ctx.whileShielded(id, () => {
      let full = Math.max(1, ctx.shield(id)); // the most shield it has had, for how worn it is
      const group = new THREE.Group();
      ctx.renderer.addObject(group);
      let last = at.clone();

      const crystalGeo = new THREE.ConeGeometry(1, 1, 4, 1);
      crystalGeo.translate(0, 0.5, 0);
      const crystalMat = new THREE.MeshStandardMaterial({ color: ICE, emissive: DEEP, emissiveIntensity: 0.4, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.7, flatShading: true, depthWrite: false });
      const crystals: { m: THREE.Mesh; full: THREE.Vector3; at: number }[] = [];
      for (let i = 0; i < CRYSTALS; i++) {
        const a = (i / CRYSTALS) * Math.PI * 2 + 0.3;
        const m = new THREE.Mesh(crystalGeo, crystalMat);
        const r = 0.5 + 0.08 * (i % 2);
        m.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
        // Leaning in toward the body.
        const lean = 0.3 + 0.14 * (i % 2);
        m.rotateY(-a); // local +x now points out from the body
        m.rotateZ(lean); // tipping the point toward -x: inward
        const tall = h * (0.5 + 0.22 * (i % 2));
        group.add(m);
        crystals.push({ m, full: new THREE.Vector3(h * 0.1, tall, h * 0.1), at: 0.05 + (i % 4) * 0.05 });
        m.scale.setScalar(0.001);
      }

      const shellGeo = facetedShell();
      const shellMat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { uT: { value: 0 }, uClose: { value: -1.3 }, uSweep: { value: -2 }, uFade: { value: 1 }, uIce: { value: new THREE.Color(ICE) }, uWhite: { value: new THREE.Color(WHITE) } },
        vertexShader: SHELL_VERT, fragmentShader: SHELL_FRAG,
      });
      const shell = new THREE.Mesh(shellGeo, shellMat);
      shell.scale.set(0.46, h * 0.56, 0.46);
      shell.position.y = h * 0.5;
      group.add(shell);

      const frostMat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { uR: { value: 0 }, uFade: { value: 1 }, uIce: { value: new THREE.Color(ICE) } },
        vertexShader: "varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
        fragmentShader: `varying vec2 vP; uniform float uR; uniform float uFade; uniform vec3 uIce;
          void main(){ float r = length(vP); float a = atan(vP.y, vP.x);
            float spikes = 0.45 + 0.55 * abs(sin(a * 7.0 + r * 9.0));
            float body = (1.0 - smoothstep(uR - 0.12, uR, r)) * spikes * (0.5 + 0.5 * smoothstep(0.0, 0.5, r));
            float rim = smoothstep(uR - 0.16, uR - 0.04, r) * (1.0 - smoothstep(uR - 0.04, uR, r));
            gl_FragColor = vec4(mix(uIce, vec3(1.0), rim), (0.28 * body + 0.8 * rim) * uFade); }`,
      });
      const frost = new THREE.Mesh(new THREE.CircleGeometry(1, 40), frostMat);
      frost.rotation.x = -Math.PI / 2;
      frost.position.y = 0.05;
      group.add(frost);

      // Glints twinkling over the facets while it stays.
      const glints = ctx.particles.emit({ shape: { kind: "body", feet: at.clone(), height: h, radius: 0.4, shell: true }, texture: "sparkle", rate: 0, speed: 0, lifetime: [0.35, 0.7], size: [0, 0.17, 0], spin: [-1, 1], color: [WHITE, ICE], opacity: [0, 1, 0], follow: () => feet() });
      glints.setRate(0);

      let glintClock = 0;
      let closed = false;
      const stopTicker = ctx.renderer.addTicker((dt) => {
        age += Math.min(dt, 0.05);
        const f = ctx.renderer.unitFeet(id);
        if (f) last = f.clone();
        group.visible = !!f;
        group.position.copy(last);

        const closing = Math.min(1, Math.max(0, (age - CLOSE_AT) / (CLOSED - CLOSE_AT)));
        const ease = 1 - (1 - closing) ** 2;
        shellMat.uniforms.uT!.value = age;
        shellMat.uniforms.uClose!.value = -1.3 + 2.6 * ease;
        // The glint sweeps across once as it closes, then crosses again now and then.
        const sweepAge = age - CLOSED;
        shellMat.uniforms.uSweep!.value = sweepAge > 0 && sweepAge < 0.5 ? -1.4 + (sweepAge / 0.5) * 2.8 : ((age - 2) % 1.8) / 0.5 < 1 && age > 2 ? -1.4 + (((age - 2) % 1.8) / 0.5) * 2.8 : -3;
        // The shell thins as the shield is worn down (once it has been laid: the picture shows it a beat after the cast).
        const left = ctx.shield(id);
        if (left > full) full = left;
        const worn = age > CLOSED + 0.3 ? Math.min(1, left / full) : 1;
        const fade = 0.45 + 0.55 * worn;
        shellMat.uniforms.uFade!.value = fade * (0.75 + 0.25 * Math.sin(age * 2));
        shell.scale.set(0.46 * (1.12 - 0.12 * Math.min(1, closing * 1.5)), h * 0.56 * (1.1 - 0.1 * Math.min(1, closing * 1.5)), 0.46 * (1.12 - 0.12 * Math.min(1, closing * 1.5)));
        shell.rotation.y = age * 0.15;

        const frostK = Math.min(1, Math.max(0, (age - THREAD) / 0.35));
        frost.scale.setScalar(0.95);
        frostMat.uniforms.uR!.value = 0.05 + 0.9 * (1 - (1 - frostK) ** 2);
        frostMat.uniforms.uFade!.value = Math.min(1, frostK * 3) * fade;

        for (const c of crystals) {
          const k = Math.min(1, Math.max(0, (age - THREAD - c.at) / 0.4));
          const e = 1 - (1 - k) ** 3;
          const s = Math.max(0.001, e * fade);
          c.m.scale.set(c.full.x * s, c.full.y * s, c.full.z * s);
        }
        crystalMat.opacity = 0.7 * (0.4 + 0.6 * fade);
        crystalMat.emissiveIntensity = 0.4 + 0.12 * Math.sin(age * 3);

        if (age >= CLOSED && !closed) closed = true;
        // Occasional glints on the facets while it stays.
        if (closed) {
          glintClock += dt;
          if (glintClock > 0.45) {
            glintClock = 0;
            glints.burst(1);
          }
        }
      });

      return (ended) => {
        stopTicker();
        glints.stop();
        const where = last.clone();
        if (ended) {
          // The shield is spent: the shell cracks apart, shards flung out from the body and a ring of light.
          ctx.sound("crack", where);
          ctx.fx.flash(where.clone().add(new THREE.Vector3(0, h * 0.5, 0)), WHITE, 1.2);
          ctx.fx.ring(where, 1.3, ICE, 0.4);
          ctx.particles.emit({ shape: { kind: "body", feet: where, height: h * 0.9, radius: 0.35 }, texture: "chip", blend: "normal", burst: 26, outward: [1.5, 3.5], speed: [0.5, 2], gravity: 8, spin: [-9, 9], lifetime: [0.4, 0.8], size: [0.16, 0.05], color: [ICE, WHITE, DEEP], opacity: [1, 1, 0] });
          ctx.particles.emit({ shape: { kind: "body", feet: where, height: h * 0.9, radius: 0.3 }, texture: "streak", burst: 12, outward: [2, 4], speed: [0, 0.5], lifetime: [0.2, 0.4], size: [0.2, 0.02], color: [WHITE, ICE] });
        }
        // It thaws away (or what is left of it after the crack): pale chips and sparkles drop where it stood.
        ctx.particles.emit({ shape: { kind: "body", feet: where, height: h * 0.8, radius: 0.35 }, texture: "chip", blend: "normal", burst: 12, speed: [0.2, 1.2], outward: [0.2, 1], gravity: 5, lifetime: [0.5, 0.9], size: [0.1, 0.04], spin: [-5, 5], color: [ICE, DEEP], opacity: [0.9, 0.9, 0] });
        ctx.particles.emit({ shape: { kind: "body", feet: where, height: h * 0.9, radius: 0.3 }, texture: "sparkle", burst: 14, speed: [0.2, 1], spread: Math.PI, lifetime: [0.4, 0.9], size: [0.15, 0], color: [WHITE, ICE] });
        if (!ended) ctx.sound("melt", where);
        ctx.renderer.removeObject(group);
        crystalGeo.dispose();
        crystalMat.dispose();
        shellGeo.dispose();
        shellMat.dispose();
        frost.geometry.dispose();
        frostMat.dispose();
      };
    }, 0);

    // 4. The shell is closed: the ally is struck (shielded) and a flash and a ring of light go out.
    ctx.after(CLOSED, () => {
      ctx.sound("chime", at);
      ctx.strikeAll();
      const chest = at.clone().add(new THREE.Vector3(0, h * 0.5, 0));
      ctx.fx.flash(chest, WHITE, 1.4);
      ctx.fx.ring(at, 1.4, ICE, 0.45);
      ctx.particles.emit({ shape: { kind: "body", feet: at.clone(), height: h, radius: 0.35 }, texture: "sparkle", burst: 22, speed: [0.6, 1.8], spread: Math.PI, gravity: 0.6, lifetime: [0.4, 0.9], size: [0.18, 0], color: [WHITE, ICE], follow: () => feet() });
      ctx.particles.emit({ shape: { kind: "ring", at: at.clone(), radius: 0.5, width: 0.2 }, texture: "streak", burst: 10, outward: [1.5, 3], speed: [0, 0.5], lifetime: [0.25, 0.4], size: [0.2, 0.02], color: [WHITE, ICE] });
    });
  },
});

export const sounds = defineSounds({
  attack: {
    length: 0.7,
    render: (k) => {
      k.tone(0, { type: "sine", freq: 900 * k.wobble(0.03), freqTo: 2600, attack: 0.25, decay: 0.3, gain: 0.07 });
      k.tone(0.04, { type: "triangle", freq: 1350 * k.wobble(0.03), freqTo: 3400, attack: 0.25, decay: 0.28, gain: 0.04 });
      k.noise(0, { filter: "highpass", freq: 4500, freqTo: 8000, attack: 0.3, decay: 0.2, gain: 0.07 });
    },
  },
  cues: {
    // A crystalline rising shimmer as the thread streams.
    shimmer: {
      length: 0.6,
      render: (k) => {
        for (let i = 0; i < 5; i++) k.tone(i * 0.05, { type: "sine", freq: (1500 + i * 420) * k.wobble(0.02), freqTo: (2100 + i * 520), attack: 0.1, decay: 0.3, gain: 0.035 });
        k.noise(0, { filter: "bandpass", freq: 5000, freqTo: 9000, q: 3, attack: 0.25, decay: 0.2, gain: 0.05 });
      },
    },
    // Crisp ice forming: brittle ticks.
    crackle: {
      length: 0.9,
      render: (k) => {
        for (let i = 0; i < 12; i++) k.noise(0.03 + i * 0.055 * k.wobble(0.3), { filter: "bandpass", freq: 3600 * k.wobble(0.4), q: 7, decay: 0.035, gain: 0.2 + k.rnd() * 0.1 });
        k.noise(0, { filter: "highpass", freq: 5500, decay: 0.6, gain: 0.05, attack: 0.15 });
      },
    },
    // A clear glassy chime as the shell closes.
    chime: {
      length: 1.2,
      render: (k) => {
        k.tone(0, { type: "sine", freq: 1760, decay: 0.9, gain: 0.14 });
        k.tone(0, { type: "sine", freq: 2637, decay: 0.7, gain: 0.08 });
        k.tone(0.02, { type: "triangle", freq: 3520, decay: 0.45, gain: 0.04 });
        k.noise(0, { filter: "bandpass", freq: 3000, q: 2, decay: 0.08, gain: 0.2 });
      },
      play: { gainDb: -2 },
    },
    // The shell cracks apart as the shield is spent: a sharp split and a spill of glass.
    crack: {
      length: 0.9,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 2600, freqTo: 6000, q: 2, attack: 0.002, decay: 0.07, gain: 0.3 });
        k.tone(0, { type: "triangle", freq: 1900, freqTo: 700, attack: 0.002, decay: 0.12, gain: 0.1 });
        for (let i = 0; i < 9; i++) k.tone(0.05 + i * 0.05 * k.wobble(0.3), { type: "sine", freq: (3200 - i * 220) * k.wobble(0.1), decay: 0.1, gain: 0.07 });
        k.noise(0.04, { filter: "highpass", freq: 5000, decay: 0.4, gain: 0.07 });
      },
      play: { gainDb: -1 },
    },
    // The shell thaws: a few soft tinkles falling.
    melt: {
      length: 0.8,
      render: (k) => {
        for (let i = 0; i < 6; i++) k.tone(0.04 + i * 0.09 * k.wobble(0.3), { type: "sine", freq: (2400 - i * 200) * k.wobble(0.08), decay: 0.12, gain: 0.06 });
        k.noise(0, { filter: "highpass", freq: 5000, decay: 0.3, gain: 0.05 });
      },
      play: { gainDb: -3 },
    },
  },
});
