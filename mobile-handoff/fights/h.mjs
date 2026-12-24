import { open, BASE, PORTRAIT, SMALL, LANDSCAPE, SMALL_LANDSCAPE, info, scr, foes, dev, drawn } from "./lib.mjs";
const w = await open(BASE);
try {
  const p = await w.player("Sal", "sage", { size: SMALL }); await p.found("Fighters"); await p.partyHero("Bram", "paladin");
  await p.map({ size: "small", groups: 0, party: 2, voyage: { ship: "sloop", deck: { cols: 3, rows: 8 }, hull: 60, hold: 8, ms: 600000 }, name: "Salvage waters" }); await drawn(p); await p.sleep(1500);
  await dev(p, { op: "calm_sea", on: true }); await p.shot("h1.png"); console.log("VOYAGE", await p.audit(32));
  const st = async (t) => { const f = await foes(p); console.log(t, "|", f.s.units.map((u) => `${u.n}:${u.hp}${u.down ? "down" : ""}@${u.pos.q},${u.pos.r}`).join(" ")); return f; };
  await st("start");
  await p.tap(p.page.locator(".cm-av").nth(0)); await p.shot("h2.png"); const wt = p.page.locator(".cm-menu-item", { hasText: "Walk together" }); console.log("walk together", await wt.count()); if (await wt.count()) await p.tap(wt);
  await p.tap(".vb-info-button"); await p.sleep(300); await p.shot("h3.png"); await p.tap(".vb-name"); 
  const stations = await p.page.evaluate(() => { const v = window.__gqZone.view; return [...(v.stands?.keys?.() ?? [])]; }); console.log("stands", stations);
  const kinds = await p.page.evaluate(async () => { const m = await import("/@fs/REPO_ROOT/packages/world/src/index.ts"); return m.stationsOn(window.__gqZone.believed.options.voyage).map((s) => ({ id: s.id, kind: s.kind, pos: s.pos, side: s.side })); }).catch((e) => e.message); console.log(JSON.stringify(kinds));
  const goTo = async (kind) => { const s = kinds.find((k) => k.kind === kind); await p.page.evaluate((s) => window.__gqZone.view.lookAt(s.pos), s); await p.sleep(1000); await p.tap(await scr(p, s.pos)); await p.sleep(3500); await st("to " + kind); return s; };
  await goTo("helm"); await p.shot("h4.png"); console.log("HELM", await p.audit(32)); await p.resize(SMALL_LANDSCAPE); await p.sleep(800); await p.shot("h4l.png"); await p.resize(SMALL); await p.sleep(500);
  const wheel = p.page.locator(".helm-wheel button"); console.log(await wheel.count()); await p.tap(wheel.first()); await p.sleep(700);
  const g = await goTo("harpoon"); await p.shot("h5.png");
  // draw the harpoon back at the water and loose it
  const at = await scr(p, { q: g.pos.q + g.side * 3, r: g.pos.r }); console.log("water at", at);
  const hold0 = await p.page.evaluate(() => window.__gqZone.believed.voyage);  console.log(JSON.stringify(hold0).slice(0, 300));
  await p.cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: at[0], y: at[1], id: 1 }] }); await p.sleep(900); await p.shot("h6.png"); await p.cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await p.sleep(500); await p.shot("h7.png");
  console.log("ready after", JSON.stringify(await p.page.evaluate(() => window.__gqZone.believed.voyage.ready))); await st("after harpoon");
  await goTo("cannon"); await p.shot("h8.png"); await dev(p, { op: "leak" }); await p.sleep(800); await p.shot("h9.png"); await goTo("hatch"); await p.sleep(1500); await p.shot("h10.png"); console.log("HOLD", await p.audit(32));
  console.log(p.errors.filter((e) => !/401|404/.test(e)));
} finally { await w.close(); }
