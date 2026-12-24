import { open, PORTRAIT, LANDSCAPE } from "./phone.mjs";
const w = await open(process.argv[2] ?? "http://localhost:5200");
try {
  const [ann, bob] = await Promise.all([w.player("Ann", "paladin"), w.player("Bob", "mage")]);
  await ann.found("Mobilers"); await bob.join(ann.crew);
  await Promise.all([ann, bob].map(async (p) => { await p.api("/api/dev/gold", { amount: 500 }); await p.api("/api/dev/material", { kind: "wood", qty: 20 }); await p.api("/api/dev/gear", { ref: "buckler" }).catch((e) => console.log(e.message)); }));
  await Promise.all([ann.harbor(), bob.harbor()]);
  const aid = (await ann.api("/api/me")).player.id;
  await bob.api("/api/trade/open", { to: aid });
  await ann.sleep(1200); await ann.shot("notice.png");
  await ann.tap(ann.page.locator(".trade-notice button", { hasText: "Look" })); await ann.sleep(1000); await ann.shot("trade.png"); console.log("TRADE", await ann.audit());
  await ann.resize(LANDSCAPE); await ann.sleep(600); await ann.shot("trade-land.png");
} finally { await w.close(); }
