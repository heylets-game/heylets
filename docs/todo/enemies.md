# TODO: Enemies

See [TODO.md](../../TODO.md) for how these lists are kept.

- The bestiary (`packages/world/src/bestiary.ts`) builds an enemy's passive lines by hand: its regen line is there,
  but weaknesses are not. Have it use `enemyTraits(def)` (`packages/world/src/enemytraits.ts`, unused so far) for
  weaknesses (`weakTo`) and regeneration, so the squid's "Weak to fire and ice" shows on its page. (Also noted against PR #660, branch
  `claude/sparring-ring-mechanics-647bb6`.)
- Set each enemy ability's own growth where it should differ from the rest: every one grows with tier at the default
  rate now (`scales` in `packages/world/src/zone/enemyabilities.ts`, rates in `rules.ts` SCALE_RATES), and each enemy's
  HP at ENEMY_TIER_GROWTH.hp unless its entry sets `hpGrowth`.
- Tune the per-tier growth once fights at high tiers have been played (`kit.ts` ENEMY_TIER_GROWTH, `rules.ts`
  SCALE_RATES). Set on 2026-12-01 from heroes in common gear with every stat drawn evenly (GARB_PROFILES not set yet);
  measure again when gear profiles favour stats. Only HP, damage and XP
  grow: Defence, potency and saves are the same at every tier.
- The database columns `bestiary.top_level` and `combat_fights.level` hold tiers now; rename them in a migration.
- Heroes have no ice damage yet (`element: "ice"` is only on enemy frost abilities and ice on the ground), so the
  squid's ice weakness only bites from those. Tag a hero ability or item `element: "ice"` when there is one.
