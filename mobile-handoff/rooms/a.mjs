import { run, sheet } from "./lib.mjs";
await run(async (w) => { const a = await w.player("Ann", "paladin"); await a.found("Roomers"); await a.seed(); 
 await a.pub(); const f = await a.four("a-room", "p,l");
 await a.walk(3,3); console.log(await a.page.locator(".tile-action").allTextContents());
 f.push(...await a.four("a-counter","p"));
 await a.tap(a.page.locator(".tile-action").first()); await a.sleep(1500); f.push(...await a.four("a-talk","p,l"));
 console.log(await a.page.locator("button").allTextContents());
 await sheet(w,"A",f); console.log(a.errors.slice(0,5)); });
