// The card on what is under the pointer (on a phone, under the magnifier): whoever stands there, with their numbers and
// effects, or what the hex holds and what a click on it would do; and what lies on the hex itself. It is drawn from the
// picture on screen, so it says what is seen; only what a pick would do asks the state.

import type { Poi, Shown, Unit, ZoneView } from "@heylets/world";
import type { Pick as Aim } from "./aiming";
import { chestGuarded, chestName, isCave, keysText } from "./beside";
import { hexDistance, posKey, type HexPos } from "@heylets/core";
import { ABILITIES, CONDITION_INFO, conditionText, CRATE_HP, ENEMIES, enemyTraits, ENEMY_ABILITIES, weatherRule, retortDamage, unitTier, modsOf, SURFACE_INFO, groundBonusText, WEATHER_INFO, crateBlow, crateHp, defenceOf, shieldOf, rangeText, previewAttack, WEAK_SHARE, sameHex, tileAt, BELL_AP, nearOf, span, lootIn, sharedLoot, shoveStep, heldAgainst, edgeDc, pitAt, propOf, unitsAt } from "@heylets/world";
import { PixelIcon } from "../PixelIcon";
import { makeAimer, shoveOutcome } from "./aiming";
import { asState, condLabel, shownConditions } from "./viewShared";
import { altName } from "../heldKey";

/** A magnifying glass: the card's corner, and its button on a phone. */
export const MAGNIFIER = ["..####.....", ".#....#....", "#..##..#...", "#.#....#...", "#......#...", "#......#...", ".#....#....", "..####.#...", ".......##..", "........##.", ".........##"];

interface Props {
  state: ZoneView;
  shown: Shown;
  /** The one being played, and the hero of yours they are or belong to. */
  act: Unit;
  selfId: string;
  hover: HexPos;
  pick: Aim | null;
  /** Whoever a pick would land on, on that hex, as the state has it. */
  under: Unit | undefined;
  /** The one being played is seen to be in a fight. */
  fighting: boolean;
  /** A click here walks up to the landing, and through it. */
  throughGate: boolean;
  /** Everything in full: Alt is held, or it is played by finger. */
  closer: boolean;
  finger: boolean;
  nameOf(id: string): string | undefined;
}

/** How far down the biggest drop beside a hex is, when it is one someone could be shoved over (two levels or more): 0 otherwise. */
function edgeBelow(map: ZoneView["map"], pos: HexPos): number {
  const here = tileAt(map, pos)?.elev ?? 0;
  const drops = [[1, -1], [1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1]].map(([q, r]) => tileAt(map, { q: pos.q + q, r: pos.r + r })).filter((t) => !!t && t.biome !== "water" && !propOf(t)?.blocks).map((t) => here - (t!.elev ?? 0));
  const most = Math.max(0, ...drops);
  return most >= 2 ? most : 0;
}

/**
 * One creature's part of the card: name and numbers, its effects (each in full while Alt is held), an enemy's moves
 * and its passive. Used for the one under the pointer and for anyone sharing its hex. `hintFor`: who the "hold Alt"
 * hint goes on, the first with effects.
 */
function UnitCard({ u, state, closer, hintFor, nameOf }: Pick<Props, "state" | "closer" | "nameOf"> & { u: Unit; hintFor: string | undefined }) {
  return u.down && u.side === "enemy" ? (
    // A fallen enemy is out of it: nothing about it matters now but that it is down.
    <><strong>{u.name}</strong> <span className="muted">· down</span></>
  ) : (
    <>
      <strong>{u.name}</strong> <span className="muted">{u.side === "enemy" ? ` · Tier ${unitTier(u)}` : ""} · {u.hp}/{u.maxHp} HP{shieldOf(u) > 0 ? ` + ${shieldOf(u)} shield` : ""} · Defence {defenceOf(u, state)}{u.down ? " · down" : ""}</span>
      {shownConditions(u).length > 0 && (closer ? (
        // Held Alt: each effect on its own line, with what it does to them, in their numbers.
        <div className="zone-conds-full">
          {shownConditions(u).map((c) => (
            <div key={c.kind} className="zone-cond-full">
              <span className="zone-cond" style={{ color: CONDITION_INFO[c.kind].color }}>{condLabel(c)}</span>
              <span className="muted">{conditionText(c, (id) => nameOf(id))}</span>
            </div>
          ))}
        </div>
      ) : (
        <div>
          {shownConditions(u).map((c) => <span key={c.kind} className="zone-cond" style={{ color: CONDITION_INFO[c.kind].color }} title={conditionText(c, (id) => nameOf(id))}>{condLabel(c)}</span>)}
          {u.id === hintFor && <span className="zone-cond-hint muted">hold {altName} for more</span>}
        </div>
      ))}
      {u.side === "enemy" && <div className="muted">{u.abilities.map((id) => ENEMY_ABILITIES[id]?.name ?? id).join(", ")}</div>}
      {/* What it is weak to and how it mends (EnemyDef weakTo, regen), as the bestiary says it. */}
      {u.side === "enemy" && ENEMIES[u.kind.split("|")[0]] && enemyTraits(ENEMIES[u.kind.split("|")[0]], unitTier(u)).map((t) => (
        <div key={t.id} className="zone-tip-trait" title={t.text}>
          <strong>{t.name}</strong> <span className="muted">· {t.text}</span>
        </div>
      ))}
      {/* Its passive that bites back (EnemyDef retort), with what it hurts for at its level. */}
      {u.side === "enemy" && ENEMIES[u.kind]?.retort && (() => {
        const retort = ENEMIES[u.kind]!.retort!;
        return <div className="muted"><strong>{retort.name}</strong>: {retort.blurb} ({rangeText(retortDamage(retort, unitTier(u), modsOf(asState(state).options).edge))})</div>;
      })()}
      {/* Ground that does nothing to it (EnemyDef groundImmune). */}
      {u.side === "enemy" && ENEMIES[u.kind]?.groundImmune?.length ? (
        <div className="muted"><strong>Unharmed by</strong>: {ENEMIES[u.kind]!.groundImmune!.map((k) => SURFACE_INFO[k].name.toLowerCase()).join(", ")} on the ground</div>
      ) : null}
    </>
  );
}

export function PointerCard({ state, shown, act, selfId, hover, pick, under, fighting, throughGate, closer, finger, nameOf }: Props) {
  const ground = tileAt(state.map, hover);
  if (!ground) return null;
  const z = asState(state);
  const keys = state.keys ?? 0;
  /** How a thing on the map is pressed, in words. */
  const tap = finger ? "tap" : "click";
  const Tap = finger ? "Tap" : "Click";
  // The card is drawn from the picture: who is seen on the hex, and what is searched there (`under` is for what a pick would do).
  const seenView = { ...state, units: shown.units, loot: shown.loot };
  const seenZone = asState(seenView);
  const seenAimer = makeAimer({ state: seenView, z: seenZone, act, selfId });
  const seenUnder = seenAimer.unitOn(hover);
  // Whoever else is on the same hex (two of a side can share one; the two sides never do).
  const alsoHere = seenUnder ? unitsAt(seenZone, hover).filter((u) => !u.lost && u.id !== seenUnder.id) : [];
  // The "hold Alt" hint goes on the first card with effects only, not on each.
  const hintFor = seenUnder ? [seenUnder, ...alsoHere].find((u) => shownConditions(u).length > 0)?.id : undefined;
  const card = { state, closer, hintFor, nameOf };
  // What a shove would do to whoever is under the pointer, while Shove is picked and they are in arm's length.
  const { shoveInto, shoveBlocked } = shoveOutcome(state, act, pick, under);
  // What stands on the hex, whether it is a pit, and what there is to search on it.
  const hoverProp = propOf(ground);
  const hoverPit = pitAt(state.map, hover);
  const hoverLoot = seenAimer.lootOn(hover);
  const poiHere = (kind: Poi["kind"]) => shown.pois.find((p) => p.kind === kind && sameHex(p.pos, hover));
  const hoverTorch = shown.lights[posKey(hover)];
  const hoverDoor = poiHere("gate");
  const hoverChest = poiHere("cache");
  const hoverCrate = poiHere("crate");
  const hoverMouth = isCave(state) && state.map.pois.some((p) => p.kind === "landing" && sameHex(p.pos, hover));
  const hoverGlow = poiHere("glowcap");
  const hoverBell = poiHere("bell");
  const preview = under && pick?.kind === "ability" && under.side !== act.side ? previewAttack(z, act, pick.id, under) : null;
  const surface = shown.surfaces[posKey(hover)];
  const weather = shown.weather.filter((w) => w.hexes.some((p) => sameHex(p, hover)));
  // Weather and a surface on the hovered hex, in one shape for the hover card (rounds left, unless it lasts).
  const hexEffects: { key: string; name: string; color: string; rounds?: number; blurb: string }[] = [
    ...weather.map((w, i) => ({ key: `w${i}`, name: WEATHER_INFO[w.kind].name, color: WEATHER_INFO[w.kind].color, rounds: weatherRule(w.kind).lasts ? undefined : w.rounds, blurb: WEATHER_INFO[w.kind].blurb })),
    // A surface's own line, and what whoever laid it grew it by (shown with it while Alt is held).
    ...(surface ? [{ key: "s", name: SURFACE_INFO[surface.kind].name, color: SURFACE_INFO[surface.kind].color, rounds: surface.lasting ? undefined : surface.rounds, blurb: [SURFACE_INFO[surface.kind].blurb, groundBonusText(surface)].filter(Boolean).join(" ") }] : []),
  ];

  return (
    <div className={`zone-tip panel ${finger ? "touch" : ""}`}>
      {/* A magnifying glass on its corner: this is what the pointer is over, looked at closely. */}
      <span className="zone-tip-glass" aria-hidden><PixelIcon rows={MAGNIFIER} size={13} /></span>
      {seenUnder ? (
        <>
          <UnitCard {...card} u={seenUnder} />
          {/* Everyone else on the hex gets the same card: stats, effects (in full on Alt), moves and passive. */}
          {alsoHere.map((u) => <div key={u.id} className="zone-tip-also"><UnitCard {...card} u={u} /></div>)}
          {/* Where a shove would send them: over an edge, into a pit, or only back a hex. */}
          {/* One that stands on more than one hex: nothing moves it. */}
          {under && span(under).length > 1 && (shoveInto || shoveBlocked) && <div className="muted">Too heavy to shove, pull or knock back.</div>}
          {under && shoveInto && span(under).length === 1 && <div style={{ color: shoveInto.how === "open" ? undefined : "#ffb070" }} className={shoveInto.how === "open" ? "muted" : ""}>{shoveInto.how === "pit" ? `Shoved from here they go ${shoveInto.pit === "lava" ? "into the lava" : shoveInto.pit === "water" ? "into deep water" : "off the edge of the land"}, and are lost, unless they catch the edge (they roll ${edgeDc(act)} or better).` : shoveInto.how === "drop" ? `Shoved from here they go over a drop of ${shoveInto.levels} levels (${shoveInto.levels - 1}d4 and Prone), unless they catch the edge (they roll ${edgeDc(act)} or better).` : (act.extras?.shove ?? 0) > 0 ? `Shoved from here they go back up to ${1 + act.extras!.shove!} hexes.` : "Shoved from here they go back a hex."}</div>}
          {under && shoveBlocked && span(under).length === 1 && <div className="muted">Shoved from here they have nowhere to go{heldAgainst(asState(state), shoveStep(nearOf(act, under.pos), under.pos), under.side) ? " (one of yours is in the way)" : ""}: a knock, and Prone.</div>}
          {preview && (
            <div className="zone-chance">
              <strong>{Math.round(preview.chance * 100)}% to hit</strong> <span className="muted">· d20 {preview.bonus >= 0 ? "+" : "−"} {Math.abs(preview.bonus)} against {preview.vs}</span>
              {pick?.kind === "ability" && !!ABILITIES[pick.id]?.damage && <div className="muted">Short of that, a weak hit: {WEAK_SHARE * 100}% damage (nothing on a natural 1)</div>}
              {preview.notes.map((n) => <div key={n} className="muted">{n}</div>)}
            </div>
          )}
        </>
      ) : hoverTorch ? (
        <>
          <strong>A burning torch</strong>{" "}
          <span className="muted">· {hoverTorch.rounds} round{hoverTorch.rounds === 1 ? "" : "s"} of light left{act && hexDistance(hover, act.pos) <= 1 ? ` · ${tap} to pick it up` : ""}</span>
        </>
      ) : hoverDoor ? (
        <>
          <strong>A locked door</strong>{" "}
          <span className="muted">· {hoverDoor.cleared ? "standing open" : keys > 0 ? `${keysText(keys)} on the ring` : "no key: force it (loud)"}{!hoverDoor.cleared && hexDistance(hoverDoor.pos, act.pos) <= 1 ? ` · ${tap} to open it` : ""}</span>
        </>
      ) : hoverCrate ? (
        <>
          <strong>{hoverCrate.cleared ? "A broken crate" : "Crate"}</strong>{" "}
          <span className="muted">
            {hoverCrate.cleared
              ? "· splinters, nothing left in it"
              : `· ${crateHp(hoverCrate)}/${hoverCrate.maxHp ?? CRATE_HP} HP · ${pick?.kind === "ability" ? "every blow at it lands" : crateBlow(asState(state), act, hoverCrate.id) ? `${tap} to break it open` : `${tap} to walk up to it`}`}
          </span>
          {!hoverCrate.cleared && <div className="muted">Old boards: wood inside, and maybe a few coins, a potion or a torch.</div>}
        </>
      ) : hoverGlow ? (
        <>
          <strong>{hoverGlow.cleared ? "Picked mushrooms" : "Glowing mushrooms"}</strong>{" "}
          <span className="muted">· {hoverGlow.cleared ? "only the stalks are left" : `pick them for mushrooms · ${hexDistance(hoverGlow.pos, act.pos) <= 1 ? `${tap} to pick them` : `${tap} to walk up to them`}`}</span>
          {!hoverGlow.cleared && <div className="muted">They light the rock round them until they are picked.</div>}
        </>
      ) : hoverChest ? (
        <>
          <strong>{chestName(hoverChest, true)}</strong>{" "}
          <span className="muted">· {hoverChest.cleared ? "emptied" : chestGuarded(state, hoverChest) ? "guarded: its band still stands" : hexDistance(hoverChest.pos, act.pos) <= 1 ? `${tap} to open it` : `${tap} to walk up to it`}</span>
        </>
      ) : hoverBell ? (
        <>
          <strong>Alarm bell</strong>{" "}
          <span className="muted">· {hoverBell.cleared ? "rung: it rings no more" : `an enemy beside it can ring it, for ${BELL_AP} AP`}</span>
          {!hoverBell.cleared && <div className="muted">Rung, it calls every band in the place that hasn't noticed you into the fight.</div>}
        </>
      ) : hoverMouth ? (
        <>
          <strong>The cave mouth</strong> <span className="muted">· the way out, back up to the Harbor</span>
        </>
      ) : (
        <>
          <strong>{hoverProp ? hoverProp.name : hoverPit === "lava" ? "Lava" : ground.biome === "plains" ? "Open ground" : ground.biome === "forest" ? "Trees" : ground.biome === "undergrowth" ? "Thick undergrowth" : ground.biome === "cave" ? "Cave floor" : ground.biome === "rock" ? "Rock" : ground.biome === "water" ? "Deep water" : ground.biome === "paved" ? "Paved stone" : ground.biome === "dock" ? "Planking" : ground.biome === "sand" ? "Sand" : "Ground"}</strong>
          <span className="muted">
            {(ground.elev ?? 0) > 0 ? ` · ${ground.elev} up` : ""}
            {hoverProp ? `${hoverProp.blocks ? " · bars the way" : ""}${hoverProp.hides ? " · blocks the view" : ""}` : ground.biome === "undergrowth" ? " · 2 to cross" : ground.biome === "rock" ? " · blocks the way and the view" : ""}
            {hoverPit ? " · nobody walks in: whoever is knocked in is lost, unless they catch the edge" : ""}
          </span>
          {hoverProp && <div className="muted">{hoverProp.blurb}</div>}
          {throughGate && <div style={{ color: "#ffd23f" }}>{hexDistance(hover, act.pos) <= 1 ? `${Tap} to step through` : `${Tap} to walk up to it and step through`}</div>}
          {ground.ladder ? <div className="muted">A ladder stands here: the way up the cliff beside it (a step more for each level climbed).</div> : null}
          {hoverLoot && <div style={{ color: "#ffd23f" }}>{hoverLoot.name} <span className="muted">· {(lootIn(hoverLoot, selfId)?.length ?? 1) > 0 ? (fighting ? "to be searched once the fight is over" : hexDistance(hoverLoot.pos, act.pos) <= 1 ? `${tap} to search` : `${tap} to walk up and search`) : sharedLoot(hoverLoot) ? "nothing left in it" : "you have emptied it"}</span></div>}
          {!seenUnder && edgeBelow(state.map, hover) > 0 && <div className="muted">An edge: {edgeBelow(state.map, hover)} levels down on one side. Whoever is shoved off it falls.</div>}
        </>
      )}
      {/* What lies on the hex itself (weather, a surface), under its own divider: shown like a creature's effects,
          names and rounds left, and what each does only while Alt is held. */}
      {hexEffects.length > 0 && (
        <div className="zone-tip-also">
          {closer ? (
            <div className="zone-conds-full">
              {hexEffects.map((e) => (
                <div key={e.key} className="zone-cond-full">
                  <span className="zone-cond" style={{ color: e.color }}>{e.name}{e.rounds !== undefined && <> <span className="zone-cond-time">⌛{e.rounds}</span></>}</span>
                  <span className="muted">{e.blurb}</span>
                </div>
              ))}
            </div>
          ) : (
            <div>
              {hexEffects.map((e) => <span key={e.key} className="zone-cond" style={{ color: e.color }} title={e.blurb}>{e.name}{e.rounds !== undefined && <> <span className="zone-cond-time">⌛{e.rounds}</span></>}</span>)}
              {hintFor === undefined && <span className="zone-cond-hint muted">hold {altName} for more</span>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
