# TODO

Work that still needs doing on the game. Agents: read this before you start, and add to it whenever you notice
something that should be done but is not part of your task (one line each, under the area it belongs to). Take a
line off once it is done.

## Combat

- Merge the hero and enemy ability engines into one effect list (docs/combat-effects-design.md).
- The golden combat recordings (`packages/world/src/zone/golden.test.ts`) are off and not kept in git. Do not record
  or rely on them until the progression and item reworks are finalized (not only the progression-and-item-reworks
  branch merging: more of that work may follow). Then use them for the engine merge above, as the test file says.

## Gear

- Set every profile before migration 0074 reaches production: old gear is re-rolled from whatever profiles are in
  the build that first runs it.
- Give every armor and trinket base its own profile (`BASES` in `packages/world/src/gear.ts`): its stat ranks and
  the classes it favours. The shields, body pieces, helmets and legs are done; boots, rings and amulets still have the
  placeholder: every stat at medium. Every weapon has its own (`WEAPON_GEAR`).
- Set the trait pools for every weapon and base, per rarity (`traits` on each profile in `gear.ts`; every piece above
  common has one trait, drawn from the pool for its rarity). Only the bases named for their trait have a pool (the
  Stoker's Apron, Springheel Boots and the like, each from the rarity its trait came at before); every other piece has
  none, so it rolls no trait at all until it has one.
- Set how strong each trait is at each rarity (`TRAIT_STRENGTH` in `gearstats.ts`): only Swift and Ghostly grow with
  rarity now; every other trait is at its least (Spring heels 1, Thorns 2, Blink 5).
- Decide which armor and trinkets have a type bonus and set it (`typeBonus` on each profile: one number at every
  rarity, or one for each rarity). Weapons (to hit or save DC), the shields (+2 Defence) and body pieces (armor +3
  Defence; clothing +1 Defence and +1 saves; +1 Defence more from epic) and helmets (helmet, hat or crown; the
  Lookout's Cap +1 to +4 Initiative besides) and legs (greaves +2 Defence, a point more from epic; pants +1 saves
  and +1 Initiative, a point more Initiative from epic) have theirs. Boots, rings and amulets have none yet. The
  Pathfinder's Breeches and Windrunner Leggings favour no class yet.
- The Squeeze Box has no ability without a cooldown, so its type bonus (save DC) goes by Bellows Blast. Check that is
  what it should be.
- Mark which weapons are two-handed (`twoHanded` in `WEAPON_GEAR`) and give each its two-handed passive
  (`twoHandedPassive`, a new entry in `GEAR_PASSIVES`). None are yet.
- The item card shows the shield's passive as plain text (`PassiveLine` in `apps/game/src/client/items.tsx`), and the
  fight log does not show the shield's share taken off a hit (`heldCut`, `zone/engine.ts`). Show it there as a
  shield's Bolstered block is.
- `extras_json` on `inventory` and `town_gear` is no longer read or written (always null): drop the column, and
  migration 0075's move of Quick off the mark into it no longer matters.

## Enemies

- The bestiary (`packages/world/src/bestiary.ts`) writes its regen line by hand; use `enemyTraits(def)`
  (`enemytraits.ts`) so a squid's weakness to fire and ice, and its mending in water, show on its page.
- Adjust scaling for enemy abilities: how each one's numbers grow with level (`scales` in
  `packages/world/src/zone/enemyabilities.ts`, rates in `rules.ts` SCALE_RATES).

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

- The bestiary (PR #660, branch `claude/sparring-ring-mechanics-647bb6`, `packages/world/src/bestiary.ts`) builds an
  enemy's passive lines by hand. Have it use `enemyTraits` (`packages/world/src/enemytraits.ts`) for weaknesses
  (`weakTo`) and regeneration, so the squid's "Weak to fire and ice" and "Mends in water" show there too.
- Heroes have no ice damage yet (`element: "ice"` is only on enemy frost abilities and ice on the ground), so the
  squid's ice weakness only bites from those. Tag a hero ability or item `element: "ice"` when there is one.

## UI

- The stat lines players read (`STAT_BLURB` in `packages/world/src/progression.ts`) are out of date: Dexterity's crit
  share is shown as a percent of the dice, Intelligence claims persuading islanders and Dexterity searching caches
  (nothing uses either), and the ability lists miss most of what now scales with each stat (`kit.ts` scales).
- Windows still in the old pixel frame and orange buttons: the party picker (`PartyPicker.tsx`), the hero sheet, the
  sea bag's buttons. Move them to the new wood (`ui/WoodWindow.tsx`, theme.css `.timber`), as the menus, the account
  window and the chat are.
- At phone width the logbook scrolls 14px sideways on every page: its close button (`book.css` `.book-close`,
  `right: -14px`) hangs outside the book, which then scrolls. Tuck it inside the book below 980px.

## Charters

- Lodestones are shown to players as charters, but the internal names and stored kinds still say lodestone
  (`consumables.kind`, `town_tabs.kind`, `atlas_nodes.stone`, the `lodebearing` mod id, file and export names). They
  could be renamed, with a data migration.

## Old names

- Rename every old id to what players see, in one go, once no other branch is open (it touches nearly every file):
  the class ids (`qa_paladin`, `devops_mage`, `sre_warden`…), `int_stat`, `lodestone` (above), weapon, base and
  ability ids that don't match their names (`pager_axe`, `greatsword`, `tome`, `daggers`, `flute`, `accordion`,
  `maul`, `firewall`, `hardhat`, `butt_stroke`, `encore`, and `raise_guard`/`against_the_waves`, which are swapped),
  and the `@gantt-quest/*` package names. Plan: one old → new table approved first; a script rewrites the code; one
  migration rewrites every stored id (characters, inventory, town chest, huts, ability picks, `zones.state_json`,
  runs, content overrides, starting-clothes icons, stat JSON keys, the `int_stat` column); the server and fight loader
  translate old ids for a few releases; tried against a copy of production data before it ships.
- The chartmaker's walls (`lapidaryWallTexture` in `render/groundArt.ts`, stencilled with cut stones),
  `render/lapidary.ts` and the atlas's node markers (`client/atlas/AtlasLayer.ts`) are still modelled as stones. They
  want parchment, ink and seals, as the room's fittings now have (`render/lapidaryProps.ts`).
- A crew's town-chest tab made before the rename is still named "Lodestones" (`town_tabs.name` is stored when the
  tabs are first made). Rename the ones nobody renamed themselves, with a data migration.
- Writing a boon into a charter still costs what it did as a stone (the `lodebearing` row of `ATTUNE_MATERIALS` in
  `packages/world/src/stonecraft.ts` is stone, iron and gems). Decide whether parchment wants other makings.

## Tests

- `packages/world/src/atlas.test.ts` "has a map environment for every kind of tile the atlas can draw under a
  place" failed once in a full `pnpm --filter @gantt-quest/world test` run and passes on its own: find what makes it
  flaky (a timeout under load, or an order dependency).
- `packages/world/src/banter.test.ts` "talks about what the crew has been up to, by name, every way of it short
  enough for a bubble" failed once in a full `pnpm --filter @gantt-quest/world test` run and passed alone and on
  the next full run: it loops over 30 game days of banter, so check whether it is a timeout under load.
- `packages/world/src/zone/golden.test.ts` "a pike drags a far enemy over an edge" fires the Harpoon (`harpoon_shot`), not the pike: rename it, or give the Boarding Pike its own.

## Release notes

- A `Release-note: skip` on any one commit in a PR hides the whole squash-merged PR from the notice board (Atlas #500,
  class abilities #494, the enemy rework #650 all needed overrides). Make `skip` apply only to its own `* subject`
  section of a squash message in `apps/game/scripts/release-notes.ts`, or have CI flag a PR whose branch has a `skip`.
- The progression-and-item-reworks branch has about 165 `Release-note:` lines, and some are no longer true: every
  "Gear: a … leans to …, with extras to …" line (gear has no extras now), "a piece's special power… pays for itself
  out of the piece's stat points" and "common pieces have no traits, and the strongest traits only come on the
  rarest gear" (no trait budget; one trait per piece above common), and the shields' lines (they have the Shield
  passive in place of their extras). Some contradict a later line (Chain Lightning, Hornpipe's Rally, the sunken
  sailors, the fire bomb). Pushed commits can't be reworded, so when the branch merges, write the notes yourself
  (`gh pr merge --squash --subject "…" --body "Release-note: …"`), or override the squash commit in
  `apps/game/scripts/release-note-overrides.ts` before the release is tagged.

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
  that faces a floor hex, `wallFaces`). Several
  hex sides share one straight face (a third each on a side wall, half each on a back or front wall), so two wide
  things hung on neighbouring sides of one wall hex can overlap.
