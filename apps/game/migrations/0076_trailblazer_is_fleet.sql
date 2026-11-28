-- Trees are only scenery in a fight now, so Trailblazer (forest costs no extra walking) does nothing and is taken out
-- of the game. Every piece that has it has Fleet instead (packages/world/src/gearstats.ts TRAITS), at its lowest
-- strength, or the strength of Fleet it had already if that is more. Gear marked to be made again (0074) keeps it.

UPDATE inventory SET traits_json = json_set(json_remove(traits_json, '$.trailblazer'), '$.fleet', MAX(1, COALESCE(json_extract(traits_json, '$.fleet'), 0)))
WHERE json_extract(traits_json, '$.trailblazer') IS NOT NULL;

UPDATE town_gear SET traits_json = json_set(json_remove(traits_json, '$.trailblazer'), '$.fleet', MAX(1, COALESCE(json_extract(traits_json, '$.fleet'), 0)))
WHERE json_extract(traits_json, '$.trailblazer') IS NOT NULL;
