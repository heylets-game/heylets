import { open, BASE, PORTRAIT, SMALL, LANDSCAPE, info, scr, foes, slot, pick, arena, dev, myTurn, drawn } from "./lib.mjs";
const w = await open(BASE);
try {
  const p = await w.player("Sol", "sage"); await p.found("Fighters");
  await p.api("/api/dev/level", { level: 10 }); await p.api("/api/dev/unlock-all", { on: true });
  let i = 0; for (const a of ["star_cluster", "meteor_shower", "great_comet"]) await p.api("/api/character/ability", { slot: i++, ability: a }).catch((e) => console.log(a, e.message));
  await arena(p); await p.sleep(2500);
  const names = await p.page.$$eval(".hud-slot.act", (l) => l.map((b) => b.getAttribute("aria-label"))); console.log(names);
  await p.shot("c0.png");
  const row2 = async () => { await p.tap(".hud-row-switch"); console.log("row2", await p.page.$$eval(".hud-slot.act", (l) => l.map((b) => b.getAttribute("aria-label")))); await p.tap(".hud-row-switch"); };
  await row2();
  let n = 0;
  for (const name of names.filter((x) => !/Empty/.test(x)).slice(0, 6)) {
    const f = await foes(p); if (!f.near.length) break;
    const cost0 = f.me.ap;
    await p.tap(slot(p, name)); const at = await scr(p, f.near[0].pos); await p.shot(`c${++n}a.png`);
    const said = await pick(p); console.log(name, "AP", f.me.ap, "|", said, "| foe at", at, f.near[0].d);
    if (said) { // finger down on the target: seen before letting go, then slid off: nothing used
      await p.cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: at[0], y: at[1], id: 1 }] }); await p.sleep(400); await p.shot(`c${n}b.png`);
      await p.cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: at[0] + 30, y: at[1] + 10, id: 1 }] }); await p.sleep(60); await p.cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await p.sleep(500);
      console.log("   slid off:", await pick(p), "AP", (await foes(p)).me.ap);
      await p.tap(p.page.locator(".aim-keys button", { hasText: "Cancel" })); console.log("   cancelled:", await pick(p), "AP", (await foes(p)).me.ap);
    }
  }
  console.log(p.errors.filter((e) => !/401|404/.test(e)));
} finally { await w.close(); }
