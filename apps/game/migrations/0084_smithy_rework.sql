-- The smithy is reworked: it no longer sharpens or reinforces (steps of `upgrades`), has no rack and does not haggle.
-- It raises a piece's rarity once (`rarity_raised`) and makes pieces to order (packages/world/src/smithy.ts).
--
-- Gear with steps of the old work on it has them taken off again: its stat points lose a point per step
-- (smithy.ts unsmithied), the first time its owner comes in after this (server db/reroll.ts, mark 3), the way gear is
-- re-rolled (0074, 0083). The `upgrades` column stays (it cannot be dropped here), is no longer read or written
-- except by that pass, and is set to 0 by it.

ALTER TABLE inventory ADD COLUMN rarity_raised INTEGER NOT NULL DEFAULT 0;
ALTER TABLE town_gear ADD COLUMN rarity_raised INTEGER NOT NULL DEFAULT 0;

-- Marked to have the old steps taken off. Gear already marked to be re-rolled (1, 2) has them taken off by that pass too.
UPDATE inventory SET reroll = 3 WHERE upgrades > 0 AND reroll = 0;
UPDATE town_gear SET reroll = 3 WHERE upgrades > 0 AND reroll = 0;

-- The smith's rack and her work were haggled over at "smithy": those answers mean nothing now.
DELETE FROM keeper_deals WHERE shop = 'smithy';
