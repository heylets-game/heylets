# TODO: Merging progression-and-item-reworks

See [TODO.md](../../TODO.md) for how these lists are kept.

The plan for getting `progression-and-item-reworks` onto `main` and into a release. Drafted 2026-12-12 from a
first-pass review. Work through the phases in order: each one is the gate for the next. Take a line off when it is done,
and the whole file once the branch has shipped and phase 5 has its own lines elsewhere.

## Where it stands (2026-12-12)

- 742 commits ahead of `main`, none behind. 681 files: +52k, −103k lines (94k of that is the golden snapshot,
  deleted on purpose: see [combat.md](combat.md)).
- `@heylets/world` and `@heylets/game` typecheck clean. Code hygiene is good: no `console.log`, almost no `any`.
- All 66 worktree branches are merged into it and none has uncommitted changes, so nothing is waiting outside it.
- 11 new migrations (0071–0081, folded down from 16 and renumbered after `origin/main`'s 0070_bestiary). Several rewrite player data and cannot be undone (see phase 3).
- About 10 features were built with typecheck only, and three tests are known to fail (see [combat.md](combat.md)).
  The full suites have not been run on the tip.

Decisions only the owner can make are marked **(owner)**: numbers and designs for gameplay are not an agent's call.

## Phase 0: freeze and tidy

- Agree a feature freeze on the branch: from here on only fixes and the work below go in. New abilities, items and
  looks wait for `main`.
- Remove the 66 merged worktrees (see the memory note on removing worktrees on Windows: pnpm's `node_modules` needs
  `rmdir /s /q` from a `.cmd`, then `git worktree prune`). Keep the branches until the merge is done.

## Phase 1: get the tests green

- Run `pnpm --filter @heylets/world test` and `pnpm --filter @heylets/game test` on the tip, once, and write
  the failures down here.
- Fix the known failures: the two Mage tests from eea0826b (Snowstorm biting as a turn starts, Sleet's 3 hexes)
  and Gale's Shove from 0a78e188 (lands on q 1 not q 0). For each, decide whether the test or the rule is wrong
  (owner, where it is a rule).
- Run the tests that were written but never run: the Bard's (`zone.test.ts`), the Mage's ice abilities, the Druid's
  summons, the Warden's Stone Wall and Depth Charge, `classpassives.test.ts`, `moretraits.test.ts`.
- Gate: both suites green on the tip.

## Phase 2: try it in the browser

Work through every "check in the browser" line in [combat.md](combat.md) and [gear.md](gear.md), on the dev server
(`vite --mode offline`), with a second player (`?p=2`) and a phone-sized window. In rough order of risk:

- The fight screen after the engine merge: enemy moves and the fight log, aiming every shape, blinks, summons, reach
  labels and previews, a second player.
- Class passives (Logbook slots at levels 10 and 20, and each level-20 passive in a fight).
- Each class's new abilities: Mage (ice), Rogue (Bait and Switch, Throwing Knife), Druid (sea snake, anemone,
  water elemental), Warden (Stone Wall, Depth Charge), Bard (shanties), and the ability-move groundwork in the
  dev toolbox's Animations tab.
- Gear: traits that react in a fight, the two-handed and off-hand passives, the smithy (raise, craft, stat bars).
- Turn each bug found into a line in its area's file, and fix the ones a player would hit.
- Gate: nothing broken that a player would meet in the first hour.

## Phase 3: the migrations

These run against production data on the first release that holds them, and cannot be taken back.

- **(owner)** Set every gear profile, and the starting clothes' `GARB_PROFILES` in `gear.ts`, before 0075
  reaches production: they re-roll every piece of gear players own from the profiles in that build.
- **(owner)** Decide whether the trait pools, `PASSIVE_TUNING` and `SMITHY_TUNING` need a pass first, or can be tuned
  after (only the profiles are baked into the re-roll).
- Run all 11 migrations, in order, against a copy of production data (0078 in particular, see [names.md](names.md)),
  then log in as a few real heroes and look at their gear, stats and abilities. Check 0071 (stats reset) does what
  players will expect.
- Plan the follow-up named in [names.md](names.md): 0078 shipped again under a new number in the release after.
- Note: merging to `main` deploys staging, so staging's data takes the re-roll at merge time, not at release.

## Phase 4: merge and release

- **(owner)** One squash PR, or a few by area (combat engine, abilities, gear and smithy, ids)? The branch merges
  `main` cleanly either way; splitting means rebuilding branches from it, so one PR with a careful description is
  likely cheaper. Either way the review is of the tip, not commit by commit.
- The notes are drafted and approved: [progression-release-notes.md](progression-release-notes.md) (one summary, 225 lines). Use them as the squash message, after checking for anything merged since. Background, from [release-notes.md](release-notes.md): the branch's ~338 `Release-note:`
  lines are partly out of date or contradict each other. Draft the list as a player would read it, grouped by area,
  plus one `Release-summary:`, for the owner to approve, then merge with
  `gh pr merge --squash --subject "…" --body "Release-note: …"` (or override the squash commit afterwards in
  `release-note-overrides.ts`).
- Open the PR with the checks from phases 1–3 listed; tests run then (as the repo's rules say).
- **(owner, decided)** A short maintenance break for the deploy: 0078 renames columns (`int_stat`, `stone`), so the old
  Worker breaks from the migrate step until the new Worker is live. Announce it, and deploy at a quiet hour.
- Every dev and local D1 must be reset after this merges, the main checkout's dev server included (the migrations were
  renumbered and folded, so a database that ran the old ones will not take the new). Stop the dev server, then from
  the checkout: delete `apps/game/.wrangler/state` and run `pnpm --filter @heylets/game db:migrate:local`.
- After merge: try it on staging, check "Coming next" on its notice board, then the owner tags production.

## Phase 5: refactors after the merge

Each its own PR off `main`, after the release, with no change to how a fight plays. The golden recordings may be
used locally as a before-and-after check for these, if the owner agrees (see [combat.md](combat.md)).

- Split `client/render/figures.ts` (14.2k lines) by creature and by part.
- Pull the fight-event handling and aiming out of `client/ZoneView.tsx` (4.7k lines) into their own modules.
- Make conditions data: `zone/engine.ts` hard-codes what each condition does and is resisted by (`kind === "slowed"`,
  wet puts out burning, `traitOf(unit, "fireproof")`…) and names 13 passives by id (`holds(by, "close_harmony")`).
  A table of condition definitions (what each blocks, clears, is resisted by) and passive hooks would replace most
  of it, as AGENTS.md asks.
- Redraw the lines between `zone/combat.ts`, `zone/kit.ts` and `zone/engine.ts` now that the engine merge is done.
- Give the gear rules clear owners: `gear.ts`, `gearstats.ts`, `smithy.ts`, `breakdown.ts`, `herostats.ts`.
- Move `FightRow` out of `server/metricsRow` into `@heylets/world`, so the metrics page does not import from the server.
- Split `zone/zone.test.ts` (7.1k lines) by class and by system.
