// The crew's ship as she lies at her pier, or stands on the slipway: a
// Sloop, a Brig or a Galleon, built by shipHull.ts from her catalogue
// entry (packages/world/src/voyage/ships.ts), the same builder that draws
// her round the deck a voyage is sailed on, scaled down to the Harbor. So
// the ship the crew boards here is the one they sail.
//
// She is modelled with her bow toward +z and her waterline at y = 0, in the
// world's units. Her origin is the middle of her main deck, not of her
// whole length: `ShipSize.aft` and `fore` say where her transom and stem are.
//
// `built` draws her part built instead, for the slipway: the keel and
// frames first, then her lower planking, then the whole hull decked and
// railed with no masts stepped yet.

import type * as THREE from "three";
import type { ShipDef } from "@gantt-quest/world";
import { buildShip, hullSpec, type HullScale, type ShipBuild } from "./shipHull";

/** How the Harbor draws a ship: a hex of her deck this big, her deck this far over the water, her rails and castles this high. */
const MOORED: HullScale = { plan: 0.3, freeboard: 0.42, rise: 0.46 };

export interface ShipSize {
  /** Transom to stem, and across at her widest. */
  length: number;
  beam: number;
  /** Where her transom and her stem are along her (z), her origin being the middle of her main deck. */
  aft: number;
  fore: number;
  /** Above her waterline: her main deck, and the top of her rail amidships. */
  deck: number;
  rail: number;
  /** How deep her keel lies. */
  draft: number;
  /** How many masts she steps. */
  masts: number;
  /** The top of her tallest mast. */
  tall: number;
}

/** How big a ship is drawn at the Harbor, from her deck: the model is made to these, and whoever moors her reads them. */
export function shipSize(def: ShipDef): ShipSize {
  const spec = hullSpec(def.deck, MOORED);
  const aft = spec.deck.aft - spec.stern;
  const fore = spec.deck.fore + spec.bow;
  return {
    length: fore - aft,
    beam: (spec.deck.half + spec.side) * 2,
    aft,
    fore,
    deck: spec.deck.y,
    rail: spec.deck.y + spec.bulwark,
    draft: spec.draft,
    masts: spec.masts.length,
    tall: spec.deck.y + spec.tall,
  };
}

export interface ShipModel extends Pick<ShipBuild, "sails" | "flags"> {
  group: THREE.Group;
  size: ShipSize;
  /** Her stern lantern, in her own frame: lit after dark. Absent on a hull still building. */
  lantern?: THREE.Vector3;
}

/**
 * A ship's model at the Harbor. `built` (0 to 1) draws her on the stocks, that far along: frames, then lower
 * planking, then the hull whole and decked. Without it she is finished and rigged, her sails furled, as she lies
 * at her pier; `sails: "set"` draws them set and drawing instead, as she is under way (the atlas's ship, AtlasSea.ts).
 */
export function shipModel(def: ShipDef, opts: { built?: number; sails?: "set" | "furled" } = {}): ShipModel {
  const built = buildShip(hullSpec(def.deck, MOORED), { ...(opts.built === undefined ? {} : { built: opts.built }), sails: opts.sails ?? "furled" });
  return { group: built.group, size: shipSize(def), sails: built.sails, flags: built.flags, ...(built.lantern ? { lantern: built.lantern } : {}) };
}
