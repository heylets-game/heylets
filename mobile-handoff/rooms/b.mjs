import { run, sheet, press, words } from "./lib.mjs";
await run(async (w) => { const a = await w.player("Ann", "paladin"); await a.found("Roomers"); await a.seed(); 
 await a.pub(); const f=[]; 
 await a.walk(3,3); await press(a,"Talk to",".tile-action button"); await a.sleep(1500); await words(a);
 await press(a,"board",".talk-choice"); await a.sleep(1500); f.push(...await a.four("b-bar"));
 await press(a,"Order"); await a.sleep(800); f.push(...await a.four("b-ate","p"));
 await press(a,"Back to",".talk-back"); await press(a,"records",".talk-choice"); await a.sleep(1000); f.push(...await a.four("b-rec")); console.log(await a.page.locator(".overlay button, .panel button").allTextContents());
 await press(a,"Close",".overlay button"); await press(a,"fish to sell",".talk-choice"); await a.sleep(1000); f.push(...await a.four("b-fish"));
 await sheet(w,"B",f,2000); console.log(a.errors.slice(4)); });
