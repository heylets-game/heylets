# TODO: Combat

See [TODO.md](../../TODO.md) for how these lists are kept.

## Combat

- Class ability slots can only be changed in the Harbor, but only the logbook says so (its slots are disabled on a map):
  `POST /api/character/ability` (`routes/character.ts`) does not refuse a hero who is on a map.
- Set ability bases (`damage`, `heal` in `packages/world/src/content.ts`; any number) now that growth is a share of them.
  They were left as they were, so at tier 10 low ones do far less than before (Wind's Blessing, Pistol Whip, Restore,
  Armor Crush, Focus Light, Coral Field, most two-stat heals) and high ones more (Soothing Rain, Falling Star; Starbeam was brought from 10 to 7).
- Flasks, ground, and what starts from nothing (Healing Aura, a summon's HP) still grow by flat steps.
- Tune what each stat does on how blows land (`STAT_EDGES`, `zone/rules.ts`): a share of the ability's base damage a point, set to
  match the old flat rates at tier 1. An Earthquake's aftershock counts as the Earthquake's base (`engine.ts` blowBase).
- Vile Splash's poison (and any ground a hero's ability lays with no `ground` of its own but fire) never grows: add its kind to
  `GROWS_WITH_DAMAGE` (`combat.ts`) for it to grow as the ability's damage does, if it should.
- Knocks add a flat bonus of their own on top of 15% of max HP (`combat.ts` knockDamage): a Shove's +1 for every 5 Strength, and
  Peal's, Bellows Blast's and Roar of Thunder's +1 for every 5 Intelligence (`knock` scales in `kit.ts`). Decide whether they stay.
- No ability leaves anything worse on a critical (`byHit`, `bySave` with `crit`, `content.ts` `ByLanding`) yet; only Savage Bite and
  Crushing Beak leave something on a save made.
- Merge the hero and enemy ability engines into one effect list (docs/combat-effects-design.md).
- The golden combat recordings (`packages/world/src/zone/golden.test.ts`) are off and not kept in git. Do not record
  or rely on them until the progression and item reworks are finalized (not only the progression-and-item-reworks
  branch merging: more of that work may follow). Then use them for the engine merge above, as the test file says.

## Combat metrics

- Not tallied yet: AP spent (the step's budgets, not its events), and harm from the ground or weather nobody laid
  (it counts as taken, not dealt).
