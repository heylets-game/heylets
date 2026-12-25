// Where things lie on a voyage's map, and the looks more than one of its pieces draws with.

import * as THREE from "three";
import type { HexPos } from "@heylets/core";
import { DECK_RISE, QUARTERDECK, onQuarterdeck, DRIFT_PACE, framePage, type VoyageOptions } from "@heylets/world";
import { tileTop } from "../../render/WorldRenderer";

export const SQRT3 = Math.sqrt(3);
export const SEA_TOP = tileTop({ q: 0, r: 0, biome: "water", h: 0 });
export const DECK_TOP = tileTop({ q: 0, r: 0, biome: "dock", h: DECK_RISE });
/** How high whatever stands on a hex of her deck stands: her raised deck aft is a step up. */
export const deckTop = (v: VoyageOptions, at: HexPos) => (onQuarterdeck(v, at) ? tileTop({ q: 0, r: 0, biome: "dock", h: DECK_RISE + QUARTERDECK.rise }) : DECK_TOP);
/** How fast she seems to go, in world units a second: as fast as the sea runs astern past her (drift.ts), a hex's step being √3. */
export const WAY = DRIFT_PACE * SQRT3;
/** How long after a cannon fires its view is not believed that it is loaded (ms): until the room's word has come. */
export const FIRED_HOLD_MS = 1500;
/** How hard the view jolts when a rock strikes her, and for how long (seconds). */
export const ROCK_JOLT = { by: 0.45, seconds: 0.6 };
/**
 * How she turns into a lane: the sea is swung round her (she stands still on the map, so it is the sea that turns, as
 * it looks from her own deck) by as much as she heads off her course, which follows how fast the helm is carrying her
 * across `LEAD` ms ahead, so her bow comes round before she moves over: `MAX` (radians) at the fastest a lane's turn
 * carries her, eased toward at `EASE` a second. She heels into the turn with it, `HEEL` (radians) at the most: her masts
 * and sails only, since the deck is the map's own tiles and stays level.
 */
export const HEADING = { LEAD: 450, MAX: 0.26, EASE: 5, HEEL: 0.06 };
export const BOLT = new THREE.MeshLambertMaterial({ color: "#3d3a38" });

/** Where a point of the ship's frame is in the world. */
export const worldOf = (v: VoyageOptions, at: { x: number; y: number }) => {
  const page = framePage(v, at);
  return { x: page.x * SQRT3, z: page.y * SQRT3 };
};

export const WOOD = new THREE.MeshLambertMaterial({ color: "#8a6238" });
export const DARK_WOOD = new THREE.MeshLambertMaterial({ color: "#5d4024" });
export const IRON = new THREE.MeshLambertMaterial({ color: "#4a4f58" });
export const STONE = new THREE.MeshLambertMaterial({ color: "#6f6a64" });

/** Whoever asked for less motion: her sails and foam hold still. */
export const REDUCED_MOTION = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
