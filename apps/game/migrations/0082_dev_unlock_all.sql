-- The dev toolbox's switch that opens every class ability and passive to a hero whatever their level
-- (packages/world/src/classabilities.ts unlockLevelOf). Only a development deployment's /api/dev routes set it,
-- so in production it stays 0.
ALTER TABLE characters ADD COLUMN dev_unlock_all INTEGER NOT NULL DEFAULT 0;
