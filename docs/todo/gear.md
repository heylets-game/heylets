# TODO: Gear

See [TODO.md](../../TODO.md) for how these lists are kept.

- Set every profile before migration 0074 reaches production: old gear is re-rolled from whatever profiles are in
  the build that first runs it.
- Set the starting clothes' profiles (`GARB_PROFILES` in `gear.ts`): each is empty, so its tier 1 stat points spread
  evenly over all six stats, with no type bonus.
- Set the trait pools for every weapon and base, per rarity (`traits` on each profile in `gear.ts`; every piece above
  common has one trait, drawn from the pool for its rarity). No piece has a pool yet, so only the 14 bases named for
  their trait (`trait` on the base: Springheel Boots, Stoker's Apron and the like, which always have it) roll one.
  Each trait comes only from its least rarity (`from` in `TRAITS`) to its rarest (`upTo`); a pool that names it
  outside those passes it over.
- The traits that react in a fight (Riposte, Arc of Lightning, Group Therapy, Martyr and the rest: `reactions` in
  `TRAITS`, `zone/traitreactions.ts`) show in the fight log only as the hit, heal or stack they give, named for the
  trait, with no line saying why; Arc of Lightning has no look of its own (whoever it reaches just flinches). Nobody
  has tried them in the browser yet.
- The two-handed passives (`GEAR_PASSIVES` in `gear.ts`) have only the item card's plain line: the fight log shows
  their share of damage and heals in the roll, but Flanking's advantage, Hooked's Slowed and the rest show only as
  their effect. Tune their numbers (`PASSIVE_TUNING`) once played.
- The item card shows the shield's passive as plain text (`PassiveLine` in `apps/game/src/client/items.tsx`).
- The new off-hand passives (Lamplight, Man Overboard, Hard Shell, Far Sight, Static Charge, Davy Jones' Due, Second
  Wind, Keep the Beat) show in the fight log only through their effects.
- The box figure (the dev-only blocky look) has no look of its own for the 59 bases added with the gear shapes: tops
  are a plain block of their cloth (`blockyTop`), other pieces fall back to an older base's box look or none. The
  low-poly figure draws each of them.
- The shops roll gear at a hero's island tier (`characters.island_tier`, world `zone/clearing.ts`), which no screen
  shows yet and the dev tools cannot set: a dev testing the shops sees tier 1 gear until they clear a landfall.
