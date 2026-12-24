import { open, PORTRAIT, SMALL, LANDSCAPE, SMALL_LANDSCAPE } from "./lib.mjs";
const w = await open();
const step=async(n,f)=>{try{await f()}catch(e){console.log("!! "+n+": "+e.message.split("\n")[0])}};
try {
  const [p,q] = await Promise.all([w.player("Ann","paladin",{size:SMALL}), w.player("Bob","mage",{size:SMALL})]);
  await p.found("Townies"); await q.join(p.crew);
  await p.api("/api/dev/gold",{}).catch(()=>{});
  const both=async(n,x=p)=>{await x.snap(n); await x.resize(SMALL_LANDSCAPE); await x.sleep(700); await x.snap(n+"l"); await x.resize(SMALL); await x.sleep(500);};
  await Promise.all([p.harbor(),q.harbor()]); await p.ready(); await q.ready();
  await step("settings", async()=>{ await p.tap('.hud-tabs button:last-child'); await p.sleep(500); const s=p.page.getByRole("button",{name:/sound/i}).first(); await p.tap(s); await p.sleep(400); await both("t-sound"); });
  await p.harbor(); await p.ready();
  await step("roster card", async()=>{ await p.resize(SMALL_LANDSCAPE); await p.sleep(700); await p.tap(".roster-avatars button:not(.roster-add)"); await p.sleep(500); await p.snap("t-card"); await p.resize(SMALL); });
  await p.harbor(); await p.ready();
  await step("board", async()=>{ await p.page.evaluate(()=>{const col=14,r=14; window.__harbor.harbor.send({type:"move",to:{q:col-Math.floor(r/2)*0,r}});}); });
  // the map
  await step("map", async()=>{ await p.map(); await p.ready(); await both("t-map"); await p.tap(".chat.panel button"); await p.sleep(500); await both("t-mapchat"); });
  await step("mapmenu", async()=>{ await p.tap('.hud-tabs button:last-child'); await p.sleep(600); await both("t-mapmenu"); });
  await step("mapsizes", async()=>{ await p.go(p.page.url().split("#")[1]?"#"+p.page.url().split("#")[1]:""); await p.ready(); await p.resize(PORTRAIT); await p.sleep(600); await p.snap("t-mapP"); await p.resize(LANDSCAPE); await p.sleep(600); await p.snap("t-mapL"); await p.resize(SMALL);});
  await step("pub", async()=>{ await q.go("#pub"); await q.ready(); await both("t-pub",q); });
  await step("pub wheel", async()=>{ const b=q.page.locator('[aria-label*="mote"],[title*="mote"]').first(); console.log("emote", await b.boundingBox()); await q.tap(b); await q.sleep(500); await q.shot("t-wheel.png"); });
  console.log(p.errors.concat(q.errors).filter(e=>!/401|404/.test(e)));
} finally { await w.close(); }
