-- Quick off the mark was a trait that only added to initiative, which gear now has as an extra of its own
-- (packages/world/src/gearstats.ts GEAR_EXTRAS), so it is taken out of the game. Every piece that has it has the
-- same number as +Initiative instead, on top of any it had, and the trait is gone from it. A strength of 0 (an
-- old common Lookout's Cap) adds nothing. Gear marked to be made again (0074) keeps its extras when it is.

UPDATE inventory SET
  extras_json = CASE WHEN json_extract(traits_json, '$.quick') > 0
    THEN json_set(COALESCE(extras_json, '{}'), '$.initiative', COALESCE(json_extract(extras_json, '$.initiative'), 0) + json_extract(traits_json, '$.quick'))
    ELSE extras_json END,
  traits_json = CASE WHEN json_remove(traits_json, '$.quick') = '{}' THEN NULL ELSE json_remove(traits_json, '$.quick') END
WHERE json_extract(traits_json, '$.quick') IS NOT NULL;

UPDATE town_gear SET
  extras_json = CASE WHEN json_extract(traits_json, '$.quick') > 0
    THEN json_set(COALESCE(extras_json, '{}'), '$.initiative', COALESCE(json_extract(extras_json, '$.initiative'), 0) + json_extract(traits_json, '$.quick'))
    ELSE extras_json END,
  traits_json = CASE WHEN json_remove(traits_json, '$.quick') = '{}' THEN NULL ELSE json_remove(traits_json, '$.quick') END
WHERE json_extract(traits_json, '$.quick') IS NOT NULL;
