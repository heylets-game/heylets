# TODO: Enemies

See [TODO.md](../../TODO.md) for how these lists are kept.

- The database columns `bestiary.top_level` and `combat_fights.level` hold tiers now; rename them in a migration.
- Heroes have no ice damage yet (`element: "ice"` is only on enemy frost abilities and ice on the ground), so the
  squid's ice weakness only bites from those. Tag a hero ability or item `element: "ice"` when there is one.
