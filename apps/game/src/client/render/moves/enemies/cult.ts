// The moves of the cult and those who serve it: the Cultist, the Acolyte, the Fanatic and the Dark Knight.

import * as THREE from "three";
import { ENEMY_ABILITIES } from "@heylets/world";
import { CRIMSON, WARM_WHITE } from "../../fxPalette";
import { hookChain } from "../../fx/hookChain";
import { type FigureCtx, type MoveStage, type FigureMove, waveReaches } from "../../figureStage";
import { CRIT_GLINT, CURSE_PALE, CURSE_TEAL, FIRE, FIRE_DEEP, FIRE_FLASH, FLAME, HEX, SEA_DEEP, SEA_SPRAY, SMOKE, aheadOf, castingHand, groundCracks, offset, upFigure } from "../../fx/enemyPieces";

/** An Immolate's fireball: how long it is in the air, how high it goes over the straight line, and how far its fire spreads. */
export const IMMOLATE = { flight: 0.55, arc: 1.6, spread: 2.0 };

/**
 * A Cultist's Immolate: sparks of fire swirl up round its staff hand as it winds up (the cast), and as it points a
 * fireball leaves the hand with a flare and goes up in a high arc, spinning, embers and wisps of smoke falling off it
 * the whole way. Where it comes down the ground goes up: a white flash and a burst of fire, a ring of flame rolling out
 * over the hexes round it with a deeper red one behind, tongues of flame licking up all over, embers flung out in arcs,
 * and smoke rising after. `hitAt` is over the hex it is thrown at; the blow (on all it catches) is told as it lands.
 */
function immolate(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const hand = () => {
    const held = figure.hands()?.[0];
    if (held) return held.getWorldPosition(new THREE.Vector3());
    const at = figure.root.getWorldPosition(new THREE.Vector3());
    return at.setY(at.y + 1.1);
  };
  const ground = hitAt.clone().setY(hitAt.y - 0.45);
  const wait = Math.max(0, figure.cast());
  // Winding up: sparks of fire swirling in and up round the hand.
  for (let s = 0; s < wait; s += 0.045) {
    stage.later(() => {
      const at = hand();
      const a = Math.random() * Math.PI * 2;
      const from = offset(at, Math.cos(a) * 0.4, -0.25 + Math.random() * 0.2, Math.sin(a) * 0.4);
      stage.spawnFx("spark", Math.random() < 0.5 ? FIRE : FLAME, Math.cos(a) < 0, { from, to: offset(at, Math.cos(a) * 0.1, 0.35, Math.sin(a) * 0.1), life: 0.28, size: [0.55, 0.2], spin: 3, fade: true });
    }, s);
  }
  stage.later(() => {
    const from = hand();
    const { flight, arc, spread } = IMMOLATE;
    stage.spawnFx("burst", FLAME, false, { from, to: from, life: 0.16, size: [0.4, 1], spin: 0.4, fade: true });
    stage.spawnFx("bolt", crit ? CRIT_GLINT : FIRE, dir < 0, { from, to: ground, life: flight, size: [1.3, 1.5], spin: dir * 7, fade: false, arc, onEnd: () => blast() });
    // Embers and smoke falling off it all the way, along the same arc (WorldRenderer's fx: up by arc·4k(1−k)).
    for (let s = 0.03; s < flight; s += 0.035) {
      stage.later(() => {
        const k = s / flight;
        const at = from.clone().lerp(ground, k);
        at.y += arc * 4 * k * (1 - k);
        stage.spawnFx("fleck", Math.random() < 0.5 ? FIRE : FLAME, Math.random() < 0.5, { from: at, to: offset(at, (Math.random() - 0.5) * 0.35, -0.3, (Math.random() - 0.5) * 0.2), life: 0.32, size: [0.35, 0.2], spin: 0, fade: true });
        if (Math.random() < 0.4) stage.spawnFx("dust", SMOKE, Math.random() < 0.5, { from: at, to: offset(at, 0, 0.25, 0), life: 0.45, size: [0.4, 0.8], spin: 0, fade: true });
      }, s);
    }
    const blast = () => {
      stage.spawnFx("burst", crit ? CRIT_GLINT : FIRE_FLASH, false, { from: ground, to: ground, life: 0.2, size: [1.2, 3.4], spin: 0.6, fade: true });
      stage.spawnFx("burst", FIRE, true, { from: ground, to: ground.clone().setY(ground.y + 0.3), life: 0.38, size: [1, 2.8], spin: -0.5, fade: true });
      // A ring of flame rolling out over the hexes round it, a deeper red one just behind.
      const floor = ground.clone().setY(ground.y + 0.05);
      stage.wave({ at: floor, radius: spread, life: 0.45, color: FLAME, width: 0.14 });
      stage.later(() => stage.wave({ at: floor, radius: spread * 0.85, life: 0.55, color: FIRE_DEEP, width: 0.32 }), 0.05);
      // Shock lines out from where it struck.
      for (const side of [false, true]) for (const turn of [-0.6, -0.2, 0.2, 0.6]) stage.spawnFx("streak", FLAME, side, { from: ground, to: ground, life: 0.2, size: [0.7, 2], turn: side ? -turn : turn, spin: 0, fade: true });
      // Tongues of flame licking up all over, one after another.
      for (let i = 0; i < 12; i++) {
        stage.later(() => {
          const a = Math.random() * Math.PI * 2;
          const far = Math.sqrt(Math.random()) * spread * 0.6;
          const at = offset(ground, Math.cos(a) * far, 0.05, Math.sin(a) * far * 0.7);
          stage.spawnFx("streak", Math.random() < 0.5 ? FIRE : FLAME, Math.random() < 0.5, { from: at, to: offset(at, 0, 0.6 + Math.random() * 0.5, 0), life: 0.3 + Math.random() * 0.15, size: [0.9, 0.5], turn: Math.PI / 2, spin: 0, fade: true });
          stage.spawnFx("burst", FIRE, Math.random() < 0.5, { from: at, to: offset(at, 0, 0.35, 0), life: 0.3, size: [0.3, 0.9], spin: 0.5, fade: true });
        }, i * 0.03);
      }
      // Embers flung out every way in arcs.
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + Math.random() * 0.4;
        const far = 0.7 + Math.random() * 0.9;
        stage.spawnFx("fleck", i % 2 ? FIRE : FLAME, Math.cos(a) < 0, { from: ground, to: offset(ground, Math.cos(a) * far, 0, Math.sin(a) * far * 0.6), life: 0.45 + Math.random() * 0.2, size: [0.4, 0.25], spin: 0, fade: true, arc: 0.5 + Math.random() * 0.5 });
      }
      // And smoke rising after it, slow.
      stage.later(() => {
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + Math.random() * 0.5;
          const at = offset(ground, Math.cos(a) * 0.6, 0.2, Math.sin(a) * 0.4);
          stage.spawnFx("dust", SMOKE, Math.cos(a) < 0, { from: at, to: offset(at, Math.cos(a) * 0.3, 1.1, 0), life: 1.1, size: [1, 2.4], spin: 0, fade: true });
        }
      }, 0.15);
      stage.jolt();
      onImpact();
    };
  }, wait);
}

// ---------- a Fanatic's ----------

/** The dark red of a rite: blood drawn for it and the power it gathers. */
const RITE_DARK = "#5a0f1a";
const RITE_RED = "#b3202c";

/**
 * A Fanatic's Ritual Cut: the dagger comes round in a slash (the quick stab of a light weapon), and where it lands a
 * second cut is drawn across the first, crossed like a mark, with a dark red ring pulsing out of the ground under
 * the target and short red streaks off the cross. The target is jolted, and the blow is told as the second cut lands.
 */
function ritualCut(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const red = crit ? CRIT_GLINT : CRIMSON;
  const wait = figure.strike("stab");
  // A creature with no stab of its own springs at the target, and the cuts land as it does.
  if (wait <= 0) stage.lunge();
  const cut = (flip: boolean, drop: number) => {
    const at = hitAt.clone().setY(hitAt.y + drop);
    stage.spawnFx("slash", red, flip, { from: at, to: at, life: 0.24, size: [1.3, 2.1], turn: flip ? -Math.PI / 4 : Math.PI / 4, spin: (flip ? 1 : -1) * 0.5, fade: true });
  };
  stage.later(() => {
    cut(dir < 0, 0.12);
    stage.jolt();
  }, Math.max(0, wait));
  stage.later(() => {
    stage.sound();
    cut(dir > 0, -0.08);
    const ground = hitAt.clone().setY(hitAt.y - 0.45);
    stage.wave({ at: ground.clone().setY(ground.y + 0.05), radius: 1.1, life: 0.38, color: crit ? CRIT_GLINT : RITE_RED, width: 0.2 });
    stage.spawnFx("burst", red, dir < 0, { from: hitAt, to: hitAt, life: 0.22, size: [0.6, 1.5], spin: 0.5, fade: true });
    for (const side of [false, true]) for (const turn of [-0.5, 0.5]) stage.spawnFx("streak", red, side, { from: hitAt, to: hitAt, life: 0.2, size: [0.6, 1.6], turn: side ? -turn : turn, spin: 0, fade: true });
    stage.jolt();
    onImpact();
  }, Math.max(0, wait) + (wait > 0 ? 0.14 : 0.2));
}

/**
 * A Blood Rite: how far it rolls out (just past every hero its reach away), how long each ring takes, the seconds
 * between them, and how bright it glows as the rite is gathered (`held`) and let go (`flash`), back to its own over
 * `fade` seconds (Figure.setGlow).
 */
export const BLOOD_RITE = { radius: HEX * ((r) => (r.kind === "around" ? r.range : 2))(ENEMY_ABILITIES.blood_rite.reach) + 0.5, life: 0.5, apart: 0.1, held: 1.9, flash: 3, fade: 0.6 };

/**
 * A Fanatic's Blood Rite: it draws the dagger across its own palm (a bright red line at the hand, a few stylised red
 * drops falling from it), and dark red power is drawn in to it from all round as it glows brighter, the dagger arm
 * lifted as it casts. At its height it lets go: a red flash at its chest, three rings of dark red rolling out over the
 * ground to every hero beside it at once, red streaks bursting off it every way and motes flung out. Each hero is
 * caught as the first ring reaches them, a red burst and short streaks at their feet, and jolted. The harm it does
 * itself is told by the fight (a hit on it, with no blow), not here.
 */
function bloodRite(stage: MoveStage, { figure, hitAt, crit, onImpact, echo, alone }: FigureCtx) {
  const feet = figure.root.getWorldPosition(new THREE.Vector3());
  const ground = feet.clone().setY(feet.y + 0.07);
  const { radius, life, apart, held, flash, fade } = BLOOD_RITE;
  const red = crit ? CRIT_GLINT : CRIMSON;
  const deep = crit ? CRIT_GLINT : RITE_RED;
  const dark = crit ? CRIT_GLINT : RITE_DARK;
  // Only the first plays the rite: by the time the others are told, it has already gone out.
  const wait = echo ? 0 : Math.max(0.6, figure.cast());
  if (!echo) {
    // Where the cut is made: the hand its dagger is not in, or the middle of it if it has none to show.
    const palm = () => {
      const open = figure.hands()?.[1];
      return open ? open.getWorldPosition(new THREE.Vector3()) : upFigure(figure, 0.5);
    };
    // The cut: a red line drawn across the palm, and a few drops falling off it.
    stage.later(() => {
      const at = palm();
      stage.spawnFx("slash", red, false, { from: at, to: at, life: 0.2, size: [0.7, 1.1], turn: Math.PI / 4, spin: 0.4, fade: true });
      stage.spawnFx("spark", WARM_WHITE, true, { from: at, to: offset(at, 0, 0.12, 0), life: 0.14, size: [0.35, 0.12], spin: 1.5, fade: true });
      for (let i = 0; i < 4; i++) {
        stage.later(() => {
          const from = offset(palm(), (Math.random() - 0.5) * 0.15, -0.05, 0);
          stage.spawnFx("drop", deep, Math.random() < 0.5, { from, to: offset(from, 0, -0.7, 0), life: 0.4, size: [0.22, 0.14], spin: 0, fade: true });
        }, 0.06 + i * 0.09);
      }
    }, wait * 0.2);
    // Power drawn in to it from all round, low and wide, thickening as the glow builds.
    for (let s = wait * 0.3; s < wait; s += 0.035) {
      const k = s / wait;
      stage.later(() => {
        figure.setGlow(1 + (held - 1) * k * k);
        const a = Math.random() * Math.PI * 2;
        const far = 0.9 + Math.random() * 1.3;
        const from = offset(ground, Math.cos(a) * far, 0.1 + Math.random() * 0.7, Math.sin(a) * far * 0.7);
        stage.spawnFx("mote", Math.random() < 0.6 ? deep : dark, Math.cos(a) < 0, { from, to: upFigure(figure, 0.5 + Math.random() * 0.15), life: 0.34, size: [0.4, 0.14], spin: 0, fade: true });
      }, s - wait * 0.3);
    }
    stage.later(() => {
      const heart = upFigure(figure, 0.55);
      stage.spawnFx("burst", crit ? CRIT_GLINT : WARM_WHITE, false, { from: heart, to: heart, life: 0.2, size: [0.9, 2.8], spin: 0.6, fade: true });
      stage.spawnFx("burst", deep, true, { from: heart, to: heart, life: 0.4, size: [0.9, 3], spin: -0.5, fade: true });
      for (let s = 0; s <= fade; s += 0.03) stage.later(() => figure.setGlow(1 + (flash - 1) * (1 - s / fade) ** 2), s);
      stage.later(() => figure.setGlow(1), fade + 0.05);
      // Three rings rolling out over the ground, each darker than the last, and one level through the air at its middle.
      [red, deep, dark].forEach((color, n) => stage.later(() => stage.wave({ at: ground, radius: radius * (1 - n * 0.07), life, color, width: n ? 0.2 : 0.12 }), n * apart));
      stage.wave({ at: heart, radius: radius * 0.8, life: life * 0.8, color: red, width: 0.06 });
      // Red streaks bursting off it every way, and motes flung out over the ground.
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        stage.spawnFx("streak", i % 2 ? red : deep, Math.cos(a) < 0, { from: heart, to: offset(heart, Math.cos(a) * 1.4, Math.sin(a) * 0.8, 0), life: 0.26, size: [0.7, 1.6], turn: a, spin: 0, fade: true });
      }
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2 + Math.random() * 0.3;
        const far = radius * (0.5 + Math.random() * 0.4);
        stage.spawnFx("fleck", i % 2 ? deep : dark, Math.cos(a) < 0, { from: heart, to: offset(ground, Math.cos(a) * far, 0, Math.sin(a) * far), life: 0.45 + Math.random() * 0.2, size: [0.35, 0.2], spin: 0, fade: true, arc: 0.5 + Math.random() * 0.4 });
      }
      stage.shake?.(0.015, 0.4);
    }, wait);
  }
  if (alone) return stage.later(onImpact, wait);
  // Whoever it reaches is caught as the first ring passes under them, every one of them together.
  const far = Math.hypot(hitAt.x - feet.x, hitAt.z - feet.z);
  stage.later(() => {
    const at = hitAt.clone().setY(hitAt.y - 0.45);
    stage.spawnFx("burst", red, false, { from: at, to: offset(at, 0, 0.5, 0), life: 0.3, size: [0.6, 1.6], spin: 0.5, fade: true });
    for (const side of [-1, 1]) stage.spawnFx("streak", deep, side > 0, { from: at, to: offset(at, side * 0.2, 0.7, 0), life: 0.3, size: [0.8, 0.5], turn: Math.PI / 2, spin: 0, fade: true });
    stage.jolt();
    onImpact();
  }, wait + waveReaches(far, radius, life));
}

// ---------- a Dark Knight's ----------

/** The black of its plate, the grey of its steel and the red it is edged in. */
const KNIGHT_BLACK = "#16161d";
const KNIGHT_STEEL = "#aab0bf";
const KNIGHT_RED = "#b3202c";

/**
 * A Dark Knight's Spiked Blow: a heavy two-handed-weight swing (the blow it strikes with, figures.ts "heavy"), the sword
 * coming down hard. Where it lands a dark cut is drawn through a red one, a black ring and a red one rolling out
 * over the ground, red-black streaks bursting off the point and flecks of steel flung off; the target is jolted hard.
 */
function spikedBlow(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const wait = figure.strike("heavy");
  if (wait <= 0) stage.lunge();
  const red = crit ? CRIT_GLINT : KNIGHT_RED;
  const steel = crit ? CRIT_GLINT : KNIGHT_STEEL;
  stage.later(() => {
    stage.sound();
    const at = hitAt.clone();
    const ground = hitAt.clone().setY(hitAt.y - 0.45);
    stage.spawnFx("slash", red, dir < 0, { from: at, to: at, life: 0.26, size: [1.5, 2.4], turn: dir < 0 ? -Math.PI / 3 : Math.PI / 3, spin: dir * 0.4, fade: true });
    stage.spawnFx("slash", KNIGHT_BLACK, dir > 0, { from: offset(at, 0, -0.05, 0), to: offset(at, 0, -0.05, 0), life: 0.3, size: [1.8, 2.8], turn: dir < 0 ? -Math.PI / 3 : Math.PI / 3, spin: dir * 0.4, fade: true });
    stage.spawnFx("burst", red, false, { from: at, to: at, life: 0.24, size: [0.8, 2], spin: 0.5, fade: true });
    stage.wave({ at: offset(ground, 0, 0.06, 0), radius: 1.2, life: 0.4, color: KNIGHT_BLACK, width: 0.22 });
    stage.wave({ at: offset(ground, 0, 0.08, 0), radius: 0.9, life: 0.34, color: red, width: 0.12 });
    for (const side of [false, true]) for (const turn of [-0.6, 0, 0.6]) stage.spawnFx("streak", side ? red : KNIGHT_BLACK, side, { from: at, to: at, life: 0.22, size: [0.7, 1.8], turn: side ? -turn : turn, spin: 0, fade: true });
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2;
      stage.spawnFx("fleck", steel, Math.cos(a) < 0, { from: at, to: offset(at, Math.cos(a) * 0.7, 0.2 + Math.random() * 0.4, Math.sin(a) * 0.5), life: 0.32, size: [0.3, 0.2], spin: 0, fade: true, arc: 0.4 });
    }
    stage.jolt(1.3);
    stage.shake?.(0.01, 0.25);
    onImpact();
  }, Math.max(0, wait));
}

/**
 * A Serrated Shield: how far it bursts (just past every hero its reach away), how long each ring takes, the seconds
 * between them, and how bright it glows as it braces (`held`) and lets go (`flash`), back to its own over `fade` seconds.
 */
export const SERRATED_SHIELD = { radius: HEX * ((r) => (r.kind === "around" ? r.range : 1))(ENEMY_ABILITIES.serrated_shield.reach) + 0.5, life: 0.4, apart: 0.08, held: 1.5, flash: 2.4, fade: 0.5, brace: 0.45 };

/**
 * A Dark Knight's Serrated Shield: it braces behind the shield, the arm drawn up (the cast stance), the serrated rim
 * flashing white at the shield hand and a pale steel shimmer settling on it, motes of steel drawn down in to it, a ring
 * of the shimmer drawn round it. Then it drives the rim out: a ring of jagged steel and red streaks bursts from it to
 * every adjacent hero at once, a black ring and a red one rolling out over the ground; each hero is caught as the first
 * ring reaches them, a red burst and jagged streaks at their feet, and jolted together. The shield it gains is shown
 * by the fight (the shield on its bar), not here.
 */
function serratedShield(stage: MoveStage, { figure, hitAt, crit, onImpact, echo, alone }: FigureCtx) {
  const feet = figure.root.getWorldPosition(new THREE.Vector3());
  const ground = feet.clone().setY(feet.y + 0.07);
  const { radius, life, apart, held, flash, fade, brace } = SERRATED_SHIELD;
  const red = crit ? CRIT_GLINT : KNIGHT_RED;
  const steel = crit ? CRIT_GLINT : KNIGHT_STEEL;
  const wait = echo ? 0 : Math.max(brace, figure.cast());
  if (!echo) {
    // The rim catching the light at the shield hand (the hand its weapon is not in, or its middle).
    const rim = () => {
      const open = figure.hands()?.[1];
      return open ? open.getWorldPosition(new THREE.Vector3()) : upFigure(figure, 0.5);
    };
    stage.later(() => {
      const at = rim();
      stage.spawnFx("burst", WARM_WHITE, false, { from: at, to: at, life: 0.22, size: [0.7, 1.7], spin: 0.7, fade: true });
      for (let i = 0; i < 5; i++) stage.spawnFx("spark", steel, i % 2 === 0, { from: at, to: offset(at, (i - 2) * 0.12, 0.25, 0), life: 0.18, size: [0.3, 0.1], spin: 1.2, fade: true });
    }, wait * 0.15);
    // A shimmer settling on it: steel motes drawn down in to it from over its head, and the glow rising.
    for (let s = wait * 0.2; s < wait; s += 0.04) {
      const k = s / wait;
      stage.later(() => {
        figure.setGlow(1 + (held - 1) * k * k);
        const a = Math.random() * Math.PI * 2;
        const from = offset(upFigure(figure, 0.95), Math.cos(a) * 0.7, 0.3 + Math.random() * 0.4, Math.sin(a) * 0.5);
        stage.spawnFx("mote", Math.random() < 0.7 ? steel : WARM_WHITE, Math.cos(a) < 0, { from, to: upFigure(figure, 0.5 + Math.random() * 0.15), life: 0.3, size: [0.3, 0.12], spin: 0, fade: true });
      }, s - wait * 0.2);
    }
    stage.later(() => stage.wave({ at: upFigure(figure, 0.5), radius: 0.8, life: 0.35, color: steel, width: 0.07 }), wait * 0.6);
    stage.later(() => {
      const heart = upFigure(figure, 0.55);
      stage.spawnFx("burst", crit ? CRIT_GLINT : WARM_WHITE, false, { from: heart, to: heart, life: 0.2, size: [0.9, 2.6], spin: 0.6, fade: true });
      for (let s = 0; s <= fade; s += 0.03) stage.later(() => figure.setGlow(1 + (flash - 1) * (1 - s / fade) ** 2), s);
      stage.later(() => figure.setGlow(1), fade + 0.05);
      // A black ring and a red one rolling out over the ground, and one level through the air at its middle.
      [KNIGHT_BLACK, red, steel].forEach((color, n) => stage.later(() => stage.wave({ at: ground, radius: radius * (1 - n * 0.06), life, color, width: n === 0 ? 0.22 : 0.12 }), n * apart));
      stage.wave({ at: heart, radius: radius * 0.8, life: life * 0.8, color: steel, width: 0.06 });
      // Jagged streaks of steel and red bursting off it every way: a longer and a shorter in turn, so the ring is toothed.
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const len = i % 2 ? 1.1 : 1.7;
        stage.spawnFx("streak", i % 2 ? red : steel, Math.cos(a) < 0, { from: heart, to: offset(heart, Math.cos(a) * len, Math.sin(a) * len * 0.55, 0), life: 0.24, size: [0.7, i % 2 ? 1.3 : 1.9], turn: a, spin: 0, fade: true });
      }
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + Math.random() * 0.3;
        const far = radius * (0.5 + Math.random() * 0.4);
        stage.spawnFx("fleck", i % 2 ? steel : KNIGHT_BLACK, Math.cos(a) < 0, { from: heart, to: offset(ground, Math.cos(a) * far, 0, Math.sin(a) * far), life: 0.4 + Math.random() * 0.2, size: [0.3, 0.2], spin: 0, fade: true, arc: 0.4 + Math.random() * 0.3 });
      }
      stage.shake?.(0.012, 0.3);
    }, wait);
  }
  if (alone) return stage.later(onImpact, wait);
  // Whoever it reaches is caught as the first ring passes under them, every one of them together.
  const far = Math.hypot(hitAt.x - feet.x, hitAt.z - feet.z);
  stage.later(() => {
    const at = hitAt.clone().setY(hitAt.y - 0.45);
    stage.spawnFx("burst", red, false, { from: at, to: offset(at, 0, 0.5, 0), life: 0.28, size: [0.6, 1.6], spin: 0.5, fade: true });
    for (const side of [-1, 1]) stage.spawnFx("streak", side > 0 ? steel : red, side > 0, { from: at, to: offset(at, side * 0.25, 0.7, 0), life: 0.28, size: [0.8, 0.6], turn: Math.PI / 2 + side * 0.4, spin: 0, fade: true });
    stage.jolt();
    onImpact();
  }, wait + waveReaches(far, radius, life));
}

/** Binding Chains: seconds the hook is in the air, held once it bites, and reeled in; the links it is made of. */
export const BINDING_CHAINS = { fly: 0.24, hold: 0.14, reel: 0.45, links: 16, iron: "#3a3b45", glow: "#d34a54" };

/**
 * A Dark Knight's Binding Chains: it hurls a hook on a chain (the same throw as a Haunt's, arms up), the links paying
 * out through the air to the target (fx/hookChain.ts). The hook catches in a red flash and a bite of sparks, the chain
 * drawn taut and the target jolted, and the blow is told as it bites. The chain then reels back into its hand while the
 * fight's own forced move hauls the target in along it (WorldRenderer: dragged as a shove is, and dust at its heels).
 * The hook that misses is not told here: a miss shows as the target's, and the chain is drawn the same.
 */
function bindingChains(stage: MoveStage, { figure, hitAt, crit, onImpact }: FigureCtx) {
  const { fly, hold, reel, links, iron, glow } = BINDING_CHAINS;
  const wait = Math.max(0, figure.strike("hurl"));
  if (wait <= 0) stage.lunge();
  const red = crit ? CRIT_GLINT : KNIGHT_RED;
  const catchAt = hitAt.clone().setY(hitAt.y + 0.05);
  stage.lay(hookChain({ hand: () => upFigure(figure, 0.9), to: catchAt, after: wait, fly, hold, reel, links, iron, glow: crit ? CRIT_GLINT : glow }));
  // A scatter of steel at its hand as it throws.
  stage.later(() => {
    const at = upFigure(figure, 0.9);
    for (let i = 0; i < 4; i++) stage.spawnFx("spark", KNIGHT_STEEL, i % 2 === 0, { from: at, to: offset(at, (i - 1.5) * 0.15, 0.2, 0), life: 0.16, size: [0.3, 0.1], spin: 1.2, fade: true });
  }, wait);
  stage.later(() => {
    stage.sound();
    stage.spawnFx("burst", red, false, { from: catchAt, to: catchAt, life: 0.24, size: [0.8, 2], spin: 0.6, fade: true });
    stage.spawnFx("burst", WARM_WHITE, true, { from: catchAt, to: catchAt, life: 0.14, size: [0.5, 1.2], spin: -0.4, fade: true });
    for (const side of [-1, 1]) stage.spawnFx("streak", KNIGHT_STEEL, side > 0, { from: catchAt, to: offset(catchAt, side * 0.5, 0.15, 0), life: 0.22, size: [0.7, 0.5], turn: 0, spin: 0, fade: true });
    stage.wave({ at: hitAt.clone().setY(hitAt.y - 0.4), radius: 0.9, life: 0.35, color: red, width: 0.1 });
    stage.jolt();
    onImpact();
  }, wait + fly);
}
const CURSE_DEEP = "#2f6f78";

/** A Sundering Curse: how long its bolt is in the air, how many shards its cracked guard breaks into, and how long they fall. */
export const SUNDERING_CURSE = { flight: 0.34, shards: 9, fall: 0.7 };

/**
 * An Acolyte's Sundering Curse: it mutters a chant, cold sea-light curling in to its casting hand from all round (the
 * cast), then flings a curse bolt of dark brine-teal at the target, motes dripping off it. Where it lands their guard is
 * drawn round them for a beat, a shield-round ring of teal arcs at their middle, and cracked: pale cracks run across it
 * from the middle, it bursts apart and its shards are flung out and fall, with a ring rolling out at their feet and
 * cracks running over the ground there. The blow is told as it lands.
 */
function sunderingCurse(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const wait = Math.max(0, figure.cast());
  const glint = crit ? CRIT_GLINT : CURSE_TEAL;
  // The chant: sea-light curling in to the hand, and a drop or two of brine falling off it.
  for (let s = 0; s < wait; s += 0.05) {
    stage.later(() => {
      const at = castingHand(figure);
      const a = Math.random() * Math.PI * 2;
      const from = offset(at, Math.cos(a) * 0.5, (Math.random() - 0.5) * 0.4, Math.sin(a) * 0.5);
      stage.spawnFx("mote", Math.random() < 0.6 ? CURSE_TEAL : CURSE_PALE, Math.cos(a) < 0, { from, to: at, life: 0.3, size: [0.34, 0.14], spin: 2, fade: true });
      if (Math.random() < 0.3) stage.spawnFx("drop", SEA_SPRAY, false, { from: at, to: offset(at, 0, -0.5, 0), life: 0.35, size: [0.2, 0.1], spin: 0, fade: true });
    }, s);
  }
  stage.later(() => {
    const from = castingHand(figure);
    const { flight, shards, fall } = SUNDERING_CURSE;
    stage.spawnFx("burst", CURSE_TEAL, false, { from, to: from, life: 0.14, size: [0.3, 0.9], spin: 0.5, fade: true });
    const land = () => {
      const feet = hitAt.clone().setY(hitAt.y - 0.45);
      const floor = feet.clone().setY(feet.y + 0.05);
      stage.spawnFx("burst", glint, false, { from: hitAt, to: hitAt, life: 0.24, size: [0.8, 2.2], spin: 0.7, fade: true });
      // Their guard, drawn round them as a ring of arcs...
      const arcs = 6;
      for (let i = 0; i < arcs; i++) {
        const a = (i / arcs) * Math.PI * 2;
        const at = offset(hitAt, Math.cos(a) * 0.55, Math.sin(a) * 0.6, 0);
        stage.spawnFx("slash", glint, Math.cos(a) < 0, { from: at, to: at, life: 0.22, size: [0.7, 0.7], turn: a, spin: 0, fade: false });
      }
      // ...and cracked: pale jagged strokes across it from the middle, then it bursts, its shards flung out and falling.
      stage.later(() => {
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2 + 0.4;
          stage.spawnFx("streak", CURSE_PALE, Math.cos(a) < 0, { from: hitAt, to: offset(hitAt, Math.cos(a) * 0.5, Math.sin(a) * 0.55, 0), life: 0.2, size: [0.9, 0.2], turn: a, spin: 0, fade: true });
        }
        stage.spawnFx("burst", CURSE_DEEP, true, { from: hitAt, to: hitAt, life: 0.3, size: [0.6, 1.8], spin: -0.5, fade: true });
        for (let i = 0; i < shards; i++) {
          const a = (i / shards) * Math.PI * 2 + Math.random() * 0.4;
          const out = offset(hitAt, Math.cos(a) * (0.7 + Math.random() * 0.5), Math.sin(a) * 0.5 + 0.2, (Math.random() - 0.5) * 0.3);
          stage.spawnFx("fleck", i % 3 ? CURSE_TEAL : CURSE_PALE, Math.cos(a) < 0, { from: hitAt, to: offset(out, 0, -fall * 0.6, 0), life: 0.45 + Math.random() * 0.25, size: [0.34, 0.18], spin: 4, fade: true, arc: 0.3 });
        }
        stage.jolt();
        onImpact();
      }, 0.16);
      // The ground under them cracking as the curse takes hold, and rings going out over it.
      stage.lay(groundCracks(floor, { count: 6, reach: 1.1, width: 0.05, step: 0.2, wander: 0.5, fork: 0.12, grow: 0.25, hold: 0.5, fade: 0.5 }));
      stage.wave({ at: floor, radius: 1.2, life: 0.4, color: CURSE_TEAL, width: 0.16 });
      stage.later(() => stage.wave({ at: floor, radius: 1.6, life: 0.55, color: CURSE_DEEP, width: 0.1 }), 0.2);
    };
    stage.spawnFx("bolt", glint, dir < 0, { from, to: hitAt, life: flight, size: [1.1, 1.3], spin: dir * 9, fade: false, onEnd: land });
    // Brine-dark motes dripping off it as it goes.
    for (let s = 0.03; s < flight; s += 0.04) {
      stage.later(() => {
        const at = from.clone().lerp(hitAt, s / flight);
        stage.spawnFx("mote", CURSE_DEEP, Math.random() < 0.5, { from: at, to: offset(at, (Math.random() - 0.5) * 0.2, -0.35, 0), life: 0.35, size: [0.3, 0.15], spin: 0, fade: true });
      }, s);
    }
  }, wait);
}

/** A Call Sea Imp: seconds of chanting before the rite breaks, how long the circle takes to draw, how many runes it has, how long the brine spirals up, and how high. */
export const CALL_SEA_IMP = { chant: 0.8, draw: 0.35, runes: 8, spiral: 0.7, rise: 1.5 };

/**
 * An Acolyte's Call Sea Imp: it raises its arms and chants, sea-light and brine drawn up round it, then a ritual circle
 * is drawn on the ground where the imp will stand (FigureCtx `calls`: where the fight put it; in the lab, a couple of hexes
 * ahead): a ring spreading out over the stones with a ring of rune strokes round it, a second ring turning inside. Brine
 * swirls up out of the circle in two spirals of drops and motes, higher as they go round, and the imp comes up out of it
 * in a burst of spray with a splash and a ring rolling out over the ground, and there it is.
 */
function callSeaImp(stage: MoveStage, { figure, hitAt, crit, onImpact, calls }: FigureCtx) {
  const { chant, draw, runes, spiral, rise } = CALL_SEA_IMP;
  const { feet, ahead } = aheadOf(figure, hitAt);
  const spots = calls?.length ? calls.map((p) => p.clone().setY(p.y + 0.05)) : [feet.clone().addScaledVector(ahead, HEX * 2).setY(feet.y + 0.05)];
  const glint = crit ? CRIT_GLINT : CURSE_TEAL;
  const wait = Math.max(chant, figure.cast());
  // The chant: sea-light and drops drawn up round it from the ground, rising to its raised hands.
  for (let s = 0.05; s < wait; s += 0.06) {
    stage.later(() => {
      const a = Math.random() * Math.PI * 2;
      const from = offset(feet, Math.cos(a) * 0.7, 0.05, Math.sin(a) * 0.7);
      stage.spawnFx("mote", Math.random() < 0.6 ? CURSE_TEAL : SEA_SPRAY, Math.cos(a) < 0, { from, to: upFigure(figure, 0.8), life: 0.45, size: [0.3, 0.12], spin: 2, fade: true });
    }, s);
  }
  stage.later(() => {
    stage.sound();
    spots.forEach((spot, n) => {
      const late = n * 0.1;
      // The circle drawn: a ring spreading over the ground, a ring of rune strokes standing round it, an inner ring after.
      stage.later(() => {
        stage.wave({ at: spot, radius: HEX * 0.62, life: draw, color: glint, width: 0.1 });
        for (let i = 0; i < runes; i++) {
          const a = (i / runes) * Math.PI * 2;
          const at = offset(spot, Math.cos(a) * HEX * 0.5, 0.03, Math.sin(a) * HEX * 0.5);
          stage.later(() => stage.spawnFx("streak", i % 2 ? CURSE_PALE : CURSE_TEAL, Math.cos(a) < 0, { from: at, to: offset(at, 0, 0.35, 0), life: 0.5, size: [0.5, 0.18], turn: Math.PI / 2, spin: 0, fade: true }), (i / runes) * draw);
        }
        stage.later(() => stage.wave({ at: spot, radius: HEX * 0.38, life: 0.5, color: CURSE_DEEP, width: 0.3 }), draw * 0.6);
      }, late);
      // Brine swirling up out of it in two spirals, round and round and higher.
      for (const turn of [0, Math.PI]) {
        for (let k = 0; k < 14; k++) {
          const at = late + draw * 0.5 + (k / 14) * spiral;
          stage.later(() => {
            const a = turn + (k / 14) * Math.PI * 3;
            const r = HEX * 0.38 * (1 - (k / 14) * 0.4);
            const low = offset(spot, Math.cos(a) * r, 0.05 + (k / 14) * rise * 0.4, Math.sin(a) * r);
            stage.spawnFx(k % 3 ? "drop" : "mote", k % 2 ? SEA_SPRAY : SEA_DEEP, Math.cos(a) < 0, { from: low, to: offset(low, -Math.sin(a) * 0.3, rise * 0.25, Math.cos(a) * 0.3), life: 0.4, size: [0.26, 0.14], spin: 2, fade: true });
          }, at);
        }
      }
      // The imp comes up: spray and a splash, drops flung out every way, and a ring rolling out over the ground.
      stage.later(() => {
        stage.spawnFx("splash", crit ? CRIT_GLINT : SEA_SPRAY, false, { from: spot, to: offset(spot, 0, 0.5, 0), life: 0.4, size: [1, 2], spin: 0, fade: true });
        stage.spawnFx("burst", CURSE_TEAL, false, { from: spot, to: offset(spot, 0, 0.35, 0), life: 0.3, size: [0.6, 1.6], spin: 0.4, fade: true });
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          stage.spawnFx("drop", i % 2 ? SEA_SPRAY : SEA_DEEP, Math.cos(a) < 0, { from: spot, to: offset(spot, Math.cos(a) * 0.8, 0.5 + Math.random() * 0.4, Math.sin(a) * 0.6), life: 0.45, size: [0.24, 0.12], spin: 0, fade: true, arc: 0.5 });
        }
        stage.wave({ at: spot, radius: HEX * 0.8, life: 0.45, color: SEA_SPRAY, width: 0.12 });
        stage.jolt();
      }, late + draw * 0.5 + spiral);
    });
    stage.later(onImpact, (spots.length - 1) * 0.1 + draw * 0.5 + spiral + 0.15);
  }, wait);
}

export const moves: Record<string, FigureMove> = {
  ritual_cut: { who: "fanatic", blurb: "The ceremonial dagger comes round in a quick stab, and where it lands a red cut is drawn and a second crossed over it, a dark red ring pulsing out of the ground under the target and red streaks off the cross; the target is jolted.", perform: ritualCut },
  blood_rite: { who: "fanatic", blurb: "Draws the dagger across its own palm: a bright red line and a few red drops falling, then dark red power drawn in to it from all round as it glows brighter and its arm lifts; at its height it lets go, a red flash at its chest, three dark red rings rolling out over the ground and red streaks bursting off it every way, and every hero beside it is caught together as the first ring reaches them, a red burst at their feet, and jolted. It is hurt by its own cut, shown as the damage on it.", perform: bloodRite },
  spiked_blow: { who: "dark_knight", blurb: "The sword comes down in a heavy swing, and where it lands a black cut is drawn through a red one, a black ring and a red one rolling out over the ground, red and black streaks bursting off the point and flecks of steel flung off; the target is jolted hard.", perform: spikedBlow },
  serrated_shield: { who: "dark_knight", blurb: "Braces behind its shield, the serrated rim flashing white and a pale steel shimmer settling on it as steel motes are drawn in; then a toothed ring of long and short steel and red streaks bursts out of it, a black ring and a red one rolling out over the ground, and every hero beside it is caught together as the first ring reaches them, a red burst and jagged streaks at their feet, and jolted. The shield it gains shows on its bar.", perform: serratedShield },
  binding_chains: { who: "dark_knight", blurb: "Hurls a hooked chain at the target with its arm thrown up, link after link paying out through the air to the hook; it bites in a red flash and a scatter of steel, the chain drawn taut and the target jolted, and the chain reels back into its hand as the target is hauled in along it.", perform: bindingChains },
  sundering_curse: { who: "acolyte", blurb: "Mutters a chant as cold sea-light curls in to its hand, then flings a curse bolt of dark brine-teal at the target, motes dripping off it: a ring of teal arcs is drawn round them like a guard, pale cracks run across it and it bursts, its shards flung out and falling, with cracks running over the ground at their feet and rings rolling out.", perform: sunderingCurse },
  call_sea_imp: { who: "acolyte", blurb: "Raises its arms and chants, sea-light and drops drawn up round it, then a ritual circle is drawn on the ground where the imp will stand, a ring of rune strokes standing round it and a second ring turning inside. Brine swirls up out of it in two spirals, and the Sea Imp comes up out of it in a burst of spray with a splash and a ring rolling out over the ground.", holds: CALL_SEA_IMP.chant + CALL_SEA_IMP.draw * 0.5 + CALL_SEA_IMP.spiral, perform: callSeaImp },
  immolate: { who: "cultist", blurb: "Sparks swirl round its staff as it winds up, then a fireball goes up in a high arc trailing embers and bursts where it lands: a ring of flame rolling out over the hexes round it, flames licking up, embers flung out and smoke rising.", perform: immolate },
};
