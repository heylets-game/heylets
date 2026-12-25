// Shots, spells and blows of sound that fly to each one they are at, and what they do as they get there. Each is played
// once for each it strikes (MoveDef `each`); a miss goes wide of the mark, or on past them into the ground.

import * as THREE from "three";
import type { BarbLook, RicochetLook, SoundKind } from "../../SpellFx";
import { defineMove, type MoveCtx, type MoveDef, type MoveTarget } from "../types";

/** How far wide of the mark a miss flies. */
const WIDE = new THREE.Vector3(0.7, 0.5, 0.5);

const hits = (t: MoveTarget) => t.outcome !== "missed" && t.outcome !== "saved";
/** Where something flying at them ends: on them, or wide of them. */
const endOf = (t: MoveTarget) => (hits(t) ? t.shotAt : t.shotAt.clone().add(WIDE));
/** A point on the ground this far beyond them, on the way it was flying: where what missed them sticks. */
const beyond = (ctx: MoveCtx, t: MoveTarget, by: number) => ctx.hexPoint(t.hex, 0.05).add(t.shotAt.clone().sub(ctx.caster.shotFrom).setY(0).normalize().multiplyScalar(by));

/** A move that flies to each one it is at: `play` sends it off, with the one it is for. */
const flies = (play: (ctx: MoveCtx, t: MoveTarget) => void, more: Partial<MoveDef> = {}): MoveDef => defineMove({ ...more, each: true, strikes: "manual", play: (ctx) => play(ctx, ctx.targets[0]!) });

/** An arrow to each, arcing low. */
export const arrow = flies((ctx, t) => ctx.fx.launch("arrow", ctx.caster.shotFrom, endOf(t), ctx.color, ctx.strikeAll), { things: true, flight: "flat" });

/** A bolt of its colour to each. */
export const bolt = flies((ctx, t) => ctx.fx.launch("bolt", ctx.caster.shotFrom, endOf(t), ctx.color, ctx.strikeAll), { things: true });

/** A crescent blade of wind flying to each. */
export const blade = flies((ctx, t) => ctx.fx.blade(ctx.caster.shotFrom, endOf(t), ctx.color, ctx.strikeAll), { things: true });

/** A blow of sound: crescents racing to each with notes in their wake, landing heavy, ringing like a bell, out of tune or plain. */
export const sound = (kind: SoundKind = "plain") => flies((ctx, t) => ctx.fx.sound(ctx.caster.shotFrom, endOf(t), ctx.color, kind, ctx.strikeAll), { things: true });

/** A bolt of seawater, bursting on them and spraying whoever stands beside them. */
export const drench = flies((ctx, t) => {
  const end = endOf(t);
  const beside = ctx.around(t.hex, 1).filter((u) => u.side === t.side && u.id !== t.id).map((u) => ctx.hexPoint(u.hex, 0.6));
  ctx.fx.launch("bolt", ctx.caster.shotFrom, end, ctx.color, () => {
    ctx.strikeAll();
    if (hits(t)) ctx.fx.drench(end, ctx.color, t.through ? beside : []);
  });
});

/**
 * Fired from a gun on a line. On a hit the line is reeled home, or (`hauls`) goes taut and hauls them in; a miss stands
 * in the ground beyond them.
 */
export const harpoon = (o: { hauls?: boolean } = {}) =>
  flies(
    (ctx, t) => {
      const muzzle = () => ctx.renderer.unitHead(ctx.caster.id)?.add(new THREE.Vector3(0, -0.6, 0)) ?? null;
      const caught = () => ctx.renderer.unitFeet(t.id)?.add(new THREE.Vector3(0, 0.6, 0)) ?? null;
      ctx.fx.harpoon(ctx.caster.shotFrom, hits(t) ? t.shotAt : beyond(ctx, t, 1.1), muzzle, !hits(t) ? "stuck" : o.hauls && t.through ? "haul" : "reel", ctx.strikeAll, caught);
    },
    { flight: "flat" },
  );

/** A gaff hook thrown on a line from the hand, and yanked back home along it. */
export const hook = flies(
  (ctx, t) => {
    const hand = () => ctx.renderer.unitHead(ctx.caster.id)?.add(new THREE.Vector3(0, -0.7, 0)) ?? null;
    ctx.fx.hook(ctx.caster.shotFrom, hits(t) ? t.shotAt : beyond(ctx, t, 0.6), hand, ctx.strikeAll);
  },
  { gesture: "throw", flight: "flat" },
);

/**
 * A pike hurled at them: on a hit, a rope stays strung from the thrower's hand to them as they are hauled in. A miss flies
 * past them and sticks in the ground beyond.
 */
export const pike = flies(
  (ctx, t) => {
    // The thrower's end at their hand; the caught end low on whoever it struck, from their feet, so it goes down with them
    // if they are knocked flat (their head's height does not, while they fall).
    const hand = () => ctx.renderer.unitHead(ctx.caster.id)?.add(new THREE.Vector3(0, -0.7, 0)) ?? null;
    const caught = () => ctx.renderer.unitFeet(t.id)?.add(new THREE.Vector3(0, 0.45, 0)) ?? null;
    ctx.fx.pike(ctx.caster.shotFrom, hits(t) ? t.shotAt : beyond(ctx, t, 1.1), ctx.strikeAll, t.through ? { hand, caught } : undefined, !hits(t));
  },
  { gesture: "throw", flight: "flat" },
);

/** A bolt that brings something with it: `then` is what it leaves on them as it lands. */
const curse = (then: (ctx: MoveCtx, t: MoveTarget) => void) =>
  flies((ctx, t) =>
    ctx.fx.launch("bolt", ctx.caster.shotFrom, endOf(t), ctx.color, () => {
      ctx.strikeAll();
      then(ctx, t);
    }),
  );

/** A bolt to each, and their life pulled back along an arc into the caster. */
export const drain = curse((ctx, t) => hits(t) && ctx.fx.siphon(endOf(t), ctx.caster.shotFrom, ctx.color));
/** A bolt to each, and a curse's spiral flaring on the ground under them if it took. */
export const sigil = curse((ctx, t) => t.through && ctx.fx.sigil(ctx.hexPoint(t.hex), ctx.color));
/** A bolt to each, and bubbles and a spiral of water winding up round them if it took. */
export const drown = curse((ctx, t) => t.through && ctx.fx.drown(ctx.hexPoint(t.hex), ctx.color));

/** A flask thrown at each, breaking on the ground under them. */
export const flask = flies((ctx, t) => {
  const ground = ctx.hexPoint(t.hex, 0.05);
  ctx.fx.launch("flask", ctx.caster.shotFrom, hits(t) ? ground : ground.add(new THREE.Vector3(0.7, 0, 0.5)), ctx.color, ctx.strikeAll);
});

/** A weight of black water dropped on each. */
export const sink = flies((ctx, t) => ctx.fx.sink(hits(t) ? t.shotAt : endOf(t).setY(endOf(t).y - 0.3), ctx.color, ctx.strikeAll));

/** Lightning out of the sky onto each (wide of them on a miss), arcing on from the last. */
export const lightning = flies(
  (ctx, t) => {
    const ground = t.thing ? t.shotAt : ctx.hexPoint(t.hex, 0.05);
    ctx.fx.strike(hits(t) ? ground : ground.add(new THREE.Vector3(0.6, 0, 0.5)), ctx.color);
    ctx.fx.spark([ctx.leaptFrom ?? ctx.caster.shotFrom, t.shotAt], ctx.color);
    ctx.strikeAll();
  },
  { leaps: true, things: true },
);

/** Lightning from the caster to the first, and on from each to the next (past them on a miss): none of it from the sky. */
export const chain = flies(
  (ctx, t) => {
    ctx.fx.spark([ctx.leaptFrom ?? ctx.caster.shotFrom, hits(t) ? t.shotAt : t.shotAt.clone().add(new THREE.Vector3(0.6, 0, 0.5))], ctx.color);
    if (hits(t) && !t.thing) ctx.fx.ring(ctx.hexPoint(t.hex, 0.05), 1.2, ctx.color, 0.3);
    ctx.strikeAll();
  },
  { leaps: true, things: true },
);

/** Barbs bursting out of someone's armor into whoever struck them (Barnacle Mail's Thorns): nobody swings. */
export const barbs = (look: BarbLook) => flies((ctx, t) => ctx.fx.barbs(ctx.caster.shotFrom, t.shotAt, look, ctx.strikeAll), { gesture: "none", unframed: true });

/** A blow turned aside (Deflect): a glinting spark bouncing off the one it glanced off onto the one it lands on. */
export const ricochet = (look: RicochetLook) => flies((ctx, t) => ctx.fx.ricochet(ctx.caster.shotFrom, t.shotAt, look, ctx.strikeAll), { gesture: "none" });
