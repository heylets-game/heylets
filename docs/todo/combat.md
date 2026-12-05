# TODO: Combat

See [TODO.md](../../TODO.md) for how these lists are kept.

## Combat

- Set ability bases (`damage`, `heal` in `packages/world/src/content.ts`; any number) now that growth is a share of them.
  Armor Crush, Focus Light, Constellation, Coral Burst, Cleave, Chain Lightning and Starbeam have been set; the rest
  were left as they were, so at tier 10 low ones do far less than before (Wind's Blessing, Pistol Whip, Restore,
  Coral Field, the two-stat heals) and high ones more (Soothing Rain, Falling Star).
- Tune what each stat does on how blows land (`STAT_EDGES`, `zone/rules.ts`): a share of the ability's base damage a point, set to
  match the old flat rates at tier 1. An Earthquake's aftershock counts as the Earthquake's base (`engine.ts` blowBase).
- Merge the hero and enemy ability engines into one engine (docs/combat-effects-design.md: the plan, its phases, and
  the decisions R1–R8 and C1–C5, settled 2026-12-04). Phases 1 to 4 and step 1 of phase 5 (enemy abilities written as
  specs) are done on the progression-and-item-reworks branch. Left: phase 5 steps 2 and 3 (the heroes' TACTICS
  written as specs, and the client's targeting and previews moved off Tactic's flags: check every shape in the
  browser), then phase 6 (docs).
- The golden combat recordings (`packages/world/src/zone/golden.test.ts`) are off and not kept in git. Do not record
  or rely on them for balance work until the progression and item reworks are finalized (not only the
  progression-and-item-reworks branch merging: more of that work may follow). The one exception, agreed on
  2026-12-04, is the engine merge above: it records them locally as a before-and-after check, recording again after
  each merge from progression-and-item-reworks.
