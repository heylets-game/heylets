-- The class passive picked for each of a hero's passive slots, one per level they open at
-- (packages/world/src/classpassives.ts PASSIVE_LEVELS). A JSON list; null in a slot, or a short list,
-- means nothing picked there yet, and the slot gives its first option.
ALTER TABLE characters ADD COLUMN passive_loadout TEXT NOT NULL DEFAULT '[]';
