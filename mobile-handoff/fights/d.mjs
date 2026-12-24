import { open, BASE, PORTRAIT, SMALL, LANDSCAPE, info, scr, foes, slot, pick, arena, dev, myTurn, drawn } from "./lib.mjs";
const w = await open(BASE);
try {
  const p = await w.player("Sol", "sage", { size: SMALL }); await p.found("Fighters");
  await p.api("/api/dev/level", { level: 20 }); await p.api("/api/dev/unlock-all", { on: true });
  let i = 0; for (const a of ["star_cluster", "meteor_shower", "great_comet"]) await p.api("/api/character/ability", { slot: i++, ability: a });
  await arena(p); await p.sleep(2500);
  const recentre = async () => { await p.page.evaluate(() => { const z = window.__gqZone; z.view.lookAt(z.believed.units.find((u) => u.side === "hero").pos); }); await p.sleep(900); };
  const st = async (t) => { const f = await foes(p); console.log(t, "| pick", await pick(p), "| AP", f.me.ap, "pos", JSON.stringify(f.me.pos), "| foes", f.near.map((u) => `${u.id}:${u.hp}@${u.pos.q},${u.pos.r}`).join(" ")); return f; };
  const down = (at) => p.cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: at[0], y: at[1], id: 1 }] });
  const up = () => p.cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  let f = await st("start");
  // which one
  await p.tap(slot(p, "Starbeam")); await p.shot("d1.png"); await p.tap(await scr(p, f.near[0].pos)); await p.shot("d2.png");
  const which = p.page.locator(".zone-which button"); console.log("which", await which.count(), await which.first().boundingBox().catch(() => null));
  if (await which.count()) await p.tap(which.first()); await p.sleep(350); await p.shot("d3.png"); await p.sleep(3500); await st("starbeam");
  // end turn, wait for ours
  const next = async () => { await p.tap(".ft-end"); await p.sleep(600); await p.shot("d-wait.png"); await myTurn(p, 60000); await p.sleep(2600); await recentre(); };
  await next(); f = await st("next");
  await p.tap(slot(p, "Meteor Shower")); await p.tap(await scr(p, f.near[0].pos)); await st("meteor one"); await p.shot("d4.png");
  await p.tap(p.page.locator(".aim-keys button", { hasText: "Undo" })); await st("undone");
  let at = await scr(p, f.near[0].pos); await down(at); await p.sleep(300); await p.shot("d5.png"); await up(); await p.sleep(400);
  await p.tap(p.page.locator(".aim-keys button", { hasText: "Use it" })); await p.sleep(1200); await p.shot("d6.png"); await p.sleep(4000); f = await st("meteor used");
  await next(); f = await st("next");
  await p.tap(slot(p, "Great Comet")); at = await scr(p, f.near[0].pos); await down(at); await p.sleep(400); await p.shot("d7.png"); await up(); await p.sleep(4500); await st("comet");
  // HUD taps never act on the map
  await next(); f = await st("before HUD taps");
  for (const s of [".fo-now", ".ft-res", ".hud-crest", ".fo-round", ".hud-xp", ".cm-av", ".ft-ap"]) { await p.tap(s).catch((e) => console.log(s, e.message.slice(0, 60))); await p.sleep(300); }
  const tb = await p.page.locator(".fight-turn-bar").boundingBox(), hr = await p.page.locator(".hud-rack").boundingBox(); console.log("gap", tb, hr);
  await p.shot("d8.png"); await st("after HUD taps");
  console.log(p.errors.filter((e) => !/401|404/.test(e)));
} finally { await w.close(); }
