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
- Set how strong each trait is at each rarity (`TRAIT_STRENGTH` in `gearstats.ts`): only Swift and Ghostly grow with
  rarity now; every other trait is at its least (Spring heels 1, Thorns 2, Blink 5).
- The Squeeze Box has no ability without a cooldown, so its type bonus (save DC) goes by Bellows Blast. Check that is
  what it should be.
- The two-handed passives (`GEAR_PASSIVES` in `gear.ts`) have only the item card's plain line: the fight log shows
  their share of damage and heals in the roll, but Flanking's advantage, Hooked's Slowed and the rest show only as
  their effect. Tune their numbers (`PASSIVE_TUNING`) once played.
- The item card shows the shield's passive as plain text (`PassiveLine` in `apps/game/src/client/items.tsx`), and the
  fight log does not show the shield's share taken off a hit (`heldCut`, `zone/engine.ts`). Show it there as a
  shield's Bolstered block is.
- `extras_json` on `inventory` and `town_gear` is no longer read or written (always null): drop the column, and
  migration 0075's move of Quick off the mark into it no longer matters.
- The ten new off-hand pieces (Hatch-Cover Shield, Signal Lantern, Lifebuoy, Conch Shell, Spyglass, Bottled Storm,
  Cursed Doubloon, Message in a Bottle, Tambourine, Hand Drum) have no passive and no type bonus yet: the user is
  choosing them.
- 59 bases have no art of their own: each is drawn as an older base (`look`, `drawnAs` in `gear.ts`) with its icon.
  Give each its own icon (`itemArt.ts`) and look on the hero (`render/figures.ts`), then take its `look` away. The
  off-hand ones are drawn as shields until then. The dev labs (FigureLab, WardrobeLab) list them by their own ref,
  so they show nothing there.
- The new bases have no trait pools, like most others (see the trait pools line above).
