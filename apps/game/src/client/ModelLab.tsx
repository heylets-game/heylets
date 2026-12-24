// The model lab: a dev-only viewer for looking closely at any model in the game, one at a time: furniture and fittings
// (render/props.ts), the places of a map (render/places), the ships and boats, what stands on a zone's hexes
// (render/zoneScenery.ts), the Harbor's dressing, every figure standing still, and every piece of gear. Opened by
// `pnpm look models`, or at one of them with `pnpm look models:bookcase`. (To see a figure move, `pnpm look ogre`.)
//
// Each can be turned, seen as wires or by night, and marked, the marks copied out as a list. It can also be shown beside
// itself as it would be without something the renderer does (COMPARISONS), the two turning together.
//
// Everything is listed from the game's own tables, so a new model is here as soon as it is in the game.

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { HexPos } from "@heylets/core";
import { ENEMIES, HARBOR_DECOR, HERO_CLASSES, SHIPS, generateHarbor, tileAt, type Poi, type PoiKind, type Tile, type WorldMap } from "@heylets/world";
import { apart, nearFor } from "./render/apart";
import { buildCaveDressing } from "./render/caveDressing";
import { restingLid } from "./render/caveProps";
import { makeFigure } from "./render/figures";
import { LOW_POLY, buildLowPoly } from "./render/gearModels";
import { LOOKS } from "./render/looks";
import { makeModelShip } from "./render/modelShip";
import { PLACE_MODELS } from "./render/places";
import { placeKit } from "./render/places/kit";
import { UP, hexToWorld, placeOf, yawOf } from "./render/places/placing";
import { PROP_MODELS, propModel } from "./render/props";
import { rowboatModel } from "./render/rowboat";
import { shipModel } from "./render/ship";
import { buildTownDressing } from "./render/townDressing";
import { lookFor } from "./render/sprites";
import { tileTop } from "./render/WorldRenderer";
import { SCENERY_KINDS, ZoneScenery } from "./render/zoneScenery";

interface Entry {
  id: string;
  name: string;
  /** What it is listed under. */
  under: string;
  build(): THREE.Object3D;
  /** Entries with the same one are looked at in the same model, which is then built once. */
  shares?: string;
  /** What to look at in it, where that is not the whole of it. */
  at?: { x: number; y: number; z: number; reach: number };
}

/** Something the renderer does to every model, that one can be seen without beside how it is. */
interface Comparison {
  id: string;
  name: string;
  /** Run `build` with it left out. */
  without<T>(build: () => T): T;
  /** The camera's near plane without it, `dist` from what it looks at; left out, the same as with it. */
  near?(dist: number): number;
}
const COMPARISONS: Comparison[] = [
  {
    id: "apart",
    name: "Without the flicker fix",
    without(build) {
      const was = apart.on;
      apart.on = false;
      try {
        return build();
      } finally {
        apart.on = was;
      }
    },
    near: () => 0.1,
  },
];

const spoken = (id: string) => id.replace(/_/g, " ");

// ---------- what there is to look at ----------

const harbor: { map?: WorldMap } = {};
const harborMap = () => (harbor.map ??= generateHarbor());

/** A place's model, as the renderer builds it (WorldRenderer.poiModel). */
function placeModel(poi: Poi, map?: WorldMap): THREE.Group {
  const g = new THREE.Group();
  const height = (p: HexPos) => (map ? tileTop(tileAt(map, p)) : 0);
  const inModel = (of: Poi, x: number, z: number) => {
    const { scale, back, turn = 0 } = placeOf(of);
    const yaw = yawOf((of.facing ?? 0) + turn);
    const at = hexToWorld(of.pos);
    const behind = new THREE.Vector3(0, 0, -back).applyAxisAngle(UP, yaw);
    const p = new THREE.Vector3(x - at.x - behind.x, 0, z - at.z - behind.z).applyAxisAngle(UP, -yaw).divideScalar(scale);
    return new THREE.Vector2(p.x, p.z);
  };
  const kit = placeKit(g, {
    sceneKind: undefined,
    mapCode: map ? "harbor" : "lab",
    map,
    lidNow: restingLid,
    inModel,
    townLidAt: 0,
    townLidThrown: -1.9,
    groundAt: (of, pos) => {
      const w = hexToWorld(pos);
      const flat = inModel(of, w.x, w.z);
      return new THREE.Vector3(flat.x, (height(pos) - height(of.pos)) / placeOf(of).scale, flat.y);
    },
    live: [],
  });
  PLACE_MODELS.get(poi.kind)!(poi, kit);
  return g;
}

/** What a place looks like at more than one time of its life: each is shown. */
const STAGES: Partial<Record<PoiKind, Partial<Poi>[]>> = {
  plot: [{ tier: 1 }, { tier: 2 }, { tier: 3 }, { tier: 4 }],
  site: [{ fill: 0.2 }, { fill: 0.9 }],
  cache: [{ loot: "chest" }, { loot: "vault" }, { loot: "hoard" }, { loot: "chest", cleared: true }],
  crate: [{ hp: 3, maxHp: 3 }],
  gate: [{ into: { q: 1, r: 0 } }, { into: { q: 1, r: 0 }, cleared: true }],
};

function placeEntries(): Entry[] {
  const map = harborMap();
  // (A landing is drawn with the zone's scenery, and its place is empty.)
  return [...PLACE_MODELS.keys()].filter((kind) => kind !== "landing").flatMap((kind) => {
    const own = map.pois.find((p) => p.kind === kind);
    const base: Poi = own ?? { id: `lab:${kind}`, kind, pos: { q: 0, r: 0 }, hidden: false, cleared: false, usedBy: [], enemies: [] };
    const stages = STAGES[kind] ?? [{}];
    return stages.map((stage, i) => ({
      id: `place:${kind}${i > 0 ? `:${i + 1}` : ""}`,
      name: stages.length > 1 ? `${spoken(kind)} ${i + 1}` : spoken(kind),
      under: "Buildings and places",
      build: () => placeModel({ ...base, ...stage }, own ? map : undefined),
    }));
  });
}

/** What is built in runs, hex to hex, and so has to be looked at with its like beside it. */
const RUNS = new Set(["wall", "wall_torch", "wall_broken", "palisade", "ribs", "bookshelf", "rug", "pillar", "basalt", "stairs"]);
/** What is built another way under a roof. */
const ROOFED = new Set(["wall", "wall_torch", "arch", "bookshelf", "pillar", "rug", "stalagmite"]);

/** A piece of a zone's scenery on a patch of ground of its own. */
function sceneryModel(kind: string, roofed: boolean): THREE.Group {
  const biome = roofed ? "paved" : "plains";
  const tiles: Tile[] = [];
  for (let q = -2; q <= 2; q++) for (let r = -2; r <= 2; r++) if (Math.abs(q + r) <= 2) tiles.push({ q, r, biome, h: 0.3, elev: 0, ...(r === 0 && Math.abs(q) <= (RUNS.has(kind) ? 1 : 0) ? { prop: kind } : {}) });
  const g = new THREE.Group();
  g.add(new ZoneScenery(tiles, (t) => ({ ...hexToWorld(t), y: 0 }), { roofed }).group);
  const turf = new THREE.MeshLambertMaterial({ color: roofed ? "#6d6a72" : "#6f8f4e" });
  for (const t of tiles) {
    const hex = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 0.98, 0.2, 6), turf);
    const at = hexToWorld(t);
    hex.position.set(at.x, -0.1, at.z);
    g.add(hex);
  }
  return g;
}

/** Moss and stones on a cave's floor. */
function caveModel(): THREE.Object3D {
  const tiles: Tile[] = [];
  for (let q = -3; q <= 3; q++) for (let r = -3; r <= 3; r++) if (Math.abs(q + r) <= 3) tiles.push({ q, r, biome: Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) === 3 ? "rock" : "cave", h: 0.3, elev: 0 });
  return buildCaveDressing(tiles, (t) => ({ ...hexToWorld(t), y: 0 }), hexToWorld, () => false);
}

function townEntries(): Entry[] {
  const seen = new Set<string>();
  const top = (p: HexPos) => ({ ...hexToWorld(p), y: tileTop(tileAt(harborMap(), p)) });
  return HARBOR_DECOR.filter((d) => !seen.has(d.kind) && seen.add(d.kind)).map((d) => ({
    id: `town:${d.kind}`,
    name: spoken(d.kind),
    under: "Around the Harbor",
    shares: "town",
    build: () => buildTownDressing(harborMap(), top).group,
    at: { ...top(d.at), reach: 1.9 },
  }));
}

const HEROES: readonly string[] = HERO_CLASSES.map((c) => c.id);
const FIGURES = [...new Set([...HEROES, ...Object.keys(ENEMIES), ...Object.keys(LOOKS)])].map((kind) => ({ kind, under: HEROES.includes(kind) ? "Heroes" : kind in ENEMIES ? "Enemies" : "Townsfolk" }));
function standing(kind: string): THREE.Object3D {
  const figure = makeFigure(kind, lookFor(kind));
  figure.setSize(1.5);
  figure.update({ time: 0, stride: 0, walking: false, lean: 0, lying: false });
  return figure.root;
}

export const ENTRIES: Entry[] = [
  ...placeEntries(),
  ...townEntries(),
  ...PROP_MODELS.map((id) => ({ id: `prop:${id}`, name: spoken(id), under: "Furniture and fittings", build: () => propModel(id) })),
  ...SHIPS.map((s) => ({ id: `ship:${s.id}`, name: s.name, under: "Ships and boats", build: () => shipModel(s, { sails: "set" }).group})),
  { id: "ship:rowboat", name: "Rowboat", under: "Ships and boats", build: () => rowboatModel().group },
  { id: "ship:model", name: "Model ship", under: "Ships and boats", build: () => makeModelShip() },
  ...SCENERY_KINDS.flatMap((kind) => [false, ...(ROOFED.has(kind) ? [true] : [])].map((roofed) => ({
    id: `scenery:${kind}${roofed ? ":hall" : ""}`,
    name: `${spoken(kind)}${roofed ? " (in a hall)" : ""}`,
    under: "On a zone's map",
    build: () => sceneryModel(kind, roofed),
  }))),
  ...FIGURES.map(({ kind, under }) => ({ id: `figure:${kind}`, name: spoken(kind), under, build: () => standing(kind) })),
  ...Object.keys(LOW_POLY).map((icon) => ({ id: `gear:${icon}`, name: spoken(icon.replace(/-/g, " ")), under: "Gear and items", build: () => buildLowPoly(icon, "#d9b45a")!.model })),
  { id: "cave:moss", name: "Cave moss", under: "On a zone's map", build: caveModel },
];

// ---------- showing them ----------

const keyOf = (e: Entry) => e.shares ?? e.id;
/**
 * An entry built without what `c` does. A shape several models share may be changed where it lies (standProud), so this
 * one is given shapes of its own; and the places, which share the most, are all built this way first of all (`plains`).
 */
function builtWithout(e: Entry, c: Comparison): THREE.Object3D {
  const g = c.without(() => e.build());
  g.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry = o.geometry.clone(); });
  return g;
}
const plains = new Map<string, THREE.Object3D>();
/** An entry as the game draws it; and, to compare, as it is without what `c` does. */
export function shownAs(e: Entry, c?: Comparison): { now: THREE.Object3D; without?: THREE.Object3D } {
  if (plains.size === 0) for (const p of ENTRIES) if (p.id.startsWith("place:")) for (const by of COMPARISONS) try { plains.set(`${by.id} ${p.id}`, builtWithout(p, by)); } catch { /* it is told of when it is looked at */ }
  return { ...(c ? { without: plains.get(`${c.id} ${e.id}`) ?? builtWithout(e, c) } : {}), now: e.build() };
}

/** What a model is made of. */
function madeOf(o: THREE.Object3D): { meshes: number; triangles: number; size: THREE.Vector3 } {
  let [meshes, triangles] = [0, 0];
  o.traverse((m) => {
    if (!(m instanceof THREE.Mesh)) return;
    const g = m.geometry as THREE.BufferGeometry;
    meshes++;
    triangles += ((g.index ?? g.getAttribute("position"))?.count ?? 0) / 3 * (m instanceof THREE.InstancedMesh ? m.count : 1);
  });
  return { meshes, triangles: Math.round(triangles), size: new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3()) };
}

/** A number that is another for a model of any other shape: whether what is compared changed anything in it. */
function shapeOf(o: THREE.Object3D): number {
  let sum = 0;
  o.traverse((m) => {
    const p = m instanceof THREE.Mesh ? (m.geometry as THREE.BufferGeometry).getAttribute("position") : undefined;
    for (let i = 0; p && i < p.count; i++) sum += Math.abs(p.getX(i)) + Math.abs(p.getY(i)) + Math.abs(p.getZ(i));
  });
  return sum;
}

const MARKS = "gq:lab:models:marked";
const readMarks = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(MARKS) ?? "[]") as string[];
  } catch {
    return [];
  }
};

export default function ModelLab({ start }: { start?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [n, setN] = useState(() => Math.max(0, start ? ENTRIES.findIndex((e) => e.id === start || e.id.split(":").slice(1).join(":") === start) : 0));
  const [marks, setMarks] = useState(readMarks);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [same, setSame] = useState(false);
  const [against, setAgainst] = useState<Comparison | null>(null);
  const [wires, setWires] = useState(false);
  const [night, setNight] = useState(false);
  const [made, setMade] = useState<ReturnType<typeof madeOf> | null>(null);
  const [asked, setAsked] = useState("");
  const e = ENTRIES[n];
  /** How it is looked at: turned, tipped, how far off (1: just fits), and moved aside. */
  const look = useRef({ turn: 0.6, tip: 0.5, far: 1, aside: new THREE.Vector3(), turning: true });
  const stage = useRef<{ shown: THREE.Object3D[]; against: Comparison | null; key: string; middle: THREE.Vector3; reach: number; scenes: [THREE.Scene, THREE.Scene]; light(night: boolean): void } | null>(null);

  const go = (by: number) => setN((was) => (was + by + ENTRIES.length) % ENTRIES.length);
  const mark = (id: string) => setMarks((was) => (was.includes(id) ? was.filter((m) => m !== id) : [...was, id]));
  useEffect(() => localStorage.setItem(MARKS, JSON.stringify(marks)), [marks]);

  useEffect(() => {
    const el = canvas.current!;
    const renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true });
    const lights: ((night: boolean) => void)[] = [];
    const scene = () => {
      const s = new THREE.Scene();
      const sky = new THREE.HemisphereLight("#fff6e6", "#5a5a78", 1.9);
      const sun = new THREE.DirectionalLight("#fff1d8", 2);
      sun.position.set(3, 6, 4);
      s.add(sky, sun);
      lights.push((dark) => {
        s.background = new THREE.Color(dark ? "#10141f" : "#39455a");
        sky.intensity = dark ? 0.45 : 1.9;
        sun.intensity = dark ? 0.35 : 2;
        sun.color.set(dark ? "#9db8ff" : "#fff1d8");
      });
      return s;
    };
    stage.current = { shown: [], against: null, key: "", middle: new THREE.Vector3(), reach: 1, scenes: [scene(), scene()], light: (dark) => lights.forEach((set) => set(dark)) };
    // (The game's own view, near enough: a long lens, and as far as it draws outdoors.)
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 1600);
    let last = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const s = stage.current!;
      const l = look.current;
      if (l.turning) l.turn += Math.min(0.1, (now - last) / 1000) * 0.25;
      last = now;
      const [w, h] = [el.clientWidth, el.clientHeight];
      const size = renderer.getSize(new THREE.Vector2());
      if (size.x !== w || size.y !== h) {
        renderer.setPixelRatio(Math.min(2, devicePixelRatio));
        renderer.setSize(w, h, false);
      }
      // (Compared, what it is now is on the right.)
      const sides = s.against ? 2 : 1;
      camera.aspect = w / sides / h;
      const dist = (s.reach * l.far * 1.15) / Math.sin((15 * Math.PI) / 180) / Math.min(1, camera.aspect);
      const eye = new THREE.Vector3(Math.sin(l.turn) * Math.cos(l.tip), Math.sin(l.tip), Math.cos(l.turn) * Math.cos(l.tip)).multiplyScalar(dist);
      const to = s.middle.clone().add(l.aside);
      camera.position.copy(to).add(eye);
      camera.lookAt(to);
      renderer.setScissorTest(true);
      for (let side = 0; side < sides; side++) {
        const now = side === sides - 1;
        camera.near = (now ? undefined : s.against?.near?.(dist)) ?? nearFor(dist);
        camera.updateProjectionMatrix();
        renderer.setViewport((side * w) / sides, 0, w / sides, h);
        renderer.setScissor((side * w) / sides, 0, w / sides, h);
        renderer.render(s.scenes[now ? 0 : 1], camera);
      }
    };
    raf = requestAnimationFrame(frame);
    const wheel = (ev: WheelEvent) => {
      ev.preventDefault();
      look.current.far = Math.min(12, Math.max(0.08, look.current.far * Math.exp(ev.deltaY * 0.001)));
    };
    const move = (ev: PointerEvent) => {
      if (!ev.buttons) return;
      const l = look.current;
      if (ev.buttons === 1 && !ev.shiftKey) {
        l.turning = false;
        l.turn -= ev.movementX * 0.006;
        l.tip = Math.min(1.5, Math.max(-0.4, l.tip + ev.movementY * 0.006));
      } else {
        const by = (stage.current!.reach * l.far * 3) / el.clientHeight;
        l.aside.addScaledVector(new THREE.Vector3(Math.cos(l.turn), 0, -Math.sin(l.turn)), -ev.movementX * by).addScaledVector(UP, ev.movementY * by);
      }
    };
    const down = (ev: PointerEvent) => el.setPointerCapture(ev.pointerId);
    const quiet = (ev: Event) => ev.preventDefault();
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerdown", down);
    el.addEventListener("contextmenu", quiet);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("contextmenu", quiet);
      renderer.dispose();
      stage.current = null;
    };
  }, []);

  useEffect(() => {
    const s = stage.current!;
    setError(null);
    const key = `${against?.id ?? ""} ${keyOf(e)}`;
    if (s.key !== key) {
      s.shown.forEach((o, i) => s.scenes[i].remove(o));
      s.shown = [];
      s.against = against;
      s.key = key;
      try {
        const { now, without } = shownAs(e, against ?? undefined);
        s.shown = without ? [now, without] : [now];
        s.shown.forEach((o, i) => s.scenes[i].add(o));
        setSame(!!without && Math.abs(shapeOf(now) - shapeOf(without)) < 1e-6);
        setMade(madeOf(now));
      } catch (err) {
        s.key = "";
        setMade(null);
        setError(String(err));
      }
    }
    if (e.at) {
      s.middle.set(e.at.x, e.at.y + e.at.reach * 0.35, e.at.z);
      s.reach = e.at.reach;
    } else if (s.shown.length > 0) {
      const round = new THREE.Box3().setFromObject(s.shown[0]).getBoundingSphere(new THREE.Sphere());
      s.middle.copy(round.center);
      s.reach = Math.max(0.1, round.radius);
    }
    look.current.far = 1;
    look.current.aside.set(0, 0, 0);
    document.getElementById(`model-${e.id}`)?.scrollIntoView({ block: "nearest" });
  }, [e, against]);

  useEffect(() => stage.current!.light(night), [night]);
  // (Again for each model: its materials are its own, and one shared with another is put right as that is shown.)
  useEffect(() => {
    for (const o of stage.current!.shown) o.traverse((m) => {
      if (m instanceof THREE.Mesh) for (const of of [m.material].flat()) if ("wireframe" in of) of.wireframe = wires;
    });
  }, [wires, e, against]);

  useEffect(() => {
    if (!playing) return;
    look.current.turning = true;
    const t = setTimeout(() => go(1), 5000);
    return () => clearTimeout(t);
  }, [playing, n]);

  useEffect(() => {
    const press = (ev: KeyboardEvent) => {
      if (ev.target instanceof HTMLInputElement) return;
      if (ev.key === "ArrowRight" || ev.key === "ArrowDown") go(1);
      else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") go(-1);
      else if (ev.key === "m") mark(e.id);
      else if (ev.key === " ") look.current.turning = !look.current.turning;
      else return;
      ev.preventDefault();
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [e]);

  const listed = useMemo(() => {
    const want = asked.trim().toLowerCase();
    const by = new Map<string, Entry[]>();
    for (const x of ENTRIES) if (!want || `${x.name} ${x.id}`.toLowerCase().includes(want)) by.set(x.under, [...(by.get(x.under) ?? []), x]);
    return [...by];
  }, [asked]);

  const button: React.CSSProperties = { padding: "4px 10px", borderRadius: 4, border: "1px solid #5a6072", background: "#1c2030", color: "#e6e9f2", cursor: "pointer", font: "inherit" };
  const tag: React.CSSProperties = { position: "absolute", top: 12, padding: "3px 10px", borderRadius: 4, background: "rgba(14,16,26,0.8)", pointerEvents: "none" };
  return (
    <div style={{ position: "fixed", inset: 0, display: "grid", gridTemplateColumns: "240px 1fr", background: "#0d0f18", color: "#e6e9f2", font: "13px/1.4 system-ui, sans-serif" }}>
      <div style={{ overflowY: "auto", padding: 10 }}>
        <input value={asked} onChange={(ev) => setAsked(ev.target.value)} placeholder={`Find one of ${ENTRIES.length}`} aria-label="Find a model" style={{ width: "100%", boxSizing: "border-box", padding: "5px 8px", font: "inherit" }} />
        {listed.map(([under, all]) => (
          <div key={under}>
            <div style={{ margin: "12px 0 4px", opacity: 0.7 }}>{under} ({all.length})</div>
            {all.map((x) => (
              <button key={x.id} id={`model-${x.id}`} type="button" onClick={() => setN(ENTRIES.indexOf(x))} style={{ display: "block", width: "100%", textAlign: "left", padding: "2px 8px", border: 0, borderRadius: 3, cursor: "pointer", font: "inherit", background: x === e ? "#e9c46a" : "transparent", color: x === e ? "#1c2030" : marks.includes(x.id) ? "#ff8a7a" : "#e6e9f2" }}>
                {marks.includes(x.id) ? "⚑ " : ""}{x.name}
              </button>
            ))}
          </div>
        ))}
      </div>
      <div style={{ position: "relative", minWidth: 0 }}>
        <canvas ref={canvas} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", touchAction: "none" }} />
        {against && (
          <>
            <div style={{ position: "absolute", left: "50%", top: 0, bottom: 0, width: 2, background: "#0d0f18", pointerEvents: "none" }} />
            <div style={{ ...tag, left: 12 }}>{against.name}</div>
            <div style={{ ...tag, right: 12 }}>Now</div>
          </>
        )}
        <div style={{ position: "absolute", left: 12, right: 12, bottom: 12, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: 10, borderRadius: 8, background: "rgba(14,16,26,0.85)" }}>
          <strong style={{ textTransform: "capitalize" }}>{e.name}</strong>
          <span style={{ opacity: 0.7 }}>{n + 1} of {ENTRIES.length}</span>
          <button type="button" style={button} onClick={() => go(-1)}>Back</button>
          <button type="button" style={button} onClick={() => go(1)}>Next</button>
          <button type="button" style={button} onClick={() => setPlaying(!playing)}>{playing ? "Stop" : "Play through all"}</button>
          <button type="button" style={button} onClick={() => mark(e.id)}>{marks.includes(e.id) ? "Unmark" : "Mark"}</button>
          {marks.length > 0 && <button type="button" style={button} onClick={() => void navigator.clipboard.writeText(marks.join("\n"))}>Copy {marks.length} marked</button>}
          {marks.length > 0 && <button type="button" style={button} onClick={() => setMarks([])}>Clear marks</button>}
          <button type="button" style={button} aria-pressed={wires} onClick={() => setWires(!wires)}>{wires ? "Solid" : "Wires"}</button>
          <button type="button" style={button} aria-pressed={night} onClick={() => setNight(!night)}>{night ? "Day" : "Night"}</button>
          <select aria-label="Compare with" value={against?.id ?? ""} onChange={(ev) => setAgainst(COMPARISONS.find((c) => c.id === ev.target.value) ?? null)} style={button}>
            <option value="">No comparison</option>
            {COMPARISONS.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {made && <span style={{ opacity: 0.7 }}>{made.triangles.toLocaleString()} triangles in {made.meshes} {made.meshes === 1 ? "mesh" : "meshes"}, {made.size.toArray().map((v) => v.toFixed(2)).join(" × ")}</span>}
          {same && <span style={{ color: "#e9c46a" }}>Its shape is the same on both sides.</span>}
          {error && <span role="alert" style={{ color: "#ff8a7a" }}>It could not be built: {error}</span>}
          <span style={{ opacity: 0.6, flexBasis: "100%" }}>Drag turns it, shift-drag moves it, the wheel zooms. Arrow keys step, space stops the turning, M marks it.</span>
        </div>
      </div>
    </div>
  );
}
