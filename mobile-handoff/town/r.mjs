import { open, PORTRAIT, SMALL, LANDSCAPE, SMALL_LANDSCAPE } from "./lib.mjs";
const w = await open();
try {
  const [p,q] = await Promise.all([w.player("Ann","paladin",{size:SMALL}), w.player("Bob","mage",{size:SMALL})]);
  await p.found("Townies"); await q.join(p.crew); 
  const both=async(n,x=p)=>{await x.snap(n); await x.resize(SMALL_LANDSCAPE); await x.sleep(600); await x.snap(n+"l"); await x.resize(SMALL); await x.sleep(400);};
  await Promise.all([p.harbor(),q.harbor()]); await q.ready();
  await p.api("/api/dev/atlas",{op:"stone"}).catch(e=>console.log(e.message));
  await p.go("#atlas"); await p.page.waitForSelector(".atlas-tag-at",{state:"attached",timeout:40000}); await p.sleep(6000); await both("r-atlas");
  // tap at places until a panel opens
  const spots=await p.page.locator(".atlas-tag:not(.is-harbor)").evaluateAll(es=>es.map(e=>{const r=e.parentElement.getBoundingClientRect();return [r.x,r.y]}).filter(([x,y])=>x>20&&x<340&&y>90&&y<560)); console.log(spots.length);
  for (const s of spots){ await p.tap(s); await p.sleep(900); if(await p.page.locator(".atlas-panel").count()) break; }
  await both("r-place"); console.log(await p.page.locator(".atlas-panel button").allTextContents());
  const stone=p.page.locator(".atlas-pack-stone:not(.cut)").first(); if(await stone.count()){ await p.tap(stone); await p.sleep(900); await both("r-stone"); }
  const go=p.page.locator(".atlas-go button.primary").first(); console.log("go", await go.textContent().catch(()=>null)); if(await go.count()){ await p.tap(go); await p.sleep(1500); await p.shot("r-went.png"); await both("r-muster",q);
   const y=q.page.locator(".muster-buttons button").first(); if(await y.count()){ await q.tap(y); await q.sleep(500); await q.shot("r-said.png"); } }
  console.log(p.errors.concat(q.errors).filter(e=>!/401|404/.test(e)));
} finally { await w.close(); }
