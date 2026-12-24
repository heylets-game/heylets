import { open as open0, PORTRAIT, LANDSCAPE, SMALL, SMALL_LANDSCAPE } from "../phone.mjs";
export { PORTRAIT, LANDSCAPE, SMALL, SMALL_LANDSCAPE };
export const BASE = "http://localhost:5202";
/** What the map knows, short. */
export const info = (p) => p.page.evaluate(() => { const z = window.__gqZone, s = z.believed; const f = s.encounter; return { you: s.you, phase: s.phase, fight: f ? { acting: f.acting, done: f.done, round: f.round, order: f.order.length } : null, units: s.units.map((u) => ({ id: u.id, n: u.name, side: u.side, pos: u.pos, hp: u.hp, down: u.down, ap: f?.budgets?.[u.id]?.ap ?? f?.budget?.ap, cd: u.cooldowns, ab: u.side==='hero'?u.abilities:undefined, items: u.items })) }; });
/** Screen point of a hex. */
export const scr = (p, pos) => p.page.evaluate((pos) => { const v = window.__gqZone.view; const r = document.querySelector(".stage canvas").getBoundingClientRect(); const s = v.screenOf(pos); return s ? [s.x + r.left, s.y + r.top] : null; }, pos);
export const myTurn = (p, t = 40000) => p.page.waitForFunction(() => document.querySelector(".fight-turn.mine .ft-end:not([disabled])"), null, { timeout: t });
/** Walk to the nearest enemy until a fight breaks out. */
export async function toFight(p) {
  for (let i = 0; i < 40; i++) {
    if (await p.page.$(".fight-turn")) return true;
    await p.page.evaluate(() => { const z = window.__gqZone, s = z.believed, me = s.units.find((u) => u.side === "hero" && !u.down); const d = (a, b) => (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.q + a.r - b.q - b.r)) / 2; const e = s.units.filter((u) => u.side === "enemy" && !u.down).sort((a, b) => d(a.pos, me.pos) - d(b.pos, me.pos))[0]; if (e) z.click(e.pos); });
    await p.sleep(1200);
  }
  return false;
}
/** The game may sign itself in just before the driver does: then the driver is refused, and is asked again. */
export async function open(base) { const w = await open0(base); const player = w.player; w.player = async (...a) => { for (let i = 0; ; i++) try { return await player(...a); } catch (e) { if (i > 4 || !/ANONYMOUS_USERS/.test(e.message)) throw e; } }; return w; }

/** The map drawn, its loading over. */
export const drawn = async (p) => { await p.page.waitForFunction(() => { const v = window.__gqZone?.view; return v && v.warming === "done" && !v.veil && !v.carried; }, null, { timeout: 60000 }); await p.sleep(900); };
/** Whoever is nearest of the other side, and the hero. */
export const foes = async (p) => { const s = await info(p); const me = s.units.find((u) => u.id === s.you) ?? s.units.find((u) => u.side === "hero"); const d = (a, b) => (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.q + a.r - b.q - b.r)) / 2; return { me, near: s.units.filter((u) => u.side === "enemy" && !u.down).map((u) => ({ ...u, d: d(u.pos, me.pos) })).sort((a, b) => a.d - b.d), s }; };
export const slot = (p, name) => p.page.locator(`.hud-slot.act[aria-label="${name}"]`);
export const pick = (p) => p.page.$eval(".aim-keys", (e) => e.innerText.replace(/\s+/g, " ")).catch(() => null);
export const dev = (p, d) => p.page.evaluate((d) => window.__gqZone.send({ type: "dev", dev: d }), d);
/** Sage in a fight with a clear run at two bandits, no clock, undying. `kinds`: who is spawned near. */
export async function arena(p, { kinds = ["bandit", "bandit", "bandit"], size = "small", party = 1 } = {}) {
  await p.map({ size, groups: 0, obstacles: 0, elevation: 0, party }); await drawn(p);
  await dev(p, { op: "timer", off: true }); await dev(p, { op: "undying", on: true });
  const { me } = await foes(p);
  const spot = await p.page.evaluate((me) => { const s = window.__gqZone.believed; const ok = (q, r) => { const t = s.map.tiles.find((t) => t.q === q && t.r === r); return t && t.biome !== "water" && t.biome !== "rock" && !t.prop; }; for (const n of [3, 2, 4]) for (const [dq, dr] of [[1, 0], [1, -1], [0, -1], [0, 1], [-1, 1], [-1, 0]]) if ([1, 2, 3, 4].every((k) => ok(me.q + dq * k, me.r + dr * k))) return { q: me.q + dq * n, r: me.r + dr * n }; return null; }, me.pos);
  await dev(p, { op: "spawn", kinds, at: spot }); await p.sleep(600);
  if (!(await p.page.$(".fight-turn"))) { await dev(p, { op: "start_fight" }); await p.sleep(1500); }
  await p.page.waitForSelector(".fight-turn", { timeout: 15000 });
  await myTurn(p);
}
