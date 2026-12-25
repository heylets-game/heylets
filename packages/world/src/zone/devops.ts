// The dev toolbox's orders to a map (DevOp), read out of a client's message. An entry for each: one with none does not
// compile. What each does is `dev` in zone.ts, which does not compile with one left out either. Only a development
// deployment lets any of them through (actions.ts zoneActionFrom).

import { hexIn, isHex, isNumber, isText, messageOf, type Message } from "./message";
import { SURFACE_INFO } from "./surfaces";
import type { DevOp, SurfaceKind } from "./types";

/** What an order asks, besides which it is; null if the message does not say it. */
type Read = { readonly [K in DevOp["op"]]: (m: Message) => Omit<Extract<DevOp, { op: K }>, "op"> | null };

/** One with nothing to say but its name. */
const plain = () => ({});
/** One that is switched on or off. */
const on = (m: Message) => ({ on: !!m.on });
const off = (m: Message) => ({ off: !!m.off });

const isSurface = (v: unknown): v is SurfaceKind => isText(v) && Object.hasOwn(SURFACE_INFO, v);
const within = (n: number, least: number, most: number) => Math.max(least, Math.min(most, n));

const READ: Read = {
  spawn: (m) => (Array.isArray(m.kinds) && isHex(m.at) ? { kinds: m.kinds.filter(isText).slice(0, 6), at: hexIn(m.at)!, ...(isNumber(m.tier) ? { tier: m.tier } : {}) } : null),
  set_tier: (m) => (isText(m.unit) && isNumber(m.tier) ? { unit: m.unit, tier: m.tier } : null),
  hero_levels: (m) => (isNumber(m.level) ? { level: m.level } : null),
  paint: (m) => (Array.isArray(m.hexes) && (m.kind === null || isSurface(m.kind)) ? { kind: m.kind, hexes: m.hexes.filter(isHex).slice(0, 60).map((p) => hexIn(p)!) } : null),
  standin: (m) => (isText(m.classId) ? { classId: m.classId } : null),
  heal: plain,
  end_fight: plain,
  start_fight: plain,
  ai: off,
  sandbox: on,
  strike: (m) => (isText(m.unit) && isText(m.ability) ? { unit: m.unit, ability: m.ability, ...(isText(m.target) ? { target: m.target } : {}), ...(isHex(m.at) ? { at: hexIn(m.at)! } : {}), ...(m.anywhere ? { anywhere: true } : {}) } : null),
  place: (m) => (isText(m.unit) && isHex(m.at) ? { unit: m.unit, at: hexIn(m.at)! } : null),
  set_turn: (m) => (isText(m.unit) ? { unit: m.unit } : null),
  next_turn: (m) => (m.round ? { round: true } : {}),
  undying: on,
  calm_sea: on,
  through: plain,
  trouble: (m) => (isText(m.lead) ? { lead: m.lead } : null),
  leak: plain,
  stock: (m) => ({ wood: Number(m.wood) || 9 }),
  adrift: (m) => (isText(m.kind) && isNumber(m.x) && isNumber(m.y) ? { kind: m.kind as Extract<DevOp, { op: "adrift" }>["kind"], x: within(m.x, -12, 12), y: within(m.y, -12, 16) } : null),
  timer: off,
  heroes_idle: on,
  clear_enemies: plain,
  clear_surfaces: plain,
  kit: (m) =>
    isText(m.unit) && isText(m.classId) && isText(m.weapon) && Array.isArray(m.abilities)
      ? { unit: m.unit, classId: m.classId, weapon: m.weapon, level: Number(m.level) || 1, abilities: m.abilities.filter(isText).slice(0, 20) }
      : null,
};

/** An order out of a client's message, or null if it is not one. */
export function devOpFrom(raw: unknown): DevOp | null {
  const m = messageOf(raw);
  if (!isText(m.op) || !Object.hasOwn(READ, m.op)) return null;
  const op = m.op as DevOp["op"];
  const asked = READ[op](m);
  return asked && ({ op, ...asked } as DevOp);
}
