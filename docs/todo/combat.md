# TODO: Combat

See [TODO.md](../../TODO.md) for how these lists are kept.

## Combat

- Class ability slots can only be changed in the Harbor, but only the logbook says so (its slots are disabled on a map):
  `POST /api/character/ability` (`routes/character.ts`) does not refuse a hero who is on a map.
- Set ability bases (`damage`, `heal` in `packages/world/src/content.ts`; any number) now that growth is a share of them.
  They were left as they were, so at tier 10 low ones do far less than before (Wind's Blessing, Pistol Whip, Restore,
  Armor Crush, Focus Light, Coral Field, most two-stat heals) and high ones more (Soothing Rain, Starbeam, Falling Star).
- Flasks, ground, and what starts from nothing (Healing Aura, a summon's HP) still grow by flat steps.
- Rework what each of the six stats gives every hero. No stat moves a roll to hit, a save, a save DC, Defence or a critical hit
  any more (`HERO_ROLLS`, `critMultiplier`, `zone/rules.ts`), so in a fight Agility, Dexterity and Wisdom
  only grow the abilities that use them (`STAT_BLURB`, `progression.ts`, says so).
- Merge the hero and enemy ability engines into one effect list (docs/combat-effects-design.md).
- The golden combat recordings (`packages/world/src/zone/golden.test.ts`) are off and not kept in git. Do not record
  or rely on them until the progression and item reworks are finalized (not only the progression-and-item-reworks
  branch merging: more of that work may follow). Then use them for the engine merge above, as the test file says.

## Combat metrics

- Not tallied yet: AP spent (the step's budgets, not its events), and harm from the ground or weather nobody laid
  (it counts as taken, not dealt).
