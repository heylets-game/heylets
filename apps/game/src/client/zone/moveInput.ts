// Gathers what a move (render/moves) is told about one use of an ability, from what the fight's playback knows:
// who used it, who it reaches and how it fared against each, and the hexes it covers. Used by the playback
// (ZoneView) and by the dev toolbox's Animations panel, so a move sees the same thing in both.

import * as THREE from "three";
import type { HexPos } from "@heylets/core";
import type { ZoneEvent } from "@heylets/world";
import type { MoveInput } from "../render/fx/movePlayer";
import type { Strikes } from "../render/fx/strikes";
import type { MoveOutcome, MoveTarget } from "../render/moves/types";
import type { WorldRenderer } from "../render/WorldRenderer";

/** How an ability fared against one unit. */
export interface UseResult {
  outcome: MoveOutcome;
  crit: boolean;
  damage: number;
  healed: number;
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
 */
export function resultsOf(events: readonly ZoneEvent[], i: number, what: string, ends: ReadonlySet<ZoneEvent["t"]>): Map<string, UseResult> {
  const out = new Map<string, UseResult>();
  const note = (id: string, add: Partial<UseResult> & { outcome: MoveOutcome }) => {
    const had = out.get(id);
    // The first thing that happened to them names the outcome; damage and healing add up.
    out.set(id, { outcome: had?.outcome ?? add.outcome, crit: (had?.crit ?? false) || !!add.crit, damage: (had?.damage ?? 0) + (add.damage ?? 0), healed: (had?.healed ?? 0) + (add.healed ?? 0) });
  };
  for (let k = i + 1; k < events.length; k++) {
    const e = events[k];
    if (ends.has(e.t) && e.t !== "shoved") break;
    if (e.t === "hit" && e.what === what) note(e.target, { outcome: e.crit ? "crit" : e.dice?.weak ? "weak" : "hit", crit: !!e.crit, damage: e.amount });
    else if (e.t === "miss" && e.what === what) note(e.target, { outcome: e.saved ? "saved" : "missed" });
    else if (e.t === "heal" && e.what === what) note(e.target, { outcome: "healed", healed: e.amount });
  }
  return out;
}

/** Everything `prepare` needs, from the units as they stood when the ability was used. */
export function moveInputFor(o: {
  renderer: WorldRenderer;
  /** The ground at the middle of a hex, lifted by `lift` (ZoneView's `point`). */
  point: (hex: HexPos, lift?: number) => THREE.Vector3;
  ability: { id: string; name: string; color: string };
  user: MoveUnit;
  /** Every unit on the map as it stood. */
  units: readonly MoveUnit[];
  results: ReadonlyMap<string, UseResult>;
  covered: readonly HexPos[];
  aimed: HexPos | null;
  picked: readonly HexPos[];
  holds: (unitId: string, condition: string) => boolean;
  strikes?: Strikes;
}): MoveInput {
  const { renderer, point } = o;
  const target = (u: MoveUnit, r: UseResult): MoveTarget => ({
    id: u.id,
    name: u.name,
    side: u.side === "enemy" ? "enemy" : "hero",
    hex: u.pos,
    ground: point(u.pos, 0.05),
    chest: point(u.pos, 0.8),
    outcome: r.outcome,
    crit: r.crit,
    damage: r.damage,
    healed: r.healed,
    follow: () => {
      const f = renderer.unitFeet(u.id);
      const h = renderer.unitHead(u.id);
      return f && h ? f.lerp(h, 0.5) : null;
    },
    feet: () => renderer.unitFeet(u.id),
    head: () => renderer.unitHead(u.id),
  });
  return {
    id: o.ability.id,
    name: o.ability.name,
    color: o.ability.color,
    caster: {
      id: o.user.id,
      name: o.user.name,
      hex: o.user.pos,
      ground: point(o.user.pos, 0.05),
      hand: point(o.user.pos, 0.9),
      feet: () => renderer.unitFeet(o.user.id),
      head: () => renderer.unitHead(o.user.id),
    },
    targets: o.units.filter((u) => o.results.has(u.id)).map((u) => target(u, o.results.get(u.id)!)),
    aimed: o.aimed,
    picked: o.picked,
    covered: o.covered,
    hexPoint: point,
    holds: o.holds,
    ...(o.strikes ? { strikes: o.strikes } : {}),
  };
}
