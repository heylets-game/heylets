# Release notes

What players read on the Harbor's notice board, kept as files and edited like any other file. A note that stops being
true is fixed by changing its line.

- `next/<name>.md`: what one PR brings. Every PR that changes something a player can notice adds its own file here,
  named after the branch or the change (`next/fishing-rods.md`), so PRs side by side never touch the same file. Change
  it as the PR changes; delete it if the change is dropped.
- `game-v….md`: a released version's notes. Made when the release is cut, from every `next/` file. It can still be
  corrected after the release ships: the board shows what the file says in whatever build is deployed.

A file is a summary and a list:

```
Summary: The hut's had a refit, with every tool hung from a rail along the top.

- Hut: every tool hangs from a rail along the top
- Fishing: a perfect catch pays a little more
```

Each `- ` line is one line on the board, starting with its area and a colon. `Summary:` lines are joined into the
release's summary. Headings and `<!-- comments -->` are ignored. [AGENTS.md](../../../AGENTS.md#release-notes-for-the-notice-board)
says what a good line and a good summary look like, and how a release is cut.

Releases cut before these files existed have none here: their notes are read out of git, from commit subjects and
`Release-note:` lines, and corrected in `scripts/release-note-overrides.ts` (see `scripts/release-notes.ts`).
