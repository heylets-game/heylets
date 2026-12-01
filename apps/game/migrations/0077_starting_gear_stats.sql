-- Starting gear is made with stats now: a hero's starting weapon and starting clothes are made as a common piece of
-- tier 1 would be, from their profiles (packages/world/src/gear.ts starterWeapon, starterGarb). Starting gear made
-- before had none. `reroll = 2` marks the pieces that may be such, and the server gives each one that turns out to have
-- nothing on it but the smithy's work the stats of a common tier 1 piece, the first time its owner comes in after this
-- (server db/reroll.ts, world reroll.ts fillBare). Anything else marked is unmarked untouched.
--
-- Marked: every common weapon and every piece of starting clothes with no trait, in packs, storage and town chests,
-- that is not already waiting to be made again (reroll = 1: that does the same for a bare piece).

UPDATE inventory SET reroll = 2
  WHERE reroll = 0 AND rarity = 'common' AND traits_json IS NULL AND (kind = 'weapon' OR ref LIKE 'garb\_%' ESCAPE '\');
UPDATE town_gear SET reroll = 2
  WHERE reroll = 0 AND rarity = 'common' AND traits_json IS NULL AND (kind = 'weapon' OR ref LIKE 'garb\_%' ESCAPE '\');
