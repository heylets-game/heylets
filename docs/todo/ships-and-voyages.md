# TODO: Ships and voyages

See [TODO.md](../../TODO.md) for how these lists are kept.

## Ships

- The fountain makes no sound (the waygate's burst had one): add running water near it in `audio/manifest.ts`.
- The middle pier head is the ship's now: "Cast a line" there shows only while the crew has no map open and no
  sailing back is offered. `Here.also` in `HarborView.tsx` is a list now: add "Cast a line" there alongside the
  rest, or move the ship's boarding hex one step back along the pier.
- Ship numbers (`SHIPS` in `packages/world/src/voyage/ships.ts`) and the Brig's and Galleon's costs in
  `projects.ts` are first guesses: tune them once voyages are played.
- The ferry (`FERRY` in `packages/world/src/voyage/ships.ts`: 15 gold a hero, the Sloop's reach and party) is a first
  guess too. A hero who walks onto a ferry map later is counted against the crew's own ship, not the ferry's four
  (`boardingProblem`, zone-room.ts), and the muster panel does not say the trip is by ferry (`Muster.ferry`).

## Voyages

- A sea passage the crew has open shows on the Harbor's board (`maps` in `db/crews.ts` `harborBoard`) as "a landfall",
  so the game menu's "Abandon a landfall" and the ship's "Sail out to a landfall" do not name the water. Name it as
  `placeName` in `server/atlas.ts` does.
- Stations still to build (`STATIONS` in `packages/world/src/voyage/voyage.ts`): a crow's nest. A hero shoved
  overboard climbs straight back: the plan's rule (hauled back at the stern next round, hurt and Slowed) is not built.
  The spitting squid (`squid` in `content.ts`) never moves: a `swims` flag that lets sea creatures move through the
  water ring is still to do.
- The ferry (`render/ferry.ts`) lies by the ship on the atlas and sails in her place, but it is not moored in the
  Harbor itself, and the four seats (`FerryModel.seats`) are never filled: the crew could be seen aboard.
- The kraken (`kraken` and `kraken_arm` in `packages/world/src/content.ts`, their abilities in
  `zone/enemyabilities.ts`) is balanced by first guesses: its hp, how many arms a party meets (`retinue`), the
  level it comes from (`from` in `voyage/trouble.ts`), what Crushing Hold and Mast Grip take off her hull, how
  often an arm grips the mast and for how long, and how far each part can be struck by hand (`struckFrom`). Tune
  them once played.
- More major sea troubles (a giant squid): `SEA_TROUBLE` in `packages/world/src/voyage/trouble.ts` takes one as a
  `size: "major"` entry, with its enemy, its `SEA_THINGS` look coming and its model in `zone/Voyage.tsx` MODELS, as
  the kraken has.
- Powder kegs (`powder` in `packages/world/src/voyage/seathings.ts`: how often, the blast's reach and what it costs her
  hull) are first guesses: tune them once played. A keg caught in a fight's water has no part in it yet.
- Leaks (`LEAKS` in `packages/world/src/voyage/voyage.ts`: how fast they drain, how many at once, the wood a patch
  takes) are first guesses: tune them once voyages have been played.
- Rocks, raiders and squid are balanced by first guesses (`ROCK_OFF` in `drift.ts`, the rock's `hull` in
  `seathings.ts`, `TRIP_TROUBLE` and `TROUBLE_OFF` in `trouble.ts`): tune them once voyages have been played.
- The ship at sea (`render/shipHull.ts`, dressed in `zone/Voyage.tsx`) stands still: no bob or roll, since the map's
  hexes are picked where they lie. A roll would need the deck's tiles and figures to ride with her, or the picking to
  allow for it. Her sails do not turn with the helm, and a strike on her hull shows only as spray (no shudder).
- The sea's faint hex outlines show all over a voyage's water, round the hull too: they are the water tiles' own
  shading (the harbor's water has them as well), not a seam of the ring round the deck.
- The forecastle and the stern the ship's hull draws past the deck's tiles stand over water hexes: a squid comes up
  there and stands on them, but no hero can walk up on them. The raised deck aft (`QUARTERDECK` in voyage.ts) is
  walkable; a forecastle could be raised the same way. Highlights on those water hexes (a fight's reach) are drawn at
  the water, under the hull.
- The open sea's sounds (the `waves` and `rough_waves` beds, and the `sea.*` events) are synthesized in
  `audio/synth.ts`: bounce recordings and name them in the manifest.
- Nothing pushes the open sea rougher than the weather yet: a squall or a kraken's passage can call
  `WorldRenderer.pushSea` (`render/seaState.ts`).
- Tune, now that rocks are rarer and softer (weight 3, 6 hull): the share of routes with salvage waters (`PASSAGES`), the
  stretch's length (`VOYAGE_MS`), what salvage pays, and the squid's numbers and how often the sea sends trouble
  (`SEA_EVENTS`).
- A room's walls and a deck's edges are cut in half (`packages/world/src/roomedges.ts` says which; drawn by
  `cutColumn` and `wallSide` in `WorldRenderer.ts` and the floor fill in `render/ambience.ts`). Furniture stands on
  the floor half by its footprint (`onCutFloor` in `hutroom.ts`), anchored on the floor hex beside it: it cannot be
  anchored on the half itself, small things cannot be set down there, and nobody walks there. Corners are squared
  (a quarter of the corner hex goes to the floor); a wall with floor on both sides of it is left whole. Paper and
  panelling follow the walls as drawn (`wallSheets` in `hutroom.ts`), so they also cover the stretches by each
  corner that face only a cut wall's floor half, but nothing can be hung on those (a wall piece hangs on a hex side
  that faces a floor hex, `wallFaces`). Several hex sides share one straight face (a third each on a side wall, half
  each on a back or front wall), so two wide things hung on neighbouring sides of one wall hex can overlap.
