# TODO: Charters and old names

See [TODO.md](../../TODO.md) for how these lists are kept.

## Charters

- Lodestones are shown to players as charters, but the internal names and stored kinds still say lodestone
  (`consumables.kind`, `town_tabs.kind`, `atlas_nodes.stone`, the `lodebearing` mod id, file and export names). They
  could be renamed, with a data migration.

## Old names

- Rename every old id to what players see, in one go, once no other branch is open (it touches nearly every file):
  the class ids (`qa_paladin`, `devops_mage`, `sre_warden`…), `int_stat`, `lodestone` (above), weapon, base and
  ability ids that don't match their names (`pager_axe`, `greatsword`, `tome`, `daggers`, `flute`, `accordion`,
  `maul`, `firewall`, `hardhat`, `butt_stroke`, `encore`, and `raise_guard`/`against_the_waves`, which are swapped),
  and the `@gantt-quest/*` package names. Plan: one old → new table approved first; a script rewrites the code; one
  migration rewrites every stored id (characters, inventory, town chest, huts, ability picks, `zones.state_json`,
  runs, content overrides, starting-clothes icons, stat JSON keys, the `int_stat` column); the server and fight loader
  translate old ids for a few releases; tried against a copy of production data before it ships.
- The chartmaker's walls (`lapidaryWallTexture` in `render/groundArt.ts`, stencilled with cut stones),
  `render/lapidary.ts` and the atlas's node markers (`client/atlas/AtlasLayer.ts`) are still modelled as stones. They
  want parchment, ink and seals, as the room's fittings now have (`render/lapidaryProps.ts`).
- A crew's town-chest tab made before the rename is still named "Lodestones" (`town_tabs.name` is stored when the
  tabs are first made). Rename the ones nobody renamed themselves, with a data migration.
- Writing a boon into a charter still costs what it did as a stone (the `lodebearing` row of `ATTUNE_MATERIALS` in
  `packages/world/src/stonecraft.ts` is stone, iron and gems). Decide whether parchment wants other makings.
