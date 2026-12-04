# TODO: Gear

See [TODO.md](../../TODO.md) for how these lists are kept.

- Set every profile before migration 0074 reaches production: old gear is re-rolled from whatever profiles are in
  the build that first runs it.
- Set the starting clothes' profiles (`GARB_PROFILES` in `gear.ts`): each is empty, so its tier 1 stat points spread
  evenly over all six stats, with no type bonus.
- Set the trait pools for every weapon and base, per rarity (`traits` on each profile in `gear.ts`; every piece above
  common has one trait, drawn from the pool for its rarity). Only the bases named for their trait have a pool (the
  Stoker's Apron, Springheel Boots and the like, each from the rarity its trait came at before); every other piece has
  none, so it rolls no trait at all until it has one. Healer, Far range, Wary, First strike and Resolute are in no pool
  yet; each has the least rarity it comes at (`from` in `TRAITS`), so a pool can name it from uncommon up.
- Set how strong each trait is at each rarity (`TRAIT_STRENGTH` in `gearstats.ts`): only Swift, Ghostly, Healer and
  Far range grow with rarity now; every other trait is at its least (Spring heels 1, Thorns 2, Blink 5).
- The Squeeze Box has no ability without a cooldown, so its type bonus (save DC) goes by Bellows Blast. Check that is
  what it should be.
- The two-handed passives (`GEAR_PASSIVES` in `gear.ts`) have only the item card's plain line: the fight log shows
  their share of damage and heals in the roll, but Flanking's advantage, Hooked's Slowed and the rest show only as
  their effect. Tune their numbers (`PASSIVE_TUNING`) once played.
- The item card shows the shield's passive as plain text (`PassiveLine` in `apps/game/src/client/items.tsx`). The fight
  log shows the shield's share taken off a hit (the hit event's `cut`), but not off what Burning, poison or the ground
  does (`tick` in `zone/engine.ts` has no `cut` yet).
- `extras_json` on `inventory` and `town_gear` is no longer read or written (always null): drop the column, and
  migration 0075's move of Quick off the mark into it no longer matters.
- The new off-hand passives (Lamplight, Man Overboard, Hard Shell, Far Sight, Static Charge, Davy Jones' Due, Second
  Wind, Keep the Beat) show in the fight log only through their effects. Static Charge fires on an enemy walking beside the
  holder, not one that leaps, is pushed or is pulled there. A critical failure on catching the edge of a drop does not
  count for Davy Jones' Due or Second Wind (combat.ts rolls that save itself, not through saveRoll).
- The box figure (the dev-only blocky look) has no look of its own for the 59 bases added with the gear shapes: tops
  are a plain block of their cloth (`blockyTop`), other pieces fall back to an older base's box look or none. The
  low-poly figure draws each of them.
- The new bases have no trait pools, like most others (see the trait pools line above).
