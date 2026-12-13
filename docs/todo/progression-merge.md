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
- About 10 features were built with typecheck only and still need a browser check (phase 2). Both test suites are
  green on the tip (phase 1).

Decisions only the owner can make are marked **(owner)**: numbers and designs for gameplay are not an agent's call.

## Phase 0: freeze and tidy

- Agree a feature freeze on the branch: from here on only fixes and the work below go in. New abilities, items and
  looks wait for `main`.
- Remove the 66 merged worktrees (see the memory note on removing worktrees on Windows: pnpm's `node_modules` needs
  `rmdir /s /q` from a `.cmd`, then `git worktree prune`). Keep the branches until the merge is done.

## Phase 1: get the tests green (done 2026-12-12)

Both suites green on the tip after the new-enemies merge (world 1940 pass, game 815 pass). Re-run them once more
right before opening the PR. Gale's ranged Shove now goes along the exact line, and the dealer's glut test asks
for more than 120 of 200 boards (the rule gives about 70%; the owner kept the numbers), both 2026-12-12.

## Phase 2: try it in the browser (done)

The owner has been checking everything in the browser as it was built (2026-12-12).

## Phase 3: the migrations (done)

- The gear profiles are set (the owner, 2026-12-12); the starting clothes keep an even spread on purpose.
- The trait pools, `PASSIVE_TUNING` and `SMITHY_TUNING` can be tuned after the release.
- No run against a copy of production data (the owner's call): look at a few heroes on staging after the merge,
  since merging to `main` deploys staging and its data takes the re-roll then.
- Still to plan, after the release: the follow-up to 0078 named in [names.md](names.md).

## Phase 4: merge and release

- One squash PR for the whole branch (the owner, 2026-12-12).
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
