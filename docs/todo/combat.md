# TODO: Combat

See [TODO.md](../../TODO.md) for how these lists are kept.

## Combat

- Browser check of the ability-move and condition-look groundwork (`render/moves`, `render/conditions`, `render/fx`, the dev
  toolbox's Animations tab): it was built with typecheck only. Play a test move, an area save together, a lasting
  look and a condition look on a walking, knocked and dying unit.
- Fill the class passive pools (`PASSIVE_POOLS`, `CLASS_PASSIVES` in `packages/world/src/classpassives.ts`): two
  options per class at levels 5, 10, 15 and 20, written as `PassiveDef`s. Done: level 5 for every class; level 10 for the Paladin and the Mage. Check the Logbook's
  "Class passives" section in the browser (it was built with tests only).
- Frozen comes from the Mage's Snowstorm and Sleet, as a second save (`Inflict` `resist`, DC 1, 2 on a critical fail)
  after a failed one. An ability's DC as the client shows it before use is the first save's, and leaves Sheer Cold's +2
  on the second out; Frozen has no sound of its own (it falls back to Stunned's).
- Check the Mage's ice abilities in the browser (built 2026-12-10 with typechecks only, tests written but not run):
  the Snowstorm's falling snow and its blows played as the weather's, the three new icons, Sleet's lob and ice, Ice
  Armor's ward, and the Resolute condition's badge and text.
- Check the Rogue's Bait and Switch in the browser (built 2026-12-10 with typechecks and its own tests only): aiming at
  an ally or an enemy (green or red, with the hex you would end up on in violet), the swap's two puffs, its icon,
  and a click on a hex an ally and an enemy share.
- Two of the Mage's tests fail on their own commit (eea0826b), seen 2026-12-10: "Snowstorm: bites once as an enemy's
  turn starts in it…" and "Sleet: 3 hexes up to 5 off, saved against…" in `packages/world/src/zone/zone.test.ts`.
- Check the Rogue's Throwing Knife in the browser: its icon, the knife's flight (it borrows the arrow's for now), and
  its range in the tooltip growing with throw range.
- Check the Druid's Summon Sea Snake, Sea Anemone and Water Elemental Form in the browser (built 2026-12-10 with
  typechecks and their own tests only): the snake's figure and slither, the anemone on its hex (it should show round
  whoever stands on it), the water elemental drawn in place of a hero in the form and back again when it ends, the form's
  HP shown as a shield, the seven new icons, and Whirlpool's and Water Whip's effects.
- Check the Warden's Stone Wall (laid hex by hex: right-click and a click on a laid hex take one back, Enter goes early) and Depth Charge in the browser (built 2026-12-10 with typechecks and their own
  tests only): the wall drawn as one run of stone from hex to hex with piers and merlons (on flat ground and over a
  slope), the mine's figure, its icon and its lob, its blast when an enemy is shoved into it, and the mines going when
  the fight ends.
- A blink (Phase Treads, Smuggler's Route) still goes past a wall or a mine: only a leap is stopped by them.
- Check the Bard's Revitalizing Shanty, Tomfoolery and Go for it! in the browser (built 2026-12-10 with typechecks
  only; their tests in `zone.test.ts` not run yet): the three icons, the swaying green notes, the "Ha!" over each
  hero who laughs, "+2 AP" as a Spurred hero's turn starts, and the Join tooltip.
- A crewmate's hero sheet (`client/HeroSheet.tsx`) works out their max HP from gear alone: `PublicHero` carries no
  passive loadout, so a class passive's `extras` don't show there.
- Set ability bases (`damage`, `heal` in `packages/world/src/content.ts`; any number) now that growth is a share of them.
  Armor Crush, Focus Light, Constellation, Coral Burst, Cleave, Chain Lightning and Starbeam have been set; the rest
  were left as they were, so at tier 10 low ones do far less than before (Wind's Blessing, Pistol Whip, Restore,
  Coral Field, the two-stat heals) and high ones more (Soothing Rain, Falling Star).
- Tune what each stat does on how blows land (`STAT_EDGES`, `zone/rules.ts`): a share of the ability's base damage a point, set to
  match the old flat rates at tier 1. An Earthquake's aftershock counts as the Earthquake's base (`engine.ts` blowBase).
- Check the fight screen in the browser after the engine merge (docs/combat-effects-design.md, built 2026-12-04 with
  typechecks and tests only): enemy moves and the fight log since events name abilities by id, and aiming every shape,
  a blink (Smuggler's Route carrying an ally, Tactical Retreat), a summon, Chart a Course, North Star, the Constellation,
  Stone Wall and Soothing Rain, with their reach labels and previews, and a second player.
- The golden combat recordings (`packages/world/src/zone/golden.test.ts`) are off and not kept in git. Do not record
  or rely on them for balance work until the progression and item reworks are finalized (not only the
  progression-and-item-reworks branch merging: more of that work may follow). The one exception, agreed on
  2026-12-04, was the engine merge (now built): it recorded them locally as a before-and-after check. A later
  refactor that must not change a fight may do the same, locally, if the owner agrees.
- Gale (0a78e188): its test "a Shove reaches enemies within 5 hexes…" fails on its own commit: the shoved enemy ends at q 1, r 10, not q 0, r 10 (knocked back along a different line than the test expects).
- The combat sandbox skips the walks an enemy is made to take (Lured by Siren's Call, Restless): its turn waits on the dev and never reaches ai.ts TURN_STEPS. Run the `always` steps as a sandbox enemy's turn begins.
- Deflect's ricochet (a `hit` with what "deflect") is drawn by the Deflect move (render/moves/deflect.ts) through `ctx.onEvent`, for as long as the Warden holds Deflecting. Move it into render/conditions/deflecting.ts with `LookCtx.onEvent` (a bearer from any source would then show it), and likewise let render/conditions/water_elemental.ts use `LookCtx.shield()` and `camera()` if it needs them; both files were being edited for anchors when the hook was added.
- The dev toolbox's Animations tab plays only the move, so a move that waits on a fight event (`ctx.onEvent`: Destiny claimed, Deflect's ricochet, Revitalizing Shanty's regeneration and joiners, Tomfoolery's laughers, Motes of Light's flying mote) shows nothing for it there (Tomfoolery shows a stand-in). Let the toolbox fake the follow-on events.
