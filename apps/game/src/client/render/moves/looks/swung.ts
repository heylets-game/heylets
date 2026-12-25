// Blows by hand: the usual swing, and what one leaves as it lands besides its slash. Each is played once for each it
// strikes (MoveDef `each`), over the swing itself (gesture "blow"), which the renderer draws in the ability's colour.

import * as THREE from "three";
import { defineMove, type MoveCtx, type MoveTarget } from "../types";

const swings = (leaves: (ctx: MoveCtx, t: MoveTarget) => void = () => {}) => defineMove({ each: true, gesture: "blow", strikes: "manual", play: (ctx) => leaves(ctx, ctx.targets[0]!) });

/** The swing, and no more. */
export const swing = swings();
/** A shield gone up round the one who struck, hit or miss. */
export const shielded = swings((ctx) => ctx.fx.ward(ctx.hexPoint(ctx.caster.hex, 0.3), ctx.color));
/** Steel sparks off the target. */
export const sparks = swings((ctx, t) => t.through && ctx.fx.sparks(t.shotAt));
/** Flames on the target: it is set alight. */
export const brand = swings((ctx, t) => t.through && ctx.fx.brand(ctx.hexPoint(t.hex)));
/** Gold lifted off the target into the striker's hand. */
export const coins = swings((ctx, t) => t.through && ctx.fx.coins(t.shotAt, () => ctx.renderer.unitHead(ctx.caster.id)?.add(new THREE.Vector3(0, -0.6, 0)) ?? null));
/** Two cuts crossed. */
export const cross = swings((ctx, t) => t.through && ctx.fx.cross(t.shotAt, ctx.color));
/** A thud of dust at the target's feet. */
export const thud = swings((ctx, t) => t.through && ctx.fx.slam(t.shotAt, ctx.color));
/** A "!" over the target: it is goaded into coming at them. */
export const goad = swings((ctx, t) => {
  const head = t.through && ctx.renderer.unitHead(t.id);
  if (head) ctx.fx.exclaim(head, ctx.color);
});
