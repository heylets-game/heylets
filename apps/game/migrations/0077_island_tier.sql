-- A hero's island tier: the highest tier of island they have helped clear, never going down (server zone-room.ts,
-- world zone/clearing.ts). The shops roll their gear at it. Everyone starts at tier 1, heroes made before this too.

ALTER TABLE characters ADD COLUMN island_tier INTEGER NOT NULL DEFAULT 1;
