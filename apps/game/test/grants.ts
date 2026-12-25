// A map's pay handed to one hero, for tests that need a hero who has been paid. The game itself writes it in one batch
// with the map (src/server/zone-room.ts).

import { grantStatements, type Granted, type HeroGrant } from "../src/server/db";

export async function applyZoneGrant(db: D1Database, heroId: string, grant: Omit<HeroGrant, "heroId">): Promise<Granted> {
  const { statements, granted } = await grantStatements(db, [{ ...grant, heroId }]);
  if (statements.length > 0) await db.batch(statements);
  return granted[0];
}
