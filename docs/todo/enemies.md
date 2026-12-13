# TODO: Enemies

See [TODO.md](../../TODO.md) for how these lists are kept.

- The database columns `bestiary.top_level` and `combat_fights.level` hold tiers now; rename them in a migration.
- Heroes have no ice damage yet (`element: "ice"` is only on enemy frost abilities and ice on the ground), so the
  squid's ice weakness only bites from those. Tag a hero ability or item `element: "ice"` when there is one.
- Giant Wolverine: a browser check of its model, the three moves and the Deep Cuts look; its AI does not yet prefer to cut whoever it is mauling (Deep Cuts is valued like any other hit).
- Huntsman Spider: a browser check of its model, its bite, the Skitter run (gait, afterimages) and the Venom look; Skitter is only judged where the spider stands (it needs the AP it really has), so it never plans a walk then a Skitter.
- Shambler: a browser check of its model (anchors, the "eyes" glow), the three moves, the lasting vine wall (grow in, wither) and the Lashing Tendrils look (writhing strands, whips); the wall is drawn once the fight has played out, not as the roots erupt (the move lays its own copy meanwhile); a vine wall also blocks the Shambler's own side.
- Skeleton Archer: a browser check of its model (the hood, mantle and quiver are placed by eye; the bow is the Archer's), its Volley draw, and the Piercing Arrow move; its HP, defence and the Piercing Arrow's numbers (Star Lance's) were picked to match the Archer and the Orbweaver and want a look.
