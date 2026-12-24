# Mobile pass: handoff (2026-12-24)

Start here, then read the four area notes beside this file: `bags.md`, `fights.md`, `town.md`, `rooms.md`. `BRIEF.md` is what each agent was told: how to test, what to look for, how to fix.

## What this is
A mobile pass over the game's looks and touch controls: play it as a phone player, fix what is broken. It was stopped part way to be moved to the cloud. The owner has agreed to pushing these branches and wants all four areas merged into one branch, `mobile-pass`. A PR, a merge to main or a deploy has not been asked for.

See `CLOUD.md` for running it away from the Windows computer it was written on.

## Where the work is
Worktrees under `(local worktree) `, each installed, migrated and with its `wrangler.jsonc`. All based on main `c39e338b`. All committed, nothing uncommitted, nothing pushed. No servers or browsers left running.

| Branch and worktree | Port | State |
| --- | --- | --- |
| `mobile-pass` | 5200 | Where the four are to be merged. NONE merged yet. Holds only `c5928c94`, a TODO docs cleanup another session asked for on the owner's behalf, to go out with this work |
| `mobile-bags` | 5201 | Trading works; the pair layout for trade, chests and party packs done; hero sheet not fixed |
| `mobile-fights` | 5202 | Turn bar, banners, turn order, aim buttons done; voyage partly |
| `mobile-town` | 5203 | Menus, creation, hero bar, chat, logbook done; atlas and notice board half done |
| `mobile-rooms` | 5204 | Barely started: pub bar done, shops and fish panels half done and unseen, the rest untouched |

The coordinating session has not reviewed the code or repeated any of the checks: "done" above is each agent's own report.

## Merging the four
A trial merge in the order bags, fights, town, rooms onto `mobile-pass` had no git conflicts, but **the result does not compile as it stands**: bags and fights each added `export const TOUCH_QUERY` to `apps/game/src/client/useMedia.ts` on different lines, so it is there twice, with different values:
- bags: `"(hover: none) and (pointer: coarse)"`
- fights: `"(pointer: coarse)"`

Keep one and check both areas' uses. Clean text merges can hide other clashes of meaning, most likely in the CSS: `hud.css`, `styles.css`, `theme.css`, `slots.css`, and `InventoryScreen`, `ZoneView`, `HutView`, `PubView`. Typecheck the merged result and look at it.

## What is left, in the order suggested
1. Merge the four, settle `TOUCH_QUERY`, typecheck.
2. **Desktop at 1440x900 with a mouse. No agent looked at it after changing shared CSS.**
3. On the merged branch, a whole trade between two phone players, and a trade on a map (never tried).
4. Finish "Half done" in each note, then "Found, not started".
5. Play the rest of rooms: hut, garden, shops, works, stall, fishing, felling, quarry, three of the four table games.
6. "Not checked" in each note: the ship's guns, abandon vote, being downed, two players in a fight, HUD taps on your own turn, tablets, the UI scale setting.
7. Release notes: none written. One `apps/game/release-notes/next/mobile-<area>.md` for each area (or one for the lot), as AGENTS.md says. Bring `docs/todo/ui.md` up to date.
8. Test suites: not run at all. The repo's rule is to run them only when about to open a PR, push to one, or deploy.

No real phone, iOS Safari or real on-screen keyboard has been used by anyone.

## For the owner to decide
- The slim hero bar (off a map, 560px wide and under) now hides the two hands, to make room for buttons a finger can press. Keep it?
- With "Hold to confirm" off, a quick tap in a fight commits an aim with no preview. Change it?

## Testing it
`phone.mjs` drives real headless Chrome as a phone, with real touch events; `smoke.mjs` is a two-player example. Run `npm install` in this folder once (needs only `playwright-core`; it uses the Chrome already installed). Then start a worktree's server from its root: `pnpm --filter @heylets/game exec vite --mode offline --port <port>`.
- `phone.mjs` has a race in signing in a new player; each area's `lib.mjs` retries it, so copy that.
- One server and one browser take about 1.8GB. Free memory was 5GB with nothing running and 4.8GB with three agents going.
- This folder is inside the gitignored `.claude/`, and is not a git worktree. Delete it when the work is done.
