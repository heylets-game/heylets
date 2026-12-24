// loot sizes; party heroes; vote; leaving; downed
import { open, BASE, PORTRAIT, SMALL, LANDSCAPE, SMALL_LANDSCAPE, info, scr, foes, slot, pick, arena, dev, myTurn, drawn } from "./lib.mjs";
const w = await open(BASE);
try {
  const p = await w.player("Sol", "sage", { size: SMALL }); await p.found("Fighters"); await p.partyHero("Bram", "paladin");
  await p.api("/api/dev/level", { level: 20, party: true });
  await p.map({ size: "small", groups: 0, obstacles: 0, elevation: 0, party: 2 }); await drawn(p);
  const st = async (t) => { const f = await foes(p); console.log(t, "| fight", !!f.s.fight, "pick", await pick(p), "|", f.s.units.map((u) => `${u.n}:${u.hp}${u.down ? "down" : ""}@${u.pos.q},${u.pos.r}`).join(" "), "| acting", await p.page.$$eval(".party-roster .mine, .party-roster [aria-pressed=true]", (l) => l.map((e) => e.getAttribute("aria-label") ?? e.textContent))); return f; };
  let f = await st("start"); console.log(await p.page.$$eval(".party-roster button", (l) => l.map((e) => e.className + "|" + e.getAttribute("aria-label"))));
  await p.shot("g1.png"); const avs = p.page.locator(".cm-av"); await p.tap(avs.nth(1)); await p.sleep(700); await st("second hero tapped"); await p.shot("g2.png"); await p.hold(avs.nth(0), 700); await p.sleep(400); await p.shot("g2b.png");
  const at = await p.page.evaluate(() => { const s = window.__gqZone.believed, me = s.units[0].pos; for (const [a, b] of [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]]) { const q = me.q + a * 2, r = me.r + b * 2, t = s.map.tiles.find((t) => t.q === q && t.r === r); if (t && t.biome !== "water" && !t.prop) return { q, r }; } });
  await dev(p, { op: "timer", off: true }); await dev(p, { op: "spawn", kinds: ["bandit"], at, tier: 1 }); await p.sleep(400); await dev(p, { op: "start_fight" }); await p.page.waitForSelector(".fight-turn"); await myTurn(p); await p.sleep(1200); await st("fight");
  await p.tap(avs.nth(1)); await p.sleep(600); await st("second tapped in fight"); await p.shot("g3.png");
  // kill it, whoever's turn it is
  for (let i = 0; i < 12 && await p.page.$(".fight-turn"); i++) { await myTurn(p, 30000).catch(() => {}); await p.sleep(700); f = await foes(p); if (!f.near.length) break; await p.page.evaluate(() => { const z = window.__gqZone; z.view.lookAt(z.believed.units.find((u) => u.side === "enemy").pos); }); await p.sleep(700);
    const n = (await p.page.$$eval(".hud-slot.act", (l) => l.map((b) => b.getAttribute("aria-label")))).find((x) => /Starbeam/.test(x)); if (n) { await p.tap(slot(p, n)); await p.tap(await scr(p, f.near[0].pos)); await p.sleep(3000); } if (await p.page.$(".fight-turn.mine .ft-end:not([disabled])")) { await p.tap(".ft-end"); await p.sleep(900); } }
  await p.page.waitForFunction(() => !document.querySelector(".fight-turn"), null, { timeout: 15000 }); await p.sleep(2600); await p.shot("g4.png"); await st("won");
  const spot = await p.page.evaluate(() => window.__gqZone.believed.loot?.[0]?.pos); await p.tap(avs.nth(0)); await p.sleep(500); await p.page.evaluate((s) => window.__gqZone.view.lookAt(s), spot); await p.sleep(900);
  await p.tap(await scr(p, spot)); await p.page.waitForSelector(".fight-loot", { timeout: 8000 }); await p.sleep(500); await p.shot("g5.png"); await p.resize(SMALL_LANDSCAPE); await p.sleep(800); await p.shot("g6.png"); await p.resize(LANDSCAPE); await p.sleep(800); await p.shot("g6b.png");
  await p.tap(".loot-all"); await p.sleep(900); await p.shot("g7.png"); console.log("loot left open:", !!(await p.page.$(".fight-loot")), "bag:", !!(await p.page.$(".bag-overlay")));
  console.log(p.errors.filter((e) => !/401|404/.test(e)));
} finally { await w.close(); }
