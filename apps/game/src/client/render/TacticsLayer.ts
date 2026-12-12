// What a fight on the tiles lays over the map: tinted, outlined regions of
// hexes (how far an ability reaches, the area it will cover, where an
// enemy group can see), and the surfaces on the ground (poison, fire, oil,
// water, ice). It draws through the renderer's public hooks and knows
// nothing of the rules: the view tells it which hexes and what colour.

import * as THREE from "three";
import { SMOKE_FUMES, fireField, fumes, gooMaterial, poisonFumes, poisonMaterial, tickFumes, tickGround, waterMaterial, webField } from "./groundFx";
import { posKey, type HexPos } from "@heylets/core";
import { SURFACE_INFO, WEATHER_INFO, tileAt, type Biome, type SurfaceKind, type WeatherKind, type WorldMap } from "@heylets/world";
import { OUTLINE } from "./figures";
import { buildSiren, type SirenFigure } from "./fx/sirenFigure";
import { inkLine } from "./fancy";
import { setSqualls } from "./wind";
import { CRACK_DARK, CRACK_EDGE, crackGeometry, crackPaths } from "./cracks";
import { hexToWorld, tileTop, type WorldRenderer } from "./WorldRenderer";

/** Where Siren's Call's cast (moves/sirens_call.ts) leaves her: her waist this high above the hex, at this scale. */
const SIREN_WAIST = 1.9;
const SIREN_SCALE = 1.2;
/** Longest a lasting image is kept hidden for a move to hand over to it, seconds. */
const IMAGE_HOLD = 12;

/**
 * A compass rose, drawn once: an inked ring with a tick for each point, four long points and four short ones between,
 * the north point red and the rest brass and parchment. Real colours, not a shape to be tinted.
 */
let roseTex: THREE.CanvasTexture | null = null;
function compassRose(): THREE.CanvasTexture {
  if (roseTex) return roseTex;
  const N = 256;
  const c = document.createElement("canvas");
  c.width = c.height = N;
  const ctx = c.getContext("2d")!;
  const mid = N / 2;
  const ink = "#1b1830";
  ctx.lineJoin = "round";
  // The ring, with a tick at each of the sixteen points.
  ctx.strokeStyle = ink;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(mid, mid, 112, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = "#e8c66a";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(mid, mid, 112, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const r0 = i % 2 ? 100 : 94;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(mid + Math.cos(a) * r0, mid + Math.sin(a) * r0);
    ctx.lineTo(mid + Math.cos(a) * 112, mid + Math.sin(a) * 112);
    ctx.stroke();
  }
  // A point: a long thin diamond from the middle out along `a`, halved light and dark so it reads as raised.
  const point = (a: number, long: number, wide: number, light: string, dark: string) => {
    const tip = [mid + Math.cos(a) * long, mid + Math.sin(a) * long];
    const l = [mid + Math.cos(a - Math.PI / 2) * wide, mid + Math.sin(a - Math.PI / 2) * wide];
    const r = [mid + Math.cos(a + Math.PI / 2) * wide, mid + Math.sin(a + Math.PI / 2) * wide];
    for (const [side, fill] of [[l, light], [r, dark]] as const) {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(mid, mid);
      ctx.lineTo(side[0], side[1]);
      ctx.lineTo(tip[0], tip[1]);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = ink;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(l[0], l[1]);
    ctx.lineTo(tip[0], tip[1]);
    ctx.lineTo(r[0], r[1]);
    ctx.stroke();
  };
  for (let i = 0; i < 4; i++) point(Math.PI / 4 + (i * Math.PI) / 2, 70, 14, "#f3e7c8", "#c9b48a");
  for (let i = 0; i < 4; i++) {
    const north = i === 0;
    point(-Math.PI / 2 + (i * Math.PI) / 2, 106, 20, north ? "#ff5a4a" : "#f3e7c8", north ? "#b8231a" : "#c9b48a");
  }
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.arc(mid, mid, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#e8c66a";
  ctx.beginPath();
  ctx.arc(mid, mid, 7, 0, Math.PI * 2);
  ctx.fill();
  roseTex = new THREE.CanvasTexture(c);
  roseTex.colorSpace = THREE.SRGBColorSpace;
  return roseTex;
}

/** A soft round glow, drawn once, to be tinted: what the compass rose's glow is cut from. */
let glowCanvas: THREE.CanvasTexture | null = null;
function glowTex(): THREE.CanvasTexture {
  if (glowCanvas) return glowCanvas;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.5, "rgba(255,255,255,0.45)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  glowCanvas = new THREE.CanvasTexture(c);
  return glowCanvas;
}

/** How high over the ground a rain cloud hangs: clear over the heads of whoever stands in its rain. */
const CLOUD_HEIGHT = 3.1;

/**
 * Ground that changes how a fight goes, outlined round its edge like a surface is, so it reads as more than scenery:
 * its colour and how solid the line is. Thick undergrowth (2 to cross): a muted brownish green.
 */
const GROUND_RIM: Partial<Record<Biome, { color: string; opacity: number }>> = {
  undergrowth: { color: "#8a8a45", opacity: 0.75 },
};

/** A set of hexes to mark: filled faintly, outlined round its edge, or both. */
export interface Overlay {
  hexes: HexPos[];
  color: string;
  /** How solid the fill is, 0 to 1. Left out: no fill. */
  fill?: number;
  /** How solid the outline is, 0 to 1. Left out: no outline. */
  line?: number;
  /** The outline dashed, not solid: what lasts on the ground (an aura's reach), told apart from what is being aimed. */
  dashed?: boolean;
  /** Dashed, with the dashes crawling round the outline: what is watching (an enemy band's sight). */
  march?: boolean;
}

/**
 * A marching outline's dash and gap: a third of a hex side between them, so the dashes run on unbroken from one
 * side to the next. How fast they crawl, in hex sides a second.
 */
const MARCH_DASH = 0.2;
const MARCH_GAP = 1 / 3 - MARCH_DASH;
const MARCH_SPEED = 0.35;

/** A signature no list of marks has: set after the map changes, so the next list is drawn whatever it is. */
const STALE = "\u0000stale";
const SQRT3 = Math.sqrt(3);
/**
 * The healing crosses that rise from the ground under a Soothing Rain (TacticsLayer rising): how many to a hex, how
 * high they rise and how many seconds each takes to, how big, and their colour.
 */
const MENDING = { per: 3, rise: 1.3, period: 2.4, size: 0.34, color: "#7dff9a" };

/** A soft cross with a glow round it, smooth and not in pixels, white at its heart and `color` at its edge: made once. */
let crossMap: THREE.CanvasTexture | null = null;
function crossTexture(): THREE.CanvasTexture {
  if (crossMap) return crossMap;
  const S = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = S;
  const ctx = canvas.getContext("2d")!;
  const plus = (arm: number, long: number) => {
    const path = new Path2D();
    const r = arm / 2;
    path.roundRect(S / 2 - r, S / 2 - long / 2, arm, long, r);
    path.roundRect(S / 2 - long / 2, S / 2 - r, long, arm, r);
    return path;
  };
  ctx.shadowColor = MENDING.color;
  ctx.shadowBlur = 10;
  ctx.fillStyle = MENDING.color;
  ctx.fill(plus(14, 40));
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#e8ffe9";
  ctx.fill(plus(6, 30));
  crossMap = new THREE.CanvasTexture(canvas);
  crossMap.colorSpace = THREE.SRGBColorSpace;
  return crossMap;
}

/** A rain's healing crosses (TacticsLayer rising): the points, each one's spot and point in its rise, and the ground under it. */
interface Rising {
  points: THREE.Points;
  base: Float32Array;
  floor: Float32Array;
}

/** What tickSky works in each frame, and how a streak of wind is tipped: made once, not every frame. */
const SKY_M = new THREE.Matrix4();
const SKY_AT = new THREE.Vector3();
const SKY_SIZE = new THREE.Vector3();
const WIND_TILT = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.35, 0, 0));
/** Corner `i` of a hex of this size around the origin (pointy end up the map). */
const corner = (i: number, size: number): [number, number] => [Math.sin((i * Math.PI) / 3) * size, Math.cos((i * Math.PI) / 3) * size];

export class TacticsLayer {
  private group = new THREE.Group();
  private overlays = new THREE.Group();
  private ground = new THREE.Group();
  private map: WorldMap | null = null;
  private arc: THREE.Group | null = null;
  private arcSig = "";
  private path = new THREE.Group();
  private pathSig = "";
  /** Markers bobbing over whoever's turn it is: each follows its unit about. */
  private marks: { id: string; mesh: THREE.Mesh }[] = [];
  private markSig = "";
  /** A big warning sign over the enemy running to ring the alarm bell (see setBellGoer). */
  private bellArrow: { id: string; arrow: THREE.Sprite } | null = null;
  private overlaySig = "";
  private groundSig = "";
  /** Courses charted (Chart a Course): a red X on each hex marked. */
  private charts = new THREE.Group();
  /** A compass rose glowing on the ground under where a course is being charted to (see setCompass). */
  private compass: { rose: THREE.Mesh; glow: THREE.Mesh; turn: number; wrong: boolean } | null = null;
  private chartSig = "";
  private stop: () => void;
  /** Surfaces breathe a little, so the ground looks alive. */
  private pulse: THREE.MeshBasicMaterial[] = [];
  /** And what lies on the ground moves (groundFx.ts): goo rolls and gleams, fire flickers and throws sparks. */
  private goo: THREE.ShaderMaterial[] = [];
  private flames: THREE.Object3D[] = [];
  private sparks: THREE.Points[] = [];
  /** Fumes rising off poison (groundFx.ts). */
  private fumes: THREE.Group[] = [];
  /** The smoke of each Smoke Bomb's cloud: fumes, drifted as the ground's are (tickFumes). */
  private smokes: THREE.Group[] = [];
  /** Weather over the ground (zone/weather.ts): its drops or gusts, each with where it started and its kind. */
  private sky = new THREE.Group();
  private skySig = "";
  private drift: { points: THREE.Points; base: Float32Array; floor: Float32Array; snow?: boolean }[] = [];
  /** Streaks of wind over the hexes Trade Winds blows across (see streaks). */
  private winds: THREE.InstancedMesh[] = [];
  /** Cracked ground (an Earthquake's), trembling until it heaves (see cracked). */
  private quakes: THREE.Group[] = [];
  /** Each siren's image (Siren's Call): the figure, bobbing and swaying, and the rings of her song spreading out (see siren). */
  private sirens: { key: string; body: THREE.Group; fig: SirenFigure; rings: THREE.Mesh[]; phase: number; yaw: number; last: number }[] = [];
  /**
   * Lasting images kept out of sight for now, by hex (holdImage): an ability's move that leads into its image shows its own
   * figure first and hands over (revealImage). The value is the clock a hold was first seen at (-1 until then): one never
   * revealed (the move was lost) is let go after IMAGE_HOLD seconds, so an image is never hidden for good.
   */
  private heldImages = new Map<string, number>();
  /** Each Destiny's mark: a star turning slowly over its hex, bobbing, in a column of pale light (see fated). */
  private fates: THREE.Group[] = [];
  /** Each rain cloud over the ground, its drops, and when it was first drawn (it grows in from nothing). */
  private clouds: { cloud: THREE.Group; drops: THREE.InstancedMesh; base: Float32Array; floor: Float32Array; born: number; veil: { material: THREE.Material; full: number }[]; rising?: Rising; pour?: number; slant?: number }[] = [];
  /** Each hurricane's funnel: rings of wind spinning round its middle, and the spray and leaves whirled up in it (see vortex). */
  private vortices: { funnel: THREE.Group; rings: THREE.Mesh[]; motes: THREE.Points; base: Float32Array; middle: THREE.Vector3 }[] = [];
  /**
   * Materials kept from one drawing to the next, so their shaders are compiled once and not again each time the
   * ground or the marks change: the moving sheet of each kind of surface, and the marks' fills and outlines by
   * colour and solidity (none is changed once made, so marks alike share one). `clear` leaves them be; freed in dispose.
   */
  private sheets = new Map<SurfaceKind, THREE.ShaderMaterial>();
  private inks = new Map<string, THREE.Material>();
  private kept = new Set<THREE.Material>();
  /** How far the dashes of every marching outline have crawled: one uniform, shared by all their materials. */
  private marchOffset = { value: 0 };

  constructor(private renderer: WorldRenderer) {
    this.group.add(this.ground, this.sky, this.overlays, this.charts, this.path);
    renderer.addObject(this.group);
    this.stop = renderer.addTicker((_dt, _camera, clock) => {
      for (const [i, m] of this.pulse.entries()) m.opacity = (m.userData.base as number) * (0.82 + 0.18 * Math.sin(clock * 2.2 + i));
      tickGround(clock, this.goo, this.flames, this.sparks, 1 - 0.7 * renderer.night);
      tickFumes(clock, this.fumes, 1 - 0.7 * renderer.night);
      tickFumes(clock, this.smokes, 1 - 0.7 * renderer.night);
      this.tickSky(clock);
      this.marchOffset.value = (clock * MARCH_SPEED) % 1;
      if (this.compass) {
        // Breathing a little, and its glow pulsing; turned to point its north along the course.
        const { rose, glow, turn, wrong } = this.compass;
        rose.rotation.z = turn;
        const s = 2.1 * (1 + Math.sin(clock * 3) * 0.03);
        rose.scale.set(s, s, 1);
        (glow.material as THREE.MeshBasicMaterial).opacity = (wrong ? 0.25 : 0.5) * (0.75 + 0.25 * Math.sin(clock * 3));
        (rose.material as THREE.MeshBasicMaterial).opacity = wrong ? 0.45 : 0.95;
      }
      for (const { id, mesh } of this.marks) {
        const head = renderer.unitHead(id);
        mesh.visible = !!head;
        if (!head) continue;
        // Clear of the name plate that sits over the head (and over the bell arrow, if it has one).
        const above = this.bellArrow?.id === id ? 1.4 : 0;
        mesh.position.set(head.x, head.y + 1.05 + above + Math.sin(clock * 3.2) * 0.09, head.z);
        mesh.rotation.y = clock * 1.6;
      }
      if (this.bellArrow) {
        const { id, arrow } = this.bellArrow;
        const head = renderer.unitHead(id);
        arrow.visible = !!head;
        if (head) {
          // Hung over them, bobbing and throbbing like an alarm.
          arrow.position.set(head.x, head.y + 1.25 + Math.sin(clock * 3) * 0.08, head.z);
          arrow.scale.setScalar(1.3 * (1 + 0.08 * Math.max(0, Math.sin(clock * 7))));
        }
      }
    });
  }

  dispose() {
    this.stop();
    setSqualls([]);
    this.clear(this.overlays);
    this.clear(this.ground);
    this.clear(this.sky);
    this.clear(this.path);
    this.clear(this.charts);
    this.setArc(null);
    this.setTurnMarkers([]);
    this.setBellGoer(null);
    for (const m of this.kept) m.dispose();
    this.kept.clear();
    this.sheets.clear();
    this.inks.clear();
    this.renderer.removeObject(this.group);
  }

  /**
   * A dashed line whose dashes are moved along by marchOffset. Each edge of an outline runs from corner i to corner i+1
   * of its own hex, the same way round for every hex, so the dashes all crawl the same way round the outline.
   */
  private marching(color: string, opacity: number): THREE.LineDashedMaterial {
    const material = new THREE.LineDashedMaterial({ color, transparent: true, opacity, depthTest: false, dashSize: MARCH_DASH, gapSize: MARCH_GAP });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.marchOffset = this.marchOffset;
      shader.vertexShader = shader.vertexShader
        .replace("void main() {", "uniform float marchOffset;\nvoid main() {")
        .replace("vLineDistance = scale * lineDistance;", "vLineDistance = scale * lineDistance - marchOffset;");
    };
    // Its shader is not the plain dashed one, so it is not shared with it.
    material.customProgramCacheKey = () => "march";
    return material;
  }

  /** The material kept under `key` in `store`, made the first time it is asked for. */
  private keep<K, M extends THREE.Material>(store: Map<K, M>, key: K, make: () => M): M {
    let m = store.get(key);
    if (!m) {
      m = make();
      store.set(key, m);
      this.kept.add(m);
    }
    return m;
  }

  setMap(map: WorldMap) {
    if (this.map?.tiles === map.tiles) return;
    this.map = map;
    // Whatever comes next is drawn afresh, nothing included: "" is what an empty list's signature is, so it would match
    // and leave the old marks standing.
    this.overlaySig = this.groundSig = this.skySig = this.chartSig = STALE;
  }

  private clear(group: THREE.Group) {
    // Whatever is in it, however deep (a fire is a group of embers, flames and sparks).
    group.traverse((o) => {
      // A sprite's shape is shared by every sprite: only its material is its own.
      if (o instanceof THREE.Sprite) return o.material.dispose();
      if (o === group || !(o instanceof THREE.Mesh || o instanceof THREE.Line || o instanceof THREE.Points)) return;
      o.geometry.dispose();
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (!this.kept.has(m)) m.dispose();
    });
    group.clear();
  }

  private top(pos: HexPos): number {
    return tileTop(this.map ? tileAt(this.map, pos) : undefined);
  }

  /** One flat mesh covering every hex in `hexes`, a little above the ground and a little inside each hex's edge. */
  private fill(hexes: HexPos[], lift: number, size: number): THREE.BufferGeometry {
    const positions: number[] = [];
    for (const p of hexes) {
      const { x, z } = hexToWorld(p);
      const y = this.top(p) + lift;
      for (let i = 0; i < 6; i++) {
        const [ax, az] = corner(i, size);
        const [bx, bz] = corner(i + 1, size);
        positions.push(x, y, z, x + ax, y, z + az, x + bx, y, z + bz);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    return geometry;
  }

  /** The edges of `hexes` that have nothing of the set on their other side. */
  private outline(hexes: HexPos[], lift: number): THREE.BufferGeometry {
    const inside = new Set(hexes.map(posKey));
    const points: number[] = [];
    for (const p of hexes) {
      const { x, z } = hexToWorld(p);
      const y = this.top(p) + lift;
      for (let i = 0; i < 6; i++) {
        // Edge i runs between corners i and i+1; the neighbour across it lies along the bisector.
        const mid = ((i + 0.5) * Math.PI) / 3;
        const nr = Math.round((z + Math.cos(mid) * SQRT3) / 1.5);
        const nq = Math.round((x + Math.sin(mid) * SQRT3) / SQRT3 - nr / 2);
        if (inside.has(posKey({ q: nq, r: nr }))) continue;
        const [ax, az] = corner(i, 1);
        const [bx, bz] = corner(i + 1, 1);
        points.push(x + ax, y, z + az, x + bx, y, z + bz);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    return geometry;
  }

  /** Mark these regions, replacing whatever was marked before. Later ones are drawn over earlier ones. */
  setOverlays(list: Overlay[]) {
    const sig = list.map((o) => `${o.color}:${o.fill ?? 0}:${o.line ?? 0}:${o.march ? "m" : o.dashed ? "d" : ""}:${o.hexes.map(posKey).join(" ")}`).join("|");
    if (sig === this.overlaySig) return;
    this.overlaySig = sig;
    this.clear(this.overlays);
    list.forEach((o, i) => {
      if (o.hexes.length === 0) return;
      if (o.fill) {
        const { color, fill } = o;
        const material = this.keep(this.inks, `fill|${color}|${fill}`, () => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: fill, depthWrite: false, side: THREE.DoubleSide }));
        const mesh = new THREE.Mesh(this.fill(o.hexes, 0.05 + i * 0.004, 0.94), material);
        mesh.renderOrder = 2;
        this.overlays.add(mesh);
      }
      if (o.line) {
        const { color, line } = o;
        // Each edge of the outline is its own segment, a hex side long: dashes measured along it start afresh at each corner.
        const dashed = o.dashed || o.march;
        const material = o.march
          ? this.keep(this.inks, `march|${color}|${line}`, () => this.marching(color, line))
          : o.dashed
          ? this.keep(this.inks, `dashed|${color}|${line}`, () => new THREE.LineDashedMaterial({ color, transparent: true, opacity: line, depthTest: false, dashSize: 0.22, gapSize: 0.16 }))
          : this.keep(this.inks, `line|${color}|${line}`, () => new THREE.LineBasicMaterial({ color, transparent: true, opacity: line, depthTest: false }));
        const lines = new THREE.LineSegments(this.outline(o.hexes, 0.07 + i * 0.004), material);
        if (dashed) lines.computeLineDistances();
        lines.renderOrder = 3;
        this.overlays.add(lines);
      }
    });
  }

  /**
   * The line a shot, a spell or a throw would take: a dashed arc from the one aiming to what is aimed at,
   * `height` over the straight line at its top. Null takes it away.
   */
  /**
   * A dashed line from one point to another, arched `height` over its middle (a shot's, a throw's). `head`: an
   * arrowhead at its far end, pointing on along it (the way an aimed push would throw someone).
   */
  setArc(arc: { from: THREE.Vector3; to: THREE.Vector3; height: number; color: string; head?: boolean } | null) {
    const sig = arc ? `${arc.from.toArray().map((n) => n.toFixed(2))}|${arc.to.toArray().map((n) => n.toFixed(2))}|${arc.height.toFixed(2)}|${arc.color}|${arc.head ? 1 : 0}` : "";
    if (sig === this.arcSig) return;
    this.arcSig = sig;
    if (this.arc) {
      this.group.remove(this.arc);
      this.arc.traverse((o) => {
        if (o instanceof THREE.Line || o instanceof THREE.Mesh) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
      });
      this.arc = null;
    }
    if (!arc) return;
    const points = Array.from({ length: 25 }, (_, i) => {
      const t = i / 24;
      return arc.from.clone().lerp(arc.to, t).add(new THREE.Vector3(0, arc.height * 4 * t * (1 - t), 0));
    });
    const group = new THREE.Group();
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineDashedMaterial({ color: arc.color, dashSize: 0.22, gapSize: 0.14, transparent: true, opacity: 0.95, depthTest: false }));
    line.computeLineDistances();
    line.renderOrder = 4;
    group.add(line);
    if (arc.head) {
      // A flat cone at the far end, laid along the last stretch of the line.
      const way = points[24].clone().sub(points[23]).normalize();
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.42, 12), new THREE.MeshBasicMaterial({ color: arc.color, transparent: true, opacity: 0.95, depthTest: false }));
      head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way);
      head.position.copy(points[24]);
      head.renderOrder = 4;
      group.add(head);
    }
    this.arc = group;
    this.group.add(group);
  }

  /**
   * The way to somewhere that cannot be reached this turn, step by step: pale as far as the movement
   * left will carry, red from there on. Empty takes it away.
   */
  setPath(steps: { pos: HexPos; ok: boolean }[]) {
    const sig = steps.map((s) => `${posKey(s.pos)}${s.ok ? "" : "!"}`).join(" ");
    if (sig === this.pathSig) return;
    this.pathSig = sig;
    this.clear(this.path);
    for (const ok of [true, false]) {
      const points = steps.filter((s) => s.ok === ok);
      if (points.length === 0) continue;
      const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(ok ? 0.09 : 0.11, 8, 6), new THREE.MeshBasicMaterial({ color: ok ? "#eaf6ff" : "#ff4d4d", transparent: true, opacity: 0.9, depthWrite: false }), points.length);
      const at = new THREE.Matrix4();
      points.forEach((s, i) => {
        const { x, z } = hexToWorld(s.pos);
        dots.setMatrixAt(i, at.makeTranslation(x, this.top(s.pos) + 0.2, z + 0.25));
      });
      dots.renderOrder = 3;
      this.path.add(dots);
    }
  }

  /**
   * A compass rose glowing on the ground over `at` while a course is being charted there (Chart a Course), its north
   * pointing on along the course from `from`; dimmed when the mark cannot go there. Null takes it away.
   */
  setCompass(aim: { from: HexPos; at: HexPos; wrong: boolean } | null) {
    if (!aim) {
      if (this.compass) {
        this.group.remove(this.compass.rose, this.compass.glow);
        (this.compass.rose.material as THREE.Material).dispose();
        (this.compass.glow.material as THREE.Material).dispose();
        this.compass.rose.geometry.dispose();
      }
      this.compass = null;
      return;
    }
    if (!this.compass) {
      const plane = new THREE.PlaneGeometry(1, 1);
      const rose = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ map: compassRose(), transparent: true, depthWrite: false }));
      rose.rotation.x = -Math.PI / 2;
      rose.renderOrder = 5;
      const glow = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ color: "#ffd98a", map: glowTex(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      glow.rotation.x = -Math.PI / 2;
      glow.scale.set(3.2, 3.2, 1);
      glow.renderOrder = 4;
      this.group.add(glow, rose);
      this.compass = { rose, glow, turn: 0, wrong: false };
    }
    const { x, z } = hexToWorld(aim.at);
    const y = this.top(aim.at);
    const o = hexToWorld(aim.from);
    // Laid just over the tops of the grass, so it is not lost in it.
    this.compass.rose.position.set(x, y + 0.34, z);
    this.compass.glow.position.set(x, y + 0.335, z);
    // North (up the texture, -y, which lying flat is -z) turned to point from the Sage on past the mark.
    this.compass.turn = Math.atan2(-(x - o.x), -(z - o.z));
    this.compass.wrong = aim.wrong;
  }

  /** The hexes courses are charted to (Chart a Course): a red X painted across each, a little above the ground. */
  setCharts(marks: HexPos[]) {
    const sig = marks.map(posKey).join(" ");
    if (sig === this.chartSig) return;
    this.chartSig = sig;
    this.clear(this.charts);
    for (const pos of marks) {
      const { x, z } = hexToWorld(pos);
      for (const turn of [Math.PI / 4, -Math.PI / 4]) {
        const stroke = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.03, 0.2), new THREE.MeshBasicMaterial({ color: "#ff3030", transparent: true, opacity: 0.92, depthWrite: false }));
        stroke.position.set(x, this.top(pos) + 0.09, z);
        stroke.rotation.y = turn;
        stroke.renderOrder = 4;
        this.charts.add(stroke);
      }
    }
  }

  /** A big triangular warning sign over the enemy making for the alarm bell; null for nobody. */
  setBellGoer(id: string | null) {
    if ((this.bellArrow?.id ?? null) === id) return;
    if (this.bellArrow) {
      this.group.remove(this.bellArrow.arrow);
      this.bellArrow.arrow.material.map?.dispose();
      this.bellArrow.arrow.material.dispose();
      this.bellArrow = null;
    }
    if (!id) return;
    const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: warningTexture(), depthTest: false, transparent: true }));
    sign.renderOrder = 7;
    sign.visible = false;
    this.group.add(sign);
    this.bellArrow = { id, arrow: sign };
  }

  /** A marker over the head of everyone whose turn it is, in the colour given: it follows them as they move. */
  setTurnMarkers(marks: { id: string; color: string }[]) {
    const sig = marks.map((m) => `${m.id}:${m.color}`).join("|");
    if (sig === this.markSig) return;
    this.markSig = sig;
    for (const { mesh } of this.marks) {
      this.group.remove(mesh);
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
    this.marks = marks.map(({ id, color }) => {
      // A little four-sided arrowhead, point down.
      const mesh = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.42, 4), new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.95 }));
      mesh.rotation.x = Math.PI;
      mesh.renderOrder = 6;
      mesh.visible = false;
      this.group.add(mesh);
      return { id, mesh };
    });
  }

  /** Draw the ground as it now is: one sheet per kind of surface, and a rim round the ground that does something (GROUND_RIM). */
  setSurfaces(surfaces: Record<string, { kind: SurfaceKind }>) {
    const sig = Object.entries(surfaces).map(([key, s]) => `${key}:${s.kind}`).sort().join("|");
    if (sig === this.groundSig) return;
    this.groundSig = sig;
    this.clear(this.ground);
    for (const [biome, rim] of Object.entries(GROUND_RIM) as [Biome, { color: string; opacity: number }][]) {
      const hexes = (this.map?.tiles ?? []).filter((t) => t.biome === biome && !t.built);
      if (hexes.length === 0) continue;
      const line = new THREE.LineSegments(this.outline(hexes, 0.035), new THREE.LineBasicMaterial({ color: rim.color, transparent: true, opacity: rim.opacity }));
      line.renderOrder = 1;
      this.ground.add(line);
    }
    this.pulse = [];
    this.goo = [];
    this.flames = [];
    this.sparks = [];
    this.fumes = [];
    const byKind = new Map<SurfaceKind, HexPos[]>();
    for (const [key, s] of Object.entries(surfaces)) {
      const [q, r] = key.split(",").map(Number);
      byKind.set(s.kind, [...(byKind.get(s.kind) ?? []), { q, r }]);
    }
    for (const [kind, hexes] of byKind) {
      let material: THREE.Material;
      if (kind === "oil" || kind === "slime") {
        // Goo: a gloss that rolls and gleams.
        const goo = this.keep(this.sheets, kind, () => gooMaterial(kind, SURFACE_INFO[kind].color));
        this.goo.push(goo);
        material = goo;
      } else if (kind === "poison") {
        // Poison: churning, bubbling and fuming (groundFx.ts).
        const poison = this.keep(this.sheets, kind, () => poisonMaterial(SURFACE_INFO.poison.color));
        this.goo.push(poison);
        material = poison;
        const fumes = poisonFumes(hexes, (p) => ({ ...hexToWorld(p), y: this.top(p) }), SURFACE_INFO.poison.color);
        this.ground.add(fumes);
        this.fumes.push(fumes);
      } else if (kind === "water") {
        // Water: wet, rippling, catching the sky (groundFx.ts).
        const water = this.keep(this.sheets, kind, () => waterMaterial(SURFACE_INFO.water.color));
        this.goo.push(water);
        material = water;
      } else {
        // Web is mostly its threads (webField, below): only a faint sheen of silk lies under them.
        const base = kind === "ice" ? 0.75 : kind === "fire" ? 0.22 : kind === "web" ? 0.14 : 0.6;
        const flat = new THREE.MeshBasicMaterial({ color: SURFACE_INFO[kind].color, transparent: true, opacity: base, depthWrite: false, side: THREE.DoubleSide });
        flat.userData.base = base;
        // Fire stirs; the rest lie still.
        if (kind === "fire") this.pulse.push(flat);
        material = flat;
      }
      if (kind === "fire") {
        // Burning ground: embers, flames and sparks on every hex of it.
        const fire = fireField(hexes, (p) => ({ ...hexToWorld(p), y: this.top(p) }));
        this.ground.add(fire.group);
        this.flames.push(...fire.flames);
        this.sparks.push(fire.sparks);
      }
      if (kind === "web") this.ground.add(webField(hexes, (p) => ({ ...hexToWorld(p), y: this.top(p) }), SURFACE_INFO.web.color));
      const mesh = new THREE.Mesh(this.fill(hexes, 0.03, 0.9), material);
      mesh.renderOrder = 1;
      this.ground.add(mesh);
      // Water's edge is soft: its rim only just shows.
      const rim = new THREE.LineSegments(this.outline(hexes, 0.04), new THREE.LineBasicMaterial({ color: SURFACE_INFO[kind].color, transparent: true, opacity: kind === "water" ? 0.45 : kind === "web" ? 0.5 : 0.9 }));
      rim.renderOrder = 1;
      this.ground.add(rim);
    }
  }

  /**
   * Draw the weather: a pale wash and an outline over its hexes, and rain falling on them or wind
   * streaming across them (snow blown along it, for a Snowstorm), or (a Hurricane) a dark cloud pouring rain over a spinning funnel of wind, or (a Coral Field) branches of coral standing up out of them, or (a Sea Anemone) an anemone on its hex, or (Stone Wall) a wall of stone on them, or (a Depth Charge) a mine on its hex, or (a Smoke Bomb) smoke rolling up off it.
   */
  setWeather(list: { kind: WeatherKind; hexes: HexPos[]; toward?: HexPos }[]) {
    const sig = list.map((w) => `${w.kind}:${w.hexes.map(posKey).join(",")}${w.toward ? `>${w.toward.q},${w.toward.r}` : ""}`).join("|");
    if (sig === this.skySig) return;
    this.skySig = sig;
    this.clear(this.sky);
    // Each wind called up blows hard over its own hexes: the grass and trees there lash about (wind.ts).
    setSqualls(
      list
        .filter((w) => (w.kind === "wind" || w.kind === "snow" || w.kind === "hurricane") && w.hexes.length > 0)
        .map((w) => {
          const pts = w.hexes.map((p) => hexToWorld(p));
          const x = pts.reduce((a, p) => a + p.x, 0) / pts.length;
          const z = pts.reduce((a, p) => a + p.z, 0) / pts.length;
          return { x, z, radius: Math.max(...pts.map((p) => Math.hypot(p.x - x, p.z - z))) + 1.2, power: w.kind === "hurricane" ? 2.4 : 1.4 };
        }),
    );
    this.drift = [];
    this.clouds = [];
    this.vortices = [];
    this.winds = [];
    this.quakes = [];
    this.sirens = [];
    this.smokes = [];
    this.fates = [];
    for (const w of list) {
      const color = WEATHER_INFO[w.kind].color;
      const wash = new THREE.Mesh(this.fill(w.hexes, 0.05, 0.95), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
      wash.renderOrder = 2;
      this.sky.add(wash);
      const rim = new THREE.LineSegments(this.outline(w.hexes, 0.06), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.85 }));
      rim.renderOrder = 2;
      this.sky.add(rim);
      if (w.kind === "coral") {
        this.sky.add(this.coral(w.hexes, color));
        continue;
      }
      if (w.kind === "wall") {
        this.sky.add(this.stones(w.hexes, color));
        continue;
      }
      if (w.kind === "mine") {
        this.sky.add(this.mine(w.hexes, color));
        continue;
      }
      if (w.kind === "anemone") {
        this.sky.add(this.anemone(w.hexes, color));
        continue;
      }
      if (w.kind === "quake") {
        this.sky.add(this.cracked(w.hexes));
        continue;
      }
      if (w.kind === "siren") {
        this.sky.add(this.siren(w.hexes, color, w.toward));
        continue;
      }
      if (w.kind === "destiny") {
        const mark = this.fated(w.hexes, color);
        this.sky.add(mark);
        this.fates.push(mark);
        continue;
      }
      if (w.kind === "smoke") {
        // Thick grey smoke rolling up off every hex of it.
        const smoke = fumes(w.hexes, (p) => ({ ...hexToWorld(p), y: this.top(p) }), new THREE.Color(color), SMOKE_FUMES);
        this.sky.add(smoke);
        this.smokes.push(smoke);
        continue;
      }
      if (w.kind === "hurricane") {
        // The ground dark under it, a heavy storm cloud pouring rain, the wind spinning round under the cloud in a
        // funnel, and gusts streaking across the ground.
        const shade = new THREE.Mesh(this.fill(w.hexes, 0.055, 0.95), new THREE.MeshBasicMaterial({ color: "#0f1a26", transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide }));
        shade.renderOrder = 2;
        this.sky.add(shade);
        this.rain(w.hexes, true);
        this.vortex(w.hexes);
        this.sky.add(this.streaks(w.hexes, color));
        continue;
      }
      if (w.kind === "rain") {
        // The ground in the cloud's shade, the cloud, and its rain.
        const shade = new THREE.Mesh(this.fill(w.hexes, 0.055, 0.95), new THREE.MeshBasicMaterial({ color: "#1b2a3a", transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
        shade.renderOrder = 2;
        this.sky.add(shade);
        this.rain(w.hexes);
        continue;
      }
      // Streaks of air running along the wind over each hex, and motes tumbling in them (a Snowstorm: thick snow
      // falling and blown along).
      const snow = w.kind === "snow";
      this.sky.add(this.streaks(w.hexes, color));
      const per = snow ? 18 : 8;
      const base = new Float32Array(w.hexes.length * per * 3);
      const floor = new Float32Array(w.hexes.length * per);
      let k = 0;
      let f = 0;
      for (const p of w.hexes) {
        const { x, z } = hexToWorld(p);
        const y = this.top(p);
        for (let i = 0; i < per; i++) {
          const a = Math.random() * Math.PI * 2;
          const d = Math.sqrt(Math.random()) * 0.85;
          floor[f++] = y;
          base[k++] = x + Math.cos(a) * d;
          base[k++] = Math.random();
          base[k++] = z + Math.sin(a) * d;
        }
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(base.slice(), 3));
      const points = new THREE.Points(geometry, new THREE.PointsMaterial({ color: snow ? "#ffffff" : color, size: snow ? 0.13 : 0.1, transparent: true, opacity: snow ? 0.95 : 0.8, depthWrite: false }));
      this.sky.add(points);
      this.drift.push({ points, base, floor, ...(snow ? { snow } : {}) });
    }
  }

  /**
   * A rain cloud over `hexes` (Soothing Rain): low-poly puffs, pale on top and heavy and grey underneath, lit and
   * inked as the figures are, half see-through so whoever stands under it can still be seen; and pale streaks
   * of rain falling from its belly to the ground. `storm` (a Hurricane): a dark cloud, the rain twice as thick, falling
   * faster and slanting in the wind, and no healing rising from the ground.
   */
  private rain(hexes: HexPos[], storm = false) {
    const cloud = new THREE.Group();
    const puff = new THREE.IcosahedronGeometry(1, 1);
    // Cool greys with a little cool light of their own, so the cloud stays a rain cloud in warm afternoon sun.
    // See-through, so whoever stands in the rain and the ground under it show; writing depth all the same, so only the
    // cloud's near side is seen and not every puff and outline behind it muddled through it.
    const top = new THREE.MeshLambertMaterial({ color: storm ? "#7d8a9c" : "#c9d4e4", emissive: storm ? "#141c2a" : "#1f2b40", transparent: true, opacity: 0.55 });
    const belly = new THREE.MeshLambertMaterial({ color: storm ? "#3c4757" : "#76869f", emissive: storm ? "#0b111b" : "#141c2c", transparent: true, opacity: storm ? 0.7 : 0.6 });
    const ink = inkLine(new THREE.MeshBasicMaterial({ color: OUTLINE, side: THREE.BackSide, transparent: true, opacity: 0.45 }));
    const lay = (x: number, y: number, z: number, r: number, flat: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(puff, mat);
      m.position.set(x, y, z);
      m.scale.set(r, r * flat, r);
      const edge = new THREE.Mesh(puff, ink);
      edge.scale.setScalar(1.07);
      m.add(edge);
      m.userData.breath = Math.random() * Math.PI * 2;
      cloud.add(m);
    };
    for (const p of hexes) {
      const { x, z } = hexToWorld(p);
      const y = this.top(p) + CLOUD_HEIGHT;
      lay(x, y + 0.15, z, 0.6, 0.75, top);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + Math.random();
        lay(x + Math.cos(a) * 0.55, y + Math.random() * 0.15, z + Math.sin(a) * 0.55, 0.38 + Math.random() * 0.15, 0.8, top);
      }
      for (let i = 0; i < 2; i++) {
        const a = Math.random() * Math.PI * 2;
        lay(x + Math.cos(a) * 0.3, y - 0.22, z + Math.sin(a) * 0.3, 0.55, 0.42, belly);
      }
    }
    cloud.renderOrder = 3;
    // Its middle, which it grows in from.
    const middle = new THREE.Vector3();
    for (const p of hexes) {
      const { x, z } = hexToWorld(p);
      middle.add(new THREE.Vector3(x, this.top(p) + CLOUD_HEIGHT, z));
    }
    cloud.userData.middle = middle.divideScalar(Math.max(1, hexes.length));
    this.sky.add(cloud);
    // Streaks of rain: each drop a thin pale line, falling from the belly to the ground and starting again.
    const per = storm ? 60 : 30;
    const drops = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, storm ? 0.42 : 0.3, 0.03), new THREE.MeshBasicMaterial({ color: storm ? "#bcd6ee" : "#d6ecff", transparent: true, opacity: 0.85, depthWrite: false }), hexes.length * per);
    const base = new Float32Array(hexes.length * per * 3);
    const floor = new Float32Array(hexes.length * per);
    let k = 0;
    let f = 0;
    for (const p of hexes) {
      const { x, z } = hexToWorld(p);
      const y = this.top(p);
      for (let i = 0; i < per; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = Math.sqrt(Math.random()) * 0.85;
        floor[f++] = y;
        base[k++] = x + Math.cos(a) * d;
        base[k++] = Math.random();
        base[k++] = z + Math.sin(a) * d;
      }
    }
    drops.frustumCulled = false;
    this.sky.add(drops);
    const rising = storm ? undefined : this.rising(hexes);
    // (How see-through each part is at its fullest: the combat view thins the cloud further, see tickSky.)
    this.clouds.push({ cloud, drops, base, floor, born: -1, veil: [top, belly, ink, drops.material as THREE.Material].map((material) => ({ material, full: material.opacity })), ...(rising ? { rising } : {}), ...(storm ? { pour: 2.6, slant: 0.45 } : {}) });
  }

  /**
   * A hurricane's funnel over the middle of `hexes`: rings of pale wind, narrow at the ground and wide under the cloud,
   * each tipped a little its own way, spinning round (tickSky); and spray and torn leaves whirled up round it in a
   * spiral, faster low down, and starting again at the ground.
   */
  private vortex(hexes: HexPos[]) {
    const middle = new THREE.Vector3();
    for (const p of hexes) {
      const { x, z } = hexToWorld(p);
      middle.add(new THREE.Vector3(x, this.top(p), z));
    }
    middle.divideScalar(Math.max(1, hexes.length));
    const funnel = new THREE.Group();
    funnel.position.copy(middle);
    const material = new THREE.MeshBasicMaterial({ color: "#dfeaf2", transparent: true, opacity: 0.42, depthWrite: false });
    const rings: THREE.Mesh[] = [];
    const n = 7;
    for (let i = 0; i < n; i++) {
      const h = i / (n - 1);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22 + h * 1.05, 0.03 + h * 0.025, 4, 28, Math.PI * (1.4 + Math.random() * 0.5)), material);
      ring.position.y = 0.15 + h * (CLOUD_HEIGHT - 0.6);
      ring.rotation.set(Math.PI / 2 + (Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.25, Math.random() * Math.PI * 2);
      ring.userData.spin = 4.5 - h * 2;
      ring.renderOrder = 3;
      funnel.add(ring);
      rings.push(ring);
    }
    this.sky.add(funnel);
    // Each mote: where round it starts, how far up it starts, and whether it is spray or a leaf.
    const count = 110;
    const base = new Float32Array(count * 2);
    const colors = new Float32Array(count * 3);
    const spray = new THREE.Color("#e8f4ff");
    const leaf = new THREE.Color("#6f8f4a");
    for (let i = 0; i < count; i++) {
      base[i * 2] = Math.random() * Math.PI * 2;
      base[i * 2 + 1] = Math.random();
      const c = i % 5 === 0 ? leaf : spray;
      colors.set([c.r, c.g, c.b], i * 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    const motes = new THREE.Points(geometry, new THREE.PointsMaterial({ size: 0.1, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false }));
    motes.frustumCulled = false;
    motes.renderOrder = 3;
    this.sky.add(motes);
    this.vortices.push({ funnel, rings, motes, base, middle });
  }

  /**
   * Healing crosses rising from the ground over `hexes` (a Soothing Rain's: it heals the caster's side), MENDING.per
   * to a hex, each at its own spot and its own point in the rise: up from the ground, swaying a little, glowing in as
   * it leaves the ground and fading as it goes (tickRising).
   */
  private rising(hexes: HexPos[]): Rising {
    const n = hexes.length * MENDING.per;
    const base = new Float32Array(n * 3);
    const floor = new Float32Array(n);
    let k = 0;
    hexes.forEach((p, h) => {
      const { x, z } = hexToWorld(p);
      for (let i = 0; i < MENDING.per; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = 0.15 + Math.sqrt(Math.random()) * 0.6;
        floor[h * MENDING.per + i] = this.top(p);
        base[k++] = x + Math.cos(a) * d;
        // Its own point in the rise, spread so they do not go up together.
        base[k++] = (i + Math.random() * 0.8) / MENDING.per;
        base[k++] = z + Math.sin(a) * d;
      }
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
    // Added on, not laid over: a cross fades by darkening to nothing, so each can fade on its own.
    const points = new THREE.Points(geometry, new THREE.PointsMaterial({ map: crossTexture(), size: MENDING.size, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    points.frustumCulled = false;
    points.renderOrder = 4;
    this.sky.add(points);
    return { points, base, floor };
  }

  /** The healing crosses of a rain (rising) as they are at `clock`; `shown` (0 to 1) as much as the rain has grown in. */
  private tickRising(r: Rising, clock: number, shown: number) {
    const pos = r.points.geometry.getAttribute("position") as THREE.BufferAttribute;
    const col = r.points.geometry.getAttribute("color") as THREE.BufferAttribute;
    for (let i = 0; i < r.floor.length; i++) {
      const t = (clock / MENDING.period + r.base[i * 3 + 1]) % 1;
      const sway = Math.sin(clock * 2.1 + i * 1.7) * 0.05;
      pos.setXYZ(i, r.base[i * 3] + sway, r.floor[i] + 0.1 + t * MENDING.rise, r.base[i * 3 + 2]);
      // In quickly off the ground, out slowly as it rises.
      const fade = shown * Math.min(1, t / 0.15) * (1 - t) ** 1.5;
      col.setXYZ(i, fade, fade, fade);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }

  /**
   * Streaks of wind over `hexes` (Trade Winds): thin pale strokes at a few heights, each running along the wind across
   * its hex, stretching out as it goes and thinning away, and round again (see tickSky).
   */
  private streaks(hexes: HexPos[], color: string): THREE.InstancedMesh {
    const per = 6;
    const geometry = new THREE.PlaneGeometry(1, 0.035);
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).lerp(new THREE.Color("#ffffff"), 0.3), transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide }), hexes.length * per);
    const base: number[] = [];
    for (const p of hexes) {
      const { x, z } = hexToWorld(p);
      const y = this.top(p);
      for (let i = 0; i < per; i++) base.push(x + (Math.random() - 0.5) * 0.6, y + 0.2 + Math.random() * 0.9, z + (Math.random() - 0.5) * 1.2, Math.random());
    }
    mesh.userData.wind = base;
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    this.winds.push(mesh);
    return mesh;
  }

  /** Branches of coral standing up off each hex, leaning every which way, in a few shades of the colour. */
  private coral(hexes: HexPos[], color: string): THREE.InstancedMesh {
    const per = 7;
    const geometry = new THREE.ConeGeometry(0.06, 1, 5);
    geometry.translate(0, 0.5, 0);
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshLambertMaterial({ flatShading: true }), hexes.length * per);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const tint = new THREE.Color();
    const base = new THREE.Color(color);
    let i = 0;
    for (const p of hexes) {
      const { x, z } = hexToWorld(p);
      const y = this.top(p);
      for (let k = 0; k < per; k++) {
        const a = Math.random() * Math.PI * 2;
        const d = Math.sqrt(Math.random()) * 0.7;
        const tall = 0.18 + Math.random() * 0.28;
        q.setFromEuler(e.set((Math.random() - 0.5) * 0.9, Math.random() * Math.PI, (Math.random() - 0.5) * 0.9));
        m.compose(new THREE.Vector3(x + Math.cos(a) * d, y, z + Math.sin(a) * d), q, new THREE.Vector3(1 + Math.random(), tall, 1 + Math.random()));
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, tint.copy(base).offsetHSL((Math.random() - 0.5) * 0.06, 0, (Math.random() - 0.5) * 0.2));
        i++;
      }
    }
    mesh.renderOrder = 2;
    return mesh;
  }

  /**
   * A Sea Anemone on each of its hexes: a squat body in the middle, and a ring of fronds round it leaning out, their tips
   * pale, wide enough to show round whoever stands on it.
   */
  private anemone(hexes: HexPos[], color: string): THREE.Group {
    const group = new THREE.Group();
    const base = new THREE.Color(color);
    const body = new THREE.MeshLambertMaterial({ color: base.clone().offsetHSL(0, 0, -0.12), flatShading: true });
    const fronds = 16;
    const frond = new THREE.ConeGeometry(0.045, 1, 5);
    frond.translate(0, 0.5, 0);
    const ring = new THREE.InstancedMesh(frond, new THREE.MeshLambertMaterial({ flatShading: true }), hexes.length * fronds);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const tint = new THREE.Color();
    let i = 0;
    for (const p of hexes) {
      const { x, z } = hexToWorld(p);
      const y = this.top(p);
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 0.18, 9), body);
      stalk.position.set(x, y + 0.09, z);
      group.add(stalk);
      for (let k = 0; k < fronds; k++) {
        const a = (k / fronds) * Math.PI * 2 + Math.random() * 0.2;
        const d = 0.3 + Math.random() * 0.12;
        // Leaning out from the middle, a little more or less each.
        q.setFromEuler(e.set(Math.sin(a) * (0.6 + Math.random() * 0.3), 0, -Math.cos(a) * (0.6 + Math.random() * 0.3)));
        m.compose(new THREE.Vector3(x + Math.cos(a) * d, y + 0.12, z + Math.sin(a) * d), q, new THREE.Vector3(1, 0.32 + Math.random() * 0.16, 1));
        ring.setMatrixAt(i, m);
        ring.setColorAt(i, tint.copy(base).offsetHSL((Math.random() - 0.5) * 0.05, 0, 0.05 + Math.random() * 0.12));
        i++;
      }
    }
    ring.renderOrder = 2;
    group.add(ring);
    return group;
  }

  /**
   * A mark of fate on each hex (Destiny): a five-pointed star glowing in its colour, standing on edge over the hex and
   * turning, and a faint column of light under it down to the ground (tickSky).
   */
  private fated(hexes: HexPos[], color: string): THREE.Group {
    const group = new THREE.Group();
    const outline = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = Math.PI / 2 + (i / 10) * Math.PI * 2;
      const r = i % 2 === 0 ? 0.42 : 0.17;
      if (i === 0) outline.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else outline.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    const starGeom = new THREE.ExtrudeGeometry(outline, { depth: 0.08, bevelEnabled: false });
    starGeom.translate(0, 0, -0.04);
    const glow = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 });
    const beam = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide });
    for (const p of hexes) {
      const { x, z } = hexToWorld(p);
      const y = this.top(p);
      const star = new THREE.Mesh(starGeom, glow);
      star.position.set(x, y + 1.3, z);
      star.userData = { star: true, y: y + 1.3 };
      group.add(star);
      const column = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.45, 1.2, 12, 1, true), beam);
      column.position.set(x, y + 0.6, z);
      group.add(column);
    }
    group.renderOrder = 3;
    return group;
  }

  /** Keep the lasting image on this hex out of sight, whether it is drawn yet or not, until `revealImage` (or IMAGE_HOLD). */
  holdImage(hex: HexPos) {
    const key = posKey(hex);
    this.heldImages.set(key, -1);
    this.showImage(key, false);
  }

  /** Show the lasting image held on this hex (a no-op if none is held). */
  revealImage(hex: HexPos) {
    this.revealImageKey(posKey(hex));
  }

  private revealImageKey(key: string) {
    if (!this.heldImages.delete(key)) return;
    this.showImage(key, true);
  }

  private showImage(key: string, on: boolean) {
    for (const s of this.sirens) {
      if (s.key !== key) continue;
      s.body.visible = on;
      for (const r of s.rings) r.visible = on;
    }
  }

  /**
   * A siren's image on each hex (Siren's Call): the same sculpted spirit-water figure the cast raises (fx/sirenFigure.ts),
   * standing at the cast's own height and scale so the cast leads straight into her, singing, her tail hanging to the
   * ground. She bobs and sways, and rings of her song spread out from her and fade (tickSky).
   */
  private siren(hexes: HexPos[], color: string, toward?: HexPos): THREE.Group {
    const group = new THREE.Group();
    for (const p of hexes) {
      const { x, z } = hexToWorld(p);
      const y = this.top(p);
      const fig = buildSiren();
      const body = fig.group;
      // Turned to the ones she sang to, as the cast turns her (moves/sirens_call.ts); none of them: the cast's own default.
      const at = toward ? hexToWorld(toward) : { x, z };
      const yaw = Math.atan2(at.x - x, at.z - z);
      // As the cast leaves her: waist 1.9 above the ground, scale 1.2, so her tail just reaches it.
      body.position.set(x, y + SIREN_WAIST, z);
      body.scale.setScalar(SIREN_SCALE);
      body.userData.y = body.position.y;
      group.add(body);
      // The rings of her song, spreading out over the ground.
      const rings: THREE.Mesh[] = [];
      for (let i = 0; i < 3; i++) {
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(x, y + 0.06, z);
        ring.userData.offset = i / 3;
        ring.renderOrder = 3;
        group.add(ring);
        rings.push(ring);
      }
      const key = posKey(p);
      const held = this.heldImages.has(key);
      body.visible = !held;
      for (const r of rings) r.visible = !held;
      this.sirens.push({ key, body, fig, rings, phase: Math.random() * Math.PI * 2, yaw, last: -1 });
    }
    return group;
  }

  /**
   * Cracked ground (a Guardian's Earthquake): on each hex a few jagged cracks running out from somewhere near its
   * middle, dark over a pale broken edge, lying on the ground however high it is. It trembles until it heaves (tickSky).
   */
  private cracked(hexes: HexPos[]): THREE.Group {
    const group = new THREE.Group();
    const edge = new THREE.MeshBasicMaterial({ color: CRACK_EDGE, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false });
    const dark = new THREE.MeshBasicMaterial({ color: CRACK_DARK, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false });
    for (const p of hexes) {
      const { x, z } = hexToWorld(p);
      const y = this.top(p) + 0.03;
      const cracks = crackPaths({ count: 3, reach: 0.75, width: 0.07, step: 0.16, wander: 0.55, fork: 0.15 });
      const at = { x: x + (Math.random() - 0.5) * 0.4, z: z + (Math.random() - 0.5) * 0.4 };
      for (const [material, wide, lift, order] of [[edge, 2, 0, 2], [dark, 1, 0.004, 3]] as const) {
        const mesh = new THREE.Mesh(crackGeometry(cracks.map((c) => ({ ...c, width: c.width * wide + (wide > 1 ? 0.02 : 0) }))), material);
        mesh.position.set(at.x, y + lift, at.z);
        mesh.rotation.y = Math.random() * Math.PI * 2;
        mesh.renderOrder = order;
        group.add(mesh);
      }
    }
    this.quakes.push(group);
    return group;
  }

  /**
   * A wall (Stone Wall): one wall of rough stone run from hex to hex through the middles of `hexes`, along every pair of
   * them that touch, and on a little past each end, in courses whose joints break against the course under them; a
   * squared pier where two runs meet, a coping along the top and merlons on it, in shades of the colour. Each run climbs
   * or drops with the ground between the two hexes it joins.
   */
  private stones(hexes: HexPos[], color: string): THREE.InstancedMesh {
    const SIX = [{ q: 1, r: 0 }, { q: 1, r: -1 }, { q: 0, r: -1 }, { q: -1, r: 0 }, { q: -1, r: 1 }, { q: 0, r: 1 }];
    const COURSES = 3;
    const COURSE = 0.28;
    const BRICK = 0.42;
    const THICK = 0.44;
    const high = COURSES * COURSE;
    type End = { x: number; y: number; z: number };
    const at = (p: HexPos): End => ({ ...hexToWorld(p), y: this.top(p) });
    const runs: [End, End][] = [];
    const keys = new Set(hexes.map(posKey));
    const turns = new Map<string, number[]>();
    const lean = (p: HexPos, to: End) => {
      const a = at(p);
      const list = turns.get(posKey(p)) ?? [];
      list.push(Math.atan2(-(to.z - a.z), to.x - a.x));
      turns.set(posKey(p), list);
    };
    for (const p of hexes) {
      const near = SIX.map((d) => ({ q: p.q + d.q, r: p.r + d.r })).filter((n) => keys.has(posKey(n)));
      for (const n of near) {
        lean(p, at(n));
        if (posKey(p) < posKey(n)) runs.push([at(p), at(n)]);
      }
      // An end: on a little past its middle, away from the hex it joins (or both ways, for a wall of one hex).
      const a = at(p);
      const away = near.length === 1 ? [{ x: a.x - (at(near[0]).x - a.x), z: a.z - (at(near[0]).z - a.z) }] : near.length === 0 ? [{ x: a.x + 1, z: a.z }, { x: a.x - 1, z: a.z }] : [];
      for (const o of away) {
        const len = Math.hypot(o.x - a.x, o.z - a.z);
        runs.push([a, { x: a.x + ((o.x - a.x) / len) * 0.62, y: a.y, z: a.z + ((o.z - a.z) / len) * 0.62 }]);
      }
    }
    // Every block of it, before it is made: where its foot's middle is, which way it runs, and its size.
    const blocks: { x: number; y: number; z: number; yaw: number; sx: number; sy: number; sz: number; tone: number }[] = [];
    for (const [a, b] of runs) {
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const yaw = Math.atan2(-(b.z - a.z), b.x - a.x);
      const along = (t: number) => ({ x: a.x + ((b.x - a.x) * t) / len, y: a.y + ((b.y - a.y) * t) / len, z: a.z + ((b.z - a.z) * t) / len });
      for (let c = 0; c < COURSES; c++) {
        // Every other course starts half a block on, so the joints do not line up.
        let t = c % 2 === 1 ? -BRICK / 2 : 0;
        while (t < len) {
          const from = Math.max(0, t);
          const to = Math.min(len, t + BRICK);
          if (to - from > 0.06) {
            const mid = along((from + to) / 2);
            blocks.push({ ...mid, y: mid.y + c * COURSE, yaw: yaw + (Math.random() - 0.5) * 0.06, sx: to - from - 0.03, sy: COURSE * (0.9 + Math.random() * 0.1), sz: THICK * (0.94 + Math.random() * 0.08), tone: (Math.random() - 0.5) * 0.18 });
          }
          t += BRICK;
        }
      }
      // The coping along the top, a little proud of the face, and merlons standing on it.
      const mid = along(len / 2);
      blocks.push({ ...mid, y: mid.y + high, yaw, sx: len, sy: 0.07, sz: THICK + 0.08, tone: 0.08 });
      for (let t = 0.2; t < len - 0.1; t += 0.5) {
        const m = along(t);
        blocks.push({ ...m, y: m.y + high + 0.07, yaw, sx: 0.24, sy: 0.2, sz: THICK * 0.8, tone: (Math.random() - 0.5) * 0.12 });
      }
    }
    // A pier on each hex's middle, squared to the runs through it, to close the joint where they meet.
    for (const p of hexes) {
      const a = at(p);
      const yaws = turns.get(posKey(p)) ?? [0];
      const yaw = Math.atan2(yaws.reduce((n, y) => n + Math.sin(y), 0), yaws.reduce((n, y) => n + Math.cos(y), 0));
      blocks.push({ ...a, yaw, sx: 0.58, sy: high + 0.12, sz: 0.58, tone: -0.04 });
      blocks.push({ ...a, y: a.y + high + 0.12, yaw, sx: 0.66, sy: 0.08, sz: 0.66, tone: 0.1 });
    }
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    geometry.translate(0, 0.5, 0);
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshLambertMaterial({ flatShading: true }), blocks.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const tint = new THREE.Color();
    const base = new THREE.Color(color);
    blocks.forEach((b, i) => {
      q.setFromEuler(e.set(0, b.yaw, 0));
      m.compose(new THREE.Vector3(b.x, b.y, b.z), q, new THREE.Vector3(b.sx, b.sy, b.sz));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, tint.copy(base).offsetHSL(0, -0.1, b.tone));
    });
    mesh.renderOrder = 2;
    return mesh;
  }

  /**
   * A mine (a Depth Charge) on each of `hexes`: a round iron body studded with horns, banded about its middle, riding
   * a little off the ground, a red light glowing on its crown.
   */
  private mine(hexes: HexPos[], color: string): THREE.Group {
    const group = new THREE.Group();
    const iron = new THREE.MeshLambertMaterial({ color: new THREE.Color(color).offsetHSL(0, 0, -0.18), flatShading: true });
    const band = new THREE.MeshLambertMaterial({ color: new THREE.Color(color).offsetHSL(0, 0, -0.3), flatShading: true });
    const horn = new THREE.MeshLambertMaterial({ color: new THREE.Color(color).offsetHSL(0, 0, 0.08), flatShading: true });
    const light = new THREE.MeshBasicMaterial({ color: "#ff5a3c" });
    const ink = inkLine(new THREE.MeshBasicMaterial({ color: OUTLINE, side: THREE.BackSide }));
    const body = new THREE.IcosahedronGeometry(0.34, 1);
    const hornGeo = new THREE.ConeGeometry(0.06, 0.16, 5);
    hornGeo.translate(0, 0.08, 0);
    const up = new THREE.Vector3(0, 1, 0);
    for (const p of hexes) {
      const { x, z } = hexToWorld(p);
      const y = this.top(p) + 0.42;
      const shell = new THREE.Mesh(body, iron);
      shell.position.set(x, y, z);
      const edge = new THREE.Mesh(body, ink);
      edge.scale.setScalar(1.06);
      shell.add(edge);
      const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.355, 0.355, 0.07, 14), band);
      shell.add(belt);
      // Horns all over it: a ring about its upper half, one more a little lower, and one on its crown.
      const dirs: THREE.Vector3[] = [];
      for (let k = 0; k < 6; k++) dirs.push(new THREE.Vector3(Math.cos((k / 6) * Math.PI * 2), 0.55, Math.sin((k / 6) * Math.PI * 2)));
      for (let k = 0; k < 6; k++) dirs.push(new THREE.Vector3(Math.cos(((k + 0.5) / 6) * Math.PI * 2), -0.45, Math.sin(((k + 0.5) / 6) * Math.PI * 2)));
      for (const d of dirs) {
        d.normalize();
        const h = new THREE.Mesh(hornGeo, horn);
        h.position.copy(d).multiplyScalar(0.31);
        h.quaternion.setFromUnitVectors(up, d);
        shell.add(h);
      }
      const crown = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), light);
      crown.position.set(0, 0.35, 0);
      shell.add(crown);
      group.add(shell);
      // Its shadow on the ground under it.
      const shade = new THREE.Mesh(new THREE.CircleGeometry(0.3, 14), new THREE.MeshBasicMaterial({ color: "#000000", transparent: true, opacity: 0.25, depthWrite: false }));
      shade.rotation.x = -Math.PI / 2;
      shade.position.set(x, y - 0.4, z);
      group.add(shade);
    }
    group.renderOrder = 2;
    return group;
  }

  /** Rain clouds grow in and bob, and their rain falls and starts again at the top; wind blows its motes along and round again. */
  private tickSky(clock: number) {
    const m = SKY_M;
    // A siren bobs and sways as she sings; the rings of her song spread out to 3 hexes and fade.
    for (const [key, since] of this.heldImages) {
      if (since < 0) this.heldImages.set(key, clock);
      else if (clock - since > IMAGE_HOLD || clock < since) this.revealImageKey(key);
    }
    for (const s of this.sirens) {
      // A small sway about the way she faces, no wider than the cast's own, so the cast hands over to her without a turn.
      s.body.rotation.y = s.yaw + Math.sin(clock * 0.6 + s.phase) * 0.12;
      s.body.rotation.z = Math.sin(clock * 1.1 + s.phase) * 0.05;
      s.body.position.y = (s.body.userData.y as number) + Math.sin(clock * 1.4 + s.phase) * 0.05;
      // Her figure's own swaying, singing: redrawn about 30 times a second, since she stays up for rounds.
      if (clock - s.last > 1 / 30 || clock < s.last) {
        s.last = clock;
        s.fig.update(clock + s.phase, 1, 1);
      }
      for (const ring of s.rings) {
        const k = (clock * 0.45 + (ring.userData.offset as number)) % 1;
        // Out to the 3 hexes round her it reaches (a hex's middle is SQRT3 from the next).
        ring.scale.setScalar(0.3 + k * 3 * Math.sqrt(3));
        (ring.material as THREE.MeshBasicMaterial).opacity = 0.45 * (1 - k);
      }
    }
    // Cracked ground trembles: shivering a little this way and that, now and then harder.
    // A mark of fate turns slowly, bobbing over its hex.
    for (const g of this.fates) {
      for (const star of g.children.filter((c) => c.userData.star)) {
        star.rotation.y = clock * 0.8;
        star.position.y = (star.userData.y as number) + Math.sin(clock * 1.6) * 0.08;
      }
    }
    for (const g of this.quakes) {
      const hard = 0.5 + 0.5 * Math.max(0, Math.sin(clock * 1.7)) ** 6;
      g.position.set(Math.sin(clock * 41) * 0.012 * hard, 0, Math.cos(clock * 37) * 0.012 * hard);
    }
    for (const c of this.clouds) {
      if (c.born < 0) c.born = clock;
      // Growing in from nothing as the rain begins, then bobbing, each puff swelling and settling on its own.
      const grow = Math.min(1, (clock - c.born) / 0.7);
      const s = 1 - (1 - grow) ** 3;
      c.cloud.scale.set(s, s, s);
      // While the combat view is on the cloud is thinner still: it is there to be read, and whoever stands under it is seen.
      for (const v of c.veil) v.material.opacity = v.full * (1 - 0.6 * this.renderer.cutaway);
      c.cloud.position.y = Math.sin(clock * 0.8) * 0.05;
      for (const puff of c.cloud.children) puff.rotation.y = Math.sin(clock * 0.5 + (puff.userData.breath as number)) * 0.15;
      // The cloud grows from its own middle, not the map's.
      const middle = c.cloud.userData.middle as THREE.Vector3;
      c.cloud.position.x = middle.x * (1 - s);
      c.cloud.position.z = middle.z * (1 - s);
      c.cloud.position.y += middle.y * (1 - s);
      for (let i = 0; i < c.drops.count; i++) {
        const fall = (clock * (c.pour ?? 1.6) + c.base[i * 3 + 1]) % 1;
        const y = c.floor[i] + 0.13 + (CLOUD_HEIGHT - 0.55) * (1 - fall);
        // A storm's rain is driven slantwise by the wind as it falls.
        m.makeTranslation(c.base[i * 3] + (c.slant ?? 0) * (fall - 0.5), grow < 1 ? -1000 : y, c.base[i * 3 + 2]);
        c.drops.setMatrixAt(i, m);
      }
      c.drops.instanceMatrix.needsUpdate = true;
      if (c.rising) this.tickRising(c.rising, clock, grow);
    }
    // A hurricane's funnel spins, each ring at its own pace and swaying; what it has whirled up spirals up round it.
    for (const v of this.vortices) {
      for (const ring of v.rings) {
        ring.rotation.z = clock * (ring.userData.spin as number);
        ring.position.x = Math.sin(clock * 1.3 + ring.position.y * 2) * 0.08;
        ring.position.z = Math.cos(clock * 1.1 + ring.position.y * 2) * 0.08;
      }
      const pos = v.motes.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const h = (clock * 0.35 + v.base[i * 2 + 1]) % 1;
        const a = v.base[i * 2] + clock * (6 - h * 3.5);
        const r = 0.25 + h * 1.1;
        pos.setXYZ(i, v.middle.x + Math.cos(a) * r, v.middle.y + 0.1 + h * (CLOUD_HEIGHT - 0.5), v.middle.z + Math.sin(a) * r);
      }
      pos.needsUpdate = true;
    }
    // Each streak runs along the wind over its hex, swelling in and thinning away, and round again.
    const q = WIND_TILT;
    const at = SKY_AT;
    const size = SKY_SIZE;
    for (const mesh of this.winds) {
      const base = mesh.userData.wind as number[];
      for (let i = 0; i < mesh.count; i++) {
        const x = base[i * 4];
        const y = base[i * 4 + 1];
        const z = base[i * 4 + 2];
        const phase = base[i * 4 + 3];
        const t = (clock * 0.7 + phase) % 1;
        const swell = Math.sin(Math.PI * t);
        at.set(x - 0.6 + 1.2 * t, y + Math.sin(clock * 2 + phase * 9) * 0.05, z);
        size.set(0.2 + 0.6 * swell, Math.max(0.01, swell), 1);
        m.compose(at, q, size);
        mesh.setMatrixAt(i, m);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (const { points, base, floor, snow } of this.drift) {
      const pos = points.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const bx = base[i * 3];
        const phase = base[i * 3 + 1];
        const bz = base[i * 3 + 2];
        if (snow) {
          // Falling from well over the ground to it, blown along the wind as it comes, and starting again.
          const fall = (clock * 0.35 + phase) % 1;
          pos.setXYZ(i, bx + (fall - 0.5) * 0.7 + Math.sin(clock * 1.5 + i) * 0.06, floor[i] + 0.05 + (1 - fall) * 1.8, bz + Math.cos(clock * 1.3 + i) * 0.06);
          continue;
        }
        // Low over the ground, running along and round again.
        const run = ((clock * 0.5 + phase) % 1) - 0.5;
        pos.setXYZ(i, bx + run * 0.9, floor[i] + 0.2 + phase * 0.7 + Math.sin(clock * 2 + i) * 0.05, bz + Math.sin(clock + i) * 0.08);
      }
      pos.needsUpdate = true;
    }
  }
}

/** The alarm warning sign (setBellGoer): a rounded yellow triangle in a thick red rim, with a dark "!" in it. */
function warningTexture(): THREE.CanvasTexture {
  const S = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = S;
  const g = canvas.getContext("2d")!;
  const tri = (inset: number) => {
    const top = { x: S / 2, y: 22 + inset * 1.6 };
    const left = { x: 18 + inset * 1.4, y: S - 30 - inset * 0.8 };
    const right = { x: S - 18 - inset * 1.4, y: S - 30 - inset * 0.8 };
    g.beginPath();
    g.moveTo(top.x, top.y);
    g.lineTo(right.x, right.y);
    g.lineTo(left.x, left.y);
    g.closePath();
  };
  g.lineJoin = "round";
  // A dark outline, so it reads against bright ground and dark alike.
  tri(0);
  g.lineWidth = 34;
  g.strokeStyle = "#3a0000";
  g.stroke();
  g.fillStyle = "#e11d1d";
  g.lineWidth = 22;
  g.strokeStyle = "#e11d1d";
  g.stroke();
  g.fill();
  tri(22);
  g.fillStyle = "#ffd23f";
  g.lineWidth = 10;
  g.strokeStyle = "#ffd23f";
  g.stroke();
  g.fill();
  // The "!": a tapered bar and a dot.
  g.fillStyle = "#1a1208";
  g.beginPath();
  g.moveTo(S / 2 - 15, 92);
  g.lineTo(S / 2 + 15, 92);
  g.lineTo(S / 2 + 8, 168);
  g.lineTo(S / 2 - 8, 168);
  g.closePath();
  g.fill();
  g.beginPath();
  g.arc(S / 2, 193, 13, 0, Math.PI * 2);
  g.fill();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
