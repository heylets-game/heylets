// What is drawn for as long as something on the map lasts, and not as a thing happens: the dread round one with a Terror
// Aura (an `aura` ability, for as long as it stands), a field round one that raised it (a Slowing Field's ring, a Blizzard
// Aura's storm, a Lashing Tendrils' writhing strands: FIELD_LOOKS), and the chain holding one Fettered to their spot.

import type { Vector3 } from "three";
import type { HexPos } from "@heylets/core";
import { CONDITION_INFO, ENEMY_ABILITIES, FIELD_KINDS, type Shown } from "@heylets/world";
import type { SpellFx } from "../render/SpellFx";
import type { WorldRenderer } from "../render/WorldRenderer";
import { COIL, DREAD, FETTER, FIELD_LOOKS, fieldReach } from "../render/signatureMoves";
import { HOLD_REACHED } from "./playHelpers";

export interface LastingOn {
  fxs: SpellFx;
  view: WorldRenderer;
  /** The picture on screen, whenever it is looked at. */
  shownNow: { readonly current: Shown | null };
  point(p: HexPos): Vector3;
  /** Where each one Fettered has its chain drawn to (by unit, "q,r"), to draw it again when the spot moves. Kept from one call to the next. */
  chained: Map<string, string>;
}

/** Draw whatever of it the picture has and nothing draws yet. To be called as the picture changes, and every so often. */
export function keepLasting({ fxs, view, shownNow, point, chained }: LastingOn): void {
  const shown = shownNow.current;
  if (!shown) return;
  // Asked of the picture on screen when it is called, not this one: an effect started now asks it for as long as it
  // lasts, and has to see its bearer fall.
  const standing = (id: string) => shownNow.current?.units.find((u) => u.id === id && u.hp > 0 && !u.down);
  for (const u of shown.units) {
    if (u.down || u.hp <= 0) continue;
    const id = u.id;
    const follow = () => view.unitFeet(id);
    for (const ability of u.side === "enemy" ? u.abilities : []) {
      const aura = ENEMY_ABILITIES[ability]?.aura;
      const key = `dread:${id}:${ability}`;
      if (!aura || fxs.holds(key) || !follow()) continue;
      fxs.dread({ key, follow, holding: () => !!standing(id) }, DREAD.color, DREAD.deep, (aura.radius + 0.5) * Math.sqrt(3));
    }
    for (const kind of FIELD_KINDS) {
      const reach = u.conditions.find((c) => c.kind === kind)?.amount;
      const key = `field:${id}:${kind}`;
      if (reach === undefined || fxs.holds(key) || !follow()) continue;
      const bind = { key, follow, holding: () => !!standing(id)?.conditions.some((c) => c.kind === kind) };
      const color = CONDITION_INFO[kind].color;
      if (FIELD_LOOKS[kind] === "storm") fxs.storm(bind, color, fieldReach(reach));
      else if (FIELD_LOOKS[kind] === "tendrils") fxs.tendrils(bind, color, fieldReach(reach));
      else fxs.aura(bind, color, fieldReach(reach));
    }
    // One chain for each of them, ever: fettered again somewhere else, a new one is driven in there, and drawing it
    // takes the old one away (SpellFx.fetter, under the same key).
    const held = u.conditions.find((c) => c.kind === "fettered" && c.at);
    const spot = held?.at;
    const key = `fetter:${id}`;
    const where = spot ? `${spot.q},${spot.r}|${held?.by ?? ""}` : "";
    if (spot && (!fxs.holds(key) || chained.get(id) !== where) && follow()) {
      chained.set(id, where);
      const bind = { key, follow, holding: () => !!standing(id)?.conditions.some((c) => c.kind === "fettered") };
      // Held by an arm (a Kraken's Constrict): its coils round them, reaching from where it stands. Else a chain to a stake.
      const holder = held?.by;
      // Its coils show only once the arm has stretched right out to them (WorldRenderer.holdReached), not while it is still reaching.
      if (held?.look === "coil" && holder) fxs.coil({ ...bind, ready: () => view.holdReached(holder) >= HOLD_REACHED }, COIL);
      else fxs.fetter(bind, point(spot), FETTER.iron, FETTER.glow);
    }
  }
}
