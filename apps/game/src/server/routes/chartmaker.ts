// The Chartmaker: a plain charter cut, the stones worked at her bench,
// and gems sold to her.

import { formerIds } from "@heylets/world";
import { getCharacter } from "../db";
import { sellGems } from "../chartmaker";
import { attuneCharter, cutCharter, fuseCharters, chartersOf, rerollCharter, temperCharter } from "../charters";
import type { GameApp } from "./shared";

export function chartmakerRoutes(app: GameApp): void {
  // ---------- the Chartmaker: charters cut and worked, gems bought (the keeper inside does all three) ----------

  // Draw up a blank charter (a plain charter) from pelts and wood, into the pack: the way out for someone with none. (One that
  // carries anything is only ever found.)
  app.post("/api/atlas/cut", async (c) => {
    const player = c.get("player");
    const character = await getCharacter(c.env.DB, player.id);
    if (character?.status !== "active") return c.json({ error: "Create a character first." }, 409);
    const problem = await cutCharter(c.env.DB, player.id);
    return problem ? c.json({ error: problem }, 409) : c.json({ charters: await chartersOf(c.env.DB, player.id) });
  });

  // The chartmaker's bench: fuse three stones into one that carries more, attune a stone to one more thing, temper
  // one thing a stone carries up a rank, or reroll what a stone carries. All out of the asker's own pack. Answers with the stone made and the pack's stones.
  app.post("/api/atlas/bench", async (c) => {
    const player = c.get("player");
    const character = await getCharacter(c.env.DB, player.id);
    if (character?.status !== "active") return c.json({ error: "Create a character first." }, 409);
    const body = await c.req.json<{ op?: unknown; stones?: unknown; stone?: unknown; mod?: unknown }>().catch(() => ({}) as { op?: unknown; stones?: unknown; stone?: unknown; mod?: unknown });
    const done =
      body.op === "fuse" ? await fuseCharters(c.env.DB, player.id, body.stones)
      : body.op === "attune" ? await attuneCharter(c.env.DB, player.id, body.stone, body.mod)
      : body.op === "temper" ? await temperCharter(c.env.DB, player.id, body.stone, body.mod)
      : body.op === "reroll" ? await rerollCharter(c.env.DB, player.id, body.stone)
      : "There is no such work at the bench.";
    if (typeof done === "string") return c.json({ error: done }, 409);
    return c.json({ made: done.made, charters: await chartersOf(c.env.DB, player.id) });
  });

  // Sell gems out of the pack to the chartmaker, at her price.
  // Under its old name too, for a tab still on the build from before the rename (oldids.ts): take it out after a few releases.
  for (const path of ["chartmaker", ...formerIds("chartmaker")].map((name) => `/api/${name}/gems/sell`)) {
    app.post(path, async (c) => {
      const body = await c.req.json<{ qty?: unknown }>().catch(() => ({}) as { qty?: unknown });
      const result = await sellGems(c.env.DB, c.get("player").id, body.qty);
      return typeof result === "string" ? c.json({ error: result }, 409) : c.json({ gold: result });
    });
  }
}
