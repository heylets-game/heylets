// The atlas: a crew's chart of landfalls, setting out for one, and the
// muster that asks the crew to set out together.

import { abandonMap, chartFor, makeLandfall, openNode, scoutNode } from "../atlas";
import { crewFor, getCharacter, refreshHarbor, type Env } from "../db";
import { heroesOf, partyNamed, playersOf } from "../party";
import { harborParty, othersOn, type GameApp } from "./shared";

/** Ask the crew's Harbor room about its muster. */
async function musterRoom(env: Env, crewId: string, path: "" | "/call" | "/answer", body?: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  const res = await env.HARBOR_ROOM.get(env.HARBOR_ROOM.idFromName(crewId)).fetch(`https://harbor/muster${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "x-crew-id": crewId, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, json: (await res.json().catch(() => ({ error: "The Harbor did not answer." }))) as Record<string, unknown> };
}

export function atlasRoutes(app: GameApp): void {
  // ---------- the atlas: a crew's chart of landfalls ----------

  // The crew's chart: the Harbor, what they have cleared, what is open to them, the fog beyond, and who is out on what.
  app.get("/api/atlas", async (c) => {
    const crew = await crewFor(c.env.DB, c.get("player").id);
    if (!crew) return c.json({ error: "You are not in a crew." }, 403);
    return c.json(await chartFor(c.env.DB, crew.id));
  });

  // Set out for a place: the map the crew is already fighting through there, or a fresh one, sized (like a cave)
  // for whoever of the crew is in the Harbor now. The client names only the node (what is on it is the chart's) and
  // the charter put into its slot, which comes out of the asker's own pack.
  app.post("/api/atlas/open", async (c) => {
    const player = c.get("player");
    const [crew, character] = await Promise.all([crewFor(c.env.DB, player.id), getCharacter(c.env.DB, player.id)]);
    if (!crew) return c.json({ error: "You are not in a crew." }, 403);
    if (character?.status !== "active") return c.json({ error: "Create a character first." }, 409);
    const body = await c.req.json<{ node?: unknown; stone?: unknown; ferry?: unknown }>().catch(() => ({}) as { node?: unknown; stone?: unknown; ferry?: unknown });
    const going = (await harborParty(c.env, crew.id, player.id)).map((m) => m.id);
    const went = await openNode(c.env.DB, crew.id, player.id, body.node, going.length, body.stone, false, body.ferry === true, await playersOf(c.env.DB, going));
    if ("error" in went) return c.json({ error: went.error }, went.status);
    // Crewmates looking at the chart see that someone has put in there.
    if (went.fresh) c.executionCtx.waitUntil(refreshHarbor(c.env, crew.id));
    // A map already begun, with others on it: the client asks first, since walking on makes its enemies more.
    return c.json(went.fresh ? went : { ...went, ...(await othersOn(c.env.DB, crew.id, player.id, went.code)) });
  });

  // Make landfall where a voyage was bound, once she is through her passage: the map there (the charter laid in when
  // the crew set out was spent then). Whoever of the voyage's crew asks first makes it; the rest join it.
  app.post("/api/atlas/landfall", async (c) => {
    const player = c.get("player");
    const [crew, character] = await Promise.all([crewFor(c.env.DB, player.id), getCharacter(c.env.DB, player.id)]);
    if (!crew) return c.json({ error: "You are not in a crew." }, 403);
    if (character?.status !== "active") return c.json({ error: "Create a character first." }, 409);
    const body = await c.req.json<{ code?: unknown }>().catch(() => ({}) as { code?: unknown });
    if (typeof body.code !== "string") return c.json({ error: "Which voyage?" }, 400);
    const went = await makeLandfall(c.env.DB, crew.id, player.id, body.code);
    if ("error" in went) return c.json({ error: went.error }, went.status);
    if (went.fresh) c.executionCtx.waitUntil(refreshHarbor(c.env, crew.id));
    return c.json(went);
  });

  // Let go of a map the crew has begun (a landfall, a voyage under way or a cave), so that setting out for its place
  // makes a fresh one. Anyone of the crew may, from the map or from the Harbor, but not in a fight, and not with a
  // crewmate still out on it. The crew's Harbors are told, so their ships stop offering to sail back out to it.
  app.post("/api/atlas/abandon", async (c) => {
    const player = c.get("player");
    const crew = await crewFor(c.env.DB, player.id);
    if (!crew) return c.json({ error: "You are not in a crew." }, 403);
    const body = await c.req.json<{ code?: unknown }>().catch(() => ({}) as { code?: unknown });
    const gone = await abandonMap(c.env.DB, crew.id, player.id, body.code);
    if ("error" in gone) return c.json({ error: gone.error }, gone.status);
    c.executionCtx.waitUntil(refreshHarbor(c.env, crew.id));
    return c.json(gone);
  });

  // ---------- the muster: setting out together ----------

  // The crew's muster, if one is on (or ended a moment ago): for whoever is looking at the atlas, which has no socket.
  app.get("/api/atlas/muster", async (c) => {
    const crew = await crewFor(c.env.DB, c.get("player").id);
    if (!crew) return c.json({ error: "You are not in a crew." }, 403);
    const { json } = await musterRoom(c.env, crew.id, "");
    return c.json({ muster: json.muster ?? null });
  });

  // Set out for a place, asking the crew first. Where a map is already being fought through there, that is its code
  // and nobody is asked. With nobody else in town the map is made at once. Otherwise a muster is called: everyone in
  // town is asked, and the map is made when it starts (the Harbor room does that, and spends the stone then).
  app.post("/api/atlas/muster", async (c) => {
    const player = c.get("player");
    const [crew, character] = await Promise.all([crewFor(c.env.DB, player.id), getCharacter(c.env.DB, player.id)]);
    if (!crew) return c.json({ error: "You are not in a crew." }, 403);
    if (character?.status !== "active") return c.json({ error: "Create a character first." }, 409);
    const body = await c.req.json<{ node?: unknown; stone?: unknown; ferry?: unknown }>().catch(() => ({}) as { node?: unknown; stone?: unknown; ferry?: unknown });
    // By ferry (the crew's ship is holed through): the caller pays its fare, as it is asked here and again when the map is made.
    const ferry = body.ferry === true;
    const seen = await scoutNode(c.env.DB, crew.id, body.node, body.stone, ferry ? { by: player.id } : undefined);
    if ("error" in seen) return c.json({ error: seen.error }, seen.status);
    if ("live" in seen) return c.json({ code: seen.live, fresh: false, ...(seen.silent ? { silent: true } : {}), ...(await othersOn(c.env.DB, crew.id, player.id, seen.live)) });
    // Whoever calls it brings their party, and the muster counts them all.
    const called = await musterRoom(c.env, crew.id, "/call", { by: { id: player.id, name: character.name, party: await partyNamed(c.env.DB, player.id) }, to: seen, stone: body.stone, ferry });
    if (called.json.alone) {
      // Alone in town, but perhaps with a party: the map is made for all of them, who are still one player.
      const went = await openNode(c.env.DB, crew.id, player.id, body.node, await heroesOf(c.env.DB, [player.id]), body.stone, false, ferry, 1);
      if ("error" in went) return c.json({ error: went.error }, went.status);
      if (went.fresh) c.executionCtx.waitUntil(refreshHarbor(c.env, crew.id));
      return c.json(went);
    }
    return c.json(called.json, called.status as 200 | 400 | 409);
  });

  // Answer the crew's muster: "ready" or "no" from anyone in the crew, "start" or "cancel" from whoever called it.
  // With too many ready, the caller's "start" says who stays behind (`left`, hero ids).
  app.post("/api/atlas/muster/answer", async (c) => {
    const player = c.get("player");
    const [crew, character] = await Promise.all([crewFor(c.env.DB, player.id), getCharacter(c.env.DB, player.id)]);
    if (!crew) return c.json({ error: "You are not in a crew." }, 403);
    if (character?.status !== "active") return c.json({ error: "Create a character first." }, 409);
    const body = await c.req.json<{ answer?: unknown; left?: unknown }>().catch(() => ({}) as { answer?: unknown; left?: unknown });
    const said = await musterRoom(c.env, crew.id, "/answer", { who: { id: player.id, name: character.name, party: await partyNamed(c.env.DB, player.id) }, answer: body.answer, left: body.left });
    return c.json(said.json, said.status as 200 | 400 | 409);
  });
}
