// A voyage on screen: what the map view adds when its map is a ship at sea
// (packages/world/src/voyage).
//
//   the sea     VoyageLayer draws the drift field every frame: each thing
//               where the rules say it is at this moment (drift.ts), bobbing
//               on the water, sliding astern. The server sends no positions;
//               both ends work them out from the sea's seed and the time.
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
import * as THREE from "three";
import { hexDistance, type HexPos } from "@heylets/core";
import { ENEMIES, LEAKS, holdWood, SEA_THINGS, DECK_MARGIN, DECK_RISE, QUARTERDECK, onDeck, onQuarterdeck, HAUL_XP, SHIPS, DRIFT_PACE, LANES, STATIONS, driftField, framePage, hullOf, hullStrikes, lanesOver, leeway, LANE, LANE_MS, TROUBLE_N, troublePlan, troubleSeed, groupKinds, seaOf, shipFrame, stationsOn, type Drifting, type SeaThingId, type Station, type Unit, type VoyageOptions, type VoyageState, type ZoneEvent, type ZoneView } from "@heylets/world";
import type { ZoneSend } from "../useZone";
import { api } from "../api";
import { useZoneDev } from "./zoneDev";

/** Go on from a beaten passage to the place past it: the atlas, opened with that place picked (AtlasView's FOCUS_KEY). */
function sailOn(node: string) {
  try {
    sessionStorage.setItem("gq.atlas.at", node);
  } catch {
    // Storage is off: the atlas opens on the Harbor.
  }
  location.hash = "atlas";
}
import { buildLowPoly } from "../render/gearModels";
import { ReadyChip, VOYAGE_GLYPHS, VoyageBar, toneOf, type VoyageStation } from "../ui/VoyageBar";
import { HelmWheel } from "../ui/HelmWheel";
import { enemySize, tileTop, type WorldRenderer } from "../render/WorldRenderer";
import { makeFigure, type Figure } from "../render/figures";
import { lookFor } from "../render/sprites";
import { buildShip, hullSpec, sway, type ShipBuild } from "../render/shipHull";
import { BoatWake } from "../render/wake";
import { BOAT_PAINT, beam } from "../render/rowboat";
import { BowWave } from "../render/bowWave";
import { AimArc } from "../render/aimArc";
import { HoldStage, warmHold } from "../render/holdStage";
import { GunSmoke } from "../render/gunSmoke";
import { fireLight, fireball } from "../render/fireball";
import { Recoils, type RecoilRig, type RecoilSpec } from "../render/recoil";
import { WIND_DIR } from "../render/wind";
import { audio } from "../audio/engine";
import { TOUCH_QUERY, useMedia } from "../useMedia";
import { hexToWorld } from "../render/places/placing";
import { sounds } from "../audio/gameSounds";
import { PaintedTexture, penFor } from "../render/paintedTexture";

const SQRT3 = Math.sqrt(3);
const SEA_TOP = tileTop({ q: 0, r: 0, biome: "water", h: 0 });
const DECK_TOP = tileTop({ q: 0, r: 0, biome: "dock", h: DECK_RISE });
/** How high whatever stands on a hex of her deck stands: her raised deck aft is a step up. */
const deckTop = (v: VoyageOptions, at: HexPos) => (onQuarterdeck(v, at) ? tileTop({ q: 0, r: 0, biome: "dock", h: DECK_RISE + QUARTERDECK.rise }) : DECK_TOP);
/** How fast she seems to go, in world units a second: as fast as the sea runs astern past her (drift.ts), a hex's step being √3. */
const WAY = DRIFT_PACE * SQRT3;
/** How fast a harpoon flies, world units a second: how long after the gun's clack its splash is heard. */
const HARPOON_SPEED = 18;
/** How often her wake is laid, in seconds. */
const WAKE_EVERY = 0.09;
/** A sail between the camera and a figure on deck is faded to this, and how fast it fades (a share a second). */
const SAIL_SEE_THROUGH = 0.22;
const SAIL_FADE_RATE = 5;
/**
 * How near the camera comes to her nearest mast before her rig (masts, spars, rigging) and all her canvas begin to
 * fade, and how near before they are as faded as they go: close in, they stand between the camera and the deck.
 */
const RIG_FADE_FROM = 17;
const RIG_FADE_TO = 10;
/** How see-through her rig goes, close in. */
const RIG_SEE_THROUGH = 0.2;
/** A mounted harpoon gun: how large the hand weapon's model is built for the deck, and the colour of its trim. */
const GUN_SCALE = 0.07;
const GUN_TRIM = "#c9a24a";
/** How high a harpoon gun's swivel sits on its post, and how far round from straight out over the rail it turns. */
const SWIVEL_Y = 0.56;
const SWIVEL_MAX = 1.35;
/** Where whoever mans a harpoon gun stands, behind its handle (in the swivel's own frame, outboard being +x). */
const MAN_AT = -1.0;
/** Where whoever takes the helm stands, aft of the wheel (world units); and how far the wheel spins for each radian she turns. */
const HELM_STAND = 0.5;
/** Where a cannon's muzzle is, from its model's place (outboard, up), and how long a sunk raft takes going down (seconds). */
const CANNON_MUZZLE = { x: 0.72, y: 0.43 };
/**
 * A cannonball in flight (fireCannon): how big, how long it takes (at least, and for each world unit it goes), how
 * high it arcs (at least, and for each unit), and how often it leaves a wisp of smoke behind it (seconds).
 */
const BALL = { size: 0.13, flight: 0.45, perUnit: 0.07, rise: 0.5, risePerUnit: 0.1, wisp: 0.025 };
/** How far a cannon's turntable turns either way from square out over the rail (radians). */
const CANNON_TRAIN = 1.35;
/** Where whoever mans a cannon stands, inboard of its breech (world units from its turntable's middle). */
const CANNON_MAN_AT = 0.85;
/** A loaded cannon's lit match (fuseTick): sparks a second off it, its glow's size and a spark's, the most at once, and a reload's burst. */
const SPARKS = { rate: 7, ember: 0.22, size: 0.07, max: 60, burst: 14 };
/** How long after a cannon fires its view is not believed that it is loaded (ms): until the room's word has come. */
const FIRED_HOLD_MS = 1500;
/** A spark's look and the match's glow: a small soft orange light, one texture for all. */
const GLOW_MAP = (() => {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const g = penFor(c);
  const r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  r.addColorStop(0, "rgba(255,250,220,1)");
  r.addColorStop(0.35, "rgba(255,190,80,0.9)");
  r.addColorStop(1, "rgba(255,90,20,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 32, 32);
  return new PaintedTexture(c);
})();
const SPARK_LOOK = new THREE.SpriteMaterial({ map: GLOW_MAP, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
const EMBER_LOOK = new THREE.SpriteMaterial({ map: GLOW_MAP, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color: "#ffb060" });
/** How a ship's cannon recoils (render/recoil.ts): thrown back about a third of a hex, its muzzle up, and run out again. */
const CANNON_RECOIL: RecoilSpec = { distance: 0.55, kick: 0.22, back: 0.08, home: 1.0 };
/** How high a cannon's trunnions stand on its carriage: the barrel kicks up about them. */
const TRUNNION_Y = 0.34;
/** How hard the wind carries gun smoke off (world units a second), and how much of her way through the water it goes astern with. */
const SMOKE_WIND = 0.35;
const SMOKE_ASTERN = 0.7;
const RAFT_SINK_S = 1.6;
/** How heavy a sea (a slap's strength, 0 to 1) throws spray up her sides; and each drop's shape, made once. */
const SPRAY_FROM = 0.3;
/** A cannonball's plunge into the sea: drops in its spout, drops in its splash, and how fast the spout goes up. */
const PLUNGE = { spout: 26, out: 18, up: 7.5 };
const SPRAY_DROP = new THREE.IcosahedronGeometry(0.045, 0);
/** Spray lit as the sea is (not glowing of itself): grey-white in the dark. */
const SPRAY_LIT = new THREE.MeshLambertMaterial({ color: "#dfe9ee", transparent: true, opacity: 0.85 });
/** How far out from her side, over the water, raiders spring from to come over her rail. */
const BOARD_FROM = 0.45;
/** How hard the view jolts when a rock strikes her, and for how long (seconds). */
const ROCK_JOLT = { by: 0.45, seconds: 0.6 };
/** How much further out than usual the view stays sharp and clear at sea (WorldRenderer.setViewDepth). TUNING. */
const SEA_VIEW_DEPTH = 3;
const HELM_SPIN = 6;
/** A harpoon in flight: how long it takes, at least and for each world unit it flies; how long the catch takes hauling in. */
const FLIGHT = { base: 0.2, perUnit: 0.035 };
/** The least a catch takes hauling in, however late the bolt strikes: otherwise it comes in as long as the gun takes to load again. */
const HAUL_MIN_S = 0.6;
/** How long a line holds in something that wants another before it is let go, and an empty line takes coming back. */
const HOLD_S = 0.5;
const BACK_S = 0.5;
/** How long a shot waits at the end of its flight for the server to say what it struck, before it is taken as a miss. */
const WAIT_S = 0.8;
/**
 * How she turns into a lane: the sea is swung round her (she stands still on the map, so it is the sea that turns, as
 * it looks from her own deck) by as much as she heads off her course, which follows how fast the helm is carrying her
 * across `LEAD` ms ahead, so her bow comes round before she moves over: `MAX` (radians) at the fastest a lane's turn
 * carries her, eased toward at `EASE` a second. She heels into the turn with it, `HEEL` (radians) at the most: her masts
 * and sails only, since the deck is the map's own tiles and stays level.
 */
const HEADING = { LEAD: 450, MAX: 0.26, EASE: 5, HEEL: 0.06 };
/** How many points a held line is drawn through, sagging between the gun and what it holds. */
const TETHER_POINTS = 12;
const BOLT = new THREE.MeshLambertMaterial({ color: "#3d3a38" });
const BOLT_TIP = new THREE.MeshLambertMaterial({ color: "#c9c2b4" });

/**
 * A harpoon loosed, on screen: it flies the arc from the gun's muzzle (`fly`), strikes what it struck with a thwack
 * and hauls it in to the gun over a second (`haul`), or holds in something that wants another line a moment (`hold`),
 * or splashes into the water; and an empty line comes back (`back`). What it struck is the server's to say
 * (`result`, from the `harpooned` event); until it is known the bolt flies on to where it was aimed.
 */
interface HarpoonShot {
  station: Station;
  /** Yours: told what it struck by your own shot's event. Another's is made from theirs, its result already known. */
  mine: boolean;
  from: THREE.Vector3;
  to: THREE.Vector3;
  flight: number;
  t: number;
  phase: "fly" | "wait" | "haul" | "hold" | "back";
  /** When the gun is loaded again (voyage time, ms): the line is in at that moment, haul or no haul. */
  readyAt: number;
  /** How long the line coming in (`haul` or `back`) takes, worked out from `readyAt` as it starts. */
  span: number;
  result?: { n?: number; haul: boolean };
  /** What it struck, as drawn: hauled in with it. */
  catch?: THREE.Object3D;
  /** Where the bolt was when this phase began. */
  at: THREE.Vector3;
  bolt: THREE.Group;
  rope: THREE.Line;
}

/** How long a harpoon takes to draw to its full reach, held down (ms): let go sooner and it flies that share of the way. */
const DRAW_MS = 1100;
/** The least share of the way a harpoon flies, however quickly it is let go. */
const DRAW_MIN = 0.12;
/** How near a tap must fall to something adrift to be taken as aimed at it, in hexes. */
const TAP_NEAR = 1.4;

/** Where a point of the ship's frame is in the world. */
const worldOf = (v: VoyageOptions, at: { x: number; y: number }) => {
  const page = framePage(v, at);
  return { x: page.x * SQRT3, z: page.y * SQRT3 };
};

const WOOD = new THREE.MeshLambertMaterial({ color: "#8a6238" });
const DARK_WOOD = new THREE.MeshLambertMaterial({ color: "#5d4024" });
const IRON = new THREE.MeshLambertMaterial({ color: "#4a4f58" });
const GLASS = new THREE.MeshLambertMaterial({ color: "#6fb38f" });
const STONE = new THREE.MeshLambertMaterial({ color: "#6f6a64" });
const ROPE = new THREE.LineBasicMaterial({ color: "#e8dcc0" });
const ROPE_SOLID = new THREE.MeshLambertMaterial({ color: "#c9b383" });
const RAIDER = new THREE.MeshLambertMaterial({ color: "#2a2230" });
const RAIDER_FACE = new THREE.MeshLambertMaterial({ color: "#c79a78" });
const TORN_SAIL = new THREE.MeshLambertMaterial({ color: "#a89a82", side: THREE.DoubleSide });
const DEEP = new THREE.MeshBasicMaterial({ color: "#0d1a24", transparent: true, opacity: 0.55, depthWrite: false });
const SQUID_SKIN = new THREE.MeshLambertMaterial({ color: "#b8485a" });
const RIPPLE = new THREE.MeshBasicMaterial({ color: "#dff3ff", transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide });
const SPRAY = new THREE.MeshBasicMaterial({ color: "#f2fbff" });
/** A powder keg's band: red, so it reads from far off as something to keep clear of (or to shoot). */
const POWDER_RED = new THREE.MeshLambertMaterial({ color: "#c42a1c", emissive: "#3a0804" });

/** What each thing adrift looks like: a few plain solids, sat in the water. One entry per kind (voyage/seathings.ts). */
/** Where the band stands on a raft (its own frame), the pole being at 0.2, 0.35: as many as it carries, up to these. */
const RAFT_SPOTS: readonly [number, number][] = [[-0.5, -0.45], [0.45, -0.5], [-0.45, 0.55], [0.6, 0.85]];
/** A thing adrift as drawn; `crew` the kinds aboard it, where it carries any (a raiders' raft). */
const MODELS: Record<SeaThingId, (crew?: readonly string[]) => THREE.Object3D> = {
  driftwood: () => {
    const g = new THREE.Group();
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.1, 7), WOOD);
    log.rotation.z = Math.PI / 2;
    const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.5, 6), DARK_WOOD);
    branch.position.set(0.15, 0.08, 0.2);
    branch.rotation.set(Math.PI / 2.4, 0, 0.5);
    g.add(log, branch);
    return g;
  },
  crate: () => {
    const g = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.5, 0.62), WOOD);
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.08, 0.66), DARK_WOOD);
    band.position.y = 0.12;
    g.add(box, band);
    g.rotation.set(0.12, 0.4, -0.1);
    return g;
  },
  barrel: () => {
    const g = new THREE.Group();
    const cask = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.6, 10), WOOD);
    cask.rotation.z = Math.PI / 2;
    for (const x of [-0.18, 0.18]) {
      const hoop = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.255, 0.05, 10), IRON);
      hoop.rotation.z = Math.PI / 2;
      hoop.position.x = x;
      g.add(hoop);
    }
    g.add(cask);
    return g;
  },
  // A keg of gunpowder: a small cask lying in the water, iron-hooped, with a broad red band round its middle and its
  // bung on top (voyage/seathings.ts `powder`: it goes up when struck).
  powder: () => {
    const g = new THREE.Group();
    const cask = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.52, 10), DARK_WOOD);
    cask.rotation.z = Math.PI / 2;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.235, 0.2, 10), POWDER_RED);
    band.rotation.z = Math.PI / 2;
    for (const x of [-0.2, 0.2]) {
      const hoop = new THREE.Mesh(new THREE.CylinderGeometry(0.232, 0.232, 0.04, 10), IRON);
      hoop.rotation.z = Math.PI / 2;
      hoop.position.x = x;
      g.add(hoop);
    }
    const bung = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.05, 6), IRON);
    bung.position.y = 0.235;
    g.add(cask, band, bung);
    return g;
  },
  bottle: () => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.3, 8), GLASS);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.16, 6), GLASS);
    neck.position.y = 0.22;
    g.add(body, neck);
    g.rotation.z = 1.1;
    return g;
  },
  wreckage: () => {
    const g = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(1.5 - i * 0.2, 0.07, 0.24), i % 2 ? DARK_WOOD : WOOD);
      plank.position.set((i % 2 ? 0.1 : -0.1) * i, 0.02 * i, (i - 1.5) * 0.27);
      plank.rotation.y = (i - 1.5) * 0.12;
      g.add(plank);
    }
    const spar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.1, 6), DARK_WOOD);
    spar.position.set(0.1, 0.4, 0);
    spar.rotation.z = 0.5;
    g.add(spar);
    // Lashed together: two turns of rope round the bundle (a cannon blows it apart: blastAdrift).
    for (const x of [-0.38, 0.32]) {
      const lashing = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 1.18), ROPE_SOLID);
      lashing.position.set(x, 0.07, 0);
      lashing.userData.lashing = true;
      g.add(lashing);
    }
    return g;
  },
  rock: () => {
    const g = new THREE.Group();
    for (const [x, z, s] of [[0, 0, 0.7], [0.5, 0.2, 0.45], [-0.45, -0.25, 0.5]]) {
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(s * 0.7, s * 1.5, 5), STONE);
      tooth.position.set(x, s * 0.45, z);
      tooth.rotation.y = x * 3 + z;
      g.add(tooth);
    }
    return g;
  },
  // A raiders' raft (voyage/trouble.ts): logs lashed side by side, a pole stepped in them with a torn sail on it, and
  // the band standing on it, dark against the sea, so it reads from far off as trouble coming down its lane.
  raft: (crew) => {
    const g = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.17, 2.2 + (i % 2) * 0.25, 7), i % 2 ? DARK_WOOD : WOOD);
      log.rotation.x = Math.PI / 2;
      log.position.set((i - 2.5) * 0.31, 0.05, (i % 3) * 0.06);
      g.add(log);
    }
    for (const z of [-0.75, 0.75]) {
      const lashing = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.06, 0.08), ROPE_SOLID);
      lashing.position.set(0, 0.2, z);
      g.add(lashing);
    }
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 2.2, 6), DARK_WOOD);
    pole.position.set(0.2, 1.25, 0.35);
    g.add(pole);
    const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.3, 5), DARK_WOOD);
    yard.rotation.z = Math.PI / 2;
    yard.position.set(0.2, 2.2, 0.38);
    g.add(yard);
    g.add(tornSail(1.2, 1.35, 0.2, 2.17, 0.4));
    // The band that will come aboard, as they will be seen on her deck, standing on the logs facing the way it drifts
    // (toward her): each a figure as the map draws it, kept in `userData.crew` for the layer to pose each frame.
    if (crew && crew.length > 0) {
      const figures: Figure[] = [];
      crew.slice(0, RAFT_SPOTS.length).forEach((kind, i) => {
        const figure = makeFigure(kind, lookFor(kind));
        figure.setSize(enemySize(kind));
        const [x, z] = RAFT_SPOTS[i];
        figure.root.position.set(x, 0.2, z);
        figure.root.rotation.y = (i % 2 ? -1 : 1) * 0.25;
        g.add(figure.root);
        figures.push(figure);
      });
      g.userData.crew = figures;
      return g;
    }
    // (Who is on it not known: figures in dark coats, one with a blade raised.)
    for (const [x, z, h] of [[-0.55, -0.35, 1], [0.05, -0.6, 0.92], [-0.35, 0.55, 0.96]]) {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.62 * h, 6), RAIDER);
      body.position.set(x, 0.2 + 0.31 * h, z);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 5), RAIDER_FACE);
      head.position.set(x, 0.2 + 0.7 * h, z);
      const hat = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.16, 6), RAIDER);
      hat.position.set(x, 0.2 + 0.82 * h, z);
      g.add(body, head, hat);
    }
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.55, 0.03), IRON);
    blade.position.set(-0.4, 1.15, -0.35);
    blade.rotation.z = 0.5;
    g.add(blade);
    return g;
  },
  // Something under the water (a squid, voyage/trouble.ts): a long dark shape just below the surface, the tips of
  // its arms breaking it, and rings spreading where it moves.
  lurker: () => {
    const g = new THREE.Group();
    const shape = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6).scale(0.75, 0.12, 1.35), DEEP);
    shape.position.y = -0.06;
    g.add(shape);
    for (let i = 0; i < 4; i++) {
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.32, 5), SQUID_SKIN);
      tip.position.set((i - 1.5) * 0.28, 0.1, -1.1 - (i % 2) * 0.2);
      tip.rotation.x = -0.6;
      g.add(tip);
    }
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.05, 28), RIPPLE);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    ring.userData.ripple = true;
    g.add(ring);
    return g;
  },
  // A kraken coming up: a great dark shape under the water, the tips of its arms breaking the surface all round it,
  // and two wide rings of ripples spreading off it.
  deep: () => {
    const g = new THREE.Group();
    const shape = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 6).scale(1.5, 0.14, 2.1), DEEP);
    shape.position.y = -0.1;
    g.add(shape);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.55, 6), SQUID_SKIN);
      tip.position.set(Math.sin(a) * 1.7, 0.12, Math.cos(a) * 2.2);
      // Curling up out of the water, leaning outward.
      tip.rotation.set(Math.cos(a) * 0.7, 0, -Math.sin(a) * 0.7);
      g.add(tip);
    }
    for (const r of [1.9, 2.5]) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.12, 36), RIPPLE);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.02;
      ring.userData.ripple = true;
      g.add(ring);
    }
    return g;
  },
};

/** A sail torn ragged along its foot: `wide` across, hanging `deep` from (x, y, z) of its head. */
function tornSail(wide: number, deep: number, x: number, y: number, z: number): THREE.Mesh {
  const pos: number[] = [];
  const steps = 6;
  // Head straight; foot ragged, every other point torn higher.
  for (let i = 0; i < steps; i++) {
    const [a, b] = [-wide / 2 + (wide * i) / steps, -wide / 2 + (wide * (i + 1)) / steps];
    const [da, db] = [deep * (i % 2 ? 0.55 : 0.95), deep * ((i + 1) % 2 ? 0.55 : 0.95)];
    pos.push(a, 0, 0, b, 0, 0, b, -db, 0.12, a, 0, 0, b, -db, 0.12, a, -da, 0.12);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  const sail = new THREE.Mesh(geo, TORN_SAIL);
  sail.position.set(x, y, z);
  return sail;
}

/** A splash where something met her hull: a ring of foam spreading and fading, and spray (chips of rock, for a rock). */
function splash(at: THREE.Vector3, rock: boolean): { group: THREE.Group; step: (dt: number) => boolean } {
  const group = new THREE.Group();
  group.position.copy(at);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.85, 24), new THREE.MeshBasicMaterial({ color: "#f2fbff", transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  group.add(ring);
  const bits: { mesh: THREE.Mesh; v: THREE.Vector3 }[] = [];
  for (let i = 0; i < (rock ? 7 : 10); i++) {
    const mesh = new THREE.Mesh(rock ? new THREE.TetrahedronGeometry(0.12 + Math.random() * 0.08) : new THREE.SphereGeometry(0.07, 4, 3), rock ? STONE : SPRAY);
    const a = Math.random() * Math.PI * 2;
    bits.push({ mesh, v: new THREE.Vector3(Math.cos(a) * (1 + Math.random()), 2.4 + Math.random() * 1.6, Math.sin(a) * (1 + Math.random())) });
    group.add(mesh);
  }
  let age = 0;
  const step = (dt: number) => {
    age += dt;
    const k = Math.min(1, age / 0.9);
    ring.scale.setScalar(1 + k * 2.2);
    (ring.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - k);
    for (const b of bits) {
      b.v.y -= 9 * dt;
      b.mesh.position.addScaledVector(b.v, dt);
      b.mesh.visible = b.mesh.position.y > -0.1;
    }
    return age < 1.1;
  };
  return { group, step };
}

/**
 * Planks and splinters knocked off her side where something struck it: `at` is the spot on her hull, `out` the way
 * out from it (a unit vector across the water). They fly out and up, tumbling, and fall into the sea.
 */
function splinters(at: THREE.Vector3, out: THREE.Vector3): { group: THREE.Group; step: (dt: number) => boolean } {
  const group = new THREE.Group();
  group.position.copy(at);
  const bits: { mesh: THREE.Mesh; v: THREE.Vector3; spin: THREE.Vector3 }[] = [];
  for (let i = 0; i < 16; i++) {
    const long = i < 4 ? 0.35 + Math.random() * 0.25 : 0.08 + Math.random() * 0.16;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.04 + Math.random() * 0.04, 0.025, long), i % 3 === 0 ? DARK_WOOD : WOOD);
    mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    // Mostly outward, spread along her side, and up.
    const along = (Math.random() - 0.5) * 3;
    const speed = 1.6 + Math.random() * 2.6;
    const v = new THREE.Vector3(out.x * speed - out.z * along, 2 + Math.random() * 2.8, out.z * speed + out.x * along);
    bits.push({ mesh, v, spin: new THREE.Vector3(Math.random() * 14 - 7, Math.random() * 14 - 7, Math.random() * 14 - 7) });
    group.add(mesh);
  }
  let age = 0;
  const step = (dt: number) => {
    age += dt;
    for (const b of bits) {
      b.v.y -= 9 * dt;
      b.mesh.position.addScaledVector(b.v, dt);
      b.mesh.rotation.x += b.spin.x * dt;
      b.mesh.rotation.y += b.spin.y * dt;
      b.mesh.rotation.z += b.spin.z * dt;
      // Into the sea (the group stands at the hull, over the water).
      b.mesh.visible = group.position.y + b.mesh.position.y > SEA_TOP - 0.05;
    }
    return age < 1.6;
  };
  return { group, step };
}

/**
 * Spray off a ship's side where a sea strikes it: drops and a sheet of white water thrown up her side and out,
 * some of it over the rail, falling back. `strength` 0 to 1: how heavy the sea (a calm throws almost none).
 */
function hullSpray(at: THREE.Vector3, out: THREE.Vector3, strength: number): { group: THREE.Group; step: (dt: number) => boolean } {
  const group = new THREE.Group();
  group.position.copy(at);
  const bits: { mesh: THREE.Mesh; v: THREE.Vector3 }[] = [];
  const count = Math.round(6 + 18 * strength);
  for (let i = 0; i < count; i++) {
    const mesh = new THREE.Mesh(SPRAY_DROP, SPRAY_LIT);
    mesh.scale.setScalar(0.6 + Math.random() * (0.5 + 0.5 * strength));
    // Up her side, mostly; some thrown out over the water, some inboard over the rail; spread along her.
    const up = (2.2 + Math.random() * 2.8) * (0.6 + strength);
    const v = out.clone().multiplyScalar((Math.random() * 1.6 - 0.35) * (0.7 + strength)).add(new THREE.Vector3(0, up, (Math.random() - 0.5) * 2.2));
    mesh.position.set(0, Math.random() * 0.3, (Math.random() - 0.5) * 0.8);
    bits.push({ mesh, v });
    group.add(mesh);
  }
  let age = 0;
  const step = (dt: number) => {
    age += dt;
    for (const b of bits) {
      b.v.y -= 9 * dt;
      b.mesh.position.addScaledVector(b.v, dt);
      b.mesh.visible = group.position.y + b.mesh.position.y > SEA_TOP - 0.3;
      b.mesh.scale.multiplyScalar(1 + dt * 0.3);
    }
    return age < 1.4;
  };
  return { group, step };
}

/**
 * A cannonball going into the sea: a tall spout of white water thrown straight up and falling back, a wide ring of
 * spray thrown out from it, and a ring of foam spreading on the water.
 */
function plunge(at: THREE.Vector3): { group: THREE.Group; step: (dt: number) => boolean } {
  const group = new THREE.Group();
  group.position.copy(at);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.7, 28), new THREE.MeshBasicMaterial({ color: "#eef6f8", transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;
  group.add(ring);
  const drops: { mesh: THREE.Mesh; v: THREE.Vector3 }[] = [];
  // The spout: tight, fast and straight up.
  for (let i = 0; i < PLUNGE.spout; i++) {
    const mesh = new THREE.Mesh(SPRAY_DROP, SPRAY_LIT);
    mesh.scale.setScalar(1.4 + Math.random() * 1.6);
    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * 0.35;
    drops.push({ mesh, v: new THREE.Vector3(Math.cos(a) * r, PLUNGE.up * (0.55 + Math.random() * 0.45), Math.sin(a) * r) });
    group.add(mesh);
  }
  // The splash: out all round, low.
  for (let i = 0; i < PLUNGE.out; i++) {
    const mesh = new THREE.Mesh(SPRAY_DROP, SPRAY_LIT);
    mesh.scale.setScalar(1 + Math.random() * 1.2);
    const a = (i / PLUNGE.out) * Math.PI * 2 + Math.random() * 0.3;
    const speed = 2.2 + Math.random() * 2;
    drops.push({ mesh, v: new THREE.Vector3(Math.cos(a) * speed, 1.6 + Math.random() * 2, Math.sin(a) * speed) });
    group.add(mesh);
  }
  let age = 0;
  const step = (dt: number) => {
    age += dt;
    const k = Math.min(1, age / 1.6);
    ring.scale.setScalar(1 + k * 3.2);
    (ring.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - k);
    for (const d of drops) {
      d.v.y -= 9 * dt;
      d.mesh.position.addScaledVector(d.v, dt);
      d.mesh.visible = d.mesh.position.y > -0.15;
    }
    return age < 2;
  };
  return { group, step };
}

/** A station as it stands on the deck. */
function stationModel(station: Station): THREE.Object3D {
  const g = new THREE.Group();
  if (station.kind === "cannon") {
    // A cannon on a wooden carriage, its muzzle out over the rail. The carriage and all on it (`gun`) is thrown back
    // when she fires, and the barrel (`bore`, turned about its trunnions) kicks up: render/recoil.ts, by userData.recoil.
    const gun = new THREE.Group();
    const carriage = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.22, 0.5), DARK_WOOD);
    carriage.position.y = 0.16;
    gun.add(carriage);
    for (const z of [-0.2, 0.2]) {
      for (const x of [-0.2, 0.2]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 10), WOOD);
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(x, 0.1, z + Math.sign(z) * 0.04);
        gun.add(wheel);
      }
    }
    const bore = new THREE.Group();
    bore.position.set(0, TRUNNION_Y, 0);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 0.9, 10), IRON);
    barrel.rotation.z = (-station.side * Math.PI) / 2 + station.side * 0.12;
    barrel.position.set(station.side * 0.22, 0.38 - TRUNNION_Y, 0);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.03, 6, 12), IRON);
    lip.rotation.y = Math.PI / 2;
    lip.position.set(station.side * 0.66, 0.43 - TRUNNION_Y, 0);
    bore.add(barrel, lip);
    gun.add(bore);
    // The carriage stands on a turntable (`pivot`): it trains toward what it is aimed at (VoyageLayer.trainCannons).
    const pivot = new THREE.Group();
    pivot.add(gun);
    g.add(pivot);
    g.userData.pivot = pivot;
    g.userData.muzzle = new THREE.Vector3(station.side * 0.72, 0.43 - TRUNNION_Y, 0);
    g.userData.recoil = { slide: gun, along: new THREE.Vector3(-station.side, 0, 0), tilt: bore, axis: "z", sign: station.side } satisfies RecoilRig;
    // Where its touch-hole is, on top of the breech (in the bore's frame): a puff of smoke comes from it as she fires.
    g.userData.touch = new THREE.Vector3(-station.side * 0.12, 0.17, 0);
    g.userData.bore = bore;
    g.position.x = station.side * 0.38;
    return g;
  }
  if (station.kind === "hatch") {
    // A hatch in the deck: a raised coaming round a dark opening, the top of a ladder showing in it.
    const coaming = new THREE.Group();
    for (const [w, d, x, z] of [[0.9, 0.08, 0, 0.33], [0.9, 0.08, 0, -0.33], [0.08, 0.74, 0.41, 0], [0.08, 0.74, -0.41, 0]] as const) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), DARK_WOOD);
      side.position.set(x, 0.06, z);
      coaming.add(side);
    }
    const dark = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.02, 0.58), new THREE.MeshBasicMaterial({ color: "#120c08" }));
    dark.position.y = 0.02;
    const rung = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.03, 0.05), WOOD);
    rung.position.set(0, 0.05, 0.12);
    g.add(coaming, dark, rung);
    return g;
  }
  if (station.kind === "helm") {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.7, 6), DARK_WOOD);
    post.position.y = 0.35;
    // The wheel turns on its hub as the helm is put over (`userData.wheel`, turned in VoyageLayer's `helmTick`).
    const hub = new THREE.Group();
    hub.position.set(0, 0.72, 0.05);
    hub.add(new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 6, 14), WOOD));
    for (let i = 0; i < 4; i++) {
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.76, 5), DARK_WOOD);
      spoke.rotation.z = (i * Math.PI) / 4;
      hub.add(spoke);
    }
    g.add(post, hub);
    g.userData.wheel = hub;
    return g;
  }
  // The gun itself is the heroes' own harpoon gun (render/gearModels.ts), built large and laid on a swivel post
  // with its harpoon pointing out over the rail: the same thing a hero carries, as a ship mounts it.
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 0.55, 6), IRON);
  post.position.y = 0.27;
  g.add(post);
  // The yoke and the gun on it turn on the post (`swivel`, set by VoyageLayer to follow the aim).
  const swivel = new THREE.Group();
  swivel.position.y = SWIVEL_Y;
  g.add(swivel);
  g.userData.swivel = swivel;
  const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.3), IRON);
  swivel.add(yoke);
  // A handle out the back of it for whoever works it, a crossbar to grip with both hands.
  const tiller = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 6), DARK_WOOD);
  tiller.rotation.z = Math.PI / 2;
  tiller.position.set(-station.side * 0.38, 0.1, 0);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.36, 6), DARK_WOOD);
  grip.rotation.x = Math.PI / 2;
  grip.position.set(-station.side * 0.62, 0.1, 0);
  swivel.add(tiller, grip);
  const built = buildLowPoly("harpoon-gun", GUN_TRIM);
  if (built) {
    const gun = built.model;
    // Its barrel runs up its own height: tipped over to lie level, muzzle outboard, a little above the rail.
    gun.scale.setScalar(GUN_SCALE);
    // Laid over the other way, a gun would lie on its back: the starboard one is first turned half about its own
    // barrel, so both sit right way up (the turn about the barrel is made first, then the lay over: "ZYX").
    gun.rotation.order = "ZYX";
    gun.rotation.y = station.side > 0 ? Math.PI : 0;
    gun.rotation.z = (-station.side * Math.PI) / 2 + station.side * 0.12;
    gun.position.set(station.side * 0.12, 0.7 - SWIVEL_Y, 0);
    swivel.add(gun);
  }
  // Pushed out to the rail.
  g.position.x = station.side * 0.42;
  return g;
}

/** Whoever asked for less motion: her sails and foam hold still. */
const REDUCED_MOTION = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The drift field and the stations, in the map view's scene. */
class VoyageLayer {
  private readonly group = new THREE.Group();
  private readonly adrift = new Map<number, THREE.Object3D>();
  private readonly lines: { line: THREE.Line; until: number }[] = [];
  private readonly stop: () => void;
  private v: VoyageOptions | null = null;
  private voyage: VoyageState | null = null;
  /** The page's clock when the voyage's time was last told, and whether it is running on (no fight, not over). */
  private told = 0;
  private running = false;
  private stood = false;
  /** Her hull and rig round the deck (render/shipHull.ts), the foam at her bow, her wake, and where the middle of her deck is. */
  private ship: ShipBuild | null = null;
  private bow: BowWave | null = null;
  private readonly lantern = new THREE.PointLight("#ffc46b", 0, 9, 1.6);
  private readonly wake = new BoatWake();
  private middle = new THREE.Vector3();
  private laid = -Infinity;
  /** How see-through her rig is now, easing toward what the camera's distance asks. */
  private rigAlpha = 1;
  /** How much way she seems to have on, easing up and down as she stands still for a fight and sails on. */
  private way = 0;
  /** Who is about the map (heroes on deck, enemies on it or in the water): a sail in front of one of them, or of anything adrift, is seen through. */
  private units: Unit[] = [];
  private readonly corner = new THREE.Vector3();
  /**
   * Aiming a harpoon by hand: the guns your hero stands at (with whether each is ready and how to loose it), the arc
   * and reticle drawn for it, where the pointer is over the water, and a shot being drawn (held down).
   */
  private guns: { station: Station; ready: boolean }[] = [];
  private fire: ((station: Station, aim: { x: number; y: number }) => void) | null = null;
  private readonly aim = new AimArc();
  private readonly models = new Map<string, THREE.Object3D>();
  private pointer: { x: number; y: number; client: { x: number; y: number } } | null = null;
  private drawing: { station: Station; since: number; pointerId: number } | null = null;
  /** Whose hero is at a gun and working it (WorldRenderer.setManning), and which way the gun points (world, a unit). */
  private manned: string | null = null;
  private pointing = new THREE.Vector3();
  private camera: THREE.PerspectiveCamera | null = null;
  private readonly ray = new THREE.Raycaster();
  private readonly sea = new THREE.Plane(new THREE.Vector3(0, 1, 0), -SEA_TOP);
  private readonly power: HTMLDivElement = Object.assign(document.createElement("div"), { className: "harpoon-power" });
  /**
   * Over each harpoon gun while its line is hauled in: a ring filling round as it comes in, gone once the gun is ready
   * again, facing the camera.
   */
  private reloads = new Map<string, { group: THREE.Group; ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> }>();
  /** Harpoons loosed and on their way, by gun (one each: a gun is not loosed again until its line is in). */
  private shots = new Map<string, HarpoonShot>();
  /** Things struck and being hauled in, kept off the sea's own drawing until they are aboard. */
  private readonly reeling = new Set<number>();
  /** Spray where something met her hull, while it lasts. */
  private bursts: { group: THREE.Group; step: (dt: number) => boolean }[] = [];
  private readonly box = new THREE.Box2();

  constructor(private readonly renderer: WorldRenderer) {
    renderer.addObject(this.group);
    this.group.add(this.wake.group, this.aim.group, this.smoke.group, this.flare);
    this.power.innerHTML = "<span></span>";
    this.power.hidden = true;
    renderer.canvas.parentElement?.appendChild(this.power);
    // Before the map's own handlers (the canvas's): a press on the water by a gun is the gun's, not a walk or a pan.
    addEventListener("pointermove", this.onMove, true);
    addEventListener("pointerdown", this.onDown, true);
    addEventListener("pointerup", this.onUp, true);
    addEventListener("pointercancel", this.onUp, true);
    this.stop = renderer.addTicker((dt, camera, clock) => this.tick(clock, dt, camera));
    // For whoever is testing, in local dev: the layer from the console (a rock's strike played by hand, and so on).
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__gqVoyage = this;
  }

  dispose() {
    this.stop();
    removeEventListener("pointermove", this.onMove, true);
    removeEventListener("pointerdown", this.onDown, true);
    removeEventListener("pointerup", this.onUp, true);
    removeEventListener("pointercancel", this.onUp, true);
    this.power.remove();
    if (this.manned) this.renderer.setManning(this.manned, null);
    this.renderer.setDecked(null);
    this.renderer.setMirror([]);
    this.renderer.setViewDepth(1);
    this.renderer.setSeaSlap(null);
    this.smoke.dispose();
    this.renderer.setStandPicks([]);
    this.renderer.setSeaFlow(0, 0);
    this.renderer.setSeaBow(null);
    this.renderer.removeObject(this.group);
  }

  /** Time at sea now, as the rules reckon it: what the server last said, and what has run by here since. */
  now(): number {
    if (!this.voyage) return 0;
    return this.voyage.t + (this.running ? performance.now() - this.told : 0);
  }

  /** The creatures in the water already turned to face her (faceHer): each once, as it is first seen. */
  private readonly facing = new Set<string>();

  /**
   * Whatever is up out of the water beside her faces her, as it is first seen (come up now, or found there on a
   * reload): a boss (a kraken) fixes its eyes on her helm; the rest (its arms, a squid) face her amidships.
   */
  private faceHer(units: Unit[]) {
    if (!this.v) return;
    const helm = stationsOn(this.v).find((s) => s.kind === "helm");
    const eyes = helm ? hexToWorld(helm.pos) : this.middle;
    for (const u of units) {
      if (u.side !== "enemy" || u.down || this.facing.has(u.id) || onDeck(this.v, u.pos)) continue;
      this.facing.add(u.id);
      const at = ENEMIES[u.kind]?.boss ? eyes : this.middle;
      this.renderer.faceOnArrival(u.id, { x: at.x, z: at.z });
    }
  }

  set(v: VoyageOptions, voyage: VoyageState, running: boolean, units: Unit[]) {
    if (!this.voyage || this.voyage.t !== voyage.t || this.running !== running) this.told = performance.now();
    if (this.voyage && this.v) this.hear(this.voyage, voyage, this.units, units);
    this.faceHer(units);
    [this.v, this.voyage, this.running, this.units] = [v, voyage, running, units];
    if (this.stood) return;
    this.stood = true;
    this.dress(v);
  }

  /**
   * Build her round the map's deck: the hull and rig (drawn for the deck's size, as the Harbor draws her), the foam
   * at her bow, and her stations stood against the rail.
   */
  private dress(v: VoyageOptions) {
    // The middle of the deck as the map lays it: its rows staggered half a hex, squared off half a hex past its
    // outermost hexes (roomedges.ts), so halfway between its outermost hexes' middles both ways.
    const [lo, hi] = [new THREE.Vector2(Infinity, Infinity), new THREE.Vector2(-Infinity, -Infinity)];
    for (let r = DECK_MARGIN; r < DECK_MARGIN + v.deck.rows; r++) {
      for (let c = DECK_MARGIN; c < DECK_MARGIN + v.deck.cols; c++) {
        const at = new THREE.Vector2((c - Math.floor(r / 2) + r / 2) * SQRT3, r * 1.5);
        lo.min(at);
        hi.max(at);
      }
    }
    this.middle.set((lo.x + hi.x) / 2, SEA_TOP, (lo.y + hi.y) / 2);
    const spec = hullSpec(v.deck, { plan: 1, freeboard: DECK_TOP - SEA_TOP });
    const ship = buildShip(spec, { open: true, sails: "set" });
    // Her bow is toward the map's first row (-z): she is turned about.
    ship.group.position.copy(this.middle);
    ship.group.rotation.y = Math.PI;
    // Her rig fades when the camera comes close (see `sail`), so its materials are drawn see-through from the start.
    ship.rig.traverse((o) => {
      if (o instanceof THREE.Mesh) (o.material as THREE.Material).transparent = true;
    });
    for (const sail of ship.sails) {
      // Each sail fades on its own: drawn after the deck and the figures on it.
      sail.renderOrder = 2;
      sail.userData.alpha = 1;
      sail.geometry.computeBoundingBox();
    }
    this.bow = new BowWave({ sideAt: (z) => ship.lines.sideAt(z, 0), stem: ship.lines.fore - 0.05, length: (ship.lines.fore - ship.lines.aft) * 0.55, wide: 0.75 });
    ship.group.add(this.bow.group);
    // The foam at her bow and her wake ride the swell, as the sea under them does.
    this.renderer.rideSea(this.bow.group);
    this.renderer.rideSea(this.wake.material);
    this.group.add(ship.group);
    this.ship = ship;
    // Seen in the water under her, with fancy graphics on.
    this.renderer.setMirror([ship.group], SEA_TOP);
    // What comes down on her is seen sharp from far off: a powder keg in her lane, a raft.
    this.renderer.setViewDepth(SEA_VIEW_DEPTH);
    // Her stern lantern casts a warm light round the stern and the helm, brighter as night comes on (see `sail`).
    if (ship.lantern) {
      this.lantern.position.copy(ship.lantern);
      ship.group.add(this.lantern);
    }
    // The water hexes her hull covers (beside the deck, under her bow and stern) are decked over: whatever comes up
    // there (a squid surfacing against her side) is aboard, standing on her deck, not bobbing in the sea.
    // Heavy seas striking her: spray up her bows, both sides, and further aft the heavier it is.
    this.renderer.setSeaSlap((_bow, strength) => {
      if (strength < SPRAY_FROM || REDUCED_MOTION) return;
      for (const side of [-1, 1] as const) {
        if (Math.random() > 0.35 + strength) continue;
        const along = ship.lines.fore * (0.25 + Math.random() * 0.6) - (strength > 0.7 ? Math.random() * ship.lines.fore : 0);
        const at = new THREE.Vector3(this.middle.x + side * (ship.lines.sideAt(along, 0.05) + 0.05), SEA_TOP + 0.15, this.middle.z - along);
        const spray = hullSpray(at, new THREE.Vector3(side, 0, 0), strength);
        this.group.add(spray.group);
        this.bursts.push(spray);
      }
    });
    this.renderer.setDecked((x, z) => {
      const along = this.middle.z - z;
      if (along < ship.lines.aft || along > ship.lines.fore) return null;
      const station = ship.lines.at(along);
      return Math.abs(x - this.middle.x) <= ship.lines.sideAt(along, station.level) ? SEA_TOP + station.level : null;
    });

    this.quarterRail(v);
    // The hold's look made ready now, out of sight, so going below the first time does not wait on it.
    const warm = warmHold(this.group);
    setTimeout(() => this.group.remove(warm), 4000);

    // Her stations, stood on the deck where their hexes are. A gun is set against her rail on its own side, with its
    // muzzle out over it (wherever on that side its hex lies: the rows are staggered), and the cannon's barrel run
    // out through a port in her side.
    const inboard = spec.deck.half;
    const dark = new THREE.MeshLambertMaterial({ color: "#211b17", flatShading: true });
    // Each station is worked by standing at it: pointing at it lights it up, and a click walks there (ZoneView).
    const stands: { id: string; root: THREE.Object3D; at: HexPos }[] = [];
    for (const station of stationsOn(v)) {
      const model = stationModel(station);
      const at = worldOf(v, shipFrame(v, station.pos));
      // The wheel stands on her centre line (whoever takes it stands on its hex, just to one side of it); a gun is set
      // against the rail on its own side.
      model.position.x = station.side === 0 ? this.middle.x : this.middle.x + station.side * (inboard - (station.kind === "cannon" ? 0.32 : 0.4));
      model.position.z = at.z;
      model.position.y = deckTop(v, station.pos);
      this.group.add(model);
      stands.push({ id: station.id, root: model, at: station.pos });
      this.models.set(station.id, model);
      if (station.kind === "cannon") {
        const z = this.middle.z - at.z;
        const port = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.3, 0.38), dark);
        // (In her own frame, turned about: her starboard is -x there.)
        port.position.set(-station.side * (ship.lines.sideAt(z, DECK_TOP - SEA_TOP + 0.33) + 0.01), DECK_TOP - SEA_TOP + 0.33, z);
        ship.group.add(port);
      }
    }
    this.renderer.setStandPicks(stands);
  }

  /**
   * A rail along the break of her raised deck aft, following the hexes' edges where it stands over the main deck:
   * turned posts and a cap, open in the middle where the step up is.
   */
  private quarterRail(v: VoyageOptions) {
    const timber = new THREE.MeshLambertMaterial({ color: BOAT_PAINT.timber, flatShading: true });
    const pale = new THREE.MeshLambertMaterial({ color: "#d9c59a", flatShading: true });
    const last = DECK_MARGIN + v.deck.rows - 1;
    const top = deckTop(v, { q: DECK_MARGIN - Math.floor(last / 2), r: last });
    const lower = (p: HexPos) => onDeck(v, p) && !onQuarterdeck(v, p);
    // The column the step up is in: the helm's.
    const helm = stationsOn(v).find((s) => s.kind === "helm");
    const gap = helm ? (helm.pos.q + helm.pos.r / 2) * SQRT3 : this.middle.x;
    const rail = new THREE.Group();
    const put = (geo: THREE.BufferGeometry, look: THREE.Material, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(geo, look);
      mesh.position.set(x, y, z);
      rail.add(mesh);
    };
    for (let r = DECK_MARGIN; r < DECK_MARGIN + v.deck.rows; r++) {
      for (let c = DECK_MARGIN; c < DECK_MARGIN + v.deck.cols; c++) {
        const t = { q: c - Math.floor(r / 2), r };
        if (!onQuarterdeck(v, t)) continue;
        const x = (t.q + t.r / 2) * SQRT3;
        const z = t.r * 1.5;
        if (Math.abs(x - gap) < 0.5) continue;
        // Its two fore edges, toward the rows ahead: from its fore point to each upper corner.
        for (const [dq, sx] of [[0, -1], [1, 1]] as const) {
          if (!lower({ q: t.q + dq, r: t.r - 1 })) continue;
          const a = new THREE.Vector3(x, top, z - 1);
          const b = new THREE.Vector3(x + (sx * SQRT3) / 2, top, z - 0.5);
          for (const p of [a, b]) put(new THREE.CylinderGeometry(0.035, 0.045, 0.34, 6), pale, p.x, top + 0.17, p.z);
          const mid = a.clone().lerp(b, 0.5);
          put(new THREE.CylinderGeometry(0.035, 0.045, 0.34, 6), pale, mid.x, top + 0.17, mid.z);
          rail.add(beam(a.clone().setY(top + 0.36), b.clone().setY(top + 0.36), 0.08, 0.05, timber));
        }
      }
    }
    this.group.add(rail);
  }

  /**
   * A loaded cannon shows it: a lit match glowing at its touch-hole, sparks spitting off it, and a burst of them the
   * moment it is loaded again. Told by the view which are loaded (setLoaded); the layer also sees one fire at once
   * (fireCannon), before the view hears it was.
   */
  private loaded = new Set<string>();
  private sparks: { mesh: THREE.Sprite; v: THREE.Vector3; age: number; life: number }[] = [];
  private embers = new Map<string, THREE.Sprite>();
  private sparkDue = 0;
  private firedAt = new Map<string, number>();
  setLoaded(ids: string[]) {
    // (One fired just now is not loaded, whatever the view says before it has heard.)
    const now = new Set(ids.filter((id) => performance.now() - (this.firedAt.get(id) ?? -Infinity) > FIRED_HOLD_MS));
    // Loaded again: a burst of sparks as the match is put to it.
    for (const id of now) if (!this.loaded.has(id)) this.sparkBurst(id, SPARKS.burst);
    this.loaded = now;
  }
  /** Where a cannon's touch-hole is in the world, if it has one. */
  private touchHole(id: string): THREE.Vector3 | null {
    const model = this.models.get(id);
    const bore = model?.userData.bore as THREE.Object3D | undefined;
    const touch = model?.userData.touch as THREE.Vector3 | undefined;
    return bore && touch ? bore.localToWorld(touch.clone()).add(new THREE.Vector3(0, 0.03, 0)) : null;
  }
  private sparkBurst(id: string, count: number) {
    const at = this.touchHole(id);
    if (!at || REDUCED_MOTION) return;
    for (let i = 0; i < count; i++) this.spark(at, 1.6);
  }
  private spark(at: THREE.Vector3, speed: number) {
    if (this.sparks.length >= SPARKS.max) return;
    const mesh = new THREE.Sprite(SPARK_LOOK);
    mesh.scale.setScalar(SPARKS.size * (0.6 + Math.random() * 0.8));
    mesh.position.copy(at);
    this.group.add(mesh);
    const a = Math.random() * Math.PI * 2;
    const out = Math.random() * speed;
    this.sparks.push({ mesh, v: new THREE.Vector3(Math.cos(a) * out, 0.8 + Math.random() * speed * 1.2, Math.sin(a) * out), age: 0, life: 0.35 + Math.random() * 0.35 });
  }
  /** What each cannon is trained on (a world point), told by the view for the gun your hero mans; the rest lie square. */
  private cannonAims = new Map<string, { x: number; z: number }>();
  setCannonAims(aims: { id: string; at: { x: number; z: number } }[]) {
    this.cannonAims = new Map(aims.map((a) => [a.id, a.at]));
  }
  /** Where a point of the sea (her frame) is drawn in the world: for the view to aim a gun at something adrift. */
  seaPoint(at: { x: number; y: number }): { x: number; z: number } | null {
    return this.v ? this.seaAt(at) : null;
  }
  /** How far round a cannon's turntable goes to bear on `to` (radians), as far as it turns. */
  private trainFor(station: Station, model: THREE.Object3D, to: { x: number; z: number }): number {
    const [dx, dz] = [to.x - model.position.x, to.z - model.position.z];
    const s = station.side;
    return Math.max(-CANNON_TRAIN, Math.min(CANNON_TRAIN, Math.atan2(-dz * s, dx * s)));
  }
  private trainCannons(dt: number) {
    if (!this.v) return;
    for (const station of stationsOn(this.v)) {
      if (station.kind !== "cannon") continue;
      const model = this.models.get(station.id);
      const pivot = model?.userData.pivot as THREE.Object3D | undefined;
      if (!model || !pivot) continue;
      const aim = this.cannonAims.get(station.id);
      const goal = aim ? this.trainFor(station, model, aim) : 0;
      pivot.rotation.y += (goal - pivot.rotation.y) * Math.min(1, dt * 4);
    }
  }

  private fuseTick(dt: number, clock: number) {
    // The match glowing on each loaded gun, breathing; out on the others.
    for (const [id] of this.models) {
      if (!id.startsWith("cannon")) continue;
      const lit = this.loaded.has(id);
      let ember = this.embers.get(id);
      if (!ember && lit) {
        ember = new THREE.Sprite(EMBER_LOOK);
        this.group.add(ember);
        this.embers.set(id, ember);
      }
      if (!ember) continue;
      ember.visible = lit;
      const at = lit ? this.touchHole(id) : null;
      if (!at) continue;
      ember.position.copy(at);
      ember.scale.setScalar(SPARKS.ember * (0.85 + 0.25 * Math.sin(clock * 9 + id.length) + 0.1 * Math.random()));
    }
    // A spark now and then off each lit match.
    this.sparkDue -= dt;
    if (this.sparkDue <= 0 && !REDUCED_MOTION) {
      this.sparkDue = 1 / SPARKS.rate;
      for (const id of this.loaded) {
        const at = this.touchHole(id);
        if (at) this.spark(at, 0.6);
      }
    }
    this.sparks = this.sparks.filter((s) => {
      s.age += dt;
      s.v.y -= 3.5 * dt;
      s.mesh.position.addScaledVector(s.v, dt);
      s.mesh.material.opacity = 1;
      s.mesh.scale.multiplyScalar(1 - dt * 1.8);
      if (s.age < s.life) return true;
      this.group.remove(s.mesh);
      return false;
    });
  }

  /** The guns your hero stands at, and how to loose one (zone/actions.ts `harpoon`): told by the view each time it draws. */
  setGuns(guns: { station: Station; ready: boolean }[], fire: (station: Station, aim: { x: number; y: number }) => void, self?: string) {
    // Leaving the gun: whoever manned it lets go and goes back to their hex.
    if (this.manned && (guns.length === 0 || this.manned !== self)) {
      this.renderer.setManning(this.manned, null);
      this.manned = null;
    }
    if (guns.length > 0 && self) this.manned = self;
    // A cannon nobody mans now swings back square.
    for (const id of [...this.cannonAims.keys()]) if (!guns.some((g) => g.station.id === id)) this.cannonAims.delete(id);
    this.guns = guns;
    this.fire = fire;
    if (this.drawing && !guns.some((g) => g.station.id === this.drawing!.station.id)) this.drawing = null;
  }

  /** How far her bow is off her course now (radians, to starboard +): see HEADING. */
  private turned = 0;
  private heading(): number {
    if (!this.voyage || REDUCED_MOTION) return 0;
    const at = this.now() + HEADING.LEAD;
    const across = (leeway(this.voyage.steers, at + 60) - leeway(this.voyage.steers, at - 60)) / 0.12;
    // A lane's turn eases in and out (drift.ts leeway): it carries her across fastest halfway, at 1.5 lanes over its time.
    const fastest = (1.5 * LANE) / (LANE_MS / 1000);
    return Math.max(-HEADING.MAX, Math.min(HEADING.MAX, (across / fastest) * HEADING.MAX));
  }
  /** Swing a world point round the middle of her deck by `by` (radians): the sea as it looks with her bow `by` off her course. */
  private swing<T extends { x: number; z: number }>(p: T, by: number): T {
    if (by === 0) return p;
    const [dx, dz] = [p.x - this.middle.x, p.z - this.middle.z];
    const [c, s] = [Math.cos(by), Math.sin(by)];
    p.x = this.middle.x + dx * c + dz * s;
    p.z = this.middle.z - dx * s + dz * c;
    return p;
  }
  /** Where a point of the sea (in her frame) is drawn: swung round by her heading. */
  private seaAt(at: { x: number; y: number }): { x: number; z: number } {
    return this.swing(worldOf(this.v!, at), this.turned);
  }

  /** A point on the water under the pointer, in the ship's frame; null off the water or the canvas. */
  private frameAt(client: { x: number; y: number }): { x: number; y: number } | null {
    const canvas = this.renderer.canvas;
    if (!this.camera || !this.v) return null;
    const box = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((client.x - box.left) / box.width) * 2 - 1, -((client.y - box.top) / box.height) * 2 + 1);
    this.ray.setFromCamera(ndc, this.camera);
    const hit = this.ray.ray.intersectPlane(this.sea, new THREE.Vector3());
    if (!hit) return null;
    // The sea as drawn is swung round by her heading (`turned`): back to the rules' own frame.
    this.swing(hit, -this.turned);
    const mid = framePage(this.v, { x: 0, y: 0 });
    return { x: hit.x / SQRT3 - mid.x, y: mid.y - hit.z / SQRT3 };
  }

  /** The gun the pointer is on the side of, with where the shot would land: in reach, drawn `share` of the way. */
  private aimed(share = 1): { gun: { station: Station; ready: boolean }; land: { x: number; y: number } } | null {
    if (!this.v || !this.pointer) return null;
    const p = this.pointer;
    // Only out over the water beside her, on the gun's own side.
    if (Math.abs(p.x) <= hullOf(this.v).widthAt(Math.max(-hullOf(this.v).aft, Math.min(hullOf(this.v).fore, p.y)))) return null;
    const gun = this.guns.find((g) => g.station.side * p.x > 0);
    if (!gun) return null;
    const from = shipFrame(this.v, gun.station.pos);
    const [dx, dy] = [p.x - from.x, p.y - from.y];
    const far = Math.hypot(dx, dy);
    if (!(far > 0)) return null;
    const def = STATIONS[gun.station.kind];
    const reach = Math.min(far, def.farReach ?? def.reach ?? far) * share;
    return { gun, land: { x: from.x + (dx / far) * reach, y: from.y + (dy / far) * reach } };
  }

  /** Where a point of a gun's swivel is in the world (x outboard along the barrel, y up, from the top of its post). */
  private onSwivel(station: Station, x: number, y: number): THREE.Vector3 {
    const swivel = this.models.get(station.id)?.userData.swivel as THREE.Object3D | undefined;
    if (!swivel) return new THREE.Vector3();
    swivel.updateWorldMatrix(true, false);
    return new THREE.Vector3(station.side * x, y, 0).applyMatrix4(swivel.matrixWorld);
  }

  /** Where a gun's muzzle is, in the world: out over the rail along its barrel, at its height. */
  private muzzle(station: Station): THREE.Vector3 {
    if (station.kind === "cannon") {
      const model = this.models.get(station.id);
      const bore = model?.userData.bore as THREE.Object3D | undefined;
      if (bore && model?.userData.muzzle) return bore.localToWorld((model.userData.muzzle as THREE.Vector3).clone());
    }
    return this.onSwivel(station, 0.95, 0.16);
  }

  /**
   * Turn a gun to point along `dx, dz` (world), no further round than it goes; and stand whoever mans it behind its
   * handle, facing down the barrel.
   */
  private train(station: Station, dx: number, dz: number) {
    if (station.kind === "cannon") return this.trainCannon(station, dx, dz);
    const swivel = this.models.get(station.id)?.userData.swivel as THREE.Object3D | undefined;
    if (!swivel) return;
    // Its barrel lies along +x to starboard, -x to port; turned by `turn` about the post it points (side cos, -side sin).
    const s = station.side;
    const turn = Math.max(-SWIVEL_MAX, Math.min(SWIVEL_MAX, Math.atan2(-dz * s, dx * s)));
    swivel.rotation.y += (turn - swivel.rotation.y) * 0.35;
    this.pointing.set(s * Math.cos(swivel.rotation.y), 0, -s * Math.sin(swivel.rotation.y));
    if (!this.manned) return;
    const at = this.onSwivel(station, MAN_AT, 0).setY(this.v ? deckTop(this.v, station.pos) : DECK_TOP);
    this.renderer.setManning(this.manned, { at, face: Math.atan2(this.pointing.x, this.pointing.z) });
  }

  /**
   * A cannon your hero mans, trained to point along `dx, dz` (its turntable eases round: trainCannons); and they stand
   * behind its breech, weapon put away, hands out to it, facing down the barrel.
   */
  private trainCannon(station: Station, dx: number, dz: number) {
    const model = this.models.get(station.id);
    if (!model) return;
    this.cannonAims.set(station.id, { x: model.position.x + dx, z: model.position.z + dz });
    const pivot = model.userData.pivot as THREE.Object3D | undefined;
    if (!this.manned || !pivot) return;
    pivot.updateWorldMatrix(true, false);
    const at = pivot.localToWorld(new THREE.Vector3(-station.side * CANNON_MAN_AT, 0, 0)).setY(this.v ? deckTop(this.v, station.pos) : DECK_TOP);
    const turn = pivot.rotation.y;
    this.renderer.setManning(this.manned, { at, face: Math.atan2(station.side * Math.cos(turn), -station.side * Math.sin(turn)) });
  }

  /** The share of the way a shot held down since `since` would fly. */
  private drawn(since: number): number {
    return Math.max(DRAW_MIN, Math.min(1, (performance.now() - since) / DRAW_MS));
  }

  private aimTick(clock: number) {
    // (A cannon is not drawn back: it fires where it is aimed.)
    const share = this.drawing && this.drawing.station.kind !== "cannon" ? this.drawn(this.drawing.since) : 1;
    const aimed = this.aimed(share);
    // The gun your hero mans follows the aim (or lies straight out over the rail with nothing aimed at), and they
    // turn with it at its handle.
    const gun = this.drawing ? this.guns.find((g) => g.station.id === this.drawing!.station.id) : (aimed?.gun ?? this.guns[0]);
    if (gun && this.v) {
      const to = aimed && aimed.gun.station.id === gun.station.id ? this.seaAt(aimed.land) : null;
      const from = this.models.get(gun.station.id)?.position;
      if (to && from) this.train(gun.station, to.x - from.x, to.z - from.z);
      else this.train(gun.station, gun.station.side, 0);
    }
    const showing = aimed && (!this.drawing || aimed.gun.station.id === this.drawing.station.id);
    if (!showing || !this.v) {
      this.aim.hide();
      this.power.hidden = true;
      return;
    }
    // The reticle sits where the pointer aims (in reach); the arc out to it shows only while a shot is drawn back,
    // filling from the gun toward it as the power builds (and the shot lands where it has filled to).
    const target = this.aimed(1)?.land ?? aimed.land;
    const land = this.seaAt(target);
    // (A cannon's arc shows whole while it is loaded: there is nothing to draw back.)
    const fill = aimed.gun.station.kind === "cannon" ? (aimed.gun.ready ? 1 : 0) : this.drawing ? share : 0;
    this.aim.set(this.muzzle(aimed.gun.station), new THREE.Vector3(land.x, SEA_TOP, land.z), aimed.gun.ready || !!this.drawing, fill);
    this.aim.update(clock);
    // The power bar, by the pointer, while a shot is drawn.
    this.power.hidden = !this.drawing || this.drawing.station.kind === "cannon";
    if (this.drawing && this.pointer) {
      const box = this.renderer.canvas.getBoundingClientRect();
      this.power.style.left = `${this.pointer.client.x - box.left}px`;
      this.power.style.top = `${this.pointer.client.y - box.top + 26}px`;
      (this.power.firstElementChild as HTMLElement).style.width = `${share * 100}%`;
      this.power.classList.toggle("full", share >= 1);
    }
  }

  private onMove = (e: PointerEvent) => {
    const frame = this.frameAt({ x: e.clientX, y: e.clientY });
    this.pointer = frame ? { ...frame, client: { x: e.clientX, y: e.clientY } } : null;
  };

  private onDown = (e: PointerEvent) => {
    if (e.button !== 0 || e.target !== this.renderer.canvas || this.guns.length === 0) return;
    this.onMove(e);
    const aimed = this.aimed();
    if (!aimed || !aimed.gun.ready) return;
    // The press is the gun's: drawing the harpoon back, not a walk or a pan of the map.
    e.stopPropagation();
    e.preventDefault();
    // A cannon is not drawn back: it fires the moment it is pressed, where it is aimed (and its letting go is swallowed).
    if (aimed.gun.station.kind === "cannon" && this.v) {
      // (Just fired, before the room has said so: not loaded, whatever the view still thinks.)
      if (performance.now() - (this.firedAt.get(aimed.gun.station.id) ?? -Infinity) < FIRED_HOLD_MS) return;
      this.firedAt.set(aimed.gun.station.id, performance.now());
      this.loaded.delete(aimed.gun.station.id);
      const from = shipFrame(this.v, aimed.gun.station.pos);
      this.fire?.(aimed.gun.station, { x: aimed.land.x - from.x, y: aimed.land.y - from.y });
      this.swallowUp = e.pointerId;
      return;
    }
    this.drawing = { station: aimed.gun.station, since: performance.now(), pointerId: e.pointerId };
  };

  private swallowUp: number | null = null;
  private onUp = (e: PointerEvent) => {
    if (this.swallowUp === e.pointerId) {
      this.swallowUp = null;
      e.stopPropagation();
      e.preventDefault();
      return;
    }
    const drawing = this.drawing;
    if (!drawing || e.pointerId !== drawing.pointerId) return;
    e.stopPropagation();
    e.preventDefault();
    this.drawing = null;
    if (e.type === "pointercancel" || !this.v) return;
    this.onMove(e);
    const aimed = this.aimed(this.drawn(drawing.since));
    if (!aimed || aimed.gun.station.id !== drawing.station.id) return;
    const from = shipFrame(this.v, drawing.station.pos);
    const land = this.seaAt(aimed.land);
    // A harpoon is seen flying at once (its strike is told after); a cannon's shot is played when the room says it
    // was fired (events), with what it hit.
    if (drawing.station.kind === "harpoon") this.shoot(drawing.station, new THREE.Vector3(land.x, SEA_TOP, land.z), true);
    this.fire?.(drawing.station, { x: aimed.land.x - from.x, y: aimed.land.y - from.y });
  };

  /**
   * Whoever stands at the helm while she sails takes the wheel: their weapon put away, both hands on its spokes,
   * stood behind it facing her bow. The wheel turns with her heading as she comes round into a lane.
   */
  private helmsmen = new Set<string>();
  private helmTick() {
    if (!this.v) return;
    const helm = stationsOn(this.v).find((s) => s.kind === "helm");
    const model = helm && this.models.get(helm.id);
    if (!helm || !model) return;
    (model.userData.wheel as THREE.Object3D | undefined)?.rotation.set(0, 0, -this.turned * HELM_SPIN);
    const at = this.running ? this.units.filter((u) => !u.down && u.side === "hero" && u.pos.q === helm.pos.q && u.pos.r === helm.pos.r) : [];
    const now = new Set(at.map((u) => u.id));
    for (const id of this.helmsmen) if (!now.has(id)) this.renderer.setManning(id, null);
    // (Her bow is toward -z: behind the wheel is +z of it.)
    for (const id of now) this.renderer.setManning(id, { at: new THREE.Vector3(model.position.x, model.position.y, model.position.z + HELM_STAND), face: Math.PI });
    this.helmsmen = now;
  }

  /** The reload rings over the guns: how far each line is hauled in, from when it was loosed to when it is ready. */
  private reloadTick(camera: THREE.Camera) {
    if (!this.v || !this.voyage) return;
    const now = this.now();
    const reload = STATIONS.harpoon.reload;
    for (const station of stationsOn(this.v)) {
      if (station.kind !== "harpoon") continue;
      const left = (this.voyage.ready[station.id] ?? 0) - now;
      let shown = this.reloads.get(station.id);
      if (left <= 0 || this.voyage.outcome) {
        if (shown) shown.group.visible = false;
        continue;
      }
      if (!shown) {
        const group = new THREE.Group();
        const back = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.28, 24), new THREE.MeshBasicMaterial({ color: "#1c0d0e", transparent: true, opacity: 0.7, depthWrite: false }));
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.28, 24, 1, 0, 0.01), new THREE.MeshBasicMaterial({ color: "#f6e2a1", transparent: true, opacity: 0.95, depthWrite: false }));
        ring.position.z = 0.001;
        group.add(back, ring);
        group.renderOrder = 4;
        this.group.add(group);
        shown = { group, ring };
        this.reloads.set(station.id, shown);
      }
      const done = Math.max(0, Math.min(1, 1 - left / reload));
      // Filled round from the top, clockwise, as the line comes in.
      shown.ring.geometry.dispose();
      shown.ring.geometry = new THREE.RingGeometry(0.2, 0.28, 24, 1, Math.PI / 2 - done * Math.PI * 2, done * Math.PI * 2);
      shown.group.visible = true;
      const model = this.models.get(station.id);
      if (model) shown.group.position.copy(model.position).add(new THREE.Vector3(0, 1.45, 0));
      shown.group.quaternion.copy(camera.quaternion);
    }
  }

  /** Loose a harpoon from a gun's muzzle toward `to` (a world point on the water). */
  private shoot(station: Station, to: THREE.Vector3, mine: boolean): HarpoonShot {
    this.shots.get(station.id) && this.endShot(this.shots.get(station.id)!);
    const from = this.muzzle(station);
    const bolt = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.7, 5), BOLT);
    shaft.rotation.x = Math.PI / 2;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 5), BOLT_TIP);
    tip.rotation.x = Math.PI / 2;
    tip.position.z = 0.42;
    for (const s of [-1, 1]) {
      const barb = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.14), BOLT_TIP);
      barb.position.set(s * 0.06, 0, 0.27);
      barb.rotation.y = -s * 0.5;
      bolt.add(barb);
    }
    bolt.add(shaft, tip);
    bolt.position.copy(from);
    const rope = new THREE.Line(new THREE.BufferGeometry().setFromPoints([from, from]), ROPE);
    rope.frustumCulled = false;
    this.group.add(bolt, rope);
    const far = Math.hypot(to.x - from.x, to.z - from.z);
    const shot: HarpoonShot = { station, mine, from, to: to.clone(), flight: FLIGHT.base + far * FLIGHT.perUnit, t: 0, phase: "fly", readyAt: this.now() + STATIONS.harpoon.reload, span: BACK_S, at: from.clone(), bolt, rope };
    this.shots.set(station.id, shot);
    sounds.sea("harpoon", { x: from.x, z: from.z });
    return shot;
  }

  /** What a gun's shot struck, from the server: `n` hauled in (`haul`), a line made fast in `n`, or nothing. */
  private struck(shot: HarpoonShot, n: number | undefined, haul: boolean) {
    shot.result = { ...(n !== undefined ? { n } : {}), haul };
    const model = n !== undefined ? this.adrift.get(n) : undefined;
    if (!model) return;
    // The bolt goes to it where it is now, and a catch is kept from the sea's drawing until it is aboard.
    shot.catch = model;
    if (haul) this.reeling.add(n!);
  }

  /** The `harpooned` events of an update: your own shot told what it struck, anyone else's shot played whole. */
  events(events: ZoneEvent[], self: string | undefined) {
    if (!this.v) return;
    for (const ev of events) {
      // A cannon fired on something coming down on her: the shot, and what it did when it gets there.
      if (ev.t === "blasted") {
        const station = stationsOn(this.v).find((s) => s.id === ev.station);
        if (!station) continue;
        const n = ev.n;
        const model = n === undefined ? undefined : this.adrift.get(n);
        const gone = ev.sunk ? "sunk" : ev.broke ? "broke" : null;
        if (gone && n !== undefined) this.doomed.add(n);
        // Its pieces are not seen until the ball has burst it.
        for (const p of ev.broke ?? []) this.unborn.add(p);
        // Where the ball goes: what it hit, or the spot it was fired at (and into the sea).
        const from = shipFrame(this.v, station.pos);
        const spot = ev.aim ? this.seaAt({ x: from.x + ev.aim.x, y: from.y + ev.aim.y }) : null;
        const to = model ? model.position.clone().setY(SEA_TOP + 0.3) : spot ? new THREE.Vector3(spot.x, SEA_TOP, spot.z) : null;
        if (n !== undefined && SEA_THINGS[ev.kind as SeaThingId]?.blast) this.aimedAt.add(n);
        const landed = () => {
          if (n !== undefined && this.aimedAt.delete(n) && this.blowups.has(n)) return this.blowUp(this.blowups.get(n)!);
          if (n !== undefined) return this.blasted(n, gone);
          if (!to) return;
          const spout = plunge(to.clone().setY(SEA_TOP));
          this.group.add(spout.group);
          this.bursts.push(spout);
          sounds.sea("splash", { x: to.x, z: to.z }, 4);
        };
        if (to) this.fireCannon(station, to, landed);
        else landed();
        continue;
      }
      // A cannon fired in a fight, at someone in the water.
      if (ev.t === "cannon") {
        const station = stationsOn(this.v).find((s) => s.id === ev.station);
        const at = this.renderer.whereIs(ev.target);
        if (station && at) this.fireCannon(station, new THREE.Vector3(at.x, SEA_TOP + 0.4, at.z));
        continue;
      }
      // Powder gone up: at once, or when the ball or harpoon on its way to it gets there.
      // A body emptied on her deck is put over the side: a splash in the water beside her, abreast of where it lay.
      if (ev.t === "cleared_body") {
        const lay = hexToWorld(ev.pos);
        const over = this.overTheRail(new THREE.Vector3(lay.x, DECK_TOP, lay.z)).setY(SEA_TOP);
        const spray = splash(over, false);
        this.group.add(spray.group);
        this.bursts.push(spray);
        sounds.sea("splash", { x: over.x, z: over.z }, -2, 0.25);
        continue;
      }
      // Something beside her crushed her hull itself (a Kraken's Crushing Hold): her timbers crack where it holds her.
      if (ev.t === "hull_crushed") {
        const at = this.renderer.whereIs(ev.id);
        if (at) {
          this.holed(new THREE.Vector3(at.x, SEA_TOP, at.z));
          sounds.sea("strike", { x: at.x, z: at.z });
        }
        continue;
      }
      if (ev.t === "blew_up") {
        this.doomed.add(ev.n);
        for (const n of ev.caught) this.doomed.add(n);
        if (this.aimedAt.has(ev.n)) this.blowups.set(ev.n, ev);
        else this.blowUp(ev);
        continue;
      }
      // Raiders come over her rail: each springs up from her side, by the water, onto the deck where it lands.
      if (ev.t === "boarded" && ev.what === "board") {
        for (const id of ev.units) this.renderer.arriveFrom(id, (lands) => this.overTheRail(lands));
        continue;
      }
      if (ev.t !== "harpooned") continue;
      const station = stationsOn(this.v).find((s) => s.id === ev.station);
      if (!station) continue;
      const haul = !!ev.haul && ev.haul.length > 0;
      if (ev.n !== undefined && SEA_THINGS[ev.kind as SeaThingId]?.blast) this.aimedAt.add(ev.n);
      const pending = this.shots.get(station.id);
      if (ev.id === self && pending && pending.mine && !pending.result) {
        this.struck(pending, ev.n, haul);
        continue;
      }
      // Someone else's (or yours, from another tab): loosed now along their aim.
      const from = shipFrame(this.v, station.pos);
      const end = this.seaAt({ x: from.x + ev.aim.x, y: from.y + ev.aim.y });
      this.struck(this.shoot(station, new THREE.Vector3(end.x, SEA_TOP, end.z), false), ev.n, haul);
    }
  }

  /** Where a bolt is `k` of the way along its flight's arc, and which way it points. */
  private alongArc(shot: HarpoonShot, k: number, out: THREE.Vector3): THREE.Vector3 {
    const reach = Math.hypot(shot.to.x - shot.from.x, shot.to.z - shot.from.z);
    const high = 0.25 + reach * 0.16;
    out.copy(shot.from).lerp(shot.to, k);
    out.y += high * 4 * k * (1 - k);
    return out;
  }

  private shotsTick(dt: number) {
    for (const shot of [...this.shots.values()]) {
      shot.t += dt;
      const p = shot.bolt.position;
      const muzzle = this.muzzle(shot.station);
      if (shot.phase === "fly") {
        // Homing on what it struck, once that is known: it is struck where it is.
        if (shot.catch) shot.to.copy(shot.catch.position).setY(SEA_TOP + 0.15);
        const k = Math.min(1, shot.t / shot.flight);
        const ahead = this.alongArc(shot, Math.min(1, k + 0.02), new THREE.Vector3());
        this.alongArc(shot, k, p);
        if (ahead.distanceToSquared(p) > 1e-6) shot.bolt.lookAt(ahead);
        if (k >= 1) this.arrive(shot);
      } else if (shot.phase === "wait") {
        if (shot.result) this.arrive(shot);
        else if (shot.t > WAIT_S) {
          shot.result = { haul: false };
          this.arrive(shot);
        }
      } else if (shot.phase === "haul") {
        // Hauled in to the gun, skimming the water and lifted out of it at the last.
        const k = Math.min(1, shot.t / shot.span);
        const e = k * k * (3 - 2 * k);
        p.copy(shot.at).lerp(muzzle, e);
        p.y += Math.sin(Math.PI * e) * 0.35;
        if (shot.catch) {
          shot.catch.position.copy(p).add(new THREE.Vector3(0, -0.15, 0));
          shot.catch.rotation.y += dt * 4;
          shot.catch.scale.setScalar(1 - 0.5 * Math.max(0, e - 0.7) / 0.3);
        }
        shot.bolt.lookAt(shot.at.x, shot.at.y, shot.at.z);
        if (k >= 1) {
          // Aboard: into the hold.
          sounds.sea("haul", { x: muzzle.x, z: muzzle.z });
          this.endShot(shot);
          continue;
        }
      } else if (shot.phase === "hold") {
        if (shot.catch) p.copy(shot.catch.position).setY(SEA_TOP + 0.15);
        // Made fast in something that wants another line (wreckage): the harpoon stays in it, its line out to the
        // gun (`tetherTick`) until the next one hauls it in. With nothing to stay in, it comes back.
        if (shot.t > HOLD_S) {
          if (shot.catch && this.adrift.has(shot.result?.n ?? -1)) {
            this.stick(shot);
            continue;
          }
          this.backFrom(shot);
        }
      } else {
        const k = Math.min(1, shot.t / shot.span);
        p.copy(shot.at).lerp(muzzle, k);
        p.y += Math.sin(Math.PI * k) * 0.2;
        if (k >= 1) {
          this.endShot(shot);
          continue;
        }
      }
      // The line from the gun to the bolt, made fast at its tail.
      const tail = shot.bolt.localToWorld(new THREE.Vector3(0, 0, -0.35));
      const line = shot.rope.geometry.getAttribute("position") as THREE.BufferAttribute;
      line.setXYZ(0, muzzle.x, muzzle.y, muzzle.z);
      line.setXYZ(1, tail.x, tail.y, tail.z);
      line.needsUpdate = true;
    }
  }

  /** The bolt at the end of its flight: it strikes what it struck (a thwack, a splash of spray), or the water. */
  private arrive(shot: HarpoonShot) {
    if (!shot.result) {
      shot.phase = "wait";
      shot.t = 0;
      return;
    }
    const at = shot.bolt.position;
    const where = { x: at.x, z: at.z };
    const spray = splash(at.clone().setY(SEA_TOP), false);
    this.group.add(spray.group);
    this.bursts.push(spray);
    // Into a powder keg: it goes up, and the line comes back with nothing on it.
    const n = shot.result.n;
    if (n !== undefined && this.aimedAt.has(n)) {
      this.aimedAt.delete(n);
      const up = this.blowups.get(n);
      if (up) this.blowUp(up);
      this.backFrom(shot);
      return;
    }
    if (shot.result.n !== undefined && shot.catch) {
      // A thwack: it bites, and what it bit jolts.
      audio.play(["impact.ranged"], { at: where });
      sounds.sea("splash", where, -4);
      shot.catch.scale.setScalar(1.25);
      setTimeout(() => shot.catch?.scale.setScalar(1), 120);
      shot.at.copy(at);
      shot.t = 0;
      shot.phase = shot.result.haul ? "haul" : "hold";
      // A catch comes in for as long as the gun takes to load again: it is aboard as the gun is ready.
      if (shot.phase === "haul") shot.span = Math.max(HAUL_MIN_S, this.lineLeft(shot));
      return;
    }
    sounds.sea("splash", where);
    this.backFrom(shot);
  }

  /** Leave a shot's harpoon stuck in what it struck: it rides with it, and the shot is over. */
  private stick(shot: HarpoonShot) {
    shot.catch!.attach(shot.bolt);
    this.group.remove(shot.rope);
    shot.rope.geometry.dispose();
    if (this.shots.get(shot.station.id) === shot) this.shots.delete(shot.station.id);
  }

  /**
   * A line from a harpoon gun out to whatever is held on harpoons and wants more to bring in (voyage `held`), sagging
   * toward the water: so it is plain the first one took, and that another will haul it aboard.
   */
  private tethers = new Map<number, THREE.Line>();
  private tetherTick() {
    const [v, voyage] = [this.v, this.voyage];
    const held = voyage?.held ?? {};
    for (const [n, line] of this.tethers) {
      if (held[n] && this.adrift.has(n) && !this.reeling.has(n)) continue;
      this.group.remove(line);
      line.geometry.dispose();
      this.tethers.delete(n);
    }
    if (!v) return;
    for (const [key, lines] of Object.entries(held)) {
      const n = Number(key);
      const model = this.adrift.get(n);
      if (!model || lines <= 0 || this.reeling.has(n) || this.shots.size > 0 && [...this.shots.values()].some((s) => s.result?.n === n && s.phase !== "hold")) continue;
      const side = model.position.x >= this.middle.x ? 1 : -1;
      const gun = stationsOn(v).find((s) => s.kind === "harpoon" && s.side === side);
      if (!gun) continue;
      let line = this.tethers.get(n);
      if (!line) {
        line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: TETHER_POINTS }, () => new THREE.Vector3())), ROPE);
        line.frustumCulled = false;
        this.group.add(line);
        this.tethers.set(n, line);
      }
      const [a, b] = [this.muzzle(gun), model.position.clone().setY(SEA_TOP + 0.15)];
      const points = line.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < TETHER_POINTS; i++) {
        const k = i / (TETHER_POINTS - 1);
        const at = a.clone().lerp(b, k);
        at.y -= Math.sin(Math.PI * k) * 0.35;
        points.setXYZ(i, at.x, Math.max(SEA_TOP + 0.02, at.y), at.z);
      }
      points.needsUpdate = true;
    }
  }

  private backFrom(shot: HarpoonShot) {
    shot.at.copy(shot.bolt.position);
    shot.t = 0;
    shot.phase = "back";
    shot.span = Math.max(BACK_S * 0.5, this.lineLeft(shot));
  }

  /** How long until a shot's gun is loaded again, in seconds: from the server's word once it has come, else from when it was loosed. */
  private lineLeft(shot: HarpoonShot): number {
    const ready = this.voyage?.ready[shot.station.id];
    const at = ready !== undefined && ready > shot.readyAt - STATIONS.harpoon.reload ? ready : shot.readyAt;
    return Math.max(0, (at - this.now()) / 1000);
  }

  private endShot(shot: HarpoonShot) {
    this.group.remove(shot.bolt, shot.rope);
    shot.rope.geometry.dispose();
    if (shot.result?.haul && shot.result.n !== undefined) {
      this.reeling.delete(shot.result.n);
      const model = this.adrift.get(shot.result.n);
      if (model) {
        this.group.remove(model);
        this.adrift.delete(shot.result.n);
      }
    }
    if (this.shots.get(shot.station.id) === shot) this.shots.delete(shot.station.id);
  }

  /**
   * The sounds of what the sea brought since the last word from the map's room, from what changed in it: each rock
   * that struck her booms through the hull,
   * and anything that comes up out of the water to join a fight breaks the surface. Nothing on first coming aboard.
   */
  private hear(was: VoyageState, now: VoyageState, unitsWere: Unit[], units: Unit[]) {
    const spot = (n: number) => {
      const p = this.adrift.get(n)?.position;
      return p ? { x: p.x, z: p.z } : { x: this.middle.x, z: this.middle.z };
    };
    // Through: the ship's bell, ding ding, from her stern.
    if (!was.outcome && now.outcome === "through") sounds.sea("bell", { x: this.middle.x, z: this.middle.z + 2 });
    // (A thing harpooned is heard with its shot, as the bolt strikes it and as it comes over the rail: `shotsTick`.)
    // (One already seen meeting her here has been heard: foresee.)
    // (A raft sunk by a cannon is heard with its shot: blasted.)
    // (Powder is heard going up: blowUp.)
    const powder = (n: number) => !!SEA_THINGS[this.adrift.get(n)?.userData.kind as SeaThingId]?.blast;
    for (const n of now.struck) if (!was.struck.includes(n) && !this.foreseen.has(n) && !this.doomed.has(n) && !powder(n)) sounds.sea("strike", spot(n));
    const known = new Set(unitsWere.map((u) => u.id));
    for (const u of units) if (u.side === "enemy" && !known.has(u.id)) sounds.sea("breach", hexToWorld(u.pos));
  }

  /**
   * A rock stove into her side by `at` (where it was in the water): the view jolts, timbers crack, and planks and
   * splinters burst off her hull where it struck.
   */
  private holed(at: THREE.Vector3) {
    const ship = this.ship;
    if (!ship) return;
    this.renderer.shake(ROCK_JOLT.by, ROCK_JOLT.seconds);
    const where = { x: at.x, z: at.z };
    audio.play(["zone.crate_break"], { at: where, gainDb: 6 });
    // The spot on her side nearest it (her own frame is turned about: along her is the map's -z from her middle).
    const along = Math.max(ship.lines.aft + 0.3, Math.min(ship.lines.fore - 0.3, this.middle.z - at.z));
    const side = at.x >= this.middle.x ? 1 : -1;
    const high = (DECK_TOP - SEA_TOP) * 0.55;
    const x = this.middle.x + side * ship.lines.sideAt(along, high);
    const hit = new THREE.Vector3(x, SEA_TOP + high, this.middle.z - along);
    const burst = splinters(hit, new THREE.Vector3(side, 0, 0));
    this.group.add(burst.group);
    this.bursts.push(burst);
  }

  /**
   * A cannon fired from `station` at `to` (a world point): smoke and a kick at the muzzle, a boom, and the ball out on
   * a shallow arc; `hit` when it gets there. Any cannon shot, in a fight or at something coming down on her.
   */
  private readonly smoke = new GunSmoke();
  private readonly recoils = new Recoils();
  private balls: { mesh: THREE.Mesh; from: THREE.Vector3; to: THREE.Vector3; t: number; flight: number; hit?: () => void; wisp: number }[] = [];
  private readonly smokeDrift = new THREE.Vector3();
  fireCannon(station: Station, to: THREE.Vector3, hit?: () => void) {
    const model = this.models.get(station.id);
    if (!model) return hit?.();
    // Trained on what it fires at (as far as it turns), the ball leaving its own muzzle that way.
    const pivot = model.userData.pivot as THREE.Object3D | undefined;
    if (pivot) {
      pivot.rotation.y = this.trainFor(station, model, to);
      model.updateMatrixWorld(true);
    }
    const turn = pivot?.rotation.y ?? 0;
    const out = new THREE.Vector3(station.side * Math.cos(turn), 0, -station.side * Math.sin(turn));
    const bore = model.userData.bore as THREE.Object3D | undefined;
    const from = bore && model.userData.muzzle ? bore.localToWorld((model.userData.muzzle as THREE.Vector3).clone()) : model.position.clone().add(new THREE.Vector3(station.side * CANNON_MUZZLE.x, CANNON_MUZZLE.y, 0));
    sounds.sea("cannon", { x: from.x, z: from.z });
    // Fired: its match is out until it is loaded again.
    this.loaded.delete(station.id);
    this.firedAt.set(station.id, performance.now());
    // The boom, the flash, the kick and the smoke, all on the one frame.
    const touch = bore && model.userData.touch ? bore.localToWorld((model.userData.touch as THREE.Vector3).clone()) : undefined;
    this.smoke.fire(from, out, touch);
    this.recoils.fire(model, CANNON_RECOIL);
    this.renderer.shake(0.12, 0.3);
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(BALL.size, 10, 8), BOLT);
    // Hot from the gun: a dull red glow on it, so it is seen against a dark sea.
    const glow = new THREE.Sprite(EMBER_LOOK);
    glow.scale.setScalar(BALL.size * 5);
    mesh.add(glow);
    mesh.position.copy(from);
    this.group.add(mesh);
    this.balls.push({ mesh, from, to: to.clone(), t: 0, flight: BALL.flight + from.distanceTo(to) * BALL.perUnit, hit, wisp: 0 });
  }
  private ballsTick(dt: number) {
    this.balls = this.balls.filter((b) => {
      b.t += dt;
      const k = Math.min(1, b.t / b.flight);
      b.mesh.position.copy(b.from).lerp(b.to, k);
      b.mesh.position.y += Math.sin(Math.PI * k) * (BALL.rise + b.from.distanceTo(b.to) * BALL.risePerUnit);
      // A thin trail of smoke behind it.
      b.wisp -= dt;
      if (b.wisp <= 0) {
        b.wisp = BALL.wisp;
        this.smoke.trail(b.mesh.position);
      }
      if (k < 1) return true;
      this.group.remove(b.mesh);
      b.hit?.();
      return false;
    });
  }

  /**
   * Something adrift a cannonball struck (`blasted`): splinters fly off it; sunk, it breaks up and goes down with
   * whoever was on it, slowly, with spray, and is gone.
   */
  private doomed = new Set<number>();
  /** Pieces a wreck will burst into, not shown until the ball that bursts it lands. */
  private unborn = new Set<number>();
  private blasted(n: number, gone: "sunk" | "broke" | null) {
    // (Burst: its pieces are seen from now, whatever is left to show of it.)
    if (gone === "broke") this.unborn.clear();
    const model = this.adrift.get(n);
    if (!model) return;
    const sunk = gone !== null;
    const at = model.position.clone().setY(SEA_TOP + 0.25);
    const away = new THREE.Vector3(Math.sign(at.x - this.middle.x) || 1, 0, 0);
    for (let i = 0; i < (sunk ? 2 : 1); i++) {
      const bits = splinters(at, away);
      this.group.add(bits.group);
      this.bursts.push(bits);
    }
    audio.play(["zone.crate_break"], { at: { x: at.x, z: at.z }, gainDb: sunk ? 6 : 2 });
    const spray = splash(at.clone().setY(SEA_TOP), false);
    this.group.add(spray.group);
    this.bursts.push(spray);
    if (!sunk) return;
    // Blown apart: gone at once in the burst, its pieces adrift where it was (the sea's own drawing has them now).
    if (gone === "broke") {
      this.group.remove(model);
      this.adrift.delete(n);
      this.doomed.delete(n);
      return;
    }
    // Down she goes: lower and lower, listing, until under.
    let age = 0;
    const tilt = (Math.random() - 0.5) * 0.8;
    this.bursts.push({
      group: new THREE.Group(),
      step: (dt) => {
        age += dt;
        model.position.y = SEA_TOP - age * 0.55;
        model.rotation.z = tilt * Math.min(1, age);
        model.rotation.x = 0.4 * Math.min(1, age);
        if (age < RAFT_SINK_S) return true;
        this.group.remove(model);
        this.adrift.delete(n);
        this.doomed.delete(n);
        return false;
      },
    });
  }

  /** Kegs a ball or a harpoon is on its way to: one that goes up (blew_up) waits in `blowups` until it gets there. */
  private readonly aimedAt = new Set<number>();
  private readonly blowups = new Map<number, Extract<ZoneEvent, { t: "blew_up" }>>();
  /** Kegs already seen going up here (against her side: foresee), not to be shown going up twice. */
  private readonly blownUp = new Set<number>();
  /** The light the fireballs throw: always in the scene, at nothing until one goes up (render/fireball.ts). */
  private readonly flare = fireLight();

  /**
   * Powder gone up (blew_up): a fireball where it was, and, if it was against her side, her hull holed; whatever it
   * took with it is blown apart and gone (a wreck's pieces are the sea's own to draw from now).
   */
  private blowUp(ev: Extract<ZoneEvent, { t: "blew_up" }>) {
    this.blowups.delete(ev.n);
    const model = this.adrift.get(ev.n);
    const spot = this.seaAt(ev);
    const at = model ? model.position.clone() : new THREE.Vector3(spot.x, SEA_TOP, spot.z);
    if (!this.blownUp.delete(ev.n)) this.flareUp(at, ev.hull > 0);
    if (model) {
      this.group.remove(model);
      this.adrift.delete(ev.n);
    }
    this.doomed.delete(ev.n);
    for (const n of ev.caught) {
      this.blasted(n, "broke");
      this.doomed.delete(n);
    }
  }

  /** A fireball at `at` (a world point on the water), with its boom and a jolt; `holed`: it was against her side. */
  private flareUp(at: THREE.Vector3, holed: boolean) {
    const ball = fireball(at.clone().setY(SEA_TOP), 1, this.flare);
    this.group.add(ball.group);
    this.bursts.push(ball);
    const spray = plunge(at.clone().setY(SEA_TOP));
    this.group.add(spray.group);
    this.bursts.push(spray);
    sounds.sea("blast", { x: at.x, z: at.z });
    const near = Math.hypot(at.x - this.middle.x, at.z - this.middle.z);
    this.renderer.shake(holed ? ROCK_JOLT.by * 1.6 : Math.max(0.1, 0.45 - near * 0.03), holed ? ROCK_JOLT.seconds * 1.3 : 0.4);
    if (holed) this.holed(at);
  }

  /** Where someone coming aboard to land at `lands` springs from: her side abreast of it, low by the water. */
  private overTheRail(lands: THREE.Vector3): THREE.Vector3 {
    const ship = this.ship;
    if (!ship) return lands.clone();
    const along = Math.max(ship.lines.aft + 0.3, Math.min(ship.lines.fore - 0.3, this.middle.z - lands.z));
    const side = lands.x >= this.middle.x ? 1 : -1;
    return new THREE.Vector3(this.middle.x + side * (ship.lines.sideAt(along, 0.05) + BOARD_FROM), SEA_TOP + 0.1, lands.z);
  }

  /**
   * Who is aboard a thing adrift, where that is known: a raft of the stretch's trouble carries the band that will
   * board her (voyage/trouble.ts says who leads it; zone/gen.ts groupKinds makes up the rest for the heroes here, as
   * the map does when it comes aboard).
   */
  private crewOf(thing: Drifting): string[] | undefined {
    if (!this.voyage || thing.n < TROUBLE_N) return undefined;
    const planned = troublePlan(seaOf(this.voyage))[thing.n - TROUBLE_N];
    if (!planned || planned.trouble.what !== "board") return undefined;
    const heroes = this.units.filter((u) => u.side === "hero").length;
    return groupKinds(planned.trouble.lead, Math.max(1, Math.min(6, heroes)), troubleSeed(this.voyage, thing.n));
  }

  /** What is adrift now, in the ship's frame. */
  field(): Drifting[] {
    // (What has met her hull is gone from the sea: a rock broken on her, a raft run aboard, a squid come up.)
    return this.voyage ? driftField(seaOf(this.voyage), this.now(), this.voyage.steers, new Set([...this.voyage.taken, ...this.voyage.struck, ...this.foreseen])) : [];
  }

  /**
   * What has met her hull by now, worked out here as the room will (the sea is the same everywhere: drift.ts
   * hullStrikes), so a rock breaks on her the moment it reaches her side rather than when the room's next word comes
   * (it only sails on every few seconds). Each is shown meeting her once: `foreseen` remembers it until the room says.
   */
  private foreseen = new Set<number>();
  private lookedTo = -1;
  private foresee() {
    const [v, voyage] = [this.v, this.voyage];
    if (!v || !voyage || !this.running) {
      this.lookedTo = -1;
      return;
    }
    const t = this.now();
    if (this.lookedTo < 0 || this.lookedTo > t) this.lookedTo = t;
    if (t <= this.lookedTo) return;
    const met = new Set([...voyage.taken, ...voyage.struck, ...this.foreseen]);
    for (const thing of hullStrikes(seaOf(voyage), this.lookedTo, t, voyage.steers, hullOf(v), met)) {
      this.foreseen.add(thing.n);
      const model = this.adrift.get(thing.n);
      if (!model) continue;
      // Powder goes up against her side (what it takes with it is the room's to say: blew_up).
      if (SEA_THINGS[thing.kind].blast) {
        this.flareUp(model.position, true);
        this.blownUp.add(thing.n);
        this.group.remove(model);
        this.adrift.delete(thing.n);
        continue;
      }
      const rock = model.userData.kind === "rock";
      const burst = splash(model.position.clone().setY(SEA_TOP), rock);
      this.group.add(burst.group);
      this.bursts.push(burst);
      if (rock) {
        sounds.sea("strike", { x: model.position.x, z: model.position.z });
        this.holed(model.position);
      }
      this.group.remove(model);
      this.adrift.delete(thing.n);
    }
    this.lookedTo = t;
  }

  /** A harpoon's line, from a gun to a point of the ship's frame: shown for a moment. */
  loose(from: { x: number; y: number }, to: { x: number; y: number }) {
    if (!this.v) return;
    const [a, b] = [worldOf(this.v, from), this.seaAt(to)];
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(a.x, 0.9, a.z), new THREE.Vector3(b.x, SEA_TOP + 0.1, b.z)]), ROPE);
    // The gun's clack, and the harpoon going in where it was aimed as it gets there.
    sounds.sea("harpoon", a);
    sounds.sea("splash", b, -3, Math.hypot(b.x - a.x, b.z - a.z) / HARPOON_SPEED);
    this.group.add(line);
    this.lines.push({ line, until: performance.now() + 450 });
  }

  /**
   * Her canvas, her foam and her wake, each frame. The deck never moves (the map's hexes are picked where they lie),
   * so it is these that say she is under way: sails drawing, foam at the bow, a wake running astern at the pace the
   * sea goes by. In a fight, or once she is through, she has way off her and they ease away.
   */
  private sail(clock: number, dt: number, camera: THREE.PerspectiveCamera) {
    const ship = this.ship;
    if (!ship) return;
    const still = REDUCED_MOTION;
    this.way += ((this.running ? 1 : 0) - this.way) * Math.min(1, dt * 1.5);
    // The sea's waves run astern as fast as she goes, and each slaps her bow (astern is +z, so her bow is toward -z).
    // Heeled into the turn (her own frame is turned about: her starboard, the map's +x, is her -x): her masts and
    // canvas only, since her deck boards under the map's tiles would come up through them on the low side.
    const heel = (this.turned / HEADING.MAX) * HEADING.HEEL;
    ship.rig.rotation.z = heel;
    const canvas = ship.sails[0]?.parent;
    if (canvas && canvas !== ship.group) canvas.rotation.z = heel;
    // The sea runs astern of her as she heads: off her quarter while she turns into a lane.
    this.renderer.setSeaFlow(WAY * this.way * Math.sin(this.turned), WAY * this.way * Math.cos(this.turned));
    this.renderer.setSeaBow(this.middle.x, this.middle.z - ship.lines.fore);
    sway(ship, still ? 0 : clock, 0.3 + 0.7 * this.way);
    const night = this.renderer.night;
    this.bow?.setNight(night);
    // A lamp is a little light by day and a lot by night, with a flame's flicker.
    this.lantern.intensity = (0.4 + 3.6 * night) * (0.92 + 0.08 * Math.sin(clock * 11) * Math.sin(clock * 3.7));
    this.bow?.update(still ? 0 : clock, this.way, 0.03);
    this.wake.setNight(night);
    if (this.running && clock - this.laid >= WAKE_EVERY) {
      this.laid = clock;
      const lines = ship.lines;
      const transom = lines.at(lines.aft);
      // From her transom (astern is +z on the map), carried off astern as fast as the sea runs.
      this.wake.lay("stern", this.middle.x, SEA_TOP, this.middle.z - lines.aft + 0.3, Math.PI, 1, clock, { out: transom.half * 0.8, spread: 0.26, life: 4, arm: 0.3, wash: transom.half * 1.1, drift: { x: WAY * Math.sin(this.turned), z: WAY * Math.cos(this.turned) } });
    }
    this.wake.update(clock);

    // A sail between the camera and anyone on the map is seen through, and all of them when the camera is close.
    // Close in, her rig fades as a whole, and every sail with it.
    const close = Math.max(0, Math.min(1, (RIG_FADE_FROM - this.mastDistance(camera.position)) / (RIG_FADE_FROM - RIG_FADE_TO)));
    const rigGoal = 1 - close * (1 - RIG_SEE_THROUGH);
    this.rigAlpha += (rigGoal - this.rigAlpha) * Math.min(1, dt * SAIL_FADE_RATE);
    ship.rig.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const material = o.material as THREE.MeshLambertMaterial;
      material.opacity = this.rigAlpha;
      material.depthWrite = this.rigAlpha > 0.98;
    });
    const near = close > 0.5;
    // Everyone on the map, and everything adrift: a harpoon is aimed by sight, so what is in the water must not be hidden.
    const figures = [
      ...this.units.filter((u) => !u.down).map((u) => this.corner.set((u.pos.q + u.pos.r / 2) * SQRT3, DECK_TOP + 0.8, u.pos.r * 1.5).project(camera).clone()),
      ...[...this.adrift.values()].map((m) => m.position.clone().setY(SEA_TOP + 0.3).project(camera)),
    ];
    for (const sail of ship.sails) {
      const box = sail.geometry.boundingBox!;
      this.box.makeEmpty();
      sail.updateWorldMatrix(true, false);
      for (let i = 0; i < 8; i++) {
        this.corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(sail.matrixWorld).project(camera);
        this.box.expandByPoint(new THREE.Vector2(this.corner.x, this.corner.y));
      }
      this.box.expandByScalar(0.04);
      const hides = near || figures.some((f) => f.z < 1 && this.box.containsPoint(new THREE.Vector2(f.x, f.y)) && f.z > this.depthOf(sail, camera));
      const goal = hides ? SAIL_SEE_THROUGH : 1;
      const alpha = (sail.userData.alpha += (goal - sail.userData.alpha) * Math.min(1, dt * SAIL_FADE_RATE));
      const material = sail.material as THREE.MeshLambertMaterial;
      material.opacity = alpha;
      material.depthWrite = alpha > 0.98;
    }
  }

  /** How far `eye` is from the nearest of her masts, from the deck to the masthead. */
  private mastDistance(eye: THREE.Vector3): number {
    const ship = this.ship;
    if (!ship) return Infinity;
    const spec = ship.lines.spec;
    let best = Infinity;
    for (const z of spec.masts) {
      // (Her own frame is turned about on the map: her +z is the map's -z.)
      const foot = DECK_TOP;
      const y = Math.max(foot, Math.min(foot + spec.tall, eye.y));
      best = Math.min(best, Math.hypot(eye.x - this.middle.x, eye.y - y, eye.z - (this.middle.z - z)));
    }
    return best;
  }

  /** How deep into the view a sail's middle is (as `project` gives it): a figure is hidden by it only from behind it. */
  private depthOf(sail: THREE.Mesh, camera: THREE.Camera): number {
    sail.geometry.boundingBox!.getCenter(this.corner).applyMatrix4(sail.matrixWorld);
    return this.corner.project(camera).z;
  }

  private tick(clock: number, dt: number, camera: THREE.PerspectiveCamera) {
    const stamp = performance.now();
    this.camera = camera;
    this.turned += (this.heading() - this.turned) * Math.min(1, dt * HEADING.EASE);
    this.aimTick(clock);
    this.shotsTick(dt);
    this.ballsTick(dt);
    this.recoils.tick(dt);
    this.trainCannons(dt);
    this.fuseTick(dt, clock);
    // Smoke goes off on the wind, and astern as fast as the air goes by her while she has way on.
    this.smokeDrift.set(WIND_DIR.x * SMOKE_WIND, 0, WIND_DIR.z * SMOKE_WIND + WAY * this.way * SMOKE_ASTERN);
    this.smoke.tick(dt, this.smokeDrift);
    this.foresee();
    this.tetherTick();
    this.reloadTick(camera);
    this.helmTick();
    this.bursts = this.bursts.filter((b) => b.step(dt) || (this.group.remove(b.group), false));
    this.sail(clock, dt, camera);
    for (let i = this.lines.length - 1; i >= 0; i--) {
      if (this.lines[i].until > stamp) continue;
      this.group.remove(this.lines[i].line);
      this.lines[i].line.geometry.dispose();
      this.lines.splice(i, 1);
    }
    if (!this.v) return;
    const seen = new Set<number>();
    for (const thing of this.field()) {
      if (this.unborn.has(thing.n)) continue;
      seen.add(thing.n);
      let model = this.adrift.get(thing.n);
      if (!model) {
        model = MODELS[thing.kind](this.crewOf(thing));
        model.userData.turn = (thing.n * 2.399) % (Math.PI * 2);
        this.adrift.set(thing.n, model);
        this.group.add(model);
      }
      const at = this.seaAt(thing);
      // Riding the swell, each on its own beat.
      const beat = clock * 1.6 + thing.n * 1.7;
      const fixed = thing.kind === "rock" || thing.kind === "lurker" || thing.kind === "deep";
      // Trouble comes down bow first, as if it meant to (it is turned about with the sea's run: astern is +z).
      const heading = thing.kind === "raft" || thing.kind === "lurker" || thing.kind === "deep";
      model.position.set(at.x, SEA_TOP + (fixed ? 0 : 0.03 + Math.sin(beat) * 0.035), at.z);
      model.rotation.y = this.turned + (heading ? 0 : model.userData.turn) + (fixed ? 0 : Math.sin(beat * 0.5) * (heading ? 0.08 : 0.25));
      model.userData.kind = thing.kind;
      for (const c of model.children) if (c.userData.ripple) c.scale.setScalar(1 + ((clock * 0.8 + thing.n) % 1) * 0.8);
      // Its band, standing easy as the raft rides the swell.
      for (const f of (model.userData.crew as Figure[] | undefined) ?? []) f.update({ time: clock + thing.n, stride: 0, walking: false, lean: 0, lying: false });
    }
    for (const [n, model] of this.adrift) {
      if (seen.has(n) || this.reeling.has(n) || this.doomed.has(n)) continue;
      // Gone because it met her hull: it breaks on her, or comes aboard, in a burst of spray.
      if (this.voyage?.struck.includes(n) && !SEA_THINGS[model.userData.kind as SeaThingId]?.blast) {
        const rock = model.userData.kind === "rock";
        const burst = splash(model.position.clone().setY(SEA_TOP), rock);
        this.group.add(burst.group);
        this.bursts.push(burst);
        if (rock) this.holed(model.position);
      }
      this.group.remove(model);
      this.adrift.delete(n);
    }
  }
}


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
  const ready = (s: Station) => (voyage.ready[s.id] ?? 0) <= (layer.current?.now() ?? voyage.t);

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
      const raft = (layer.current?.field() ?? []).filter((d) => worthABall(d) && Math.hypot(d.x - tap.x, d.y - tap.y) <= TAP_NEAR + SEA_THINGS[d.kind].size)[0];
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
    const field = layer.current?.field() ?? [];
    const target = field.map((d) => ({ d, off: Math.hypot(d.x - tap.x, d.y - tap.y) })).filter((c) => c.off <= TAP_NEAR).sort((a, b) => a.off - b.off)[0]?.d;
    const at = target ?? tap;
    layer.current?.loose(from, at);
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
    ? (layer.current?.field() ?? [])
        .filter((d) => worthABall(d) && d.x * cannon.side > 0)
        .map((d) => ({ d, far: Math.hypot(d.x - shipFrame(v, cannon.pos).x, d.y - shipFrame(v, cannon.pos).y) }))
        .filter((c) => c.far <= (STATIONS.cannon.farReach ?? 0) + SEA_THINGS[c.d.kind].size)
        .sort((a, b) => a.far - b.far)[0]?.d
    : undefined;
  const loaded = !!cannon && (state.encounter ? voyage.fired?.[cannon.id] !== state.encounter.round : ready(cannon));
  const over = lanesOver(voyage);
  const steer = (dir: -1 | 1) => send({ type: "steer", unit: self!.id, dir });
  const now = layer.current?.now() ?? voyage.t;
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
  // Which of her cannons are loaded, for the lit match on each (VoyageLayer.fuseTick): once a round in a fight, by
  // its reload out of one, none once she is through.
  const loadedNow = (s: Station) => (state.encounter ? voyage.fired?.[s.id] !== state.encounter.round : ready(s));
  layer.current?.setLoaded(voyage.outcome ? [] : stationsOn(v).filter((s) => s.kind === "cannon" && loadedNow(s)).map((s) => s.id));
  // The guns your hero mans, aimed by hand: a harpoon gun out of a fight; a cannon whenever, at any spot on her side.
  const manning = !self || voyage.outcome ? [] : [...(state.encounter ? [] : manned), ...(cannon && hexDistance(self.pos, cannon.pos) === 0 ? [cannon] : [])];
  layer.current?.setGuns(manning.map((s) => ({ station: s, ready: s.kind === "cannon" ? loadedNow(s) : ready(s) })), (gun, aim) => {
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
