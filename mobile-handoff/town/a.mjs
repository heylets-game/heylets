import { open, PORTRAIT, SMALL, LANDSCAPE, SMALL_LANDSCAPE } from "../phone.mjs";
const w = await open("http://localhost:5203");
const say=(n,a)=>{console.log("== "+n);a.forEach(l=>console.log("  "+l))};
try {
  const p = await w.player("Ann", null, {size: SMALL});
  await p.go("#menu"); await p.page.waitForSelector("button",{timeout:60000}); await p.sleep(1500);
  const snap=async(n)=>{ await p.shot(n+".png"); say(n, await p.audit(36)); };
  await snap("m-home");
  const T=(t)=>p.page.locator("button",{hasText:t}).first();
  await p.tap(T("Create world")); await snap("m-create");
  const inp=p.page.locator(".mm-body input").first(); console.log("font", await inp.evaluate(e=>getComputedStyle(e).fontSize));
  await inp.fill("Townies"); await p.sleep(200);
  await p.page.locator(".mm-body button").last().scrollIntoViewIfNeeded();
  await p.tap(p.page.locator(".mm-body button.primary")); await p.sleep(1500); await snap("c-1");
  await p.resize(SMALL_LANDSCAPE); await p.sleep(500); await snap("c-1-land"); await p.resize(SMALL);
  console.log(p.errors);
} finally { await w.close(); }
