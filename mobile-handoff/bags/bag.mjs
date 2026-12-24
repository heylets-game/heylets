import { open, seed, four, sheet, pack, DIR, LANDSCAPE, PORTRAIT, SMALL } from "./lib.mjs";
const w = await open(); let ann;
try {
  ann = await w.player("Ann", "paladin");
  await ann.found("Mobilers"); await seed(ann, ["buckler", "buckler"]);
  await ann.partyHero("Cleo", "mage").catch((e) => console.log(e.message));
  await ann.harbor();
  const pg = ann.page, G = (z) => pg.locator(`.pack-grid-2[data-zone=${z}]`), it = (z, n) => G(z).locator(`button[aria-label^="${n}"]`);
  await ann.tap(".hud-slot.bag"); await pg.waitForSelector(".bag"); await ann.sleep(400);
  await four(ann, "bag"); console.log((await ann.audit()).filter((x) => /small/.test(x)));
  // tap pick up, tap set down
  await ann.tap(it("pack", "Wood")); await ann.shot(DIR + "bagheld.png"); const [gx, gy] = await ann.at(G("pack")); await ann.tap([gx + 60, gy]); console.log("moved to", await it("pack", "Wood").getAttribute("style"));
  await ann.tap(G("pack").locator(".gear").first()); await ann.shot(DIR + "gearheld.png"); await ann.tap(".doll-slot[data-slot=off_hand]"); await ann.sleep(900); console.log("worn:", (await ann.api("/api/me")).inventory.filter((i) => i.equipped).map((i) => i.slot).join());
  await ann.hold(".doll-slot[data-slot=off_hand]"); await ann.shot(DIR + "wornsheet.png"); await ann.tap(pg.locator(".bag-sheet button", { hasText: "Take off" })); await ann.sleep(900);
  await ann.drag(G("pack").locator(".gear").first(), ".doll-slot[data-slot=off_hand]"); await ann.sleep(800); console.log("drag wear:", await pg.locator(".doll-slot[data-slot=off_hand].empty").count() === 0);
  await ann.tap(G("pack").locator(".gear").first()); await ann.tap(pg.locator(".bag-strip button", { hasText: "Sell" })); await ann.sleep(900); console.log("sold:", await pack(ann));
  await ann.tap(pg.locator(".bag-foot button", { hasText: "Tidy" }));
  await ann.tap(pg.locator(".bag-foot button", { hasText: "Your catch" })); await ann.sleep(500); await ann.shot(DIR + "catch.png"); console.log("catch", (await ann.audit()).filter((x) => /OFF/.test(x))); await pg.keyboard.press("Escape"); await ann.sleep(300);
  await ann.tap(".ds-open"); await ann.sleep(400); await four(ann, "stats", "p,l"); await pg.keyboard.press("Escape"); await ann.sleep(300);
  // party
  await ann.tap(pg.locator(".bag-strip button", { hasText: "Party" })); await ann.sleep(700); await four(ann, "party");
  await ann.tap(it("pack", "Stone")); await ann.tap(".party-box"); await ann.sleep(1200); console.log("given:", await pack(ann), await pg.locator(".party-thing").count());
  await ann.tap(pg.locator(".party-thing").last()); await ann.shot(DIR + "partysheet.png"); await ann.tap(pg.locator(".bag-sheet button", { hasText: "Take it" })); await ann.sleep(1200); console.log("taken:", await pack(ann));
  const [px, py] = await ann.at(it("pack", "Wood")); await ann.drag([px, py], ".party-box", { mid: () => ann.shot(DIR + "partydrag.png") }); await ann.sleep(1000); console.log("dragged:", await pack(ann));
  await ann.tap(".party-window .bag-close"); await ann.sleep(300);
  await ann.tap(".bag .bag-min"); await ann.shot(DIR + "folded.png"); await ann.tap(".bag .bag-min"); await ann.tap(".bag-top .bag-close"); console.log("bag shut", await pg.locator(".bag").count());
  await sheet(w, "A", ["bag-p", "bag-s", "bagheld", "gearheld"]); await sheet(w, "B", ["wornsheet", "catch", "stats-p", "folded"]); await sheet(w, "C", ["party-p", "party-s", "partysheet", "partydrag"]); await sheet(w, "D", ["bag-l", "bag-sl", "party-l", "party-sl", "stats-l"]);
} catch (e) { await ann.shot(DIR + "fail.png"); throw e; } finally { console.log(ann?.errors.filter((e) => !/40[14]/.test(e))); await w.close(); }
