# Notes for agents working on this repo

The game is **The Harbor of Heylets** in `apps/game`, with its rules in `packages/world` and `packages/core`. The [root README](README.md) says how to run it, test it and ship a change; [`apps/game/README.md`](apps/game/README.md) says where each piece of code lives. Read those before changing things. This file only holds what agents have got wrong before.

**[`TODO.md`](TODO.md) lists work still to be done**, an area a file under `docs/todo/`. Read the file for your area before you start, and add a line to it whenever you notice something that needs doing but is not part of your task.

## Build things to be reused

When you design a system or a mechanic, or change one, write it so it can be used again: general, driven by data, not tied to the one case in front of you. Expect that it will be. A new enemy ability, for instance, should be a shape or an effect any ability can take, not code for that enemy alone. That is one example, not the limit of the rule: it holds for everything, from rules and content to the UI, animations, the server and dev tools. Write a one-off only when there is a clear reason to and a clear gain from it, and say what that is in a comment.

## Showing something in the game

Asked to show or play an ability, animation, condition, enemy, piece of gear or sound, run `pnpm look <name>`: it opens in the owner's browser, live and with sound, with nothing to set up. A small scratch file does for anything more particular. `pnpm scene <name> --events` says in words what an ability does. See [`apps/game/dev/scenes/README.md`](apps/game/dev/scenes/README.md).

## Release notes for the notice board

Players read what changed in each release on the Harbor's notice board, and a tab left open on an older build lists the same notes under "What's in this release?" when a newer one is out. **The notes are files in [`apps/game/release-notes/`](apps/game/release-notes/README.md), written in the PR that makes the change.** Writing them is part of every PR that changes the game, and reading them over is part of every release.

How it works (`apps/game/scripts/release-notes.ts`):

- Every `game-v*` tag is a release. Its notes are the file `apps/game/release-notes/<tag>.md`.
- Until a release is cut, each PR's notes sit in a file of its own, `apps/game/release-notes/next/<name>.md`. Cutting the release gathers every `next/` file into the release's file and deletes them.
- A file is a summary and a list: each `- ` line is one line on the board (`- Fishing: a perfect catch pays a little more`), and `Summary:` lines are joined into the release's summary. Headings and `<!-- comments -->` are ignored.
- Above three lines, the board shows the number of changes and the busiest areas, with a Details button for the lines themselves.
- A line that stops being true is fixed by editing the file, before or after the release: the board shows what the file says in whatever build is deployed. No overrides, no hashes.
- A commit since the last tag that changes code that ships (`apps/game/src`, `apps/game/public`, `apps/game/audio`, `apps/game/index.html`, `packages/world/src` or `packages/core/src`, tests left out) and writes no notes file still makes a line, from its subject (or the `Release-note:` lines in its message, if it has old ones). This is a safety net that shows a forgotten change on staging's "Coming next", for whoever cuts the release to keep, reword or delete. Do not rely on it.
- Do not write `Release-note:` or `Release-summary:` lines in commit messages any more: only the safety net reads them. They and `apps/game/scripts/release-note-overrides.ts` only matter for releases cut before the files existed, which are still read out of git. Do not add to either.
- The tag's own message is not read. Neither is the GitHub release: the production deploy writes that from the same notes, so do not edit it by hand.

### When you make a change a player would notice

1. **Add a notes file to your branch**: `apps/game/release-notes/next/<name>.md`, named after your branch or change (`next/fishing-rods.md`). Use your own file, never someone else's: PRs side by side then never conflict. One line per change a player would notice, and one `Summary:` line for the PR (see "Writing the summary" below):
   ```
   Summary: The hut's had a refit, with every tool hung from a rail along the top.

   - Hut: every tool hangs from a rail along the top
   - Fishing: a perfect catch pays a little more
   ```
2. **Keep it true as the branch goes on.** When you change or undo something the file mentions, change its line in the same commit. When a later change refines something the same branch added, say what it is now in the one line; do not add a line for the tweak.
3. **A PR that changes nothing a player can notice** (a refactor, a dev tool, a test helper that lives in `src`) adds no file. The safety net will still list it on staging as a commit's subject; whoever cuts the release deletes that line.
4. **Give the PR a title a player would understand** anyway, as `Area: what changed`: the title is what the safety net shows if the file is forgotten.

### When you cut a release

1. On a checkout of `main` with tags fetched (`git fetch origin --tags`), print what the board will say:
   ```bash
   node --experimental-strip-types apps/game/scripts/release-notes.ts --unreleased
   ```
   The first entry, `next-<sha>`, is the coming release: every `next/` file, then a line for each shipped commit that wrote none. Staging shows the same list on its notice board as "Coming next".
2. Cut it into the release's file, named for the tag you are about to push:
   ```bash
   node --experimental-strip-types apps/game/scripts/release-notes.ts --cut game-v2026.12.20.1
   ```
   This writes `apps/game/release-notes/game-v2026.12.20.1.md` and deletes the `next/` files.
3. Read the file as a player. Every change they would notice since the last tag should have a line, and no line should be about code. Delete safety-net lines for changes a player cannot see. The summary should sum up the whole release in a seafaring voice in one to three sentences: the PRs' `Summary:` lines joined together often run long or repeat themselves, so rewrite them as one.
4. Commit the file to `main` (through a PR, as usual), then tag the commit that has it and push the tag (the README has the naming). The production deploy builds the board from the file, and its last job, "GitHub release notes", writes the tag's GitHub release from the same notes. A release with no lines shows as "Fixes and small changes behind the scenes."

### What a good note looks like

- **Written for players.** Say what they can now do or will now see, not what the code does. "Rename yourself from your hero sheet", not "Add PATCH /api/character/name".
- **One line per change they would notice.** A big PR gets several lines; a fix gets one. Do not list the steps you took.
- **Plain words.** No file names, function names, PR numbers or internal terms. Prefer the plain genre word to a nautical or invented one ("Slowed", not "Becalmed").
- **Start with the area**, one to three words and a colon: `Fishing:`, `Fights:`, `Sea bag:`, `Pub:`. Use an area the board already has where one fits.
- **Short.** One sentence, no full stop needed. If it needs an "and also", it is two notes.
- **A fix says what is right now**, not what was broken in the code: "A dead enemy's hex is free the moment it dies".

### Writing the summary

The summary (`Summary:` in a notes file) is the release's voice on the Harbor's notice board, so it reads like a harbor notice. The lines below it stay plain.

- **Seafaring flavor**, like a friendly harbormaster pinning up the news: "All hands!", "has come ashore", "from keel to masthead", "shuts tight again", "whichever way the wind blows". A touch per sentence is enough; it should still read easily.
- **Name things by their names in the game.** The flavor goes around the facts, never in place of them: "Fights", "Slowed", "the hut", "Chain Lightning", "the sea bag", never a sea word for a rule or a status. A player who reads only the summary should know what changed.
- **One to three sentences for the whole release**, the biggest changes first. Leave the small ones to the lines.
- **Written for players**, like the lines: no code, file names or PR numbers. Full stops are fine here.
- Example: "Twenty-six new hats, tops, breeches and boots have come ashore, some with powers of their own, and every piece of armor looks like its name. Any hero in your party may take the party's boat, and the townsfolk will answer your questions and gossip about the crew."

## Before you commit a game change

- Try it in the browser in local dev first (reload, a second player with `?p=2`, a phone-sized window), and list what you checked in the PR.
- Run `pnpm --filter @heylets/game typecheck` (and the same for `@heylets/world` if you touched the rules).
- **Run the tests only when you are about to open a PR, push to a PR that is open, or deploy**: then
  `pnpm --filter @heylets/game test`, and the same for `@heylets/world` if you touched the rules. Not after each
  change or before each commit: the suites are slow, and several sessions often run on the same machine at once.
- `apps/game/wrangler.jsonc` is local and gitignored. CI writes it from the `WRANGLER_GAME_CONFIG` secret, so a new binding, variable or Durable Object also needs that secret updated by the repo owner before it deploys.
- Pushing a `game-v*` tag, or running `deploy-game.yml` with `target=production`, deploys to production with no
  approval step. Do neither unless you were asked to release. Where a tag cannot be pushed (a cloud session), start the
  release from the workflow with `release` and `commit` (the README has the command).
