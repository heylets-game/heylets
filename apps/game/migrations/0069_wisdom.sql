-- Wisdom, the sixth stat: every save a hero makes (packages/world/src/zone/rules.ts heroSave).
-- A hero made before it starts with their class's starting Wisdom (STARTING_STATS in packages/core/src/stats.ts),
-- with nothing for the levels they have already gained. A class nobody knows gets 5, as DEFAULT_STATS has.
ALTER TABLE characters ADD COLUMN wis INTEGER NOT NULL DEFAULT 5;
UPDATE characters SET wis = CASE class_id
  WHEN 'devops_mage'    THEN 4
  WHEN 'qa_paladin'     THEN 6
  WHEN 'backend_druid'  THEN 9
  WHEN 'frontend_bard'  THEN 5
  WHEN 'staff_sage'     THEN 10
  WHEN 'refactor_rogue' THEN 4
  WHEN 'sre_warden'     THEN 5
  WHEN 'data_warlock'   THEN 4
  ELSE 5
END;
