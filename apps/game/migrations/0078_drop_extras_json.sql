-- Gear has no rolled extras now: what a piece adds besides its stats is its type bonus, read from its kind
-- (packages/world/src/gear.ts typeBonusOf). `extras_json` (added by 0073, last written by 0075) is no longer read or
-- written, so it goes. Production never had it: 0073 to 0078 ship together there.

ALTER TABLE inventory DROP COLUMN extras_json;
ALTER TABLE town_gear DROP COLUMN extras_json;
