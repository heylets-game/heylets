// Gathers what a move (render/moves) is told about one use of an ability, from what the fight's playback knows:
// who used it, who it reaches and how it fared against each, and the hexes it covers. Used by the playback
// (ZoneView) and by the dev toolbox's Animations panel, so a move sees the same thing in both.

import type { HandOver } from "../render/fx/handOver";
import * as THREE from "three";
import { hexDistance, type HexPos } from "@heylets/core";
import { SUMMONS, spanAt, type ZoneEvent } from "@heylets/world";
import type { WorldAnchors } from "../render/fx/anchors";
import type { MoveInput } from "../render/fx/movePlayer";
import type { Strikes } from "../render/fx/strikes";
import type { MoveGround, MoveOutcome, MoveShove, MoveSummon, MoveTarget } from "../render/moves/types";
import type { WorldRenderer } from "../render/WorldRenderer";

/** How an ability fared against one unit. */
export interface UseResult {
  outcome: MoveOutcome;
  crit: boolean;
  damage: number;
  healed: number;
  /** Whether what follows the blow does too: not for a miss, nor a weak hit (MoveTarget `through`). */
  through?: boolean;
}

/** A unit as far as a move needs to know it. */
export interface MoveUnit {
  id: string;
  name: string;
  side: string;
  pos: HexPos;
}

/**
 * How the ability used at `events[i]` fared against each unit it reached: the hits, misses and heals of its own
 * (by `what`) that follow it, up to the next thing anyone sets out to do. A shove it causes does not end them.
 * One it forced along (a `shoved` event by its user) is reached too, even with no hit or miss of the ability's own to
 * say so: a push that does no harm (Dashed Upon the Rocks) has none, and would else have no target at all.
 * So is the unit it was aimed at (the `used` event's `target`, never its own user): "saved" if its save roll in
 * the run was made (a natural 20 against a sure ability leaves no miss or shove to say so), else "reached".
 */
export function resultsOf(events: readonly ZoneEvent[], i: number, what: string, ends: ReadonlySet<ZoneEvent["t"]>): Map<string, UseResult> {
  const out = new Map<string, UseResult>();
  const used = events[i];
  const saved = new Set<string>();
  const by = used?.t === "used" ? used.id : undefined;
  const note = (id: string, add: Partial<UseResult> & { outcome: MoveOutcome }) => {
    const had = out.get(id);
    // The first thing that happened to them names the outcome; damage and healing add up.
    out.set(id, { outcome: had?.outcome ?? add.outcome, crit: (had?.crit ?? false) || !!add.crit, damage: (had?.damage ?? 0) + (add.damage ?? 0), healed: (had?.healed ?? 0) + (add.healed ?? 0), through: (had?.through ?? false) || !!add.through });
  };
  for (let k = i + 1; k < events.length; k++) {
    const e = events[k];
    if (ends.has(e.t) && e.t !== "shoved") break;
    if (e.t === "hit" && e.what === what) note(e.target, { outcome: e.crit ? "crit" : e.dice?.weak ? "weak" : "hit", crit: !!e.crit, damage: e.amount, through: e.dice?.weak !== "hit" });
    else if (e.t === "miss" && e.what === what) note(e.target, { outcome: e.saved ? "saved" : "missed" });
    else if (e.t === "heal" && e.what === what) note(e.target, { outcome: "healed", healed: e.amount });
    else if (e.t === "shoved" && e.id === by && !out.has(e.target)) note(e.target, { outcome: "hit" });
    else if (e.t === "roll" && e.roll.kind === "save" && e.roll.ok) saved.add(e.roll.id);
  }
  const aimedAt = used?.t === "used" ? used.target : undefined;
  if (aimedAt && aimedAt !== by && !out.has(aimedAt)) note(aimedAt, { outcome: saved.has(aimedAt) ? "saved" : "reached" });
  return out;
}

/** How the ability forced one unit along (a `shoved` event's say of where). */
export interface UseShove {
  from: HexPos;
  to: HexPos | null;
  path?: readonly HexPos[];
  pulled?: boolean;
  flung?: boolean;
}

/**
 * Each unit the ability used at `events[i]` forced along, up to the next thing anyone sets out to do: where it stood
 * (`from`, the first `shoved` event's) and the whole way it went. One push is one `shoved` event, but a blow into a wall after it is another
 * (a bump into a wall after the slide), so they are joined; `to` is the last hex it really reached.
 */
export function shovesFrom(events: readonly ZoneEvent[], i: number, ends: ReadonlySet<ZoneEvent["t"]>): Map<string, UseShove> {
  const out = new Map<string, UseShove>();
  for (let k = i + 1; k < events.length; k++) {
    const e = events[k];
    if (ends.has(e.t) && e.t !== "shoved") break;
    if (e.t !== "shoved") continue;
    const way = e.path ?? (e.to ? [e.to] : []);
    const had = out.get(e.target);
    if (!had) out.set(e.target, { from: e.from, to: e.to, ...(way.length > 0 ? { path: way } : {}), ...(e.pulled ? { pulled: true } : {}), ...(e.flung ? { flung: true } : {}) });
    else out.set(e.target, { ...had, to: e.to ?? had.to, path: [...(had.path ?? []), ...way], ...(e.pulled ? { pulled: true } : {}), ...(e.flung ? { flung: true } : {}) });
  }
  return out;
}

/** A creature the ability called: its unit id, its kind and the hex it came up on (the `summoned` event's). */
export interface UseSummon {
  id: string;
  kind: string;
  at: HexPos;
}

/** The creatures the ability used at `events[i]` by `by` called: the `summoned` events that follow it, up to the next thing anyone sets out to do. */
export function summonsFrom(events: readonly ZoneEvent[], i: number, by: string, ends: ReadonlySet<ZoneEvent["t"]>, kindOf: (id: string, nth: number) => string | undefined): UseSummon[] {
  const out: UseSummon[] = [];
  for (let k = i + 1; k < events.length; k++) {
    const e = events[k];
    if (ends.has(e.t) && e.t !== "shoved") break;
    if (e.t === "summoned" && e.by === by) out.push({ id: e.id, kind: kindOf(e.id, out.length) ?? "", at: e.at });
  }
  return out;
}

/** Where `by` leapt to for the ability used at `events[i]` (a leaping blow's `jumped` event), up to the next thing anyone sets out to do; null if it did not. */
export function leapOf(events: readonly ZoneEvent[], i: number, by: string, ends: ReadonlySet<ZoneEvent["t"]>): HexPos | null {
  for (let k = i + 1; k < events.length; k++) {
    const e = events[k];
    if (ends.has(e.t) && e.t !== "jumped") break;
    if (e.t === "jumped" && e.id === by && e.lunge) return e.to;
  }
  return null;
}

/** What `groundAt` says of these hexes now, kept as it is (the picture moves on; the move plays on what it was when used); other hexes are asked live. */
function frozenGround(groundAt: (hex: HexPos) => MoveGround, hexes: readonly HexPos[]): (hex: HexPos) => MoveGround {
  const kept = new Map(hexes.map((h) => [`${h.q},${h.r}`, groundAt(h)] as const));
  return (hex) => kept.get(`${hex.q},${hex.r}`) ?? groundAt(hex);
}

const sideOf = (u: { side: string }): "hero" | "enemy" => (u.side === "enemy" ? "enemy" : "hero");

/** Everything `prepare` needs, from the units as they stood when the ability was used. */
export function moveInputFor(o: {
  renderer: Pick<WorldRenderer, "unitAnchors" | "unitFeet">;
  /** The ground at the middle of a hex, lifted by `lift` (ZoneView's `point`). */
  point: (hex: HexPos, lift?: number) => THREE.Vector3;
  ability: { id: string; name: string; color: string };
  user: MoveUnit;
  /** Every unit on the map as it stood. */
  units: readonly MoveUnit[];
  /** Everyone who could be standing near (MoveCtx `around`): those up. Left out: `units`. */
  standing?: readonly MoveUnit[];
  results: ReadonlyMap<string, UseResult>;
  covered: readonly HexPos[];
  aimed: HexPos | null;
  /** The unit it was aimed at (the `used` event's `target`): `aimed` then becomes the hex it stood on, and the raw `aimed` is kept as `pointed`. */
  aimedAt?: string;
  picked: readonly HexPos[];
  /** The creatures it called, where they landed (see summonsFrom). */
  summons?: readonly UseSummon[];
  /** How it forced each unit along, by unit id (see shovesFrom). */
  shoves?: ReadonlyMap<string, UseShove>;
  /** The ground on a hex (its tile and what lies on it) now: read for every covered hex as the move is made, so later changes do not reach it. */
  groundAt?: (hex: HexPos) => MoveGround;
  holds: (unitId: string, condition: string) => boolean;
  /** Where the move gives way to what it leaves on the ground (MoveDef `handsOver`); not given where nothing follows it. */
  handOver?: HandOver;
  /** The points of shield a unit has now on the picture on screen. */
  shield?: (unitId: string) => number;
  /** Whether the fight's later events reach the move (false for the dev toolbox). Default true. */
  told?: boolean;
  strikes?: Strikes;
  /** The hex its user leapt to for it (a leaping blow's `jumped` event, see leapOf), if it was one. */
  leapsTo?: HexPos | null;
  /** The lines it draws between those it takes in (MoveCtx `links`). */
  links?: readonly (readonly [HexPos, HexPos])[];
  /** Where a move that leaps from one to the next leaps from (MoveCtx `leaptFrom`). */
  leaptFrom?: THREE.Vector3 | null;
  /** The middle of the ground its first part was used from, for a second part (MoveCtx `again`). */
  again?: THREE.Vector3 | null;
  /** The hexes of what it leaves, as the fight laid it (MoveCtx `laid`). */
  laid?: readonly HexPos[];
}): MoveInput {
  const { renderer, point } = o;
  // Aimed at a unit, it is aimed at where that unit stood, not at the hex under the pointer (often the ground behind a tall figure).
  const aimedUnit = o.aimedAt ? o.units.find((u) => u.id === o.aimedAt && u.id !== o.user.id) : undefined;
  const aimed = aimedUnit ? aimedUnit.pos : o.aimed;
  /** How far up the creature's body its core is, as it stood when the ability was used (its own anchors: a snake's is low, a gull's high): the chest and hand sit there on the hex. Falls back to a person's. */
  const coreLift = (id: string, fallback: number) => {
    const a = renderer.unitAnchors(id);
    return a ? Math.max(0.05, a.core.y - a.feet.y) : fallback;
  };
  /** The unit's anchors in the world now, each call into the same object (null if it is not on the map). */
  const anchorsOf = (id: string) => {
    let held: WorldAnchors | undefined;
    return () => (held = renderer.unitAnchors(id, held) ?? undefined) ?? null;
  };
  const shoveOf = (id: string): MoveShove | null => {
    const s = o.shoves?.get(id);
    if (!s) return null;
    const path = s.path ?? (s.to ? [s.to] : []);
    const fromGround = point(s.from, 0.05);
    const pathGround = path.map((h) => point(h, 0.05));
    const end = pathGround[pathGround.length - 1];
    const dir = end ? end.clone().sub(fromGround).setY(0) : new THREE.Vector3();
    if (dir.lengthSq() > 1e-6) dir.normalize();
    return { from: s.from, to: s.to, path, pulled: !!s.pulled, flung: !!s.flung, fromGround, pathGround, dir };
  };
  const target = (u: MoveUnit, r: UseResult): MoveTarget => ({
    id: u.id,
    name: u.name,
    side: sideOf(u),
    hex: u.pos,
    ground: point(u.pos, 0.05),
    chest: point(u.pos, coreLift(u.id, 0.8)),
    outcome: r.outcome,
    crit: r.crit,
    damage: r.damage,
    healed: r.healed,
    through: !!r.through,
    shotAt: point(u.pos, 0.8),
    shove: shoveOf(u.id),
    follow: () => renderer.unitAnchors(u.id)?.core.clone() ?? null,
    feet: () => renderer.unitFeet(u.id),
    head: () => renderer.unitAnchors(u.id)?.head.clone() ?? null,
    anchors: anchorsOf(u.id),
  });
  const summons: MoveSummon[] = (o.summons ?? []).map((s) => {
    // A big creature fills several hexes about its anchor (SummonDef `size`).
    const hexes = spanAt(s.at, SUMMONS[s.kind]?.size ?? 1);
    return { id: s.id, kind: s.kind, hex: s.at, hexes, ground: hexes.map((h) => point(h, 0.05)) };
  });
  const targets = o.units.filter((u) => o.results.has(u.id)).map((u) => target(u, o.results.get(u.id)!));
  // Kept as they stood: the picture moves on.
  const standing = (o.standing ?? o.units).map((u) => ({ id: u.id, side: sideOf(u), hex: u.pos }));
  return {
    id: o.ability.id,
    name: o.ability.name,
    color: o.ability.color,
    caster: {
      id: o.user.id,
      name: o.user.name,
      hex: o.user.pos,
      side: sideOf(o.user),
      ground: point(o.user.pos, 0.05),
      shotFrom: point(o.user.pos, 0.9),
      hand: point(o.user.pos, coreLift(o.user.id, 0.8) * 1.12),
      feet: () => renderer.unitFeet(o.user.id),
      head: () => renderer.unitAnchors(o.user.id)?.head.clone() ?? null,
      anchors: anchorsOf(o.user.id),
      leapsTo: o.leapsTo ?? null,
    },
    targets,
    whom: aimedUnit ? (targets.find((t) => t.id === aimedUnit.id) ?? target(aimedUnit, { outcome: "reached", crit: false, damage: 0, healed: 0 })) : null,
    around: (hex, within) => standing.filter((u) => hexDistance(u.hex, hex) <= within),
    aimed,
    pointed: o.aimed,
    picked: o.picked,
    covered: o.covered,
    summons,
    hexPoint: point,
    ...(o.groundAt ? { groundAt: frozenGround(o.groundAt, [...o.covered, ...o.picked, ...(aimed ? [aimed] : []), ...(o.aimed ? [o.aimed] : [])]) } : {}),
    holds: o.holds,
    ...(o.handOver ? { handOver: o.handOver } : {}),
    ...(o.shield ? { shield: o.shield } : {}),
    ...(o.told === false ? { told: false } : {}),
    ...(o.strikes ? { strikes: o.strikes } : {}),
    ...(o.links ? { links: o.links } : {}),
    ...(o.leaptFrom ? { leaptFrom: o.leaptFrom } : {}),
    ...(o.again ? { again: o.again } : {}),
    ...(o.laid ? { laid: o.laid } : {}),
  };
}
