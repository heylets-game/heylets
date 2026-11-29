# TODO

Work that still needs doing on the game. Agents: read this before you start, and add to it whenever you notice
something that should be done but is not part of your task (one line each, under the area it belongs to). Take a
line off once it is done.

## Combat

- Merge the hero and enemy ability engines into one effect list (docs/combat-effects-design.md).
- Set each hero ability's own scaling: which numbers grow, with which stat (or level, or weapon), and how fast
  (`scales` on its tactic in `packages/world/src/zone/kit.ts`; the shape is in `zone/abilityscale.ts`). Every ability
  still grows the way they all used to (`defaultScales`: stat, half the level and the weapon into damage).
- Numbers an ability leaves to a condition or weather to use later cannot grow yet, because they are read from shared
  constants when they tick: a Coral Field's cuts, Aqueous Regeneration's tick, Coral Armor's thorns, a Lively
  Shanty's damage. Carry them on the condition or weather from the user's grown tactic, as a rain carries its heal
  (`Weather.heal`, set in `zone/weather.ts` makeWeather from `zone/abilityscale.ts` grownDice).

## Gear

- Set every profile before migration 0074 reaches production: old gear is re-rolled from whatever profiles are in
  the build that first runs it.
- Give every weapon and base its own profile (`WEAPON_GEAR` and `BASES` in `packages/world/src/gear.ts`): its stat
  and extra ranks, its traits with their chances, and the classes it favours. All still have the placeholder profile:
  every stat at medium, no extras, today's power as their one trait.

## Enemies

- Adjust scaling for enemy abilities: how each one's numbers grow with level (`scales` in
  `packages/world/src/zone/enemyabilities.ts`, rates in `rules.ts` SCALE_RATES).

## UI

- The stat lines players read (`STAT_BLURB` in `packages/world/src/progression.ts`) are out of date: Dexterity's crit
  share is shown as a percent of the dice, Intelligence claims persuading islanders and Dexterity searching caches
  (nothing uses either), and the ability lists miss most of what now scales with each stat (`kit.ts` scales).

- The keepers' rooms (Talk on the strip over the bottom bar) could use the top bar the hut and the pub have,
  `apps/game/src/client/ui/TopBar.tsx`: the room's name, what to do here, and Leave.
- Windows still in the old pixel frame and orange buttons: the party picker (`PartyPicker.tsx`), the hero sheet, the
  sea bag's buttons. Move them to the new wood (`ui/WoodWindow.tsx`, theme.css `.timber`), as the menus, the account
  window and the chat are.

## Tests

- `packages/world/src/zone/golden.test.ts` "a pike drags a far enemy over an edge" fires the Harpoon (`harpoon_shot`), not the pike: rename it, or give the Boarding Pike its own.
- `packages/world/src/banter.test.ts` "talks about what the crew has been up to" can pass its 5 s limit when the whole
  world suite runs at once (it passes alone). Speed it up or give it a longer timeout.

## Release notes

- A `Release-note: skip` on any one commit in a PR hides the whole squash-merged PR from the notice board (Atlas #500,
  class abilities #494, the enemy rework #650 all needed overrides). Make `skip` apply only to its own `* subject`
  section of a squash message in `apps/game/scripts/release-notes.ts`, or have CI flag a PR whose branch has a `skip`.
