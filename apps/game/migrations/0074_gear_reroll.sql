-- Every piece of gear owned before each item had a profile of its own (packages/world/src/gearstats.ts) is made
-- again from it, once: `reroll` marks it, and the server re-rolls a player's marked gear, and their crew's in the
-- town chest, the first time they come in after this (server db/reroll.ts, packages/world/src/reroll.ts). Each
-- piece keeps its kind, rarity, tier and name, its traits and the smithy's work on it; its stats and extras are
-- spent afresh. Gear made from now on is made from its profile already, and is never marked.

ALTER TABLE inventory ADD COLUMN reroll INTEGER NOT NULL DEFAULT 0;
ALTER TABLE town_gear ADD COLUMN reroll INTEGER NOT NULL DEFAULT 0;
UPDATE inventory SET reroll = 1;
UPDATE town_gear SET reroll = 1;
