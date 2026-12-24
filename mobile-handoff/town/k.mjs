import { open, PORTRAIT, SMALL, LANDSCAPE, SMALL_LANDSCAPE } from "./lib.mjs";
const w = await open();
try {
  const [p,q] = await Promise.all([w.player("Ann","paladin",{size:SMALL}), w.player("Bob","mage")]);
  await p.found("Townies"); await q.join(p.crew); await p.api("/api/dev/level",{level:4}).catch(e=>console.log(e.message));
  await Promise.all([p.harbor(), q.harbor()]); await p.ready();
  const both=async(n)=>{await p.snap(n); await p.resize(SMALL_LANDSCAPE); await p.sleep(400); await p.snap(n+"l"); await p.resize(SMALL); await p.sleep(300);};
  await p.tap(".harbor-chat .panel-title"); await p.tap(".harbor-chat input"); await p.page.keyboard.type("Ahoy there"); await p.resize({width:667,height:190}); await p.sleep(400); await p.shot("k-chatk.png");
  await p.tap(p.page.locator(".harbor-chat button",{hasText:"Say"})); await p.sleep(500); console.log("said:", await p.page.locator(".harbor-chat .line").allTextContents());
  await p.resize(SMALL_LANDSCAPE); await p.sleep(300); await p.shot("k-chatl.png"); await p.resize(SMALL); await p.sleep(300); await p.tap(".harbor-chat .min-btn");
  await p.tap(".theirs .cm-av"); await both("k-card");
  if (!await p.page.locator(".cm-card").count()) await p.tap(".theirs .cm-av");
  await p.tap(p.page.locator(".cm-card button",{hasText:"Hero sheet"})); await p.sleep(500); await p.shot("k-sheet.png");
  await p.page.keyboard.press("Escape"); await p.go(""); await p.ready();
  await p.tap(".hud-tab[aria-label=Logbook]"); await p.sleep(400); const plus=p.page.locator(".book-plus").first(); await plus.scrollIntoViewIfNeeded(); await p.sleep(200); await p.tap(plus); await p.sleep(400); await p.shot("k-book.png");
  await p.tap(p.page.locator(".ribbon",{hasText:"Catch"})); await p.sleep(400); await both("k-catch"); await p.page.locator(".catch-book button",{hasText:"Close"}).tap(); await p.tap(".book-close");
  // notice board
  const send=(q,r)=>p.page.evaluate(([q,r])=>window.__harbor.harbor.send({type:"move",to:{q,r}}),[q,r]);
  await send(21,14); await p.page.waitForSelector(".hud-here button",{timeout:20000}); await p.sleep(5000); await p.snap("k-here"); console.log(await p.page.locator(".hud-here").allTextContents());
  const b=p.page.locator(".hud-here button",{hasText:/board|Read/i}); if(await b.count()){await p.tap(b.first()); await p.sleep(400); await both("k-notice");}
  // reset board: camera
  await p.go("#atlas"); await p.sleep(7000); await both("k-atlas");
  await p.go("&stale"); 
  console.log(p.errors.filter(e=>!/401|404/.test(e)));
} finally { await w.close(); }
