import { open, seed, four, sheet, pack, DIR, LANDSCAPE, PORTRAIT, SMALL } from "./lib.mjs";
const w = await open(); let ann;
try {
  ann = await w.player("Ann", "paladin"); const pg = ann.page;
  await ann.found("Mobilers"); await ann.api("/api/dev/level", { level: 6 }); await ann.harbor();
  await ann.tap(pg.locator(".cm-av").first()); await ann.sleep(400); const hs = pg.locator("button", { hasText: "Hero sheet" }); if (await hs.count()) await ann.tap(hs.first());
  await pg.waitForSelector(".hs-sheet .hs-body"); await ann.sleep(500); await four(ann, "hs"); console.log((await ann.audit()).filter((x) => /small/.test(x) && !/hud|roster|cm-|chat|min-btn/i.test(x)));
  await ann.tap(pg.locator(".hs-slot .tile").nth(1)); await ann.shot(DIR + "hsitem.png");
  await pg.evaluate(() => (document.querySelector(".hs-body").scrollTop = 0)); await ann.tap(pg.locator("button", { hasText: "Change name" })); await ann.shot(DIR + "hsname.png"); console.log("font", await pg.evaluate(() => getComputedStyle(document.querySelector(".hs-rename input")).fontSize));
  await pg.locator(".hs-rename input").fill("Annie Bell"); await ann.tap(pg.locator(".hs-rename button", { hasText: "Save" })); await ann.sleep(900); console.log("name", await pg.locator(".hs-name-text").textContent());
  await ann.tap(pg.locator("button", { hasText: "Change look" })); await ann.sleep(900); await four(ann, "look"); await ann.shot(DIR + "x.png");
  await ann.tap(pg.locator(".look-chip").nth(2)); await ann.tap(pg.locator(".look-dialog-foot .primary")); await ann.sleep(1200); console.log("look open", await pg.locator(".look-dialog").count());
  await ann.tap(pg.locator(".hs-sheet .logbook-btn")); await pg.waitForSelector(".book"); await ann.sleep(400); await four(ann, "book", "p,l");
  console.log(await pg.locator(".ribbon").allTextContents());
  await ann.tap(pg.locator(".ribbon", { hasText: /Skills/i })); await ann.sleep(400); await four(ann, "skills", "p,s,l");
  console.log((await ann.audit()).filter((x) => /book|ability|ribbon/.test(x)));
  await ann.tap(pg.locator(".ability-slot").first()); await ann.sleep(400); await ann.shot(DIR + "slot.png"); const pool = pg.locator(".book-pool-item"); console.log("pool", await pool.count()); if (await pool.count()) { await pool.first().scrollIntoViewIfNeeded(); await ann.tap(pool.first()); await ann.sleep(900); await ann.shot(DIR + "slotted.png"); }
  const pass = pg.locator(".book-passive:not(:disabled)"); console.log("passives", await pass.count()); if (await pass.count()) { await pass.first().scrollIntoViewIfNeeded(); await ann.sleep(200); await ann.tap(pass.first()); await ann.sleep(900); await ann.shot(DIR + "passive.png"); }
  await ann.tap(".book-close"); console.log("book", await pg.locator(".book").count());
  await sheet(w, "A", ["hs-p", "hs-s", "hsitem", "hsname"]); await sheet(w, "B", ["look-p", "look-s", "book-p", "skills-p"]); await sheet(w, "C", ["slot", "slotted", "passive"]); await sheet(w, "D", ["hs-l", "hs-sl", "look-l", "look-sl", "book-l", "skills-l"]);
} catch (e) { await ann.shot(DIR + "fail.png"); throw e; } finally { console.log(ann?.errors.filter((e) => !/40[14]/.test(e))); await w.close(); }
