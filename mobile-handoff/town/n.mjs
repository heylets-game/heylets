import { open, PORTRAIT, SMALL, LANDSCAPE, SMALL_LANDSCAPE } from "./lib.mjs";
const w = await open();
try {
  const p = await w.player("Ann","paladin",{size:SMALL});
  await p.found("Townies"); await p.api("/api/dev/material",{kind:"wood",qty:20});
  await p.harbor(); await p.ready();
  const both=async(n)=>{await p.snap(n); await p.resize(SMALL_LANDSCAPE); await p.sleep(500); await p.snap(n+"l"); await p.resize(SMALL); await p.sleep(400);};
  // pinch over the bar and over the view: the page itself must not zoom
  await p.pinch([180,590],40,160); await p.pinch([180,330],60,200); console.log("page zoom", await p.page.evaluate(()=>visualViewport.scale)); await p.shot("n-pinch.png");
  await p.drag([180,400],[100,300]); await p.shot("n-pan.png");
  await p.tap(".hud-tab[aria-label=Logbook]"); await p.tap(p.page.locator(".ribbon",{hasText:"Catch"})); await p.sleep(400); await both("n-catch"); await p.tap(p.page.locator(".catch-book button",{hasText:"Close"})); await p.tap(".book-close");
  console.log("books", await p.page.locator(".book,.catch-book").count());
  await p.page.evaluate(()=>window.__harbor.harbor.send({type:"move",to:{q:14,r:14}}));
  await p.page.waitForSelector(".hud-here button",{timeout:20000}).catch(()=>{}); await p.sleep(2500); await p.snap("n-here"); console.log(await p.page.locator(".hud-here").allTextContents());
  const b=p.page.locator(".hud-here button.primary"); if(await b.count()){await p.tap(b.first()); await p.sleep(500); await both("n-notice");}
  await p.go("&stale"); 
  await p.page.goto("http://localhost:5203/?stale"); await p.page.waitForSelector(".new-version",{timeout:20000}).catch(()=>{}); await p.sleep(1500); await p.ready().catch(()=>{}); await both("n-new"); const m=p.page.locator(".new-version-more"); if(await m.count()){await p.tap(m); await both("n-new2");}
  console.log(p.errors.filter(e=>!/401|404/.test(e)));
} finally { await w.close(); }
