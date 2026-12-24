import { open, BASE, PORTRAIT, SMALL, LANDSCAPE, SMALL_LANDSCAPE, info, scr, toFight, myTurn } from "./lib.mjs";
const w = await open(BASE);
try {
  const p = await w.player("Mira", "mage"); await p.found("Fighters");
  await p.api("/api/dev/level", { level: 6 }).catch((e) => console.log(e.message));
  await p.map({ size: "small", groups: 2, party: 2 });
  await p.sleep(2500); await p.shot("a1.png"); console.log("WALK", await p.audit(40));
  const s = await info(p); console.log(JSON.stringify(s).slice(0, 900));
  console.log("fight", await toFight(p)); await p.sleep(700); await p.shot("a2.png");
  await myTurn(p).catch(() => console.log("no turn")); await p.sleep(400); await p.shot("a3.png"); await p.sleep(2500); await p.shot("a4.png"); console.log("FIGHT", await p.audit(40));
  for (const [n, z] of [["small", SMALL], ["land", LANDSCAPE], ["sland", SMALL_LANDSCAPE]]) { await p.resize(z); await p.sleep(900); await p.shot(`a5-${n}.png`); console.log(n, await p.audit(32)); }
  console.log(p.errors);
} finally { await w.close(); }
