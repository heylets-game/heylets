// The moves of the Witch, the Hag and the Sea Imp.

import type { FigureCtx, MoveStage, FigureMove } from "../../figureStage";
import { CRIT_GLINT, CURSE_PALE, CURSE_TEAL, castingHand, offset, upFigure } from "../../fx/enemyPieces";

const HEX_GREEN = "#9bbf3a";
const HEX_VIOLET = "#8a4fc7";
const HEX_DARK = "#3c2a4d";
const HEX_PALE = "#d9f08a";

/** A Weakening Hex: how long its bolt is in the air, how many strokes its sigil has, and how long the strength runs out of them after. */
export const WEAKENING_HEX = { flight: 0.38, points: 6, drain: 0.9 };

/**
 * A Hedge Witch's Weakening Hex: sickly green and violet motes curl in round its casting hand as the staff swings round
 * (the cast), then a spinning bolt of the hex goes straight at the target, dark motes falling off it. Where it lands a
 * sigil is drawn round them, six green strokes about a violet flash, pulled in tight; then the strength runs out of
 * them: pale motes sink off them to the ground, a dark ring closes in at their feet and a violet one goes out after it.
 * The blow is told as it lands.
 */
function weakeningHex(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const wait = Math.max(0, figure.cast());
  // Winding up: motes curling in to the hand from all round, green and violet by turns.
  for (let s = 0; s < wait; s += 0.05) {
    stage.later(() => {
      const at = castingHand(figure);
      const a = Math.random() * Math.PI * 2;
      const from = offset(at, Math.cos(a) * 0.5, (Math.random() - 0.5) * 0.4, Math.sin(a) * 0.5);
      stage.spawnFx("mote", Math.random() < 0.5 ? HEX_GREEN : HEX_VIOLET, Math.cos(a) < 0, { from, to: at, life: 0.3, size: [0.35, 0.15], spin: 2, fade: true });
    }, s);
  }
  stage.later(() => {
    const from = castingHand(figure);
    const { flight, points, drain } = WEAKENING_HEX;
    stage.spawnFx("burst", HEX_VIOLET, false, { from, to: from, life: 0.14, size: [0.3, 0.9], spin: 0.5, fade: true });
    const land = () => {
      const feet = hitAt.clone().setY(hitAt.y - 0.45);
      const floor = feet.clone().setY(feet.y + 0.05);
      stage.spawnFx("burst", crit ? CRIT_GLINT : HEX_VIOLET, false, { from: hitAt, to: hitAt, life: 0.24, size: [0.8, 2.2], spin: 0.7, fade: true });
      stage.spawnFx("burst", HEX_DARK, true, { from: hitAt, to: hitAt, life: 0.34, size: [0.6, 1.6], spin: -0.5, fade: true });
      // The sigil: strokes laid round them, each across the way to the middle, drawn in tight as they fade.
      for (let i = 0; i < points; i++) {
        const a = (i / points) * Math.PI * 2;
        const out = offset(hitAt, Math.cos(a) * 0.75, Math.sin(a) * 0.55, 0);
        const into = offset(hitAt, Math.cos(a) * 0.3, Math.sin(a) * 0.22, 0);
        stage.spawnFx("streak", crit ? CRIT_GLINT : HEX_GREEN, Math.cos(a) < 0, { from: out, to: into, life: 0.4, size: [0.8, 0.4], turn: a + Math.PI / 2, spin: 0.6, fade: true });
      }
      stage.wave({ at: floor, radius: 1.3, life: 0.4, color: HEX_GREEN, width: 0.18 });
      // The strength running out of them: pale motes sinking off them to the ground.
      for (let s = 0.12; s < drain; s += 0.06) {
        stage.later(() => {
          const a = Math.random() * Math.PI * 2;
          const at = offset(hitAt, Math.cos(a) * 0.35, 0.2 + Math.random() * 0.3, Math.sin(a) * 0.2);
          stage.spawnFx("mote", Math.random() < 0.6 ? HEX_PALE : HEX_GREEN, Math.cos(a) < 0, { from: at, to: offset(feet, Math.cos(a) * 0.25, 0.05, Math.sin(a) * 0.15), life: 0.5, size: [0.32, 0.12], spin: 0, fade: true });
        }, s);
      }
      // A dark ring closing in at their feet, a violet one out after it.
      stage.later(() => stage.wave({ at: floor, radius: 1.1, life: 0.55, color: HEX_DARK, width: 0.4 }), 0.15);
      stage.later(() => stage.wave({ at: floor, radius: 1.5, life: 0.6, color: HEX_VIOLET, width: 0.12 }), 0.4);
      stage.jolt();
      onImpact();
    };
    stage.spawnFx("bolt", crit ? CRIT_GLINT : HEX_GREEN, dir < 0, { from, to: hitAt, life: flight, size: [1.1, 1.3], spin: dir * 9, fade: false, onEnd: land });
    // Dark motes dropping off it as it goes.
    for (let s = 0.03; s < flight; s += 0.04) {
      stage.later(() => {
        const at = from.clone().lerp(hitAt, s / flight);
        stage.spawnFx("mote", HEX_DARK, Math.random() < 0.5, { from: at, to: offset(at, (Math.random() - 0.5) * 0.2, -0.35, 0), life: 0.35, size: [0.3, 0.15], spin: 0, fade: true });
      }, s);
    }
  }, wait);
}

const HAG_GREEN = "#7fc24a";
const HAG_VIOLET = "#7a4fb0";
const HAG_DARK = "#2e1f3d";
const HAG_PALE = "#d8f0a0";

/** A Withering Curse: how long its wisp is on the way, how many rings close in on their guard, and how long the sag takes. */
export const WITHERING_CURSE = { flight: 0.5, rings: 3, sag: 0.8 };

/**
 * A Hag's Withering Curse: it points its crooked staff and mutters, green and violet motes drawn in to the staff's tip
 * (the cast). A twisting wisp of the curse drifts off to the target, two trails of it winding round each other as it
 * goes, and wraps round them where it lands: a sigil of curse-strokes drawn round their middle and sinking down their
 * body toward the ground, rings of green and violet closing in on them one after another at their feet, as their guard
 * sags. The blow is told as the wisp wraps them.
 */
function witheringCurse(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const wait = Math.max(0, figure.cast());
  const glint = crit ? CRIT_GLINT : HAG_GREEN;
  for (let s = 0; s < wait; s += 0.05) {
    stage.later(() => {
      const at = castingHand(figure);
      const a = Math.random() * Math.PI * 2;
      const from = offset(at, Math.cos(a) * 0.5, (Math.random() - 0.5) * 0.4, Math.sin(a) * 0.5);
      stage.spawnFx("mote", Math.random() < 0.5 ? HAG_GREEN : HAG_VIOLET, Math.cos(a) < 0, { from, to: at, life: 0.3, size: [0.34, 0.14], spin: 2, fade: true });
    }, s);
  }
  stage.later(() => {
    const from = castingHand(figure);
    const { flight, rings, sag } = WITHERING_CURSE;
    stage.spawnFx("burst", HAG_VIOLET, false, { from, to: from, life: 0.14, size: [0.3, 0.9], spin: 0.5, fade: true });
    const land = () => {
      const feet = hitAt.clone().setY(hitAt.y - 0.45);
      const floor = feet.clone().setY(feet.y + 0.05);
      stage.spawnFx("burst", glint, false, { from: hitAt, to: hitAt, life: 0.26, size: [0.8, 2.2], spin: 0.7, fade: true });
      stage.spawnFx("burst", HAG_DARK, true, { from: hitAt, to: hitAt, life: 0.36, size: [0.6, 1.7], spin: -0.5, fade: true });
      // The sigil of the curse: strokes drawn round their middle, then sinking down their body as their guard sags.
      const strokes = 6;
      for (let i = 0; i < strokes; i++) {
        const a = (i / strokes) * Math.PI * 2;
        const at = offset(hitAt, Math.cos(a) * 0.6, 0.35 + Math.sin(a) * 0.3, 0);
        stage.spawnFx("streak", i % 2 ? HAG_VIOLET : glint, Math.cos(a) < 0, { from: at, to: offset(at, Math.cos(a) * -0.1, -0.7 - Math.random() * 0.2, 0), life: sag, size: [0.8, 0.45], turn: a + Math.PI / 2, spin: 0.4, fade: true });
      }
      // Rings of the curse closing in on them, one after another, green and violet by turns.
      for (let r = 0; r < rings; r++) {
        stage.later(() => stage.wave({ at: floor, radius: 1.5 - r * 0.25, life: 0.5, color: r % 2 ? HAG_VIOLET : HAG_GREEN, width: 0.16 }), r * 0.16);
      }
      // Their guard sinking: pale motes dropping off them to the ground.
      for (let s = 0.1; s < sag; s += 0.07) {
        stage.later(() => {
          const a = Math.random() * Math.PI * 2;
          const at = offset(hitAt, Math.cos(a) * 0.4, 0.3 + Math.random() * 0.3, Math.sin(a) * 0.2);
          stage.spawnFx("mote", Math.random() < 0.6 ? HAG_PALE : HAG_VIOLET, Math.cos(a) < 0, { from: at, to: offset(feet, Math.cos(a) * 0.25, 0.05, Math.sin(a) * 0.15), life: 0.5, size: [0.3, 0.12], spin: 0, fade: true });
        }, s);
      }
      stage.jolt();
      onImpact();
    };
    // The wisp: a bolt of the curse with two trails winding round its path, crossing as it goes.
    stage.spawnFx("bolt", glint, dir < 0, { from, to: hitAt, life: flight, size: [0.9, 1.1], spin: dir * 6, fade: false, onEnd: land });
    for (let s = 0.02; s < flight; s += 0.03) {
      stage.later(() => {
        const at = from.clone().lerp(hitAt, s / flight);
        const twist = Math.sin((s / flight) * Math.PI * 4);
        for (const side of [-1, 1]) {
          const here = offset(at, 0, side * twist * 0.28, 0);
          stage.spawnFx("mote", side > 0 ? HAG_VIOLET : HAG_GREEN, side > 0, { from: here, to: offset(here, 0, -0.25, 0), life: 0.32, size: [0.3, 0.12], spin: 0, fade: true });
        }
      }, s);
    }
  }, wait);
}

/** An Evil Eye: how long its gaze takes to gather, how long the beam holds, and how long the eye hangs over the target's head. */
export const EVIL_EYE = { gather: 0.25, beam: 0.18, hang: 1.4 };

/**
 * A Hag's Evil Eye: it fixes the target with a stare, a glow gathering at its eyes. Then a sharp beam lashes from its eye to
 * the target, a line of bright streaks laid along the way with a bolt of light at its head, and strikes them with a
 * flash and rings rolling out at their feet. An eye is left hanging over their head, from their anchors (FigureCtx `head`):
 * a glowing almond of two lids with a bright green pupil and a halo of short rays round it, blinking once and
 * watching them. The blow is told as the beam strikes.
 */
function evilEye(stage: MoveStage, { figure, hitAt, head, dir, crit, onImpact }: FigureCtx) {
  const { gather, beam, hang } = EVIL_EYE;
  const wait = Math.max(gather, figure.cast());
  const glint = crit ? CRIT_GLINT : HAG_GREEN;
  const eyes = () => upFigure(figure, 0.8);
  // The stare: a glow gathering at its eyes, motes drawn in from all round.
  for (let s = 0; s < wait; s += 0.05) {
    stage.later(() => {
      const at = eyes();
      const a = Math.random() * Math.PI * 2;
      stage.spawnFx("mote", Math.random() < 0.6 ? HAG_GREEN : HAG_PALE, Math.cos(a) < 0, { from: offset(at, Math.cos(a) * 0.5, Math.sin(a) * 0.4, 0), to: at, life: 0.25, size: [0.3, 0.12], spin: 2, fade: true });
    }, s);
  }
  stage.later(() => {
    const from = eyes();
    stage.spawnFx("burst", glint, false, { from, to: from, life: 0.16, size: [0.4, 1.2], spin: 0.5, fade: true });
    // The beam: a line of bright streaks laid along the way, pointing along it, and a bolt of light at its head.
    const run = hitAt.clone().sub(from);
    const aim = Math.atan2(-run.x, run.y);
    const pieces = Math.max(4, Math.round(run.length() / 0.45));
    for (let i = 0; i <= pieces; i++) {
      const at = from.clone().lerp(hitAt, i / pieces);
      stage.later(() => stage.spawnFx("streak", i % 2 ? HAG_PALE : glint, dir < 0, { from: at, to: at, life: 0.22, size: [0.9, 0.5], turn: aim, spin: 0, fade: true }), (i / pieces) * beam);
    }
    stage.spawnFx("bolt", glint, dir < 0, {
      from,
      to: hitAt,
      life: beam,
      size: [0.8, 1],
      spin: 0,
      fade: false,
      onEnd: () => {
        stage.spawnFx("burst", glint, false, { from: hitAt, to: hitAt, life: 0.26, size: [0.8, 2.4], spin: 0.7, fade: true });
        stage.spawnFx("burst", HAG_VIOLET, true, { from: hitAt, to: hitAt, life: 0.36, size: [0.6, 1.8], spin: -0.5, fade: true });
        const floor = hitAt.clone().setY(hitAt.y - 0.4);
        stage.wave({ at: floor, radius: 1.2, life: 0.4, color: HAG_GREEN, width: 0.16 });
        stage.later(() => stage.wave({ at: floor, radius: 1.6, life: 0.55, color: HAG_VIOLET, width: 0.1 }), 0.15);
        stage.jolt();
        onImpact();
        // The eye left hanging over their head: two lids, a pupil, a halo of short rays; it blinks once and fades.
        const over = (head ?? offset(hitAt, 0, 0.9, 0)).clone();
        over.setY(over.y + 0.45);
        const lid = (up: 1 | -1) => {
          for (const x of [-0.3, -0.12, 0.12, 0.3]) {
            const rise = Math.sqrt(Math.max(0, 1 - (x / 0.38) ** 2)) * 0.2 * up;
            stage.spawnFx("streak", HAG_GREEN, false, { from: offset(over, x, rise, 0), to: offset(over, x, rise + 0.03, 0), life: hang, size: [0.34, 0.3], turn: Math.PI / 2 + x * -up * 1.4, spin: 0, fade: true });
          }
        };
        lid(1);
        lid(-1);
        stage.spawnFx("burst", HAG_PALE, false, { from: over, to: over, life: hang, size: [0.32, 0.22], spin: 0, fade: true });
        stage.spawnFx("mote", HAG_DARK, false, { from: over, to: over, life: hang, size: [0.16, 0.16], spin: 0, fade: true });
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          stage.spawnFx("streak", HAG_VIOLET, Math.cos(a) < 0, { from: offset(over, Math.cos(a) * 0.5, Math.sin(a) * 0.35, 0), to: offset(over, Math.cos(a) * 0.62, Math.sin(a) * 0.44, 0), life: hang * 0.8, size: [0.28, 0.2], turn: a - Math.PI / 2, spin: 0, fade: true });
        }
        stage.later(() => stage.spawnFx("burst", HAG_GREEN, true, { from: over, to: over, life: 0.2, size: [0.5, 0.9], spin: 0.3, fade: true }), hang * 0.5);
      },
    });
  }, wait);
}

/** A Sea Imp's Claw: a quick swipe of its webbed claw, three thin teal scratches across the target. */
function impClaw(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const color = crit ? CRIT_GLINT : CURSE_TEAL;
  const wait = figure.strike("light");
  // A creature with no swing of its own springs at the target, and the scratches land as it does.
  if (wait <= 0) stage.lunge();
  stage.later(() => {
    for (const k of [-1, 0, 1]) {
      const at = offset(hitAt, 0, k * 0.16, 0);
      stage.spawnFx("slash", k ? color : CURSE_PALE, dir < 0, { from: at, to: at, life: 0.22, size: [1, 1.7], spin: -dir * 0.8, fade: true });
    }
    stage.spawnFx("burst", color, dir < 0, { from: hitAt, to: hitAt, life: 0.2, size: [0.5, 1.2], spin: 0.5, fade: true });
    onImpact();
  }, Math.max(0, wait));
}

const BREW = "#6fdc6a";
const BREW_DEEP = "#2f9e5a";
const BREW_GLOW = "#e9ffb8";
const BREW_STEAM = "#cfe8c8";
/** A Witches' Brew: how long the flask is in the air, how high it goes over the straight line, how far the brew splashes (over a clump of 3 hexes), and how long the mending rises after. */
export const WITCHES_BREW = { flight: 0.6, arc: 1.4, spread: 1.6, rise: 1.3 };

/**
 * A Hedge Witch's Witches' Brew: bubbles rise and pop round its casting hand as it swings round (the cast), and as it
 * points a flask of green brew goes up in a high arc, tumbling, drops and steam falling off it. Where it comes down it
 * breaks in a soft splash of green: a glow and a splash, a pale ring and a deeper one rolling out over the clump of
 * hexes, drops flung out in arcs; then the mending rises off all of it, green and pale gold motes drifting up and wisps of
 * sweet steam, a slow green ring breathing out under them. `hitAt` is over the hex it is thrown at; the heal is told as
 * it lands.
 */
function witchesBrew(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const ground = hitAt.clone().setY(hitAt.y - 0.45);
  const wait = Math.max(0, figure.cast());
  // Brewing: bubbles rising round the hand and popping.
  for (let s = 0; s < wait; s += 0.06) {
    stage.later(() => {
      const at = castingHand(figure);
      const a = Math.random() * Math.PI * 2;
      const from = offset(at, Math.cos(a) * 0.25, -0.15, Math.sin(a) * 0.25);
      stage.spawnFx("mote", Math.random() < 0.5 ? BREW : BREW_GLOW, Math.cos(a) < 0, { from, to: offset(from, 0, 0.45, 0), life: 0.35, size: [0.2, 0.4], spin: 0, fade: true });
    }, s);
  }
  stage.later(() => {
    const from = castingHand(figure);
    const { flight, arc, spread, rise } = WITCHES_BREW;
    const splash = () => {
      const floor = ground.clone().setY(ground.y + 0.05);
      stage.spawnFx("burst", crit ? CRIT_GLINT : BREW_GLOW, false, { from: ground, to: ground, life: 0.22, size: [1, 2.6], spin: 0.4, fade: true });
      stage.spawnFx("splash", BREW, false, { from: ground, to: ground.clone().setY(ground.y + 0.35), life: 0.4, size: [1, 2.4], spin: 0, fade: true });
      stage.wave({ at: floor, radius: spread, life: 0.5, color: BREW_GLOW, width: 0.12 });
      stage.later(() => stage.wave({ at: floor, radius: spread * 0.9, life: 0.6, color: BREW_DEEP, width: 0.3 }), 0.06);
      // Drops of brew flung out every way in arcs.
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + Math.random() * 0.4;
        const far = 0.6 + Math.random() * spread * 0.5;
        stage.spawnFx("fleck", i % 2 ? BREW : BREW_DEEP, Math.cos(a) < 0, { from: ground, to: offset(ground, Math.cos(a) * far, 0, Math.sin(a) * far * 0.6), life: 0.45 + Math.random() * 0.2, size: [0.35, 0.22], spin: 0, fade: true, arc: 0.4 + Math.random() * 0.4 });
      }
      // The mending rising off all of it: motes drifting up, and wisps of steam.
      for (let s = 0.1; s < rise; s += 0.04) {
        stage.later(() => {
          const a = Math.random() * Math.PI * 2;
          const far = Math.sqrt(Math.random()) * spread * 0.85;
          const at = offset(ground, Math.cos(a) * far, 0.05, Math.sin(a) * far * 0.7);
          stage.spawnFx("mote", Math.random() < 0.6 ? BREW : crit ? CRIT_GLINT : BREW_GLOW, Math.cos(a) < 0, { from: at, to: offset(at, (Math.random() - 0.5) * 0.2, 0.8 + Math.random() * 0.6, 0), life: 0.9, size: [0.3, 0.15], spin: 0, fade: true });
          if (Math.random() < 0.25) stage.spawnFx("dust", BREW_STEAM, Math.cos(a) < 0, { from: at, to: offset(at, 0, 0.9, 0), life: 1, size: [0.6, 1.4], spin: 0, fade: true });
        }, s);
      }
      stage.later(() => stage.wave({ at: floor, radius: spread, life: 1.1, color: BREW, width: 0.5 }), 0.35);
      onImpact();
    };
    stage.spawnFx("bolt", crit ? CRIT_GLINT : BREW, dir < 0, { from, to: ground, life: flight, size: [0.9, 1.1], spin: dir * 6, fade: false, arc, onEnd: splash });
    // Drops and steam falling off it on the way, along the same arc (WorldRenderer's fx: up by arc·4k(1−k)).
    for (let s = 0.03; s < flight; s += 0.045) {
      stage.later(() => {
        const k = s / flight;
        const at = from.clone().lerp(ground, k);
        at.y += arc * 4 * k * (1 - k);
        stage.spawnFx("fleck", BREW, Math.random() < 0.5, { from: at, to: offset(at, (Math.random() - 0.5) * 0.3, -0.3, 0), life: 0.3, size: [0.3, 0.18], spin: 0, fade: true });
        if (Math.random() < 0.35) stage.spawnFx("dust", BREW_STEAM, Math.random() < 0.5, { from: at, to: offset(at, 0, 0.2, 0), life: 0.4, size: [0.3, 0.6], spin: 0, fade: true });
      }, s);
    }
  }, wait);
}

export const moves: Record<string, FigureMove> = {
  weakening_hex: { who: "witch", blurb: "Green and violet motes curl in round its hand as it swings its staff round and points, then a spinning bolt of the hex flies straight at the target, dark motes falling off it: a violet flash, a sigil of six green strokes drawn tight round them, the strength sinking out of them in pale motes to the ground, and a dark ring closing in at their feet.", perform: weakeningHex },
  witches_brew: { who: "witch", blurb: "Bubbles rise and pop round its hand as it swings round and points, then a flask of green brew goes up in a high arc, dripping and steaming, and breaks over the 3 hexes where it lands: a soft green glow and a splash, rings rolling out, drops flung every way, then green and pale gold motes and sweet steam rising off all of it as its own are mended.", perform: witchesBrew },
  withering_curse: { who: "hag", blurb: "Points its crooked staff and mutters, green and violet motes drawn in to its tip, then a twisting wisp of curse drifts to the target, two trails winding round each other, and wraps round them: a sigil of green and violet strokes drawn round their middle and sinking down them, rings of the curse closing in at their feet one after another, and pale motes dropping off them as their guard sags.", perform: witheringCurse },
  evil_eye: { who: "hag", blurb: "Fixes the target with a stare, a green glow gathering at its eyes, then a sharp beam of light lashes from its eye to them and strikes with a flash and rings rolling out at their feet; a glowing eye is left hanging over their head, two lids and a bright pupil in a halo of short rays, blinking once and watching them.", perform: evilEye },
  imp_claw: { who: "sea_imp", blurb: "A quick swipe of a webbed claw, leaving three thin teal scratches across the target.", perform: impClaw },
};
