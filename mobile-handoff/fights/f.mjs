import { open, BASE, PORTRAIT, SMALL, LANDSCAPE, info, scr, foes, slot, pick, arena, dev, myTurn, drawn } from "./lib.mjs";
const w = await open(BASE);
try {
  const p = await w.player("Sol", "sage", { size: PORTRAIT }); await p.found("Fighters");
  await p.api("/api/dev/level", { level: 20 });
  await p.map({ size: "small", groups: 0, obstacles: 0, elevation: 0, party: 1 }); await drawn(p);
  const cam = () => p.page.evaluate(() => { const v = window.__gqZone.view; return { dist: +v.dist.toFixed(2), yaw: +v.yaw.toFixed(2), x: +v.target.x.toFixed(2), z: +v.target.z.toFixed(2), follow: v.follow }; });
  const st = async (t) => { const f = await foes(p); console.log(t, "| pick", await pick(p), "| hp", f.me.hp, "pos", JSON.stringify(f.me.pos), "items", JSON.stringify(f.me.items), JSON.stringify(await cam()), f.near.map((u) => `${u.id}:${u.hp}@${u.pos.q},${u.pos.r}`).join(" ")); return f; };
  await p.shot("f1.png"); let f = await st("start");
  await p.tap([240, 400]); await p.sleep(1500); await st("walked by tap"); await p.shot("f2.png");
  await p.drag([200, 300], [280, 420]); await st("dragged"); await p.pinch([195, 330], 80, 220); await st("pinched apart"); await p.pinch([195, 330], 220, 80); await st("pinched in");
  // twist
  const two = (a) => [{ x: 195 + 70 * Math.cos(a), y: 330 + 70 * Math.sin(a), id: 1 }, { x: 195 - 70 * Math.cos(a), y: 330 - 70 * Math.sin(a), id: 2 }];
  await p.cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: two(0) }); for (let i = 1; i <= 12; i++) { await p.cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: two(i * 0.08) }); await p.sleep(16); } await p.cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await p.sleep(500); await st("twisted");
  await p.tap(".camera-fold:visible"); await p.tap(".camera-follow:visible"); await p.tap(".camera-fold:visible"); await p.sleep(900); await st("follow again"); await p.shot("f3.png");
  // an item out of a fight
  await p.tap(".hud-row-switch"); await p.tap(slot(p, "Healing potion")); await p.shot("f4.png"); f = await st("potion picked"); await p.tap(await scr(p, f.me.pos)); await p.sleep(1200); await st("drunk");
  await p.tap(slot(p, "Fire bomb")); await p.tap(await scr(p, { q: f.me.pos.q, r: f.me.pos.r - 2 })); await p.sleep(1500); await st("thrown"); await p.shot("f5.png");
  // something to loot
  const at = { q: f.me.pos.q + 1, r: f.me.pos.r }; await dev(p, { op: "timer", off: true }); await dev(p, { op: "undying", on: true }); await dev(p, { op: "spawn", kinds: ["bandit"], at, tier: 1 }); await p.sleep(400); await dev(p, { op: "start_fight" }); await p.page.waitForSelector(".fight-turn"); await p.tap(".hud-row-switch");
  for (let i = 0; i < 6; i++) { await myTurn(p); await p.sleep(800); f = await foes(p); if (!f.near.length) break; await p.page.evaluate(() => { const z = window.__gqZone; z.view.lookAt(z.believed.units.find((u) => u.side === "hero").pos); }); await p.sleep(700);
    await p.tap(slot(p, "Starbeam")); await p.tap(await scr(p, f.near[0].pos)); await p.sleep(3500); if (!(await foes(p)).near.length) break; if (await p.page.$(".fight-turn.mine")) await p.tap(".ft-end"); await p.sleep(900); }
  await p.shot("f6.png"); await p.page.waitForFunction(() => !document.querySelector(".fight-turn"), null, { timeout: 15000 }); await p.sleep(2500); await p.shot("f7.png");
  const spots = await p.page.evaluate(() => window.__gqZone.believed.loot?.map((l) => [l.id, l.kind, l.pos])); console.log(JSON.stringify(spots));
  await p.tap(await scr(p, spots[0][2])); await p.sleep(2500); await p.shot("f8.png"); console.log("LOOT", await p.audit(32));
  const sl = p.page.locator(".loot-slot").first(); if (await sl.count()) { await p.tap(sl); await p.sleep(700); await p.shot("f9.png"); }
  console.log(p.errors.filter((e) => !/401|404/.test(e)));
} finally { await w.close(); }
