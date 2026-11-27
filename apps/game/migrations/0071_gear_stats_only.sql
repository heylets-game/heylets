-- Gear gives stats and nothing else: a weapon's power (added to damage) and armor's armor (toward Defence) are gone
-- (packages/world/src/gear.ts gearPoints). What a piece owned before had of them is not lost: each point of its
-- `power` becomes a point of the stat it carries most of (the first of str, int_stat, vit, agi, dex, wis on a tie),
-- as a step at the smithy now adds (smithy.ts smithyStat). A piece with no stats takes them in the stat its abilities
-- use, for a weapon (its first ability's, listed below from content.ts), or in Vitality, for armor. The `power`
-- column stays, at 0: nothing reads it. Gear in the town chest is turned over the same way.

UPDATE inventory SET
  stat_bonus_json = json_set(
    stat_bonus_json,
    '$.' || COALESCE(
      (SELECT key FROM json_each(stat_bonus_json) WHERE value > 0 ORDER BY value DESC, CASE key WHEN 'str' THEN 0 WHEN 'int_stat' THEN 1 WHEN 'vit' THEN 2 WHEN 'agi' THEN 3 WHEN 'dex' THEN 4 WHEN 'wis' THEN 5 END LIMIT 1),
      CASE kind WHEN 'weapon' THEN CASE ref WHEN 'mace' THEN 'str' WHEN 'greatsword' THEN 'str' WHEN 'staff' THEN 'int_stat' WHEN 'tome' THEN 'int_stat' WHEN 'daggers' THEN 'dex' WHEN 'shortbow' THEN 'dex' WHEN 'root_staff' THEN 'int_stat' WHEN 'sickle' THEN 'int_stat' WHEN 'lute' THEN 'int_stat' WHEN 'flute' THEN 'int_stat' WHEN 'accordion' THEN 'int_stat' WHEN 'orb' THEN 'int_stat' WHEN 'scepter' THEN 'int_stat' WHEN 'pager_axe' THEN 'str' WHEN 'maul' THEN 'str' WHEN 'grimoire' THEN 'int_stat' WHEN 'ballast_flail' THEN 'str' WHEN 'barometer_rod' THEN 'int_stat' WHEN 'gaff_hook' THEN 'dex' WHEN 'coral_staff' THEN 'int_stat' WHEN 'ships_bell' THEN 'int_stat' WHEN 'astrolabe' THEN 'int_stat' WHEN 'boarding_pike' THEN 'str' WHEN 'bilge_chalice' THEN 'int_stat' WHEN 'pistol' THEN 'dex' WHEN 'blunderbuss' THEN 'str' WHEN 'harpoon_gun' THEN 'dex' WHEN 'void_staff' THEN 'int_stat' ELSE 'str' END ELSE 'vit' END
    ),
    COALESCE(json_extract(stat_bonus_json, '$.' || COALESCE(
      (SELECT key FROM json_each(stat_bonus_json) WHERE value > 0 ORDER BY value DESC, CASE key WHEN 'str' THEN 0 WHEN 'int_stat' THEN 1 WHEN 'vit' THEN 2 WHEN 'agi' THEN 3 WHEN 'dex' THEN 4 WHEN 'wis' THEN 5 END LIMIT 1),
      CASE kind WHEN 'weapon' THEN CASE ref WHEN 'mace' THEN 'str' WHEN 'greatsword' THEN 'str' WHEN 'staff' THEN 'int_stat' WHEN 'tome' THEN 'int_stat' WHEN 'daggers' THEN 'dex' WHEN 'shortbow' THEN 'dex' WHEN 'root_staff' THEN 'int_stat' WHEN 'sickle' THEN 'int_stat' WHEN 'lute' THEN 'int_stat' WHEN 'flute' THEN 'int_stat' WHEN 'accordion' THEN 'int_stat' WHEN 'orb' THEN 'int_stat' WHEN 'scepter' THEN 'int_stat' WHEN 'pager_axe' THEN 'str' WHEN 'maul' THEN 'str' WHEN 'grimoire' THEN 'int_stat' WHEN 'ballast_flail' THEN 'str' WHEN 'barometer_rod' THEN 'int_stat' WHEN 'gaff_hook' THEN 'dex' WHEN 'coral_staff' THEN 'int_stat' WHEN 'ships_bell' THEN 'int_stat' WHEN 'astrolabe' THEN 'int_stat' WHEN 'boarding_pike' THEN 'str' WHEN 'bilge_chalice' THEN 'int_stat' WHEN 'pistol' THEN 'dex' WHEN 'blunderbuss' THEN 'str' WHEN 'harpoon_gun' THEN 'dex' WHEN 'void_staff' THEN 'int_stat' ELSE 'str' END ELSE 'vit' END
    )), 0) + power
  ),
  power = 0
WHERE power > 0;

UPDATE town_gear SET
  stat_bonus_json = json_set(
    stat_bonus_json,
    '$.' || COALESCE(
      (SELECT key FROM json_each(stat_bonus_json) WHERE value > 0 ORDER BY value DESC, CASE key WHEN 'str' THEN 0 WHEN 'int_stat' THEN 1 WHEN 'vit' THEN 2 WHEN 'agi' THEN 3 WHEN 'dex' THEN 4 WHEN 'wis' THEN 5 END LIMIT 1),
      CASE kind WHEN 'weapon' THEN CASE ref WHEN 'mace' THEN 'str' WHEN 'greatsword' THEN 'str' WHEN 'staff' THEN 'int_stat' WHEN 'tome' THEN 'int_stat' WHEN 'daggers' THEN 'dex' WHEN 'shortbow' THEN 'dex' WHEN 'root_staff' THEN 'int_stat' WHEN 'sickle' THEN 'int_stat' WHEN 'lute' THEN 'int_stat' WHEN 'flute' THEN 'int_stat' WHEN 'accordion' THEN 'int_stat' WHEN 'orb' THEN 'int_stat' WHEN 'scepter' THEN 'int_stat' WHEN 'pager_axe' THEN 'str' WHEN 'maul' THEN 'str' WHEN 'grimoire' THEN 'int_stat' WHEN 'ballast_flail' THEN 'str' WHEN 'barometer_rod' THEN 'int_stat' WHEN 'gaff_hook' THEN 'dex' WHEN 'coral_staff' THEN 'int_stat' WHEN 'ships_bell' THEN 'int_stat' WHEN 'astrolabe' THEN 'int_stat' WHEN 'boarding_pike' THEN 'str' WHEN 'bilge_chalice' THEN 'int_stat' WHEN 'pistol' THEN 'dex' WHEN 'blunderbuss' THEN 'str' WHEN 'harpoon_gun' THEN 'dex' WHEN 'void_staff' THEN 'int_stat' ELSE 'str' END ELSE 'vit' END
    ),
    COALESCE(json_extract(stat_bonus_json, '$.' || COALESCE(
      (SELECT key FROM json_each(stat_bonus_json) WHERE value > 0 ORDER BY value DESC, CASE key WHEN 'str' THEN 0 WHEN 'int_stat' THEN 1 WHEN 'vit' THEN 2 WHEN 'agi' THEN 3 WHEN 'dex' THEN 4 WHEN 'wis' THEN 5 END LIMIT 1),
      CASE kind WHEN 'weapon' THEN CASE ref WHEN 'mace' THEN 'str' WHEN 'greatsword' THEN 'str' WHEN 'staff' THEN 'int_stat' WHEN 'tome' THEN 'int_stat' WHEN 'daggers' THEN 'dex' WHEN 'shortbow' THEN 'dex' WHEN 'root_staff' THEN 'int_stat' WHEN 'sickle' THEN 'int_stat' WHEN 'lute' THEN 'int_stat' WHEN 'flute' THEN 'int_stat' WHEN 'accordion' THEN 'int_stat' WHEN 'orb' THEN 'int_stat' WHEN 'scepter' THEN 'int_stat' WHEN 'pager_axe' THEN 'str' WHEN 'maul' THEN 'str' WHEN 'grimoire' THEN 'int_stat' WHEN 'ballast_flail' THEN 'str' WHEN 'barometer_rod' THEN 'int_stat' WHEN 'gaff_hook' THEN 'dex' WHEN 'coral_staff' THEN 'int_stat' WHEN 'ships_bell' THEN 'int_stat' WHEN 'astrolabe' THEN 'int_stat' WHEN 'boarding_pike' THEN 'str' WHEN 'bilge_chalice' THEN 'int_stat' WHEN 'pistol' THEN 'dex' WHEN 'blunderbuss' THEN 'str' WHEN 'harpoon_gun' THEN 'dex' WHEN 'void_staff' THEN 'int_stat' ELSE 'str' END ELSE 'vit' END
    )), 0) + power
  ),
  power = 0
WHERE power > 0;
