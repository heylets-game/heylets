# TODO: Charters and old names

See [TODO.md](../../TODO.md) for how these lists are kept.

## Old ids (renamed December 2026)

The old ids are renamed: one table (`packages/world/src/oldids.ts`), the code rewritten from it
(`apps/game/scripts/rename-ids.ts`), and every stored id by migration 0080. Left to do:

- Run migration 0080 against a copy of production data before it ships, and look over what it changed.
- A few releases after it ships, take out what still reads old ids: `renameOldIds` in `worker.ts` (request bodies),
  `zone-room.ts` (saved zones and socket actions), `atlas.ts` and `harbor-room.ts` (the kept muster); the old
  `/api/lapidary/gems/sell` path in `routes/chartmaker.ts`; the old-key fallback in `client/zone/hotbar.ts`.
- A row the build before wrote while the release went out (a hero made, gear dropped) can still hold an old id. Do
  not ship 0080 again: it is not safe to run twice. Its `RENAME COLUMN` statements fail on a second run, and its
  chained renames (`raise_guard` -> `against_the_waves` and `against_the_waves` -> `endure` in `RENAMED_IDS`) move an
  id twice: a loadout `["bludgeon","against_the_waves","endure"]` came out `["bludgeon","endure","endure"]`. A
  follow-up migration (under a new number) must only rewrite old ids that are not also a current id, must leave the
  chained ids `raise_guard` and `against_the_waves` alone (the only chain in the table; fix a stray one by hand), and
  must not repeat the column renames.
- Migration 0080 rewrites any JSON string exactly equal to an old id, wherever it sits, so free text can change: a hero
  named `alpha` in a zone's `state_json` becomes `pack_leader`. Low risk (exact lowercase matches only), but look for it
  in the production-data try.
- `encore` (Second Wind) and `close_shot` (Point blank) keep their ids, because Message in a Bottle's passive is
  `second_wind` and the Blunderbuss's is `point_blank`. Two things share each of those names for players too:
  one of each pair wants a new name.
- The `stone` fields of what is sent and saved for a charter (a held charter's `stone`, a zone's `options.stone`, the
  muster's, a pack stack's `t: "stone"`) still say stone: in saved JSON `"stone"` is also the material, so they
  were left. Rename them in code with a type-aware rename, and their stored copies with care.
- The Workers and D1 databases are still called `gantt-quest-game` (and `-staging`): renaming them means new ones.

## Charters

- The chartmaker's walls (`chartmakerWallTexture` in `render/groundArt.ts`, stencilled with cut stones),
  `render/chartmaker.ts` and the atlas's node markers (`client/atlas/AtlasLayer.ts`) are still modelled as stones. They
  want parchment, ink and seals, as the room's fittings now have (`render/chartmakerProps.ts`).
- Writing a boon into a charter still costs what it did as a stone (the `well_charted` row of `ATTUNE_MATERIALS` in
  `packages/world/src/chartcraft.ts` is stone, iron and gems). Decide whether parchment wants other makings.
