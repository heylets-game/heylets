// A voyage on screen: what the map view adds when its map is a ship at sea
// (packages/world/src/voyage).
//
//   the sea     VoyageLayer (voyage/layer.ts, and the pieces it lists)
//               draws the drift field every frame: each thing where the
//               rules say it is at this moment (drift.ts), bobbing on the
//               water, sliding astern. The server sends no positions; both
//               ends work them out from the sea's seed and the time.
//   stations    a harpoon gun each side by the bow and the helm at the
//               stern, stood on the deck.
//   the hands   a tap on the water, with your hero at a gun, looses a
//               harpoon at whatever is adrift nearest the tap (or at the
//               water, and misses). The helm is two buttons in the strip.
//   the strip   hull, hold and how much of the stretch is left, across the
//               top; and how it ended, when it has.
//
// `useVoyage` is all the map view needs of it: a click to offer first, and
// something to show.

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { hexDistance, type HexPos } from "@heylets/core";
import { LEAKS, holdWood, SEA_THINGS, onDeck, HAUL_XP, SHIPS, LANES, STATIONS, lanesOver, shipFrame, stationsOn, type Drifting, type Station, type Unit, type ZoneEvent, type ZoneView } from "@heylets/world";
import type { ZoneSend } from "../useZone";
import { api } from "../api";
import { useZoneDev } from "./zoneDev";
import { ReadyChip, VOYAGE_GLYPHS, VoyageBar, toneOf, type VoyageStation } from "../ui/VoyageBar";
import { HelmWheel } from "../ui/HelmWheel";
import type { WorldRenderer } from "../render/WorldRenderer";
import { HoldStage } from "../render/holdStage";
import { TOUCH_QUERY, useMedia } from "../useMedia";
import { VoyageLayer } from "./voyage/layer";

/** Go on from a beaten passage to the place past it: the atlas, opened with that place picked (AtlasView's FOCUS_KEY). */
function sailOn(node: string) {
  try {
    sessionStorage.setItem("gq.atlas.at", node);
  } catch {
    // Storage is off: the atlas opens on the Harbor.
  }
  location.hash = "atlas";
}
/** How near a tap must fall to something adrift to be taken as aimed at it, in hexes. */
const TAP_NEAR = 1.4;

export interface VoyageHooks {
  /** Offer a click on a hex of the map to the voyage first: true if it was the voyage's (a tap on the water). */
  click(pos: HexPos): boolean;
  /** What the voyage shows over the map: nothing, on a map that is no voyage. */
  hud: ReactNode;
  /** An update's events, for what the voyage plays of them itself (a harpoon's flight and its catch hauled in). */
  onEvents(events: ZoneEvent[]): void;
}

/**
 * A voyage's part of the map view: its sea in the scene, its taps, and its strip. `self` is the hero the player
 * is acting as; `send` sends an action to the map's room.
 */
export function useVoyage(renderer: RefObject<WorldRenderer | null>, state: ZoneView | null, self: Unit | undefined, send: (action: ZoneSend) => unknown, code: string, onLeave: () => void): VoyageHooks {
  const layer = useRef<VoyageLayer | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [, beat] = useState(0);
  const finger = useMedia(TOUCH_QUERY);
  const v = state?.options.voyage;
  const voyage = state?.voyage;
  // The place past this water, if the passage leads anywhere not yet cleared: where "Sail on" goes. Read off the
  // crew's chart once, while the passage is still under way (once beaten its map is no longer listed there).
  const [beyond, setBeyond] = useState<{ id: string; name: string } | null>(null);
  const asked = useRef(false);
  useEffect(() => {
    if (!v || asked.current) return;
    asked.current = true;
    api
      .atlas()
      .then((chart) => {
        const passage = chart.passages.find((p) => p.zone === code);
        if (!passage) return;
        const far = passage.ends
          .map((id) => chart.nodes.find((n) => n.id === id))
          .find((n) => n && (n.state === "open" || n.state === "beyond"));
        if (far && "name" in far) setBeyond({ id: far.id, name: far.name });
      })
      .catch(() => {
        // No chart to be had: the strip offers the way home only.
      });
  }, [v, code]);
  const running = !!voyage && !voyage.outcome && !state?.encounter;

  // Skip voyages (dev toolbox): through as soon as she is under way, and ashore where she was bound, once each.
  const skip = useZoneDev().skipVoyages;
  const skipped = useRef<"through" | "ashore" | null>(null);
  const outcome = voyage?.outcome;
  useEffect(() => {
    if (!skip || !v) return;
    if (!outcome && !state?.encounter && !skipped.current) {
      skipped.current = "through";
      send({ type: "dev", dev: { op: "through" } });
    } else if (outcome === "through" && v.bound && skipped.current !== "ashore") {
      skipped.current = "ashore";
      api.landfall(code).then((r) => { location.hash = `zone/${r.code}`; }).catch((e: unknown) => setHint(e instanceof Error ? e.message : "Landfall could not be made."));
    }
  }, [skip, v, outcome, state?.encounter, send, code]);

  useEffect(() => {
    if (!v || !voyage || !renderer.current) return;
    layer.current ??= new VoyageLayer(renderer.current);
    layer.current.set(v, voyage, running, state?.units ?? []);
  }, [v, voyage, running, renderer, state?.units]);
  useEffect(() => () => {
    layer.current?.dispose();
    layer.current = null;
  }, []);
  // The strip's stretch meter creeps on between what the server says.
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => beat((n) => n + 1), 500);
    return () => clearInterval(id);
  }, [running]);
  useEffect(() => {
    if (!hint) return;
    const id = setTimeout(() => setHint(null), 2600);
    return () => clearTimeout(id);
  }, [hint]);

  // Below deck: standing on the hatch takes your hero down into the hold (HoldStage), out of a fight, while she sails.
  const hatch = v ? stationsOn(v).find((s) => s.kind === "hatch") : undefined;
  const below = !!hatch && !!self && running && self.pos.q === hatch.pos.q && self.pos.r === hatch.pos.r;
  const hold = useRef<HoldStage | null>(null);
  const climbUp = useRef<() => void>(() => {});
  climbUp.current = () => {
    // Up the ladder onto the deck beside the hatch, wherever there is room.
    if (!self || !hatch || !v || !state) return;
    const taken = new Set(state.units.filter((u) => !u.down).map((u) => `${u.pos.q},${u.pos.r}`));
    const room = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]]
      .map(([dq, dr]) => ({ q: hatch.pos.q + dq, r: hatch.pos.r + dr }))
      .find((p) => onDeck(v, p) && !taken.has(`${p.q},${p.r}`) && !stationsOn(v).some((s) => s.pos.q === p.q && s.pos.r === p.r));
    if (room) send({ type: "move", unit: self.id, to: room });
  };
  useEffect(() => {
    const world = renderer.current;
    if (!below || !world || !hatch || !self) return;
    const unit = self.id;
    const point = (on: boolean) => {
      world.canvas.style.cursor = on ? "pointer" : "";
    };
    hold.current = world.startMinigame((g) => new HoldStage(g, { onPatch: (leak) => send({ type: "patch", unit, leak }), onLeave: () => climbUp.current(), onPointing: point }), hatch.pos);
    return () => {
      hold.current = null;
      point(false);
      world.endMinigame();
    };
  }, [below, renderer, hatch?.id]);
  hold.current?.setLeaks(voyage?.leaks ?? []);

  if (!v || !voyage || !state) return { click: () => false, hud: null, onEvents: () => {} };
  const stations = stationsOn(v);
  const near = (kind: Station["kind"]) => (self ? stations.filter((s) => s.kind === kind && hexDistance(self.pos, s.pos) <= 1) : []);
  const ready = (s: Station) => (voyage.ready[s.id] ?? 0) <= (layer.current?.sea.now() ?? voyage.t);

  // What a cannon may fire on out of a fight: whatever takes a ball (seathings.ts `cannon`).
  const worthABall = (d: Drifting) => !!SEA_THINGS[d.kind].cannon;
  const blastTitle = (d: Drifting) => {
    const c = SEA_THINGS[d.kind].cannon!;
    if (SEA_THINGS[d.kind].blast) return "Fire on it well clear of her: it goes up, and takes what is round it.";
    return c.does === "sinks" ? `Fire on it before it reaches her: ${c.hits} hits sink it.` : `Blow it apart: it bursts into ${c.pieces} pieces of ${SEA_THINGS[c.into].name.toLowerCase()} to harpoon one by one.`;
  };
  const click = (pos: HexPos): boolean => {
    const tile = state.map.tiles.find((t) => t.q === pos.q && t.r === pos.r);
    if (tile?.biome !== "water" || !self) return false;
    if (voyage.outcome) return true;
    if (state.encounter) return setHint("Not with boarders on the deck."), true;
    const tap = shipFrame(v, pos);
    // At a cannon: a tap on something worth firing on (a raft coming down on her) on its side fires on it.
    const atCannon = near("cannon").find((s) => s.side * tap.x > 0);
    if (atCannon) {
      const raft = (layer.current?.drift.field() ?? []).filter((d) => worthABall(d) && Math.hypot(d.x - tap.x, d.y - tap.y) <= TAP_NEAR + SEA_THINGS[d.kind].size)[0];
      if (!raft) return setHint("A cannon is for raiders' rafts, wreckage and powder kegs: tap one on this side."), true;
      if (!ready(atCannon)) return setHint("The cannon is being loaded."), true;
      send({ type: "cannon", unit: self.id, station: atCannon.id, adrift: raft.n });
      return true;
    }
    // The gun on the side tapped, if the hero is standing at it.
    const gun = near("harpoon").find((s) => s.side * tap.x > 0);
    if (!gun) return setHint("Stand at a harpoon gun, then tap something adrift on its side of the ship."), true;
    if (!ready(gun)) return setHint("The line is still being hauled in."), true;
    if (voyage.hold.length >= voyage.holdMax) return setHint("The hold is full."), true;
    const from = shipFrame(v, gun.pos);
    const field = layer.current?.drift.field() ?? [];
    const target = field.map((d) => ({ d, off: Math.hypot(d.x - tap.x, d.y - tap.y) })).filter((c) => c.off <= TAP_NEAR).sort((a, b) => a.off - b.off)[0]?.d;
    const at = target ?? tap;
    layer.current?.harpoons.loose(from, at);
    send({ type: "harpoon", unit: self.id, station: gun.id, aim: { x: at.x - from.x, y: at.y - from.y } });
    return true;
  };

  const helm = near("helm")[0];
  // A cannon the hero stands at, and what in the water on its side it would fire at: the nearest.
  const cannon = near("cannon")[0];
  const inWater = (u: Unit) => state.map.tiles.find((t) => t.q === u.pos.q && t.r === u.pos.r)?.biome === "water";
  const mark = cannon
    ? state.units
        .filter((u) => u.side === "enemy" && !u.down && inWater(u) && shipFrame(v, u.pos).x * cannon.side > 0)
        .map((u) => ({ u, d: hexDistance(u.pos, cannon.pos) }))
        .filter((c) => c.d <= (STATIONS.cannon.reach ?? 0))
        .sort((a, b) => a.d - b.d)[0]?.u
    : undefined;
  // Out of a fight: the nearest thing coming down on her worth firing on (a raiders' raft), on its side and in reach.
  const prey = cannon && !state.encounter
    ? (layer.current?.drift.field() ?? [])
        .filter((d) => worthABall(d) && d.x * cannon.side > 0)
        .map((d) => ({ d, far: Math.hypot(d.x - shipFrame(v, cannon.pos).x, d.y - shipFrame(v, cannon.pos).y) }))
        .filter((c) => c.far <= (STATIONS.cannon.farReach ?? 0) + SEA_THINGS[c.d.kind].size)
        .sort((a, b) => a.far - b.far)[0]?.d
    : undefined;
  const loaded = !!cannon && (state.encounter ? voyage.fired?.[cannon.id] !== state.encounter.round : ready(cannon));
  const over = lanesOver(voyage);
  const steer = (dir: -1 | 1) => send({ type: "steer", unit: self!.id, dir });
  const now = layer.current?.sea.now() ?? voyage.t;
  const left = Math.max(0, 1 - now / voyage.ms);
  const hauls = voyage.hold.flat();
  const gold = hauls.reduce((n, s) => n + (s.t === "gold" ? s.n : 0), 0);
  const things = hauls.reduce((n, s) => n + (s.t === "res" ? s.n : 0), 0);

  const tip =
    (below ? `In the hold: ${finger ? "tap" : "click"} a leak to patch it (${LEAKS.wood} wood from the hold). ${finger ? "Tap the ladder" : "Click the ladder, or press Esc,"} to climb back on deck.`
    : !state.encounter && (voyage.leaks?.length ?? 0) > 0 && !near("hatch").length ? "She is leaking! Go below at the hatch amidships and patch her, or she will lose hull as she sails."
    : state.encounter ? (cannon && mark ? "At a cannon: fire on what is in the water (it takes an action, once a round)." : "Trouble aboard! Clear the deck, and fire on what is in the water from a cannon.")
    : near("harpoon").some((g) => hexDistance(self!.pos, g.pos) === 0) ? `${finger ? "Press on" : "Point at"} the water on your gun's side, hold to draw the harpoon back, and let go to loose it: the longer you hold, the further it flies. Wreckage takes two harpoons: the first holds it, the next hauls it in. Rocks are no use: steer round them, and round any raft of raiders or dark shape under the water.`
    : near("harpoon").length > 0 ? "Step up to the harpoon gun to man it."
    : cannon ? `At a cannon: fire on a raiders' raft before it reaches her (${SEA_THINGS.raft.cannon?.hits} hits sink it), on wreckage to blow it apart into driftwood to harpoon, or on whatever comes up out of the water.`
    : helm && hexDistance(self!.pos, helm.pos) === 0 ? "At the wheel: put her over to port or starboard to dodge rocks and raiders, or close on salvage."
    : helm ? "Step up to the wheel to steer her."
    : "Stand at a harpoon gun by the bow, a cannon amidships, or the helm at the stern.");

  const harpoons = near("harpoon");
  // The guns your hero stands at are aimed by hand (VoyageLayer): out of a fight, while she sails.
  // (Manned from its own hex, as the wheel is: clicking a gun walks your hero there.)
  const manned = self ? harpoons.filter((s) => hexDistance(self.pos, s.pos) === 0) : [];
  // Which of her cannons are loaded, for the lit match on each (cannons.ts `fuseTick`): once a round in a fight, by
  // its reload out of one, none once she is through.
  const loadedNow = (s: Station) => (state.encounter ? voyage.fired?.[s.id] !== state.encounter.round : ready(s));
  layer.current?.cannons.setLoaded(voyage.outcome ? [] : stationsOn(v).filter((s) => s.kind === "cannon" && loadedNow(s)).map((s) => s.id));
  // The guns your hero mans, aimed by hand: a harpoon gun out of a fight; a cannon whenever, at any spot on her side.
  const manning = !self || voyage.outcome ? [] : [...(state.encounter ? [] : manned), ...(cannon && hexDistance(self.pos, cannon.pos) === 0 ? [cannon] : [])];
  layer.current?.aiming.setGuns(manning.map((s) => ({ station: s, ready: s.kind === "cannon" ? loadedNow(s) : ready(s) })), (gun, aim) => {
    if (!self) return;
    if (gun.kind === "cannon") return void send({ type: "cannon", unit: self.id, station: gun.id, aim });
    if (voyage.hold.length >= voyage.holdMax) return void setHint("The hold is full.");
    send({ type: "harpoon", unit: self.id, station: gun.id, aim });
  }, self?.id);
  const hullShare = voyage.hull / voyage.hullMax;
  // The ship she is: by her id, or for a voyage set out before voyages kept it, by her deck.
  const shipName = (SHIPS.find((s) => s.id === v.ship) ?? SHIPS.find((s) => s.deck.rows === v.deck.rows && s.deck.cols === v.deck.cols) ?? SHIPS[0]).name;
  // The station the hero stands at, with its controls: the helm and a cannon have buttons; a harpoon gun is aimed
  // by a tap on the water, so it only says whether its line is in.
  const leaks = voyage.leaks ?? [];
  const wood = holdWood(voyage);
  const station: VoyageStation | null = voyage.outcome
    ? null
    : below
      ? {
          name: "Below deck",
          icon: VOYAGE_GLYPHS.ship,
          body: (
            <>
              <span className={leaks.length ? "bad" : "good"} title={`Each leak takes ${LEAKS.drain} hull every ${LEAKS.every / 1000}s until it is patched.`}>
                {leaks.length ? `${leaks.length} leak${leaks.length === 1 ? "" : "s"}` : "Dry"}
              </span>
              <span title={`A patch takes ${LEAKS.wood} wood from the hold.`}>{wood} wood</span>
            </>
          ),
        }
      : cannon
      ? {
          name: STATIONS.cannon.name,
          icon: VOYAGE_GLYPHS.cannon,
          body: (
            <>
              {state.encounter ? (
                <button className={mark && loaded ? "danger" : ""} disabled={!mark || !loaded} title={!mark ? "Nothing in the water on this side, within reach." : !loaded ? "Fired this round: she is being loaded." : `${STATIONS.cannon.blurb} At ${mark.name}.`} onClick={() => mark && send({ type: "cannon", unit: self!.id, station: cannon.id, target: mark.id })}>
                  {mark ? `Fire at the ${mark.name}` : "Fire"}
                </button>
              ) : (
                <button className={prey && loaded ? "danger" : ""} disabled={!prey || !loaded} title={!prey ? "Nothing worth a ball in reach on this side." : !loaded ? "She is being loaded." : blastTitle(prey)} onClick={() => prey && send({ type: "cannon", unit: self!.id, station: cannon.id, adrift: prey.n })}>
                  {prey ? `Fire on the ${prey.kind === "raft" ? "raft" : SEA_THINGS[prey.kind].name.toLowerCase()}` : "Fire"}
                </button>
              )}
              <ReadyChip ready={loaded} yes="Loaded" no="Loading" />
            </>
          ),
        }
      : harpoons.length > 0 && !state.encounter
          ? { name: STATIONS.harpoon.name, icon: VOYAGE_GLYPHS.harpoon, body: <ReadyChip ready={harpoons.some(ready)} yes="Line ready" no="Hauling in" /> }
          : null;

  // The wheel shows only to a hero standing on the helm itself (the rules let a hero work it from beside it too, but
  // steering is done at the wheel): over the hotbar, while she sails and no one has boarded.
  const atWheel = !!helm && !!self && hexDistance(self.pos, helm.pos) === 0 && !state.encounter && !voyage.outcome;

  const bar = (
    <VoyageBar
      name={state.options.name ?? "At sea"}
      subtitle={`Aboard the ${shipName}`}
      compact={!!state.encounter}
      gauges={[
        { key: "hull", label: "Hull", icon: VOYAGE_GLYPHS.ship, value: `${voyage.hull}/${voyage.hullMax}`, share: hullShare, tone: toneOf(hullShare), title: "How much more her hull will take. Rocks that drift into her take it off: steer round them at the helm." },
        { key: "hold", label: "Hold", icon: VOYAGE_GLYPHS.crate, value: `${voyage.hold.length}/${voyage.holdMax}`, share: voyage.hold.length / voyage.holdMax, tone: "sea", title: `What has been hauled aboard: ${gold} gold and ${things} of materials so far. It is shared out when she is through, and every haul is worth ${HAUL_XP} XP more to each hero.` },
      ]}
      {...(voyage.outcome ? {} : { course: 1 - left })}
      station={station}
      alerts={!voyage.outcome && leaks.length > 0 ? [{
        key: "leak",
        text: `${leaks.length} Leak${leaks.length === 1 ? "" : "s"} below deck!`,
        title: `She is taking on water: each leak takes ${LEAKS.drain} hull every ${LEAKS.every / 1000}s. Go below at the hatch amidships and patch it (${LEAKS.wood} wood from the hold).`,
        effect: "drip",
      }] : []}
      help={voyage.outcome ? null : tip}
      notice={hint}
      outcome={
        voyage.outcome
          ? {
              tone: voyage.outcome === "through" ? "good" : "bad",
              title: voyage.outcome === "through" ? "Through!" : "She's holed",
              text: voyage.outcome === "through" ? `The hold has been shared out: ${gold} gold and ${things} of materials.` : "Her hull has given way. Half the hold went down with her; the rest is shared out, and she limps home.",
              actions: (
                <>
                  {voyage.outcome === "through" && v.bound && (
                    <button className="primary" title={`Make landfall at ${v.bound.name}: where the crew set out for.`} onClick={() => api.landfall(code).then((r) => { location.hash = `zone/${r.code}`; }).catch((e: unknown) => setHint(e instanceof Error ? e.message : "Landfall could not be made."))}>
                      Make landfall at {v.bound.name}
                    </button>
                  )}
                  {voyage.outcome === "through" && !v.bound && beyond && (
                    <button className="primary" title={`Open the atlas on ${beyond.name}: lay in a charter there and set out.`} onClick={() => sailOn(beyond.id)}>
                      Sail on to {beyond.name}
                    </button>
                  )}
                  <button onClick={onLeave}>Back to the Harbor</button>
                </>
              ),
            }
          : null
      }
    />
  );
  const hud = (
    <>
      {bar}
      {atWheel && <HelmWheel over={over} lanes={LANES} ready={ready(helm!)} canPort={over > -LANES} canStarboard={over < LANES} onPort={() => steer(-1)} onStarboard={() => steer(1)} />}
    </>
  );

  return { click, hud, onEvents: (events) => layer.current?.events(events, self?.id) };
}
