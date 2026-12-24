import { open, PORTRAIT, SMALL, LANDSCAPE, SMALL_LANDSCAPE } from "./lib.mjs";
const w = await open();
try {
  const [p,q] = await Promise.all([w.player("Ann","paladin",{size:SMALL}), w.player("Bob","mage")]);
  await p.found("Townies"); await q.join(p.crew);
  await p.partyHero("Cat","rogue"); await p.api("/api/dev/gold",{amount:12500});
  await Promise.all([p.harbor(), q.harbor()]); await p.ready();
  
  await p.resize(SMALL); await p.sleep(400);
  // walk by tap
  const pos=()=>p.page.evaluate(()=>JSON.stringify(Object.keys(window.__harbor)).slice(0,600)); console.log(await pos());
  await p.tap([215,445]); await p.sleep(1500); await p.shot("w-1.png");
  await p.tap(".camera-fold"); await p.snap("w-2"); 
  await p.tap(".camera-rail .emote-button"); await p.snap("w-3"); await p.tap(p.page.locator(".emote-slice").nth(1)); await p.sleep(300); await p.shot("w-4.png");
  await p.tap(".camera-fold");
  await p.tap(".top-tab"); await p.snap("w-5"); await p.tap(".top-drop-close");
  // chat
  await p.tap(".harbor-chat .panel-title"); await p.snap("w-6");
  await p.tap(".harbor-chat input"); await p.page.keyboard.type("Ahoy there"); await p.resize({width:360,height:380}); await p.sleep(400); await p.shot("w-7.png");
  await p.tap(p.page.locator(".harbor-chat button",{hasText:"Say"})); await p.sleep(500); await p.resize({width:667,height:190}); await p.sleep(400); await p.shot("w-8.png");
  await p.resize(SMALL); await p.sleep(300);
  await p.tap(".roster-add"); await p.sleep(500); await p.snap("w-9"); await p.resize(SMALL_LANDSCAPE); await p.sleep(400); await p.snap("w-9l"); await p.tap(".party-picker .win-close, .party-picker [aria-label^=Close]"); await p.resize(SMALL);
  console.log("closed?", await p.page.locator(".party-ask").count(), p.errors.slice(0,5));
} finally { await w.close(); }
