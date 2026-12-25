// The dev toolbox's routes, all under /api/dev: a map to try fights in,
// seeding for your own hero (server/dev.ts), the atlas's shortcuts, and the
// combat metrics kept from every fight (server/metrics.ts).
// The check at the top refuses every one of them outside a development
// deployment.

import { charterItem, makeRng, rollCharter, zoneOptions } from "@heylets/world";
import { chartFor, devClearNode, devResetChart } from "../atlas";
import { crewFor, getCharacter, giveStatements, refreshHarbor } from "../db";
import { isDev, seedGear, seedGold, seedLevel, seedMaterial, seedUnlockAll } from "../dev";
import { partyOf } from "../party";
import { BUILD_COMMIT } from "virtual:build-commit";
import { listFights, metricsCommits } from "../metrics";
import { createZoneRow } from "../zones";
import type { Env } from "../db";
import type { GameApp } from "./shared";

export function devRoutes(app: GameApp): void {
  // ---------- the dev toolbox ----------

  // Seeding for whoever is testing: gold, gear and materials for your own hero
  // (server/dev.ts). Only on a development deployment; in production these
  // routes do not exist.
  app.use("/api/dev/*", async (c, next) => {
    if (!isDev(c.env)) return c.json({ error: "not found" }, 404);
    return next();
  });

  // The combat metrics (server/metrics.ts): the commits fights were kept on, and the commit running now.
  app.get("/api/dev/metrics/commits", async (c) => {
    return c.json({ running: { sha: BUILD_COMMIT.sha, branch: BUILD_COMMIT.branch, dirty: BUILD_COMMIT.dirty }, commits: await metricsCommits(c.env.DB) });
  });

  // The fights kept: `commits` (comma-separated, none: any), `since` and `before` (epoch ms), `limit`.
  app.get("/api/dev/metrics/fights", async (c) => {
    const num = (v: string | undefined) => (v === undefined || v === "" || !Number.isFinite(Number(v)) ? undefined : Number(v));
    const commits = c.req.query("commits")?.split(",").filter(Boolean);
    return c.json({ fights: await listFights(c.env.DB, { commits, since: num(c.req.query("since")), before: num(c.req.query("before")), limit: num(c.req.query("limit")) }) });
  });

  // A zone to try fights in: a map made from the options sent (anything missing takes its default),
  // its enemies at the tier of whoever asks's level unless told otherwise. Returns its code and the seed it was made from.
  app.post("/api/dev/zone", async (c) => {
    const player = c.get("player");
    const character = await getCharacter(c.env.DB, player.id);
    if (character?.status !== "active") return c.json({ error: "Create a character first." }, 409);
    const body = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>);
    const options = zoneOptions({ tier: character.level, ...body });
    const seed = typeof body.seed === "string" && body.seed.trim() ? body.seed.trim().slice(0, 40) : crypto.randomUUID().slice(0, 8);
    return c.json({ code: await createZoneRow(c.env.DB, player.id, options, seed), seed });
  });

  app.post("/api/dev/gold", async (c) => {
    const body = await c.req.json<{ amount?: unknown }>().catch(() => ({}) as { amount?: unknown });
    const result = await seedGold(c.env.DB, c.get("player").id, body.amount);
    return typeof result === "string" ? c.json({ error: result }, 409) : c.json(result);
  });

  app.post("/api/dev/gear", async (c) => {
    const body = await c.req.json<{ ref?: unknown; rarity?: unknown; level?: unknown }>().catch(() => ({}) as { ref?: unknown; rarity?: unknown; level?: unknown });
    const result = await seedGear(c.env.DB, c.get("player").id, body);
    return typeof result === "string" ? c.json({ error: result }, 409) : c.json(result);
  });

  // Set the level of the hero acted as, or (`party`) of every hero in their party too (server/dev.ts seedLevel). A map
  // any of them is on reads them again, and the Harbor's roster shows it.
  app.post("/api/dev/level", async (c) => {
    const me = c.get("player").id;
    const body = await c.req.json<{ level?: unknown; party?: unknown }>().catch(() => ({}) as { level?: unknown; party?: unknown });
    const heroes = [me, ...(body.party === true ? await partyOf(c.env.DB, me) : [])];
    const result = await seedLevel(c.env.DB, heroes, body.level);
    if (typeof result === "string") return c.json({ error: result }, 409);
    await tellHeroesChanged(c.env, me, result.heroes.map((h) => h.id));
    return c.json(result);
  });

  // Open every class ability and passive to the hero acted as whatever their level, or not (server/dev.ts seedUnlockAll).
  // A map they are on reads them again, and the Harbor too.
  app.post("/api/dev/unlock-all", async (c) => {
    const me = c.get("player").id;
    const body = await c.req.json<{ on?: unknown }>().catch(() => ({}) as { on?: unknown });
    const result = await seedUnlockAll(c.env.DB, me, body.on);
    if (typeof result === "string") return c.json({ error: result }, 409);
    await tellHeroesChanged(c.env, me, [me]);
    return c.json(result);
  });

  app.post("/api/dev/material", async (c) => {
    const body = await c.req.json<{ kind?: unknown; qty?: unknown }>().catch(() => ({}) as { kind?: unknown; qty?: unknown });
    const result = await seedMaterial(c.env.DB, c.get("player").id, body.kind, body.qty);
    return typeof result === "string" ? c.json({ error: result }, 409) : c.json(result);
  });

  // For whoever is testing: clear a landfall without fighting for it, or wipe the chart back to the Harbor.
  app.post("/api/dev/atlas", async (c) => {
    const crew = await crewFor(c.env.DB, c.get("player").id);
    if (!crew) return c.json({ error: "You are not in a crew." }, 403);
    const body = await c.req.json<{ op?: unknown; node?: unknown }>().catch(() => ({}) as { op?: unknown; node?: unknown });
    if (body.op === "reset") await devResetChart(c.env.DB, crew.id);
    // A charter as one is found a good way out, into the asker's own pack.
    else if (body.op === "stone") await c.env.DB.batch(giveStatements(c.env.DB, c.get("player").id, { items: { [charterItem(rollCharter(makeRng(Math.floor(Math.random() * 2 ** 31)), 4 + Math.floor(Math.random() * 8)))]: 1 } }));
    else if (body.op === "clear") {
      const problem = await devClearNode(c.env.DB, crew.id, body.node);
      if (problem) return c.json({ error: problem }, 409);
    } else return c.json({ error: "No such tool." }, 400);
    c.executionCtx.waitUntil(refreshHarbor(c.env, crew.id));
    return c.json(await chartFor(c.env.DB, crew.id));
  });
}

/**
 * After the dev toolbox changes heroes (`ids`) behind the game's back: every map any of them is on reads them again, and
 * the Harbor of whoever asked (`me`) shows it. A failure is only logged: the change itself is made.
 */
async function tellHeroesChanged(env: Env, me: string, ids: readonly string[]): Promise<void> {
  const zones = await env.DB.prepare(`SELECT DISTINCT code FROM zone_presence WHERE player_id IN (${ids.map(() => "?").join(",")})`).bind(...ids).all<{ code: string }>();
  const told = zones.results.map((z) => env.ZONE_ROOM.get(env.ZONE_ROOM.idFromName(z.code)).fetch(`https://zone/sheet?${ids.map((id) => `hero=${encodeURIComponent(id)}`).join("&")}`));
  await Promise.all([...told, crewFor(env.DB, me).then((crew) => refreshHarbor(env, crew?.id ?? null))]).catch((err) => console.warn("dev:tell-failed", { err: err instanceof Error ? err.message : String(err) }));
}
