# TODO: Gear

See [TODO.md](../../TODO.md) for how these lists are kept.

- Set every profile before migration 0075 reaches production: old gear is re-rolled from whatever profiles are in
  the build that first runs it.
- Re-roll marks 2 and 3 are unreachable now that no migration sets them (0075 marks every row 1): the `fillBare` and `unsmithied` branches in `packages/world/src/reroll.ts` and `apps/game/src/server/db/reroll.ts` can go, once nothing needs them.
- Set the starting clothes' profiles (`GARB_PROFILES` in `gear.ts`): each is empty, so its tier 1 stat points spread
  evenly over all six stats, with no type bonus.
- The trait pools are a first pass, untried in play: the role pools by shape (`TRAIT_ROLES`, `SHAPE_TRAIT_ROLE` in
  `gearstats.ts`), what each slot adds (`SLOT_TRAITS` in `gear.ts`, the named pieces' traits among them) and each class's weapon pool
  (`WEAPON_TRAITS`). Weapons and rings draw from only two or three at uncommon (Healer, Wary, Resolute, Group Therapy).
- The traits that react in a fight (Riposte, Arc of Lightning, Group Therapy, Martyr and the rest: `reactions` in
  `TRAITS`, `zone/traitreactions.ts`) show in the fight log only as the hit, heal or stack they give, named for the
  trait, with no line saying why; Arc of Lightning has no look of its own (whoever it reaches just flinches). Nobody
  has tried them in the browser yet.
- The ten traits added after the pools (Alert, Point blank, Revenge, Last stand, Rest, Immolate, Secret entrance,
  Lifesteal, Stony Skin, Summoner) are tested in `zone/moretraits.test.ts` but not tried in the browser. Rest, Immolate,
  Lifesteal and Stony Skin show in the fight log only as the heal, hit or save they give; Immolate has no look of its own.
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
- Glass, cloth and precious metal (the smith's materials) drop from raiders, the dead, giants and constructs (the same
  chance as iron; precious metal 0.8 of it) and from flotsam crates. The rates are a first pass, untried in play. The
  crates broken in a fight (`CRATE_PAY.finds` in `zone/crates.ts`) do not give them yet.
- The smithy's prices and crafting odds (`SMITHY_TUNING` in `smithy.ts`) are first-pass numbers, untried in play.
