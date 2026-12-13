# TODO: Release notes

See [TODO.md](../../TODO.md) for how these lists are kept.

- The notes are files in `apps/game/release-notes/` now (2026-12-12), but only on progression-and-item-reworks: they
  reach `main` with its merge. Until then, work branched off `main` still writes `Release-note:` lines (main's script
  reads git only); once the files are on `main`, those commits still show in "Coming next" as the safety net's lines,
  to be checked when the release is cut.
- progression-and-item-reworks: bring its notes file up to date before it merges (see
  [progression-merge.md](progression-merge.md), phase 4).
- The first release cut with `--cut`: check that its file reads right on staging's board and in the GitHub release.
