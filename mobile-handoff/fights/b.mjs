import { open, BASE, PORTRAIT, SMALL, LANDSCAPE, SMALL_LANDSCAPE, info, scr, toFight, myTurn } from "./lib.mjs";
const w = await open(BASE);
try {
  const p = await w.player("Mira", "mage"); await p.found("Fighters");
  await p.partyHero("Bram", "paladin").catch((e) => console.log("party", e.message));
  await p.api("/api/dev/level", { level: 8, party: true }); 
  await p.map({ size: "small", groups: 3, party: 4, obstacles: 1 });
  await p.sleep(5000); await p.shot("b1.png");
  console.log("fight", await toFight(p)); await p.sleep(300); await p.shot("b2.png");
  await myTurn(p).catch(() => console.log("no turn")); await p.sleep(500); await p.shot("b3.png"); await p.sleep(2400); await p.shot("b4.png"); console.log("FIGHT", await p.audit(36));
  console.log(await p.page.$$eval(".hud-slot.act", (l) => l.map((b) => b.getAttribute("aria-label"))));
  const before = await info(p); console.log(JSON.stringify(before.fight), before.units.length);
  // drag the order
  const v = await p.page.locator(".fo-view").boundingBox(); console.log("view", v, await p.page.$eval(".fo-track", (e) => [e.style.translate, e.scrollWidth]));
  await p.drag([v.x + v.width - 20, 30], [v.x + 20, 30]); console.log("after drag", await p.page.$eval(".fo-track", (e) => e.style.translate)); await p.shot("b5.png");
  // a face tapped, with the magnifier
  await p.tap(".camera-look"); await p.tap(p.page.locator(".fo-face.enemy").last()); await p.sleep(900); await p.shot("b6.png");
  await p.resize(LANDSCAPE); await p.sleep(900); await p.shot("b7.png");
  console.log(p.errors.filter((e) => !/401|404/.test(e)));
} finally { await w.close(); }
