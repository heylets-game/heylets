// Whoever holds something on the map stays reached out to it for as long as it does: a Kraken's arm round a hero, or
// round the ship's mast, and one hauled up onto her rail by its arms.

import type { MutableRefObject } from "react";
import { ENEMIES, mastSteps, boardingHexes, type Shown, type ZoneView as ZoneViewState } from "@heylets/world";
import * as THREE from "three";
import { SpellFx } from "../render/SpellFx";
import { COIL } from "../render/fx/enemyFields";
import { WorldRenderer, hexToWorld } from "../render/WorldRenderer";
import { ABOARD_BODY, ABOARD_RAIL, HOLD_REACHED } from "./playHelpers";

interface Holding {
  shownNow: MutableRefObject<Shown | null>;
  renderer: MutableRefObject<WorldRenderer | null>;
  spells: MutableRefObject<SpellFx | null>;
  /** The fight's round as drawn: a grip lasts so many. */
  roundNow: MutableRefObject<number>;
  /** Her deck at sea, for where her masts are drawn (a grip's coils go round the drawn mast, not its hex). */
  ship: ZoneViewState["options"]["voyage"];
  /** The map, for where something great hauls itself aboard (voyage.ts boardingHexes). */
  deck: ZoneViewState["map"] | undefined;
  /** Whoever was told to hold is kept from one picture to the next, so one let go between them is told so. Changed here. */
  holders: Set<string>;
}

export function keepHolds({ shownNow, renderer, spells, roundNow, ship, deck, holders }: Holding): void {
  const shown = shownNow.current;
  const view = renderer.current;
  if (!shown || !view) return;
  // Who holds what: a hero in its coils, or her mast it has wrapped itself round (Mast Grip, while it lasts); and
  // one hauled up onto her rail by its arms on her mast (EnemyDef `climbs`), what it is hauled to.
  type Point = { x: number; y: number; z: number };
  const now = new Map<string, { at: Point; from?: Point }>();
  for (const u of shown.units) {
    const c = !u.down && u.hp > 0 ? u.conditions.find((c) => c.kind === "fettered" && c.look === "coil" && c.by) : undefined;
    const feet = c?.by ? view.unitFeet(u.id) : null;
    if (c?.by && feet) now.set(c.by, { at: { x: feet.x, y: feet.y, z: feet.z } });
  }
  const round = roundNow.current;
  const grips = (u: (typeof shown.units)[number]) => !u.down && !!u.grip && round <= u.grip.until;
  /** Where each band's climber has its body, hauled up on her rail: its arms on her mast run from there. */
  const bodies = new Map<string, Point>();
  for (const u of shown.units) {
    if (u.down || !u.group || !ENEMIES[u.kind]?.climbs || !deck || !shown.units.some((o) => o.group === u.group && grips(o))) continue;
    // To the rail where it comes aboard (the middle of the hexes it comes up on), at her deck's height.
    const landing = boardingHexes(deck, u.pos).map((p) => hexToWorld(p));
    if (landing.length === 0) continue;
    const mid = landing.reduce((m, p) => ({ x: m.x + p.x / landing.length, z: m.z + p.z / landing.length }), { x: 0, z: 0 });
    const me = hexToWorld(u.pos);
    const len = Math.hypot(me.x - mid.x, me.z - mid.z) || 1;
    const [dx, dz] = [(me.x - mid.x) / len, (me.z - mid.z) / len];
    const top = view.groundAt(mid.x, mid.z)?.top ?? 0;
    const rail = { x: mid.x + dx * ABOARD_RAIL, y: top, z: mid.z + dz * ABOARD_RAIL };
    now.set(u.id, { at: rail });
    bodies.set(u.group, { x: rail.x + dx * ABOARD_BODY.out, y: top + ABOARD_BODY.up, z: rail.z + dz * ABOARD_BODY.out });
  }
  const fxs = spells.current;
  for (const u of shown.units) {
    if (!grips(u) || !u.grip || now.has(u.id)) continue;
    // A mast is stepped between two rows (voyage.ts mastSteps): halfway between the hexes either side of it.
    const step = ship ? mastSteps(ship).find((m) => m.aft.q === u.grip!.at.q && m.aft.r === u.grip!.at.r) : undefined;
    const a = hexToWorld(u.grip.at);
    const b = step ? hexToWorld(step.fore) : a;
    const at = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
    const mast = { x: at.x, y: view.groundAt(a.x, a.z)?.top ?? 0, z: at.z };
    // The arm reaches for the middle of its coils, not the deck at the mast's foot: from the water where it stands, or
    // from its band's body hauled up on her rail.
    const body = u.group ? bodies.get(u.group) : undefined;
    now.set(u.id, { at: { ...mast, y: mast.y + 0.58 }, ...(body ? { from: body } : {}) });
    // Its coils round the mast, for as long as it holds on.
    const key = `grip:${u.id}`;
    const id = u.id;
    if (fxs && !fxs.holds(key)) {
      const gripping = () => {
        const me = shownNow.current?.units.find((x) => x.id === id && !x.down);
        return !!me?.grip && roundNow.current <= me.grip.until;
      };
      fxs.coil({ key, follow: () => new THREE.Vector3(mast.x, mast.y + 0.35, mast.z), holding: gripping, ready: () => (renderer.current?.holdReached(id) ?? 1) >= HOLD_REACHED }, COIL);
    }
  }
  for (const [by, { at, from }] of now) view.setHolding(by, at, from);
  for (const by of holders) if (!now.has(by)) view.setHolding(by, null);
  holders.clear();
  for (const by of now.keys()) holders.add(by);
}
