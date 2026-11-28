-- Gear's powers are traits now, carried on each item rather than looked up from its base, and an item can have
-- extras besides its stats (+Defence, +to hit and the like): packages/world/src/gearstats.ts. Both are kept as JSON,
-- null for none. Every item owned before keeps what it had: a base's power becomes the same trait at the strength
-- the item rolled (`perk_amount`), or, saved before strengths were rolled, the lowest it could have had at its rarity,
-- as the game read it until now. The `perk_amount` column stays: nothing reads it. Gear in the town chest the same.

ALTER TABLE inventory ADD COLUMN extras_json TEXT;
ALTER TABLE inventory ADD COLUMN traits_json TEXT;
ALTER TABLE town_gear ADD COLUMN extras_json TEXT;
ALTER TABLE town_gear ADD COLUMN traits_json TEXT;

UPDATE inventory SET traits_json = json_object(
  CASE ref
    WHEN 'stoker_apron' THEN 'fireproof' WHEN 'barnacle_mail' THEN 'thorns' WHEN 'ghostsail' THEN 'ghostly'
    WHEN 'lookout_cap' THEN 'quick' WHEN 'miners_lamp' THEN 'lamp' WHEN 'storm_crown' THEN 'clear_head'
    WHEN 'sea_legs' THEN 'steady' WHEN 'pathfinders' THEN 'trailblazer' WHEN 'windrunners' THEN 'fleet'
    WHEN 'cleats' THEN 'sure_footed' WHEN 'springheels' THEN 'long_jump' WHEN 'couriers' THEN 'swift'
    WHEN 'sneaks' THEN 'light_step' WHEN 'cloudsteps' THEN 'hover' WHEN 'phase_treads' THEN 'blink'
  END,
  COALESCE(perk_amount, CASE ref
    WHEN 'springheels' THEN CASE rarity WHEN 'legendary' THEN 2 ELSE 1 END
    WHEN 'phase_treads' THEN 5
    WHEN 'lookout_cap' THEN CASE rarity WHEN 'uncommon' THEN 1 WHEN 'rare' THEN 2 WHEN 'common' THEN 0 ELSE 3 END
    WHEN 'barnacle_mail' THEN CASE rarity WHEN 'legendary' THEN 3 ELSE 2 END
    ELSE 1
  END)
)
WHERE ref IN ('stoker_apron', 'barnacle_mail', 'ghostsail', 'lookout_cap', 'miners_lamp', 'storm_crown', 'sea_legs', 'pathfinders', 'windrunners', 'cleats', 'springheels', 'couriers', 'sneaks', 'cloudsteps', 'phase_treads');

UPDATE town_gear SET traits_json = json_object(
  CASE ref
    WHEN 'stoker_apron' THEN 'fireproof' WHEN 'barnacle_mail' THEN 'thorns' WHEN 'ghostsail' THEN 'ghostly'
    WHEN 'lookout_cap' THEN 'quick' WHEN 'miners_lamp' THEN 'lamp' WHEN 'storm_crown' THEN 'clear_head'
    WHEN 'sea_legs' THEN 'steady' WHEN 'pathfinders' THEN 'trailblazer' WHEN 'windrunners' THEN 'fleet'
    WHEN 'cleats' THEN 'sure_footed' WHEN 'springheels' THEN 'long_jump' WHEN 'couriers' THEN 'swift'
    WHEN 'sneaks' THEN 'light_step' WHEN 'cloudsteps' THEN 'hover' WHEN 'phase_treads' THEN 'blink'
  END,
  COALESCE(perk_amount, CASE ref
    WHEN 'springheels' THEN CASE rarity WHEN 'legendary' THEN 2 ELSE 1 END
    WHEN 'phase_treads' THEN 5
    WHEN 'lookout_cap' THEN CASE rarity WHEN 'uncommon' THEN 1 WHEN 'rare' THEN 2 WHEN 'common' THEN 0 ELSE 3 END
    WHEN 'barnacle_mail' THEN CASE rarity WHEN 'legendary' THEN 3 ELSE 2 END
    ELSE 1
  END)
)
WHERE ref IN ('stoker_apron', 'barnacle_mail', 'ghostsail', 'lookout_cap', 'miners_lamp', 'storm_crown', 'sea_legs', 'pathfinders', 'windrunners', 'cleats', 'springheels', 'couriers', 'sneaks', 'cloudsteps', 'phase_treads');
