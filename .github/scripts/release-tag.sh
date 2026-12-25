#!/usr/bin/env bash
# Tags a release on GitHub, for a release started from the Actions tab (deploy-game.yml, `release`).
#
#   release-tag.sh <game-v… tag> <full commit hash>
#
# Refuses anything but a commit of main that has the release's own notes file. A tag that is already on that commit is
# left as it is, so a release whose deploy failed can be started again; one on another commit is never moved.
# Run it in a checkout with the whole history and every tag.
set -euo pipefail

fail() { echo "::error::$1"; exit 1; }

tag="${1:-}"
commit="${2:-}"

[[ "$tag" =~ ^game-v[0-9]{4}\.[0-9]{2}\.[0-9]{2}(\.[0-9]+)?$ ]] || fail "'$tag' is not a release name: game-vYYYY.MM.DD, or with a suffix for a second one that day"
[[ "$commit" =~ ^[0-9a-f]{40}$ ]] || fail "commit has to be the full hash of the commit to release, not '$commit'"
git cat-file -e "$commit^{commit}" 2>/dev/null || fail "there is no commit $commit"
git merge-base --is-ancestor "$commit" origin/main || fail "$commit is not on main"
notes="apps/game/release-notes/$tag.md"
git cat-file -e "$commit:$notes" 2>/dev/null || fail "$commit has no $notes: cut the release's notes and merge them first"

if on="$(git rev-parse -q --verify "refs/tags/$tag^{commit}")"; then
  [ "$on" = "$commit" ] || fail "$tag is already on $on, and a release's tag is never moved"
  echo "$tag is on $commit already"
else
  git tag "$tag" "$commit"
  git push origin "refs/tags/$tag"
  echo "Tagged $commit as $tag"
fi
