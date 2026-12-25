// The Guardian's moves: stone, and the glow in it.

import * as THREE from "three";
import { FROST_WHITE, PARCHMENT, WARM_WHITE } from "../../fxPalette";
import { type FigureCtx, type MoveStage, type FigureMove, waveReaches } from "../../figureStage";
import { CRIT_GLINT, DUST, HEX, ROCK, ROCK_PALE, groundCracks, offset, spotWithin } from "../../fx/enemyPieces";

const STONE = "#e6e1d6";
/** What a Guardian's power glows: its eyes' cyan (looks.ts). */
const GUARDIAN_GLOW = "#7fe3ff";

/**
 * A Guardian's Stone Fist: it heaves its fist right up overhead and brings it straight down on the target (figures.ts
 * SLAM). Where it lands: a pale stone flash with a duller one swelling behind it, a pulse over the ground at their feet,
 * shock lines driven on the way the blow goes, chips of stone flung on past them, a glint of the Guardian's cyan, and
 * the view jolted. (Knocked back, they leave a trail of dust of their own: WorldRenderer.trailDust.)
 */
function stoneFist(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const flip = dir < 0;
  const wait = figure.strike("slam");
  // A creature has no slam of its own: it springs at the target, and the blow lands as it does.
  if (wait <= 0) stage.lunge();
  const feet = figure.root.getWorldPosition(new THREE.Vector3());
  const on = hitAt.clone().sub(feet).setY(0).normalize();
  const color = crit ? CRIT_GLINT : STONE;
  stage.later(() => {
    stage.spawnFx("burst", color, false, { from: hitAt, to: hitAt, life: 0.24, size: [1.1, 3.1], spin: 0.6, fade: true });
    stage.later(() => stage.spawnFx("burst", crit ? CRIT_GLINT : ROCK_PALE, true, { from: hitAt, to: hitAt, life: 0.34, size: [0.9, 2.4], spin: -0.5, fade: true }), 0.05);
    stage.spawnFx("spark", GUARDIAN_GLOW, flip, { from: hitAt, to: offset(hitAt, 0, 0.35, 0), life: 0.3, size: [0.7, 0.2], spin: 2, fade: true });
    const floor = hitAt.clone().setY(feet.y + 0.06);
    stage.wave({ at: floor, radius: 1.4, life: 0.3, color: crit ? CRIT_GLINT : PARCHMENT, width: 0.12 });
    // Shock lines driven on the way it is struck, and chips of stone flung on past them.
    for (const turn of [-0.5, -0.2, 0.2, 0.5]) stage.spawnFx("streak", color, flip, { from: hitAt, to: hitAt.clone().addScaledVector(on, 1.0), life: 0.22, size: [0.8, 2.2], turn, spin: 0, fade: true });
    for (let i = 0; i < 7; i++) {
      const to = hitAt.clone().addScaledVector(on, 0.6 + Math.random() * 0.8).setY(hitAt.y + (Math.random() - 0.4) * 0.9);
      const big = 0.25 + Math.random() * 0.2;
      stage.spawnFx("rock", i % 2 ? ROCK : ROCK_PALE, flip, { from: hitAt, to, life: 0.36 + Math.random() * 0.15, size: [big, big * 0.8], spin: (Math.random() - 0.5) * 14, fade: false, arc: 0.3 + Math.random() * 0.3 });
    }
    stage.shake?.(0.1, 0.3);
    stage.jolt();
    stage.later(() => stage.jolt(), 0.07);
    // The dust they throw up as they are knocked back is theirs, not the blow's (WorldRenderer.trailDust).
    onImpact();
  }, Math.max(0, wait));
}

/**
 * A Guardian's Earthquake, both turns of it: how far the shaking reaches from the middle of its three hexes (past every hero two hexes off any of them, ENEMY_BURST),
 * and for each turn the ripples sent out (how many, how long each takes, the seconds between), the cracks (how many,
 * how wide), and how hard the view is shaken.
 */
export const EARTHQUAKE = {
  reach: HEX * 2.75,
  first: { ripples: 4, life: 0.55, apart: 0.22, cracks: 7, width: 0.08, shake: 0.05 },
  heave: { ripples: 4, life: 0.6, apart: 0.3, cracks: 11, width: 0.24, shake: 0.3 },
};

/**
 * A Guardian's Earthquake, the turn it is used: it heaves both fists up overhead and drives them into the ground
 * (figures.ts POUND). From under its fists thin cracks run out over the ground all round to two hexes off, small
 * ripples of dust follow one another out across it, little puffs of dust pop up here and there and pebbles hop, and
 * the view trembles a little. Each hero is jolted as the first ripple reaches them, and the blow on them is told then.
 * The cracks fade as the map's cracked ground (TacticsLayer) takes over, to heave on its next turn (`again`).
 */
function earthquake(stage: MoveStage, { figure, hitAt, crit, onImpact, echo, alone }: FigureCtx) {
  const feet = figure.root.getWorldPosition(new THREE.Vector3());
  const ground = feet.clone().setY(feet.y + 0.06);
  const { reach } = EARTHQUAKE;
  const f = EARTHQUAKE.first;
  const lands = echo ? 0 : Math.max(0, figure.strike("pound"));
  if (!echo) stage.later(() => {
    stage.spawnFx("burst", crit ? CRIT_GLINT : PARCHMENT, false, { from: offset(ground, 0, 0.2, 0), to: offset(ground, 0, 0.2, 0), life: 0.22, size: [0.8, 2.2], spin: 0.5, fade: true });
    for (const side of [-1, 1]) stage.spawnFx("dust", DUST, side > 0, { from: ground, to: offset(ground, side * 0.7, 0.3, 0), life: 0.45, size: [0.7, 1.4], spin: 0, fade: true });
    stage.lay(groundCracks(ground, { count: f.cracks, reach, width: f.width, step: 0.2, wander: 0.5, fork: 0.1, grow: 0.5, hold: 1.1, fade: 0.6 }));
    stage.shake?.(f.shake, 1.0);
    // Small tremors: thin ripples of dust, one after another.
    for (let n = 0; n < f.ripples; n++) stage.later(() => stage.wave({ at: ground, radius: reach * (1 - n * 0.05), life: f.life, color: n === 0 && crit ? CRIT_GLINT : DUST, width: 0.05 }), n * f.apart);
    // The ground stirring all over: little puffs of dust, and pebbles hopping.
    for (let k = 0; k < 16; k++) {
      stage.later(() => {
        const at = spotWithin(ground, reach, 0.04);
        stage.spawnFx("dust", DUST, Math.random() < 0.5, { from: at, to: offset(at, (Math.random() - 0.5) * 0.3, 0.25, 0), life: 0.4, size: [0.3, 0.75], spin: 0, fade: true });
        stage.spawnFx("fleck", ROCK_PALE, Math.random() < 0.5, { from: at, to: offset(at, (Math.random() - 0.5) * 0.25, 0.02, (Math.random() - 0.5) * 0.25), life: 0.3, size: [0.28, 0.22], spin: 0, fade: false, arc: 0.25 });
      }, 0.05 + Math.random() * 1.0);
    }
  }, lands);
  if (alone) return stage.later(onImpact, lands);
  const far = Math.hypot(hitAt.x - feet.x, hitAt.z - feet.z);
  stage.later(() => {
    const at = hitAt.clone().setY(feet.y + 0.12);
    for (const side of [-1, 1]) stage.spawnFx("dust", crit ? CRIT_GLINT : DUST, side > 0, { from: at, to: offset(at, side * 0.5, 0.3, 0), life: 0.4, size: [0.5, 1.1], spin: 0, fade: true });
    stage.jolt();
    onImpact();
  }, lands + waveReaches(far, reach, f.life));
}

/**
 * A Guardian's Earthquake on its next turn, as the cracked ground heaves: no blow is struck for it (the Guardian does
 * nothing), the ground itself goes, all of it, from the middle of the cracked ground (`ground`), wherever it is now. The view is shaken hard; wide cracks tear out across the ground all round, a bright flash and a
 * heavy wave burst out from its fists with broad rolling ones of dust behind, and all over the cracked ground dust
 * bursts up in columns and chunks of rock are thrown into the air, the ground rumbling on in further ripples and a
 * second jolt of the view. Each hero is jolted as the first wave reaches them, and the blow on them is told then.
 */
function earthquakeHeave(stage: MoveStage, { figure, hitAt, crit, onImpact, echo, alone, ground: from }: FigureCtx) {
  // Out of the cracked ground itself: no blow struck for it, the Guardian does nothing.
  const feet = from?.clone() ?? figure.root.getWorldPosition(new THREE.Vector3());
  const ground = feet.clone().setY(feet.y + 0.06);
  const { reach } = EARTHQUAKE;
  const h = EARTHQUAKE.heave;
  const lands = 0;
  if (!echo) stage.later(() => {
    stage.shake?.(h.shake, 1.4);
    stage.later(() => stage.shake?.(h.shake * 0.6, 0.9), 0.55);
    stage.spawnFx("burst", crit ? CRIT_GLINT : WARM_WHITE, false, { from: offset(ground, 0, 0.3, 0), to: offset(ground, 0, 0.3, 0), life: 0.28, size: [1.3, 3.8], spin: 0.6, fade: true });
    stage.lay(groundCracks(ground, { count: h.cracks, reach: reach * 1.05, width: h.width, step: 0.28, wander: 0.4, fork: 0.2, start: 0.15, grow: 0.22, hold: 1.0, fade: 0.7 }));
    stage.wave({ at: ground, radius: reach * 1.1, life: 0.5, color: crit ? CRIT_GLINT : PARCHMENT, width: 0.1 });
    // Broad rolling waves of dust behind it: the ground rumbling on.
    for (let n = 0; n < h.ripples; n++) stage.later(() => stage.wave({ at: ground, radius: reach * (1.05 - n * 0.06), life: h.life, color: DUST, width: 0.3 - n * 0.04 }), 0.06 + n * h.apart);
    // Dust bursting up in columns all over it, and chunks of rock thrown up.
    for (let k = 0; k < 14; k++) {
      stage.later(() => {
        const at = spotWithin(ground, reach, 0.05);
        stage.spawnFx("dust", DUST, Math.random() < 0.5, { from: at, to: offset(at, (Math.random() - 0.5) * 0.4, 0.9 + Math.random() * 0.5, 0), life: 0.6, size: [0.7, 1.9], spin: 0, fade: true });
        for (let r = 0; r < 2; r++) {
          const big = 0.3 + Math.random() * 0.3;
          stage.spawnFx("rock", r ? ROCK : ROCK_PALE, Math.random() < 0.5, { from: at, to: offset(at, (Math.random() - 0.5) * 0.9, 0.05, (Math.random() - 0.5) * 0.9), life: 0.45 + Math.random() * 0.2, size: [big, big * 0.8], spin: (Math.random() - 0.5) * 14, fade: false, arc: 0.7 + Math.random() * 0.6 });
        }
      }, Math.random() * 0.7);
    }
    // Clouds of dust rolling out after the first wave, all round, and a slower one hanging over its feet.
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + Math.random() * 0.25;
      const far = reach * (0.55 + Math.random() * 0.3);
      stage.spawnFx("dust", DUST, Math.cos(a) < 0, { from: offset(ground, Math.cos(a) * 0.5, 0.15, Math.sin(a) * 0.5), to: offset(ground, Math.cos(a) * far, 0.3 + Math.random() * 0.3, Math.sin(a) * far), life: 0.8 + Math.random() * 0.25, size: [0.9, 2.4], spin: 0, fade: true });
    }
    stage.later(() => {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + Math.random() * 0.5;
        const from = offset(ground, Math.cos(a) * 0.6, 0.1, Math.sin(a) * 0.6);
        stage.spawnFx("dust", DUST, Math.cos(a) < 0, { from, to: offset(from, Math.cos(a) * 0.4, 0.9, Math.sin(a) * 0.4), life: 1.1, size: [1.4, 2.8], spin: 0, fade: true });
      }
    }, 0.12);
  }, lands);
  if (alone) return stage.later(onImpact, lands);
  const far = Math.hypot(hitAt.x - feet.x, hitAt.z - feet.z);
  stage.later(() => {
    const at = hitAt.clone().setY(feet.y + 0.12);
    for (const side of [-1, 1]) stage.spawnFx("dust", crit ? CRIT_GLINT : DUST, side > 0, { from: at, to: offset(at, side * 0.7, 0.5, 0), life: 0.5, size: [0.8, 1.6], spin: 0, fade: true });
    stage.jolt();
    stage.later(() => stage.jolt(), 0.08);
    onImpact();
  }, lands + waveReaches(far, reach * 1.1, 0.5));
}

/** A Slowing Field going up: how far it reaches from the middle of a Guardian (two hexes past its own), and its slow rings. */
export const SLOWING_FIELD = { reach: HEX * 2.75, rings: 3, life: 1.3, apart: 0.32 };

/** How bright a Guardian's eyes and the gem in its chest flare as it channels a Slowing Field (Figure.setGlow): built up to `held`, flashed to `flash` as it lets go, and back to its own over `fade` seconds. */
export const CHANNEL_GLOW = { held: 2.2, flash: 3.4, fade: 0.9, pulse: 0.22, rays: 6, rayEvery: 0.14 };

/**
 * A Guardian's Slowing Field: it opens its arms out wide, chest thrown out and head lifted, and holds there, trembling,
 * as it draws the field up through itself (figures.ts CHANNEL). Its eyes and the gem in its chest burn brighter and
 * brighter, pulsing quicker as they go (Figure.setGlow); off the gem alone, a halo pulsing out bigger and bigger, little
 * rays of light shooting out every way and flickers of cyan, and motes drawn in to it from all round. As it lets go,
 * the glow flashes white-bright and the field goes out from it: a flash and long rays at its chest, three slow
 * cyan rings rolling out over the ground one after another to the edge of its reach, and the air in it thick with motes
 * drifting lazily up; its glow settles back as they go. (What stays round it while it lasts is the map's: ZoneView,
 * SpellFx.aura.)
 */
function slowingField(stage: MoveStage, { figure, crit, onImpact, alone, hitAt }: FigureCtx) {
  const feet = figure.root.getWorldPosition(new THREE.Vector3());
  const ground = feet.clone().setY(feet.y + 0.07);
  const { reach, rings, life, apart } = SLOWING_FIELD;
  const color = crit ? CRIT_GLINT : GUARDIAN_GLOW;
  // Where the gem in its chest is, as it moves (Figure.glowAt); for a figure without one, well up its body. (Its eyes
  // only glow and pulse with the rest of its light: nothing comes off them.)
  const box = new THREE.Box3().setFromObject(figure.root);
  const tall = Math.max(0.5, box.max.y - box.min.y);
  const chest = () => figure.glowAt("gem") ?? figure.root.getWorldPosition(new THREE.Vector3()).setY(box.min.y + tall * 0.58);
  const wait = figure.strike("channel") || Math.max(0.35, figure.cast());
  const { held, flash, fade } = CHANNEL_GLOW;
  // The glow building as it draws the field in: eased up to `held` over the channelling.
  for (let s = 0; s <= wait; s += 0.03) {
    const k = s / wait;
    // Pulsing as it builds, quicker and deeper toward the end.
    const beat = 1 + 0.18 * k * Math.sin(s * (10 + 14 * k));
    stage.later(() => figure.setGlow((1 + (held - 1) * k * k * (3 - 2 * k)) * beat), s);
  }
  // Drawn in: motes of light coming in from all round to its chest, and flickers off its gem.
  for (let s = 0; s < wait; s += 0.05) {
    stage.later(() => {
      const to = chest();
      const a = Math.random() * Math.PI * 2;
      const from = offset(to, Math.cos(a) * 2.2, -0.6 + Math.random() * 1.6, Math.sin(a) * 2.2);
      stage.spawnFx("mote", color, Math.cos(a) < 0, { from, to, life: 0.4, size: [0.35, 0.15], spin: 0, fade: true });
      if (Math.random() < 0.6) {
        const at = to;
        stage.spawnFx("spark", color, Math.random() < 0.5, { from: at, to: offset(at, (Math.random() - 0.5) * 0.5, 0.3 + Math.random() * 0.3, (Math.random() - 0.5) * 0.5), life: 0.25, size: [0.35, 0.12], spin: 2, fade: true });
      }
    }, s);
  }
  // Light pouring off its gem: a halo round it, pulsing out bigger and brighter as it builds, and little
  // rays shooting out of them every way, longer as it goes.
  const { pulse, rays, rayEvery } = CHANNEL_GLOW;
  for (let s = 0; s < wait; s += pulse) {
    const k = s / wait;
    stage.later(() => {
      for (const [at, big] of [[chest(), 1]] as const) {
        stage.spawnFx("burst", color, Math.random() < 0.5, { from: at, to: at, life: pulse * 1.6, size: [0.3 * big, (1 + 2.2 * k) * big], spin: 0.2, fade: true });
      }
    }, s);
  }
  for (let s = 0.1; s < wait; s += rayEvery) {
    const k = s / wait;
    stage.later(() => {
      for (const [at, long] of [[chest(), 1]] as const) {
        for (let i = 0; i < rays; i++) {
          const a = (i / rays) * Math.PI * 2 + Math.random() * 0.6;
          const reach = (0.35 + 0.65 * k) * long;
          const to = offset(at, Math.cos(a) * reach, Math.sin(a) * reach, 0.05);
          stage.spawnFx("streak", i % 2 ? FROST_WHITE : color, false, { from: at, to, life: 0.22, size: [0.35 * long, (0.6 + 0.9 * k) * long], turn: a, spin: 0, fade: true });
        }
      }
    }, s);
  }
  stage.later(() => {
    // Let go: a last burst of rays from both, long, and the glow flashes and settles back to its own as the field goes out.
    for (const [at, long] of [[chest(), 1.4]] as const) {
      for (let i = 0; i < rays + 2; i++) {
        const a = (i / (rays + 2)) * Math.PI * 2;
        stage.spawnFx("streak", FROST_WHITE, false, { from: at, to: offset(at, Math.cos(a) * long, Math.sin(a) * long, 0.05), life: 0.3, size: [0.4 * long, 1.6 * long], turn: a, spin: 0, fade: true });
      }
    }
    for (let s = 0; s <= fade; s += 0.03) stage.later(() => figure.setGlow(1 + (flash - 1) * (1 - s / fade) ** 2), s);
    stage.later(() => figure.setGlow(1), fade + 0.05);
    const heart = chest();
    stage.spawnFx("burst", FROST_WHITE, false, { from: heart, to: heart, life: 0.3, size: [0.8, 2.6], spin: 0.3, fade: true });
    stage.spawnFx("burst", color, false, { from: heart, to: heart, life: 0.45, size: [1.2, 3.6], spin: -0.3, fade: true });

    for (let n = 0; n < rings; n++) stage.later(() => stage.wave({ at: ground, radius: reach * (1 - n * 0.04), life, color, width: n ? 0.06 : 0.1 }), n * apart);
    // The air in it thickening: motes drifting slowly up all over it.
    for (let k = 0; k < 18; k++) {
      stage.later(() => {
        const at = spotWithin(ground, reach, 0.1);
        stage.spawnFx("mote", color, Math.random() < 0.5, { from: at, to: offset(at, (Math.random() - 0.5) * 0.2, 0.6 + Math.random() * 0.4, 0), life: 1.1, size: [0.3, 0.2], spin: 0, fade: true });
      }, 0.1 + Math.random() * 0.9);
    }
    if (alone) onImpact();
  }, wait);
  if (alone) return;
  // In the lab, nobody is reached: told as the field goes out to where the target stands.
  const far = Math.hypot(hitAt.x - feet.x, hitAt.z - feet.z);
  stage.later(onImpact, wait + waveReaches(far, reach, life));
}

export const moves: Record<string, FigureMove> = {
  slowing_field: { who: "guardian", blurb: "Opens its arms out wide, chest out and head lifted, and holds there trembling as its eyes and chest gem burn brighter and pulse, a halo pulsing bigger round the gem and little rays of light shooting off it, and motes of cyan light are drawn in to it; then lets go: a last burst of long rays, the glow flashes, three slow cyan rings roll out over the ground two hexes past it, and motes drift lazily up all over the field.", perform: slowingField },
  stone_fist: { who: "guardian", blurb: "Heaves its fist up overhead and brings it straight down: a pale stone flash and a cyan glint, a pulse at the target's feet, shock lines and chips of stone driven on past them, and the view jolted.", perform: stoneFist },
  earthquake: {
    who: "guardian",
    blurb: "Heaves both fists overhead and drives them into the ground: thin cracks run out over the ground two hexes all round, small ripples of dust follow each other out, little puffs of dust and hopping pebbles all over, and the view trembles.",
    perform: earthquake,
    again: { blurb: "Its next turn, as the cracked ground heaves on its own, out of the middle of it (the Guardian does nothing): the view shakes hard, wide cracks tear out all round, a bright flash and a heavy wave with rolling dust behind, columns of dust and chunks of rock thrown up all over it, and a second jolt.", perform: earthquakeHeave },
  },
};
