import { open, seed, four, sheet, pack, DIR, LANDSCAPE, PORTRAIT, SMALL } from "./lib.mjs";
const w = await open(); let ann, bob;
try {
  ann = await w.player("Ann", "paladin"); bob = await w.player("Bob", "mage");
  await ann.found("Mobilers"); await bob.join(ann.crew);
  await seed(ann); await seed(bob);
  await Promise.all([ann.harbor(), bob.harbor()]);
  console.log("before", await pack(ann), await pack(bob));
  // Bob starts it from Ann's card.
  await bob.tap(bob.page.locator(".cm-av").nth(1)); await bob.sleep(400); await bob.shot(DIR + "card.png");
  await bob.tap(bob.page.locator("button", { hasText: /^Trade$/ })); await bob.page.waitForSelector(".trade-window");
  await ann.page.waitForSelector(".trade-notice.incoming"); await ann.shot(DIR + "notice.png");
  await ann.tap(ann.page.locator(".trade-notice button", { hasText: "Look" })); await ann.page.waitForSelector(".trade-window"); await ann.sleep(500);
  const G = (p, zone) => p.page.locator(`.pack-grid-2[data-zone=${zone}]`);
  const item = (p, zone, name) => G(p, zone).locator(`button[aria-label^="${name}"]`);
  // drag the shield over
  const [gx, gy] = await ann.at(G(ann, "chest"));
  await ann.drag(item(ann, "pack", "Buckler").or(G(ann, "pack").locator(".gear")).first(), [gx, gy + 40], { mid: () => ann.shot(DIR + "drag.png") });
  console.log("after drag, on table:", await G(ann, "chest").locator(".pack-item").count());
  // tap wood, tap the table
  await ann.tap(item(ann, "pack", "Wood")); await ann.shot(DIR + "held.png"); await ann.tap([gx + 100, gy]); 
  console.log("after tap, on table:", await G(ann, "chest").locator(".pack-item").count());
  // and back by the button in the strip
  await ann.tap(item(ann, "chest", "Wood")); await ann.tap(ann.page.locator(".bag-strip button", { hasText: "Take back" }));
  console.log("taken back:", await G(ann, "chest").locator(".pack-item").count());
  // split by holding
  await ann.hold(item(ann, "pack", "Wood")); await ann.shot(DIR + "sheet.png"); await ann.tap(ann.page.locator(".bag-sheet button", { hasText: "Split" })); await ann.shot(DIR + "split.png");
  await ann.tap(ann.page.locator(".split-prompt button", { hasText: "Offer" })); console.log("split:", await item(ann, "chest", "Wood").getAttribute("aria-label"));
  // gold
  await bob.tap(".trade-gold input"); await bob.page.keyboard.type("120"); await bob.resize({ width: 390, height: 420 }); await bob.sleep(400); await bob.shot(DIR + "kb.png"); await bob.page.keyboard.press("Enter"); await bob.resize(SMALL); await bob.sleep(500);
  await bob.hold(item(bob, "pack", "Stone")); await bob.tap(bob.page.locator(".bag-sheet button", { hasText: "Offer" })); await bob.sleep(900);
  await four(ann, "t1"); await bob.shot(DIR + "bob.png");
  const acc = (p) => p.page.locator(".trade-foot button").first();
  await ann.tap(acc(ann)); await ann.sleep(700); console.log("ann:", await acc(ann).textContent()); await ann.shot(DIR + "acc.png");
  await ann.tap(acc(ann)); await ann.sleep(700); console.log("ann unaccepts:", await acc(ann).textContent());
  await ann.resize(LANDSCAPE); await ann.sleep(400); await ann.tap(acc(ann)); await ann.sleep(700); await ann.shot(DIR + "acc-l.png"); await ann.resize(PORTRAIT);
  await bob.tap(acc(bob)); await bob.sleep(2500); await ann.shot(DIR + "done.png");
  console.log("after", await pack(ann), await pack(bob), "table shut:", await ann.page.locator(".trade-window").count(), await bob.page.locator(".trade-window").count());
  await sheet(w, "A", ["card", "notice", "drag", "held"]); await sheet(w, "B", ["sheet", "split", "kb", "bob"]); await sheet(w, "C", ["t1-p", "acc", "done"]); await sheet(w, "D", ["t1-l", "t1-sl", "acc-l"]);
} finally { console.log(ann?.errors.filter((e) => !/40[14]/.test(e)), bob?.errors.filter((e) => !/40[14]/.test(e))); await w.close(); }
