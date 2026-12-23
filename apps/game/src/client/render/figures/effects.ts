// The effects a figure throws off while it acts: music notes, motes, gun smoke and weapon swooshes.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Act, CAST } from "./acts";
import { Pt } from "./geometry";
import { spare } from "./state";

/**
 * An instrument played, for a bard's song: a lute is strummed, the hand going down and up across its strings; a
 * flute is lifted level to the mouth in both hands. The player sways and bobs in time, and notes rise from the
 * instrument with a few wisps curling up among them (see makeNotes). What the song does begins at `emit`.
 */
export const PLAY = { emit: 0.5, over: 2.4 };
/** When each note of a song leaves the instrument, how long a note lasts, and the same for the wisps among them. */
const NOTE_AT = [0.28, 0.44, 0.6, 0.78, 0.94, 1.1, 1.28, 1.44];
const NOTE_LIFE = 0.95;
const WISP_AT = [0.32, 0.68, 1.04, 1.36];
const WISP_LIFE = 1.15;
/**
 * The notes of a song: quavers that pop out of the instrument, rise swaying and fade, some in `color` and some
 * pale, and wisps of pale ribbon that curl up among them, turning and thinning as they go. Where each is depends
 * only on how far into the song it is, so a song held still, or stepped a frame at a time, shows the same notes.
 * Past a `spread` of 1 they start further apart and fan out wider as they climb (a squeeze box's, off the width
 * of its bellows).
 */
export function makeNotes(color: string, spread = 1) {
  const group = new THREE.Group();
  group.visible = false;
  // A quaver: a tilted head, a stem and a flag.
  const head = new THREE.IcosahedronGeometry(0.42, 1);
  head.scale(1, 0.74, 0.55).rotateZ(0.4);
  const stem = new THREE.BoxGeometry(0.1, 1.55, 0.1).translate(0.36, 0.78, 0).toNonIndexed();
  const flag = new THREE.BoxGeometry(0.55, 0.16, 0.1).rotateZ(-0.55).translate(0.6, 1.4, 0).toNonIndexed();
  const quaver = mergeGeometries([head, stem, flag])!;
  for (const piece of [head, stem, flag]) piece.dispose();
  // A wisp: a thin ribbon winding up and out, like breath on a cold morning.
  const curl = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => new THREE.Vector3(Math.cos(i * 0.85) * 0.12 * i, i * 0.34, Math.sin(i * 0.85) * 0.12 * i))), 24, 0.045, 4);
  spare.push(quaver, curl);
  const fleck = (geometry: THREE.BufferGeometry, tint: string) => {
    const material = new THREE.MeshBasicMaterial({ color: tint, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.visible = false;
    group.add(mesh);
    spare.push(material);
    return { mesh, material };
  };
  const notes = NOTE_AT.map((_, i) => fleck(quaver, i % 3 === 2 ? "#fff6dc" : color));
  const wisps = WISP_AT.map(() => fleck(curl, "#fff6dc"));
  return {
    group,
    hide() {
      group.visible = false;
    },
    /** The song `t` seconds in, its notes rising from `from` (in the frame the group hangs in). */
    show(t: number, from: THREE.Vector3) {
      group.visible = true;
      notes.forEach(({ mesh, material }, i) => {
        const age = t - NOTE_AT[i];
        mesh.visible = age > 0 && age < NOTE_LIFE;
        if (!mesh.visible) return;
        const k = age / NOTE_LIFE;
        // Each keeps to its own side of the rest, and wanders as it climbs.
        const side = (((i * 37) % 7) - 3) * 0.75 * spread * (1 + age * (spread - 1));
        mesh.position.set(from.x + side + Math.sin(age * 4.5 + i * 1.9) * 1.1, from.y + 0.5 + age * 8.5, from.z + 1.2 + age * 1.2);
        mesh.rotation.z = Math.sin(age * 5 + i) * 0.35;
        const size = (2.1 + (i % 2) * 0.6) * Math.min(1, age / 0.12);
        mesh.scale.set(i % 2 ? -size : size, size, size);
        material.opacity = 1 - k * k;
      });
      wisps.forEach(({ mesh, material }, j) => {
        const age = t - WISP_AT[j];
        mesh.visible = age > 0 && age < WISP_LIFE;
        if (!mesh.visible) return;
        const k = age / WISP_LIFE;
        mesh.position.set(from.x + Math.sin(age * 2 + j * 2.1) * 0.9 + (j % 2 ? 1.4 : -1.4) * spread, from.y + 0.2 + age * 5.5, from.z + 0.9);
        mesh.rotation.y = age * 3.2 + j * 2;
        mesh.scale.setScalar(1.7 + k * 2.6);
        material.opacity = 0.8 * (1 - k) * Math.min(1, age / 0.15);
      });
    },
  };
}
/** A joint to lay a line along, to read its place and turn back off (see layAlong). */
export const laid = new THREE.Object3D();
/**
 * The held things, besides the open books (see openBook), that give off motes of light (see makeMotes): where in
 * the hand's frame they rise from (the brim of the cup), and their colour where it is the thing's own and not
 * its trim.
 */
export const MOTES: Record<string, { at: Pt; color?: string }> = {
  // Over the middle of the mug, held out in front by its handle (see HOLD): the bilge's face is 4.6 ahead of the
  // grip and 2.6 above it, at half size.
  "bilge-chalice": { at: [0, 1.5, 2.7], color: "#6dff9e" },
};
/** How many motes drift up at rest, how long each takes to rise and fade, and how many more a cast throws out. */
const MOTES_IDLE = 5;
const MOTE_RISE = 2.6;
const MOTES_CAST = 18;
/**
 * Motes of light off a book or a brimming cup. At rest a few drift up from it, one after another, winding a
 * little as they climb and fading out. A cast throws out many more: they whirl up and outward round it while the
 * hand swings overhead, and as it points the last of them stream away toward the mark. Like a song's notes, where
 * each one is depends only on the clock, so it holds still when time does.
 */
export function makeMotes(color: string) {
  const group = new THREE.Group();
  const shape = new THREE.OctahedronGeometry(0.5, 0);
  spare.push(shape);
  const mote = (i: number) => {
    const material = new THREE.MeshBasicMaterial({ color: i % 3 === 0 ? "#fff6dc" : color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const mesh = new THREE.Mesh(shape, material);
    mesh.visible = false;
    group.add(mesh);
    spare.push(material);
    return { mesh, material };
  };
  const idle = Array.from({ length: MOTES_IDLE }, (_, i) => mote(i + 1));
  const burst = Array.from({ length: MOTES_CAST }, (_, i) => mote(i));
  return {
    group,
    hide() {
      group.visible = false;
    },
    /** As they are at `clock` seconds, rising from `from`; `cast` is how far into a cast it is, below 0 for none. */
    show(clock: number, cast: number, from: THREE.Vector3) {
      group.visible = true;
      idle.forEach(({ mesh, material }, i) => {
        const age = (clock + (i * MOTE_RISE) / MOTES_IDLE) % MOTE_RISE;
        const k = age / MOTE_RISE;
        const round = age * 2.2 + i * 1.3;
        mesh.visible = true;
        mesh.position.set(from.x + Math.cos(round) * 0.8 * (0.3 + k), from.y + 0.2 + k * 6, from.z + Math.sin(round) * 0.8 * (0.3 + k));
        mesh.rotation.set(age * 2, age * 3, 0);
        mesh.scale.setScalar(1.15 * (1 - k * 0.5));
        material.opacity = Math.sin(Math.PI * k) * 0.9;
      });
      burst.forEach(({ mesh, material }, i) => {
        const born = 0.04 + i * 0.03;
        const age = cast - born;
        mesh.visible = cast >= 0 && age > 0 && age < 0.6;
        if (!mesh.visible) return;
        const k = age / 0.6;
        if (born < CAST.emit - 0.12) {
          // Whirled up and outward while the hand goes round.
          const round = i * 2.4 + age * 9;
          const out = 0.6 + k * 2.6;
          mesh.position.set(from.x + Math.cos(round) * out, from.y + k * 5.5, from.z + Math.sin(round) * out);
        } else {
          // Streamed away ahead, toward the mark, as the hand points.
          mesh.position.set(from.x + Math.sin(i * 2.1) * 0.5 * (1 - k), from.y + Math.cos(i * 1.7) * 0.5 * (1 - k), from.z + 0.6 + age * 30);
        }
        mesh.rotation.set(age * 6, age * 8, 0);
        mesh.scale.setScalar(1.5 * (1 - k * 0.6));
        material.opacity = 1 - k * k;
      });
    },
  };
}
/**
 * A gun or a crossbow fired. A pistol (`hand`) is lifted and levelled at arm's length; a long gun or a crossbow
 * (`long`) is brought from the port to the shoulder, the body turned side-on (`turn`) behind it, the barrel level
 * and the other hand under it. Each is aimed by `aim`, goes off at `shot` (it kicks, the muzzle jumping and the
 * shooter rocked back, and a powder gun flashes and smokes: see makeSmoke), and is lowered between `down` and
 * `over`. `ends` is when the last of the smoke has gone.
 */
export const FIRE = { turn: 1.1, ends: 1.6, hand: { aim: 0.18, shot: 0.26, down: 0.5, over: 0.82 }, long: { aim: 0.26, shot: 0.36, down: 0.64, over: 1.0 } };
/**
 * How a long gun is carried at rest, before the belly: its muzzle a little up, and out ahead and to the left,
 * so its barrel is clear of the head (and a helmet's brim) and passes where the left hand can reach it.
 */
export const GUN_PORT = { pitch: -0.3, yaw: 0.8 };
/**
 * Where the right hand has a long gun as it is aimed, in the torso's frame as the body stands side-on: how far
 * out from the body's middle, to the side the chest faces; how far along the line of the shot; and how high,
 * which is below the shoulders so the barrel passes under the brim of a helmet.
 */
export const GUN_AIM = { out: 2.8, along: 0.1, high: 4.1 };
/**
 * The guns and the crossbow, by icon: whether it takes two hands; where its muzzle is from the grip, in the frame
 * it is held in (the barrel runs out along +z); and how much smoke it makes (none, for a crossbow).
 */
export const GUNS: Record<string, { long: boolean; muzzle: Pt; smoke: number }> = {
  pistol: { long: false, muzzle: [0, 1.33, 7.4], smoke: 1 },
  blunderbuss: { long: true, muzzle: [0, 1.05, 10.3], smoke: 1.8 },
  "harpoon-gun": { long: true, muzzle: [0, 1.5, 6.9], smoke: 0.8 },
  "heavy-crossbow": { long: true, muzzle: [0, 0, 8], smoke: 0 },
};
/**
 * A shot's flash and smoke: a few sparks of fire that leap from the muzzle and are gone, and puffs of grey that
 * roll out ahead of it, climb and thin away. They stay where the gun was when it went off, whatever the shooter
 * does next; `big` scales the lot (a blunderbuss makes a cloud). Where each is depends only on the time since the
 * shot.
 */
export function makeSmoke(big: number) {
  const group = new THREE.Group();
  group.visible = false;
  const puff = new THREE.IcosahedronGeometry(0.5, 1);
  const spark = new THREE.OctahedronGeometry(0.5, 0);
  spare.push(puff, spark);
  const fleck = (geometry: THREE.BufferGeometry, material: THREE.MeshBasicMaterial) => {
    const mesh = new THREE.Mesh(geometry, material);
    group.add(mesh);
    spare.push(material);
    return { mesh, material };
  };
  const sparks = Array.from({ length: 4 }, (_, i) => fleck(spark, new THREE.MeshBasicMaterial({ color: i % 2 ? "#fff3c8" : "#ffb347", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
  const puffs = Array.from({ length: 7 }, (_, i) => fleck(puff, new THREE.MeshBasicMaterial({ color: i % 2 ? "#d9d5cd" : "#bdb8b0", transparent: true, depthWrite: false })));
  const from = new THREE.Vector3();
  const dir = new THREE.Vector3();
  let last = Infinity;
  return {
    group,
    hide() {
      group.visible = false;
      last = Infinity;
    },
    /** `since` seconds after the shot; `at` and `ahead` are the muzzle and the way it points now, kept from the moment it went off. */
    show(since: number, at: THREE.Vector3, ahead: THREE.Vector3) {
      if (since < last) {
        from.copy(at);
        dir.copy(ahead);
      }
      last = since;
      group.visible = true;
      sparks.forEach(({ mesh, material }, i) => {
        const k = since / 0.1;
        mesh.visible = k < 1;
        if (!mesh.visible) return;
        mesh.position.copy(from).addScaledVector(dir, 0.5 + i * 0.6 + k * 1.6);
        mesh.rotation.set(i, since * 30, i * 2);
        mesh.scale.setScalar(big * (1.9 - k) * (1 - i * 0.17));
        material.opacity = 1 - k;
      });
      puffs.forEach(({ mesh, material }, i) => {
        const age = since - i * 0.025;
        mesh.visible = age > 0 && age < 1;
        if (!mesh.visible) return;
        // Out fast and slowing, then climbing, each a little to one side of the last.
        mesh.position.copy(from).addScaledVector(dir, 0.8 + (2.4 + i * 0.5) * (1 - (1 - age) ** 2));
        mesh.position.x += Math.sin(i * 2.3) * 0.7 * age;
        mesh.position.y += age * 3 + i * 0.12;
        mesh.scale.setScalar(big * (1.1 + age * 2.8));
        material.opacity = 0.8 * (1 - age);
      });
    },
  };
}
/**
 * The swoosh behind a swung weapon: how long it lingers, how fast the weapon's tip must be going (in the figure's
 * own units a second) to leave one at all and to leave it at full strength, and the most of it kept.
 */
export const SWOOSH = { life: 0.13, slow: 45, fast: 110, most: 64, bright: 0.55, inner: 0.5, arc: 0.12, color: "#f4f8ff" };
/**
 * Blows whose swoosh is a colour of its own, not the usual pale light, and how strong it is at its brightest (the
 * usual is SWOOSH.bright): a Bandit's Cheap Shot (SLICES) leaves a thick red one, and a bear's claws (CLAW) too; its flurry's (FLURRY) are a bright white.
 */
export const SWOOSH_TINT: Partial<Record<Act["kind"], { color: string; bright: number }>> = { slices: { color: "#e0313f", bright: 0.85 }, claw: { color: "#e0313f", bright: 0.9 }, rake: { color: "#e0313f", bright: 0.95 }, flurry: { color: SWOOSH.color, bright: 0.9 } };
/**
 * A swoosh: a ribbon of light left in the air where a swung weapon has just been, between where its tip was and
 * where a point part way down it was, brightest at the tip and newest, fading out behind. It is drawn from where
 * the weapon really went, frame by frame, so it follows any swing; a weapon moving slowly leaves none. A fast
 * swing turns a long way between two frames, so the stretch between is filled in round the arc the weapon turned
 * through (about the hand), not cut straight across.
 */
export function makeSwoosh() {
  const n = SWOOSH.most;
  const positions = new Float32Array(n * 6);
  const colors = new Float32Array(n * 8).fill(1);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 4));
  const index: number[] = [];
  for (let i = 0; i < n - 1; i++) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
  geometry.setIndex(index);
  const material = new THREE.MeshBasicMaterial({ color: SWOOSH.color, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  spare.push(geometry, material);
  const trail: { t: number; tip: THREE.Vector3; mid: THREE.Vector3; a: number }[] = [];
  const was = { hand: new THREE.Vector3(), tip: new THREE.Vector3(), a: 0 };
  const arm = { from: new THREE.Vector3(), to: new THREE.Vector3(), at: new THREE.Vector3(), hand: new THREE.Vector3() };
  let seen = -Infinity;
  let bright = SWOOSH.bright;
  return {
    mesh,
    /** The colour it is drawn in from now on, and how strong at its brightest. */
    tint(color: string, strong: number) {
      material.color.set(color);
      bright = strong;
    },
    hide() {
      trail.length = 0;
      mesh.visible = false;
      seen = -Infinity;
    },
    /** Where the hand and the weapon's tip are now, at `t` seconds; `on`, whether a blow is being struck. */
    track(t: number, hand: THREE.Vector3, tip: THREE.Vector3, on: boolean) {
      const dt = t - seen;
      // The clock stopped: as it was. It jumped: start over.
      if (dt === 0) return;
      let a = 0;
      if (dt < 0 || dt > 0.2) trail.length = 0;
      else if (on) {
        a = Math.min(1, Math.max(0, (tip.distanceTo(was.tip) / dt - SWOOSH.slow) / (SWOOSH.fast - SWOOSH.slow)));
        if (a > 0 || trail.length > 0) {
          // From where it was last frame to where it is, a step for each little turn of the weapon about the hand.
          arm.from.copy(was.tip).sub(was.hand);
          arm.to.copy(tip).sub(hand);
          const steps = Math.max(1, Math.min(12, Math.ceil(arm.from.angleTo(arm.to) / SWOOSH.arc)));
          for (let i = 1; i <= steps; i++) {
            const k = i / steps;
            arm.at.copy(arm.from).lerp(arm.to, k).setLength(arm.from.length() + (arm.to.length() - arm.from.length()) * k);
            arm.hand.copy(was.hand).lerp(hand, k);
            trail.push({ t: seen + dt * k, tip: arm.hand.clone().add(arm.at), mid: arm.hand.clone().addScaledVector(arm.at, SWOOSH.inner), a: was.a + (a - was.a) * k });
          }
        }
      }
      was.hand.copy(hand);
      was.tip.copy(tip);
      was.a = a;
      seen = t;
      while (trail.length > 0 && (t - trail[0].t > SWOOSH.life || trail.length > n)) trail.shift();
      mesh.visible = trail.length > 1;
      if (!mesh.visible) return;
      trail.forEach((s, i) => {
        s.tip.toArray(positions, i * 6);
        s.mid.toArray(positions, i * 6 + 3);
        colors[i * 8 + 3] = bright * s.a * (1 - (t - s.t) / SWOOSH.life);
        colors[i * 8 + 7] = 0;
      });
      geometry.setDrawRange(0, (trail.length - 1) * 6);
      geometry.attributes.position.needsUpdate = true;
      geometry.attributes.color.needsUpdate = true;
    },
  };
}
