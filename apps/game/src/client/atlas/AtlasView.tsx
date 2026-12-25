// The atlas: the crew's world, as a view of its own. A small world of hexes
// seen from a long way up: seas and their coasts, sand, clumps of little
// trees, ridges of small peaks. The Harbor's lighthouse stands in the middle
// of it; the places the crew can go stand on their own hexes round it, lit,
// with routes laid on the ground between them; and everything far from
// anywhere they know lies under a sea of cloud, with the places out there
// and the routes to them drawn dark on top of it.
//
// The ground is drawn by the same renderer as every other map
// (WorldRenderer, told the map is `far`). The land itself is worked out here
// from the chart's seed (packages/world/src/atlasMap.ts): the server sends
// only the chart (server/atlas.ts), which is what it decides. The world has
// no edge, so what the renderer holds is a window of it round wherever the
// camera is looking, and as the camera travels the view hands it the next.
// The cloud (AtlasCloud.ts), the places and the routes (AtlasLayer.ts) are
// things in that world; only their names and what is known at a glance are
// laid over it here. The places nothing is known of are worked out here too,
// from the same seed and by the same rules as the server's.
//
// It opens from above the cloud: the camera comes down and round while the
// cloud parts outward from the Harbor. Picking a place shows what is known
// of it and lights the way there from the Harbor; Set out goes to its map,
// and coming back from one lands here again.
//
// Nothing is shown of a place until it is clicked: then a small panel
// stands beside it, and goes with it as the map is moved. It holds the
// place's one slot, for a charter (a charter, in the code: packages/world/src/charter.ts): a
// stone out of the hero's own pack is put into it before setting out, and is
// spent as the map is made, with what it carries added to the place's own.
// Anywhere but beside the Harbor there must be one. What a stone carries is
// told by pointing at it. They are drawn up and worked down in the Harbor,
// at Charter & Trade, before coming up here.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { hexDistance, posKey, type HexPos } from "@heylets/core";
import { ATLAS_HOME, ATLAS_SPACING, ATLAS_VIEW, FERRY, HULL_PER_WOOD, PASSAGES, STARTING_SHIP, atlasGround, cleanHull, ferryOffered, ferryProblem, mendCost, sailProblem, seaWay, shipById, shipForRing, shipReaches, smoothWay, LAIR_RINGS, LAND_GROUND, SITES, SPOIL_CHARTERS, modEffect, modName, modSide, atlasNodeById, atlasRings, atlasWay, atlasWorld, bountyPay, modsOf, needsCharter, nodePlace, nodeSite, charterKey, charterName, charterOn, type AtlasNode, type Charter, type SiteDef, type SiteGround, type SiteId } from "@heylets/world";
import { HARBOR_SHIP, musterOpen } from "@heylets/world";
import { MusterPanel, useMuster } from "./Muster";
import { api, type Chart, type ChartNode, type Me } from "../api";
import { VOYAGE_GLYPHS } from "../ui/VoyageBar";
import { useAudioScene } from "../audio/useAudioScene";
import { InventoryScreen } from "../InventoryScreen";
import { Icon } from "../items";
import { CHARTER_ICON } from "../zone/actionIcons";
import { worldToHex } from "../render/footsteps";
import { WorldRenderer, type RenderState } from "../render/WorldRenderer";
import { uiZoom } from "../uiScale";
import { AtlasCloud, CLOUD_TOP } from "./AtlasCloud";
import { AtlasInk, INK_TOP } from "./AtlasInk";
import { AtlasLayer, type AtlasMark, type AtlasRoute, type Rise } from "./AtlasLayer";
import { AtlasSea } from "./AtlasSea";
import { hexToWorld } from "../render/WorldRenderer";
import { dragSource, useDropTarget } from "../dragDrop";
import { abandonMap } from "../abandonMap";
import { joinOk } from "../joinWarning";
import { TopBar, type TopBarItem } from "../ui/TopBar";
import { ANCHOR, LEAVE, SACK, WRENCH } from "../ui/menuIcons";
import "./atlas.css";
import { PHONE_QUERY } from "../useMedia";

type Known = Extract<ChartNode, { state: "harbor" | "cleared" | "open" | "beyond" }>;
const known = (n: ChartNode | undefined): n is Known => !!n && n.state !== "fogged";
/** The climate a place lies in, as the card says it. */
const CLIME: Record<Known["clime"], string> = { greenwood: "the Greenwood", frost: "the Frost", dunes: "the Dunes", mire: "the Mire", ash: "the Ashlands" };
/**
 * What is underfoot at a place, said plainly: the land it stands on in its climate, which is the hex the atlas
 * draws under it, and is what its map is made of (packages/world/src/atlas.ts: `atlasLie`).
 */
const UNDERFOOT: Record<Known["clime"], Record<SiteGround, string>> = {
  greenwood: { shore: "A sandy shore", meadow: "Open grass", woods: "Deep woods", heights: "High, broken ground" },
  frost: { shore: "A frozen shore", meadow: "Snow and ice", woods: "Snowbound woods", heights: "Frozen heights" },
  dunes: { shore: "A desert shore", meadow: "Open sand", woods: "Sand and dead trees", heights: "Red rock above the sand" },
  mire: { shore: "Black water and mud", meadow: "Bog and moss", woods: "Drowned woods", heights: "High ground over the bog" },
  ash: { shore: "The edge of the fire", meadow: "Cinders", woods: "Burnt woods", heights: "Black crags over the fire" },
};
const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
/** The line under a place's name that says what its map is like: where it is fought (under a roof, under ground, or in the open) and on what ground. */
function underfoot(node: Known, site: SiteDef | null): string {
  const ground = UNDERFOOT[node.clime][LAND_GROUND[node.land]];
  if (node.kind === "seacave") return `A cave in the rock, under ${lower(ground)}`;
  return site?.inside === "halls" ? `Under a roof, on ${lower(ground)}` : site?.inside === "caves" ? `Under ground, below ${lower(ground)}` : ground;
}
/** How often the chart is asked for again: a crewmate may have cleared something. */
const REFRESH_MS = 10_000;
/** How often the crew's muster is asked after: it has a clock on it, and the atlas has no socket to hear of it by. */
const MUSTER_POLL_MS = 1500;
/** Places lose what is written under them when they are drawn closer together than this, in pixels. */
const CROWDED_PX = 120;
/** How far the camera may travel from the middle of the window it was given before it is given another, in hexes. */
const DRIFT = 9;
/** How long the opening takes, in milliseconds: the title holds the screen, then gives way to the card and the top bar. */
const OPENING_MS = 3600;
/** How far to the side of its place the panel for it stands, in pixels, and how near the edge of the view it may come. */
const PANEL_OUT = 34;
const PANEL_EDGE = 10;
/** And kept this far down from the top of the screen, clear of the atlas's bar (ui/TopBar.tsx). */
const PANEL_TOP = 64;
/** Where a place picked before setting out is remembered, so coming back lands on it. */
const FOCUS_KEY = "gq.atlas.at";

export function AtlasView({ me, refresh, onLeave }: { me: Me; refresh(): Promise<void>; onLeave(): void }) {
  const mount = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const renderer = useRef<WorldRenderer | null>(null);
  const [chart, setChart] = useState<Chart | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(FOCUS_KEY);
    } catch {
      return null;
    }
  });
  const [hovered, setHovered] = useState<string | null>(null);
  /** The hex of the world the window the renderer holds is round. Null until the chart is in. */
  const [centre, setCentre] = useState<HexPos | null>(null);
  const layer = useRef<AtlasLayer | null>(null);
  const seaLayer = useRef<AtlasSea | null>(null);
  /** How high the ground (or the cloud) stands at a spot of the world: set once the world is drawn. */
  const riseAt = useRef<Rise | null>(null);
  /** The crew's ship is sailing out: where to, and whether she is running silent past waters nobody has cleared. */
  const [sailing, setSailing] = useState<{ to: string; dark: boolean; ferry?: boolean } | null>(null);
  const cloud = useRef<AtlasCloud | null>(null);
  const ink = useRef<AtlasInk | null>(null);
  /** Opened from the Harbor (not come back to from a map): it opens grandly, the title holding the screen while the cloud parts. */
  const [opening, setOpening] = useState(() => picked === null);
  /** The world is on the screen (it is made behind a veil first): the opening starts from here. */
  const [onScreen, setOnScreen] = useState(false);
  useEffect(() => {
    if (!opening || !onScreen) return;
    const done = setTimeout(() => setOpening(false), OPENING_MS);
    return () => clearTimeout(done);
  }, [opening, onScreen]);
  /** What is written under each place, by id: moved by hand each frame, as the camera is not React's. */
  const tags = useRef(new Map<string, HTMLElement>());
  /** The panel of the place picked: it stands beside the place, and is moved with it. */
  const panel = useRef<HTMLDivElement>(null);
  const pickedHex = useRef<HexPos | null>(null);
  useAudioScene("harbor");

  /** The chart as it last came, as text: one that says nothing new is not a new chart (and no reason to redraw the world). */
  const last = useRef("");
  const take = useCallback((c: Chart) => {
    const text = JSON.stringify(c);
    if (text !== last.current) setChart(c);
    last.current = text;
  }, []);
  /** Why the chart could not be fetched, the last time it was tried: said until it can be. (What went wrong doing something is `error`, and stays until the next thing is tried.) */
  const [unreached, setUnreached] = useState<string | null>(null);
  const load = useCallback(() => api.atlas().then((c) => (take(c), setUnreached(null)), (e: Error) => setUnreached(e.message)), [take]);
  useEffect(() => {
    void load();
    const every = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(every);
  }, [load]);

  // ---------- the world ----------

  const nodes = useMemo(() => chart?.nodes ?? [], [chart]);
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  // The window opens round the place last picked, or the Harbor.
  useEffect(() => {
    if (centre || !chart) return;
    setCentre((byId.get(picked ?? "") ?? byId.get(ATLAS_HOME))?.hex ?? { q: 0, r: 0 });
  }, [chart, centre, byId, picked]);
  const world = useMemo(() => (chart && centre ? atlasWorld(chart.seed, chart.nodes, centre) : null), [chart, centre]);
  /** The places nothing is known of, as the rules make them from the seed: kept, as one is the same however often it is asked for. */
  const unknown = useRef({ seed: "", nodes: new Map<string, AtlasNode | null>() });
  /** Every place on the window: the chart's own, and the ones under the cloud. */
  const near = useMemo<ChartNode[]>(() => {
    if (!chart || !centre) return [];
    if (unknown.current.seed !== chart.seed) unknown.current = { seed: chart.seed, nodes: new Map() };
    const kept = unknown.current.nodes;
    const out: ChartNode[] = [];
    const span = Math.ceil(ATLAS_VIEW / ATLAS_SPACING) + 1;
    const mid = { q: Math.round(centre.q / ATLAS_SPACING), r: Math.round(centre.r / ATLAS_SPACING) };
    for (let dq = -span; dq <= span; dq++) {
      for (let dr = -span; dr <= span; dr++) {
        const id = `${mid.q + dq},${mid.r + dr}`;
        const charted = byId.get(id);
        if (charted) {
          if (hexDistance(charted.hex, centre) <= ATLAS_VIEW) out.push(charted);
          continue;
        }
        if (!kept.has(id)) kept.set(id, atlasNodeById(chart.seed, id) ?? null);
        const n = kept.get(id);
        if (n && hexDistance(n.hex, centre) <= ATLAS_VIEW) out.push({ id, hex: n.hex, ring: n.ring, links: n.links, state: "fogged" });
      }
    }
    return out;
  }, [chart, centre, byId]);
  /** The routes between them, and which end each was laid from (a route on to somewhere open, from the end the crew holds). */
  const routes = useMemo(() => {
    const list: AtlasRoute[] = [];
    const from = new Map<string, string>();
    const on = new Map(near.map((n) => [n.id, n]));
    const reached = (n: ChartNode) => n.state === "harbor" || n.state === "cleared";
    for (const a of near) {
      for (const id of a.links) {
        const b = on.get(id);
        if (!b || a.id >= b.id) continue;
        const kind = a.state === "fogged" || b.state === "fogged" ? "fog" : reached(a) && reached(b) ? "sailed" : "open";
        const [first, last] = kind === "open" && !reached(a) ? [b, a] : [a, b];
        const key = `${a.id}|${b.id}`;
        list.push({ key, a: first.hex, b: last.hex, kind });
        from.set(key, first.id);
      }
    }
    return { list, from };
  }, [near]);
  /** The way from the Harbor to a place, through places the crew has cleared: the routes to follow, in order. */
  const wayTo = useCallback((to: string | null) => {
    const goal = byId.get(to ?? "");
    if (!known(goal) || goal.kind === "harbor") return [];
    const held = (id: string) => {
      const n = byId.get(id);
      return !!n && (n.state === "harbor" || n.state === "cleared");
    };
    const came = new Map<string, string>([[ATLAS_HOME, ""]]);
    const queue = [ATLAS_HOME];
    while (queue.length > 0 && !came.has(goal.id)) {
      const id = queue.shift()!;
      for (const next of byId.get(id)?.links ?? []) {
        if (came.has(next) || !(held(next) || next === goal.id)) continue;
        came.set(next, id);
        if (held(next)) queue.push(next);
      }
    }
    const steps: { key: string; back: boolean }[] = [];
    for (let id = goal.id; came.get(id); id = came.get(id)!) {
      const before = came.get(id)!;
      const key = before < id ? `${before}|${id}` : `${id}|${before}`;
      steps.unshift({ key, back: (routes.from.get(key) ?? before) !== before });
    }
    return steps;
  }, [byId, routes]);
  /** The way to the place picked: laid over the routes in gold. */
  const path = useMemo(() => wayTo(picked), [wayTo, picked]);

  /** The sea passages with something on them, beaten or not: each is marked on its route and can be picked. */
  const passages = useMemo(() => (chart?.passages ?? []).filter((p) => p.state !== "calm"), [chart]);
  const seas = useRef(passages);
  seas.current = passages;
  const sea = passages.find((p) => p.id === picked) ?? null;
  /** Why the crew's ship cannot set out for somewhere this far out (too far, or her hull holed), or null: the server's own rule (voyage/ships.ts). */
  const shipDef = shipById(chart?.ship?.id) ?? STARTING_SHIP;
  const cannotSail = (ring: number, place: string) => (chart?.ship ? sailProblem(shipDef, chart.ship.hull, ring, place) : null);
  // How her hull stands, and the wood it takes to make it sound: she is mended from here, where she is chosen to sail.
  const shipHull = cleanHull(shipDef, chart?.ship?.hull);
  const hullNeeds = chart?.ship ? mendCost(shipDef, shipHull) : 0;
  const seaBarred = sea && !sea.zone ? cannotSail(sea.ring, PASSAGES[sea.kind as Exclude<typeof sea.kind, "calm">].name) : null;
  const at = useRef({ near, centre });
  at.current = { near, centre };
  /** The place standing on a hex of the world, or on one beside it. */
  const placeAt = (pos: HexPos | null): string | null => {
    if (!pos) return null;
    const best = at.current.near.filter(known).map((n) => ({ n, d: hexDistance(n.hex, pos) })).sort((a, b) => a.d - b.d)[0];
    if (best && best.d <= 1) return best.n.id;
    // Or a sea passage's mark, halfway along its route.
    const water = seas.current.map((p) => ({ p, d: hexDistance(p.hex, pos) })).sort((a, b) => a.d - b.d)[0];
    return water && water.d <= 1 ? water.p.id : null;
  };
  const point = useRef(placeAt);
  point.current = placeAt;
  useEffect(() => {
    const view = new WorldRenderer(mount.current!, {
      // A click on a place picks it; a click on open ground puts the card away.
      onHexClick: (pos) => setPicked(point.current(pos)),
      onHover: (pos) => setHovered(point.current(pos)),
    }, { grow: true });
    renderer.current = view;
    cloud.current = new AtlasCloud(view, ATLAS_VIEW);
    layer.current = new AtlasLayer(view);
    seaLayer.current = new AtlasSea(view);
    ink.current = new AtlasInk(view, ATLAS_VIEW);
    // Dev server only: the cloud and the places, to poke at from the console.
    if (import.meta.env.DEV) (globalThis as { __gqAtlas?: unknown }).__gqAtlas = { cloud: cloud.current, layer: layer.current, sea: seaLayer.current, view };
    return () => {
      layer.current?.dispose();
      seaLayer.current?.dispose();
      seaLayer.current = null;
      ink.current?.dispose();
      ink.current = null;
      cloud.current?.dispose();
      layer.current = cloud.current = null;
      renderer.current = null;
      view.dispose();
    };
  }, []);

  const looked = useRef(false);
  useEffect(() => {
    const view = renderer.current;
    const over = cloud.current;
    if (!view || !over || !world || !chart || !centre) return;
    // One map to the renderer, however many windows of it there are: the camera stays where it is from one to the next.
    const scene: RenderState = {
      code: `atlas:${chart.seed}`,
      far: true,
      you: "",
      map: world.map,
      heroes: [],
      freeRoam: true,
    };
    view.setState(scene);
    over.set(world.clear, centre);
    ink.current?.set(chart.seed, centre, ATLAS_VIEW, world.map.tiles);
    // On the ground where the cloud has lifted (or is thin enough to see through), on top of the cloud elsewhere.
    const rise: Rise = (x, z) => {
      const ground = view.groundAt(x, z);
      // (On the water, over the ink that lies on it: AtlasInk.ts INK_TOP.)
      return ground && over.over(worldToHex(x, z)) < 0.5 ? { y: ground.biome === "water" ? Math.max(ground.top, INK_TOP) : ground.top, aloft: false } : { y: CLOUD_TOP + 0.04, aloft: true };
    };
    riseAt.current = rise;
    // Somewhere known and open that the crew's ship cannot reach is drawn dim: a bigger ship is needed.
    const ship = shipById(chart.ship?.id) ?? STARTING_SHIP;
    const marks = near.map<AtlasMark>((n) => ({
      id: n.id,
      hex: n.hex,
      look: known(n) && n.kind !== "harbor" && (n.state === "open" || n.state === "beyond") && !shipReaches(ship, n.ring) ? "far" : n.state,
      ...(known(n) && (n.kind === "lookout" || n.kind === "lair") ? { crown: n.kind } : {}),
      // A mote for everything odd about it, what a charter has added among them.
      ...(known(n) && (n.state === "open" || n.state === "beyond") ? { motes: charterOn(n, n.stone ?? []).mods.map((id) => modEffect(id).kind), busy: !!n.zone, danger: Math.min(1.2, (n.tier - 1) * 0.12) } : {}),
    }));
    // A passage is a buoy on the water (AtlasSea), placed on the layer too so it can wear the bands of being picked.
    for (const p of passages) marks.push({ id: p.id, hex: p.hex, look: p.state === "cleared" ? "cleared" : "open", bare: true });
    layer.current?.set(marks, routes.list, rise);
    seaLayer.current?.setMarks(passages.map((p) => ({ id: p.id, hex: p.hex, kind: p.kind, beaten: p.state === "cleared", busy: !!p.zone })), (x, z) => rise(x, z).y);
    // The crew's ship lies off the Harbor, on the first water out from it, her bow to the open sea.
    const home = byId.get(ATLAS_HOME);
    if (home) {
      const h = hexToWorld(home.hex);
      let moor: { x: number; z: number } | null = null;
      // Open water: the spot and all round it for a couple of hexes, not a cove or a pool on the island.
      const open = (x: number, z: number) => [[0, 0], ...Array.from({ length: 8 }, (_, k) => [Math.sin((k / 8) * Math.PI * 2) * 2.2, Math.cos((k / 8) * Math.PI * 2) * 2.2])].every(([dx, dz]) => view.groundAt(x + dx, z + dz)?.biome === "water");
      for (let r = 4; r <= 12 && !moor; r += 0.5) {
        for (let i = 0; i < 16 && !moor; i++) {
          const a = (i / 16) * Math.PI * 2 + 2.6;
          const [x, z] = [h.x + Math.sin(a) * r, h.z + Math.cos(a) * r];
          if (open(x, z)) moor = { x, z };
        }
      }
      if (moor) {
        const yaw = Math.atan2(moor.x - h.x, moor.z - h.z) + Math.PI / 2;
        seaLayer.current?.setShip(ship, { ...moor, y: rise(moor.x, moor.z).y }, yaw);
        // While she is holed through, the ferry lies by her, a way off her bow or her stern (or out to sea of her), on clear water.
        const out = Math.hypot(moor.x - h.x, moor.z - h.z) || 1;
        const [ax, az] = [Math.sin(yaw), Math.cos(yaw)];
        const [rx, rz] = [(moor.x - h.x) / out, (moor.z - h.z) / out];
        const calm = (c: { x: number; z: number }) => [[0, 0], ...Array.from({ length: 8 }, (_, k) => [Math.sin((k / 8) * Math.PI * 2) * 0.9, Math.cos((k / 8) * Math.PI * 2) * 0.9])].every(([dx, dz]) => view.groundAt(c.x + dx, c.z + dz)?.biome === "water");
        const lay = [[-2.3, 0], [2.3, 0], [0, 1.9], [-1.9, 1.5], [1.9, 1.5]].map(([along, off]) => ({ x: moor.x + ax * along + rx * off, z: moor.z + az * along + rz * off })).find(calm);
        seaLayer.current?.setFerry(lay && chart.ship && ferryOffered(ship, chart.ship.hull) ? { ...lay, y: rise(lay.x, lay.z).y } : null, yaw);
      }
    }
    if (looked.current) return;
    looked.current = true;
    // It opens on the place last picked, or on the Harbor: from above the cloud, which parts outward from there.
    const focus = byId.get(picked ?? "") ?? byId.get(ATLAS_HOME);
    if (!focus) return;
    view.lookAt(focus.hex);
    if (opening) {
      view.swoop(170, 1.3, -0.7, 4.5);
      over.open(focus.hex, 3.6, 0.5);
    } else over.open(focus.hex, 1.5);
  }, [world, chart]);
  useEffect(() => layer.current?.setPicked(picked), [picked, world]);
  useEffect(() => layer.current?.setHovered(hovered), [hovered, world]);
  useEffect(() => layer.current?.setPath(path), [path]);

  // What is written under the places follows the map, and the window follows the camera: every frame, outside of state.
  useEffect(() => {
    let raf = 0;
    const place = () => {
      raf = requestAnimationFrame(place);
      const view = renderer.current;
      const { near: all, centre: mid } = at.current;
      if (!view || !mid) return;
      if (view.revealed) setOnScreen(true);
      const z = uiZoom();
      for (const n of all) {
        const el = tags.current.get(n.id);
        if (!el) continue;
        const p = view.screenOf(n.hex);
        el.style.visibility = p?.on ? "" : "hidden";
        if (p) el.style.transform = `translate(${Math.round(p.x / z)}px, ${Math.round(p.y / z)}px)`;
      }
      // The panel of the place picked stands to its right, or to its left where there is no room, and is kept on the screen.
      const box = panel.current;
      if (box && pickedHex.current) {
        const p = view.screenOf(pickedHex.current, 0.4);
        const wide = (root.current?.clientWidth ?? innerWidth) / z;
        const tall = (root.current?.clientHeight ?? innerHeight) / z;
        box.style.visibility = p?.on ? "" : "hidden";
        if (p) {
          const [x, y] = [p.x / z, p.y / z];
          const left = x + PANEL_OUT + box.offsetWidth > wide - PANEL_EDGE && x - PANEL_OUT - box.offsetWidth > PANEL_EDGE;
          const top = Math.max(PANEL_TOP, Math.min(tall - box.offsetHeight - PANEL_EDGE, y - box.offsetHeight / 2));
          box.style.transform = `translate(${Math.round(left ? x - PANEL_OUT - box.offsetWidth : x + PANEL_OUT)}px, ${Math.round(top)}px)`;
          box.classList.toggle("left", left);
        }
      }
      // From far enough up, what is written would run together: it is put away.
      const [p0, p1] = [view.screenOf(mid), view.screenOf({ q: mid.q + ATLAS_SPACING, r: mid.r })];
      if (p0 && p1) root.current?.classList.toggle("crowded", Math.hypot(p1.x - p0.x, p1.y - p0.y) / z < CROWDED_PX);
      // The camera has travelled: the world goes on, so it is given the window round where it is now.
      const looking = view.focus();
      if (hexDistance(looking, mid) > DRIFT) setCentre(looking);
    };
    raf = requestAnimationFrame(place);
    return () => cancelAnimationFrame(raf);
  }, []);

  // ---------- what is done with a place ----------

  const node = byId.get(picked ?? "");
  const shown = known(node) ? node : null;
  pickedHex.current = shown?.hex ?? null;
  const level = me.character?.level ?? 1;
  const cleared = nodes.filter((n) => n.state === "cleared").length;
  const furthest = Math.max(0, ...nodes.filter((n) => n.state === "cleared").map((n) => n.ring));
  /** The charter put into the slot of the place picked, out of the pack: not spent until someone sets out. */
  const [slotted, setSlotted] = useState<Charter | null>(null);
  useEffect(() => setSlotted(null), [picked]);
  /** The sea bag is open beside the atlas: a charter is dragged (or shift-clicked) from it into the slot of the place picked. */
  const [bag, setBag] = useState(false);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
      if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key.toLowerCase() === "b" || e.key.toLowerCase() === "i")) setBag((open) => !open);
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);
  /** The charter pointed at, in the slot or the pack: what it carries is told while it is. */
  const [over, setOver] = useState<Charter | null>(null);
  useEffect(() => {
    setOver(null);
    setError(null);
  }, [picked]);
  // Any charter the party holds between them can go in the slot (server/purse.ts).
  const held = me.purse?.charters ?? me.charters ?? [];
  /** The stone in the slot is still one the hero holds (it may have been spent elsewhere meanwhile). */
  const inSlot = slotted && held.some((h) => charterKey(h.stone) === charterKey(slotted)) ? slotted : null;
  /** Whether the place picked has a map being fought through already: its slot is filled, or was never needed, and is shut. */
  const begun = !!shown?.zone;
  /** A charter dragged from the pack beside the slot is put into it. */
  const charterDrop = useDropTarget(
    (thing) => thing.kind === "charter" && !begun,
    (thing) => {
      const found = thing.kind === "charter" && held.find((h) => charterKey(h.stone) === thing.key);
      if (found && !begun) setSlotted(found.stone);
    },
  );
  /** The kind of place it is (a sea cave is a delve, not one; nor is the Harbor). */
  const shownSite: SiteDef | null = chart && shown && shown.kind !== "harbor" && shown.kind !== "seacave" ? SITES[nodeSite(chart.seed, shown) as SiteId] : null;
  /** What the place carries: its own, and what the charter in its slot adds (the one its map was made with, or the one put in now). */
  const carried = shown ? charterOn(shown, (begun ? shown.stone : inSlot) ?? []) : { mods: [], added: [] };
  const needs = !!shown && (shown.state === "open" || shown.state === "beyond") && needsCharter(shown);
  /** What went wrong, where no panel says it: a passage's own panel does, until it is cleared. */
  const barError = sea && sea.state !== "cleared" ? null : error;
  /** Whether setting out for the place picked goes back to a voyage already under way on the water before it (the server's `passageFirst`). */
  const voyageOn = useMemo(() => {
    if (!chart || !shown || shown.zone) return false;
    const done = new Set([...chart.nodes, ...chart.passages].filter((n) => n.state === "cleared").map((n) => n.id));
    const way = atlasWay(chart.seed, done, shown.id, inSlot ?? []);
    return way?.way === "beyond" && !!chart.passages.find((p) => p.id === way.by?.id)?.zone;
  }, [chart, shown, inSlot]);
  const shownBarred = shown && shown.kind !== "harbor" && (shown.state === "open" || shown.state === "beyond") ? cannotSail(shown.ring, shown.name) : null;
  // The harder the map, the better it pays; and its boons are a share more of that.
  const sum = modsOf({ mods: carried.mods });
  const pay = shown && shown.kind !== "harbor" ? bountyPay(atlasRings(shown), sum.pay, sum) : null;
  const remember = (id: string | null) => {
    try {
      if (id) sessionStorage.setItem(FOCUS_KEY, id);
      else sessionStorage.removeItem(FOCUS_KEY);
    } catch {
      // Storage is off: coming back lands on the Harbor.
    }
  };
  // The crew's muster: asked for often here, since the atlas has no socket to be told by. When one this player is
  // ready for starts, the stone it took is gone from the pack.
  const muster = useMuster(me.player.id, { poll: MUSTER_POLL_MS, onStart: () => void refresh(), go: (m) => void sailFor(m.node, !!m.ferry, !!m.silent).then(() => (location.hash = `zone/${m.code}`)) });
  const mustering = !!muster.muster && musterOpen(muster.muster);
  /**
   * The crew's ship sails the way to a place or a passage on the chart, and resolves once she is in: along the routes
   * from the Harbor, and for a passage out along its route to the buoy. To somewhere past waters nobody has cleared
   * (a silent run, on a pilot's soundings) she sails with her lantern out and the chart dark round her.
   */
  const sailFor = async (id: string, ferry = false, silent = false) => {
    const sea = seaLayer.current;
    const lay = layer.current;
    const rise = riseAt.current;
    if (!sea || !lay || !rise) return;
    const passage = passages.find((p) => p.id === id);
    const goal = byId.get(id);
    // A passage is sailed from whichever end of it the crew holds.
    const holder = passage ? passage.ends.find((e) => e === ATLAS_HOME || byId.get(e)?.state === "cleared") : null;
    const steps = wayTo(passage ? (holder ?? null) : id);
    const end = passage?.hex ?? goal?.hex;
    if (!end) return;
    // A boat sails over water, round whatever land lies between (seaway.ts): from where it lies to the buoy, or to the
    // coast of the island a place stands on. The route's dashes run from middle to middle, across the islands.
    let points: { x: number; y: number; z: number }[] | null = null;
    const lies = sea.moorOf(ferry ? "ferry" : "ship");
    if (lies && chart) {
      const seed = chart.seed;
      const memo = new Map<string, number>();
      // The ground the crew's window has (islets under places, and all), and the world's own for the rest, under the cloud.
      const lit = new Map((world?.map.tiles ?? []).map((t) => [posKey(t), t.biome]));
      const water = (hex: HexPos) => (lit.get(posKey(hex)) ?? atlasGround(seed, hex, memo).biome) === "water";
      const way = seaWay(water, worldToHex(lies.x, lies.z), end);
      if (way && way.length > 1) points = smoothWay(water, way).slice(1).map((h) => ({ ...hexToWorld(h), y: 0 })).map((p) => ({ ...p, y: rise(p.x, p.z).y }));
    }
    // (With no way over water to be found, the old way along the routes.)
    if (!points) {
      points = lay.along(steps).map((d) => ({ x: d.x, y: d.y, z: d.z }));
      if (passage && holder) {
        const from = byId.get(holder);
        if (from) points.push({ ...hexToWorld(from.hex), y: rise(hexToWorld(from.hex).x, hexToWorld(from.hex).z).y });
      }
      const last = hexToWorld(end);
      points.push({ ...last, y: rise(last.x, last.z).y });
    }
    // Only where the server says a pilot's soundings slip her past: without them she meets what is on the way.
    const dark = silent && !passage && !ferry;
    setSailing({ to: passage ? PASSAGES[passage.kind as Exclude<typeof passage.kind, "calm">]?.name ?? "the passage" : known(goal) ? goal.name : "the place", dark, ...(ferry ? { ferry } : {}) });
    // The view follows her out.
    let follow = 0;
    const watch = () => {
      const at = sea.shipAt();
      if (at) renderer.current?.lookAt(worldToHex(at.x, at.z));
      follow = requestAnimationFrame(watch);
    };
    follow = requestAnimationFrame(watch);
    try {
      await sea.sail(points, dark, ferry ? "ferry" : "ship");
    } finally {
      cancelAnimationFrame(follow);
      setSailing(null);
    }
  };
  const setOut = async (n: { id: string; zone?: string | null }, ferry = false) => {
    setBusy(true);
    setError(null);
    try {
      // A map already begun there is walked onto. A fresh one asks the crew first: whoever in town says they are
      // ready comes too, and the map is made (and the stone spent) when the muster starts. Alone in town, it starts at once.
      const went = await api.callMuster(n.id, n.zone || !inSlot ? undefined : charterKey(inSlot), ferry);
      remember(n.id);
      if (went.code) {
        // A map others are on: walking on makes its enemies more, so the player is asked first.
        if (!(await joinOk(went))) return;
        // The stone is gone from the pack.
        void refresh();
        await sailFor(n.id, ferry, !!went.silent);
        location.hash = `zone/${went.code}`;
      } else muster.take(went.muster ?? null);
    } catch (e) {
      setError((e as Error).message);
      void load();
    } finally {
      setBusy(false);
    }
  };
  /** Let go of the map begun at a place (asked first), so setting out for it again makes a fresh one. The server refuses it in a fight, or with crewmates still out there. */
  const abandon = async (n: { zone?: string | null }, place: string) => {
    if (!n.zone) return;
    setBusy(true);
    setError(null);
    try {
      if (await abandonMap(n.zone, place)) {
        // A map let go is no longer the one to sail back out to.
        try {
          if (sessionStorage.getItem("gq.atlas.zone") === n.zone) sessionStorage.removeItem("gq.atlas.zone");
        } catch {
          // Storage is off: nothing was kept.
        }
        await load();
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const dev = async (op: "clear" | "reset" | "stone", id?: string) => {
    setBusy(true);
    setError(null);
    try {
      take(await api.devAtlas(op, id));
      if (op === "reset") setPicked(null);
      // A charter found goes into the pack.
      if (op === "stone") await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const show = (n: ChartNode) => renderer.current?.lookAt(n.hex);
  const close = () => {
    remember(null);
    // Back in town where the atlas is opened from: aboard the ship, at her pier.
    try {
      sessionStorage.setItem("gq.harborAt", `${HARBOR_SHIP.q},${HARBOR_SHIP.r}`);
    } catch {
      // Storage is off: the middle of the square it is.
    }
    onLeave();
  };

  /** Mend the crew's ship with your own wood (as the works' shipyard tab does): then the chart is read again, so her hull and what she may sail to are as they now stand. */
  const mendHull = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.mendShip();
      await load();
      void refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  /** Said beside a sail button while her hull is worn but she can still sail: how it stands, and the way to mend it from here. */
  const hullNote = hullNeeds > 0 && shipHull > 0 ? (
    <p className={`atlas-line ${shipHull < shipDef.hull * 0.35 ? "bad" : "muted"}`}>
      Her hull is {shipHull}/{shipDef.hull}: she will sail, but she has less to lose.{" "}
      <button className="small" disabled={busy} title={`Each piece of wood mends ${HULL_PER_WOOD} of her hull. Mends as much as she needs, or as much as you have.`} onClick={() => void mendHull()}>Mend · {hullNeeds} wood</button>
    </p>
  ) : null;
  /** The ferry is offered while her hull is holed through, to a place within its reach: the crew's own ship being unable to sail. */
  const ferryTo = (n: { ring: number; name: string }) => !!chart?.ship && ferryOffered(shipDef, chart.ship.hull) && !ferryProblem(shipDef, chart.ship.hull, n.ring, n.name);
  /** Asked first on a phone, where the bar's buttons are only icons (see the dev buttons below); anywhere else, yes. */
  const onPhoneAsk = (question: string) => !matchMedia(PHONE_QUERY).matches || confirm(question);
  const findHarbor = () => {
    const home = byId.get(ATLAS_HOME);
    if (home) show(home);
  };
  const barItems: TopBarItem[] = [
    { key: "home", label: "Find the Harbor", icon: ANCHOR, title: "Bring the Harbor back to the middle", run: findHarbor },
    { key: "bag", label: "Sea bag", icon: SACK, title: "Your sea bag (I): drag a charter from it into a place's slot", active: bag, run: () => setBag((open) => !open) },
    ...(me.devTools && chart
      ? [
          // On a phone the bar shows them as a wrench each, with no name: each asks first, saying what it does.
          { key: "dev-stone", label: "Dev: charter", icon: WRENCH, title: "Dev: find a charter", disabled: busy, run: () => onPhoneAsk("Dev: find a charter? A random charter goes into your pack.") && void dev("stone") },
          { key: "dev-reset", label: "Dev: wipe", icon: WRENCH, title: "Dev: wipe the atlas", disabled: busy, run: () => onPhoneAsk("Dev: wipe the atlas? Everything the crew has cleared or opened on it goes back to fog.") && void dev("reset") },
        ]
      : []),
    ...(hullNeeds > 0
      ? [{ key: "mend", label: `Mend her · ${hullNeeds} wood`, icon: [...VOYAGE_GLYPHS.ship], title: `The ${shipDef.name}'s hull is ${shipHull}/${shipDef.hull}. Mend it with your own wood: each piece mends ${HULL_PER_WOOD}, and she takes as much as she needs or as much as you have.`, disabled: busy, run: () => void mendHull() }]
      : []),
    { key: "close", label: "Close atlas", icon: LEAVE, title: "Back to the Harbor, at the ship's pier", primary: true, run: close, end: true },
  ];

  return (
    <div className={`run atlas-view ${hovered ? "pointing" : ""} ${opening ? "opening" : ""}`} ref={root}>
      <div className="stage" ref={mount} />
      <div className="atlas-vignette" aria-hidden />
      {sea && (
        <aside className="atlas-sea timber" aria-live="polite">
          <h3>{PASSAGES[sea.kind as Exclude<typeof sea.kind, "calm">].name}</h3>
          <p className="muted">{PASSAGES[sea.kind as Exclude<typeof sea.kind, "calm">].blurb}</p>
          {sea.state === "cleared" ? (
            <p className="good">Cleared: the ship sails straight through.</p>
          ) : (
            <>
              <p className="atlas-line">Tier <strong>{sea.tier}</strong> · sailed on the ship's deck · {PASSAGES[sea.kind as Exclude<typeof sea.kind, "calm">].players} players or more · no charter needed</p>
              {seaBarred && <p className="atlas-line bad">{seaBarred}</p>}
              {!seaBarred && hullNote}
              <p className="atlas-line muted">{sea.here?.length ? `${sea.here.join(", ")} ${sea.here.length === 1 ? "is" : "are"} out there now.` : "Harpoon what drifts past, steer round the rocks, and hold the deck against boarders. Sail it through and the places past it open."}</p>
              {error && <p className="bad" role="alert">{error}</p>}
              <p className="atlas-go">
                <button className="primary" disabled={busy || (!sea.zone && (mustering || !!seaBarred))} onClick={() => void setOut(sea)}>{sea.zone ? "Join them" : "Set sail"}</button>
                {sea.zone && <button className="small danger" disabled={busy} title="Let this voyage go: the crew starts these waters afresh next time" onClick={() => void abandon(sea, PASSAGES[sea.kind as Exclude<typeof sea.kind, "calm">].name)}>Abandon it</button>}
                {me.devTools && <button className="small" disabled={busy} onClick={() => void dev("clear", sea.id)}>Dev: clear it</button>}
              </p>
            </>
          )}
        </aside>
      )}
      {muster.muster && <MusterPanel muster={muster.muster} me={me.player.id} onSay={muster.say} busy={muster.busy} error={muster.error} />}
      {opening && onScreen && (
        <div className="atlas-opening" aria-hidden>
          <span className="atlas-opening-title">The Atlas</span>
          <span className="atlas-opening-sub">{me.crew?.name ?? "The crew"}'s world</span>
        </div>
      )}

      {/* The ship is sailing out: said along the foot of the chart. On a silent run the chart is dark round her. */}
      <div className={`atlas-night ${sailing?.dark ? "on" : ""}`} aria-hidden />
      {sailing && (
        <div className="atlas-sailing timber" role="status">
          {sailing.ferry ? `The ferry pushes off for ${sailing.to}…` : sailing.dark ? `Running silent for ${sailing.to}: lanterns out, the bell muffled…` : `Setting sail for ${sailing.to}…`}
        </div>
      )}

      <div className="atlas-tags" aria-hidden>
        {near.filter(known).map((n) => (
          <div key={n.id} className="atlas-tag-at" ref={(el) => { if (el) tags.current.set(n.id, el); else tags.current.delete(n.id); }}>
            <div className={`atlas-tag is-${n.state} is-${n.kind} ${picked === n.id ? "picked" : ""} ${hovered === n.id ? "pointed" : ""}`}>
              <span className="atlas-name">{n.name}</span>
              {(n.state === "open" || n.state === "beyond") && (
                <span className="atlas-glance">
                  <span className="atlas-level">T{n.tier}</span>
                  {n.kind === "lair" && <span className="atlas-what lair">Lair</span>}
                  {n.kind === "lookout" && <span className="atlas-what lookout">Lookout</span>}
                  {!shipReaches(shipDef, n.ring) && <span className="atlas-what far">Needs the {shipForRing(n.ring).name}</span>}
                  {charterOn(n, n.stone ?? []).mods.map((id) => <i key={id} className={modEffect(id).kind} />)}
                  {n.zone && <span className="atlas-there">{n.here?.length ? `${n.here.length} there` : "begun"}</span>}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* The atlas's bar, in the wood every walk-in place has (ui/TopBar.tsx): how far the crew has got under its
          name, then finding the Harbor, the sea bag, and the way back down to the ship. */}
      <TopBar
        className="atlas-bar"
        title="The Atlas"
        subtitle={chart ? `${cleared === 0 ? "Nothing cleared yet" : `${cleared} cleared · ${furthest} ${furthest === 1 ? "ring" : "rings"} out`}${hullNeeds > 0 ? ` · hull ${shipHull}/${shipDef.hull}` : ""}` : unreached ? undefined : "Unrolling the atlas…"}
        items={barItems}
      />
      {!shown && (barError || unreached) && (
        <div className="atlas-top">
          <span className="atlas-reckoning bad" role="alert">{barError || unreached}</span>
        </div>
      )}

      {/* The sea bag, beside the atlas: a charter goes from it into the slot of the place picked. */}
      {bag && me.character && (
        <InventoryScreen
          me={me}
          refresh={refresh}
          onClose={() => setBag(false)}
          stones={{
            put: (stone) => setSlotted(stone),
            blocked: () => (!shown || shown.kind === "harbor" || (shown.state !== "open" && shown.state !== "beyond") ? "Pick a place on the atlas that is open to you first: its slot takes the charter." : begun ? "The crew has set out for it already: its slot is shut." : undefined),
          }}
        />
      )}

      {/* The place picked: a small panel beside it, that goes with it as the map moves. */}
      {shown && (
        <div className="atlas-panel-at" ref={panel}>
          <section className="atlas-panel timber" aria-live="polite" aria-label={shown.name}>
            <button className="atlas-panel-shut" onClick={() => setPicked(null)} aria-label="Put it away" title="Put it away">×</button>
            <h3>{shown.name}</h3>
            {shown.kind === "harbor" ? (
              <>
                <p className="atlas-line muted">Home. Every route starts here.</p>
                <p className="atlas-go"><button className="primary" onClick={close}>Go back down</button></p>
              </>
            ) : (
              <>
                <p className="atlas-line">
                  {shown.kind === "lair" ? <span className="atlas-what lair" title={`Something big has made its den here, with others for company. It pays as a place ${LAIR_RINGS} rings further out would.`}>Lair</span>
                    : shown.kind === "lookout" ? <span className="atlas-what lookout" title="High, broken ground. Clearing it lifts the cloud far round it.">Lookout</span>
                    : shown.kind === "seacave" ? <span className="atlas-what cave" title="Dark inside, with chests to open and a hoard at the bottom. It is cleared when the last of them is open.">Sea cave</span>
                    : null}
                  {/* The kind of place, named with its country: what the map will be. */}
                  {shownSite && chart && <span className="atlas-what site" title={shownSite.blurb}>{nodePlace(chart.seed, shown)}</span>}
                  {(shown.state === "open" || shown.state === "beyond") && <strong className={shown.tier > level + 1 ? "bad" : shown.tier < level ? "good" : "atlas-even"} title={`What is there is tier ${shown.tier}; you are level ${level}`}>Tier {shown.tier}</strong>}
                  {/* What is odd about the place itself, told by pointing at each. */}
                  {(shown.state === "open" || shown.state === "beyond") && shown.mods.length > 0 && (
                    <span className="atlas-own">
                      {shown.mods.map((id) => <i key={id} className={modEffect(id).kind} title={`${modName(id)}: ${modEffect(id).blurb}`} />)}
                    </span>
                  )}
                </p>
                {/* The ground its map is made of: the hex it stands on, in its climate. */}
                <p className="atlas-line atlas-env muted">{underfoot(shown, shownSite)}, in <span className={`atlas-clime ${shown.clime}`}>{CLIME[shown.clime]}</span></p>
                {shown.state === "cleared" ? (
                  <p className="good">Cleared. The routes beyond it are open.</p>
                ) : (
                  <>
                    <div className={`atlas-slot-row ${begun ? "shut" : ""}`}>
                      {/* The place's one slot. A stone dragged or clicked from the pack beside it goes in; a click takes it out again. */}
                      <button
                        type="button"
                        data-stone-slot
                        className={`atlas-slot ${inSlot || (begun && shown.stone) ? "filled" : ""} ${needs && !inSlot && !begun ? "wanting" : ""}`}
                        aria-disabled={begun || !inSlot}
                        aria-label={begun ? "The slot is shut: the map is made" : inSlot ? `${charterName(inSlot)}: take it out again` : "An empty slot for a charter"}
                        onClick={() => !begun && setSlotted(null)}
                        onMouseEnter={() => setOver(begun ? (shown.stone ?? null) : inSlot)}
                        onMouseLeave={() => setOver(null)}
                        {...charterDrop}
                      >
                        {begun
                          ? shown.stone && <Icon name={CHARTER_ICON(shown.stone.length).name} color={CHARTER_ICON(shown.stone.length).color} size={40} />
                          : inSlot && <Icon name={CHARTER_ICON(inSlot.length).name} color={CHARTER_ICON(inSlot.length).color} size={40} />}
                      </button>
                      {begun ? (
                        <span className="muted">{shown.here?.length ? `${shown.here.join(", ")} ${shown.here.length === 1 ? "is" : "are"} there.` : "The crew has set out."}</span>
                      ) : (
                        <div className="atlas-pack">
                          {held.map(({ stone, qty }) => {
                            const key = charterKey(stone);
                            const icon = CHARTER_ICON(stone.length);
                            return (
                              <button
                                key={key}
                                type="button"
                                className={`atlas-pack-stone ${inSlot && charterKey(inSlot) === key ? "chosen" : ""}`}
                                aria-label={`${charterName(stone)}, ${qty} in your pack: put it into the slot`}
                                {...dragSource({ kind: "charter", key }, { onLift: () => setOver(null) })}
                                onClick={() => setSlotted(inSlot && charterKey(inSlot) === key ? null : stone)}
                                onMouseEnter={() => setOver(stone)}
                                onMouseLeave={() => setOver(null)}
                              >
                                <Icon name={icon.name} color={icon.color} size={30} />
                                <span className="atlas-pack-qty">{qty}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    {!begun && !inSlot && <p className="atlas-line muted">{!needs ? "No charter needed beside the Harbor." : held.length > 0 ? "Lay a charter in the slot to set out." : "It needs a charter, and you carry none. One can be drawn up at Charter & Trade in the Harbor."}</p>}
                    {!begun && shownBarred && <p className="atlas-line bad">{shownBarred}</p>}
                    {!begun && shownBarred && ferryTo(shown) && (
                      <p className="atlas-line muted">
                        Or a ferry takes up to {FERRY.heroes} heroes there for {FERRY.fare} gold a hero.{" "}
                        <button className="small" disabled={busy || mustering || (needs && !inSlot)} title={`While her hull is holed through, a ferry takes up to ${FERRY.heroes} heroes to islands up to ${FERRY.reach} landfalls out, for ${FERRY.fare} gold a hero, paid by whoever sets out. It does not take two players or more across open water nobody has cleared.`} onClick={() => void setOut(shown, true)}>Take the ferry</button>
                      </p>
                    )}
                    {!begun && !shownBarred && hullNote}
                    {voyageOn && <p className="atlas-line">A voyage is under way on the waters before it: setting out goes back to it. Join it or abandon it at its buoy.</p>}
                    {shown.state === "beyond" && !begun && !voyageOn && (
                      <p className="atlas-line">
                        {(inSlot ? modsOf({ mods: inSlot }).soundings : 0) > 0
                          ? "Waters lie on the way that nobody has cleared. The pilot's soundings on this charter may see the ship past them."
                          : "Waters lie on the way that nobody has cleared: setting out sails them first, and once through them the ship makes landfall here. Sail alone, and she goes straight past them."}
                      </p>
                    )}
                    {pay && (
                      <p className="atlas-line atlas-bounty" title={`${pay.gear >= 1 ? "With a piece of gear" : `And a ${Math.round(pay.gear * 100)}% chance of a piece of gear`}. Its spoils always hold a charter as good as the one that opened it (one in four times, a little better), and ${1 + (inSlot?.length ?? 0)} more ${inSlot?.length ? "chances" : "chance"} of another (about ${Math.round(Math.min(0.95, SPOIL_CHARTERS.chance + SPOIL_CHARTERS.perThing * (inSlot?.length ?? 0) + sum.stones) * 100)}% each). The more a charter says, the more charters its place gives back.`}>
                        Spoils <strong>{pay.xp} XP</strong> · <strong>{pay.gold[0]}–{pay.gold[1]} gold</strong> · <strong>1 to {2 + (inSlot?.length ?? 0)} charters</strong>
                      </p>
                    )}
                    {error && <p className="bad" role="alert">{error}</p>}
                    <p className="atlas-go">
                      <button className="primary" disabled={busy || (!begun && (mustering || !!shownBarred || (needs && !inSlot)))} title={!begun && mustering ? "A muster is on: answer it first" : undefined} onClick={() => void setOut(shown)}>{begun ? "Join them" : "Set out"}</button>
                      {begun && <button className="small danger" disabled={busy} title="Let this map go: the place stays here, and the crew starts it afresh next time" onClick={() => void abandon(shown, shown.name)}>Abandon it</button>}
                      {me.devTools && <button className="small" disabled={busy} onClick={() => void dev("clear", shown.id)}>Dev: clear it</button>}
                    </p>
                  </>
                )}
              </>
            )}
            {/* What the charter pointed at carries: beside the panel, while it is pointed at. */}
            {over && shown.kind !== "harbor" && (
              <aside className="atlas-stone-card panel">
                <strong>{charterName(over)}</strong>
                {over.length === 0 ? (
                  <p className="muted">Says nothing: it opens the place, and changes nothing about it.</p>
                ) : (
                  <ul>
                    {over.map((id) => {
                      const takes = begun || charterOn(shown, over).added.includes(id);
                      return (
                        <li key={id} className={`${modEffect(id).kind} ${takes ? "" : "spent"}`}>
                          <strong>{modName(id)}</strong> <span className="muted">· {modSide(id)}{takes ? "" : " · will not take here"}</span>
                          <br />
                          <span className="small-note">{modEffect(id).blurb}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </aside>
            )}
          </section>
        </div>
      )}

    </div>
  );
}
