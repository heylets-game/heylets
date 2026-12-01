# TODO: Enemies

See [TODO.md](../../TODO.md) for how these lists are kept.

- The bestiary (`packages/world/src/bestiary.ts`) builds an enemy's passive lines by hand (its regen line among them).
  Have it use `enemyTraits(def)` (`packages/world/src/enemytraits.ts`) for weaknesses (`weakTo`) and regeneration,
  so the squid's "Weak to fire and ice" and "Mends in water" show on its page. (Also noted against PR #660, branch
  `claude/sparring-ring-mechanics-647bb6`.)
- Adjust scaling for enemy abilities: how each one's numbers grow with level (`scales` in
  `packages/world/src/zone/enemyabilities.ts`, rates in `rules.ts` SCALE_RATES).
- Heroes have no ice damage yet (`element: "ice"` is only on enemy frost abilities and ice on the ground), so the
  squid's ice weakness only bites from those. Tag a hero ability or item `element: "ice"` when there is one.
