import { run, sheet, press, words, DIR } from "./lib.mjs";
await run(async (w) => { const a = await w.player("Ann", "paladin"); await a.found("Roomers"); await a.seed(); 
 await a.pub(); await a.walk(3,3); await a.page.evaluate(()=>{window.__l=[];for(const t of["pointerdown","pointerup","click","pointercancel"])addEventListener(t,e=>__l.push(t+" "+e.target.tagName+"."+e.target.className+" "+Math.round(e.clientX)+","+Math.round(e.clientY)+" "+Math.round(performance.now())),true)});
 for(let i=0;i<4;i++){ const b=a.page.locator(".tile-action button").last(); if(!await b.count())break; console.log(JSON.stringify(await b.boundingBox()), await a.hit(b)); await a.tap(b); await a.sleep(600); console.log(await a.page.evaluate(()=>__l.splice(0)), await a.page.evaluate(()=>document.body.className)); }
 await a.sleep(1500); await a.shot(DIR+"c.png"); });
