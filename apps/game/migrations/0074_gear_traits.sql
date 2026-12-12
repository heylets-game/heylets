-- Gear's powers are traits now, carried on each item rather than looked up from its base (packages/world/src/gearstats.ts),
-- kept as JSON, null for none. Every item owned before keeps what it had: a base's power becomes the same trait at the strength
-- the item rolled (`perk_amount`), or, saved before strengths were rolled, the lowest it could have had at its rarity,
-- as the game read it until now. The `perk_amount` column stays: nothing reads it. Gear in the town chest the same.
--
-- Quick off the mark (the Lookout's Cap's trait) is not given: it only added to initiative, which gear has as part of
-- its kind now (gear.ts typeBonusOf), so that trait is taken out of the game and the cap has none. (There was once a
-- rolled `extras_json` column here as well, which was dropped again before anything shipped: it is never created.)

ALTER TABLE inventory ADD COLUMN traits_json TEXT;
ALTER TABLE town_gear ADD COLUMN traits_json TEXT;

UPDATE inventory SET traits_json = json_object(
  CASE ref
    WHEN 'stoker_apron' THEN 'fireproof' WHEN 'barnacle_mail' THEN 'thorns' WHEN 'ghostsail' THEN 'ghostly'
    WHEN 'miners_lamp' THEN 'lamp' WHEN 'storm_crown' THEN 'clear_head'
    WHEN 'sea_legs' THEN 'steady' WHEN 'pathfinders' THEN 'trailblazer' WHEN 'windrunners' THEN 'fleet'
    WHEN 'cleats' THEN 'sure_footed' WHEN 'springheels' THEN 'long_jump' WHEN 'couriers' THEN 'swift'
    WHEN 'sneaks' THEN 'light_step' WHEN 'cloudsteps' THEN 'hover' WHEN 'phase_treads' THEN 'blink'
  END,
  COALESCE(perk_amount, CASE ref
    WHEN 'springheels' THEN CASE rarity WHEN 'legendary' THEN 2 ELSE 1 END
    WHEN 'phase_treads' THEN 5
    WHEN 'barnacle_mail' THEN CASE rarity WHEN 'legendary' THEN 3 ELSE 2 END
    ELSE 1
  END)
)
WHERE ref IN ('stoker_apron', 'barnacle_mail', 'ghostsail', 'miners_lamp', 'storm_crown', 'sea_legs', 'pathfinders', 'windrunners', 'cleats', 'springheels', 'couriers', 'sneaks', 'cloudsteps', 'phase_treads');

UPDATE town_gear SET traits_json = json_object(
  CASE ref
    WHEN 'stoker_apron' THEN 'fireproof' WHEN 'barnacle_mail' THEN 'thorns' WHEN 'ghostsail' THEN 'ghostly'
    WHEN 'miners_lamp' THEN 'lamp' WHEN 'storm_crown' THEN 'clear_head'
    WHEN 'sea_legs' THEN 'steady' WHEN 'pathfinders' THEN 'trailblazer' WHEN 'windrunners' THEN 'fleet'
    WHEN 'cleats' THEN 'sure_footed' WHEN 'springheels' THEN 'long_jump' WHEN 'couriers' THEN 'swift'
    WHEN 'sneaks' THEN 'light_step' WHEN 'cloudsteps' THEN 'hover' WHEN 'phase_treads' THEN 'blink'
  END,
  COALESCE(perk_amount, CASE ref
    WHEN 'springheels' THEN CASE rarity WHEN 'legendary' THEN 2 ELSE 1 END
    WHEN 'phase_treads' THEN 5
    WHEN 'barnacle_mail' THEN CASE rarity WHEN 'legendary' THEN 3 ELSE 2 END
    ELSE 1
  END)
)
WHERE ref IN ('stoker_apron', 'barnacle_mail', 'ghostsail', 'miners_lamp', 'storm_crown', 'sea_legs', 'pathfinders', 'windrunners', 'cleats', 'springheels', 'couriers', 'sneaks', 'cloudsteps', 'phase_treads');
