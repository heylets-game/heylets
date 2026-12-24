# TODO: Combat

See [TODO.md](../../TODO.md) for how these lists are kept.

## Combat

- Frozen comes from the Mage's Snowstorm and Sleet, as a second save (`Inflict` `resist`, DC 1, 2 on a critical fail)
  after a failed one. An ability's DC as the client shows it before use is the first save's, and leaves Sheer Cold's +2
  on the second out; Frozen has no sound of its own (it falls back to Stunned's).
- A blink (Phase Treads, Smuggler's Route) still goes past a wall or a mine: only a leap is stopped by them.
- A crewmate's hero sheet (`client/HeroSheet.tsx`) works out their max HP from gear alone: `PublicHero` carries no
  passive loadout, so a class passive's `extras` don't show there.
- Set ability bases (`damage`, `heal` in `packages/world/src/content.ts`; any number) now that growth is a share of them.
  Armor Crush, Focus Light, Constellation, Coral Burst, Cleave, Chain Lightning and Starbeam have been set; the rest
  were left as they were, so at tier 10 low ones do far less than before (Wind's Blessing, Pistol Whip, Restore,
  Coral Field, the two-stat heals) and high ones more (Soothing Rain, Falling Star).
- Tune what each stat does on how blows land (`STAT_EDGES`, `zone/rules.ts`): a share of the ability's base damage a point, set to
  match the old flat rates at tier 1. An Earthquake's aftershock counts as the Earthquake's base (`engine.ts` blowBase).
- The golden combat recordings (`packages/world/src/zone/golden.test.ts`) are off and not kept in git. Do not record
  or rely on them for balance work until the progression and item reworks are finalized (not only the
  progression-and-item-reworks branch merging: more of that work may follow). The one exception, agreed on
  2026-12-04, was the engine merge (now built): it recorded them locally as a before-and-after check. A later
  refactor that must not change a fight may do the same, locally, if the owner agrees.
- The combat sandbox skips the walks an enemy is made to take (Lured by Siren's Call, Restless): its turn waits on the dev and never reaches ai.ts TURN_STEPS. Run the `always` steps as a sandbox enemy's turn begins.
- Let render/conditions/water_elemental.ts use `LookCtx.shield()` and `camera()` if it needs them; it was being edited for anchors when the hooks were added.
- The dev toolbox's Animations tab plays only the move, so a move that waits on a fight event (`ctx.onEvent`: Destiny claimed, Revitalizing Shanty's regeneration and joiners, Tomfoolery's laughers, Motes of Light's flying mote) shows nothing for it there (Tomfoolery shows a stand-in). Let the toolbox fake the follow-on events.
- The dev toolbox's "clear surfaces" drops everything there is to loot with no event of it (`zone.ts` dev), so the shown state (docs/shown-state.md) keeps the bodies till the update ends, and a dev build warns.
- An enemy that comes into sight (or goes out of it) in a dark cave while someone walks is drawn only once the walk has played out: no event
  tells of it, and a dev build warns `[shown] ... is not on it / there` (docs/shown-state.md rule 3; `eventsSent` and `dark` in `zone/shown.ts`).
- Reloading while a Kraken holds a hero or the mast draws its arm as a long straight beam across the sky for up to a second (`keepHolds` in
  `ZoneView.tsx`, `setHolding` in `WorldRenderer.ts`).
- Squid Toss shows nothing for about a second between the splash and the squid (its `holds`, `zone/playOut.tsx`).
- Words over a head start at the same spot (`WorldRenderer.float`), so "Burning" covers Lighthouse Beam's damage and "Slowed" Chorus's.
- A field that ends within 2.5 s of being drawn keeps its ring until then (`SpellFx.ts` `GRACE`).
- Roll cards fall 2 to 3 s behind in a run of enemy blows, and still roll after "Your turn" (`zone/CombatLog.tsx`).
- A summoned sea turtle's, seagull's and sea monster's blow lands (number, flinch) as it begins, up to 0.3 s before the figure gets there. The
  sea snake's waits for its fangs (`Rig.strikeLands`, `render/figures/`): give the others theirs, reaching out to `Anim.aim`.
- A band killed to the last by the blow that would have opened the fight pays no XP and never counts as a fight: `engage` (`zone.ts`) finds
  nobody of it standing and returns before there is an encounter to `settle`.
- A hero who gains a level on a map fights on at their old level (max HP, abilities) until their bag or logbook changes something or they come
  back onto the map: nothing reads their sheet again when a won fight's XP is paid (`resheet`, `server/zone-room.ts`).
