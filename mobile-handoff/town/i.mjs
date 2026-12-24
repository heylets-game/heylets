import { open, PORTRAIT, SMALL, LANDSCAPE, SMALL_LANDSCAPE } from "./lib.mjs";
const w = await open();
try {
  const [p,q] = await Promise.all([w.player("Ann","paladin",{size:SMALL}), w.player("Bob","mage")]);
  await p.found("Townies"); await q.join(p.crew); await p.api("/api/dev/level",{level:4}).catch(e=>console.log(e.message));
  await Promise.all([p.harbor(), q.harbor()]); await p.ready();
  const both=async(n)=>{await p.snap(n); await p.resize(SMALL_LANDSCAPE); await p.sleep(400); await p.snap(n+"l"); await p.resize(SMALL); await p.sleep(300);};
  // chat: say, with keyboard
  await p.tap(".harbor-chat .panel-title"); await p.tap(".harbor-chat input"); await p.page.keyboard.type("Ahoy there"); await p.resize({width:667,height:190}); await p.sleep(400); await p.shot("j-chatk.png");
  await p.tap(p.page.locator(".harbor-chat button",{hasText:"Say"})); await p.sleep(500); console.log("said:", await p.page.locator(".harbor-chat .line").allTextContents());
  await p.resize(SMALL_LANDSCAPE); await p.sleep(300); await p.shot("j-chatl.png"); await p.resize(SMALL); await p.tap(".harbor-chat .min-btn");
  // drag the folded chat by its title
  await p.drag(".harbor-chat .panel-title",[200,330]); await p.shot("j-drag.png"); await p.drag(".harbor-chat .panel-title",[80,515]);
  await p.tap(".options-gear"); await both("j-menu");
  for (const t of ["Sound","Graphics","Interface"]) { await p.tap(p.page.locator(".menu-tab",{hasText:t})); await both("j-"+t); await p.tap(".menu-back"); }
  await p.tap(".menu-resume");
  await p.tap(".hud-tab[aria-label=Logbook]"); await p.sleep(500); await both("j-book");
  const tabs=await p.page.locator(".ribbon").allTextContents(); console.log(tabs);
  for (let i=1;i<tabs.length;i++){ await p.tap(p.page.locator(".ribbon").nth(i)); await p.sleep(400); await p.snap("j-book"+i); }
  await p.tap(".book-close"); console.log("book closed", await p.page.locator(".book").count());
  const bob=p.page.locator(".theirs .cm-av").first(); await p.tap(bob); await both("j-card");
  await p.tap(p.page.locator(".cm-card button",{hasText:"Hero sheet"})); await p.sleep(500); await p.shot("j-sheet.png");
} finally { await w.close(); }
