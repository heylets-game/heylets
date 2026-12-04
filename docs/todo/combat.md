# TODO: Combat

See [TODO.md](../../TODO.md) for how these lists are kept.

## Combat

- Set ability bases (`damage`, `heal` in `packages/world/src/content.ts`; any number) now that growth is a share of them.
  Armor Crush, Focus Light, Constellation, Coral Burst, Cleave, Chain Lightning and Starbeam have been set; the rest
  were left as they were, so at tier 10 low ones do far less than before (Wind's Blessing, Pistol Whip, Restore,
  Coral Field, the two-stat heals) and high ones more (Soothing Rain, Falling Star).
- Tune what each stat does on how blows land (`STAT_EDGES`, `zone/rules.ts`): a share of the ability's base damage a point, set to
  match the old flat rates at tier 1. An Earthquake's aftershock counts as the Earthquake's base (`engine.ts` blowBase).
- No ability leaves anything worse on a critical (`byHit`, `bySave` with `crit`, `content.ts` `ByLanding`) yet; only Savage Bite and
  Crushing Beak leave something on a save made.
- Merge the hero and enemy ability engines into one effect list (docs/combat-effects-design.md).
- The golden combat recordings (`packages/world/src/zone/golden.test.ts`) are off and not kept in git. Do not record
  or rely on them until the progression and item reworks are finalized (not only the progression-and-item-reworks
  branch merging: more of that work may follow). Then use them for the engine merge above, as the test file says.

## Combat metrics

- Not tallied yet: AP spent (the step's budgets, not its events), and harm from the ground or weather nobody laid
  (it counts as taken, not dealt).
