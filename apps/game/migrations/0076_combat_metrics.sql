-- The combat metrics: every fight played, all that each hero and enemy did in it (packages/world/src/zone/metrics.ts
-- FightRecord), kept for tuning the numbers. Written by a map's room as each fight ends (src/server/metrics.ts), read
-- by the dev tools' metrics page.
--
-- A row is one fight. The columns are what the page filters by; `record` is the whole of it, as JSON.

CREATE TABLE combat_fights (
  id          TEXT PRIMARY KEY,
  recorded_at INTEGER NOT NULL,          -- when it ended (epoch ms)
  commit_sha  TEXT NOT NULL,             -- the commit the server was running (scripts/build-commit.ts), "nogit" if unknown
  branch      TEXT,                      -- the branch checked out then, null when detached (a tagged build)
  dirty       INTEGER NOT NULL DEFAULT 0,-- 1: the code that ships had changes not yet committed
  build       TEXT NOT NULL,             -- the build's id (src/build.ts): "dev" on the dev server
  environment TEXT NOT NULL,             -- the worker's ENVIRONMENT: "dev" (local and staging) or "production"
  zone_code   TEXT NOT NULL,
  crew_id     TEXT,
  outcome     TEXT NOT NULL,             -- victory, defeat, fled, unfinished
  rounds      INTEGER NOT NULL,
  level       INTEGER NOT NULL,          -- the map's level
  heroes      INTEGER NOT NULL,          -- heroes in it (not counting what they called in)
  enemies     INTEGER NOT NULL,
  flags       TEXT NOT NULL DEFAULT '',  -- dev switches on during it, comma-separated (sandbox, undying, aiOff…)
  version     INTEGER NOT NULL,          -- the record's shape (metrics.ts TALLY_VERSION)
  record      TEXT NOT NULL
);

CREATE INDEX combat_fights_by_commit ON combat_fights (commit_sha, recorded_at);
CREATE INDEX combat_fights_by_time ON combat_fights (recorded_at);
