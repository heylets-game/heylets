-- The smithy is reworked: it no longer sharpens or reinforces (steps of `upgrades`), has no rack and does not haggle.
-- It raises a piece's rarity once (`rarity_raised`) and makes pieces to order (packages/world/src/smithy.ts).
--
-- Gear with steps of the old work on it has them taken off again: the re-roll (0075) makes every piece again from its
-- profile, and sets `upgrades` to 0 as it does. The `upgrades` column stays (it cannot be dropped here) and is no
-- longer read or written except by that pass.

ALTER TABLE inventory ADD COLUMN rarity_raised INTEGER NOT NULL DEFAULT 0;
ALTER TABLE town_gear ADD COLUMN rarity_raised INTEGER NOT NULL DEFAULT 0;

-- The smith's rack and her work were haggled over at "smithy": those answers mean nothing now.
DELETE FROM keeper_deals WHERE shop = 'smithy';
