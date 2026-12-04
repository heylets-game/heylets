# TODO: Release notes

See [TODO.md](../../TODO.md) for how these lists are kept.

- A `Release-note: skip` on any one commit in a PR hides the whole squash-merged PR from the notice board (Atlas #500,
  class abilities #494, the enemy rework #650 all needed overrides). Make `skip` apply only to its own `* subject`
  section of a squash message in `apps/game/scripts/release-notes.ts`, or have CI flag a PR whose branch has a `skip`.
- The progression-and-item-reworks branch has about 338 `Release-note:` lines (no `skip` among them), and some are no longer true: every
  "Gear: a … leans to …, with extras to …" line (gear has no extras now), "a piece's special power… pays for itself
  out of the piece's stat points" and "common pieces have no traits, and the strongest traits only come on the
  rarest gear" (no trait budget; one trait per piece above common), and the shields' lines (they have the Shield
  passive in place of their extras). Some contradict a later line (Chain Lightning, Hornpipe's Rally, the Lively Shanty (0dcee7bb says it grows with Intelligence; 04de482b makes it a flat 10%), falls and knocks (0dcee7bb says a share of max HP; 71a4c197 grows them with whoever caused them), the sunken
  sailors, the fire bomb, Dexterity's critical hits, ice on the ground growing with the map's tier: the save
  against it never grows now). Pushed commits can't be reworded, so when the branch merges, write the notes yourself
  (`gh pr merge --squash --subject "…" --body "Release-note: …"`), or override the squash commit in
  `apps/game/scripts/release-note-overrides.ts` before the release is tagged.
  Also leave off "Gear: no more leftover extras column" (dropping `extras_json`, migration 0078): nothing a player sees.
