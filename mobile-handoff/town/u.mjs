import { open, PORTRAIT, SMALL, LANDSCAPE, SMALL_LANDSCAPE } from "./lib.mjs";
const w = await open();
const step=async(n,f)=>{try{await f()}catch(e){console.log("!! "+n+": "+e.message.split("\n")[0])}};
try {
  const p = await w.player("Ann","paladin",{size:SMALL}); await p.found("Townies");
  p.page.setDefaultTimeout(6000);
  const both=async(n,x=p)=>{await x.snap(n); await x.resize(SMALL_LANDSCAPE); await x.sleep(700); await x.snap(n+"l"); await x.resize(SMALL); await x.sleep(500);};
  await p.go("#pub"); await p.ready();
  await step("rail", async()=>{ const b=await p.page.locator("button").evaluateAll(es=>es.map(e=>[e.className,e.title||e.ariaLabel,JSON.stringify(e.getBoundingClientRect())]).filter(x=>JSON.parse(x[2]).x<60&&JSON.parse(x[2]).y<60)); console.log(b); await p.tap([30,30]); await p.sleep(600); await both("u-rail"); await p.tap(".emote-button"); await p.sleep(400); await both("u-wheel"); });
  await p.harbor(); await p.ready();
  await step("settings", async()=>{ await p.tap(".options-gear"); await p.sleep(500); await p.tap(p.page.getByText("Sound",{exact:true}).first()); await p.sleep(400); await both("u-sound"); });
  await p.harbor(); await p.ready();
  await step("talk", async()=>{ const folk=p.page.getByText("Old Moss").first(); const [x,y]=await p.at(folk); console.log(x,y); await p.tap([x,y+55]); await p.sleep(3500); await both("u-talk"); console.log(await p.page.locator(".talk-choice").allTextContents()); });
  await step("ask", async()=>{ const c=p.page.locator(".talk-choice"); const n=await c.count(); for(let i=0;i<n;i++){ if(/ask|question/i.test(await c.nth(i).textContent())){ await p.tap(c.nth(i)); break; } } await p.sleep(1500); await both("u-ask"); const f=p.page.locator(".talk input, .talk textarea, .dialogue input").first(); await p.tap(f); await p.resize({width:360,height:380}); await p.sleep(500); await p.shot("u-askkb.png"); await p.resize(SMALL)});
  console.log(p.errors.filter(e=>!/401|404/.test(e)));
} finally { await w.close(); }
