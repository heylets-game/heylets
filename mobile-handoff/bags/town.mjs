import { open, seed, four, sheet, pack, DIR, LANDSCAPE, PORTRAIT, SMALL } from "./lib.mjs";
const w = await open(); let ann;
const W = "/@fs/REPO_ROOT/packages/world/src/index.ts";
try {
  ann = await w.player("Ann", "paladin"); const pg = ann.page;
  await ann.found("Mobilers"); await seed(ann, ["buckler"]); await ann.api("/api/dev/gold", { amount: 5000 });
  await ann.harbor();
  await ann.tap(".hud-slot.bag"); await pg.waitForSelector(".bag"); await four(ann, "bag2", "p,s,l,sl"); await ann.tap(".bag-top .bag-close"); await ann.sleep(300);
  await pg.evaluate(async (W) => { const m = await import(W); window.__harbor.harbor.send({ type: "move", to: m.HARBOR_CHEST }); }, W);
  await pg.locator("button", { hasText: /^Open/ }).first().waitFor({ timeout: 30000 }); await ann.sleep(500); await ann.tap(pg.locator("button", { hasText: /^Open/ }).first()); await pg.waitForSelector(".town-window"); await ann.sleep(600);
  const G = (z) => pg.locator(`.pack-grid-2[data-zone=${z}]`), it = (z, n) => G(z).locator(`button[aria-label^="${n}"]`);
  console.log(await pg.locator(".town-tab").allTextContents());
  await ann.tap(pg.locator(".town-tab").first()); await ann.sleep(400);
  await four(ann, "town"); 
  const [cx, cy] = await ann.at(G("chest")); await ann.drag(G("pack").locator(".gear").first(), [cx, cy + 60]); await ann.sleep(900); console.log("gear in chest", await G("chest").locator(".gear").count(), (await pack(ann)).gear);
  await ann.hold(it("pack", "Wood")); await ann.shot(DIR + "townsheet.png"); await ann.tap(pg.locator(".bag-sheet button", { hasText: "Split" })); await ann.shot(DIR + "townsplit.png"); await ann.tap(pg.locator(".split-prompt button", { hasText: "Put in" })); await ann.sleep(900); console.log("wood", (await pack(ann)).wood);
  // tabs: name, colour
  await ann.tap(".town-edit"); await ann.shot(DIR + "towncolor.png"); await ann.tap(pg.locator(".town-swatch").nth(4)); await pg.keyboard.type("Rope"); await pg.keyboard.press("Enter"); await ann.sleep(600);
  await ann.tap(".town-tab.add"); await ann.sleep(300); await ann.shot(DIR + "townbuy.png"); console.log("buy", (await ann.audit()).filter((x) => /OFF|small: .*town/.test(x))); await ann.tap(pg.locator(".town-naming button", { hasText: "Buy" })); await ann.sleep(1000); console.log(await pg.locator(".town-tab").allTextContents());
  await ann.tap(pg.locator(".town-tab.materials")); await ann.sleep(400); await four(ann, "mats");
  await ann.tap(it("pack", "Stone")); await ann.tap(".town-ledger"); await ann.sleep(900); console.log("stone", (await pack(ann)).stone);
  await ann.hold(".town-place:not(.none)"); await ann.shot(DIR + "placesheet.png"); await ann.tap(pg.locator(".bag-sheet button", { hasText: "Take out" })); await ann.sleep(900); console.log("stone/wood back", await pack(ann));
  await ann.tap(pg.locator(".bag-foot button", { hasText: "Put in all" })); await ann.sleep(900); console.log("all in", await pack(ann));
  await ann.tap(pg.locator(".town-tab.charters")); await ann.sleep(400); await four(ann, "chart", "p,l");
  await ann.tap(".town-window .bag-close"); await ann.sleep(300); console.log("shut", await pg.locator(".bag").count());
  await sheet(w, "A", ["bag2-p", "bag2-s", "town-p", "town-s"]); await sheet(w, "B", ["townsplit", "towncolor", "townbuy", "placesheet"]); await sheet(w, "C", ["mats-p", "mats-s", "chart-p"]); await sheet(w, "D", ["bag2-l", "bag2-sl", "town-l", "town-sl", "mats-l", "mats-sl"]);
} catch (e) { await ann.shot(DIR + "fail.png"); throw e; } finally { console.log(ann?.errors.filter((e) => !/40[14]/.test(e))); await w.close(); }
