import { open, BASE, PORTRAIT, SMALL, LANDSCAPE, info, scr, foes, slot, pick, arena, dev, myTurn, drawn } from "./lib.mjs";
const w = await open(BASE);
try {
  const p = await w.player("Sol", "sage", { size: SMALL }); await p.found("Fighters");
  await p.api("/api/dev/level", { level: 12 });
  await arena(p); await p.sleep(2000);
  const recentre = async () => { await p.page.evaluate(() => { const z = window.__gqZone; z.view.lookAt(z.believed.units.find((u) => u.side === "hero").pos); }); await p.sleep(900); };
  const st = async (t) => { const f = await foes(p); console.log(t, "| pick", await pick(p), "| AP", f.me.ap, "hp", f.me.hp, "pos", JSON.stringify(f.me.pos), "items", JSON.stringify(f.me.items), "| foes", f.near.map((u) => `${u.id}:${u.hp}@${u.pos.q},${u.pos.r}`).join(" ")); return f; };
  const down = (at) => p.cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: at[0], y: at[1], id: 1 }] });
  const up = () => p.cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  const next = async () => { await p.tap(".ft-end"); await myTurn(p, 60000); await p.sleep(1500); await recentre(); };
  await next(); let f = await st("turn 2"); await p.shot("e1.png");
  // which one: two on a hex
  const twice = f.near.find((a) => f.near.some((b) => b.id !== a.id && b.pos.q === a.pos.q && b.pos.r === a.pos.r));
  await p.tap(slot(p, "Starbeam")); await p.tap(await scr(p, (twice ?? f.near[0]).pos)); await p.shot("e2.png");
  const which = p.page.locator(".zone-which button"); console.log("which", !!twice, await which.count());
  if (await which.count()) await p.tap(which.last());
  await p.sleep(700); await p.shot("e3.png"); await p.sleep(3000); f = await st("starbeam used");
  // the log
  await p.tap(".camera-fold:visible"); await p.shot("e4.png"); await p.tap(".camera-log:visible"); await p.sleep(400); await p.shot("e5.png"); console.log("LOG", await p.audit(32));
  const body = await p.page.locator(".fl-body").boundingBox(); const top = () => p.page.$eval(".fl-body", (e) => [e.scrollTop, e.scrollHeight, e.clientHeight]); console.log("log", await top()); await p.drag([body.x + 60, body.y + 20], [body.x + 60, body.y + body.height - 5]); console.log("log scrolled", await top());
  await p.tap(".fl-head").catch(() => {}); await p.tap(".camera-fold:visible");
  // hold to confirm
  await p.page.evaluate(() => localStorage.setItem("gq.holdTap", "1")); await p.page.reload(); await p.page.waitForFunction(() => !!window.__gqZone); await drawn(p); await myTurn(p); await p.sleep(1500);
  f = await st("hold on"); 
  const free = await p.page.evaluate(() => { const z = window.__gqZone, s = z.believed, me = s.units.find((u) => u.side === "hero"); const t = [[0, 1], [-1, 1], [-1, 0], [1, 0], [0, -1], [1, -1]].map(([a, b]) => ({ q: me.pos.q + a, r: me.pos.r + b })).find((h) => { const t = s.map.tiles.find((t) => t.q === h.q && t.r === h.r); return t && t.biome !== "water" && !t.prop && !s.units.some((u) => u.pos.q === h.q && u.pos.r === h.r); }); return t; });
  let at = await scr(p, free); console.log("free", free, at);
  await p.tap(at); await p.sleep(500); await st("tapped: only shown"); await p.shot("e6.png");
  await down(at); await p.sleep(200); await p.shot("e7.png"); await p.sleep(500); await up(); await p.sleep(1500); await st("held: walked");
  await next(); await p.tap(slot(p, "Disengage")); await p.shot("e8.png"); await st("disengage tapped"); await p.hold(slot(p, "Disengage"), 650); await p.sleep(600); await st("disengage held");
  // items
  await p.tap(".hud-row-switch"); console.log(await p.page.$$eval(".hud-slot.act", (l) => l.map((b) => b.getAttribute("aria-label") + ":" + b.getAttribute("aria-disabled")))); await p.shot("e9.png");
  f = await st("before HUD taps");
  for (const s of [".fo-now", ".ft-res", ".fo-round", ".hud-xp", ".ft-ap", ".cm-av"]) { await p.tap(s).catch((e) => console.log(s, e.message.slice(0, 60))); await p.sleep(200); }
  await p.shot("e10.png"); await st("after HUD taps");
  console.log(p.errors.filter((e) => !/401|404/.test(e)));
} finally { await w.close(); }
