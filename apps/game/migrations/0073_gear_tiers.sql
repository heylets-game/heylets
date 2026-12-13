-- Gear has a tier in place of a level needed to wear it (packages/world/src/gear.ts ItemDef `tier`): the level it was
-- made for, with no top. A hero wears gear up to 2 tiers above their level, and any tier at level 20 (equipProblem).
-- `level_req` stays, as `power` did (0071): nothing reads it from here on.
--
-- A piece made before kept no level, so its tier is worked out from what it did keep:
--   rare and better: the level needed to wear it was its drop level less 1, so its tier is that and 1 more.
--   common and uncommon: they could be worn at any level, but their power grew with the drop level, and 0071 turned
--   that power into stat points. Taken back out (every point it has now, less what its rarity gave it before
--   0071, less the smithy's steps), what is left was the drop level's share: a quarter of it for a weapon (power
--   was rarity + level / 4), a third for armor (slot + rarity + level / 3: body 3, the other armor slots 2).
--   A trinket had no power, so there is nothing to tell its level by: tier 1.
-- Whatever comes out, a tier is never below 1. What a piece carries is left as it is.

ALTER TABLE inventory ADD COLUMN tier INTEGER NOT NULL DEFAULT 1;
ALTER TABLE town_gear ADD COLUMN tier INTEGER NOT NULL DEFAULT 1;

UPDATE inventory SET tier = MAX(1, CASE
  WHEN rarity IN ('rare', 'epic', 'legendary') THEN level_req + 1
  WHEN kind = 'weapon' THEN
    4 * ((SELECT COALESCE(SUM(value), 0) FROM json_each(stat_bonus_json)) - CASE rarity WHEN 'uncommon' THEN 1 ELSE 0 END - upgrades)
  WHEN kind = 'armor' THEN
    3 * ((SELECT COALESCE(SUM(value), 0) FROM json_each(stat_bonus_json)) - 2 * CASE rarity WHEN 'uncommon' THEN 1 ELSE 0 END - CASE slot WHEN 'body' THEN 3 ELSE 2 END - upgrades)
  ELSE 1
END);

UPDATE town_gear SET tier = MAX(1, CASE
  WHEN rarity IN ('rare', 'epic', 'legendary') THEN level_req + 1
  WHEN kind = 'weapon' THEN
    4 * ((SELECT COALESCE(SUM(value), 0) FROM json_each(stat_bonus_json)) - CASE rarity WHEN 'uncommon' THEN 1 ELSE 0 END - upgrades)
  WHEN kind = 'armor' THEN
    3 * ((SELECT COALESCE(SUM(value), 0) FROM json_each(stat_bonus_json)) - 2 * CASE rarity WHEN 'uncommon' THEN 1 ELSE 0 END - CASE slot WHEN 'body' THEN 3 ELSE 2 END - upgrades)
  ELSE 1
END);
