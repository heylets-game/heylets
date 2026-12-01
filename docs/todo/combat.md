# TODO: Combat

See [TODO.md](../../TODO.md) for how these lists are kept.

## Combat

- Class ability slots can only be changed in the Harbor, but only the logbook says so (its slots are disabled on a map):
  `POST /api/character/ability` (`routes/character.ts`) does not refuse a hero who is on a map.
- Merge the hero and enemy ability engines into one effect list (docs/combat-effects-design.md).
- The golden combat recordings (`packages/world/src/zone/golden.test.ts`) are off and not kept in git. Do not record
  or rely on them until the progression and item reworks are finalized (not only the progression-and-item-reworks
  branch merging: more of that work may follow). Then use them for the engine merge above, as the test file says.

## Combat metrics

- Not tallied yet: AP spent (the step's budgets, not its events), and harm from the ground or weather nobody laid
  (it counts as taken, not dealt).
