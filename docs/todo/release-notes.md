# TODO: Release notes

See [TODO.md](../../TODO.md) for how these lists are kept.

- The progression-and-item-reworks branch has about 338 `Release-note:` lines (no `skip` among them), and some are no longer true: every
  "Gear: a … leans to …, with extras to …" line (gear has no extras now), "a piece's special power… pays for itself
  out of the piece's stat points" and "common pieces have no traits, and the strongest traits only come on the
  rarest gear" (no trait budget; one trait per piece above common), and the shields' lines (they have the Shield
  passive in place of their extras). Some contradict a later line (Chain Lightning, Hornpipe's Rally, the Lively Shanty (0dcee7bb says it grows with Intelligence; 04de482b makes it a flat 10%), falls and knocks (0dcee7bb says a share of max HP; 71a4c197 grows them with whoever caused them), the sunken
  sailors, the fire bomb, Dexterity's critical hits, ice on the ground growing with the map's tier: the save
  against it never grows now). Pushed commits can't be reworded, so when the branch merges, write the notes yourself
  (`gh pr merge --squash --subject "…" --body "Release-note: …"`), or override the squash commit in
  `apps/game/scripts/release-note-overrides.ts` before the release is tagged.
  Also leave off "Dev toolbox: skip voyages straight to the island" and "Atlas: on a phone the dev buttons ask first"
  (dev tools: nothing a player sees).
  Also leave off "Gear: no more leftover extras column" (the `extras_json` column, never made now): nothing a player sees.
  Also leave off every "Combat engine: …" commit (the hero and enemy engine merge, docs/combat-effects-design.md):
  each changes how the code is written, not what a player sees, except where its own `Release-note:` line says so.
  f8a4473a's line is wrong: write it as "Gear: Point Blank adds its damage to every ranged ability at an enemy beside
  you, as its text says" (it is a two-handed weapon's passive, not Scattershot's alone).
  5b24d05f's line says Bright Beacons makes lit enemies save with disadvantage; it is attacks now (Sage, level 5):
  "Sage: at level 5, choose Light of Rebuke (enemies that hurt you must save or be lit with Guiding Light) or Bright
  Beacons (enemies lit by Guiding Light glow in the dark and attack with disadvantage)".
  d5c2b092's second line names the Paladin's new cone "Blind"; it is Blinding Light now: "Paladin: Blinding Light, a
  cone of light that leaves enemies Blinded: worse attacks and shorter reach".
  19cf5932 ("Warlock: Summon Young Kraken") and 1f79d3da ("… Summon Sea Monster in place of the young kraken") are
  one change: write them as a single line, "Warlock: Summon Sea Monster, a heap of eyes and tentacles over three hexes
  that lashes two enemies at once" (there never was a young kraken a player saw).
