// What playing a move (render/moves) takes, wherever one is played from: as something is used, as a blow is told, at a
// crate, as someone dashes. What the move is told of the fight, and its user's gesture, which lets it go.

import type * as THREE from "three";
import { posKey, type HexPos } from "@heylets/core";
import { tileAt, type ZoneEvent } from "@heylets/world";
import type { MoveDef } from "../../render/moves/types";
import type { moveInputFor } from "../moveInput";
import type { Beat, Playing } from "./playing";

type Input = Parameters<typeof moveInputFor>[0];

/** What any move is told that is not about its own use: the map, and the picture on screen. */
export function sharedInput(p: Playing): Pick<Input, "renderer" | "point" | "standing" | "groundAt" | "shield" | "holds"> {
  const { draft, next, point } = p;
  const { renderer, shownNow } = p.ctx;
  const up = (id: string) => shownNow.current?.units.find((u) => u.id === id && u.hp > 0);
  return {
    renderer: renderer.current!,
    point,
    standing: draft.units.filter((u) => u.hp > 0),
    groundAt: (h) => ({ biome: tileAt(next.map, h)?.biome ?? "", surface: draft.surfaces[posKey(h)]?.kind ?? null }),
    shield: (id) => up(id)?.conditions.find((c) => c.kind === "bolstered")?.amount ?? 0,
    holds: (id, kind) => !!up(id)?.conditions.some((c) => c.kind === kind),
  };
}

/** Everyone told to be struck by what `by` used at `events[i]`, saving against it or left with something by it, before anything else is used. */
export function toldOf(events: readonly ZoneEvent[], i: number, by: string, what: string): string[] {
  const rest = events.slice(i + 1);
  const upTo = rest.findIndex((e) => e.t === "used");
  return [...new Set((upTo < 0 ? rest : rest.slice(0, upTo)).flatMap((e) => ("target" in e && "actor" in e && "what" in e && e.actor === by && e.what === what && typeof e.target === "string" ? [e.target] : [])))];
}

/** Where a move's user turns to make it (MoveDef `faces`): the way it was aimed, or the first of what it covers, or whoever it is at, or nowhere new. */
export function turnsTo(def: MoveDef, o: { at?: HexPos | null; whom?: HexPos; covered: readonly HexPos[]; links: readonly (readonly [HexPos, HexPos])[]; from: THREE.Vector3; point: Playing["point"] }): THREE.Vector3 {
  const { point } = o;
  const aimed = o.at ?? o.whom;
  const chosen = def.faces?.({ from: o.from, aimed: aimed ?? null, covered: o.covered, links: o.links, hexPoint: point });
  const on = o.at ?? o.covered[0] ?? o.whom;
  return chosen ?? (on ? point(on, 0.05) : o.from);
}

/** How long into a blessing or a guard the move begins, in ms. */
const GIVEN_MS = 260;

/**
 * A move's gesture (MoveDef `gesture`), made by `id`: `go` runs as it lets the move go. For all but a "blow", which is the
 * renderer's own swing and is played with the blow (blows.ts).
 */
export function makeGesture(p: Playing, b: Beat, o: { def: MoveDef; id: string; name: string; toward: THREE.Vector3; whom?: HexPos | null }, go: () => void) {
  const { view } = b;
  const { def, id, name, toward } = o;
  switch (def.gesture ?? "cast") {
    case "cast":
      return b.cast(id, name, toward.x, toward.z, go);
    case "throw":
      return b.cast(id, name, toward.x, toward.z, go, true);
    case "burst":
      return view ? view.burst(id, name, def.magic ?? false, go) : go();
    case "charge":
      return view && o.whom ? view.strikeAt(id, p.point(o.whom, 0.8), name, go) : go();
    case "bless":
      view?.bless(id, o.whom ? p.point(o.whom) : null);
      return p.beside(go, GIVEN_MS);
    case "brace":
      view?.brace(id);
      return p.beside(go, GIVEN_MS);
    case "roar":
      view?.roar(id, name);
      return go();
    default:
      return go();
  }
}
