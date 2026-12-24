import { open, PORTRAIT, SMALL, LANDSCAPE, SMALL_LANDSCAPE } from "../phone.mjs";
const w = await open("http://localhost:5203");
const say=(n,a)=>{console.log("== "+n);a.filter(l=>!/dev-corner|"Sound"|scrolled away|by button.primary.big/.test(l)).forEach(l=>console.log("  "+l))};
try {
  const p = await w.player("Ann", null, {size: SMALL});
  await p.go("#menu"); await p.page.waitForSelector(".mm-choice",{timeout:60000}); await p.sleep(1000);
  const snap=async(n)=>{ await p.shot(n+".png"); say(n, await p.audit(32)); await p.resize(SMALL_LANDSCAPE); await p.sleep(250); await p.shot(n+"-l.png"); await p.resize(SMALL); await p.sleep(150);};
  const T=(t)=>p.page.locator("button",{hasText:t}).first();
  await snap("m-home");
  for (const [t,n] of [["Join world","m-join"],["Settings","m-set"],["Log in","m-acc"]]) { await p.tap(p.page.locator(".mm-choice",{hasText:t})); await snap(n); 
    if(n=="m-acc") console.log(await p.page.locator("input").evaluateAll(es=>es.map(e=>e.type+getComputedStyle(e).fontSize)));
    await p.tap(T("Back")); }
  await p.tap(T("Create world")); await p.page.locator(".mm-body input").first().fill("Townies"); await p.tap(p.page.locator(".mm-body button.primary")); await p.sleep(1000);
  await snap("c-1"); await p.page.locator(".cr-steps button").nth(1).click(); await p.sleep(400); await snap("c-2");
  await p.page.locator(".cr-steps button").nth(2).click(); await p.sleep(400); await p.page.locator(".cr-body").evaluate(e=>e.scrollTop=150); await snap("c-3"); await p.resize({width:360,height:380}); await p.tap(".hero-name"); await p.sleep(300); await p.shot("c-3k.png"); 
} finally { await w.close(); }
