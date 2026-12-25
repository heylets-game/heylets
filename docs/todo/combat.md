# TODO: Combat

See [TODO.md](../../TODO.md) for how these lists are kept.

## Combat

- Frozen has no sound of its own (it falls back to Stunned's).
- The combat sandbox skips the walks an enemy is made to take (Lured by Siren's Call, Restless): its turn waits on the dev and never reaches ai.ts TURN_STEPS. Run the `always` steps as a sandbox enemy's turn begins.
- Let render/conditions/water_elemental.ts use `LookCtx.shield()` and `camera()` if it needs them; it was being edited for anchors when the hooks were added.
- The dev toolbox's Animations tab plays only the move, so a move that waits on a fight event (`ctx.onEvent`: Destiny claimed, Revitalizing Shanty's regeneration and joiners, Tomfoolery's laughers, Motes of Light's flying mote) shows nothing for it there (Tomfoolery shows a stand-in). Let the toolbox fake the follow-on events.
- The dev toolbox's "clear surfaces" drops everything there is to loot with no event of it (`zone.ts` dev), so the shown state (docs/shown-state.md) keeps the bodies till the update ends, and a dev build warns.
- An enemy that comes into sight (or goes out of it) in a dark cave while someone walks is drawn only once the walk has played out: no event
  tells of it, and a dev build warns `[shown] ... is not on it / there` (docs/shown-state.md rule 3; `eventsSent` and `dark` in `zone/shown.ts`).
- Reloading while a Kraken holds a hero or the mast draws its arm as a long straight beam across the sky for up to a second (`keepHolds` in
  `zone/keepHolds.ts`, `WorldRenderer.setHolding`).
- Squid Toss shows nothing for about a second between the splash and the squid (its `holds`, `zone/playOut.tsx`).
- Words over a head start at the same spot (`WorldRenderer.float`), so "Burning" covers Lighthouse Beam's damage and "Slowed" Chorus's.
- A field that ends within 2.5 s of being drawn keeps its ring until then (`SpellFx.ts` `GRACE`).
- Roll cards fall 2 to 3 s behind in a run of enemy blows, and still roll after "Your turn" (`zone/CombatLog.tsx`).
- A summoned sea turtle's, seagull's and sea monster's blow lands (number, flinch) as it begins, up to 0.3 s before the figure gets there. The
  sea snake's waits for its fangs (`Rig.strikeLands`, `render/figures/`): give the others theirs, reaching out to `Anim.aim`.
- A hero who gains a level on a map fights on at their old level (max HP, abilities) until their bag or logbook changes something or they come
  back onto the map: nothing reads their sheet again when a won fight's XP is paid (`resheet`, `server/zone-room.ts`).
- Starbeam and Lightning Strike draw nothing when aimed at a crate: neither look `things` (`render/moves/looks/aimed.ts`; `AT_THINGS` in `looks/index.ts`).
- `ctx.around` measures from the middle hex of a creature that fills three, not from every hex it stands on as the rules do, so
  Taunt's "!" can miss one that is beside the hero (`zone/moveInput.ts`).
- `pnpm look north_star` shows no rays: the made-up scene (`dev/scenes/made.ts`) stands no enemy beside whoever a blessing that also strikes is for.
