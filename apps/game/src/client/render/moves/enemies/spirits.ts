// The moves of the cold dead with no flesh on them: the Shade, the Wraith, the Haunt and the Specter.

import * as THREE from "three";
import { ENEMY_ABILITIES, spreadOf } from "@heylets/world";
import { type FigureCtx, type MoveStage, type FigureMove, waveReaches } from "../../figureStage";
import { CRIT_GLINT, DUST, HEX, ICE, ICE_CORE, ICE_DEEP, aheadOf, coneRows, iceSheet, offset, upFigure, wisp } from "../../fx/enemyPieces";
import { FETTER } from "../../fx/enemyFields";

/** A ghost's cold: the pale blue of its frost, the near white of its wisps, and the deep blue under them. */
const CHILL = "#9fd8ff";
const WISP = "#e8f4ff";
const CHILL_DEEP = "#4f7fbf";
/** What Fumbling looks like (content.ts EFFECT_INFO): a Wail's rings behind the first, and what it leaves on a hero. */
const FUMBLING = "#e879f9";
/** A ghost's pale violet: the colour of its scream. */
const WAIL_PALE = "#d9d0ff";

/**
 * A Shade's Chill Touch: it draws up and back, then surges in at the target, leaning in with its arms stretching out
 * long to lay its cold hands on them (figures.ts GRASP). Pale wisps stream off it as it comes. Where its hands land:
 * a cold flash with a deeper blue swelling behind it, three pale finger marks drawn down across the target, frost
 * glinting off them and drifting down, a ring of frost spreading at their feet, and the warmth drawn out of them in
 * wisps that curl back to the Shade. The target is jolted, and the blow is told as its hands land.
 */
function chillTouch(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const wait = figure.strike("grasp");
  // Anything that does not float springs at the target, and its hands land as it does.
  if (wait <= 0) stage.lunge();
  const lands = Math.max(0, wait);
  const flip = dir < 0;
  const cold = crit ? CRIT_GLINT : CHILL;
  const pale = crit ? CRIT_GLINT : WISP;
  // Wisps streaming off it as it surges in, toward the target.
  for (let s = 0; s < lands; s += 0.035) {
    stage.later(() => {
      const from = upFigure(figure, 0.45 + Math.random() * 0.3);
      const to = from.clone().lerp(hitAt, 0.35 + Math.random() * 0.25).setY(from.y + (Math.random() - 0.3) * 0.5);
      stage.spawnFx("mote", Math.random() < 0.5 ? pale : cold, flip, { from, to, life: 0.28, size: [0.35, 0.12], spin: 0, fade: true });
    }, s);
  }
  stage.later(() => {
    stage.spawnFx("burst", pale, false, { from: hitAt, to: hitAt, life: 0.22, size: [0.8, 2.4], spin: 0.4, fade: true });
    stage.later(() => stage.spawnFx("burst", crit ? CRIT_GLINT : CHILL_DEEP, true, { from: hitAt, to: hitAt, life: 0.4, size: [0.9, 2.6], spin: -0.4, fade: true }), 0.05);
    // Three pale finger marks drawn down across them, one after another.
    [-1, 0, 1].forEach((i, n) =>
      stage.later(() => {
        const top = offset(hitAt, i * 0.16 * dir, 0.32 - Math.abs(i) * 0.05, 0.02);
        stage.spawnFx("streak", n === 1 ? pale : cold, flip, { from: top, to: offset(top, i * 0.04 * dir, -0.5, 0), life: 0.32, size: [0.25, 1.2], turn: Math.PI / 2 + i * 0.12, spin: 0, fade: true });
      }, n * 0.03),
    );
    // Frost glinting off them, then drifting slowly down.
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + Math.random() * 0.4;
      const to = offset(hitAt, Math.cos(a) * (0.4 + Math.random() * 0.3), Math.sin(a) * 0.4 - 0.25, 0.05);
      stage.spawnFx("spark", i % 2 ? pale : cold, Math.cos(a) < 0, { from: hitAt, to, life: 0.55 + Math.random() * 0.25, size: [0.4, 0.15], spin: 2, fade: true });
    }
    // A ring of frost spreading over the ground at their feet.
    const feet = figure.root.getWorldPosition(new THREE.Vector3());
    const floor = hitAt.clone().setY(feet.y + 0.06);
    stage.wave({ at: floor, radius: 1.3, life: 0.5, color: cold, width: 0.14 });
    // The warmth drawn out of them, curling back to the Shade.
    for (let k = 0; k < 6; k++) {
      stage.later(() => {
        const from = offset(hitAt, (Math.random() - 0.5) * 0.4, (Math.random() - 0.3) * 0.4, 0);
        wisp(stage, from, upFigure(figure, 0.6), (k % 2 ? 1 : -1) * (0.15 + Math.random() * 0.15), k % 2 ? pale : cold, 0.6, [0.4, 0.2]);
      }, 0.08 + k * 0.05);
    }
    stage.jolt();
    stage.later(() => stage.jolt(), 0.09);
    onImpact();
  }, lands);
}

/** A Wail's rings: as far as they roll (past every hero two hexes off, ENEMY_BURST), how long each takes, and the seconds between them. */
export const SHADE_WAIL = { radius: 3.9, life: 0.85, apart: 0.12, rings: 4 };

/**
 * A Shade's Wail: it sinks and huddles in on itself, drawing breath in wisps from all round, then flings itself up and
 * back and screams, arms flung wide, swelling and trembling (figures.ts WAIL). A dark flash at its head; rings of the
 * scream roll out over the ground one after another, pale then Fumbling's violet, and a wavering ring goes out level
 * through the air at its middle too; sound lines burst from its head, three times, each a little turned; wisps swirl
 * out all round it, curling as they go. Each hero is jolted as the first ring reaches them, a violet flash at their
 * head and wisps circling it, and the blow on them is told then.
 */
function shadeWail(stage: MoveStage, { figure, hitAt, crit, onImpact, echo, alone }: FigureCtx) {
  const feet = figure.root.getWorldPosition(new THREE.Vector3());
  const ground = feet.clone().setY(feet.y + 0.08);
  const { radius, life, apart, rings } = SHADE_WAIL;
  const pale = crit ? CRIT_GLINT : WAIL_PALE;
  const violet = crit ? CRIT_GLINT : FUMBLING;
  // Only the first plays the wail: by the time the others are told, it has already gone out.
  const peak = echo ? 0 : Math.max(0, figure.strike("wail"));
  if (!echo) {
    // Drawing breath: wisps drawn in to it from all round as it huddles.
    for (let s = 0; s < peak; s += 0.04) {
      stage.later(() => {
        const to = upFigure(figure, 0.7);
        const a = Math.random() * Math.PI * 2;
        const from = offset(to, Math.cos(a) * 1.8, -0.8 + Math.random() * 1.2, Math.sin(a) * 1.8);
        stage.spawnFx("mote", Math.random() < 0.5 ? WISP : pale, Math.cos(a) < 0, { from, to, life: 0.3, size: [0.15, 0.35], spin: 0, fade: false });
      }, s);
    }
    stage.later(() => {
      const head = upFigure(figure, 0.82);
      const middle = upFigure(figure, 0.45);
      stage.spawnFx("burst", crit ? CRIT_GLINT : "#2a1f3d", false, { from: head, to: head, life: 0.35, size: [0.8, 2.6], spin: 0.3, fade: true });
      stage.spawnFx("burst", pale, true, { from: head, to: head, life: 0.3, size: [0.5, 1.8], spin: -0.5, fade: true });
      for (let n = 0; n < rings; n++) {
        stage.later(() => stage.wave({ at: ground, radius: radius * (1 - n * 0.06), life, color: n ? violet : pale, width: n ? 0.05 : 0.09 }), n * apart);
      }
      // A ring going out level through the air at its middle, and a fainter one after it a little higher.
      stage.wave({ at: middle, radius: radius * 0.9, life: life * 1.1, color: pale, width: 0.04 });
      stage.later(() => stage.wave({ at: offset(middle, 0, 0.35, 0), radius: radius * 0.8, life: life * 1.2, color: violet, width: 0.03 }), apart * 1.5);
      // Sound lines bursting from its head every way, three times, each turned a little from the last.
      for (const [n, again] of [0, 0.14, 0.28].entries()) {
        stage.later(() => {
          const at = upFigure(figure, 0.82);
          for (let i = 0; i < 10; i++) {
            const a = (i / 10) * Math.PI * 2 + n * 0.3;
            const to = offset(at, Math.cos(a) * 1.5, Math.sin(a) * 1.0, 0);
            stage.spawnFx("streak", i % 2 ? violet : pale, Math.cos(a) < 0, { from: at, to, life: 0.32, size: [0.6, 1.7], turn: a, spin: 0, fade: true });
          }
        }, again);
      }
      // Wisps swirling out all round it, curling as they go.
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + Math.random() * 0.3;
        const far = radius * (0.45 + Math.random() * 0.3);
        const from = offset(middle, Math.cos(a) * 0.4, Math.random() * 0.6, Math.sin(a) * 0.4);
        const to = offset(ground, Math.cos(a) * far, 0.5 + Math.random() * 0.9, Math.sin(a) * far);
        stage.later(() => wisp(stage, from, to, 0.25, i % 3 ? WISP : violet, 0.75 + Math.random() * 0.2, [0.45, 0.25]), Math.random() * 0.15);
      }
      stage.shake?.(0.04, 0.6);
    }, peak);
  }
  if (alone) return stage.later(onImpact, peak);
  // Whoever it reaches is caught as the first ring passes under them: a violet flash at their head and wisps round it.
  const far = Math.hypot(hitAt.x - feet.x, hitAt.z - feet.z);
  stage.later(() => {
    const at = offset(hitAt, 0, 0.3, 0);
    stage.spawnFx("burst", violet, false, { from: at, to: at, life: 0.3, size: [0.5, 1.6], spin: 0.5, fade: true });
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      const from = offset(at, Math.cos(a) * 0.4, 0.1, Math.sin(a) * 0.25);
      const to = offset(at, Math.cos(a + Math.PI * 0.8) * 0.4, 0.25, Math.sin(a + Math.PI * 0.8) * 0.25);
      wisp(stage, from, to, 0.5, k % 2 ? violet : WISP, 0.6, [0.35, 0.2]);
    }
    stage.jolt();
    stage.later(() => stage.jolt(), 0.08);
    onImpact();
  }, peak + waveReaches(far, radius, life));
}

/** A see-through, faintly glowing material for what a ghost makes of cold (its hand, its spear). */
const iceMaterial = (color: string, opacity: number) => new THREE.MeshLambertMaterial({ color, emissive: ICE_DEEP, emissiveIntensity: 0.55, transparent: true, opacity, depthWrite: false });

/**
 * A ghost's hand of ice, palm down and fingers forward along its own +z: a flattened palm, four long fingers and a
 * thumb, each finger on a knuckle that `curl` bends down (0 open and spread, 1 a fist). Its pieces are its own, to
 * dispose of with it.
 */
function iceHand(): { hand: THREE.Group; curl(k: number): void; fade(o: number): void; dispose(): void } {
  const hand = new THREE.Group();
  const skin = iceMaterial(ICE, 0.85);
  const shapes: THREE.BufferGeometry[] = [];
  const piece = (g: THREE.BufferGeometry) => (shapes.push(g), new THREE.Mesh(g, skin));
  const palm = piece(new THREE.SphereGeometry(1, 12, 8));
  palm.scale.set(0.42, 0.13, 0.48);
  hand.add(palm);
  const knuckles = [-0.27, -0.09, 0.09, 0.27].map((x, i) => {
    const knuckle = new THREE.Group();
    knuckle.position.set(x, 0, 0.36);
    // The middle two longest, as a hand's are, the four fanned a little apart.
    const long = i === 1 || i === 2 ? 0.5 : 0.4;
    const finger = piece(new THREE.CapsuleGeometry(0.07, long, 3, 6).rotateX(Math.PI / 2));
    finger.position.z = long / 2 + 0.05;
    knuckle.add(finger);
    knuckle.rotation.y = x * 0.5;
    hand.add(knuckle);
    return knuckle;
  });
  const thumb = new THREE.Group();
  thumb.position.set(0.36, 0, 0.05);
  const digit = piece(new THREE.CapsuleGeometry(0.075, 0.32, 3, 6).rotateX(Math.PI / 2));
  digit.position.z = 0.2;
  thumb.add(digit);
  hand.add(thumb);
  return {
    hand,
    curl(k) {
      for (const knuckle of knuckles) knuckle.rotation.x = 0.15 + k * 1.9;
      thumb.rotation.set(0.2 + k * 0.6, 0.9 - k * 1.3, 0);
    },
    fade(o) {
      skin.opacity = 0.85 * o;
    },
    dispose() {
      for (const g of shapes) g.dispose();
      skin.dispose();
    },
  };
}

/**
 * A Grave Grasp: how far its hand reaches (to the far row of its cone, its reach's `spread`), and the seconds the hand
 * takes to reach out, to close on what it caught, and to drag it back.
 */
export const GRAVE_GRASP = { reach: HEX * ((coneRows(ENEMY_ABILITIES.grave_grasp) ?? 3) - 0.1), out: 0.28, close: 0.14, back: 0.55 };

/**
 * A Haunt's Grave Grasp: it draws up and back, then surges in with its arms stretched long (figures.ts GRASP), and a
 * great hand of ice reaches out of it low over the ground, opening as it goes. At the far row it slams down, fingers spread: a cold flash, a ring of frost, frost sparks thrown up,
 * and everyone caught is told (and flinches). Then the fingers close into a fist and it drags back to the Haunt over
 * the ground, frost and cold wisps pulled along behind it, shrinking and fading as it goes back into it.
 */
function graveGrasp(stage: MoveStage, { figure, hitAt, crit, onImpact }: FigureCtx) {
  const { reach, out, close, back } = GRAVE_GRASP;
  const wait = Math.max(0, figure.strike("grasp"));
  if (wait <= 0) stage.lunge();
  const { feet, ahead } = aheadOf(figure, hitAt);
  const groundAt = (d: number) => feet.clone().addScaledVector(ahead, d).setY(feet.y + (hitAt.y - 0.45 - feet.y) * Math.min(1, d / reach));
  const near = groundAt(0.7).setY(feet.y + 0.95);
  const far = groundAt(reach);
  const cold = crit ? CRIT_GLINT : ICE;
  stage.later(() => {
    // The hand: out to the far row, a moment to close, and back.
    stage.lay((group) => {
      const { hand, curl, fade, dispose } = iceHand();
      group.add(hand);
      const at = new THREE.Vector3();
      let age = 0;
      let trail = 0;
      return (dt) => {
        age += dt;
        let size: number;
        if (age < out) {
          const k = age / out;
          const e = 1 - (1 - k) * (1 - k);
          at.lerpVectors(near, far.clone().setY(far.y + 0.35), e);
          size = 0.6 + 1.1 * e;
          curl(0.05);
          fade(Math.min(1, k * 3));
        } else if (age < out + close) {
          const k = (age - out) / close;
          at.copy(far).setY(far.y + 0.35 - 0.12 * Math.sin(Math.PI * k));
          size = 1.7;
          curl(k);
          fade(1);
        } else {
          const k = Math.min(1, (age - out - close) / back);
          const e = k * k * (3 - 2 * k);
          at.lerpVectors(far.clone().setY(far.y + 0.3), near, e);
          size = 1.7 - 1.2 * e;
          curl(1);
          fade(k < 0.7 ? 1 : (1 - k) / 0.3);
          // What it caught, dragged along behind it: frost off the ground and cold wisps pulled after it.
          if (age >= trail) {
            trail = age + 0.03;
            const from = at.clone().setY(far.y + 0.1).addScaledVector(ahead, 0.3 + Math.random() * 0.4);
            stage.spawnFx("mote", Math.random() < 0.5 ? ICE_CORE : cold, ahead.x < 0, { from, to: at.clone().setY(at.y + 0.1), life: 0.3, size: [0.4, 0.15], spin: 0, fade: true });
            if (Math.random() < 0.5) stage.spawnFx("dust", "#dfefff", Math.random() < 0.5, { from, to: offset(from, 0, 0.3, 0), life: 0.4, size: [0.4, 0.8], spin: 0, fade: true });
          }
        }
        hand.position.copy(at);
        hand.scale.setScalar(size);
        hand.lookAt(at.clone().add(ahead));
        if (age < out + close + back) return true;
        group.remove(hand);
        dispose();
        return false;
      };
    });
    // Cold wisps streaming off the hand as it reaches out.
    for (let s = 0; s < out; s += 0.03) {
      stage.later(() => {
        const at = near.clone().lerp(far, s / out).setY(near.y + (far.y + 0.35 - near.y) * (s / out));
        stage.spawnFx("mote", Math.random() < 0.5 ? ICE_CORE : cold, ahead.x < 0, { from: at, to: at.clone().addScaledVector(ahead, -0.6).setY(at.y + 0.2), life: 0.3, size: [0.35, 0.12], spin: 0, fade: true });
      }, s);
    }
    // The slam at the far row: a cold flash, a ring of frost, frost sparks thrown up, and everyone caught told.
    stage.later(() => {
      const flash = far.clone().setY(far.y + 0.4);
      stage.spawnFx("burst", crit ? CRIT_GLINT : ICE_CORE, false, { from: flash, to: flash, life: 0.24, size: [1, 2.8], spin: 0.4, fade: true });
      stage.later(() => stage.spawnFx("burst", crit ? CRIT_GLINT : ICE_DEEP, true, { from: flash, to: flash, life: 0.4, size: [1.1, 3], spin: -0.4, fade: true }), 0.05);
      stage.wave({ at: far.clone().setY(far.y + 0.06), radius: HEX * 1.3, life: 0.5, color: cold, width: 0.14 });
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + Math.random() * 0.4;
        const to = offset(flash, Math.cos(a) * (0.5 + Math.random() * 0.5), 0.3 + Math.random() * 0.5, Math.sin(a) * 0.4);
        stage.spawnFx("spark", i % 2 ? ICE_CORE : cold, Math.cos(a) < 0, { from: flash, to, life: 0.5 + Math.random() * 0.25, size: [0.4, 0.15], spin: 2, fade: true });
      }
      stage.jolt();
      onImpact();
    }, out);
  }, wait);
}

/**
 * An Ice Spear: how far it flies (to the end of its line, its reach's `spread`), how long it is, how high over its
 * user's head it forms, and the seconds it takes to fly.
 */
export const ICE_SPEAR = { reach: HEX * ((spread) => (spread?.shape === "line" ? spread.length : 5))(spreadOf(ENEMY_ABILITIES.ice_spear)), length: 2, over: 0.6, fly: 0.3 };

/**
 * A Haunt's Ice Spear: it rises and leans back with its arms raised high and drawn together (figures.ts HURL), and a
 * long, solid spear of ice (a faceted shaft, pointed at both ends) grows between its hands over its head, turning slowly, as cold motes are drawn in to it. Then it
 * flings it: the spear shoots off straight and low down the whole line, a pale streak and frost motes trailing behind
 * it and a line of frost laid along the ground under it, and everyone on the line is told (and flinches) as it passes
 * the middle. At the end it shatters: a cold flash, shards and frost thrown every way, and a ring of frost.
 */
function iceSpear(stage: MoveStage, { figure, hitAt, crit, onImpact }: FigureCtx) {
  const { reach, length, over, fly } = ICE_SPEAR;
  const wait = Math.max(0, figure.strike("hurl"));
  if (wait <= 0) stage.lunge();
  const { feet, ahead } = aheadOf(figure, hitAt);
  const cold = crit ? CRIT_GLINT : ICE;
  const above = () => upFigure(figure, 1).setY(upFigure(figure, 1).y + over);
  const end = feet.clone().addScaledVector(ahead, reach).setY(hitAt.y - 0.45 + 0.6);
  // Cold motes drawn in to it as it forms.
  for (let s = 0; s < wait; s += 0.04) {
    stage.later(() => {
      const at = above();
      const a = Math.random() * Math.PI * 2;
      const from = offset(at, Math.cos(a) * 1.1, (Math.random() - 0.5) * 0.8, Math.sin(a) * 1.1);
      stage.spawnFx("mote", Math.random() < 0.5 ? ICE_CORE : cold, Math.cos(a) < 0, { from, to: at, life: 0.3, size: [0.35, 0.12], spin: 0, fade: true });
    }, s);
  }
  stage.lay((group) => {
    // A solid icicle, point first along its own +z: a long six-sided shaft of ice and a short point at its back end, cut
    // flat so its facets catch the light.
    const shapes = [
      new THREE.ConeGeometry(0.27, length, 6).rotateX(Math.PI / 2),
      new THREE.ConeGeometry(0.27, 0.45, 6).rotateX(-Math.PI / 2).translate(0, 0, -length / 2 - 0.22),
    ];
    const outer = new THREE.MeshLambertMaterial({ color: cold, emissive: ICE_DEEP, emissiveIntensity: 0.35, flatShading: true });
    const spear = new THREE.Group();
    spear.add(new THREE.Mesh(shapes[0], outer), new THREE.Mesh(shapes[1], outer));
    group.add(spear);
    // The frost laid along the ground under it, from where it set off to where it is.
    const frost = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: cold, transparent: true, opacity: 0, depthWrite: false }));
    frost.renderOrder = 7;
    group.add(frost);
    const frostMaterial = frost.material as THREE.MeshBasicMaterial;
    let from: THREE.Vector3 | null = null;
    let age = 0;
    let trail = 0;
    return (dt) => {
      age += dt;
      if (age < wait) {
        // Forming over its head: growing, and turning slowly, its point ahead.
        const k = age / wait;
        const at = above();
        spear.position.copy(at);
        spear.scale.setScalar(Math.max(0.05, k));
        spear.lookAt(at.clone().add(ahead).setY(at.y + 0.15));
        spear.rotateZ(age * 4);
      } else if (age < wait + fly) {
        from ??= above();
        const k = (age - wait) / fly;
        const at = from.clone().lerp(end, k);
        spear.position.copy(at);
        spear.scale.setScalar(1);
        spear.lookAt(end.clone().addScaledVector(ahead, 0.5));
        const ground = feet.clone().lerp(end, k).setY(feet.y + (end.y - 0.6 - feet.y) * k + 0.05);
        const start = feet.clone().addScaledVector(ahead, 0.5).setY(feet.y + 0.05);
        frost.position.lerpVectors(start, ground, 0.5);
        frost.scale.set(0.45, 1, Math.max(0.01, start.distanceTo(ground)));
        frost.lookAt(ground.x, frost.position.y, ground.z);
        frostMaterial.opacity = 0.45;
        if (age >= trail) {
          trail = age + 0.015;
          // Behind it, not over it: the spear itself stays in plain sight. Two speed lines at a time, a little apart.
          const tail = at.clone().addScaledVector(ahead, -length * 0.75);
          for (let i = 0; i < 2; i++) {
            const from = offset(tail, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4);
            stage.spawnFx("streak", i ? ICE_CORE : cold, ahead.x < 0, { from, to: from.clone().addScaledVector(ahead, -1.2), life: 0.2, size: [1.7, 0.6], spin: 0, fade: true });
          }
          stage.spawnFx("mote", ICE_CORE, ahead.x < 0, { from: tail, to: offset(tail, 0, -0.5, 0), life: 0.45, size: [0.3, 0.1], spin: 0, fade: true });
        }
      } else {
        spear.visible = false;
        frostMaterial.opacity = 0.45 * Math.max(0, 1 - (age - wait - fly) / 0.8);
      }
      if (age < wait + fly + 0.8) return true;
      group.remove(spear, frost);
      for (const g of shapes) g.dispose();
      frost.geometry.dispose();
      outer.dispose();
      frostMaterial.dispose();
      return false;
    };
  });
  // Everyone on the line told as it passes the middle of it.
  stage.later(() => {
    stage.jolt();
    onImpact();
  }, wait + fly * 0.5);
  // Shattered at the end of the line.
  stage.later(() => {
    stage.spawnFx("burst", crit ? CRIT_GLINT : ICE_CORE, false, { from: end, to: end, life: 0.22, size: [0.9, 2.6], spin: 0.5, fade: true });
    stage.wave({ at: end.clone().setY(end.y - 0.55), radius: HEX * 0.9, life: 0.45, color: cold, width: 0.14 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + Math.random() * 0.3;
      const to = offset(end, Math.cos(a) * (0.5 + Math.random() * 0.6), Math.sin(a) * 0.5 + 0.1, (Math.random() - 0.5) * 0.4);
      stage.spawnFx(i % 3 ? "spark" : "fleck", i % 2 ? ICE_CORE : cold, Math.cos(a) < 0, { from: end, to, life: 0.4 + Math.random() * 0.25, size: [0.4, 0.2], spin: 3, fade: true, arc: i % 3 ? 0 : 0.3 });
    }
  }, wait + fly);
}

/** A Ghastly Fetter: the seconds its chain takes to fly, the stake to come down, and the thrown chain to fade after. */
export const GHASTLY_FETTER = { fly: 0.28, drop: 0.12, fade: 0.45, links: 14 };

/**
 * A Haunt's Ghastly Fetter: it rises with its arms raised overhead (figures.ts HURL) as pale violet motes gather to its
 * hands, then flings a chain of grave-iron at the target, link after link paying out through the air. Where it lands
 * a stake of iron comes down into the ground at their feet with a violet flash and a ring, the chain wraps round them
 * in a tightening loop, and the blow is told (and they jolt). The thrown chain then fades, from the Haunt's end; what
 * holds them after, while they are Fettered, is drawn for as long as it lasts (SpellFx.fetter).
 */
function ghastlyFetter(stage: MoveStage, { figure, hitAt, crit, onImpact }: FigureCtx) {
  const { fly, drop, fade, links: count } = GHASTLY_FETTER;
  const wait = Math.max(0, figure.strike("hurl"));
  if (wait <= 0) stage.lunge();
  const glow = crit ? CRIT_GLINT : FETTER.glow;
  const hands = () => upFigure(figure, 0.95);
  const ground = hitAt.clone().setY(hitAt.y - 0.45);
  for (let s = 0; s < wait; s += 0.05) {
    stage.later(() => {
      const at = hands();
      const a = Math.random() * Math.PI * 2;
      stage.spawnFx("mote", glow, Math.cos(a) < 0, { from: offset(at, Math.cos(a) * 0.9, -0.3, Math.sin(a) * 0.9), to: at, life: 0.3, size: [0.35, 0.12], spin: 0, fade: true });
    }, s);
  }
  stage.lay((group) => {
    const iron = new THREE.MeshLambertMaterial({ color: FETTER.iron, emissive: crit ? CRIT_GLINT : FETTER.glow, emissiveIntensity: 0.25, transparent: true, opacity: 1 });
    const shapes = [new THREE.TorusGeometry(0.09, 0.026, 5, 10), new THREE.ConeGeometry(0.12, 0.8, 6), new THREE.TorusGeometry(0.5, 0.04, 6, 20)];
    const links = Array.from({ length: count }, () => new THREE.Mesh(shapes[0], iron));
    const stake = new THREE.Mesh(shapes[1], iron);
    stake.rotation.x = Math.PI;
    const loop = new THREE.Mesh(shapes[2], iron);
    loop.rotation.x = Math.PI / 2;
    for (const m of [...links, stake, loop]) {
      m.visible = false;
      group.add(m);
    }
    let from: THREE.Vector3 | null = null;
    let age = 0;
    return (dt) => {
      age += dt;
      if (age >= wait) {
        from ??= hands();
        const k = Math.min(1, (age - wait) / fly);
        // Paid out to where its end has got to, in a shallow arc.
        const tip = from.clone().lerp(hitAt, k);
        const way = tip.clone().sub(from);
        const gone = Math.max(0, (age - wait - fly - drop) / fade);
        links.forEach((m, i) => {
          const t = (i + 0.5) / count;
          m.position.copy(from!).addScaledVector(way, t);
          m.position.y += 0.4 * k * 4 * t * (1 - t);
          m.lookAt(m.position.clone().add(way));
          m.rotateY(Math.PI / 2);
          if (i % 2) m.rotateX(Math.PI / 2);
          // Faded from the Haunt's end, once it has landed.
          m.visible = t <= gone ? false : true;
        });
        if (k >= 1) {
          // The stake coming down at their feet, and the loop round them pulled tight.
          const d = Math.min(1, (age - wait - fly) / drop);
          stake.visible = true;
          stake.position.copy(ground).setY(ground.y + 0.25 + 1.2 * (1 - d * d));
          loop.visible = gone < 1;
          loop.position.copy(hitAt).setY(hitAt.y - 0.1);
          loop.scale.setScalar(Math.max(0.6, 1.6 - 1 * Math.min(1, (age - wait - fly) / 0.18)));
          iron.opacity = Math.max(0, 1 - Math.max(0, gone - 0.6) / 0.4);
        }
      }
      if (age < wait + fly + drop + fade) return true;
      for (const m of [...links, stake, loop]) group.remove(m);
      for (const g of shapes) g.dispose();
      iron.dispose();
      return false;
    };
  });
  stage.later(() => {
    stage.spawnFx("burst", glow, false, { from: ground.clone().setY(ground.y + 0.3), to: ground.clone().setY(ground.y + 0.3), life: 0.26, size: [0.9, 2.4], spin: 0.5, fade: true });
    stage.wave({ at: ground.clone().setY(ground.y + 0.06), radius: HEX * 0.8, life: 0.45, color: glow, width: 0.12 });
    for (const side of [-1, 1]) stage.spawnFx("dust", DUST, side > 0, { from: ground, to: offset(ground, side * 0.5, 0.3, 0), life: 0.4, size: [0.5, 1], spin: 0, fade: true });
    stage.jolt();
    stage.later(() => stage.jolt(), 0.07);
    onImpact();
  }, wait + fly + drop);
}

/**
 * A Frost Mote: how big it is, how long it takes to fly a world unit (with the least and most it takes), and how far
 * it wobbles off the straight line as it drifts.
 */
export const FROST_MOTE = { size: 0.15, perUnit: 0.07, least: 0.28, most: 0.62, wobble: 0.22 };

/**
 * A Rime Wraith's Frost Mote: it draws up and back as cold motes swirl in to a point before its chest, where a little
 * mote of frost forms, glowing; then it thrusts its hands out (figures.ts GRASP) and sends the mote drifting at the
 * target, wobbling and turning as it goes, glints and pale motes falling off it. Where it lands: a cold flash with a
 * deeper blue behind it, frost glinting off and drifting down, and a ring of frost at their feet. The blow is told as
 * it lands.
 */
function frostMote(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const { size, perUnit, least, most, wobble } = FROST_MOTE;
  const wait = figure.strike("grasp");
  if (wait <= 0) stage.lunge();
  const lands = Math.max(0, wait);
  const flip = dir < 0;
  const cold = crit ? CRIT_GLINT : ICE;
  const core = crit ? CRIT_GLINT : ICE_CORE;
  const { feet, ahead } = aheadOf(figure, hitAt);
  const across = new THREE.Vector3(-ahead.z, 0, ahead.x);
  /** Where it forms: just before its chest, toward the target. */
  const palm = () => upFigure(figure, 0.6).addScaledVector(ahead, 0.45);
  const fly = Math.min(most, Math.max(least, perUnit * feet.distanceTo(hitAt)));
  // Cold motes swirling in to where it forms.
  for (let s = 0; s < lands; s += 0.035) {
    stage.later(() => {
      const at = palm();
      const a = Math.random() * Math.PI * 2;
      const from = offset(at, Math.cos(a) * 0.6, Math.sin(a) * 0.45, (Math.random() - 0.5) * 0.4);
      wisp(stage, from, at, (Math.random() < 0.5 ? 1 : -1) * 0.15, Math.random() < 0.5 ? core : cold, 0.26, [0.28, 0.1]);
    }, s);
  }
  stage.lay((group) => {
    // The mote: a bright faceted bead of ice inside a pale glow.
    const shapes = [new THREE.IcosahedronGeometry(size, 0), new THREE.IcosahedronGeometry(size * 1.9, 1)];
    const beadMaterial = new THREE.MeshLambertMaterial({ color: core, emissive: crit ? CRIT_GLINT : ICE, emissiveIntensity: 0.8, flatShading: true });
    const glowMaterial = iceMaterial(cold, 0.35);
    const bead = new THREE.Mesh(shapes[0], beadMaterial);
    const glow = new THREE.Mesh(shapes[1], glowMaterial);
    const mote = new THREE.Group();
    mote.add(bead, glow);
    group.add(mote);
    let from: THREE.Vector3 | null = null;
    let age = 0;
    let trail = 0;
    return (dt) => {
      age += dt;
      if (age < lands) {
        // Forming: growing out of nothing, turning.
        mote.position.copy(palm());
        mote.scale.setScalar(Math.max(0.05, age / Math.max(lands, 1e-3)));
      } else if (age < lands + fly) {
        from ??= palm();
        const k = (age - lands) / fly;
        // Drifting at them, wobbling off the straight line and back, and a little up over it.
        const at = from.clone().lerp(hitAt, k).addScaledVector(across, Math.sin(k * Math.PI * 2) * wobble * (1 - k));
        at.y += Math.sin(k * Math.PI) * 0.25;
        mote.position.copy(at);
        mote.scale.setScalar(1 + Math.sin(age * 30) * 0.08);
        if (age >= trail) {
          trail = age + 0.025;
          stage.spawnFx(Math.random() < 0.5 ? "spark" : "mote", Math.random() < 0.5 ? core : cold, flip, { from: at, to: offset(at, (Math.random() - 0.5) * 0.25, -0.3 - Math.random() * 0.2, (Math.random() - 0.5) * 0.2), life: 0.4, size: [0.26, 0.08], spin: 2, fade: true });
        }
      } else mote.visible = false;
      bead.rotation.set(age * 5, age * 7, 0);
      glow.rotation.set(-age * 3, age * 2, 0);
      if (age < lands + fly) return true;
      group.remove(mote);
      for (const g of shapes) g.dispose();
      beadMaterial.dispose();
      glowMaterial.dispose();
      return false;
    };
  });
  stage.later(() => {
    stage.spawnFx("burst", core, false, { from: hitAt, to: hitAt, life: 0.2, size: [0.7, 2.1], spin: 0.4, fade: true });
    stage.later(() => stage.spawnFx("burst", crit ? CRIT_GLINT : ICE_DEEP, true, { from: hitAt, to: hitAt, life: 0.36, size: [0.8, 2.3], spin: -0.4, fade: true }), 0.05);
    // Frost glinting off them, then drifting slowly down.
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.random() * 0.4;
      const to = offset(hitAt, Math.cos(a) * (0.4 + Math.random() * 0.35), Math.sin(a) * 0.4 - 0.25, 0.05);
      stage.spawnFx(i % 3 ? "spark" : "fleck", i % 2 ? core : cold, Math.cos(a) < 0, { from: hitAt, to, life: 0.5 + Math.random() * 0.3, size: [0.36, 0.14], spin: 2, fade: true });
    }
    stage.wave({ at: hitAt.clone().setY(hitAt.y - 0.39), radius: 1.2, life: 0.5, color: cold, width: 0.14 });
    stage.jolt();
    onImpact();
  }, lands + fly);
}

/**
 * An Icy Bomb: how long it is in the air, how high it goes over the straight line, how big the ball is, how far its
 * ice spreads (over the 3 hexes it lands on), how many crystals jut up out of it, and how long the ice it lays holds
 * and fades (by then the ice left on the ground is drawn by the map's own surfaces).
 */
export const ICY_BOMB = { flight: 0.6, arc: 1.9, ball: 0.34, spread: 1.7, spikes: 8, hold: 0.8, fade: 0.7 };

/**
 * Crystals of ice jutting up out of the ground round `at`, within `spread` of it, leaning out from the middle: each
 * grows up out of it quickly, holds, and sinks back into it as it fades. Their step, for MoveStage.lay.
 */
export function iceSpikes(at: THREE.Vector3, o: { spread: number; count: number; color: string; grow: number; hold: number; fade: number }) {
  return (group: THREE.Object3D) => {
    const material = new THREE.MeshLambertMaterial({ color: o.color, emissive: ICE_DEEP, emissiveIntensity: 0.45, transparent: true, opacity: 0.9, flatShading: true });
    const spikes = Array.from({ length: o.count }, (_, i) => {
      const tall = 0.35 + Math.random() * 0.45;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.09 + Math.random() * 0.07, tall, 5).translate(0, tall / 2, 0), material);
      const a = (i / o.count) * Math.PI * 2 + Math.random() * 0.5;
      const far = (0.25 + Math.random() * 0.75) * o.spread * 0.6;
      spike.position.copy(offset(at, Math.cos(a) * far, 0, Math.sin(a) * far * 0.8));
      spike.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
      spike.scale.set(1, 0.01, 1);
      group.add(spike);
      return { spike, late: Math.random() * 0.08 };
    });
    let age = 0;
    return (dt: number) => {
      age += dt;
      const gone = Math.max(0, age - o.grow - o.hold) / o.fade;
      for (const { spike, late } of spikes) {
        const k = Math.min(1, Math.max(0, (age - late) / o.grow));
        spike.scale.set(1, Math.max(0.01, (1 - (1 - k) * (1 - k)) * (1 - gone * 0.6)), 1);
      }
      material.opacity = 0.9 * Math.max(0, 1 - gone);
      if (gone < 1) return true;
      for (const { spike } of spikes) {
        group.remove(spike);
        spike.geometry.dispose();
      }
      material.dispose();
      return false;
    };
  };
}

/**
 * A Rime Wraith's Icy Bomb: it rises and leans back with its arms raised high (figures.ts HURL), and a ball of ice grows
 * between its hands over its head, turning, as cold motes are drawn in to it; then it flings it in a high arc, frost
 * and snow falling off it the whole way. Where it lands it bursts: a white flash and a deep blue one, shards of ice
 * flung out every way, frost rings rolling out over the 3 hexes, a sheet of ice spreading over the ground there with
 * crystals of ice jutting up out of it, and cold mist rising after. `hitAt` is over the hex it is thrown at; the blow
 * (on all it catches) is told as it lands.
 */
function icyBomb(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const { flight, arc, ball, spread, spikes, hold, fade } = ICY_BOMB;
  const wait = Math.max(0, figure.strike("hurl") || figure.cast());
  const cold = crit ? CRIT_GLINT : ICE;
  const core = crit ? CRIT_GLINT : ICE_CORE;
  const deep = crit ? CRIT_GLINT : ICE_DEEP;
  const ground = hitAt.clone().setY(hitAt.y - 0.45);
  const above = () => {
    const top = upFigure(figure, 1);
    return top.setY(top.y + ball + 0.15);
  };
  // Cold motes drawn in to it as it forms.
  for (let s = 0; s < wait; s += 0.035) {
    stage.later(() => {
      const at = above();
      const a = Math.random() * Math.PI * 2;
      const from = offset(at, Math.cos(a) * 1, (Math.random() - 0.5) * 0.8, Math.sin(a) * 1);
      stage.spawnFx("mote", Math.random() < 0.5 ? core : cold, Math.cos(a) < 0, { from, to: at, life: 0.3, size: [0.35, 0.12], spin: 0, fade: true });
    }, s);
  }
  stage.lay((group) => {
    // The bomb: a faceted ball of ice inside a pale, see-through shell.
    const shapes = [new THREE.IcosahedronGeometry(ball, 0), new THREE.IcosahedronGeometry(ball * 1.45, 1)];
    const innerMaterial = new THREE.MeshLambertMaterial({ color: cold, emissive: ICE_DEEP, emissiveIntensity: 0.5, flatShading: true });
    const shellMaterial = iceMaterial(core, 0.3);
    const inner = new THREE.Mesh(shapes[0], innerMaterial);
    const shell = new THREE.Mesh(shapes[1], shellMaterial);
    const bomb = new THREE.Group();
    bomb.add(inner, shell);
    group.add(bomb);
    let from: THREE.Vector3 | null = null;
    let age = 0;
    let trail = 0;
    return (dt) => {
      age += dt;
      if (age < wait) {
        bomb.position.copy(above());
        bomb.scale.setScalar(Math.max(0.05, age / Math.max(wait, 1e-3)));
      } else if (age < wait + flight) {
        from ??= above();
        // Along the same arc as any lobbed fx (WorldRenderer's: up by arc·4k(1−k)).
        const k = (age - wait) / flight;
        const at = from.clone().lerp(ground, k);
        at.y += arc * 4 * k * (1 - k);
        bomb.position.copy(at);
        bomb.scale.setScalar(1);
        if (age >= trail) {
          trail = age + 0.03;
          stage.spawnFx(Math.random() < 0.5 ? "fleck" : "mote", Math.random() < 0.5 ? core : cold, Math.random() < 0.5, { from: at, to: offset(at, (Math.random() - 0.5) * 0.35, -0.35, (Math.random() - 0.5) * 0.2), life: 0.4, size: [0.3, 0.12], spin: 2, fade: true });
        }
      } else bomb.visible = false;
      inner.rotation.set(age * 3, age * dir * 5, 0);
      shell.rotation.set(-age * 2, age * 3, 0);
      if (age < wait + flight) return true;
      group.remove(bomb);
      for (const g of shapes) g.dispose();
      innerMaterial.dispose();
      shellMaterial.dispose();
      return false;
    };
  });
  stage.later(() => {
    const floor = ground.clone().setY(ground.y + 0.05);
    stage.spawnFx("burst", core, false, { from: ground, to: ground, life: 0.22, size: [1.2, 3.4], spin: 0.6, fade: true });
    stage.spawnFx("burst", deep, true, { from: ground, to: ground.clone().setY(ground.y + 0.3), life: 0.42, size: [1, 2.8], spin: -0.5, fade: true });
    stage.wave({ at: floor, radius: spread, life: 0.45, color: core, width: 0.14 });
    stage.later(() => stage.wave({ at: floor, radius: spread * 0.85, life: 0.6, color: deep, width: 0.3 }), 0.06);
    // The ice it leaves, spread over the ground, with crystals jutting up out of it.
    stage.lay(iceSheet(ground.clone().setY(ground.y + 0.04), { radius: spread, color: cold, grow: 0.25, hold, fade }));
    stage.lay(iceSpikes(ground, { spread, count: spikes, color: cold, grow: 0.14, hold: hold * 0.6, fade }));
    // Shock lines out from where it struck.
    for (const side of [false, true]) for (const turn of [-0.6, -0.2, 0.2, 0.6]) stage.spawnFx("streak", core, side, { from: ground, to: ground, life: 0.2, size: [0.7, 2], turn: side ? -turn : turn, spin: 0, fade: true });
    // Shards of ice flung out every way in arcs.
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + Math.random() * 0.4;
      const far = 0.7 + Math.random() * 0.9;
      stage.spawnFx(i % 3 ? "fleck" : "spark", i % 2 ? core : cold, Math.cos(a) < 0, { from: ground, to: offset(ground, Math.cos(a) * far, 0, Math.sin(a) * far * 0.6), life: 0.45 + Math.random() * 0.2, size: [0.4, 0.22], spin: 3, fade: true, arc: 0.4 + Math.random() * 0.5 });
    }
    // And cold mist rising off it after, slow.
    stage.later(() => {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.random() * 0.5;
        const at = offset(ground, Math.cos(a) * 0.6, 0.15, Math.sin(a) * 0.4);
        stage.spawnFx("dust", WISP, Math.cos(a) < 0, { from: at, to: offset(at, Math.cos(a) * 0.3, 0.8, 0), life: 1, size: [0.9, 2], spin: 0, fade: true });
      }
    }, 0.15);
    stage.jolt();
    onImpact();
  }, wait + flight);
}

// ---------- a Specter's ----------

/**
 * What a Specter's moves are made of: the sallow corpse-candle light in it and its pale core, the ash-violet smoke of it and the
 * dark deep in it, the sea-green of the life a Vitality Drain draws out, the rust of the strength a Strength Drain does, and
 * the pale lilac of the face it shows (content.ts EFFECT_INFO's colours for the last three).
 */
const SPECTRAL = { candle: "#ffe27a", soul: "#fff3c4", smoke: "#6c6585", deep: "#2b2638", life: "#8fd1b8", strength: "#d1a98f", rust: "#8a4b2f", visage: "#b9a6e0" };
/**
 * A Specter's moves: how long the life drawn out by Ghastly Touch streams back to it; how big the Enfeebling Curse's sigil
 * is between its hands and how long the curse takes to fly; and how far Terrifying Visage's face rushes down its cone (as
 * long as the ability's), how wide the cone opens, and how long the face takes to go the whole way.
 */
export const SPECTER_MOVES = {
  touch: { draw: 0.55 },
  curse: { sigil: 0.45, fly: 0.42, turns: 2.5 },
  visage: { reach: HEX * ((coneRows(ENEMY_ABILITIES.terrifying_visage) ?? 5) - 0.05), spread: Math.PI / 3, rush: 0.55 },
};

/**
 * A Specter's Ghastly Touch: drawn up, then surging in with one clawed hand thrust out long to the target's heart (figures/specter.ts,
 * a grasp). Where it lands: a dark burst of its smoke, four black claw rents torn down across them, and their life drawn out of them,
 * a stream of sea-green motes running back along the arm into the candle-light in the Specter's chest, which flares as it drinks.
 */
function ghastlyTouch(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const { draw } = SPECTER_MOVES.touch;
  const wait = figure.strike("grasp");
  if (wait <= 0) stage.lunge();
  const lands = Math.max(0, wait);
  const flip = dir < 0;
  const life = crit ? CRIT_GLINT : SPECTRAL.life;
  // Its smoke trailing off it as it surges in.
  for (let t = 0; t < lands; t += 0.04) {
    stage.later(() => {
      const from = upFigure(figure, 0.25 + Math.random() * 0.2);
      stage.spawnFx("dust", Math.random() < 0.5 ? SPECTRAL.smoke : SPECTRAL.deep, flip, { from, to: offset(from, -dir * (0.4 + Math.random() * 0.3), -0.2, 0), life: 0.4, size: [0.5, 0.8], spin: 0, fade: true });
    }, t);
  }
  stage.later(() => {
    stage.spawnFx("dust", SPECTRAL.deep, false, { from: hitAt, to: offset(hitAt, 0, 0.15, 0), life: 0.35, size: [0.9, 1.9], spin: 0.3, fade: true });
    stage.later(() => stage.spawnFx("burst", crit ? CRIT_GLINT : SPECTRAL.candle, true, { from: hitAt, to: hitAt, life: 0.2, size: [0.5, 1.4], spin: -0.4, fade: true }), 0.04);
    // Four claw rents torn down across them, black with a candle-yellow edge, one after another.
    [-1.5, -0.5, 0.5, 1.5].forEach((i, n) =>
      stage.later(() => {
        const top = offset(hitAt, i * 0.12 * dir, 0.38 - Math.abs(i) * 0.04, 0.03);
        const end = offset(top, i * 0.06 * dir - 0.12 * dir, -0.65, 0);
        stage.spawnFx("streak", SPECTRAL.deep, flip, { from: top, to: end, life: 0.4, size: [0.3, 1.3], turn: Math.PI / 2 + 0.25 * dir, spin: 0, fade: true });
        stage.spawnFx("streak", crit ? CRIT_GLINT : SPECTRAL.candle, flip, { from: offset(top, 0.03, 0, 0.01), to: offset(end, 0.03, 0, 0.01), life: 0.22, size: [0.12, 1.1], turn: Math.PI / 2 + 0.25 * dir, spin: 0, fade: true });
      }, n * 0.035),
    );
    // Their life drawn out: a stream of sea-green motes running from them back into its chest, the candle in it flaring as it drinks.
    for (let t = 0; t < draw; t += 0.03) {
      stage.later(() => {
        const from = offset(hitAt, (Math.random() - 0.5) * 0.35, (Math.random() - 0.4) * 0.4, 0);
        const chest = upFigure(figure, 0.55);
        stage.spawnFx(Math.random() < 0.7 ? "mote" : "spark", Math.random() < 0.65 ? life : SPECTRAL.soul, from.x > chest.x, { from, to: chest, life: 0.32, size: [0.3, 0.13], spin: 0, fade: false, arc: 0.15 + Math.random() * 0.2 });
      }, 0.05 + t);
      stage.later(() => figure.setGlow(1 + Math.sin((t / draw) * Math.PI) * 1.6), 0.05 + t);
    }
    stage.later(() => {
      figure.setGlow(1);
      const chest = upFigure(figure, 0.55);
      stage.spawnFx("burst", life, false, { from: chest, to: chest, life: 0.22, size: [0.4, 1.1], spin: 0.4, fade: true });
    }, draw + 0.4);
    stage.jolt();
    stage.later(() => stage.jolt(), 0.12);
    onImpact();
  }, lands);
}

/**
 * A Specter's Enfeebling Curse: it rises with its clawed hands drawn up before its face and mutters over them (figures/specter.ts,
 * a hurl), a turning sigil of candle-light sparks gathering between its claws; then it thrusts them out and the curse flies at the
 * target, a writhing bolt of dark smoke, a pale candle core in it and two strands of rust twisting round it. Where it lands
 * it clings: dark tendrils wind up round the target and their strength runs down off them, rust streaks falling off their
 * shoulders, dust sinking, and a sigil ring of rust spreads on the ground at their feet.
 */
function enfeeblingCurse(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const { sigil, fly, turns } = SPECTER_MOVES.curse;
  const wait = Math.max(0.3, figure.strike("hurl") || figure.cast());
  const flip = dir < 0;
  const core = crit ? CRIT_GLINT : SPECTRAL.soul;
  const rust = crit ? CRIT_GLINT : SPECTRAL.strength;
  // Between its claws, before its face: a turning ring of candle-light sparks, thickening as it mutters.
  const hands = () => upFigure(figure, 0.72).addScaledVector(aheadOf(figure, hitAt).ahead, 0.45);
  for (let t = 0; t < wait; t += 0.03) {
    stage.later(() => {
      const at = hands();
      const a = (t / wait) * Math.PI * 4 + Math.random() * 0.3;
      const r = sigil * (0.6 + (t / wait) * 0.4);
      const on = offset(at, Math.cos(a) * r, Math.sin(a) * r, 0);
      stage.spawnFx("spark", Math.random() < 0.6 ? SPECTRAL.candle : rust, Math.cos(a) < 0, { from: on, to: offset(on, -Math.sin(a) * 0.12, Math.cos(a) * 0.12, 0), life: 0.22, size: [0.28, 0.12], spin: 2, fade: true });
      if (Math.random() < 0.4) stage.spawnFx("mote", SPECTRAL.deep, false, { from: offset(at, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8, 0), to: at, life: 0.25, size: [0.3, 0.12], spin: 0, fade: true });
    }, t);
  }
  // The curse in flight: a writhing smoke bolt, its candle core, two rust strands twisting round it.
  stage.later(() => {
    const from = hands();
    const run = hitAt.clone().sub(from);
    const side = new THREE.Vector3(-run.z, 0, run.x).normalize();
    stage.spawnFx("burst", SPECTRAL.candle, false, { from, to: from, life: 0.18, size: [0.4, 1.2], spin: 0.5, fade: true });
    for (let t = 0; t < fly; t += 0.018) {
      stage.later(() => {
        const k = t / fly;
        const at = from.clone().lerp(hitAt, k);
        at.y += Math.sin(k * Math.PI) * 0.35;
        stage.spawnFx("dust", Math.random() < 0.6 ? SPECTRAL.deep : SPECTRAL.smoke, flip, { from: at, to: offset(at, (Math.random() - 0.5) * 0.2, 0.1, (Math.random() - 0.5) * 0.2), life: 0.3, size: [0.45, 0.75], spin: 0.5, fade: true });
        stage.spawnFx("mote", core, flip, { from: at, to: at, life: 0.12, size: [0.3, 0.16], spin: 0, fade: true });
        for (const s of [-1, 1]) {
          const twist = s * Math.sin(k * Math.PI * 2 * turns) * 0.28;
          const twistUp = s * Math.cos(k * Math.PI * 2 * turns) * 0.28;
          const strand = at.clone().addScaledVector(side, twist).setY(at.y + twistUp);
          stage.spawnFx("mote", rust, flip, { from: strand, to: strand, life: 0.22, size: [0.2, 0.1], spin: 0, fade: true });
        }
      }, t);
    }
  }, wait);
  // It clings: tendrils winding up round them, their strength running down off them, a rust sigil at their feet.
  stage.later(() => {
    const feet = figure.root.getWorldPosition(new THREE.Vector3());
    const floor = hitAt.clone().setY(feet.y + 0.06);
    stage.spawnFx("burst", SPECTRAL.deep, false, { from: hitAt, to: hitAt, life: 0.3, size: [0.8, 2], spin: 0.5, fade: true });
    stage.later(() => stage.spawnFx("burst", rust, true, { from: hitAt, to: hitAt, life: 0.22, size: [0.5, 1.4], spin: -0.5, fade: true }), 0.05);
    stage.wave({ at: floor, radius: HEX * 0.7, life: 0.55, color: rust, width: 0.1 });
    stage.later(() => stage.wave({ at: floor, radius: HEX * 0.5, life: 0.5, color: SPECTRAL.rust, width: 0.16 }), 0.1);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const base = offset(floor, Math.cos(a) * 0.35, 0.1, Math.sin(a) * 0.25);
      wisp(stage, base, offset(hitAt, Math.cos(a + 1.2) * 0.2, 0.35, Math.sin(a + 1.2) * 0.15), (i % 2 ? 1 : -1) * 0.3, SPECTRAL.deep, 0.5, [0.4, 0.18]);
    }
    for (let i = 0; i < 8; i++) {
      stage.later(() => {
        const top = offset(hitAt, (Math.random() - 0.5) * 0.6, 0.3 + Math.random() * 0.2, 0.02);
        stage.spawnFx(i % 2 ? "streak" : "drop", i % 3 ? rust : SPECTRAL.rust, Math.random() < 0.5, { from: top, to: offset(top, 0, -0.9 - Math.random() * 0.3, 0), life: 0.45, size: [0.2, 0.8], turn: Math.PI / 2, spin: 0, fade: true });
        stage.spawnFx("dust", SPECTRAL.rust, Math.random() < 0.5, { from: offset(top, 0, -0.4, 0), to: offset(floor, (Math.random() - 0.5) * 0.6, 0.05, 0), life: 0.6, size: [0.35, 0.7], spin: 0, fade: true });
      }, 0.08 + i * 0.04);
    }
    stage.jolt();
    onImpact();
  }, wait + fly);
}

/**
 * A Specter's Terrifying Visage: it shrinks back, its eyes flaring as the dark is drawn in round its head, then thrusts its face
 * at them, the skull swelling and the jaw dropping wide (figures/specter.ts VISAGE_ACT). A great pale face rushes out down the
 * whole cone from its own: two candle-yellow eyes and a dark gaping mouth in a lilac glare, growing as it comes; shrieking
 * apparitions stream out round it, curling, dark smoke pouring through the cone and rings of lilac rolling over the ground.
 * Everyone in it is struck together as the face reaches the far row: a lilac flare at each head, and a pair of candle-yellow
 * eyes left hanging over them, watching, as they fade.
 */
function terrifyingVisage(stage: MoveStage, { figure, hitAt, head, heads, crit, onImpact, alone }: FigureCtx) {
  const { reach, spread, rush } = SPECTER_MOVES.visage;
  const peak = Math.max(0.3, figure.strike("wail") || figure.cast());
  const { feet, ahead } = aheadOf(figure, hitAt);
  const ground = feet.clone().setY(feet.y + 0.07);
  const across = new THREE.Vector3(-ahead.z, 0, ahead.x);
  const glare = crit ? CRIT_GLINT : SPECTRAL.visage;
  const eyes = crit ? CRIT_GLINT : SPECTRAL.candle;
  const inCone = (d: number, side: number, up: number) => ground.clone().addScaledVector(ahead, d).addScaledVector(across, Math.tan(spread / 2) * d * side).setY(ground.y + up);
  const face = () => upFigure(figure, 0.85).addScaledVector(ahead, 0.3);
  // The dark drawn in round its head, its eyes flaring as it draws back.
  for (let t = 0; t < peak; t += 0.035) {
    stage.later(() => {
      const at = face();
      const a = Math.random() * Math.PI * 2;
      const from = offset(at, Math.cos(a) * 1.3, Math.sin(a) * 0.9, (Math.random() - 0.5) * 0.6);
      stage.spawnFx("mote", Math.random() < 0.7 ? SPECTRAL.deep : SPECTRAL.smoke, Math.cos(a) < 0, { from, to: at, life: 0.28, size: [0.4, 0.15], spin: 0, fade: true });
      figure.setGlow(1 + (t / peak) * 2.2);
    }, t);
  }
  stage.later(() => figure.setGlow(1), peak + rush + 0.4);
  stage.later(() => {
    const from = face();
    stage.spawnFx("burst", glare, false, { from, to: from, life: 0.3, size: [1, 2.8], spin: 0.4, fade: true });
    // The face rushing down the cone, growing as it comes: a lilac glare, two candle eyes, a dark gaping mouth.
    for (let t = 0; t < rush; t += 0.03) {
      stage.later(() => {
        const k = t / rush;
        const at = from.clone().lerp(inCone(reach * 0.95, 0, 0.9), k);
        const big = 0.6 + k * 1.6;
        stage.spawnFx("mote", glare, false, { from: at, to: at.clone().addScaledVector(ahead, 0.2), life: 0.12, size: [big * 1.2, big * 1.3], spin: 0, fade: true });
        for (const s of [-1, 1]) {
          const eye = at.clone().addScaledVector(across, s * big * 0.28).setY(at.y + big * 0.18);
          stage.spawnFx("spark", eyes, s < 0, { from: eye, to: eye, life: 0.1, size: [big * 0.35, big * 0.2], spin: 0, fade: true });
        }
        const mouth = at.clone().setY(at.y - big * 0.3);
        stage.spawnFx("mote", SPECTRAL.deep, false, { from: mouth, to: mouth, life: 0.1, size: [big * 0.35, big * 0.6], spin: 0, fade: true });
      }, t);
    }
    // Shrieking apparitions streaming out round it, curling; dark smoke pouring through the cone.
    for (let i = 0; i < 9; i++) {
      stage.later(() => {
        const side = (Math.random() * 2 - 1) * 0.85;
        const to = inCone(reach * (0.7 + Math.random() * 0.3), side, 0.5 + Math.random() * 0.9);
        wisp(stage, from.clone(), to, (i % 2 ? 1 : -1) * (0.15 + Math.random() * 0.2), i % 3 ? glare : SPECTRAL.soul, rush + 0.2, [0.7, 0.35]);
      }, Math.random() * 0.15);
    }
    for (let t = 0; t < rush; t += 0.025) {
      stage.later(() => {
        const side = (Math.random() * 2 - 1) * 0.9;
        const to = inCone(reach * (0.5 + Math.random() * 0.5), side, 0.15 + Math.random() * 0.5);
        stage.spawnFx("dust", Math.random() < 0.6 ? SPECTRAL.deep : SPECTRAL.smoke, to.x < from.x, { from: offset(from, 0, -0.3, 0), to, life: 0.55, size: [0.5, 1.3], spin: 0, fade: true });
      }, t);
    }
    // Rings of lilac rolling out over the ground down the cone.
    for (let n = 0; n < 4; n++) {
      const at = ground.clone().addScaledVector(ahead, (reach * (n + 1)) / 4.5);
      stage.later(() => stage.wave({ at, radius: HEX * (0.45 + n * 0.22), life: 0.45, color: n % 2 ? SPECTRAL.smoke : glare, width: 0.1 }), (rush * n) / 4);
    }
    stage.shake?.(0.04, rush + 0.2);
  }, peak);
  // Everyone in it struck together as the face reaches the far row: a lilac flare, and a pair of candle eyes left watching over them.
  stage.later(() => {
    for (const h of heads ?? (!alone && head ? [head] : [])) {
      stage.spawnFx("burst", glare, false, { from: h, to: h, life: 0.25, size: [0.5, 1.5], spin: 0.5, fade: true });
      const over = offset(h, 0, 0.45, 0);
      for (const s of [-1, 1]) {
        const eye = over.clone().addScaledVector(across, s * 0.16);
        stage.spawnFx("spark", eyes, s < 0, { from: eye, to: offset(eye, 0, 0.08, 0), life: 0.9, size: [0.22, 0.12], spin: 0, fade: true });
      }
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        stage.spawnFx("mote", SPECTRAL.deep, Math.cos(a) < 0, { from: offset(h, Math.cos(a) * 0.5, 0, Math.sin(a) * 0.3), to: h, life: 0.35, size: [0.35, 0.14], spin: 0, fade: true });
      }
    }
    stage.jolt(2);
    onImpact();
  }, peak + rush * 0.85);
}

export const moves: Record<string, FigureMove> = {
  frost_mote: { who: "wraith", blurb: "Draws up and back as cold motes swirl in to a point before its chest, where a little glowing mote of frost forms; then it thrusts its hands out and sends it drifting at the target, wobbling and turning, glints falling off it: a cold flash and a deeper blue one where it lands, frost glinting off and drifting down, and a ring of frost at their feet.", perform: frostMote },
  icy_bomb: { who: "wraith", blurb: "Rises with its arms raised high as a ball of ice grows between its hands over its head, cold motes drawn in to it; then it flings it in a high arc, frost and snow falling off it: it bursts where it lands in a white flash and a deep blue one, shards of ice flung out every way, frost rings rolling out over the hexes, a sheet of ice spreading over the ground with crystals jutting up out of it, and cold mist rising after.", perform: icyBomb },
  grave_grasp: { who: "haunt", blurb: "Draws up and back and surges in with its arms out, and a great hand of ice reaches out low over the ground: it slams down on the far row with a cold flash and a ring of frost, closes into a fist and drags back to the Haunt over the ground, frost and wisps pulled along behind it.", perform: graveGrasp },
  ice_spear: { who: "haunt", blurb: "Rises with its arms raised high and a spear of ice grows over its head, cold motes drawn in to it; then it flings it straight and low down the whole line, a pale streak and frost trailing it and frost laid on the ground under it, and it shatters at the end in a cold flash and a spray of shards.", perform: iceSpear },
  ghastly_fetter: { who: "haunt", blurb: "Rises with its arms raised overhead as violet motes gather to its hands, then flings a chain of grave-iron at the target, link after link: a stake comes down into the ground at their feet with a violet flash and a ring, a loop of chain pulls tight round them, and the thrown chain fades from the Haunt's end.", perform: ghastlyFetter },
  ghastly_touch: { who: "specter", blurb: "Draws up, then surges in with one clawed hand thrust out long to the target's heart: a dark burst of smoke, four black claw rents torn down across them, and their life drawn out in a stream of sea-green motes running back into the candle-light in its chest, which flares as it drinks.", perform: ghastlyTouch },
  enfeebling_curse: { who: "specter", blurb: "Rises with its claws drawn up before its face, muttering, a turning sigil of candle-light sparks gathering between them; then it thrusts them out and a writhing bolt of dark smoke flies at the target, a pale core in it and two strands of rust twisting round it. It clings where it lands: dark tendrils wind up round them, their strength runs down off them in rust, and a rust sigil spreads at their feet.", perform: enfeeblingCurse },
  terrifying_visage: { who: "specter", blurb: "Shrinks back, its eyes flaring as the dark is drawn in round its head, then thrusts its face at them, the skull swelling and the jaw dropping wide: a great pale face rushes down the whole cone, candle eyes and a gaping mouth in a lilac glare, shrieking apparitions and dark smoke streaming round it and lilac rings rolling over the ground. Everyone in it is struck together, a pair of candle-yellow eyes left watching over each of them.", perform: terrifyingVisage },
  chill_touch: { who: "shade", blurb: "Draws up and back, then surges in with its arms stretching out long, wisps streaming off it: a cold flash where its hands land, three pale finger marks drawn down the target, frost glinting and drifting down, a ring of frost at their feet, and wisps of their warmth curling back to it.", perform: chillTouch },
  wail: { who: "shade", blurb: "Huddles in, drawing breath in wisps, then flings itself up and back and screams, arms wide, swelling and trembling: rings roll out over the ground two hexes all round, pale then violet, a ring goes out through the air, sound lines burst from its head and wisps swirl out every way; each hero is jolted as the first ring reaches them, with violet wisps circling their head.", perform: shadeWail },
};
