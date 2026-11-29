# TODO

Work that still needs doing on the game. Agents: read this before you start, and add to it whenever you notice
something that should be done but is not part of your task (one line each, under the area it belongs to). Take a
line off once it is done.

## Combat

- Merge the hero and enemy ability engines into one effect list (docs/combat-effects-design.md).

## Enemies

- The bestiary (`packages/world/src/bestiary.ts`) writes its regen line by hand; use `enemyTraits(def)`
  (`enemytraits.ts`) so a squid's weakness to fire and ice, and its mending in water, show on its page.
- Adjust scaling for enemy abilities: how each one's numbers grow with level (`scales` in
  `packages/world/src/zone/enemyabilities.ts`, rates in `rules.ts` SCALE_RATES).

## Ships

- A map's own limit is still six heroes (zone.ts `MAX_PARTY`, `othersOn` in `server/routes/shared.ts`, `sailTo` in
  `HarborView.tsx`): heroes who sail out to a map after it was made can take it past what the crew's ship carries.
  Carry the ship's number on the map's options and hold joining to it.
- The fountain makes no sound (the waygate's burst had one): add running water near it in `audio/manifest.ts`.
- The middle pier head is the ship's now: "Cast a line" there is only the second button, and only while the crew
  has no map open. Give `Here` more than one `also`, or move the ship's boarding hex one step back along the pier.
- The atlas does not yet show which places are past the ship's reach (PR 2 owns `AtlasLayer.ts`): mark them, and
  say which ship is needed, instead of only refusing on setting out (`reachProblem` in `voyage/ships.ts`).
- Ship numbers (`SHIPS` in `packages/world/src/voyage/ships.ts`) and the Brig's and Galleon's costs in
  `projects.ts` are first guesses: tune them once voyages are played.

- The bestiary (PR #660, branch `claude/sparring-ring-mechanics-647bb6`, `packages/world/src/bestiary.ts`) builds an
  enemy's passive lines by hand. Have it use `enemyTraits` (`packages/world/src/enemytraits.ts`) for weaknesses
  (`weakTo`) and regeneration, so the squid's "Weak to fire and ice" and "Mends in water" show there too.
- Heroes have no ice damage yet (`element: "ice"` is only on enemy frost abilities and ice on the ground), so the
  squid's ice weakness only bites from those. Tag a hero ability or item `element: "ice"` when there is one.

## UI

- The keepers' rooms (Talk on the strip over the bottom bar) could use the top bar the hut and the pub have,
  `apps/game/src/client/ui/TopBar.tsx`: the room's name, what to do here, and Leave.
- Windows still in the old pixel frame and orange buttons: the party picker (`PartyPicker.tsx`), the hero sheet, the
  sea bag's buttons. Move them to the new wood (`ui/WoodWindow.tsx`, theme.css `.timber`), as the menus, the account
  window and the chat are.
- At phone width the logbook scrolls 14px sideways on every page: its close button (`book.css` `.book-close`,
  `right: -14px`) hangs outside the book, which then scrolls. Tuck it inside the book below 980px.

## Charters

- Lodestones are shown to players as charters, but the internal names and stored kinds still say lodestone
  (`consumables.kind`, `town_tabs.kind`, `atlas_nodes.stone`, the `lodebearing` mod id, file and export names). They
  could be renamed, with a data migration.
- The chartmaker's room and the atlas's node markers are still modelled as cut stones and gem shelves
  (`render/lapidary.ts`, `render/lapidaryProps.ts`, `client/atlas/AtlasLayer.ts`). They want parchment, ink and seals.
- A crew's town-chest tab made before the rename is still named "Lodestones" (`town_tabs.name` is stored when the
  tabs are first made). Rename the ones nobody renamed themselves, with a data migration.
- Writing a boon into a charter still costs what it did as a stone (the `lodebearing` row of `ATTUNE_MATERIALS` in
  `packages/world/src/stonecraft.ts` is stone, iron and gems). Decide whether parchment wants other makings.

## Release notes

- A `Release-note: skip` on any one commit in a PR hides the whole squash-merged PR from the notice board (Atlas #500,
  class abilities #494, the enemy rework #650 all needed overrides). Make `skip` apply only to its own `* subject`
  section of a squash message in `apps/game/scripts/release-notes.ts`, or have CI flag a PR whose branch has a `skip`.

## Voyages

- A passage is sailed on the crew's own ship with her hull as the yard keeps it (`passageShip` in
  `apps/game/src/server/atlas.ts`), but what the voyage takes off her hull is not written back to `crew_ships` when
  it ends (`apps/game/src/server/db/ships.ts`).
- Stations still to build (`STATIONS` in `packages/world/src/voyage/voyage.ts`): pump, crow's nest. Hull hits only take
  hull off: no breaches to mend with planks yet, and nobody goes overboard. The spitting squid (`squid` in `content.ts`)
  never moves: a `swims` flag that lets sea creatures move through the water ring is still to do.
- The harpoon is a tap on what is adrift (`zone/Voyage.tsx`): the sweeping aim, a line drawn to what was struck and a
  reel-in (`SpellFx.harpoon`) are not done, and a second line into wreckage shows nothing while it holds.
- "Sail on" after a passage opens the atlas on the island past it: a charter is still laid in there and the crew
  set out afresh (a muster). Sailing straight on, with the same crew and no trip through the atlas, is not built.
- A passage's mark on the atlas is a place's marker (`AtlasLayer`): it wants its own (a buoy), and the ship is not
  drawn sailing the route. A silent run past a passage has no night-sail moment.
- A major sea trouble (a kraken, a giant squid): `SEA_TROUBLE` in `packages/world/src/voyage/trouble.ts` already
  sends a single major trouble in place of the minor ones a quarter of the time, but none is written: it wants the
  enemy (a boss in `content.ts` ENEMIES, its model in `render/figures.ts`) and how it looks coming (a `SEA_THINGS`
  entry and its model in `zone/Voyage.tsx` MODELS).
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
  that faces a floor hex, `wallFaces`). Several
  hex sides share one straight face (a third each on a side wall, half each on a back or front wall), so two wide
  things hung on neighbouring sides of one wall hex can overlap.
