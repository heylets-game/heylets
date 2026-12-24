import { run, sheet, press } from "./lib.mjs";
await run(async (w) => { const a = await w.player("Ann", "paladin"), b = await w.player("Bob","mage"); await a.found("Roomers"); await b.join(a.crew); await a.seed(); await b.seed();
 await a.pub(); await b.pub(); const f=[]; 
 await a.walk(7,5); await b.walk(7,5); await a.sleep(1500); f.push(...await a.four("t-open"));
 await press(a,"How to play"); f.push(...await a.four("t-rules")); await press(a,"Hide the rules");
 await press(a,"Free",".td-row button"); await press(b,"Sit",".td-row button"); await press(a,"Start the game"); await a.sleep(1500);
 for(let i=0;i<4;i++){ for(const p of [a,b]) if(await p.btn("Bid",".td-row button").count()||await p.btn("Raise",".td-row button.primary").count()){ if(i==0){f.push(...await p.four("t-turn"));} if(i<2) await press(p,/Bid|Raise/,".td-row button.primary"); else {await press(p,"Call"); i=9;} await p.sleep(1200); break;} }
 await a.sleep(500); f.push(...await a.four("t-called","p,l"));
 await sheet(w,"T1",f,2000); console.log(a.errors.slice(4)); });
