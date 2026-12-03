# TODO: Tests

See [TODO.md](../../TODO.md) for how these lists are kept.

- `packages/world/src/atlas.test.ts` "has a map environment for every kind of tile the atlas can draw under a
  place" failed in full `pnpm --filter @gantt-quest/world test` runs and passes on its own: find what makes it
  flaky. It took 6.1s when it failed (over the 5s default), so most likely a timeout under load.
- `packages/world/src/banter.test.ts` "talks about what the crew has been up to, by name, every way of it short
  enough for a bubble" failed once in a full `pnpm --filter @gantt-quest/world test` run and passed alone and on
  the next full run: it loops over 30 game days of banter, and took 5.2s when it failed (over the 5s default), so most
  likely a timeout under load.
- `packages/world/src/zone/lay.test.ts` "on an island the party rows to lies in the sea all round…" failed once in a
  full `pnpm --filter @gantt-quest/world test` run (5s) and passed alone: likely a timeout under load, as the two above.
- `packages/world/src/zone/golden.test.ts` "a pike drags a far enemy over an edge" fires the Harpoon (`harpoon_shot`),
  not the pike: rename it, or give the Boarding Pike its own.
- Tests not yet run after prog-scaling's changes (tests are run only before a PR): expect ones that pin a fall's or a
  knock's damage (now grown by whoever caused it: `combat.ts` forceDamage), Vile Splash's poison, poison going up, the Thorns trait (now grows with its piece's tier, rolled as a
  range), Coral Armor's cut, the Lively Shanty's damage, Unholy Waters' fire (`groundpower.test.ts` still expects its old `ground` and `groundKinds`), Guarded (now 30% off, not half), the bases of Coral Burst, Cleave, Chain Lightning and Block, Healing Aura, Chorus, summons' HP, the fire bomb, acid and poison flasks (now grown by a share), Bleeding and Burning (5% a point, was 4%), Pickpocket's gold (an enemy's drop, grown by a share), summons' HP, Chain Lightning's 3 AP, the bases of Armor Crush, Focus Light, Constellation and Against the Waves (`zone.test.ts` checks Against the Waves' shield by the old flat step), a weak hit's top (now the blow's lowest roll), a drunk healing potion (`zone.test.ts`, `terrain.test.ts` expect POTION_PCT; drinking is now POTION_DRINK_PCT), and thrown bombs and acid (now saved at the thrower's save DC, with stat edges), and every save a hero makes (no flat +2 of their own: `zone.test.ts`, `witch.test.ts` and `gearextras.test.ts` read saveBonus; ENEMY_SAVE_DC 13 → 11, FORCE_DC 13 → 11, an enemy's edge DC 10 → 8) to need new numbers.
