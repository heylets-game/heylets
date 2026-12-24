import { open, seed, four, sheet, pack, DIR, LANDSCAPE, PORTRAIT, SMALL } from "./lib.mjs";
const w = await open(); let ann;
try {
  ann = await w.player("Ann", "paladin"); const pg = ann.page;
  await ann.found("Mobilers"); await seed(ann, ["buckler"]); await ann.api("/api/dev/gold", { amount: 5000 });
  await ann.api("/api/hut/plot", { plot: 0 }); await ann.api("/api/hut/bin", {});
  await ann.api("/api/dev/material", { kind: "wood", qty: 20 });
  await ann.harbor();
  await ann.tap(".hud-slot.bag"); await pg.waitForSelector(".bag.panel"); await four(ann, "wide", "l,sl", LANDSCAPE);
  const G = (z) => pg.locator(`.pack-grid-2[data-zone=${z}]`);
  { const [x, y] = await ann.at(".doll-slot[data-slot=off_hand]"); await ann.drag(G("pack").locator(".gear").first(), [x, y + 55], { mid: () => ann.shot(DIR + "widedrag.png") }); await ann.sleep(800); console.log("drag wear", await pg.locator(".doll-slot[data-slot=off_hand].empty").count() === 0); }
  { const [x, y] = await ann.at(G("pack")); await ann.drag(".doll-slot[data-slot=off_hand]", [x + 60, y + 50]); await ann.sleep(800); console.log("drag off", (await pack(ann)).gear); }
  await ann.tap(".bag-top .bag-min"); await ann.shot(DIR + "folded.png"); await ann.tap(".bag-top .bag-min"); await ann.sleep(300); await ann.shot(DIR + "unfolded.png"); await ann.tap(".bag-top .bag-close"); console.log("bag shut", await pg.locator(".bag.panel").count()); await ann.resize(PORTRAIT);
  const id = (await ann.api("/api/me")).player.id;
  await ann.go(`#hut/${id}`); await pg.waitForFunction(() => !!window.__hut?.renderer?.current, null, { timeout: 40000 }); await ann.sleep(2500); await ann.nowrench();
  await ann.shot(DIR + "hut.png");
  // the chest: walk beside it, then tap it in the room
  const f = await pg.evaluate(() => { const h = window.__hut.hut, c = h.furnishings.find((x) => x.defId === "storage_chest"); h.send({ type: "move", to: { q: c.q, r: c.r + 1 } }); return c; }); await ann.sleep(2500);
  const btn = pg.locator("button", { hasText: /^Open/ }).first(); if (await btn.count()) await ann.tap(btn); else console.log("no Open button", f);
  await pg.waitForSelector(".chest-window", { timeout: 8000 }); await ann.sleep(600); await four(ann, "chest");
  const it = (z, n) => G(z).locator(`button[aria-label^="${n}"]`);
  const [cx, cy] = await ann.at(G("chest")); await ann.tap(it("pack", "Wood")); await ann.tap([cx, cy]); await ann.sleep(900); console.log("stowed", await pack(ann));
  await ann.hold(it("chest", "Wood")); await ann.tap(pg.locator(".bag-sheet button", { hasText: "Split" })); await ann.tap(pg.locator(".split-prompt button", { hasText: "1" }).first()); await ann.shot(DIR + "chestsplit.png"); await ann.tap(pg.locator(".split-prompt button", { hasText: /^Take/ })); await ann.sleep(900); console.log("one back", await pack(ann));
  await ann.tap(G("pack").locator(".gear").first()); await ann.tap(pg.locator(".bag-strip button", { hasText: "Stow" })); await ann.sleep(900); console.log("gear stowed", (await pack(ann)).gear, await G("chest").locator(".gear").count());
  await ann.resize(LANDSCAPE); await ann.sleep(400); { const [x, y] = await ann.at(G("pack")); await ann.drag(G("chest").locator(".gear").first(), [x, y + 60], { mid: () => ann.shot(DIR + "chestdrag.png") }); } await ann.sleep(900); console.log("dragged out", (await pack(ann)).gear); await ann.resize(PORTRAIT);
  await ann.tap(".chest-window .bag-close"); await ann.sleep(300); console.log("chest", await pg.locator(".chest-window").count(), "bag", await pg.locator(".bag.panel").count()); await ann.shot(DIR + "chestshut.png"); if (await pg.locator(".bag.panel").count()) await ann.tap(".bag-top .bag-close");
  await sheet(w, "D", ["wide-l", "wide-sl", "widedrag", "folded", "unfolded"]); await sheet(w, "A", ["chest-p", "chest-s", "chestsplit", "chestshut"]); await sheet(w, "B", ["chest-l", "chest-sl", "chestdrag"]);
} catch (e) { await ann.shot(DIR + "fail.png"); throw e; } finally { console.log(ann?.errors.filter((e) => !/40[14]/.test(e))); await w.close(); }
