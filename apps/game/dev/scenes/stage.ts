// A scene on the game's own renderer: the board drawn, its updates played out by the game's own playback
// (zone/playOut.tsx), on the page's hand-run clock (pageClock.ts). What the fight view (ZoneView.tsx) has besides,
// its panels and what the player points at, is not here.

import * as THREE from "three";
import { shownOf, tileAt, type Shown, type ZoneEvent } from "@heylets/world";
import { CONDITION_INFO } from "../../../../packages/world/src/zone/conditiontext";
import { VIEWER } from "../../../../packages/world/src/test/replay";
import { devTools } from "../../src/client/devTools";
import { ConditionLooks } from "../../src/client/render/fx/lookFx";
import { MovePlayer } from "../../src/client/render/fx/movePlayer";
import { ParticleFx } from "../../src/client/render/fx/particles";
import type { BackdropKind } from "../../src/client/render/backdrop";
import { SpellFx } from "../../src/client/render/SpellFx";
import { TacticsLayer } from "../../src/client/render/TacticsLayer";
import { WorldRenderer, tileTop } from "../../src/client/render/WorldRenderer";
import { hexToWorld } from "../../src/client/render/places/placing";
import { asides } from "../../src/client/zone/playback";
import { keepLasting } from "../../src/client/zone/lasting";
import { playNextIn, type PlayCtx } from "../../src/client/zone/playOut";
import { looksOf, sceneOf } from "../../src/client/zone/scene";
import { clock } from "./pageClock";
import { makeQueued } from "./queued";
import { stage, type Scene } from "./board";

const ref = <T,>(current: T) => ({ current });
const nobody = () => {};

/** What this reaches into the renderer for: whether to draw a frame it works through, and where the camera stands off to. */
interface Inside {
  renderer: THREE.WebGLRenderer;
  camDist: number;
  userDist: number;
}

/** Where the time goes, for a scene that is slow to take: real ms spent in each part, and frames gone through and drawn. */
export const spent = { doing: "loading", frames: 0, drawn: 0, drawMs: 0, frameMs: 0, readyMs: 0 };

export interface Stage {
  view: WorldRenderer;
  /** On by one frame. `draw`: put it on the canvas too, which is most of what a frame costs. */
  step(draw: boolean): Promise<void>;
  /** Play the scene's updates out from here. */
  play(): void;
  over(): boolean;
  /** Everything put back as it was before any of it. */
  again(): Promise<void>;
  /** Each event as it was shown, and when, in ms from the start of play. */
  told: { at: number; ev: ZoneEvent }[];
}

/** Set a scene up and bring it to where it can be played: the place built, unveiled, and everyone standing still. */
export async function setUp(scene: Scene, mount: HTMLElement): Promise<Stage> {
  // Always noon, and fair.
  devTools.set(true);
  Object.assign(globalThis, { __gqTime: 0.45, __gqWeather: 0 });
  const { start, updates } = stage(scene);
  const first = makeQueued({ before: start, after: start, events: [] }).next;
  clock.seed(1);

  const view = new WorldRenderer(mount, { onHexClick: nobody, onHover: nobody });
  const inside = view as unknown as Inside;
  const layer = new TacticsLayer(view);
  const spells = new SpellFx(view);
  const particles = new ParticleFx(view);
  const movers = new MovePlayer(view, spells, particles);
  const looks = new ConditionLooks(view, spells, particles, (kind) => CONDITION_INFO[kind as keyof typeof CONDITION_INFO]?.color ?? "#ffffff");

  let drawing = true;
  const { render } = inside.renderer;
  inside.renderer.render = function (...args) {
    if (drawing) render.apply(this, args);
  };

  let picture = shownOf(first);
  let spot: string | null = null;
  let began = 0;
  const told: Stage["told"] = [];
  const deliver = movers.deliver.bind(movers);
  movers.deliver = (ev) => {
    told.push({ at: Math.max(1, clock.now() - began), ev });
    deliver(ev);
  };
  const shownNow = ref<Shown | null>(picture);
  const names = ref(new Map(first.units.map((u) => [u.id, u.name])));
  const backlog = ref([...updates]);
  const settled = ref<Shown | null>(picture);
  const replaying = ref(false);

  const chained = new Map<string, string>();
  const lasting = () => keepLasting({ fxs: spells, view, shownNow, point: (p) => ctx.point(p), chained });
  const draw = () => {
    // The rules' own state is the latest update handed out: a map's tiles, which the picture has no say in but for its doors.
    const state = updates[updates.length - backlog.current.length - 1]?.next ?? first;
    const drawn = sceneOf(picture, { code: first.code, map: state.map, options: state.options, backdrop: state.scene?.backdrop as BackdropKind | undefined, you: VIEWER, fighting: !!state.encounter, reach: new Map(), spot });
    view.setState(drawn.world);
    layer.setMap(drawn.world.map);
    layer.setSurfaces(drawn.surfaces);
    layer.setWeather(drawn.weather);
    layer.setCharts(drawn.charts);
    looks.sync(looksOf(picture.encounter ? picture : null));
    view.setCombat(!!picture.encounter, first.code);
    lasting();
  };

  const ctx = {
    renderer: ref(view), layer: ref(layer), spells: ref(spells), looks: ref(looks),
    movers: ref(movers),
    voyageNow: ref(null), shownNow, names, asides: ref(asides()), playing: ref(null), handOvers: ref(new Set()), settled, replaying, backlog,
    owed: ref(new Set()), unwalked: ref(new Set()), lootingNow: ref(null),
    point: (p: { q: number; r: number }, lift = 0) => {
      const { x, z } = hexToWorld(p);
      return new THREE.Vector3(x, tileTop(tileAt(first.map, p)) + lift, z + (lift > 0 ? 0.25 : 0));
    },
    logAdd: nobody, announce: nobody, ringOut: nobody, refresh: async () => {},
    setPicture: (v: Shown) => {
      shownNow.current = picture = v;
      draw();
    },
    setSpot: (v: string | null) => {
      spot = v;
      draw();
    },
    setWatching: nobody, setRoll: nobody, setNote: nobody, setClearedAsk: nobody, setChartAsk: nobody, setLooting: nobody,
  } as unknown as PlayCtx;

  draw();
  setInterval(lasting, 700);
  // The camera keeps to the scene's own hex: a picture of what it is about, not of whoever acts.
  view.setStill(true);
  // And whoever is played looks where the scene has them look, not at the mouse.
  view.setGazeHeld(true);
  const stand = () => {
    view.lookAt(scene.look);
    inside.camDist = inside.userDist = scene.far ?? 12;
  };

  const step = async (on: boolean) => {
    drawing = on;
    const from = clock.real.now();
    if (on) console.debug(`${JSON.stringify(spent)}, at ${Math.round(clock.now())} ms, drawing`);
    await clock.step();
    spent.frames++;
    spent.drawn += Number(on);
    // (Asked for a pixel, it has to have finished drawing: what a frame costs is then known.)
    if (on) inside.renderer.getContext().readPixels(0, 0, 1, 1, 6408, 5121, new Uint8Array(4));
    spent[on ? "drawMs" : "frameMs"] += Math.round(clock.real.now() - from);
    drawing = true;
  };
  // (Loading is real work, off this thread and on it: it is given real time between frames.)
  const patience = clock.real.now() + 90_000;
  for (let still = 0; still < 60; ) {
    // (Worked through without being drawn, all but the last, which has the shaders made before play begins.)
    await step(still === 59);
    await new Promise((go) => clock.real.timeout(go as () => void, 0));
    // (A place being shown for the first time has a view of its own to open on.)
    if (still < 40) stand();
    if (view.revealed) still++;
    else if (clock.real.now() > patience) throw new Error("The place was never ready to be shown.");
  }
  clock.seed(2);
  Object.assign(spent, { doing: "playing", readyMs: Math.round(clock.real.now()) });
  return {
    view,
    step,
    play() {
      began = clock.now();
      playNextIn(ctx);
    },
    over: () => !replaying.current && backlog.current.length === 0,
    async again() {
      // (Nobody there for a moment, so that whoever has fallen or gone is made anew, and nobody is seen to walk back.)
      ctx.asides.current.drop();
      const all = shownOf(structuredClone(first));
      picture = shownNow.current = { ...all, units: [] };
      draw();
      for (let n = 0; n < 5; n++) await step(false);
      told.length = 0;
      chained.clear();
      backlog.current = [...updates];
      settled.current = picture = shownNow.current = all;
      replaying.current = false;
      draw();
      for (let n = 0; n < 20; n++) await step(false);
    },
    told,
  };
}
