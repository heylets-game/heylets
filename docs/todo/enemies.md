# TODO: Enemies

See [TODO.md](../../TODO.md) for how these lists are kept.

- Tune the per-tier growth once fights at high tiers have been played (`kit.ts` ENEMY_TIER_GROWTH, `rules.ts`
  SCALE_RATES). Set on 2026-12-01 from heroes in common gear with every stat drawn evenly (GARB_PROFILES not set yet);
  measure again when gear profiles favour stats. Only HP, damage and XP
  grow: Defence, potency and saves are the same at every tier.
- The database columns `bestiary.top_level` and `combat_fights.level` hold tiers now; rename them in a migration.
- Heroes have no ice damage yet (`element: "ice"` is only on enemy frost abilities and ice on the ground), so the
  squid's ice weakness only bites from those. Tag a hero ability or item `element: "ice"` when there is one.
