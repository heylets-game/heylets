# TODO: Enemies

See [TODO.md](../../TODO.md) for how these lists are kept.

- The database columns `bestiary.top_level` and `combat_fights.level` hold tiers now; rename them in a migration.
- Heroes have no ice damage yet (`element: "ice"` is only on enemy frost abilities and ice on the ground), so the
  squid's ice weakness only bites from those. Tag a hero ability or item `element: "ice"` when there is one.
- Giant Wolverine: its AI does not yet prefer to cut whoever it is mauling (Deep Cuts is valued like any other hit).
- Huntsman Spider: Skitter is only judged where the spider stands (it needs the AP it really has), so it never plans a walk then a Skitter.
- Shambler: a vine wall also blocks the Shambler's own side.
- Skeleton Archer: its HP, defence and the Piercing Arrow's numbers (Star Lance's) were picked to match the Archer and the Orbweaver and want a look.
- Grave Hulk: its HP, defence and the damage of each ability were picked (Slam as a Tarantula Bite, Roar moderate, Desiccation as a Star Lance) and want a look. Its AI values Desiccation for the heroes it catches, not the water it dries. The Frozen dead's heavy slot is still empty.
- Specter: its HP, defence, damage and the drains' sizes (2 Vitality and 3 Strength a stack at tier 1, grown with tier as damage is) were picked and want a look, as does how big a Vitality Drain gets against heroes' Vitality at high tiers. Its AI values Terrifying Visage like any other save, not by who it can keep in sight after.
