// Lead the Charge (Paladin): a rallying lunge. As the Paladin sets off a gold ring sweeps out over the whole 2-hex
// reach round the take-off spot, warm light rises off every ally in it (up-chevrons for the movement they are given,
// and a green-gold glint for the heal, the Paladin's included), and a horn calls. The Paladin gathers, kicking dust back
// off the hex, and springs low and fast straight into the enemy's face as a Dire Wolf's Lunge does, the weapon heaved
// overhead in the air and brought down as they land, a streaming golden banner-ribbon of light and sparks behind. On
// landing a heavy golden shockwave and dust ring roll out round the struck enemy under a radiant vertical slash, with
// sparks and debris; then the Paladin settles onto the hex they took beside them.
//
// The move carries the Paladin itself (`carries`, WorldRenderer.leapAt) and times its landing to that leap.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const GOLD = "#fbbf24";
const WARM = "#fff3c4";
const HEAL = "#a8f0a0";
const DUST = "#c9a86a";

const RIBBON_POINTS = 28;
const RIBBON_LIFE = 0.45; // seconds a piece of the ribbon lasts

export const move = defineMove({
  gesture: "none",
  carries: true,
  strikes: "manual",
  lasts: 2.2,
  play(ctx) {
    const from = ctx.caster.ground.clone();
    const foe = ctx.targets.find((t) => t.outcome !== "healed") ?? null;
    const foeAt = (foe?.ground ?? ctx.aimedGround ?? ctx.areaCentre).clone();
    // One hex wide, in world units, from the map itself.
    const hex = ctx.hexPoint({ q: 0, r: 0 }).distanceTo(ctx.hexPoint({ q: 1, r: 0 })) || 1;
    const R = hex * 2; // the rally reaches 2 hexes
    const up = new THREE.Vector3(0, 1, 0);
    // The lunge itself: the Paladin is carried into the foe's face, an overhead blow coming down as they land.
    const lands = foe ? ctx.renderer.leapAt(ctx.caster.id, foe.id, { to: ctx.caster.leapsTo, swing: "slam" }) : 0;
    const LAND = lands > 0 ? lands : 0.4;
    const back = from.clone().sub(foeAt).setY(0);
    if (back.lengthSq() < 1e-4) back.set(-1, 0, 0);
    back.normalize();

    // ---- Take-off: the horn, and the rally flares over the whole reach.
    ctx.sound("horn", from);
    ctx.fx.flash(from.clone().add(new THREE.Vector3(0, 0.6, 0)), WARM, 2);
    ctx.fx.ring(from, R, GOLD, 0.5);
    ctx.fx.ring(from, R * 0.6, WARM, 0.4);
    ctx.particles.emit({ shape: { kind: "disc", at: from.clone(), radius: R }, texture: "glow", burst: 1, lifetime: [0.5, 0.6], size: [R * 0.9, R * 2.2], color: [GOLD, "#7a5410"], opacity: [0, 0.5, 0], flat: true });
    ctx.particles.emit({ shape: { kind: "ring", at: from.clone(), radius: 0.4, width: 0.2 }, texture: "ring", burst: 2, lifetime: [0.5, 0.55], size: [0.4, R * 2.1], color: [WARM, GOLD], opacity: [0.9, 0], flat: true });
    ctx.particles.emit({ shape: { kind: "disc", at: from.clone(), radius: 0.5 }, texture: "streak", burst: 18, outward: [R * 2, R * 3.4], speed: [0, 0.5], lifetime: [0.3, 0.5], size: [0.28, 0.03], color: [WARM, GOLD] });
    ctx.particles.emit({ shape: { kind: "disc", at: from.clone(), radius: R * 0.9 }, texture: "sparkle", burst: 22, rise: 1.4, speed: [0.2, 0.8], lifetime: [0.5, 1], size: [0.16, 0.03], color: [WARM, GOLD] });

    // Every ally in it: warm light rising, chevrons of speed, the heal's glint (the Paladin too).
    const allies = ctx.targets.filter((t) => t.outcome === "healed");
    const self = !allies.some((t) => t.id === ctx.caster.id);
    const glint = (feet: () => THREE.Vector3 | null, ground: THREE.Vector3, chest: THREE.Vector3, chevrons: boolean) => {
      const body = { kind: "body" as const, feet: ground.clone(), height: 1.5, radius: 0.35 };
      ctx.fx.flash(chest.clone(), GOLD, 1);
      ctx.particles.emit({ shape: body, texture: "glow", burst: 8, rise: 2.2, speed: [0.2, 0.8], lifetime: [0.5, 0.9], size: [0.22, 0.04], color: [WARM, GOLD], follow: feet });
      ctx.particles.emit({ shape: body, texture: "sparkle", burst: 7, rise: 1.6, lifetime: [0.5, 1], size: [0.15, 0.03], color: [HEAL, WARM], follow: feet });
      if (chevrons) {
        // Small upward arrows of light: pointed streaks that climb the body one after another.
        ctx.particles.emit({ shape: { kind: "ring", at: ground.clone(), radius: 0.3, width: 0.1 }, texture: "streak", burst: 0, rate: 16, duration: 0.5, rise: 2.8, speed: [0, 0.2], lifetime: [0.5, 0.7], size: [0.22, 0.05], color: [WARM, GOLD], opacity: [0, 1, 0], follow: feet });
      }
    };
    ctx.after(0.1, () => {
      ctx.sound("chime", from, { delay: 0.05 });
      for (const t of allies) glint(t.feet, t.ground, t.chest, t.id !== ctx.caster.id);
      if (self) glint(ctx.caster.feet, from, from.clone().add(new THREE.Vector3(0, 0.8, 0)), false);
    });

    // ---- The spring: dust and grit kicked back off the hex as they push off.
    const kick = back.clone().add(up.clone().multiplyScalar(0.5)).normalize();
    ctx.particles.emit({ shape: { kind: "disc", at: from.clone(), radius: 0.4 }, texture: "smoke", blend: "normal", burst: 14, delay: 0.1, speed: [0.6, 2.2], direction: kick, spread: 0.7, drag: 1.2, rise: 0.3, lifetime: [0.4, 0.8], size: [0.3, 0.8], color: [DUST, "#6b5a3c"], opacity: [0.7, 0] });
    ctx.particles.emit({ shape: { kind: "disc", at: from.clone(), radius: 0.3 }, texture: "chip", blend: "normal", burst: 10, delay: 0.1, speed: [2, 4.5], direction: kick, spread: 0.6, gravity: 12, lifetime: [0.4, 0.7], size: [0.12, 0.08], color: [DUST, "#8a7448"], spin: [-9, 9] });

    // ---- The lunge: a banner-ribbon of light along the way, with sparks and speed lines, riding the Paladin.
    ctx.after(0.12, () => ctx.sound("whoosh", from));
    ctx.particles.emit({ shape: { kind: "point", at: from.clone().add(new THREE.Vector3(0, 0.9, 0)) }, texture: "sparkle", burst: 0, rate: 70, duration: LAND - 0.1, delay: 0.1, spread: Math.PI, speed: [0.1, 0.9], gravity: 1, lifetime: [0.3, 0.6], size: [0.16, 0.02], color: [WARM, GOLD], follow: () => ctx.caster.feet()?.add(new THREE.Vector3(0, 0.9, 0)) ?? null });
    ctx.particles.emit({ shape: { kind: "point", at: from.clone().add(new THREE.Vector3(0, 0.9, 0)) }, texture: "streak", burst: 0, rate: 40, duration: LAND - 0.1, delay: 0.1, spread: 0.5, speed: [0, 0.4], lifetime: [0.2, 0.4], size: [0.3, 0.03], color: [WARM, GOLD], follow: () => ctx.caster.feet()?.add(new THREE.Vector3(0, 0.9, 0)) ?? null });

    const pos = new Float32Array(RIBBON_POINTS * 2 * 3);
    const alpha = new Float32Array(RIBBON_POINTS * 2);
    const along = new Float32Array(RIBBON_POINTS * 2);
    const idx: number[] = [];
    for (let i = 0; i < RIBBON_POINTS - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aA", new THREE.BufferAttribute(alpha, 1));
    geo.setAttribute("aW", new THREE.BufferAttribute(along, 1));
    geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uA: { value: new THREE.Color(GOLD) }, uB: { value: new THREE.Color(WARM) } },
      vertexShader: "attribute float aA; attribute float aW; varying float vA; varying float vW; void main(){ vA = aA; vW = aW; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: "varying float vA; varying float vW; uniform vec3 uA; uniform vec3 uB; void main(){ float edge = 1.0 - abs(vW * 2.0 - 1.0); vec3 c = mix(uA, uB, edge * edge); gl_FragColor = vec4(c * (0.6 + edge), vA * (0.25 + 0.75 * edge)); }",
    });
    const ribbon = new THREE.Mesh(geo, mat);
    ribbon.frustumCulled = false;
    ribbon.visible = false;
    ctx.add(ribbon);
    const trail: { p: THREE.Vector3; t: number }[] = [];
    let landed = false;

    // ---- Landing: heavy golden ground shockwave, dust ring, a radiant slash, sparks and debris.
    ctx.after(LAND, () => {
      landed = true;
      ctx.sound("land", foeAt);
      ctx.strikeAll();
      const at = foeAt.clone();
      ctx.fx.flash(at.clone().add(new THREE.Vector3(0, 0.7, 0)), WARM, 2.6);
      ctx.fx.ring(at, hex * 2.6, GOLD, 0.55);
      ctx.fx.ring(at, hex * 1.5, WARM, 0.4);
      ctx.particles.emit({ shape: { kind: "ring", at: at.clone(), radius: 0.3, width: 0.15 }, texture: "ring", burst: 2, lifetime: [0.5, 0.6], size: [0.5, hex * 4.5], color: [WARM, GOLD], opacity: [1, 0], flat: true });
      ctx.particles.emit({ shape: { kind: "ring", at: at.clone(), radius: 0.4, width: 0.3 }, texture: "smoke", blend: "normal", burst: 22, outward: [hex * 1.6, hex * 3], rise: 0.4, drag: 1, lifetime: [0.6, 1], size: [0.35, 0.9], color: [DUST, "#6b5a3c"], opacity: [0.7, 0] });
      // A radiant vertical slash through them.
      ctx.particles.emit({ shape: { kind: "point", at: at.clone().add(new THREE.Vector3(0, 0.9, 0)) }, texture: "streak", burst: 3, speed: [0, 0.1], lifetime: [0.2, 0.3], size: [2.4, 0.05], color: [WARM, GOLD], angle: Math.PI / 2, opacity: [1, 0] });
      ctx.particles.emit({ shape: { kind: "point", at: at.clone().add(new THREE.Vector3(0, 0.9, 0)) }, texture: "glow", burst: 4, lifetime: [0.2, 0.35], size: [0.5, 1.6], color: [WARM, GOLD], opacity: [0.9, 0] });
      ctx.particles.emit({ shape: { kind: "disc", at: at.clone().add(new THREE.Vector3(0, 0.3, 0)), radius: 0.4 }, texture: "streak", burst: 26, outward: [2, 6], speed: [1, 4], direction: up, spread: 0.9, gravity: 8, lifetime: [0.3, 0.7], size: [0.22, 0.03], color: [WARM, GOLD] });
      ctx.particles.emit({ shape: { kind: "disc", at: at.clone(), radius: 0.5 }, texture: "chip", blend: "normal", burst: 14, outward: [1, 3.5], speed: [2, 5], direction: up, spread: 0.7, gravity: 12, lifetime: [0.5, 0.9], size: [0.14, 0.1], color: [DUST, "#8a7448"], spin: [-8, 8] });
    });

    ctx.every((_dt, age) => {
      if (age >= 0.1 && !landed) {
        const f = ctx.caster.feet();
        if (f) trail.push({ p: f.clone(), t: age });
        if (trail.length > RIBBON_POINTS) trail.shift();
      }
      // The ribbon is a tall strip standing along the path, each piece fading with its age.
      const n = trail.length;
      ribbon.visible = n > 1;
      for (let i = 0; i < RIBBON_POINTS; i++) {
        const s = trail[Math.min(i, n - 1)];
        if (!s) break;
        const a = Math.max(0, 1 - (age - s.t) / RIBBON_LIFE);
        const wave = Math.sin(age * 14 + i * 0.7) * 0.06;
        const o = i * 6;
        pos[o] = s.p.x; pos[o + 1] = s.p.y + 1.25 + wave; pos[o + 2] = s.p.z;
        pos[o + 3] = s.p.x; pos[o + 4] = s.p.y + 0.55 - wave; pos[o + 5] = s.p.z;
        alpha[i * 2] = alpha[i * 2 + 1] = a;
        along[i * 2] = 0; along[i * 2 + 1] = 1;
      }
      geo.attributes.position!.needsUpdate = true;
      geo.attributes.aA!.needsUpdate = true;
      geo.attributes.aW!.needsUpdate = true;
      return age < LAND + RIBBON_LIFE + 0.1;
    });
    return () => {
      ctx.remove(ribbon);
      geo.dispose();
      mat.dispose();
    };
  },
});

export const sounds = defineSounds({
  attack: {
    length: 0.3,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 700 * k.wobble(0.1), freqTo: 2200, q: 1, attack: 0.05, decay: 0.2, gain: 0.12 });
    },
  },
  impact: {
    length: 0.7,
    render: (k) => {
      // A heavy armoured thud with a metallic ring.
      k.tone(0, { type: "sine", freq: 150 * k.wobble(0.05), freqTo: 45, attack: 0.003, decay: 0.4, gain: 0.5 });
      k.noise(0, { filter: "lowpass", freq: 1600, freqTo: 250, attack: 0.003, decay: 0.3, gain: 0.35 });
      k.tone(0.01, { type: "square", freq: 1180 * k.wobble(0.03), decay: 0.45, gain: 0.06, cut: 3500 });
      k.tone(0.01, { type: "triangle", freq: 1770 * k.wobble(0.03), decay: 0.4, gain: 0.05 });
    },
  },
  heal: {
    length: 0.6,
    render: (k) => {
      k.tone(0, { type: "sine", freq: 1046 * k.wobble(0.02), decay: 0.5, gain: 0.1 });
      k.tone(0.07, { type: "sine", freq: 1568 * k.wobble(0.02), decay: 0.45, gain: 0.07 });
    },
  },
  cues: {
    // A stirring horn call, rising a fifth.
    horn: {
      length: 0.8,
      render: (k) => {
        k.tone(0, { type: "sawtooth", freq: 196 * k.wobble(0.01), freqTo: 294, attack: 0.12, decay: 0.55, gain: 0.14, cut: 1200 });
        k.tone(0, { type: "square", freq: 392 * k.wobble(0.01), freqTo: 588, attack: 0.12, decay: 0.55, gain: 0.05, cut: 1600 });
        k.tone(0.3, { type: "sawtooth", freq: 294, freqTo: 392, attack: 0.05, decay: 0.4, gain: 0.1, cut: 1400 });
      },
    },
    // Rushing air through the leap.
    whoosh: {
      length: 0.6,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 500, freqTo: 3000, q: 0.9, attack: 0.18, decay: 0.3, gain: 0.3 });
        k.noise(0.1, { filter: "highpass", freq: 3500, decay: 0.3, gain: 0.07 });
      },
    },
    // The landing, heavy: thud, ring of mail and a rumble.
    land: {
      length: 0.9,
      render: (k) => {
        k.tone(0, { type: "sine", freq: 120, freqTo: 36, attack: 0.004, decay: 0.6, gain: 0.45 });
        k.noise(0, { filter: "lowpass", freq: 900, freqTo: 150, attack: 0.004, decay: 0.5, gain: 0.3 });
        k.tone(0.02, { type: "triangle", freq: 880 * k.wobble(0.03), decay: 0.5, gain: 0.07 });
      },
    },
    // A warm chime for the heal.
    chime: {
      length: 0.9,
      render: (k) => {
        k.tone(0, { type: "sine", freq: 784 * k.wobble(0.01), decay: 0.7, gain: 0.1 });
        k.tone(0.08, { type: "sine", freq: 1175 * k.wobble(0.01), decay: 0.7, gain: 0.08 });
        k.tone(0.16, { type: "sine", freq: 1568 * k.wobble(0.01), decay: 0.6, gain: 0.06 });
      },
    },
  },
});
