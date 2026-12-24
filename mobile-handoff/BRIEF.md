# Mobile pass: brief for every agent

The owner wants The Harbor of Heylets (`apps/game`) to work properly on phones: how it looks AND how it is touched. Play your area as a phone player, find what is broken, fix it, and show it fixed. Another agent has each of the other areas.

## Your workspace
- Your worktree, branch and port are in your prompt. Installed and migrated already. Edit and commit ONLY there. Never touch the main checkout `the main checkout` itself or another worktree. No push, no PR, no merge, no `git stash`, never link node_modules.
- Read `AGENTS.md` and `docs/todo/ui.md` in it first.
- Dev server, run in the background from the worktree: `pnpm --filter @heylets/game exec vite --mode offline --port <port>`. Stop it (only yours, by its task id) when you finish. The machine is short of memory: one server, one browser at a time, and always close the browser (`finally { await w.close() }`).

## The driver
`mobile-handoff/phone.mjs`: a real headless Chrome as a phone, with real touch events. Read it first, and `smoke.mjs` beside it for two players in a crew. Do not edit `phone.mjs` (others import it); put your scripts and pictures in a folder of your own beside it, named after your area, and import `../phone.mjs`.
- `player()`, `found()`, `join()`, `partyHero()`, `harbor()`, `map(options)`, `go("#pub")`, `api(path, body)`; `/api/dev/*` seeds gold, gear, materials, level (`apps/game/src/server/routes/dev.ts`).
- `tap`, `hold`, `drag`, `pinch`, `hit`, `audit`, `shot`. LOOK at the pictures with Read: the audit only hints. `mid` on `drag` pictures a drag half way.
- `window.__harbor`, `__gqZone`, `__pub`, `__hut` exist in dev, for finding things. Use them to get INTO a state; do the thing under test with fingers.
- Keep each script to about a minute: seed over the API, wait for a condition rather than sleeping, picture several things in one run. 

## Sizes
PORTRAIT 390x844 and SMALL 360x640 first, then LANDSCAPE 844x390 and SMALL_LANDSCAPE 667x330. After changing shared CSS, one look at a desktop size (1440x900, `touch: false`): desktop must look and work as before.

## What to look for
- Off the screen, cut off, covered, overlapping, or impossible to scroll to; anything that cannot be closed.
- Things that need a mouse: hover-only information, right-click, shift-click, wheel, keyboard-only; words that tell a phone player to do those ("Shift-click…").
- Touch faults: drags that scroll the page or are cancelled (`touch-action`, `pointercancel`), taps falling through to the map behind, taps doing something twice, long presses selecting text.
- Targets too small for a finger: aim for 40px or more for main actions, never under about 32px where there is room (a transparent `::after` hit area is fine if neighbours do not overlap). Bag grid squares are the exception.
- Text fields: 16px font or more on touch, or iOS zooms the page; a field must stay visible with the keyboard up (try a height of about 400).
- Rotating the phone with a window open.

## How to fix
- Fix the root cause, in the shared piece where there is one. Reuse what exists: `useMedia.ts` `PHONE_QUERY` = `(max-width: 760px), (max-height: 520px)`, `(pointer: coarse)`, `touchScreen()`, `uiZoom()` (UI is CSS-zoomed; viewport units are `calc(100vh / var(--ui-z, 1))`).
- This is a mobile pass, not a redesign. No gameplay or rule changes, no new mechanics, and do not convert whole windows to the new style. If you must build or rework a piece of UI, use the smooth timber look (`.timber` in theme.css), never pixel frames.
- Match the code's style and comments. Keep edits tight: other agents are editing neighbouring CSS. If the root cause sits in another agent's area, make the smallest fix only if it blocks you, and report it; otherwise just report it.
- Bigger things needing an owner's decision: add a line to `docs/todo/ui.md` rather than guessing. Take off lines you have done.
- NO test suites (vitest): I run them once at the end. If you change behaviour a test covers, update the test. Typecheck before each commit: `pnpm --filter @heylets/game typecheck`.
- Commit in small, named commits, ending with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.
- Release notes: one file, `apps/game/release-notes/next/mobile-<area>.md`, as AGENTS.md says (a `Summary:` line, and one plain line per change a player notices, starting `Phones:` or the area). Keep it true.

## Report back
Finish when your area's checklist has been played through at the sizes above and what is broken is fixed or written down. Then report, briefly:
1. Fixed: each fault, its cause, the commit, and how you saw it fixed (which action by touch, at which size).
2. Found but not fixed, and why.
3. Not checked. Say so plainly; do not imply you tried something you did not.
4. The files of two to four of the most telling after-pictures (full paths).
