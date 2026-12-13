// The people and creatures of the world as small low-poly models, built from
// primitives like the furniture (props.ts) and the places on the map. A
// figure is a handful of jointed parts (legs, arms, head, whatever is held),
// each one merged mesh with its colours on the vertices, so it can walk,
// breathe, swing and lie down for a few draw calls.
//
// Everything is modelled in the old sprite's pixels: a person is about 17
// units from the soles to the crown, on a 22-unit frame. `setSize` scales
// that frame to world units. A figure faces +z; its right hand is at -x.
//
// Heroes wear what they have equipped: every base item and every weapon has
// its own shape, with its rarity colour as the trim. The weapons and shields
// in their hands are the very models of their item icons (gearModels.ts).

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { ConvexGeometry } from "three/examples/jsm/geometries/ConvexGeometry.js";
import { inkLine } from "./fancy";
import { APPEARANCE_OPTIONS, GARB_PREFIX, HAIR_COLORS, SKIN_TONES, INK_COLORS, INK_LEVELS, INK_REGIONS, RARITY_COLOR, WEAPONS, WEAPON_ICON, appearanceK, decodeInk, inkCell, eyePatchOf, limbsOf, inkColorOf, inkLevelOf, wearsLanternHelm, type Appearance, type Emote, type Ink, type InkRegion, type InkView, type Outfit, type Slot } from "@heylets/world";
import type { Look } from "./looks";
import { torchFlame } from "./torchFlame";
import { gaze, rebound, taper, tint, writhe } from "./tentacle";
import { flipperStroke, type DomeRing } from "./shell";
import { chainAlong, ease, spineEnd, travelling, type SpinePt } from "./serpent";
import { beatWings, hidePuff, puffFeathers } from "./birdKit";
import { buildLowPoly, disposeLowPoly, type Dangle, type Spin } from "./gearModels";
import { makeSilhouette, type Silhouette } from "./silhouette";
import { anchorsForKind, type AnchorSpec } from "./fx/anchors";
import { barnacles, coralTuft, dripAt, jawClack, kelpStrand, SEA_FLOOR, swayKelp } from "./drownedKit";
import { bubbleAt, dropAt, makeSpray, sway, throwSpray, waterShades } from "./waterBody";

export const OUTLINE = "#1b1830";
/** Set by makeFigure for the figure being built: a fishing rod goes in its right hand (gilded, for a full Catch Book). */
let rodInHand: boolean | "gilded" = false;
/** The diving set's riveted iron, its brass trim and its rope (see lowDiverHelm, lowDiverPlate). */
const DIVE_IRON = "#5d6064";
const DIVE_BRASS = "#b8893a";
const ROPE = "#b49a62";
const GEAR = { steel: "#c9d1dc", shine: "#f1f5fa", iron: "#8b95a5", wood: "#8a5a2b", leather: "#a0683a", gold: "#e0b12e", paper: "#e8dcc0", bone: "#eee6cf", dark: "#2a2740" };
/** The frame a figure is modelled in, in model units: `setSize(1)` makes this one world unit tall. */
export const FRAME = 22;

type Rot = [number, number, number];
const ONE = new THREE.Vector3(1, 1, 1);
const HALF_PI = Math.PI / 2;

/** A colour a little lighter (k > 0) or darker (k < 0). */
/** A colour (#rrggbb) darkened to `k` of itself as it shows on screen, its hue kept. */
function darker(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (shift: number) => Math.round(((n >> shift) & 255) * k);
  return ((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, "0");
}

function tone(hex: string, k: number): string {
  return `#${new THREE.Color(hex).offsetHSL(0, 0, k).getHexString()}`;
}

/**
 * Tattoo ink: lit and shaded like the body (with the same floor of light and form shading), see-through by each
 * vertex colour's alpha, never hiding what is behind it from the depth test, and pulled a hair toward the eye over the skin.
 */
function inkMaterial(): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", FIGURE_LIGHT);
  };
  m.customProgramCacheKey = () => "gq-figure-ink";
  return m;
}

/**
 * How far a figure's light is eased from its facets toward its rounded normals (see roundNormals): 0 lights each
 * flat face in one tone, 1 shades every piece as smoothly as a pebble. A trace of the facets is kept, so a
 * shape's planes still read.
 */
const SMOOTHING = 0.85;

/**
 * Soft shading: the face's own normal (worked out from the slope of the surface, as flat shading does) mixed
 * toward the rounded normal handed down from the piece's corners, so light rolls over a shoulder or a helmet
 * instead of stepping from face to face.
 */
const SOFTEN = /* glsl */ `
{
  vec3 facet = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) );
  normal = normalize( mix( facet, normal, ${SMOOTHING.toFixed(2)} ) );
}`;

/**
 * Rounded normals for one piece: at each corner, the faces that meet there averaged, each by the angle it makes
 * at that corner (so a box's corner leans equally to its three sides however its faces are cut into triangles).
 * Shared only within the piece, so a sleeve never rounds into the arm it sits on.
 */
function roundNormals(g: THREE.BufferGeometry) {
  const pos = g.getAttribute("position");
  const key = (i: number) => `${Math.round(pos.getX(i) * 1000)},${Math.round(pos.getY(i) * 1000)},${Math.round(pos.getZ(i) * 1000)}`;
  const sums = new Map<string, THREE.Vector3>();
  const corner = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const face = new THREE.Vector3();
  const keys: string[] = [];
  for (let f = 0; f < pos.count; f += 3) {
    for (let k = 0; k < 3; k++) corner[k].fromBufferAttribute(pos, f + k);
    face.subVectors(corner[1], corner[0]).cross(ab.subVectors(corner[2], corner[0]));
    for (let k = 0; k < 3; k++) keys[f + k] = key(f + k);
    if (face.lengthSq() < 1e-14) continue;
    face.normalize();
    for (let k = 0; k < 3; k++) {
      ab.subVectors(corner[(k + 1) % 3], corner[k]);
      ac.subVectors(corner[(k + 2) % 3], corner[k]);
      const angle = ab.angleTo(ac);
      let sum = sums.get(keys[f + k]);
      if (!sum) sums.set(keys[f + k], (sum = new THREE.Vector3()));
      sum.addScaledVector(face, angle);
    }
  }
  const normals = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const sum = sums.get(keys[i]);
    if (sum && sum.lengthSq() > 0) {
      face.copy(sum).normalize();
      normals.set([face.x, face.y, face.z], i * 3);
    }
  }
  g.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
}

/**
 * Form shading, on top of the scene's own light: a soft key light from the viewer's upper left, so every figure
 * has a lit side and a shaded side wherever it stands and whatever the hour, and a little darkening where its
 * surface turns away toward its edges, so a head or a sleeve reads as round. The bright sky light outdoors fills
 * a figure almost evenly on its own, and without outlines it would look cut from paper.
 * `shade` is how much darker the side away from the key gets, `light` how much brighter the side toward it, `edge`
 * how much darker its rim. A surface facing the viewer square on is left about as it was.
 *
 * The light is first held to full white: a pale shirt in the sun is lit well past it, and would come out the same
 * flat white however it was shaded. The colour grade (post.ts) clips there anyway, so nothing else changes.
 */
const FORM = { shade: 0.24, light: 0.06, edge: 0.2 };
const FORM_SHADING = /* glsl */ `
{
  outgoingLight = min( outgoingLight, vec3( 1.0 ) );
  vec3 key = normalize( vec3( -0.5, 0.75, 0.45 ) );
  float toward = clamp( dot( normal, key ) * 0.5 + 0.5, 0.0, 1.0 );
  vec3 toEye = isOrthographic ? vec3( 0.0, 0.0, 1.0 ) : normalize( vViewPosition );
  float facing = smoothstep( 0.0, 0.6, clamp( dot( normal, toEye ), 0.0, 1.0 ) );
  outgoingLight *= mix( ${(1 - FORM.shade).toFixed(2)}, ${(1 + FORM.light).toFixed(2)}, toward ) * mix( ${(1 - FORM.edge).toFixed(2)}, 1.0, facing );
}`;

/**
 * Never darker than a third of its own colour (nobody vanishes at night), then shaped by FORM_SHADING, which
 * holds by night too, so a figure keeps its roundness in the dark.
 */
const FIGURE_LIGHT = `outgoingLight = max(outgoingLight, diffuseColor.rgb * 0.32);${FORM_SHADING}\n  #include <opaque_fragment>`;

/** Lit like the furniture, with the figures' floor of light and form shading (see FIGURE_LIGHT). */
function bodyMaterial(): THREE.MeshLambertMaterial {
  return litLikeFigure(new THREE.MeshLambertMaterial({ vertexColors: true }), "gq-figure-body");
}

/**
 * Lights a Lambert material as a figure is lit (its floor of light at night and its form shading), so something drawn
 * outside a figure but meant as part of it, such as the coils a kraken's arm winds round someone (SpellFx.coil),
 * looks the same colour as it beside it. `key` names its shader for three's cache.
 */
export function litLikeFigure(m: THREE.MeshLambertMaterial, key = "gq-figure-lit"): THREE.MeshLambertMaterial {
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <normal_fragment_begin>", `#include <normal_fragment_begin>${SOFTEN}`)
      .replace("#include <opaque_fragment>", FIGURE_LIGHT);
  };
  m.customProgramCacheKey = () => key;
  return m;
}

/** The mud a figure picks up, and how high up it it reaches, in model units. */
const MUD = new THREE.Color("#5a4630");
const MUD_HEIGHT = 6.5;

/** A small seeded generator, so a figure's patches fall the same way every time it is built. */
let seed = 1;
function rand(): number {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}

/**
 * Lets a figure fade away: a share of its pixels, in a fine fixed pattern, are simply not drawn, more of them
 * the further it has faded. It stays solid where it is drawn, so its parts still hide each other properly
 * (which see-through materials would not), and the pattern suits the pixels. `fade.value` is how much of it
 * is left, 1 to 0. Keeps any shader changes the material already has.
 */
/**
 * What is worn over what, as a number each piece carries (its `layer`): the legs under the hem of whatever is
 * worn on the body, a hood's mantle over the body and the tops of the arms, and headgear over the hair and the head.
 */
const TIER = { legs: -1, body: 0, mantle: 1, headgear: 2 };
/** The layer whatever is drawn next belongs to (see TIER): set round the drawing of legs and of headgear. */
let tier = TIER.body;
/** How much nearer one layer is drawn than the one under it, in the figure's own units. */
const LAYER_LIFT = 0.3;

/**
 * Layers: a piece on an outer layer is drawn a little nearer the eye in depth only (it does not move or grow on
 * the screen), by its layer's share of LAYER_LIFT at the figure's own scale. So where a helmet and the hair
 * under it nearly touch, or the top of a thigh swings out through a tunic's hem, the outer one is what shows,
 * with no piece resized to make room.
 */
const LAYERED = /* glsl */ `
{
  float lift = layer * ${LAYER_LIFT.toFixed(2)} * length( modelViewMatrix[ 1 ].xyz );
  vec4 nearer = projectionMatrix * ( mvPosition + vec4( 0.0, 0.0, lift, 0.0 ) );
  gl_Position.z = nearer.z / nearer.w * gl_Position.w;
}`;

function fadeable<M extends THREE.Material>(material: M, fade: { value: number }, key: string): M {
  const before = material.onBeforeCompile;
  material.onBeforeCompile = function (shader, renderer) {
    before.call(this, shader, renderer);
    shader.uniforms.figureFade = fade;
    shader.vertexShader = shader.vertexShader.replace("void main() {", "attribute float layer;\nvoid main() {").replace("#include <project_vertex>", `#include <project_vertex>${LAYERED}`);
    shader.fragmentShader = shader.fragmentShader.replace(
      "void main() {",
      /* glsl */ `uniform float figureFade;
float figureDither() {
  ivec2 p = ivec2( mod( gl_FragCoord.xy, 4.0 ) );
  float m[16] = float[16]( 0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0 );
  return ( m[ p.x + p.y * 4 ] + 0.5 ) / 16.0;
}
void main() {
  if ( figureFade < 1.0 && figureFade <= figureDither() ) discard;`,
    );
  };
  material.customProgramCacheKey = () => key;
  return material;
}

/**
 * People (heroes, townsfolk and the humanoid enemies) are drawn low-poly, from tapered, faceted shapes with
 * exaggerated proportions (a big head, big hands and feet, broad shoulders over a narrow waist). The old box
 * people can be brought back per browser from the dev toolbox, to compare (it reloads the page); a hero who
 * has chosen how they look (appearance.ts) is low-poly regardless. The creatures (see rigFor) are drawn
 * low-poly too, from the same tapered, faceted shapes, and have no box models left.
 */
export const BLOCKY_KEY = "gq.dev.blockyPeople";
const BLOCKY_PREF = (() => {
  try {
    return localStorage.getItem(BLOCKY_KEY) === "1";
  } catch {
    return false;
  }
})();
/** How much bigger a low-poly head is than the box head it stands in for: a hat or helmet drawn in its space grows with it. */
const BIG_HEAD = 1.22;
/** Set by makeFigure for the figure being built: whether it is low-poly, and the look its hero chose (if any). */
let lowPoly = false;
let chosen: Appearance | null = null;

/** The body's proportions for the figure being built, from its chosen appearance: 1 is the usual for each. */
interface Measures {
  legs: number;
  girth: number;
  shoulders: number;
  /** How wide the hips are, so how far apart the legs stand. */
  hips: number;
  head: number;
  /** How thick the legs are, over the build (see LEGS). */
  legGirth: number;
  /** How long the arms are, and how thick over the build (see ARMS). */
  armLen: number;
  armGirth: number;
  /** The side (-1 right, 1 left) whose shin is a peg, and whose hand is a hook, or 0 for none. */
  peg: number;
  hook: number;
  /** How much fuller the chest is: 1 for a female body, 0 for a male one (see chestRings). */
  bust: number;
}
const USUAL: Measures = { legs: 1, girth: 1, shoulders: 1, hips: 1, head: 1, legGirth: 1, armLen: 1, armGirth: 1, peg: 0, hook: 0, bust: 0 };
let m: Measures = USUAL;
function measuresOf(look: Appearance | null): Measures {
  if (!look) return USUAL;
  const legs = limbsOf("legs", look);
  const arms = limbsOf("arms", look);
  const side = (s?: "right" | "left") => (s === "right" ? -1 : s === "left" ? 1 : 0);
  return {
    legs: appearanceK("height", look) * legs.len,
    girth: appearanceK("build", look),
    shoulders: appearanceK("shoulders", look),
    hips: appearanceK("hips", look),
    head: appearanceK("headSize", look),
    legGirth: legs.thick,
    armLen: arms.len,
    armGirth: arms.thick,
    peg: side(legs.side),
    hook: side(arms.side),
    bust: look.body === "female" ? 1 : 0,
  };
}

/** One ring of a loft: its height, its half-width (x) and half-depth (z), and how far forward its middle is. */
type Ring = readonly [y: number, rx: number, rz: number, dz?: number];
type Pt = [number, number, number];

/**
 * A faceted tube through elliptical rings stacked up y, capped at both ends: a limb, a torso, a head. Its
 * sides are turned half a step so a flat face, not an edge, looks along +z.
 */
/** How a loft is closed: `open` leaves off the cap at its first ring (or both ends); `inward` faces it inward, to be seen from inside. */
interface LoftShape {
  open?: "start" | "both";
  inward?: boolean;
  /**
   * Draw each ring up to a point at its +z side (a hood's peak, when the loft is laid on its side): for each ring,
   * lowest first, how far past its half-depth the point reaches, as a share of it. Its sides then put a corner,
   * not a face, at +z, so the point is a point.
   */
  apex?: readonly number[];
  /**
   * Only the front of each ring, this far (in radians) either side of +z: a beard round the jaw, not the neck.
   * The rings keep the corners a whole loft's would have, so the piece lies evenly over a loft of the same
   * sides, and are cut where they reach the arc; each cut end is closed to the rings' middles, a wedge. A list
   * gives each ring its own (in the order the rings are given): the first is the widest, and the corners of a
   * narrower ring are drawn in toward +z in proportion, so every ring has the same corners.
   */
  arc?: number | readonly number[];
}

function loftGeometry(rings: readonly Ring[], sides: number, shape: LoftShape = {}): THREE.BufferGeometry {
  if (shape.arc !== undefined) return arcGeometry(rings, sides, shape.arc);
  const sorted = [...rings].sort((p, q) => p[0] - q[0]);
  const loops = sorted.map(([y, rx, rz, dz = 0], i) =>
    Array.from({ length: sides }, (_, k) => {
      const a = ((k + (shape.apex ? 0 : 0.5)) / sides) * Math.PI * 2;
      // Drawn up to a point at +z: the corner there all the way, its neighbours a little, the rest not at all.
      const lift = shape.apex ? 1 + (shape.apex[i] ?? 0) * Math.max(0, Math.cos(a)) ** 10 : 1;
      return new THREE.Vector3(Math.sin(a) * rx, y, Math.cos(a) * rz * lift + dz);
    }),
  );
  const out: number[] = [];
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) =>
    shape.inward ? out.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z) : out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  for (let i = 0; i + 1 < loops.length; i++) {
    for (let k = 0; k < sides; k++) {
      const n = (k + 1) % sides;
      tri(loops[i][k], loops[i][n], loops[i + 1][n]);
      tri(loops[i][k], loops[i + 1][n], loops[i + 1][k]);
    }
  }
  const cap = (i: number, up: boolean) => {
    const [y, , , dz = 0] = sorted[i];
    const c = new THREE.Vector3(0, y, dz);
    for (let k = 0; k < sides; k++) {
      const n = (k + 1) % sides;
      if (up) tri(c, loops[i][k], loops[i][n]);
      else tri(c, loops[i][n], loops[i][k]);
    }
  };
  if (!shape.open) cap(0, false);
  if (shape.open !== "both") cap(loops.length - 1, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(out, 3));
  g.computeVertexNormals();
  return g;
}

/** The front of a loft, `arc` either side of +z, closed to its middle at both cut ends and at top and bottom (see LoftShape). */
function arcGeometry(rings: readonly Ring[], sides: number, arcs: number | readonly number[]): THREE.BufferGeometry {
  const each = rings.map((r, i) => ({ r, arc: typeof arcs === "number" ? arcs : (arcs[i] ?? arcs[0]) }));
  const arc = each[0].arc;
  each.sort((p, q) => p.r[0] - q.r[0]);
  const sorted = each.map((e) => e.r);
  const step = (Math.PI * 2) / sides;
  // The corners' angles from -arc to arc through +z: the cut ends, and between them each corner a whole loft has.
  const angles = [-arc];
  for (let k = 0; k < sides; k++) {
    const a = (k + 0.5) * step - Math.PI;
    if (a > -arc && a < arc) angles.push(a);
  }
  angles.push(arc);
  const loops = sorted.map(([y, rx, rz, dz = 0], i) => {
    const corner = (a: number) => new THREE.Vector3(Math.sin(a) * rx, y, Math.cos(a) * rz + dz);
    const narrow = each[i].arc / arc;
    if (narrow !== 1) return angles.map((a) => corner(a * narrow));
    return angles.map((a) => {
      // A cut end lies on the side between the two corners either side of it, as the whole loft's would.
      const k = Math.floor(a / step + sides / 2 - 0.5);
      const a0 = (k + 0.5) * step - Math.PI;
      return corner(a0).lerp(corner(a0 + step), (a - a0) / step);
    });
  });
  const middles = sorted.map(([y, , , dz = 0]) => new THREE.Vector3(0, y, dz));
  const out: number[] = [];
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  const last = angles.length - 1;
  for (let i = 0; i + 1 < loops.length; i++) {
    const [lo, hi, m0, m1] = [loops[i], loops[i + 1], middles[i], middles[i + 1]];
    for (let k = 0; k < last; k++) {
      tri(lo[k], lo[k + 1], hi[k + 1]);
      tri(lo[k], hi[k + 1], hi[k]);
    }
    // The two cut ends, each facing away from the other.
    tri(lo[0], m1, m0);
    tri(lo[0], hi[0], m1);
    tri(lo[last], m0, m1);
    tri(lo[last], m1, hi[last]);
  }
  for (let k = 0; k < last; k++) {
    tri(middles[0], loops[0][k + 1], loops[0][k]);
    const top = loops.length - 1;
    tri(middles[top], loops[top][k], loops[top][k + 1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(out, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * A thick sheet between two grids of points the same shape (rows of the same length): its outside `outer`, its
 * inside `inner`, closed round its four edges, one solid. Each face looks away from the middle of its cell.
 */
function sheetGeometry(outer: readonly (readonly Pt[])[], inner: readonly (readonly Pt[])[]): THREE.BufferGeometry {
  const out: number[] = [];
  const v = (p: Pt) => new THREE.Vector3(...p);
  const quad = (mid: THREE.Vector3, ps: Pt[]) => {
    const [a, b, c, d] = ps.map(v);
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    const away = n.dot(a.clone().add(c).multiplyScalar(0.5).sub(mid)) >= 0;
    for (const [p, q, r] of [[a, b, c], [a, c, d]]) (away ? [p, q, r] : [p, r, q]).forEach((w) => out.push(w.x, w.y, w.z));
  };
  const rows = outer.length;
  const cols = outer[0].length;
  for (let i = 0; i + 1 < rows; i++) {
    for (let j = 0; j + 1 < cols; j++) {
      const o = [outer[i][j], outer[i][j + 1], outer[i + 1][j + 1], outer[i + 1][j]];
      const n = [inner[i][j], inner[i][j + 1], inner[i + 1][j + 1], inner[i + 1][j]];
      const mid = [...o, ...n].map(v).reduce((m, p) => m.add(p), new THREE.Vector3()).multiplyScalar(1 / 8);
      quad(mid, o);
      quad(mid, n);
      // The edges of the sheet, where this cell is on one.
      if (i === 0) quad(mid, [o[0], o[1], n[1], n[0]]);
      if (i + 2 === rows) quad(mid, [o[3], o[2], n[2], n[3]]);
      if (j === 0) quad(mid, [o[0], o[3], n[3], n[0]]);
      if (j + 2 === cols) quad(mid, [o[1], o[2], n[2], n[1]]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(out, 3));
  g.computeVertexNormals();
  return g;
}

/** A ring of a hanging loft (see hemmedGeometry): a Ring, and how much of the hem's fall it takes (0 to 1). */
/**
 * A ring of a hanging loft (see hemmedGeometry): a Ring, how much of the hem's fall it takes (0 to 1), and how far
 * either side of the middle it is parted at the front (0, or left out, closed).
 */
type HemRing = readonly [y: number, rx: number, rz: number, dz: number, fall: number, open?: number];

/**
 * Cloth hung in rings stacked up y, open at the bottom and closed at the top: a mantle. Unlike loftGeometry,
 * a corner looks straight along +z (and so one straight back), so the hem can come to a point there; each
 * ring is let down by its `fall` share of `hem(a)`, `a` in radians from +z toward +x. Between rings both
 * parted at the front the cloth is cut there, its two edges each that far from the middle: an opening up the
 * front, closed where a ring is not parted. The cloth is `thick` through, its inside face set in that far and
 * closed to the outside along the hem and the cut, so its edges are a solid's and are outlined like one.
 */
function hemmedGeometry(rings: readonly HemRing[], sides: number, hem: (a: number) => number, thick = 0.14): THREE.BufferGeometry {
  const sorted = [...rings].sort((p, q) => p[0] - q[0]);
  // Each ring runs from its front edge on the +x side round the back to the one on the -x side: on a closed
  // ring the two are the same corner, straight ahead.
  const loopsAt = (inset: number) =>
    sorted.map(([y, rx, rz, dz, fall, open = 0]) => {
      const cut = Math.asin(Math.min(0.9, open / rx));
      return Array.from({ length: sides + 1 }, (_, k) => {
        const a = k === 0 ? cut : k === sides ? Math.PI * 2 - cut : (k / sides) * Math.PI * 2;
        return new THREE.Vector3(Math.sin(a) * (rx - inset), y - fall * hem(a), Math.cos(a) * (rz - inset) + dz);
      });
    });
  const outer = loopsAt(0);
  const inner = loopsAt(thick);
  const out: number[] = [];
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    if (!a.equals(b) && !b.equals(c) && !c.equals(a)) out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };
  // A four-cornered face, `a` to `b` along and `d` to `c` beside them, facing along (b - a) × (d - a).
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) => {
    tri(a, b, c);
    tri(a, c, d);
  };
  const last = sorted.length - 1;
  for (let i = 0; i < last; i++) {
    const [lo, hi, inLo, inHi] = [outer[i], outer[i + 1], inner[i], inner[i + 1]];
    for (let k = 0; k < sides; k++) {
      quad(lo[k], lo[k + 1], hi[k + 1], hi[k]);
      quad(inLo[k], inHi[k], inHi[k + 1], inLo[k + 1]);
    }
    if (!sorted[i][5] !== !sorted[i + 1][5]) {
      // Across the front where a parted ring meets a closed one: the top of the opening.
      quad(lo[sides], lo[0], hi[0], hi[sides]);
      quad(inLo[sides], inHi[sides], inHi[0], inLo[0]);
    } else if (sorted[i][5]) {
      // The two edges of the cut, each facing into the opening.
      quad(lo[0], hi[0], inHi[0], inLo[0]);
      quad(lo[sides], inLo[sides], inHi[sides], hi[sides]);
    }
  }
  // The hem, facing down, from the outside face to the inside one.
  for (let k = 0; k < sides; k++) quad(outer[0][k], inner[0][k], inner[0][k + 1], outer[0][k + 1]);
  // The top, closed outside and in.
  const [y, , , dz] = sorted[last];
  const c = new THREE.Vector3(0, y, dz);
  for (let k = 0; k < sides; k++) {
    tri(c, outer[last][k], outer[last][k + 1]);
    tri(c, inner[last][k + 1], inner[last][k]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(out, 3));
  g.computeVertexNormals();
  return g;
}

/** A box `w` by `h` by `d` about its middle with every corner cut off: the hull of points set back from each corner along its three edges. */
function bevelledBox(w: number, h: number, d: number): THREE.BufferGeometry {
  const b = Math.min(w, h, d) * 0.24;
  const [x, y, z] = [w / 2, h / 2, d / 2];
  const pts: THREE.Vector3[] = [];
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        pts.push(new THREE.Vector3(sx * (x - b), sy * y, sz * z), new THREE.Vector3(sx * x, sy * (y - b), sz * z), new THREE.Vector3(sx * x, sy * y, sz * (z - b)));
      }
    }
  }
  return new ConvexGeometry(pts);
}

/** Points given for one side (+x) and mirrored to the other; any on the middle line kept once. */
const sym = (pts: Pt[]): Pt[] => pts.flatMap(([x, y, z]): Pt[] => (x ? [[x, y, z], [-x, y, z]] : [[x, y, z]]));

/**
 * The outline's shell for a rounded shape: every corner pushed out `by` along the faces that meet there,
 * so the dark edge is the same width all round (a box's shell is simply scaled; a tapered limb's would not be).
 */
export function inflate(g: THREE.BufferGeometry, by: number): THREE.BufferGeometry {
  const pos = g.getAttribute("position");
  const key = (i: number) => `${Math.round(pos.getX(i) * 1000)},${Math.round(pos.getY(i) * 1000)},${Math.round(pos.getZ(i) * 1000)}`;
  const sums = new Map<string, THREE.Vector3>();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let f = 0; f < pos.count; f += 3) {
    a.fromBufferAttribute(pos, f);
    b.fromBufferAttribute(pos, f + 1);
    c.fromBufferAttribute(pos, f + 2);
    const n = b.sub(a).cross(c.sub(a));
    if (n.lengthSq() < 1e-12) continue;
    n.normalize();
    for (let i = f; i < f + 3; i++) {
      const k = key(i);
      let sum = sums.get(k);
      if (!sum) sums.set(k, (sum = new THREE.Vector3()));
      sum.add(n);
    }
  }
  const shell = g.clone();
  shell.deleteAttribute("normal");
  const out = shell.getAttribute("position");
  for (let i = 0; i < out.count; i++) {
    const sum = sums.get(key(i));
    if (!sum || sum.lengthSq() === 0) continue;
    a.copy(sum).normalize().multiplyScalar(by);
    out.setXYZ(i, out.getX(i) + a.x, out.getY(i) + a.y, out.getZ(i) + a.z);
  }
  return shell;
}

/**
 * Cut a piece (three corners a face, with its normals) in two at height `y`: what lies above, what lies below,
 * and how far the cut reaches across (x) and through (z) about its middle. Faces that cross the cut are split
 * along it, their normals carried over, so the two halves still shade as one piece where they meet.
 */
function cutAt(g: THREE.BufferGeometry, y: number): { above: THREE.BufferGeometry; below: THREE.BufferGeometry; span: { x: number; z: number; rx: number; rz: number } | null } {
  const pos = g.getAttribute("position");
  const nor = g.getAttribute("normal") as THREE.BufferAttribute | undefined;
  type V = [number, number, number, number, number, number];
  const sides: [number[], number[]] = [[], []];
  const normals: [number[], number[]] = [[], []];
  let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
  const put = (side: 0 | 1, poly: V[]) => {
    for (let i = 1; i + 1 < poly.length; i++) {
      for (const v of [poly[0], poly[i], poly[i + 1]]) {
        sides[side].push(v[0], v[1], v[2]);
        normals[side].push(v[3], v[4], v[5]);
      }
    }
  };
  for (let f = 0; f < pos.count; f += 3) {
    const tri: V[] = [0, 1, 2].map((k) => [pos.getX(f + k), pos.getY(f + k), pos.getZ(f + k), nor ? nor.getX(f + k) : 0, nor ? nor.getY(f + k) : 0, nor ? nor.getZ(f + k) : 0]);
    const over = tri.map((v) => v[1] >= y);
    if (over.every(Boolean)) put(0, tri);
    else if (!over.some(Boolean)) put(1, tri);
    else {
      const up: V[] = [];
      const down: V[] = [];
      for (let k = 0; k < 3; k++) {
        const a = tri[k];
        const b = tri[(k + 1) % 3];
        (over[k] ? up : down).push(a);
        if (over[k] === over[(k + 1) % 3]) continue;
        const t = (y - a[1]) / (b[1] - a[1]);
        const c = a.map((v, i) => v + (b[i] - v) * t) as V;
        c[1] = y;
        up.push(c);
        down.push(c);
        x0 = Math.min(x0, c[0]);
        x1 = Math.max(x1, c[0]);
        z0 = Math.min(z0, c[2]);
        z1 = Math.max(z1, c[2]);
      }
      put(0, up);
      put(1, down);
    }
  }
  const make = (side: 0 | 1) => {
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.Float32BufferAttribute(sides[side], 3));
    if (nor) out.setAttribute("normal", new THREE.Float32BufferAttribute(normals[side], 3));
    return out;
  };
  return { above: make(0), below: make(1), span: x1 >= x0 ? { x: (x0 + x1) / 2, z: (z0 + z1) / 2, rx: (x1 - x0) / 2, rz: (z1 - z0) / 2 } : null };
}

/** How far out from a limb's own line a piece may reach and still be part of the limb (a sleeve, a bracer): it is cut at the joint. Anything wider (a shield) is not. */
const LIMB_REACH = 2.3;

interface Mats {
  body: THREE.MeshLambertMaterial;
  outline: THREE.MeshBasicMaterial;
  glow: THREE.MeshBasicMaterial;
  /** Tattoo ink: lit like the skin, and as see-through as each cell was inked (its vertex colours' alpha). */
  ink: THREE.MeshLambertMaterial;
}

/** One jointed part: primitives gathered in the joint's own space, then merged into a mesh or three. */
class Part {
  readonly joint = new THREE.Group();
  /** What the part's meshes hang on: scaled for a body's proportions without scaling the joints below it. */
  readonly skin = new THREE.Group();
  private solid: THREE.BufferGeometry[] = [];
  private hull: THREE.BufferGeometry[] = [];
  private lit: THREE.BufferGeometry[] = [];
  private inked: THREE.BufferGeometry[] = [];
  /**
   * A joint part way down this part (an elbow): what is drawn on it below `at` goes to `lower`, which hangs
   * from the joint, and a piece of the limb that crosses the joint is cut in two there (see place).
   */
  private bend: { at: number; lower: Part } | null = null;
  /**
   * Loose fur and the like, riding on the part it hangs from: it falls with that part but is not a body of its own
   * when the figure falls dead (see ragdoll), so spikes standing off a hide do not prop it up on its feet.
   */
  fluff = false;
  /** What its glowing pieces are called, for an effect to find them where they are (Figure.glowAt): a Guardian's "eyes", its "gem". */
  glowTag?: string;

  constructor(parent: THREE.Object3D, x = 0, y = 0, z = 0) {
    this.joint.position.set(x, y, z);
    this.joint.add(this.skin);
    parent.add(this.joint);
  }

  /**
   * Give this part a joint at height `at` (an elbow), with `lower` hanging from it: what is drawn on this part
   * from here on, in its own space as before, is shared out between the two (see place).
   */
  jointAt(at: number, lower: Part): this {
    this.bend = { at, lower };
    return this;
  }

  /** `geometry` is centred on its own origin; `glow` draws it unlit, with no outline. */
  private add(geometry: THREE.BufferGeometry, color: string, x: number, y: number, z: number, rot?: Rot, glow = false, rounded = false, outlined = true): this {
    const at = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rot ?? [0, 0, 0]))), ONE);
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    if (flat !== geometry) geometry.dispose();
    flat.deleteAttribute("uv");
    // A square piece's outline is the same shape a little larger all round, grown about its own middle; a
    // rounded one's is pushed out along its faces, once it is known where the piece goes (see put).
    let shell: THREE.BufferGeometry | null = null;
    if (outlined && !glow && !rounded) {
      flat.computeBoundingBox();
      const size = flat.boundingBox!.getSize(new THREE.Vector3());
      shell = flat.clone();
      shell.deleteAttribute("normal");
      shell.scale((size.x + 2 * edge) / size.x, (size.y + 2 * edge) / size.y, (size.z + 2 * edge) / size.z);
      shell.applyMatrix4(at);
    }
    flat.applyMatrix4(at);
    if (!glow) roundNormals(flat);
    const c = new THREE.Color(color);
    // No two pieces of cloth or plate are quite the same shade. (Not what glows, nor the ink of an eye.)
    if (!glow && color !== OUTLINE && color !== "#ffffff") c.offsetHSL((rand() - 0.5) * 0.02, (rand() - 0.5) * 0.08, (rand() - 0.5) * 0.06);
    this.place(flat, shell, c, glow, outlined && !glow && rounded, tier);
    return this;
  }

  /**
   * Where a piece (already in this part's space) goes. On a part with a joint: above it, here; below it, on the
   * lower part; across it, the limb's own pieces (a sleeve, an arm) are cut in two at the joint, with a round
   * of the same colour set in the joint to fill the gap when it bends, and anything else (too wide to be the
   * limb, or only just over the line) goes whole to the side most of it is on.
   */
  private place(flat: THREE.BufferGeometry, shell: THREE.BufferGeometry | null, c: THREE.Color, glow: boolean, inflated: boolean, layer: number) {
    const bend = this.bend;
    if (!bend) return this.put(flat, shell, c, glow, inflated, layer);
    const down = (g: THREE.BufferGeometry | null) => g?.translate(0, -bend.at, 0) ?? null;
    flat.computeBoundingBox();
    const box = flat.boundingBox!;
    const lower = () => bend.lower.put(down(flat)!, down(shell), c, glow, inflated, layer);
    if (box.max.y <= bend.at) return lower();
    if (box.min.y >= bend.at) return this.put(flat, shell, c, glow, inflated, layer);
    const limb = Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z) <= LIMB_REACH && box.max.y - bend.at >= 0.5 && bend.at - box.min.y >= 0.5;
    if (!limb) return (box.max.y + box.min.y) / 2 < bend.at ? lower() : this.put(flat, shell, c, glow, inflated, layer);
    const cut = cutAt(flat, bend.at);
    const cutShell = shell ? cutAt(shell, bend.at) : null;
    flat.dispose();
    shell?.dispose();
    this.put(cut.above, cutShell?.above ?? null, c, glow, inflated, layer);
    bend.lower.put(down(cut.below)!, down(cutShell?.below ?? null), c, glow, inflated, layer);
    if (cut.span && !glow) {
      // The joint: a ball in a round limb, a barrel across a square one, the size of the cut.
      const { x, z, rx, rz } = cut.span;
      const round = inflated ? new THREE.IcosahedronGeometry(1, 1) : new THREE.CylinderGeometry(1, 1, 2, 10).rotateZ(HALF_PI);
      const knuckle = round.index ? round.toNonIndexed() : round;
      knuckle.deleteAttribute("uv");
      if (inflated) knuckle.scale(rx * 0.98, Math.min(rx, rz) * 0.98, rz * 0.98);
      else knuckle.scale(rx * 0.98, rz * 0.98, rz * 0.98);
      knuckle.translate(x, bend.at, z);
      roundNormals(knuckle);
      this.put(knuckle, null, c, false, inflated || !!shell, layer);
    }
  }

  /** Keep a piece on this part: its outline's shell (made here for a rounded piece), and the piece in its colour. */
  private put(flat: THREE.BufferGeometry, shell: THREE.BufferGeometry | null, c: THREE.Color, glow: boolean, inflated: boolean, layer: number) {
    // Its layer on every corner, and on its outline's shell too, so the two stay together in depth.
    const layered = (g: THREE.BufferGeometry) => g.setAttribute("layer", new THREE.BufferAttribute(new Float32Array(g.getAttribute("position").count).fill(layer), 1));
    layered(flat);
    if (inflated) this.hull.push(inflate(flat, edge));
    else if (shell) this.hull.push(layered(shell));
    const n = flat.getAttribute("position").count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
    flat.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    (glow ? this.lit : this.solid).push(flat);
  }

  /**
   * A box centred on (x, y, z). On a low-poly figure (gear, props, trim) its corners and edges are cut away
   * into facets, so it reads as a cut gem of a block rather than a cube; a sliver (a slit, a string) stays square.
   */
  box(color: string, w: number, h: number, d: number, x = 0, y = 0, z = 0, rot?: Rot): this {
    if (lowPoly && Math.min(w, h, d) >= 0.28) return this.add(bevelledBox(w, h, d), color, x, y, z, rot, false, true);
    return this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, rot);
  }

  /** An upright cylinder (or tapered post) centred on (x, y, z); rounder on a low-poly figure. */
  cyl(color: string, top: number, bottom: number, h: number, x = 0, y = 0, z = 0, sides = 6, rot?: Rot): this {
    return this.add(new THREE.CylinderGeometry(top, bottom, h, lowPoly ? Math.max(sides, 8) : sides), color, x, y, z, rot, false, lowPoly);
  }

  cone(color: string, radius: number, h: number, x = 0, y = 0, z = 0, sides = 4, rot?: Rot): this {
    return this.add(new THREE.ConeGeometry(radius, h, lowPoly ? Math.max(sides, 6) : sides), color, x, y, z, rot, false, lowPoly);
  }

  /** A faceted ball, optionally squashed along each axis. */
  ball(color: string, radius: number, x = 0, y = 0, z = 0, detail = 0, squash?: Rot): this {
    const g = new THREE.IcosahedronGeometry(radius, detail);
    if (squash) g.scale(...squash);
    return this.add(g, color, x, y, z);
  }

  /** A ring standing upright, facing +z. */
  ring(color: string, radius: number, tube: number, x = 0, y = 0, z = 0, rot?: Rot): this {
    return this.add(new THREE.TorusGeometry(radius, tube, lowPoly ? 6 : 4, lowPoly ? 16 : 10), color, x, y, z, rot, false, lowPoly);
  }

  /** A faceted tube through `rings` (see loftGeometry), in this joint's space offset by (x, y, z). */
  loft(color: string, rings: readonly Ring[], sides = 8, x = 0, y = 0, z = 0, rot?: Rot): this {
    return this.add(loftGeometry(rings, sides), color, x, y, z, rot, false, true);
  }

  /**
   * Only the front of a loft through `rings`, `arc` (radians, or one for each ring) either side of +z: a beard
   * (see LoftShape). Turned by `rot`: half a turn about y and it is the back, a fall of hair.
   */
  frontLoft(color: string, rings: readonly Ring[], arc: number | readonly number[], sides = 8, rot?: Rot): this {
    return this.add(loftGeometry(rings, sides, { arc }), color, 0, 0, 0, rot, false, true);
  }

  /** A thick sheet between two grids of points (see sheetGeometry): hair lying on a face. */
  sheet(color: string, outer: readonly (readonly Pt[])[], inner: readonly (readonly Pt[])[]): this {
    return this.add(sheetGeometry(outer, inner), color, 0, 0, 0, undefined, false, true);
  }

  /**
   * A loft left open at its first ring (or both ends; see LoftShape): a mouth, a hood's opening. Facing inward
   * it is a lining, seen only from inside and drawn with no outline.
   */
  shell(color: string, rings: readonly Ring[], sides: number, shape: LoftShape, x = 0, y = 0, z = 0, rot?: Rot): this {
    return this.add(loftGeometry(rings, sides, shape), color, x, y, z, rot, false, !shape.inward, !shape.inward);
  }

  /** Cloth hung through `rings` with its hem let down by `hem` (see hemmedGeometry): a mantle. */
  hanging(color: string, rings: readonly HemRing[], sides: number, hem: (a: number) => number): this {
    return this.add(hemmedGeometry(rings, sides, hem), color, 0, 0, 0, undefined, false, true);
  }

  /** The smallest solid that holds all of `pts`, with no outline: an eye laid on a face (see inlayPoints). */
  inlay(color: string, pts: Pt[]): this {
    return this.add(new ConvexGeometry(pts.map(([px, py, pz]) => new THREE.Vector3(px, py, pz))), color, 0, 0, 0, undefined, false, false, false);
  }

  /** The smallest solid that holds all of `pts`: a wedge, a blade, a shoe. */
  shape(color: string, pts: Pt[], x = 0, y = 0, z = 0, rot?: Rot): this {
    return this.add(new ConvexGeometry(pts.map(([px, py, pz]) => new THREE.Vector3(px, py, pz))), color, x, y, z, rot, false, true);
  }

  /**
   * Triangles lying just over a surface (see inkOn): a tattoo's ink, lit, with no outline, an alpha of it laid
   * over what is under it (the skin shows through faint ink).
   */
  inkGeometry(color: string, alpha: number, positions: number[]): this {
    const bend = this.bend;
    if (bend) {
      // Each little face of ink goes with the piece of the limb it lies on.
      const [above, below]: number[][] = [[], []];
      for (let f = 0; f < positions.length; f += 9) {
        const face = positions.slice(f, f + 9);
        if ((face[1] + face[4] + face[7]) / 3 >= bend.at) above.push(...face);
        else below.push(face[0], face[1] - bend.at, face[2], face[3], face[4] - bend.at, face[5], face[6], face[7] - bend.at, face[8]);
      }
      if (below.length > 0) bend.lower.inkGeometry(color, alpha, below);
      if (above.length === 0) return this;
      positions = above;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    g.computeVertexNormals();
    const c = new THREE.Color(color);
    const n = positions.length / 3;
    const rgba = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) rgba.set([c.r, c.g, c.b, alpha], i * 4);
    g.setAttribute("color", new THREE.BufferAttribute(rgba, 4));
    g.setAttribute("layer", new THREE.BufferAttribute(new Float32Array(n).fill(tier), 1));
    this.inked.push(g);
    return this;
  }

  glowBox(color: string, w: number, h: number, d: number, x = 0, y = 0, z = 0, rot?: Rot): this {
    return this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, rot, true);
  }

  /** A faceted tube through `rings` that glows (unlit, no outline): a lantern's glass. */
  glowLoft(color: string, rings: readonly Ring[], sides = 8, x = 0, y = 0, z = 0): this {
    return this.add(loftGeometry(rings, sides), color, x, y, z, undefined, true);
  }

  /** A ball that glows (unlit, no outline), as `ball`: rounder with `detail`, squashed by `squash`. */
  glowBall(color: string, radius: number, x = 0, y = 0, z = 0, detail = 0, squash?: Rot): this {
    const g = new THREE.IcosahedronGeometry(radius, detail);
    if (squash) g.scale(...squash);
    return this.add(g, color, x, y, z, undefined, true);
  }

  /**
   * A gear model (gearModels.ts) baked into this part, placed by `at`: each of its pieces in its own colour, what
   * glows in the icon glowing here. A piece too fine to take an outline (a string, a finger hole) goes without.
   */
  model(model: THREE.Object3D, at: THREE.Matrix4): this {
    model.updateMatrixWorld(true);
    const size = new THREE.Vector3();
    model.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const source = o.geometry as THREE.BufferGeometry;
      const flat = source.index ? source.toNonIndexed() : source.clone();
      flat.applyMatrix4(new THREE.Matrix4().multiplyMatrices(at, o.matrixWorld));
      const paints = (Array.isArray(o.material) ? o.material : [o.material]) as THREE.MeshLambertMaterial[];
      // A piece of several paints (a log and its cut ends) comes apart into one piece per paint.
      const pieces = paints.length > 1 && flat.groups.length > 0 ? flat.groups.map((g) => ({ g: slice(flat, g.start, g.count), paint: paints[g.materialIndex ?? 0] })) : [{ g: flat, paint: paints[0] }];
      if (pieces[0].g !== flat) flat.dispose();
      for (const { g, paint } of pieces) {
        g.computeBoundingBox();
        const [, middle] = g.boundingBox!.getSize(size).toArray().sort((a, b) => a - b);
        this.add(g, `#${paint.color.getHexString()}`, 0, 0, 0, undefined, !!paint.userData.glow, true, middle >= 3.5 * edge);
      }
    });
    return this;
  }

  get empty(): boolean {
    return this.solid.length === 0 && this.lit.length === 0;
  }

  /** Merge what was gathered into this joint's meshes. */
  build(mats: Mats, made: THREE.BufferGeometry[]) {
    const merged = (list: THREE.BufferGeometry[]) => {
      const g = mergeGeometries(list)!;
      for (const piece of list) piece.dispose();
      made.push(g);
      return g;
    };
    if (this.solid.length > 0) {
      const mesh = new THREE.Mesh(merged(this.solid), mats.body);
      // It takes no shadows (at this size, its own hat's shadow across its face is only noise) and throws
      // none itself: the figure's one still shape does that (see castShape).
      mesh.userData.body = true;
      this.skin.add(mesh);
      // (Gear too fine for an outline has none: see model.)
      if (this.hull.length > 0) this.skin.add(new THREE.Mesh(merged(this.hull), mats.outline));
    }
    if (this.lit.length > 0) {
      const mesh = new THREE.Mesh(merged(this.lit), mats.glow);
      mesh.userData.selfLit = true;
      if (this.glowTag) mesh.userData.glowTag = this.glowTag;
      this.skin.add(mesh);
    }
    if (this.inked.length > 0) {
      // Drawn after the solid body it lies on, so the skin is there to show through.
      const mesh = new THREE.Mesh(merged(this.inked), mats.ink);
      mesh.renderOrder = 1;
      this.skin.add(mesh);
    }
    this.solid = this.hull = this.lit = this.inked = [];
  }
}

/** How thick the dark outline is, in model units, for the figure being built. */
let edge = 0.12;

/** The vertices `start` to `start + count` of a geometry with no index, as a geometry of their own. */
function slice(g: THREE.BufferGeometry, start: number, count: number): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(g.attributes) as [string, THREE.BufferAttribute][]) {
    out.setAttribute(name, new THREE.BufferAttribute(attr.array.slice(start * attr.itemSize, (start + count) * attr.itemSize), attr.itemSize, attr.normalized));
  }
  return out;
}

// ---------- gear in hand ----------

/** How a gear model (gearModels.ts) is held: it is built upright, its front toward +z, in its icon's units. */
interface Hold {
  /** The point of the model the hand closes on, in its own units. */
  grip: Pt;
  /** Its units to the figure's: one for all three ways, or across, along and through it. */
  scale: number | Pt;
  /** How it is turned in the hand, about the grip. */
  turn?: Rot;
  /** Where the grip goes in the part's frame (a hand's fist is at its origin). */
  at?: Pt;
  /** How the arm carries it (see drawHeld). */
  pose?: Carry;
}

/** Turns a model's +x (an axe's blade, a bow's belly, a book's fore-edge) to the front, its face out from the right hand. */
const FORWARD: Rot = [0, -HALF_PI, 0];
/** A shield's turn on the forearm: a little out from the body. */
const ON_ARM: Rot = [0, 0.35, 0];
/** Turns a gun (its barrel up the model, its grip and stock toward -x) to point ahead, grip down. */
const GUN: Rot = [HALF_PI, HALF_PI, 0];
/** And a crossbow (its top toward +z) to point ahead, top up. */
const BOLT: Rot = [-HALF_PI, 0, Math.PI];

/** Each held icon's grip, scaled to stand with the figure: hilts and hafts in the fist, the foot of a staff clear of the ground. */
const HOLD: Record<string, Hold> = {
  // Every blade is held edge forward, its guard fore and aft, so a cut leads with the edge: the models are made
  // flat to the front, and turned in the hand.
  broadsword: { grip: [0, 0.3, 0], scale: 0.72, turn: FORWARD, pose: { tilt: 0.4 } },
  "hammer-drop": { grip: [0, -4, 0], scale: 0.6, turn: FORWARD, pose: { tilt: 0.4 } },
  "wizard-staff": { grip: [0, -3.5, 0], scale: 0.8 },
  "driftwood-staff": { grip: [0, -4.2, 0], scale: 0.8 },
  // Held low on its wrapped grip, so the whirlpool at its head rides above a hat's brim.
  "undertow-staff": { grip: [0, -6, 0], scale: 0.8 },
  "scroll-unfurled": { grip: [0, 1.2, 0], scale: 0.33, turn: FORWARD },
  // Held up in front on the palm, its sigil to the front.
  grimoire: { grip: [0, -6.5, 0], scale: 0.33, at: [0, 0, 0.6], pose: { arm: -0.9 } },
  // Beside the fist, the belly forward and the arrow pointing ahead.
  crossbow: { grip: [3.2, 0, 0], scale: 0.6, turn: FORWARD, at: [-1.4, 0, 0.35] },
  sickle: { grip: [0, -4.5, 0], scale: 0.5, turn: FORWARD, pose: { tilt: 0.4 } },
  orb: { grip: [0, -5, 0], scale: 0.45, pose: { arm: -0.5 } },
  scepter: { grip: [0, -5.5, 0], scale: 0.55, pose: { tilt: 0.3 } },
  "foghorn-axe": { grip: [0, -6.5, 0], scale: 0.65, turn: FORWARD, pose: { tilt: 0.25 } },
  ships_anchor: { grip: [0, -9, 0], scale: 0.65, turn: FORWARD, pose: { tilt: 0.2 } },
  // Sea blades, edge forward like the sword; a knuckle bow comes round in front of the fist.
  cutlass: { grip: [0, 0.3, 0], scale: 0.74, turn: FORWARD, pose: { tilt: 0.4 } },
  sabre: { grip: [0, 0.3, 0], scale: 0.7, turn: FORWARD, pose: { tilt: 0.4 } },
  rapier: { grip: [0, 0.2, 0], scale: 0.72, turn: FORWARD, pose: { tilt: 0.55 } },
  dirk: { grip: [0, 0.5, 0], scale: 0.72, turn: FORWARD, pose: { tilt: 0.6 } },
  // Guns and the crossbow: a pistol in the fist, pointing ahead with its muzzle up a little; the long ones
  // gripped at the wrist of the stock and carried across the chest (see LONG_GUNS and heldGear).
  pistol: { grip: [-2.3, -4.8, 0], scale: 0.58, turn: GUN, pose: { tilt: -0.4 } },
  blunderbuss: { grip: [-1.7, -6.6, 0], scale: 0.62, turn: GUN },
  "harpoon-gun": { grip: [-2.4, -6.6, 0], scale: 0.62, turn: GUN },
  "heavy-crossbow": { grip: [0, -6, 0], scale: 0.62, turn: BOLT },
  // One in each fist (see heldGear).
  gutting_knives: { grip: [0, -1.8, 0], scale: 0.53, turn: FORWARD, pose: { tilt: 0.7 } },
  dirks: { grip: [0, 0.5, 0], scale: 0.58, turn: FORWARD, pose: { tilt: 0.7 } },
  // In the lute's own frame (see drawLute): the belly at the origin.
  lute: { grip: [0, -3, 0], scale: 0.5 },
  // The signature weapons.
  "chainshot-flail": { grip: [0, -3.8, 0], scale: 0.75, turn: FORWARD, pose: { tilt: 0.3 } },
  "barometer-rod": { grip: [0, -3.5, 0], scale: 0.8 },
  // One in each fist, like the daggers, the hooks curling forward.
  "gaff-hook": { grip: [0, -2.2, 0], scale: 0.55, turn: FORWARD, pose: { tilt: 0.5 } },
  "coral-staff": { grip: [0, -4.2, 0], scale: 0.8 },
  // Rung: held up by the handle, the bell hanging below the fist.
  "ships-bell": { grip: [0, 5.6, 0], scale: 0.5, pose: { arm: -0.7 } },
  astrolabe: { grip: [0, -4.2, 0], scale: 0.45, pose: { arm: -0.5 } },
  "boarding-pike": { grip: [0, -6.5, 0], scale: 0.65, turn: FORWARD, pose: { tilt: 0.15 } },
  // Held up by its handle, the mug out in front of the fist (its handle toward +x, turned to face ahead).
  "bilge-chalice": { grip: [4.6, 0.4, 0], scale: 0.5, at: [0, 0, 0.4], turn: [0, HALF_PI, 0], pose: { arm: -0.9 } },
  "round-shield": { grip: [0, 0, 0], scale: 0.39, at: [0.5, -3.4, 1.9], turn: ON_ARM },
  shield: { grip: [0, -0.5, 0], scale: 0.43, at: [0.5, -2.9, 1.95], turn: ON_ARM },
  "hatch-shield": { grip: [0, 0, 0], scale: 0.4, at: [0.5, -3, 1.95], turn: ON_ARM },
  // Slung on the forearm like a shield, ready to throw.
  lifebuoy: { grip: [0, 0, 0], scale: 0.36, at: [0.5, -3.2, 1.95], turn: ON_ARM },
  // Off-hand pieces held in the fist (see OFF_HAND_CARRY): held up by the bail, the neck, the rim; or across the body.
  "signal-lantern": { grip: [0, 8.2, 0], scale: 0.36 },
  "bottled-storm": { grip: [0, 5, 0], scale: 0.36 },
  "cursed-doubloon": { grip: [0, -4.6, 0], scale: 0.26 },
  tambourine: { grip: [0, -4.6, 0], scale: 0.33 },
  conch: { grip: [0, -1, 0], scale: 0.36, turn: [0, 0, 0.5] },
  spyglass: { grip: [0, -1, 0], scale: 0.4, turn: [0.35, 0, -1.0] },
  "message-bottle": { grip: [0, -1, 0], scale: 0.36, turn: [0, 0, 1.2] },
  "hand-drum": { grip: [0, 0, 0], scale: 0.62, at: [0, 0, 1.4] },
};

/**
 * How the left hand carries an off-hand piece that is not worn on the forearm (a shield's way), by its icon: held up
 * in the fist (a torch's way: a lantern, a tambourine) or across the front of the body (a bow's way: a conch, a drum).
 */
const OFF_HAND_CARRY: Record<string, "aloft" | "across"> = {
  "signal-lantern": "aloft",
  "bottled-storm": "aloft",
  "cursed-doubloon": "aloft",
  tambourine: "aloft",
  conch: "across",
  spyglass: "across",
  "message-bottle": "across",
  "hand-drum": "across",
};

/** What a bard plays (see Biped.instrument). */
type Instrument = "lute" | "bosuns_pipe" | "bell" | "squeeze_box";

/** Icons held one in each fist (see heldGear). */
const PAIRED = new Set(["gutting_knives", "dirks", "gaff-hook"]);

/** The icon (so the model) a stock look's weapon is drawn as: a class weapon's own, or the one most like it. */
const STOCK_ICON: Record<string, string> = { ...WEAPON_ICON, sword: "broadsword", bow: "crossbow", cutlass: "cutlass", dirk: "dirk", pistol: "pistol" };

/** Put an icon's model in a part, held as `hold` says, in the trim colour. False when the icon has no model. */
function gear(p: Part, icon: string, trim: string, hold: Hold, inHand = false): boolean {
  const built = buildLowPoly(icon, trim, inHand);
  if (!built) return false;
  const scale = typeof hold.scale === "number" ? new THREE.Vector3().setScalar(hold.scale) : new THREE.Vector3(...hold.scale);
  const at = new THREE.Matrix4().compose(new THREE.Vector3(...(hold.at ?? [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(hold.turn ?? [0, 0, 0]))), scale);
  at.multiply(new THREE.Matrix4().makeTranslation(-hold.grip[0], -hold.grip[1], -hold.grip[2]));
  // What hangs loose (a flail's ball, a lantern) goes on a joint of its own at its pivot, to swing (see
  // swingDangles); one built inside another hangs from its end, a second joint down the same chain.
  const loose: THREE.Object3D[] = [];
  built.model.traverse((o) => {
    if (o.userData.dangle) loose.push(o);
  });
  const outer = new Map<THREE.Object3D, THREE.Object3D | null>();
  for (const group of loose) {
    let up = group.parent;
    while (up && !up.userData.dangle) up = up.parent;
    outer.set(group, up);
  }
  for (const group of loose) group.removeFromParent();
  const made = new Map<THREE.Object3D, { part: Part; pivot: THREE.Vector3; chain: Dangling }>();
  for (const group of loose) {
    const d = group.userData.dangle as Dangle;
    const pivot = new THREE.Vector3(...d.pivot).applyMatrix4(at);
    const rest = new THREE.Vector3(...d.bob).applyMatrix4(at).sub(pivot);
    const above = outer.get(group) ? made.get(outer.get(group)!) : undefined;
    // Each joint is placed in the one above it, which is the hand's frame moved to its own pivot.
    const from = above ? pivot.clone().sub(above.pivot) : pivot;
    const part = new Part(above ? above.part.joint : p.joint, from.x, from.y, from.z);
    part.model(group, new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z).multiply(at));
    disposeLowPoly(group);
    extraParts.push(part);
    const link: Link = { joint: part.joint, rest, size: (d.size ?? 0) * scale.x, weight: d.mass ?? 1, at: new THREE.Vector3(), was: new THREE.Vector3() };
    const clear = d.clear && { from: new THREE.Vector3(...d.clear.from).applyMatrix4(at), to: new THREE.Vector3(...d.clear.to).applyMatrix4(at), r: d.clear.r * scale.x };
    let chain: Dangling;
    if (above) {
      chain = above.chain;
      chain.links.push(link);
      chain.clear = clear ?? chain.clear;
    } else {
      chain = { links: [link], limit: d.limit, clear, placed: false, pivot: new THREE.Vector3() };
      dangles.push(chain);
    }
    made.set(group, { part, pivot, chain });
  }
  // What turns freely (an armillary sphere's inner rings) goes on a joint of its own at its pivot, turned about
  // its axis each frame (see turnSpinners).
  const turning: THREE.Object3D[] = [];
  built.model.traverse((o) => {
    if (o.userData.spin) turning.push(o);
  });
  for (const group of turning) {
    group.removeFromParent();
    const sp = group.userData.spin as Spin;
    const pivot = new THREE.Vector3(...sp.pivot).applyMatrix4(at);
    const axis = new THREE.Vector3(...sp.axis).transformDirection(at);
    const part = new Part(p.joint, pivot.x, pivot.y, pivot.z);
    part.model(group, new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z).multiply(at));
    disposeLowPoly(group);
    extraParts.push(part);
    const own = sp.speed ?? SPIN_SPEED;
    spinners.push({ joint: part.joint, axis, angle: 0, speed: own, own, was: new THREE.Quaternion(), seen: false });
  }
  // What flashes (a bolt of lightning, in several forks) goes on joints of its own, one shown at a time or none
  // (see flashBolts).
  const flashing: THREE.Object3D[] = [];
  built.model.traverse((o) => {
    if (o.userData.flicker) flashing.push(o);
  });
  if (flashing.length > 0) {
    const set: THREE.Object3D[] = [];
    for (const group of flashing) {
      group.removeFromParent();
      const part = new Part(p.joint);
      part.model(group, at);
      disposeLowPoly(group);
      extraParts.push(part);
      set.push(part.joint);
    }
    flickers.push(set);
  }
  p.model(built.model, at);
  disposeLowPoly(built.model);
  return true;
}

/** Something turning freely about an axis in the hand (see Kit.spin): its angle, how fast it turns, and the hand's last turn. */
interface Spinner {
  joint: THREE.Object3D;
  /** The axis it turns about, in the hand's frame. */
  axis: THREE.Vector3;
  angle: number;
  speed: number;
  /** The speed it turns at on its own, and eases back to (see Kit.spin). */
  own: number;
  /** The hand's turn in the world last frame, once it has been `seen`. */
  was: THREE.Quaternion;
  seen: boolean;
}
/** Set by makeFigure for the figure being built: what turns freely in its hands. */
let spinners: Spinner[] = [];
/** Set by makeFigure for the figure being built: each set of shapes in its hands that flash in turn (see Kit.flicker). */
let flickers: THREE.Object3D[][] = [];
/** How many times a second a flashing thing may change, and how often it is dark between flashes. */
const FLASH_RATE = 15;
const FLASH_DARK = 0.45;

/**
 * Flash what flickers in the hand: many times a second one of its shapes shows, or none, picked from the clock
 * (the same for anyone watching, and for a test), so a bolt zaps about the glass, a different fork each time.
 * A slot's length wanders too, so it never settles into a beat.
 */
function flashBolts(sets: THREE.Object3D[][], time: number) {
  const slot = Math.floor(time * FLASH_RATE + Math.sin(time * 2.3) * 1.5);
  sets.forEach((set, k) => {
    const h = Math.abs(Math.sin((slot + 1) * 12.9898 + k * 78.233) * 43758.5453) % 1;
    const pick = h < FLASH_DARK ? -1 : Math.min(set.length - 1, Math.floor(((h - FLASH_DARK) / (1 - FLASH_DARK)) * set.length));
    set.forEach((joint, i) => (joint.visible = i === pick));
  });
}
/** How fast a spinner turns on its own, in radians a second, and how quickly it eases back to that after a jolt. */
const SPIN_SPEED = 0.7;
const SPIN_EASE = 1.4;
/**
 * A hand turning further than this about the axis in one frame (radians) has snapped round, as a figure does when
 * it turns to face a new way: that leaves the ring be, rather than setting it whirling. And how much one frame's
 * turn may add to its speed (radians a second), so a sharp flick sets it going only so fast.
 */
const SPIN_SNAP = 0.8;
const SPIN_KICK = 3;
const _spinQ = new THREE.Quaternion();
const _spinNow = new THREE.Quaternion();
const _spinAxis = new THREE.Vector3();

/**
 * Turn what spins freely: on its own, slowly; and as the hand turns about its axis it stays behind, as a loose
 * ring would, its speed taking up the difference and easing back to its own turn.
 */
function turnSpinners(list: Spinner[], dt: number) {
  for (const sp of list) {
    const hand = sp.joint.parent;
    if (!hand) continue;
    hand.updateWorldMatrix(true, false);
    const now = _spinNow;
    hand.matrixWorld.decompose(_pos, now, _scale);
    if (sp.seen && dt > 0) {
      // How far the hand has turned about the spinner's axis since last frame (the axis in the world).
      _spinQ.copy(now).multiply(_inv.copy(sp.was).invert());
      // The shorter way round (q and -q are the same turn).
      if (_spinQ.w < 0) _spinQ.set(-_spinQ.x, -_spinQ.y, -_spinQ.z, -_spinQ.w);
      _spinAxis.copy(sp.axis).applyQuaternion(now).normalize();
      const turned = 2 * Math.atan2(_spinQ.x * _spinAxis.x + _spinQ.y * _spinAxis.y + _spinQ.z * _spinAxis.z, _spinQ.w);
      // Left behind by the hand's turn, it is set spinning the other way, then eases back to its own speed.
      if (Math.abs(turned) < SPIN_SNAP) sp.speed -= Math.max(-SPIN_KICK, Math.min(SPIN_KICK, (turned / dt) * 0.6));
      sp.speed += (sp.own - sp.speed) * (1 - Math.exp(-SPIN_EASE * dt));
      sp.speed = Math.max(-8, Math.min(8, sp.speed));
      sp.angle += sp.speed * dt;
    }
    sp.was.copy(now);
    sp.seen = true;
    sp.joint.quaternion.setFromAxisAngle(sp.axis, sp.angle);
  }
}

/** One joint of something hanging loose: a length of chain, or the weight on its end. */
interface Link {
  joint: THREE.Group;
  /** From its pivot to its end (the next joint's pivot, or where its weight is), as built, in its parent's frame. */
  rest: THREE.Vector3;
  /** How big its end is, in the figure's units: how far it is kept off the body (0 not at all). */
  size: number;
  /** How heavy its end is, against the others in the chain. */
  weight: number;
  /** Where its end is in the world, and where it was a step ago (its speed). */
  at: THREE.Vector3;
  was: THREE.Vector3;
}

/**
 * Something hanging loose in a hand, swung by how the hand really moves through the world: a turn on the spot, a
 * run, a blow, an arm swinging on the march all fling it, and it falls back under its own weight. One link is a
 * pendulum; more (a flail's chain jointed half way) bend as they swing, the ball on the end pulling the chain.
 */
interface Dangling {
  links: Link[];
  /** How far a single link may swing from where it was built, in radians, if not all the way round (a clapper). */
  limit?: number;
  /** The haft the end hangs by, in the hand's frame: the last link's end is kept `r` from the line between. */
  clear?: { from: THREE.Vector3; to: THREE.Vector3; r: number };
  /** Whether it has been hung yet, and where the pivot was in the world last frame. */
  placed: boolean;
  pivot: THREE.Vector3;
}

/** Set by makeFigure for the figure being built: what hangs loose in its hands. */
let dangles: Dangling[] = [];
/** Set by biped for the figure being built: the parts of the body a weight swinging from a hand bumps against. */
let bodyParts: Part[] = [];

/** A piece of the body as a capsule (a line, rounded out by `r`) in its joint's space, for what swings to bump against. */
interface BodyCapsule {
  joint: THREE.Object3D;
  a: THREE.Vector3;
  b: THREE.Vector3;
  r: number;
}

/**
 * Fit a capsule round each body part, once it is built: along the longest side of what is drawn on it, as thick
 * as the other two sides on average. So a broad-shouldered or long-legged hero's is their own shape.
 */
function bodyCapsules(parts: Part[]): BodyCapsule[] {
  const out: BodyCapsule[] = [];
  const box = new THREE.Box3();
  const piece = new THREE.Box3();
  const size = new THREE.Vector3();
  const mid = new THREE.Vector3();
  for (const part of parts) {
    if (part.fluff) continue;
    box.makeEmpty();
    part.skin.updateMatrix();
    for (const o of part.skin.children) {
      if (!(o instanceof THREE.Mesh) || !o.userData.body) continue;
      o.geometry.computeBoundingBox();
      box.union(piece.copy(o.geometry.boundingBox!).applyMatrix4(part.skin.matrix));
    }
    if (box.isEmpty()) continue;
    box.getSize(size);
    box.getCenter(mid);
    const half = size.toArray().map((n) => n / 2);
    const long = half.indexOf(Math.max(...half));
    const r = (half.reduce((sum, n) => sum + n, 0) - half[long]) / 2;
    const along = new THREE.Vector3().setComponent(long, Math.max(0, half[long] - r));
    out.push({ joint: part.joint, a: mid.clone().sub(along), b: mid.clone().add(along), r });
  }
  return out;
}

/** Gravity, in the figure's units (22 to its height) a second squared: a little light, so a swing reads. */
const DANGLE_GRAVITY = 95;
/** How much of its speed a swing loses a second, to the air and the chain. */
const DANGLE_DRAG = 2.2;

const _pivot = new THREE.Vector3();
const _step = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _rest = new THREE.Vector3();
const _parentQ = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _pos = new THREE.Vector3();
const DOWN = new THREE.Vector3(0, -1, 0);
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _line = new THREE.Line3();
const _near = new THREE.Vector3();
const _from = new THREE.Vector3();
const _at = new THREE.Vector3();
const _inv = new THREE.Quaternion();
const _off = new THREE.Vector3();
/** The body's capsules in the world this frame: two ends and a radius each. */
const _body: { a: THREE.Vector3; b: THREE.Vector3; r: number }[] = [];
/** How much of its speed a weight keeps each step it is rubbing against the body. */
const RUB = 0.85;

/** Push `bob` out of the capsule from `a` to `b` of radius `r`. True if it was inside. */
function pushOut(bob: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, r: number): boolean {
  _line.set(a, b);
  _line.closestPointToPoint(bob, true, _near);
  const off = _off.subVectors(bob, _near);
  const gap = off.length();
  if (gap >= r) return false;
  if (gap < 1e-6) off.set(1, 0, 0);
  bob.copy(_near).addScaledVector(off.normalize(), r);
  return true;
}

/**
 * Swing what hangs loose: each is a weight on a rod from its pivot, stepped in the world (Verlet), so it keeps
 * its speed while the hand carrying it moves and turns under it. Then its joint is turned to hang toward it.
 */
function swingDangles(list: Dangling[], dt: number, top: THREE.Object3D, body: BodyCapsule[]) {
  // The whole figure, posed for this frame, into the world: the hands that carry and the body they swing against.
  top.updateWorldMatrix(true, true);
  while (_body.length < body.length) _body.push({ a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0 });
  for (const [i, c] of body.entries()) {
    _body[i].a.copy(c.a).applyMatrix4(c.joint.matrixWorld);
    _body[i].b.copy(c.b).applyMatrix4(c.joint.matrixWorld);
  }
  for (const d of list) {
    const first = d.links[0];
    const hand = first.joint.parent;
    if (!hand) continue;
    hand.matrixWorld.decompose(_pos, _parentQ, _scale);
    const scale = _scale.x || 1;
    _pivot.copy(first.joint.position).applyMatrix4(hand.matrixWorld);
    // In the world, which way the first link hangs as built (for a limit).
    _rest.copy(first.rest).normalize().applyQuaternion(_parentQ);
    // The first frame, or a jump across the map (a new scene, a teleport): hang it straight down, at rest.
    if (!d.placed || dt <= 0 || _pivot.distanceTo(d.pivot) > 40 * scale) {
      _dir.copy(d.limit !== undefined ? _rest : DOWN);
      let end = _pivot;
      for (const link of d.links) {
        link.at.copy(end).addScaledVector(_dir, link.rest.length() * scale);
        link.was.copy(link.at);
        end = link.at;
      }
      d.pivot.copy(_pivot);
      d.placed = true;
    } else {
      // A few small steps, the pivot carried along between last frame's place and this one's.
      const steps = Math.min(8, Math.max(1, Math.ceil(dt * 240)));
      const h = dt / steps;
      const keep = Math.exp(-DANGLE_DRAG * h);
      const fall = DANGLE_GRAVITY * scale * h * h;
      const from = _from.copy(d.pivot);
      const last = d.links[d.links.length - 1];
      for (let i = 1; i <= steps; i++) {
        const at = _at.copy(from).lerp(_pivot, i / steps);
        for (const link of d.links) {
          _step.subVectors(link.at, link.was).multiplyScalar(keep);
          link.was.copy(link.at);
          link.at.add(_step);
          link.at.y -= fall;
        }
        // Each link held at its length from the one above: the pivot does not give, and of two ends the
        // lighter gives more (a length of chain, to the ball). A few rounds, as each pulls on the next.
        const hold = () => {
          for (let round = 0; round < (d.links.length > 1 ? 3 : 1); round++) {
            for (const [n, link] of d.links.entries()) {
              const above = n === 0 ? null : d.links[n - 1];
              const anchor = above ? above.at : at;
              _dir.subVectors(link.at, anchor);
              if (_dir.lengthSq() < 1e-12) _dir.copy(DOWN);
              const length = link.rest.length() * scale;
              const off = _dir.length() - length;
              _dir.normalize();
              if (!above) {
                link.at.addScaledVector(_dir, -off);
                continue;
              }
              const share = above.weight / (above.weight + link.weight);
              link.at.addScaledVector(_dir, -off * share);
              above.at.addScaledVector(_dir, off * (1 - share));
            }
          }
        };
        hold();
        // A clapper stays within its bell.
        if (d.limit !== undefined) {
          _dir.subVectors(first.at, at).normalize();
          if (_dir.angleTo(_rest) > d.limit) {
            const axis = _step.crossVectors(_rest, _dir);
            if (axis.lengthSq() < 1e-12) _dir.copy(_rest);
            else _dir.copy(_rest).applyAxisAngle(axis.normalize(), d.limit);
            first.at.copy(at).addScaledVector(_dir, first.rest.length() * scale);
          }
        }
        // Kept off the haft (the end) and the body (every end that has a size): pushed straight out of each
        // (twice round, as one can push it into another), then held to its length again. Touching the body, it
        // rubs, and loses some speed.
        for (let pass = 0; pass < 2; pass++) {
          let moved = false;
          if (d.clear) moved = pushOut(last.at, _a.copy(d.clear.from).applyMatrix4(hand.matrixWorld), _b.copy(d.clear.to).applyMatrix4(hand.matrixWorld), d.clear.r * scale);
          for (const link of d.links) {
            if (link.size <= 0) continue;
            let touched = false;
            for (let c = 0; c < body.length; c++) {
              if (pushOut(link.at, _body[c].a, _body[c].b, (body[c].r + link.size) * scale)) moved = touched = true;
            }
            if (touched) link.was.lerp(link.at, 1 - RUB);
          }
          if (!moved) break;
          hold();
        }
      }
      d.pivot.copy(_pivot);
    }
    // Turn each joint so its link, built along `rest`, lies toward its end: the first in the hand's frame, each
    // next in the frame the one above has just been turned to.
    let end = _pivot;
    for (const link of d.links) {
      _dir.subVectors(link.at, end).normalize().applyQuaternion(_inv.copy(_parentQ).invert());
      link.joint.quaternion.setFromUnitVectors(_rest.copy(link.rest).normalize(), _dir);
      _parentQ.multiply(link.joint.quaternion);
      end = link.at;
    }
  }
}

/** A grip in a fist angled out from the body (`s` 1 for the right hand, -1 the left), for a dagger or a hook. */
function outward(hand: Part, s: number): Part {
  const grip = new Part(hand.joint);
  grip.joint.rotation.z = s * 0.38;
  extraParts.push(grip);
  return grip;
}

/** The long guns and the crossbow, by icon: too long for one hand, carried across the chest in two (see heldGear). */
const LONG_GUNS = new Set(["blunderbuss", "harpoon-gun", "heavy-crossbow"]);

/**
 * The books carried open (see openBook), by icon: the covers' colour, and whether what is written on the pages
 * glows in the trim (a grimoire's sigils) or is plain ink (a logbook's lines).
 */
const BOOKS: Record<string, { cover: string; glows: boolean }> = {
  grimoire: { cover: "#2e2440", glows: true },
  "scroll-unfurled": { cover: "#6b4a2b", glows: false },
};

/**
 * A book held open before the chest on the right hand, level, its far edge a little raised so the pages show:
 * two boards meeting in a shallow V at the spine, a block of pages on each, lines of writing across them and a
 * ribbon down the gutter. Motes rise off the open pages (see makeMotes), and a spell is cast with the other hand
 * waved over them (see biped's `reads`).
 */
function openBook(b: Biped, cover: string, glows: boolean, trim: string): Carry {
  // Out from the fist to the middle of the chest: the hand has it by its near corner, and the other can reach over it.
  const book = new Part(b.before().joint, 2.4, 1.25, 1.7);
  book.joint.rotation.x = -0.4;
  extraParts.push(book);
  b.reads(book.joint);
  const paper = "#efe6cf";
  for (const s of [-1, 1]) {
    const lie: Rot = [0, 0, s * 0.17];
    book.box(cover, 2.35, 0.24, 3.4, s * 1.16, 0.2, 0, lie);
    book.box(paper, 2.1, 0.34, 3.05, s * 1.12, 0.46, 0, lie);
    // What is written: a sigil's glowing strokes, or a few lines in ink.
    for (const [i, z] of [-0.9, -0.3, 0.3, 0.9].entries()) {
      const wide = 1.5 - ((i + (s > 0 ? 1 : 0)) % 3) * 0.3;
      if (glows) book.glowBox(trim, wide, 0.06, 0.16, s * 1.12, 0.66 + 0.19 * 0.0, z, lie);
      else book.box("#5a4a3a", wide, 0.05, 0.12, s * 1.12, 0.65, z, lie);
    }
  }
  book.box(tone(cover, -0.08), 0.5, 0.3, 3.4, 0, 0.08, 0);
  book.box(trim, 0.22, 0.06, 1.3, 0.12, 0.4, 2.0);
  b.emits(trim, [0, 0.9, 0], book.joint);
  // Held well out: the upper arm forward, the forearm level, so the book is clear of the chin.
  return { upper: -0.55, bend: -1.0 };
}

/**
 * A low-poly hero's weapon as its icon's model, and how the arm carries it; null when it has none, or is played
 * across the body (the lute, flute and squeeze box: drawHeld lays those out).
 */
function heldGear(icon: string, b: Biped, trim: string, shield: boolean): Carry | null {
  const hold = HOLD[icon];
  if (!hold || icon === "lute") return null;
  if (BOOKS[icon]) return openBook(b, BOOKS[icon].cover, BOOKS[icon].glows, trim);
  if (LONG_GUNS.has(icon)) {
    // Carried low at the ready: the right hand on the grip before the belly, the barrel out ahead and to the
    // left, clear of the head, standing as the body does; the left hand has it by the barrel (see biped's
    // `steady`; a shield arm stays put).
    const gun = new Part(b.before().joint, 0.2, 0.2, 0.2);
    gun.joint.rotation.order = "YXZ";
    gun.joint.rotation.set(GUN_PORT.pitch, GUN_PORT.yaw, 0);
    if (!gear(gun, icon, trim, hold)) return null;
    extraParts.push(gun);
    b.armed(true, gun.joint, GUNS[icon].muzzle, GUNS[icon].smoke);
    if (!shield) Object.assign(b.rest, { armL: ACROSS_ARM.arm, bendL: ACROSS_ARM.bend, twistL: ACROSS_ARM.twist });
    return { upper: -0.1, bend: -1.15 };
  }
  if (icon === "crossbow" && !shield) {
    // A bow is carried across the body like the lute: gripped in the left fist before the belly, its limbs
    // slanting from the right hip up past the left shoulder, flat to the body so its whole curve shows, the
    // arrow on the string pointing down and away. The right hand hangs ready to draw.
    const bow = new Part(b.across().joint, 0, 0, BOW_OUT);
    bow.joint.rotation.z = BOW_CANT;
    if (!gear(bow, icon, trim, { grip: hold.grip, scale: hold.scale }, true)) return null;
    // Strung by the figure, so the string can be drawn: a half from each tip to the nock, and an arrow on it.
    const k = hold.scale as number;
    const tip = { x: (-0.5 - hold.grip[0]) * k, y: 8 * k };
    const halves = [1, -1].map((s) => {
      const half = new Part(bow.joint, tip.x, s * tip.y, 0);
      half.cyl(GEAR.paper, 0.07, 0.07, 1, 0, -0.5, 0, 4);
      return half;
    });
    const arrow = new Part(bow.joint, tip.x, 0, 0.35);
    arrow.cyl(GEAR.paper, 0.14, 0.14, 6.2, 3.0, 0, 0, 5, [0, 0, HALF_PI]);
    arrow.cone(GEAR.steel, 0.42, 1.1, 6.6, 0, 0, 5, [0, 0, -HALF_PI]);
    for (const turn of [0, HALF_PI]) arrow.box(trim, 1.4, 0.75, 0.08, 0.6, 0, 0, [turn, 0, 0]);
    extraParts.push(bow, ...halves, arrow);
    b.string({ bow, halves, arrow, tip });
    // A knife for close work, in the hand that draws the string: out of sight until a blow is struck with it.
    const knife = new Part(b.heldR.joint);
    if (gear(knife, "dirk", trim, HOLD.dirk)) {
      extraParts.push(knife);
      b.sidearms(knife.joint);
    }
    return { arm: -0.2, bend: -0.7 };
  }
  if (PAIRED.has(icon)) {
    // One in each fist (the second unless a shield is there), both tipped forward the same.
    if (!gear(outward(b.heldR, 1), icon, trim, hold, true)) return null;
    if (!shield) {
      gear(outward(b.heldL, -1), icon, trim, hold, true);
      carryLeft(b, hold.pose?.tilt ?? 0);
    }
    return hold.pose ?? {};
  }
  // A flail is held with its chain hanging straight, to swing (its picture curls it round).
  if (!gear(b.heldR, icon, trim, hold, icon === "chainshot-flail")) return null;
  // Held as it is made (nothing with an edge is: see HOLD), a thing is flat to the front and its sides lead.
  if (!hold.turn) b.cutsAlong("x");
  const motes = MOTES[icon];
  if (motes) b.emits(motes.color ?? trim, motes.at);
  if (GUNS[icon]) b.armed(false, b.heldR.joint, GUNS[icon].muzzle, GUNS[icon].smoke);
  // A bell is rung for a song, as a lute is strummed.
  if (icon === "ships-bell") b.instrument("bell", b.heldR, 0, trim);
  if (FOCUS.has(icon)) b.focuses();
  return hold.pose ?? {};
}

/** What a rig is posed by each frame. */
interface Anim {
  /** Seconds on the render clock. */
  t: number;
  /** The walk cycle: -1 to 1 as the legs pass each other, 0 standing still. */
  swing: number;
  /** A slow -1 to 1, for breathing and hovering. */
  breath: number;
  /** 1 at the start of an attack, easing to 0. */
  strike: number;
  /** Down, or asleep. */
  lying: boolean;
  /** A strike or a hit under way, for a rig that plays them (see Rig.acts); null otherwise. */
  act: Act | null;
  /** How many of the figure's own units make one of the world's, as it is drawn now: for a step measured in tiles. */
  scale: number;
  /** On a seat, 0 (standing) to 1: the hips stay where they are, the thighs go forward and the shins hang from the knee. */
  sitting: number;
  /** Sat on the floor, 0 (standing) to 1 (see FLOOR). */
  floor: number;
  /** At the oars of a rowboat (seated): where the stroke is, 0 (reached forward) to 1 (pulled back). -1: not rowing. */
  oars: number;
  /** A stage of getting up off the ground, for a rig that has them (see Rig.getUp); null otherwise. */
  getUp: GetUp | null;
  /** In open water: a creature of the sea swims low in it and rides the swell; out of it (come aboard), it stands. */
  afloat: boolean;
  /** Both hands on something before them (a harpoon gun's handle): standing, arms forward, what was in hand put away. */
  grip: boolean;
  /**
   * Holding someone it has hold of (a Kraken's arm wound round a hero): where they are from it, in the world's units,
   * across the ground and up, to keep reached out to until let go. Null: holding nobody.
   */
  holding: Holding | null;
  /**
   * Whoever it is striking at (Figure.aimAt), where the blow is to land from it, in the world's units, across the
   * ground and up: for a move that reaches out to them (a Kraken's Crushing Beak, KRAKEN_SNAP). Null: nobody said.
   */
  aim: { across: number; up: number } | null;
  /** Out of it for good (dead: drawn dimmed, Figure.setDim), not only lying down for now. */
  down: boolean;
  /** Seconds since it was last felled (Figure.fall), for a rig that falls in its own way (Rig.ownFall); Infinity for one never seen to fall: it lies as it ends up. */
  fell: number;
}

/**
 * What a figure holds, or hauls itself up to (Anim.holding), from where it stands, in the world's units: `across` the
 * ground the way it faces and `up`; and, for one that holds it from somewhere else than where it stands (a Kraken's
 * arm on her mast, run from its body hauled up on her rail), where that is: `across`, to its right `side`, and `up`.
 */
export interface Holding {
  across: number;
  up: number;
  from?: { across: number; side: number; up: number };
}

/**
 * The stages of getting up off the ground, each a pose held on the way: rolled onto the front, up on hands and
 * knees, and up on one knee (anyone on two legs); rolled onto the belly, the legs tucked under (a beast).
 */
type GetUp = "front" | "crawl" | "kneel" | "belly";
/** How a two-legged figure gets up, and a four-legged one. */
const BIPED_GET_UP: readonly GetUp[] = ["front", "crawl", "kneel"];
const BEAST_GET_UP: readonly GetUp[] = ["belly"];
/** Seconds to come into each stage of getting up, and from the last of them up onto the feet. */
const GET_UP_TIME: Record<GetUp | "stand", number> = { front: 0.45, crawl: 0.4, kneel: 0.4, belly: 0.5, stand: 0.45 };
/**
 * How much of the way round to the front each stage has turned (it gets up the way its head lay, and turns to face
 * forward as it rises), and how much of the way from where it lay to where it stands it has come.
 */
const GET_UP_TURNED: Record<GetUp, number> = { front: 0, crawl: 0, kneel: 0.5, belly: 0 };
/** Where the hips are along the ground, from where it stands, as it gets up on two legs: a little back. */
const GET_UP_HIPS = -1;

/**
 * A blow being struck or taken, `t` seconds into it: an ordinary strike (a cut, or with a stabbing weapon a
 * thrust), a heavy one (a sweep, or with a blade in each hand both jabbed downward), a spell or a throw being cast, an instrument being played, a gun or a crossbow being fired, or the flinch of being hit.
 * `n` counts the figure's actions, so two flinches in a row need not be the same.
 */
interface Act {
  kind: "strike" | "stab" | "pounce" | "heavy" | "twin" | "slices" | "slam" | "drop" | "pound" | "channel" | "spook" | "claw" | "flurry" | "howl" | "breathe" | "flare" | "rake" | "roar" | "grasp" | "wail" | "hurl" | "engulf" | "spit" | "fang" | "web" | "lash" | "coil" | "snap" | "dive" | "cast" | "play" | "fire" | "guard" | "taunt" | "hit" | "hammer" | "stir" | "peer" | "jump" | Emote;
  t: number;
  n: number;
  /** A jump's seconds off the ground (see JUMP), or how long a dive is held (see DIVE). */
  air?: number;
}

type Keys = readonly (readonly [number, number])[];
/** A value along keyframes [seconds, value], eased from each to the next; held before the first and after the last. */
function along(keys: Keys, t: number): number {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (t > keys[i][0]) continue;
    const k = (t - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0]);
    return keys[i - 1][1] + (keys[i][1] - keys[i - 1][1]) * k * k * (3 - 2 * k);
  }
  return keys[keys.length - 1][1];
}

/**
 * A strike, key by key. `hit` is when the blow lands and `over` when the figure is back as it was. The weapon arm:
 * `arm` is the upper arm's turn (0 hangs, -π/2 points ahead, -π straight up), `bend` the elbow's, `out` how far
 * the arm is lifted from the side, and `blade` which way what the hand holds points (0 upright, π/2 flat ahead,
 * below 0 laid back over the shoulder). The body: `lean` forward, `twist` (above 0 brings the weapon shoulder
 * through), both mostly at the waist, `rise` up onto the toes, `crouch` into the knees (the hips come down with
 * them, the feet stay on the ground), and `off` the free arm's counter-swing.
 */
interface Blow {
  hit: number;
  over: number;
  arm: Keys;
  bend: Keys;
  out: Keys;
  blade: Keys;
  lean: Keys;
  twist: Keys;
  rise: Keys;
  crouch: Keys;
  off: Keys;
  /** How far into its step toward the mark the figure is, 0 (where it stood) to 1 (a full STRIDE on). */
  step: Keys;
}

/** How far a figure steps in to strike, in the world's units: half way across a tile, to its edge. */
const STRIDE = 0.8;

/** An ordinary strike: the weapon drawn back over the shoulder, cut down and across, and brought back to guard. */
const SWING: Blow = {
  hit: 0.17,
  over: 0.52,
  arm: [[0, -0.4], [0.11, -2.0], [0.17, -1.0], [0.27, -0.5], [0.52, -0.3]],
  bend: [[0, -1.2], [0.11, -1.5], [0.17, -0.2], [0.27, -0.3], [0.52, -1.2]],
  out: [[0, 0.1], [0.11, 0.4], [0.17, 0.05], [0.52, 0.1]],
  blade: [[0, 0.3], [0.11, -0.9], [0.17, 1.5], [0.27, 1.75], [0.4, 1.1], [0.52, 0.3]],
  lean: [[0, 0], [0.11, -0.1], [0.17, 0.3], [0.3, 0.22], [0.52, 0]],
  twist: [[0, 0], [0.11, -0.35], [0.17, 0.45], [0.3, 0.3], [0.52, 0]],
  rise: [[0, 0], [0.11, 0.15], [0.17, 0], [0.52, 0]],
  crouch: [[0, 0], [0.17, 0.3], [0.3, 0.24], [0.52, 0]],
  off: [[0, 0], [0.11, -0.45], [0.17, 0.4], [0.52, 0]],
  step: [[0, 0], [0.1, 0.3], [0.17, 1], [0.32, 1], [0.52, 0]],
};

/**
 * Two side slashes in one breath, quick and flat: the arm lifted level and wound out to the figure's right, the
 * shoulders turned with it, swept across the front at chest height and on past the left, where the follow-through
 * is the wind-up of a backhand that sweeps it straight back across and out to the right; then back to guard. The
 * first cut lands at `hit` and the second at `second`. A Bandit's Cheap Shot (signatureMoves.ts).
 */
const SLICES: Blow & { second: number } = {
  hit: 0.15,
  second: 0.3,
  over: 0.62,
  arm: [[0, -0.4], [0.08, -1.3], [0.15, -1.4], [0.22, -1.3], [0.3, -1.4], [0.39, -1.3], [0.62, -0.3]],
  bend: [[0, -1.2], [0.08, -0.9], [0.15, -0.15], [0.22, -1.1], [0.3, -0.15], [0.39, -0.3], [0.62, -1.2]],
  out: [[0, 0.1], [0.08, 1.3], [0.15, 0.2], [0.22, -0.9], [0.3, -0.2], [0.39, 1.2], [0.62, 0.1]],
  blade: [[0, 0.3], [0.08, 1.45], [0.15, 1.2], [0.22, 1.4], [0.3, 1.2], [0.39, 1.25], [0.62, 0.3]],
  lean: [[0, 0], [0.08, -0.05], [0.15, 0.12], [0.3, 0.14], [0.42, 0.1], [0.62, 0]],
  twist: [[0, 0], [0.08, -0.6], [0.15, 0.3], [0.22, 0.75], [0.3, -0.1], [0.39, -0.6], [0.62, 0]],
  rise: [[0, 0], [0.62, 0]],
  crouch: [[0, 0], [0.15, 0.12], [0.3, 0.14], [0.42, 0.1], [0.62, 0]],
  off: [[0, 0], [0.08, -0.3], [0.15, 0.3], [0.22, 0.3], [0.3, -0.3], [0.62, 0]],
  step: [[0, 0], [0.08, 0.3], [0.15, 1], [0.42, 1], [0.62, 0]],
};
/** Seconds from the first of the two side slashes landing to the second. */
export const SLICES_APART = SLICES.second - SLICES.hit;

/**
 * An overhead slam: the weapon heaved right up over the head and laid back behind it, the free arm thrown up with it
 * and the body rising onto its toes and leaning back; then brought straight down on the mark with the whole weight
 * behind it, the body driven forward and deep into the knees as it lands, held there a moment, and gathered back up.
 * An Ogre's Club Smash (signatureMoves.ts).
 */
const SLAM: Blow = {
  hit: 0.42,
  over: 1.0,
  arm: [[0, -0.4], [0.3, -3.0], [0.34, -3.05], [0.42, -1.0], [0.6, -0.9], [1.0, -0.3]],
  bend: [[0, -1.2], [0.3, -0.5], [0.34, -0.45], [0.42, -0.1], [0.6, -0.2], [1.0, -1.2]],
  out: [[0, 0.1], [0.3, 0.25], [0.42, 0.05], [1.0, 0.1]],
  blade: [[0, 0.3], [0.3, -1.3], [0.34, -1.4], [0.42, 2.1], [0.6, 2.0], [1.0, 0.3]],
  lean: [[0, 0], [0.3, -0.25], [0.34, -0.28], [0.42, 0.5], [0.62, 0.45], [1.0, 0]],
  twist: [[0, 0], [0.3, -0.15], [0.42, 0.1], [1.0, 0]],
  rise: [[0, 0], [0.3, 0.25], [0.36, 0.22], [0.42, 0], [1.0, 0]],
  crouch: [[0, 0], [0.3, 0], [0.42, 0.55], [0.62, 0.45], [1.0, 0]],
  off: [[0, 0], [0.3, -2.6], [0.34, -2.65], [0.42, -1.0], [0.62, -0.9], [1.0, 0]],
  step: [[0, 0], [0.3, 0.3], [0.42, 1], [0.65, 1], [1.0, 0]],
};

/**
 * A seat drop: a deep crouch with the arms swung back, a spring straight up off both feet with the arms thrown high,
 * the legs swinging out ahead in the air, and down flat on its backside at `hit` (FLOOR's seat, legs out in front),
 * the body rocking back and the legs bouncing up off the ground with the weight of it, the arms flung out wide.
 * It sits there a moment, then heaves itself back up. `up` is how high off the ground it is, in the figure's own
 * units; `seat` how far into the sit, 0 to 1; `coil` the crouch; `arms` -1 swung back to 1 thrown up; `jolt` the
 * shock of landing, dying away; `rise` the crouch it gets back up through. An Ogre's Slam (signatureMoves.ts).
 */
/**
 * A ground-pound with both fists (a Guardian's Earthquake): both arms heaved up overhead together, the body drawn up
 * tall, and then a deep crouch, bent right forward, both fists driven down into the ground before its feet (at `hit`),
 * held there a moment as the ground takes it, jolted, and up again. Keys by seconds in: `lift` the arms overhead,
 * `rise` up on its toes with them, `down` them driven to the ground, `crouch` the knees, `lean` forward, `jolt` the shock of it.
 */
const POUND = {
  hit: 0.5,
  over: 1.25,
  lift: [[0, 0], [0.3, 1], [0.38, 1.05], [0.5, 0], [1.25, 0]] as Keys,
  down: [[0, 0], [0.38, 0], [0.5, 1], [0.85, 1], [1.2, 0]] as Keys,
  rise: [[0, 0], [0.3, 1], [0.38, 1], [0.46, 0]] as Keys,
  crouch: [[0, 0], [0.38, 0], [0.5, 0.85], [0.85, 0.75], [1.2, 0]] as Keys,
  lean: [[0, 0], [0.3, -0.25], [0.38, -0.25], [0.5, 0.75], [0.85, 0.65], [1.2, 0]] as Keys,
  jolt: [[0, 0], [0.5, 0], [0.56, 1], [0.72, 0.2], [0.9, 0]] as Keys,
};

/**
 * Channelling (a Guardian's Slowing Field): the arms opened out wide to either side and a little up, hands open, the
 * chest thrown out and the head lifted, held there as something is drawn through it, trembling with it; let go at
 * `hit` with a jolt, held a moment more, and back. Keys by seconds in: `open` the arms out, `lift` the chest and head,
 * `shiver` the tremble while it is held, `jolt` the letting go.
 */
const CHANNEL = {
  hit: 1.05,
  over: 1.9,
  open: [[0, 0], [0.35, 1], [1.05, 1.05], [1.15, 1.15], [1.5, 1], [1.9, 0]] as Keys,
  lift: [[0, 0], [0.35, 0.7], [1.0, 0.85], [1.12, 1.1], [1.5, 0.8], [1.9, 0]] as Keys,
  shiver: [[0, 0], [0.3, 0], [0.5, 0.6], [1.0, 1], [1.08, 0], [1.9, 0]] as Keys,
  jolt: [[0, 0], [1.05, 0], [1.11, 1], [1.3, 0.2], [1.5, 0]] as Keys,
};

/**
 * Spooking (a Skeleton's Memento Mori): the head tipped slowly over to one side and held there, and the whole body
 * twitching in sharp, uneven jerks, a little at first and worse as it goes on: the skull snapping this way and that,
 * the shoulders and arms flicking, a shudder through the hips. Not a tremble but a stutter, each jerk held a moment
 * (`rate` a second, at random). It is at its worst from `hit`, as what it puts off goes out, and settles by `over`.
 * Keys by seconds in: `tilt` the head over, `jerk` how hard it twitches.
 */
const SPOOK = {
  hit: 0.6,
  over: 1.9,
  rate: 14,
  tilt: [[0, 0], [0.45, 1], [1.5, 1.05], [1.9, 0]] as Keys,
  jerk: [[0, 0], [0.2, 0.35], [0.55, 0.6], [0.65, 1], [1.4, 0.85], [1.75, 0.2], [1.9, 0]] as Keys,
};

/** A steady random number in -1..1 for each whole `i` and `salt`: the same every frame, so a jerk holds until the next. */
const twitch = (i: number, salt: number) => {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
};

const SEAT_DROP = {
  hit: 0.62,
  over: 1.65,
  /** Off the ground from `spring` till it lands at `hit`, `high` at the top: a true arc, so it comes down hard. */
  spring: 0.26,
  high: 6.5,
  seat: [[0, 0], [0.3, 0], [0.56, 1], [1.15, 1], [1.5, 0]] as Keys,
  coil: [[0, 0], [0.2, 0.8], [0.3, 0]] as Keys,
  arms: [[0, 0], [0.2, -0.8], [0.34, 1], [0.62, 0.2], [0.9, 0]] as Keys,
  jolt: [[0, 0], [0.62, 0], [0.7, 1], [0.84, 0.25], [1.0, 0]] as Keys,
  rise: [[0, 0], [1.15, 0], [1.3, 0.6], [1.5, 0.3], [1.65, 0]] as Keys,
  lean: [[0, 0], [0.2, 0.35], [0.3, 0], [0.62, -0.1], [1.15, 0], [1.3, 0.4], [1.65, 0]] as Keys,
};

/**
 * A beast's claw swipe, for one on four legs with a forepaw to swipe with (Rig.claws): it rears back onto its hind
 * legs, `rear` radians nose-up, and raises the paw high and out to its side (`lift`, the paw's turn forward and up from
 * hanging; `sweep`, how far across its front, inward from its own side, below 0 out past it); then it comes down
 * on the mark, the paw raking down and across its front as the body drops and lurches forward (`step`, as SLICES'),
 * the head kept on the mark however far it rears, and dipped down a little more into the blow (`head`, nose-down). Back on all fours by `over`. A Cave Bear's Rending
 * Swipe (signatureMoves.ts).
 */
const CLAW = {
  hit: 0.3,
  over: 0.7,
  /** When the paw starts down from on high, and when the rake is through: its claws leave a swoosh only between. */
  rake: [0.2, 0.42] as const,
  rear: [[0, 0], [0.2, 0.42], [0.3, 0.1], [0.42, 0.06], [0.7, 0]] as Keys,
  lift: [[0, 0], [0.2, -2.3], [0.3, -0.85], [0.42, -0.55], [0.7, 0]] as Keys,
  sweep: [[0, 0], [0.2, -0.55], [0.3, 0.7], [0.42, 0.95], [0.7, 0]] as Keys,
  head: [[0, 0], [0.2, 0.1], [0.3, 0.3], [0.45, 0.2], [0.7, 0]] as Keys,
  step: [[0, 0], [0.2, 0.1], [0.3, 1], [0.45, 1], [0.7, 0]] as Keys,
};

/** Seconds into a bear's flurry (FLURRY) that each of its blows lands: right paw, left, right, left. */
export const FLURRY_BLOWS = [0.34, 0.46, 0.58, 0.7] as const;
/** A paw's swing in a flurry: held high, and for each of its own blows (`own`) whipped down and across and back up. */
function flurryPaw(own: readonly number[]): { lift: Keys; sweep: Keys } {
  const lift: [number, number][] = [[0, 0], [0.22, -2.3]];
  const sweep: [number, number][] = [[0, 0], [0.22, -0.5]];
  for (const h of own) {
    lift.push([h - 0.06, -2.45], [h, -0.95], [h + 0.05, -1.25]);
    sweep.push([h - 0.06, -0.6], [h, 0.75], [h + 0.05, 0.9]);
  }
  lift.push([0.86, -0.5], [1.1, 0]);
  sweep.push([0.86, 0.2], [1.1, 0]);
  return { lift, sweep };
}
/**
 * A bear's flurry: it rears right up onto its hind legs, both forepaws raised high, and rakes them down across its
 * front one after the other, right, left, right, left (FLURRY_BLOWS), lurching in as it goes; then drops back onto
 * all fours by `over`, its head on the mark throughout (`head`, as CLAW's). Each paw's swing is as CLAW's (`paws`, right then left), and its claws leave a swoosh from
 * `trail[0]` before each of its blows to `trail[1]` after. A Cave Bear's Maul (signatureMoves.ts).
 */
const FLURRY = {
  hit: FLURRY_BLOWS[0],
  over: 1.1,
  rear: [[0, 0], [0.24, 0.62], [0.74, 0.58], [0.88, 0.2], [1.1, 0]] as Keys,
  head: [[0, 0], [0.24, 0.15], [0.34, 0.28], [0.74, 0.28], [0.88, 0.2], [1.1, 0]] as Keys,
  step: [[0, 0], [0.24, 0.05], [0.34, 0.7], [0.74, 0.9], [1.1, 0]] as Keys,
  paws: [flurryPaw([FLURRY_BLOWS[0], FLURRY_BLOWS[2]]), flurryPaw([FLURRY_BLOWS[1], FLURRY_BLOWS[3]])],
  trail: [0.07, 0.06] as const,
};
/**
 * A beast's wide rake, as CLAW's swipe but flat and wide: it rears a little and carries the paw right out to its side,
 * held up level, then sweeps it all the way across its front through everything before it, the body lurching in after
 * it. Its claws leave a red swoosh from `rake[0]` to `rake[1]`. A Great Bear's Rending Cleave (signatureMoves.ts).
 */
const RAKE = {
  hit: 0.34,
  over: 0.8,
  rake: [0.22, 0.46] as const,
  rear: [[0, 0], [0.22, 0.32], [0.34, 0.12], [0.46, 0.08], [0.8, 0]] as Keys,
  lift: [[0, 0], [0.22, -1.75], [0.34, -1.45], [0.46, -1.35], [0.8, 0]] as Keys,
  sweep: [[0, 0], [0.22, -1.05], [0.34, 0.55], [0.46, 1.35], [0.8, 0]] as Keys,
  head: [[0, 0], [0.22, 0.05], [0.34, 0.25], [0.5, 0.15], [0.8, 0]] as Keys,
  step: [[0, 0], [0.22, 0.05], [0.34, 0.6], [0.5, 0.6], [0.8, 0]] as Keys,
};
/**
 * A beast's roar: it rears right up onto its hind legs, forepaws off the ground, throws its head back (`head`, below 0
 * nose-up) and bellows at `hit`, shaking with it until `shake[1]`, then drops back onto all fours by `over`. A Great
 * Bear's Thunderous Roar (signatureMoves.ts).
 */
export const ROAR = {
  hit: 0.32,
  over: 1.05,
  shake: [0.3, 0.8] as const,
  rear: [[0, 0], [0.26, 0.6], [0.8, 0.55], [1.05, 0]] as Keys,
  head: [[0, 0], [0.26, -0.45], [0.32, -0.55], [0.8, -0.45], [1.05, 0]] as Keys,
  step: [[0, 0], [1.05, 0]] as Keys,
};
/**
 * A ghost's grasp, for one that floats (Rig.spectral): it draws up and back, then surges in at the target, leaning
 * into it, its arms reaching out level and stretching long (`stretch`, how much longer they are drawn) to lay its
 * hands on them at `hit`; it hangs there a moment and drifts back to where it was by `over`. `step` is how far in it
 * surges, in strides. A Shade's Chill Touch (signatureMoves.ts).
 */
export const GRASP = {
  hit: 0.34,
  over: 0.8,
  step: [[0, 0], [0.18, -0.35], [0.34, 1.1], [0.48, 1.05], [0.8, 0]] as Keys,
  rise: [[0, 0], [0.18, 1.3], [0.34, 0.4], [0.48, 0.5], [0.8, 0]] as Keys,
  lean: [[0, 0], [0.18, -0.2], [0.34, 0.4], [0.48, 0.36], [0.8, 0]] as Keys,
  arms: [[0, -0.25], [0.18, -0.75], [0.34, 0.12], [0.48, 0.1], [0.8, -0.25]] as Keys,
  stretch: [[0, 1], [0.18, 0.85], [0.34, 1.6], [0.48, 1.55], [0.8, 1]] as Keys,
};
/**
 * A ghost's wail, for one that floats (Rig.spectral): it sinks and huddles in on itself, arms drawn across its front,
 * then flings itself up and back at `peak`, head thrown back and arms flung up and wide, swelling as it screams and
 * trembling as it holds it (`shake`), and settles back by `over`. A Shade's Wail (signatureMoves.ts).
 */
export const WAIL = {
  peak: 0.38,
  over: 1.35,
  rise: [[0, 0], [0.28, -0.8], [0.38, 2.6], [1.0, 2.3], [1.35, 0]] as Keys,
  lean: [[0, 0], [0.28, 0.28], [0.38, -0.5], [1.0, -0.42], [1.35, 0]] as Keys,
  lift: [[0, -0.25], [0.28, 0.25], [0.38, -1.25], [1.0, -1.15], [1.35, -0.25]] as Keys,
  wide: [[0, 0], [0.28, -0.7], [0.38, 0.85], [1.0, 0.8], [1.35, 0]] as Keys,
  swell: [[0, 1], [0.28, 0.92], [0.38, 1.1], [1.0, 1.06], [1.35, 1]] as Keys,
  shake: [[0, 0], [0.36, 0], [0.42, 1], [0.95, 1], [1.1, 0]] as Keys,
};
/**
 * A ghost's hurl, for one that floats (Rig.spectral): it rises and leans back, both arms raised high overhead and drawn
 * together (`wide` below 0), gathering what it throws between its hands; then at `hit` it flings it forward, leaning
 * in, arms swept down level at the mark, and settles back by `over`. `step` is how far in it lurches, in strides. A
 * Haunt's Ice Spear and Ghastly Fetter (signatureMoves.ts).
 */
export const HURL = {
  hit: 0.46,
  over: 1,
  rise: [[0, 0], [0.32, 1.1], [0.46, 0.3], [0.62, 0.4], [1, 0]] as Keys,
  lean: [[0, 0], [0.32, -0.38], [0.46, 0.45], [0.62, 0.32], [1, 0]] as Keys,
  arms: [[0, -0.25], [0.32, -1.7], [0.46, 0.2], [0.62, 0.12], [1, -0.25]] as Keys,
  wide: [[0, 0], [0.32, -0.38], [0.46, 0.05], [1, 0]] as Keys,
  step: [[0, 0], [0.32, -0.3], [0.46, 0.5], [0.62, 0.45], [1, 0]] as Keys,
};
/** The moves a ghost (Rig.spectral) plays as animations of its own. */
const SPECTRAL_ACTS = new Set<Act["kind"]>(["grasp", "wail", "hurl"]);

/**
 * An ooze's engulf, for one that is all one wet blob (Rig.oozes): it draws itself up tall and thin and leans back, then
 * pours itself forward over the target at `hit`, flattened and spread wide over them (`reach` world units out),
 * churning as it holds them (`churn`), and draws back into shape by `over`. `tall` and `wide` are its height and
 * breadth, as shares of its own. A Cave Slime's Engulf (signatureMoves.ts).
 */
export const ENGULF = {
  hit: 0.46,
  over: 1.25,
  tall: [[0, 1], [0.3, 1.38], [0.46, 0.6], [0.88, 0.64], [1.08, 1.1], [1.25, 1]] as Keys,
  wide: [[0, 1], [0.3, 0.8], [0.46, 1.42], [0.88, 1.36], [1.08, 0.94], [1.25, 1]] as Keys,
  reach: [[0, 0], [0.3, -0.25], [0.46, 1.0], [0.88, 0.95], [1.25, 0]] as Keys,
  churn: [[0, 0], [0.46, 0], [0.52, 1], [0.86, 1], [0.98, 0]] as Keys,
};
/**
 * An ooze's spit (Rig.oozes): it squashes down low and wide, gathering itself, then springs up tall and tips forward at
 * `hit`, throwing a gob from its crown, and wobbles back into shape by `over`. A Cave Slime's Acid Splash.
 */
export const SPIT = {
  hit: 0.34,
  over: 0.85,
  tall: [[0, 1], [0.22, 0.7], [0.34, 1.34], [0.5, 1.18], [0.66, 0.92], [0.85, 1]] as Keys,
  wide: [[0, 1], [0.22, 1.24], [0.34, 0.8], [0.5, 0.9], [0.66, 1.06], [0.85, 1]] as Keys,
  tip: [[0, 0], [0.22, -0.16], [0.34, 0.28], [0.5, 0.22], [0.85, 0]] as Keys,
};
/**
 * An ooze's death: it starts up with a shudder, then loses its shape and sags away into a puddle that spreads from under
 * it, all that is left of it a low swell in the middle (`tall` and `wide`, as shares of its own in life; `puddle`, the
 * puddle's breadth as a share of its full one). Its eyes slide off down it (`eyes`, 0 in place to 1 where they end up)
 * and are left lying on the puddle. Down, to anyone watching, at `down`. A Cave Slime's.
 */
const MELT = {
  down: 0.95,
  tall: [[0, 1], [0.14, 1.16], [0.42, 0.62], [0.8, 0.2], [1.15, 0.1]] as Keys,
  wide: [[0, 1], [0.14, 0.9], [0.42, 1.12], [0.8, 1.2], [1.15, 1.05]] as Keys,
  puddle: [[0, 0.01], [0.2, 0.4], [0.5, 0.82], [0.95, 1.06], [1.3, 1]] as Keys,
  eyes: [[0, 0], [0.2, 0], [0.95, 1]] as Keys,
};
/** How long the shape an ooze was in as it died (slumped, mid-move) goes on telling in its melting: one already flat does not spring up first. */
const MELT_INTO = 0.8;
/** The moves an ooze (Rig.oozes) plays as animations of its own. */
const OOZE_ACTS = new Set<Act["kind"]>(["engulf", "spit"]);

/**
 * A spider's fang strike (Rig.spins): it rears up (`rear`, nose up), its first pair of legs thrown up and wide (`legs`)
 * and its fangs spread open (`gape`), then plunges down and in at `hit` (`reach`, in its own units over 2.8), driving
 * its fangs into the target (`gape` below 0), holds there a moment and draws back by `over`. A Giant Spider's
 * Venomous Bite (signatureMoves.ts).
 */
/**
 * A great tentacle's slap (a Kraken's arm's Lash): it draws itself up and back, high and slow, trembling at the top, and
 * then whips down over the rail onto the target, holds there a moment, and rises away. `pose` is how far it leans:
 * below 0 drawn back away from the ship, above 0 thrown forward over her deck.
 */
export const TENTACLE_LASH = {
  hit: 1.55,
  over: 2.4,
  pose: [[0, 0], [0.5, -0.5], [1.25, -0.9], [1.4, -0.95], [1.55, 0.78], [1.85, 0.72], [2.4, 0]] as Keys,
  lift: [[0, 0], [1.25, 1], [1.45, 1.1], [1.55, -0.3], [2.4, 0]] as Keys,
  shake: [[0, 0], [1, 0], [1.25, 1], [1.45, 1], [1.5, 0]] as Keys,
};
/**
 * A great tentacle's grip (a Kraken's arm's Constrict): it gathers itself back, reaches out slowly over the deck, and
 * closes on the target, writhing as it squeezes. Its hold is drawn after by what holds them (SpellFx.coil).
 */
export const TENTACLE_COIL = {
  hit: 1.3,
  over: 2.2,
  pose: [[0, 0], [0.55, -0.6], [1.1, 0.62], [1.3, 0.7], [1.9, 0.62], [2.2, 0.62]] as Keys,
  twist: [[0, 0], [1.1, 0], [1.35, 1], [1.9, 1], [2.2, 0]] as Keys,
  /** How far it stays reached out over the deck while it holds someone (Anim.holding). */
  hold: 0.62,
};

export const FANG = {
  hit: 0.36,
  over: 0.85,
  rear: [[0, 0], [0.26, 1], [0.36, -0.45], [0.52, -0.4], [0.85, 0]] as Keys,
  reach: [[0, 0], [0.26, -0.4], [0.36, 1], [0.52, 0.95], [0.85, 0]] as Keys,
  legs: [[0, 0], [0.22, 1], [0.33, 0.15], [0.6, 0.1], [0.85, 0]] as Keys,
  gape: [[0, 0], [0.24, 1], [0.34, -0.35], [0.52, -0.35], [0.85, 0]] as Keys,
};
/**
 * A spider's silk throw (Rig.spins): it sinks low (`sink`) on legs set wide (`brace`), nose down (`pitch`), and arches
 * its abdomen up over its back (`arch`, radians), spinnerets aimed ahead; then snaps it on over at `hit`, throwing a
 * ball of silk, shuddering with it (`shake`), and settles by `over`. A Giant Spider's Web Spit (signatureMoves.ts).
 */
export const WEB = {
  hit: 0.4,
  over: 1.0,
  arch: [[0, 0], [0.3, 1.2], [0.4, 1.5], [0.62, 1.3], [1.0, 0]] as Keys,
  pitch: [[0, 0], [0.3, 0.14], [0.4, 0.24], [0.62, 0.2], [1.0, 0]] as Keys,
  sink: [[0, 0], [0.3, -0.55], [0.4, -0.7], [0.62, -0.55], [1.0, 0]] as Keys,
  brace: [[0, 0], [0.3, 1], [0.62, 1], [1.0, 0]] as Keys,
  shake: [[0, 0], [0.38, 0], [0.42, 1], [0.6, 1], [0.72, 0]] as Keys,
};
/**
 * A great sea beast's bite (Rig.snaps: a Kraken's Crushing Beak): it rears up out of the water and back, water
 * streaming off it, its beak gaping and trembling at the top (`rise`, `pitch` back, `gape`, `shake`); then it heaves
 * itself forward over her rail at whoever it bites (`reach`, out to Anim.aim) with its head still a little back (`pitch`),
 * the beak snapping shut at `hit`; holds there a moment, and slides back down into the sea.
 */
export const KRAKEN_SNAP = {
  hit: 1.5,
  over: 2.5,
  rise: [[0, 0], [0.9, 1], [1.3, 1.15], [1.5, 0.6], [1.9, 0.6], [2.5, 0]] as Keys,
  reach: [[0, 0], [1.25, 0], [1.5, 1], [1.9, 1], [2.5, 0]] as Keys,
  pitch: [[0, 0], [0.9, -0.35], [1.3, -0.42], [1.5, -0.12], [1.9, -0.12], [2.5, 0]] as Keys,
  gape: [[0, 0], [0.9, 0.7], [1.3, 1], [1.44, 1], [1.5, 0], [2.5, 0]] as Keys,
  shake: [[0, 0], [1, 0], [1.15, 1], [1.35, 1], [1.45, 0]] as Keys,
};

/** The moves a spider (Rig.spins) plays as animations of its own. */
const SPIN_ACTS = new Set<Act["kind"]>(["fang", "web"]);
/** What a great tentacle plays as animations of its own (TENTACLE_LASH, TENTACLE_COIL). */
const TENTACLE_ACTS = new Set<Act["kind"]>(["lash", "coil"]);

/** The blows a beast with claws (Rig.claws) plays as animations of its own. */
const CLAW_ACTS = new Set<Act["kind"]>(["claw", "flurry", "rake", "roar"]);

/**
 * A dive, for a flier that dives (Rig.dives, Figure.dive): in `into` seconds it pitches nose-down (`pitch`), drops low
 * (`drop`, in its own units) and sweeps its wings back along its sides (`sweep`, folded up a little by `fold`), and holds
 * so, barely fluttering, for as long as the dive is (the act's `air`); then in `flare` seconds it throws its head up
 * and its wings out wide to brake (`brake`), and in `settle` more is hovering as before. A Cave Bat's Fell Swoop
 * (signatureMoves.ts).
 */
export const DIVE = { into: 0.08, flare: 0.12, settle: 0.22, pitch: 0.8, drop: -3, sweep: 1.05, fold: 0.45, brake: -0.45 };

/** Where a dive held for `air` seconds is, `t` seconds in (see DIVE): its pitch, drop, wing sweep and fold. */
export function diveAt(t: number, air: number): { pitch: number; drop: number; sweep: number; fold: number } {
  const held = Math.max(DIVE.into, air);
  const up = held + DIVE.flare;
  const end = up + DIVE.settle;
  return {
    pitch: along([[0, 0], [DIVE.into, DIVE.pitch], [held, DIVE.pitch], [up, DIVE.brake], [end, 0]], t),
    drop: along([[0, 0], [DIVE.into, DIVE.drop], [held, DIVE.drop], [up, DIVE.drop * 0.3], [end, 0]], t),
    sweep: along([[0, 0], [DIVE.into, DIVE.sweep], [held, DIVE.sweep], [up, -0.25], [end, 0]], t),
    fold: along([[0, 0], [DIVE.into, DIVE.fold], [held, DIVE.fold], [up, -0.2], [end, 0]], t),
  };
}

/**
 * A beast's howl, for one on four legs that howls (Rig.howls): it drops its head and draws breath, then sits back on
 * its haunches (`rear`, nose-up, the hind feet kept on the ground) and throws its head right up at the sky (`head`,
 * on top of keeping level as the body tips), holding the note with a tremble in it (`shake`), and comes back down
 * onto all fours by `over`. `peak` is when the head is right up and the howl rings out. A Pack Leader's Howl
 * (signatureMoves.ts).
 */
export const HOWL = {
  peak: 0.42,
  over: 1.55,
  rear: [[0, 0], [0.18, -0.05], [0.42, 0.38], [1.2, 0.36], [1.55, 0]] as Keys,
  head: [[0, 0], [0.18, 0.35], [0.42, -1.35], [1.2, -1.25], [1.55, 0]] as Keys,
  shake: [[0, 0], [0.42, 0], [0.5, 1], [1.15, 1], [1.3, 0]] as Keys,
};

/**
 * A beast breathing something out over what is in front of it, for one on four legs that does (Rig.breathes): it
 * draws breath, front lifted and head thrown up and back (`rear`, `head`, the body settled back on its haunches by
 * `step`), then thrusts its head out and down at what it breathes on, braced and leant in, the front dipped, and holds
 * it there with a tremble (`shake`) for as long as the breath pours out, coming back to stand by `over`. `hit` is when
 * the breath bursts from its mouth, and it pours on for `pour`. Any four-legged beast's breath can use it (a Frost
 * Wolf's Frost Breath, signatureMoves.ts).
 */
export const BREATHE = {
  hit: 0.42,
  pour: 0.6,
  over: 1.4,
  rear: [[0, 0], [0.32, 0.14], [0.42, -0.07], [1.02, -0.06], [1.4, 0]] as Keys,
  head: [[0, 0], [0.32, -0.55], [0.42, 0.22], [1.02, 0.25], [1.4, 0]] as Keys,
  step: [[0, 0], [0.32, -0.3], [0.42, 0.35], [1.02, 0.32], [1.4, 0]] as Keys,
  shake: [[0, 0], [0.42, 0], [0.46, 1], [0.98, 1], [1.1, 0]] as Keys,
};

/**
 * A beast on four legs letting what burns in it out all round at once, for one that does (Rig.flares): it hunkers
 * down, legs splayed wide and the body sunk between them (`crouch`, `splay`), head low (`head`, nose-down) and
 * trembling harder and harder as it gathers itself (`shake`); then at `hit` it springs up stiff-legged off the ground
 * (`crouch` below 0: lifted), legs flung out and head thrown up, as it bursts out of it, and comes back to stand by
 * `over`. Any four-legged beast's pulse round itself can use it (an Ember Hound's Ember Burst, signatureMoves.ts).
 */
export const FLARE = {
  hit: 0.52,
  over: 1.35,
  crouch: [[0, 0], [0.42, 1], [0.52, -0.6], [0.66, -0.15], [1, -0.05], [1.35, 0]] as Keys,
  splay: [[0, 0], [0.42, 0.42], [0.52, 0.5], [0.95, 0.38], [1.35, 0]] as Keys,
  head: [[0, 0], [0.42, 0.42], [0.52, -0.5], [0.95, -0.38], [1.35, 0]] as Keys,
  shake: [[0, 0], [0.12, 0.3], [0.48, 1], [0.52, 0], [1.35, 0]] as Keys,
};

/**
 * A thrust, for a weapon that stabs: the hand drawn back to the hip with the point levelled at the mark, then a
 * step half way across the tile into a deep lunge, the arm shot out straight behind the point and the shoulder
 * turned in after it; held there a moment at full stretch, and drawn back to guard.
 */
const THRUST: Blow = {
  hit: 0.17,
  over: 0.52,
  arm: [[0, -0.3], [0.09, 0.5], [0.17, -1.42], [0.29, -1.38], [0.52, -0.3]],
  bend: [[0, -1.2], [0.09, -2.0], [0.17, -0.06], [0.29, -0.1], [0.52, -1.2]],
  out: [[0, 0.1], [0.09, 0.3], [0.17, 0], [0.52, 0.1]],
  blade: [[0, 0.3], [0.09, 1.45], [0.17, 1.57], [0.29, 1.57], [0.42, 1.0], [0.52, 0.3]],
  lean: [[0, 0], [0.09, -0.05], [0.17, 0.32], [0.29, 0.3], [0.52, 0]],
  twist: [[0, 0], [0.09, -0.4], [0.17, 0.55], [0.29, 0.5], [0.52, 0]],
  rise: [[0, 0], [0.52, 0]],
  crouch: [[0, 0], [0.09, 0.18], [0.17, 0.3], [0.29, 0.28], [0.52, 0]],
  off: [[0, 0], [0.09, -0.3], [0.17, 0.75], [0.29, 0.7], [0.52, 0]],
  step: [[0, 0], [0.09, 0.2], [0.17, 1], [0.3, 1], [0.52, 0]],
};

/**
 * A dagger's strike: a stab downward out of the air. A quick crouch, then a leap forward and up, the right blade
 * turned over in the fist and lifted high, legs flung apart in the stride; it is driven down as the figure comes
 * down, landing at the far edge of the tile in a deep crouch behind the point. The other arm is thrown back.
 */
const POUNCE: Blow = {
  hit: 0.3,
  over: 0.74,
  arm: [[0, -0.3], [0.1, -0.9], [0.2, -2.7], [0.25, -2.75], [0.3, -1.1], [0.43, -1.05], [0.74, -0.3]],
  bend: [[0, -1.2], [0.2, -1.3], [0.25, -1.35], [0.3, -0.5], [0.43, -0.55], [0.74, -1.2]],
  out: [[0, 0.1], [0.2, 0.3], [0.3, 0], [0.74, 0.1]],
  blade: [[0, 0.3], [0.1, 1.4], [0.2, 2.25], [0.25, 2.2], [0.3, 2.95], [0.43, 2.95], [0.6, 1.8], [0.74, 0.3]],
  lean: [[0, 0], [0.1, 0.15], [0.2, -0.15], [0.3, 0.5], [0.43, 0.45], [0.74, 0]],
  twist: [[0, 0], [0.2, -0.35], [0.3, 0.4], [0.43, 0.35], [0.74, 0]],
  rise: [[0, 0], [0.1, 0], [0.2, 6.5], [0.3, 0], [0.74, 0]],
  crouch: [[0, 0], [0.1, 0.45], [0.15, 0.1], [0.22, 0.45], [0.3, 0.75], [0.43, 0.65], [0.74, 0]],
  off: [[0, 0], [0.2, 0.6], [0.3, 0.9], [0.43, 0.8], [0.74, 0]],
  step: [[0, 0], [0.1, 0.1], [0.3, 1], [0.5, 1], [0.74, 0]],
};

/**
 * The heavy strike of a blade in each hand, with a flourish: a dip and a flick tosses both blades up out of the
 * hands; they turn over in the air as the arms go up after them, and are caught points down over the head; then a
 * long step into a deep lunge as both are jabbed downward together, the whole body dropping behind them. Held
 * there, and the blades turned back upright as the figure gathers itself. Both arms follow the same keys, each on
 * its own side (`blade` past π/2 is a point turned over, π straight down). `toss` is how high over the hands the
 * blades are, and `spin` the whole turn they make in the air on top of turning over.
 */
const TWIN: Blow & { toss: Keys; spin: Keys } = {
  hit: 0.46,
  over: 1.06,
  arm: [[0, -0.3], [0.07, 0.1], [0.12, -1.1], [0.3, -2.5], [0.38, -2.7], [0.46, -1.15], [0.61, -1.1], [1.06, -0.3]],
  bend: [[0, -1.2], [0.07, -1.5], [0.12, -0.9], [0.3, -1.3], [0.38, -1.35], [0.46, -0.55], [0.61, -0.6], [1.06, -1.2]],
  out: [[0, 0.1], [0.3, 0.36], [0.46, -0.04], [0.61, -0.04], [1.06, 0.1]],
  blade: [[0, 0.3], [0.12, 0.3], [0.38, 2.2], [0.46, 2.95], [0.61, 2.95], [0.86, 2.0], [1.06, 0.3]],
  lean: [[0, 0], [0.07, 0.1], [0.2, -0.15], [0.38, -0.22], [0.46, 0.5], [0.61, 0.45], [1.06, 0]],
  twist: [[0, 0], [1.06, 0]],
  rise: [[0, 0], [0.07, 0], [0.14, 0.3], [0.3, 0.2], [0.38, 0.5], [0.46, 0], [1.06, 0]],
  crouch: [[0, 0], [0.07, 0.3], [0.14, 0], [0.3, 0.1], [0.38, 0], [0.46, 0.7], [0.61, 0.62], [1.06, 0]],
  off: [[0, 0], [1.06, 0]],
  step: [[0, 0], [0.36, 0.15], [0.46, 1], [0.75, 1], [1.06, 0]],
  toss: [[0, 0], [0.12, 0], [0.25, 6.5], [0.38, 0], [1.06, 0]],
  spin: [[0.12, 0], [0.38, Math.PI * 2]],
};

/**
 * A heavy strike: a great sweep from one side to the other. Both hands to the weapon, it is wound far out to the
 * figure's right, hips and shoulders turned with it; swung flat across the front in one wide arc, the blade
 * leading; and carried on round to the left, where it hangs a moment before the figure gathers itself. The hands
 * stay before the chest (two can only meet near the middle of so broad a body): the arc is the waist's turn and
 * the weapon's own. `twist` is the body's turn (below 0 to the right), `yaw` the weapon's across the body (above 0
 * to the right) and `tilt` its rise above the level, `step` how far into its step toward the mark it is.
 */
const SWEEP = {
  hit: 0.35,
  over: 0.98,
  twist: [[0, 0], [0.24, -1.25], [0.3, -1.4], [0.35, 0.05], [0.42, 0.9], [0.62, 1.0], [0.98, 0]] as Keys,
  yaw: [[0, 0.15], [0.24, 1.45], [0.3, 1.65], [0.35, 0.1], [0.42, -0.95], [0.62, -1.05], [0.98, 0.15]] as Keys,
  tilt: [[0, 1.0], [0.24, 0.5], [0.3, 0.4], [0.35, 0.02], [0.42, -0.12], [0.62, -0.1], [0.98, 1.0]] as Keys,
  lean: [[0, 0], [0.26, -0.06], [0.35, 0.2], [0.62, 0.2], [0.98, 0]] as Keys,
  crouch: [[0, 0], [0.26, 0.28], [0.35, 0.42], [0.62, 0.36], [0.98, 0]] as Keys,
  step: [[0, 0], [0.24, 0.2], [0.3, 0.3], [0.36, 1], [0.66, 1], [0.98, 0]] as Keys,
};

/**
 * A cast, for a spell or anything thrown: the casting hand (and the staff, orb or book in it) is swung up and once
 * round overhead, the body rising under it, then brought down to point straight at the mark, the shoulder turned
 * in behind it. What is cast leaves at `emit`, as the point arrives; the point is held, and let fall. `turn` is
 * where round the overhead circle the hand is, and `point` how far it has come down from the circle to the mark.
 */
const CAST = {
  emit: 0.44,
  over: 0.88,
  turn: [[0, -1.6], [0.08, -1.0], [0.34, 5.6], [0.88, 5.6]] as Keys,
  point: [[0, 0], [0.33, 0], [0.44, 1], [0.88, 1]] as Keys,
  lean: [[0, 0], [0.12, -0.12], [0.34, -0.16], [0.44, 0.2], [0.66, 0.18], [0.88, 0]] as Keys,
  twist: [[0, 0], [0.3, -0.3], [0.44, 0.35], [0.66, 0.3], [0.88, 0]] as Keys,
  rise: [[0, 0], [0.14, 0.3], [0.34, 0.35], [0.44, 0], [0.88, 0]] as Keys,
  crouch: [[0, 0], [0.34, 0], [0.44, 0.2], [0.66, 0.18], [0.88, 0]] as Keys,
  off: [[0, 0], [0.2, -0.35], [0.44, 0.5], [0.66, 0.45], [0.88, 0]] as Keys,
};

/**
 * An instrument played, for a bard's song: a lute is strummed, the hand going down and up across its strings; a
 * flute is lifted level to the mouth in both hands. The player sways and bobs in time, and notes rise from the
 * instrument with a few wisps curling up among them (see makeNotes). What the song does begins at `emit`.
 */
const PLAY = { emit: 0.5, over: 2.4 };
/** When each note of a song leaves the instrument, how long a note lasts, and the same for the wisps among them. */
const NOTE_AT = [0.28, 0.44, 0.6, 0.78, 0.94, 1.1, 1.28, 1.44];
const NOTE_LIFE = 0.95;
const WISP_AT = [0.32, 0.68, 1.04, 1.36];
const WISP_LIFE = 1.15;
/** Things made for a figure that are not its body's (a song's notes): thrown away with it. Set by makeFigure. */
let spare: { dispose(): void }[] = [];

/**
 * The notes of a song: quavers that pop out of the instrument, rise swaying and fade, some in `color` and some
 * pale, and wisps of pale ribbon that curl up among them, turning and thinning as they go. Where each is depends
 * only on how far into the song it is, so a song held still, or stepped a frame at a time, shows the same notes.
 * Past a `spread` of 1 they start further apart and fan out wider as they climb (a squeeze box's, off the width
 * of its bellows).
 */
function makeNotes(color: string, spread = 1) {
  const group = new THREE.Group();
  group.visible = false;
  // A quaver: a tilted head, a stem and a flag.
  const head = new THREE.IcosahedronGeometry(0.42, 1);
  head.scale(1, 0.74, 0.55).rotateZ(0.4);
  const stem = new THREE.BoxGeometry(0.1, 1.55, 0.1).translate(0.36, 0.78, 0).toNonIndexed();
  const flag = new THREE.BoxGeometry(0.55, 0.16, 0.1).rotateZ(-0.55).translate(0.6, 1.4, 0).toNonIndexed();
  const quaver = mergeGeometries([head, stem, flag])!;
  for (const piece of [head, stem, flag]) piece.dispose();
  // A wisp: a thin ribbon winding up and out, like breath on a cold morning.
  const curl = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => new THREE.Vector3(Math.cos(i * 0.85) * 0.12 * i, i * 0.34, Math.sin(i * 0.85) * 0.12 * i))), 24, 0.045, 4);
  spare.push(quaver, curl);
  const fleck = (geometry: THREE.BufferGeometry, tint: string) => {
    const material = new THREE.MeshBasicMaterial({ color: tint, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.visible = false;
    group.add(mesh);
    spare.push(material);
    return { mesh, material };
  };
  const notes = NOTE_AT.map((_, i) => fleck(quaver, i % 3 === 2 ? "#fff6dc" : color));
  const wisps = WISP_AT.map(() => fleck(curl, "#fff6dc"));
  return {
    group,
    hide() {
      group.visible = false;
    },
    /** The song `t` seconds in, its notes rising from `from` (in the frame the group hangs in). */
    show(t: number, from: THREE.Vector3) {
      group.visible = true;
      notes.forEach(({ mesh, material }, i) => {
        const age = t - NOTE_AT[i];
        mesh.visible = age > 0 && age < NOTE_LIFE;
        if (!mesh.visible) return;
        const k = age / NOTE_LIFE;
        // Each keeps to its own side of the rest, and wanders as it climbs.
        const side = (((i * 37) % 7) - 3) * 0.75 * spread * (1 + age * (spread - 1));
        mesh.position.set(from.x + side + Math.sin(age * 4.5 + i * 1.9) * 1.1, from.y + 0.5 + age * 8.5, from.z + 1.2 + age * 1.2);
        mesh.rotation.z = Math.sin(age * 5 + i) * 0.35;
        const size = (2.1 + (i % 2) * 0.6) * Math.min(1, age / 0.12);
        mesh.scale.set(i % 2 ? -size : size, size, size);
        material.opacity = 1 - k * k;
      });
      wisps.forEach(({ mesh, material }, j) => {
        const age = t - WISP_AT[j];
        mesh.visible = age > 0 && age < WISP_LIFE;
        if (!mesh.visible) return;
        const k = age / WISP_LIFE;
        mesh.position.set(from.x + Math.sin(age * 2 + j * 2.1) * 0.9 + (j % 2 ? 1.4 : -1.4) * spread, from.y + 0.2 + age * 5.5, from.z + 0.9);
        mesh.rotation.y = age * 3.2 + j * 2;
        mesh.scale.setScalar(1.7 + k * 2.6);
        material.opacity = 0.8 * (1 - k) * Math.min(1, age / 0.15);
      });
    },
  };
}
/** A joint to lay a line along, to read its place and turn back off (see layAlong). */
const laid = new THREE.Object3D();

/**
 * The held things, besides the open books (see openBook), that give off motes of light (see makeMotes): where in
 * the hand's frame they rise from (the brim of the cup), and their colour where it is the thing's own and not
 * its trim.
 */
const MOTES: Record<string, { at: Pt; color?: string }> = {
  // Over the middle of the mug, held out in front by its handle (see HOLD): the bilge's face is 4.6 ahead of the
  // grip and 2.6 above it, at half size.
  "bilge-chalice": { at: [0, 1.5, 2.7], color: "#6dff9e" },
};
/** How many motes drift up at rest, how long each takes to rise and fade, and how many more a cast throws out. */
const MOTES_IDLE = 5;
const MOTE_RISE = 2.6;
const MOTES_CAST = 18;

/**
 * Motes of light off a book or a brimming cup. At rest a few drift up from it, one after another, winding a
 * little as they climb and fading out. A cast throws out many more: they whirl up and outward round it while the
 * hand swings overhead, and as it points the last of them stream away toward the mark. Like a song's notes, where
 * each one is depends only on the clock, so it holds still when time does.
 */
function makeMotes(color: string) {
  const group = new THREE.Group();
  const shape = new THREE.OctahedronGeometry(0.5, 0);
  spare.push(shape);
  const mote = (i: number) => {
    const material = new THREE.MeshBasicMaterial({ color: i % 3 === 0 ? "#fff6dc" : color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const mesh = new THREE.Mesh(shape, material);
    mesh.visible = false;
    group.add(mesh);
    spare.push(material);
    return { mesh, material };
  };
  const idle = Array.from({ length: MOTES_IDLE }, (_, i) => mote(i + 1));
  const burst = Array.from({ length: MOTES_CAST }, (_, i) => mote(i));
  return {
    group,
    hide() {
      group.visible = false;
    },
    /** As they are at `clock` seconds, rising from `from`; `cast` is how far into a cast it is, below 0 for none. */
    show(clock: number, cast: number, from: THREE.Vector3) {
      group.visible = true;
      idle.forEach(({ mesh, material }, i) => {
        const age = (clock + (i * MOTE_RISE) / MOTES_IDLE) % MOTE_RISE;
        const k = age / MOTE_RISE;
        const round = age * 2.2 + i * 1.3;
        mesh.visible = true;
        mesh.position.set(from.x + Math.cos(round) * 0.8 * (0.3 + k), from.y + 0.2 + k * 6, from.z + Math.sin(round) * 0.8 * (0.3 + k));
        mesh.rotation.set(age * 2, age * 3, 0);
        mesh.scale.setScalar(1.15 * (1 - k * 0.5));
        material.opacity = Math.sin(Math.PI * k) * 0.9;
      });
      burst.forEach(({ mesh, material }, i) => {
        const born = 0.04 + i * 0.03;
        const age = cast - born;
        mesh.visible = cast >= 0 && age > 0 && age < 0.6;
        if (!mesh.visible) return;
        const k = age / 0.6;
        if (born < CAST.emit - 0.12) {
          // Whirled up and outward while the hand goes round.
          const round = i * 2.4 + age * 9;
          const out = 0.6 + k * 2.6;
          mesh.position.set(from.x + Math.cos(round) * out, from.y + k * 5.5, from.z + Math.sin(round) * out);
        } else {
          // Streamed away ahead, toward the mark, as the hand points.
          mesh.position.set(from.x + Math.sin(i * 2.1) * 0.5 * (1 - k), from.y + Math.cos(i * 1.7) * 0.5 * (1 - k), from.z + 0.6 + age * 30);
        }
        mesh.rotation.set(age * 6, age * 8, 0);
        mesh.scale.setScalar(1.5 * (1 - k * 0.6));
        material.opacity = 1 - k * k;
      });
    },
  };
}

/**
 * A gun or a crossbow fired. A pistol (`hand`) is lifted and levelled at arm's length; a long gun or a crossbow
 * (`long`) is brought from the port to the shoulder, the body turned side-on (`turn`) behind it, the barrel level
 * and the other hand under it. Each is aimed by `aim`, goes off at `shot` (it kicks, the muzzle jumping and the
 * shooter rocked back, and a powder gun flashes and smokes: see makeSmoke), and is lowered between `down` and
 * `over`. `ends` is when the last of the smoke has gone.
 */
const FIRE = { turn: 1.1, ends: 1.6, hand: { aim: 0.18, shot: 0.26, down: 0.5, over: 0.82 }, long: { aim: 0.26, shot: 0.36, down: 0.64, over: 1.0 } };
/**
 * How a long gun is carried at rest, before the belly: its muzzle a little up, and out ahead and to the left,
 * so its barrel is clear of the head (and a helmet's brim) and passes where the left hand can reach it.
 */
const GUN_PORT = { pitch: -0.3, yaw: 0.8 };
/**
 * Where the right hand has a long gun as it is aimed, in the torso's frame as the body stands side-on: how far
 * out from the body's middle, to the side the chest faces; how far along the line of the shot; and how high,
 * which is below the shoulders so the barrel passes under the brim of a helmet.
 */
const GUN_AIM = { out: 2.8, along: 0.1, high: 4.1 };
/**
 * The guns and the crossbow, by icon: whether it takes two hands; where its muzzle is from the grip, in the frame
 * it is held in (the barrel runs out along +z); and how much smoke it makes (none, for a crossbow).
 */
const GUNS: Record<string, { long: boolean; muzzle: Pt; smoke: number }> = {
  pistol: { long: false, muzzle: [0, 1.33, 7.4], smoke: 1 },
  blunderbuss: { long: true, muzzle: [0, 1.05, 10.3], smoke: 1.8 },
  "harpoon-gun": { long: true, muzzle: [0, 1.5, 6.9], smoke: 0.8 },
  "heavy-crossbow": { long: true, muzzle: [0, 0, 8], smoke: 0 },
};

/**
 * A shot's flash and smoke: a few sparks of fire that leap from the muzzle and are gone, and puffs of grey that
 * roll out ahead of it, climb and thin away. They stay where the gun was when it went off, whatever the shooter
 * does next; `big` scales the lot (a blunderbuss makes a cloud). Where each is depends only on the time since the
 * shot.
 */
function makeSmoke(big: number) {
  const group = new THREE.Group();
  group.visible = false;
  const puff = new THREE.IcosahedronGeometry(0.5, 1);
  const spark = new THREE.OctahedronGeometry(0.5, 0);
  spare.push(puff, spark);
  const fleck = (geometry: THREE.BufferGeometry, material: THREE.MeshBasicMaterial) => {
    const mesh = new THREE.Mesh(geometry, material);
    group.add(mesh);
    spare.push(material);
    return { mesh, material };
  };
  const sparks = Array.from({ length: 4 }, (_, i) => fleck(spark, new THREE.MeshBasicMaterial({ color: i % 2 ? "#fff3c8" : "#ffb347", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
  const puffs = Array.from({ length: 7 }, (_, i) => fleck(puff, new THREE.MeshBasicMaterial({ color: i % 2 ? "#d9d5cd" : "#bdb8b0", transparent: true, depthWrite: false })));
  const from = new THREE.Vector3();
  const dir = new THREE.Vector3();
  let last = Infinity;
  return {
    group,
    hide() {
      group.visible = false;
      last = Infinity;
    },
    /** `since` seconds after the shot; `at` and `ahead` are the muzzle and the way it points now, kept from the moment it went off. */
    show(since: number, at: THREE.Vector3, ahead: THREE.Vector3) {
      if (since < last) {
        from.copy(at);
        dir.copy(ahead);
      }
      last = since;
      group.visible = true;
      sparks.forEach(({ mesh, material }, i) => {
        const k = since / 0.1;
        mesh.visible = k < 1;
        if (!mesh.visible) return;
        mesh.position.copy(from).addScaledVector(dir, 0.5 + i * 0.6 + k * 1.6);
        mesh.rotation.set(i, since * 30, i * 2);
        mesh.scale.setScalar(big * (1.9 - k) * (1 - i * 0.17));
        material.opacity = 1 - k;
      });
      puffs.forEach(({ mesh, material }, i) => {
        const age = since - i * 0.025;
        mesh.visible = age > 0 && age < 1;
        if (!mesh.visible) return;
        // Out fast and slowing, then climbing, each a little to one side of the last.
        mesh.position.copy(from).addScaledVector(dir, 0.8 + (2.4 + i * 0.5) * (1 - (1 - age) ** 2));
        mesh.position.x += Math.sin(i * 2.3) * 0.7 * age;
        mesh.position.y += age * 3 + i * 0.12;
        mesh.scale.setScalar(big * (1.1 + age * 2.8));
        material.opacity = 0.8 * (1 - age);
      });
    },
  };
}

/**
 * The swoosh behind a swung weapon: how long it lingers, how fast the weapon's tip must be going (in the figure's
 * own units a second) to leave one at all and to leave it at full strength, and the most of it kept.
 */
const SWOOSH = { life: 0.13, slow: 45, fast: 110, most: 64, bright: 0.55, inner: 0.5, arc: 0.12, color: "#f4f8ff" };
/**
 * Blows whose swoosh is a colour of its own, not the usual pale light, and how strong it is at its brightest (the
 * usual is SWOOSH.bright): a Bandit's Cheap Shot (SLICES) leaves a thick red one, and a bear's claws (CLAW) too; its flurry's (FLURRY) are a bright white.
 */
const SWOOSH_TINT: Partial<Record<Act["kind"], { color: string; bright: number }>> = { slices: { color: "#e0313f", bright: 0.85 }, claw: { color: "#e0313f", bright: 0.9 }, rake: { color: "#e0313f", bright: 0.95 }, flurry: { color: SWOOSH.color, bright: 0.9 } };

/**
 * A swoosh: a ribbon of light left in the air where a swung weapon has just been, between where its tip was and
 * where a point part way down it was, brightest at the tip and newest, fading out behind. It is drawn from where
 * the weapon really went, frame by frame, so it follows any swing; a weapon moving slowly leaves none. A fast
 * swing turns a long way between two frames, so the stretch between is filled in round the arc the weapon turned
 * through (about the hand), not cut straight across.
 */
function makeSwoosh() {
  const n = SWOOSH.most;
  const positions = new Float32Array(n * 6);
  const colors = new Float32Array(n * 8).fill(1);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 4));
  const index: number[] = [];
  for (let i = 0; i < n - 1; i++) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
  geometry.setIndex(index);
  const material = new THREE.MeshBasicMaterial({ color: SWOOSH.color, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  spare.push(geometry, material);
  const trail: { t: number; tip: THREE.Vector3; mid: THREE.Vector3; a: number }[] = [];
  const was = { hand: new THREE.Vector3(), tip: new THREE.Vector3(), a: 0 };
  const arm = { from: new THREE.Vector3(), to: new THREE.Vector3(), at: new THREE.Vector3(), hand: new THREE.Vector3() };
  let seen = -Infinity;
  let bright = SWOOSH.bright;
  return {
    mesh,
    /** The colour it is drawn in from now on, and how strong at its brightest. */
    tint(color: string, strong: number) {
      material.color.set(color);
      bright = strong;
    },
    hide() {
      trail.length = 0;
      mesh.visible = false;
      seen = -Infinity;
    },
    /** Where the hand and the weapon's tip are now, at `t` seconds; `on`, whether a blow is being struck. */
    track(t: number, hand: THREE.Vector3, tip: THREE.Vector3, on: boolean) {
      const dt = t - seen;
      // The clock stopped: as it was. It jumped: start over.
      if (dt === 0) return;
      let a = 0;
      if (dt < 0 || dt > 0.2) trail.length = 0;
      else if (on) {
        a = Math.min(1, Math.max(0, (tip.distanceTo(was.tip) / dt - SWOOSH.slow) / (SWOOSH.fast - SWOOSH.slow)));
        if (a > 0 || trail.length > 0) {
          // From where it was last frame to where it is, a step for each little turn of the weapon about the hand.
          arm.from.copy(was.tip).sub(was.hand);
          arm.to.copy(tip).sub(hand);
          const steps = Math.max(1, Math.min(12, Math.ceil(arm.from.angleTo(arm.to) / SWOOSH.arc)));
          for (let i = 1; i <= steps; i++) {
            const k = i / steps;
            arm.at.copy(arm.from).lerp(arm.to, k).setLength(arm.from.length() + (arm.to.length() - arm.from.length()) * k);
            arm.hand.copy(was.hand).lerp(hand, k);
            trail.push({ t: seen + dt * k, tip: arm.hand.clone().add(arm.at), mid: arm.hand.clone().addScaledVector(arm.at, SWOOSH.inner), a: was.a + (a - was.a) * k });
          }
        }
      }
      was.hand.copy(hand);
      was.tip.copy(tip);
      was.a = a;
      seen = t;
      while (trail.length > 0 && (t - trail[0].t > SWOOSH.life || trail.length > n)) trail.shift();
      mesh.visible = trail.length > 1;
      if (!mesh.visible) return;
      trail.forEach((s, i) => {
        s.tip.toArray(positions, i * 6);
        s.mid.toArray(positions, i * 6 + 3);
        colors[i * 8 + 3] = bright * s.a * (1 - (t - s.t) / SWOOSH.life);
        colors[i * 8 + 7] = 0;
      });
      geometry.setDrawRange(0, (trail.length - 1) * 6);
      geometry.attributes.position.needsUpdate = true;
      geometry.attributes.color.needsUpdate = true;
    },
  };
}

/** How far up a hold's own +y what is held in it reaches: the top of everything drawn there, in the hold's frame. */
function reachUp(hold: THREE.Object3D): number {
  hold.updateWorldMatrix(true, true);
  const back = new THREE.Matrix4().copy(hold.matrixWorld).invert();
  const all = new THREE.Box3();
  const one = new THREE.Box3();
  const into = new THREE.Matrix4();
  hold.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry?.attributes.position) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    all.union(one.copy(mesh.geometry.boundingBox!).applyMatrix4(into.multiplyMatrices(back, mesh.matrixWorld)));
  });
  return all.isEmpty() ? 0 : all.max.y;
}

/** A blow taken: the body thrown back off its feet a little, head snapped back, arms flung wide, then gathered again. */
const FLINCH = {
  over: 0.42,
  lean: [[0, 0], [0.06, -0.42], [0.2, 0.1], [0.42, 0]] as Keys,
  head: [[0, 0], [0.05, -0.5], [0.2, 0.12], [0.42, 0]] as Keys,
  back: [[0, 0], [0.07, -1.0], [0.24, -0.25], [0.42, 0]] as Keys,
  fling: [[0, 0], [0.06, 1], [0.2, 0.35], [0.42, 0]] as Keys,
  sway: [[0, 0], [0.07, 0.16], [0.42, 0]] as Keys,
  crouch: [[0, 0], [0.09, 0.3], [0.42, 0]] as Keys,
};
/**
 * Braced behind a guard: knees bent, weight forward, a shield (or, with none, what is in hand and the other
 * forearm) brought up before the body, held a moment and let down. `hold` is when the guard is up.
 */
const GUARD = { hold: 0.22, over: 1.2, up: [[0, 0], [0.22, 1], [0.85, 1], [1.2, 0]] as Keys };

/**
 * A challenge bellowed (Taunt): no weapon in it. The figure draws itself up and back for breath, then throws its
 * chest forward and its arms out wide, head up, and roars at `roar`, holding it with a shake of the fists before
 * it lets go. `lean` is forward (below 0 back), `spread` how far the arms are flung, `head` its tip (below 0 up).
 */
const TAUNT = {
  roar: 0.3,
  over: 1.2,
  lean: [[0, 0], [0.22, -0.26], [0.32, 0.28], [0.85, 0.22], [1.2, 0]] as Keys,
  spread: [[0, 0], [0.22, 0.25], [0.32, 1], [0.85, 1], [1.2, 0]] as Keys,
  head: [[0, 0], [0.22, -0.12], [0.32, -0.35], [0.85, -0.3], [1.2, 0]] as Keys,
  crouch: [[0, 0], [0.32, 0.22], [0.85, 0.2], [1.2, 0]] as Keys,
};
/**
 * Emotes (see EMOTES), only for show: nothing in hand is put down. A wave is the free hand (the left) raised beside
 * the head and rocked from side to side. A cheer is both fists thrown up, with four or five hops. A bow is the right hand
 * brought to the chest, the left swept back, and a bend at the waist. A dance is a jig: a hop from foot to foot,
 * the knees lifted in turn and the arms pumping, on a `beat` per second; it stops early if the dancer walks off.
 * `up` (and `down` for the bow) is how far into the pose it is, 0 to 1.
 */
const WAVE = { over: 1.9, up: [[0, 0], [0.3, 1], [1.55, 1], [1.9, 0]] as Keys };
const CHEER = { over: 3.4, up: [[0, 0], [0.2, 1], [3.1, 1], [3.4, 0]] as Keys };
const BOW = { over: 1.8, down: [[0, 0], [0.45, 1], [1.15, 1], [1.8, 0]] as Keys };
const DANCE = { over: 5, beat: 2.4, up: [[0, 0], [0.25, 1], [4.7, 1], [5, 0]] as Keys };
/**
 * A breakdance: a backspin. Down onto the back (`down`), the knees tucked up to the chest and hugged there, spun
 * flat on the floor about the middle of the body `turns` times from `spin[0]` to `spin[1]` seconds (whole turns, so
 * it ends facing the way it went down). Out of the spin it rolls onto its left side (`side`) and holds a last pose:
 * propped on the left elbow with the head resting on that fist, the right arm thrown up to the sky; then up again.
 */
const BREAK = {
  over: 8,
  spin: [0.65, 4.35],
  turns: 6,
  down: [[0, 0], [0.55, 1], [7.4, 1], [8, 0]] as Keys,
  tuck: [[0, 0], [0.4, 0.4], [0.7, 1], [4.3, 1], [4.9, 0]] as Keys,
  side: [[0, 0], [4.35, 0], [5, 1], [7.3, 1], [8, 0]] as Keys,
};
/**
 * The running man: running on the spot. Each leg in turn has its knee driven up high, steps down well out in front,
 * and is then dragged back along the floor to behind the body while the other knee comes up; the legs are half a
 * step apart. `thigh` and `shin` are one leg's swing (forward is below 0) and knee bend, keyed to how far through its
 * own step it is, 0 to 1; `push` is how far the arms are driven down, keyed the same way. `beat` is whole steps
 * (both legs) a second.
 */
const RUNNING = {
  over: 5,
  beat: 0.95,
  up: [[0, 0], [0.3, 1], [4.7, 1], [5, 0]] as Keys,
  thigh: [[0, 0.75], [0.22, -1.65], [0.36, -0.8], [1, 0.75]] as Keys,
  shin: [[0, 0.35], [0.1, 1.5], [0.22, 2.1], [0.36, 0.05], [0.7, 0.1], [1, 0.35]] as Keys,
  push: [[0, 0], [0.2, 1], [0.36, 0.15], [0.5, 0]] as Keys,
};
/**
 * The breakdance's last pose, in the torso's frame: how far the head end is raised off the floor (radians), how much
 * higher the hips lie on the side than on the back, where the left fist is (under the cheek), which way its elbow
 * points (to the floor, a little forward), and where the right arm reaches to (straight up) from its shoulder.
 */
const BREAK_LIFT = 0.45;
const BREAK_HIP = 0.6;
const BREAK_FIST = new THREE.Vector3(2.2, 7.2, 1.6);
const BREAK_ELBOW = new THREE.Vector3(1, -0.6, 0.5);
const BREAK_SKY = new THREE.Vector3(-8, 1.5, 0.5);
/** The point of the body a backspin turns about, in the figure's own frame (about the hips): where it lies when on its back. */
const SPIN_AT = new THREE.Vector3(0, 6, 0);
const spinning = { at: new THREE.Vector3(), q: new THREE.Quaternion(), up: new THREE.Vector3(0, 1, 0), roll: new THREE.Quaternion() };
/**
 * The dab: snapped into it and held a moment. The right arm flung straight up and out to the side, the left bent
 * across below the chin with its elbow raised, and the head turned down toward the crook of it. `up` is how far into it.
 */
const DAB = { over: 1.6, up: [[0, 0], [0.16, 1], [1.3, 1], [1.6, 0]] as Keys };
/**
 * The floss: on each beat both straight arms go to one side, one swung across the body and the other out to its own
 * side, and the hips thrust the other way over planted feet; then they change over to the other side. The arms cross
 * in front of the body for one swing (each arm once), then behind it for the next, and so on. `beat` is whole
 * swings (there and back) a second. An arm's way from out at its side (`side`) to across the front (`across`) comes
 * forward (`front`) before it reaches the body, so it never passes through it. All in the torso's frame.
 */
const FLOSS = { over: 4.5, beat: 1.3, side: 8.5, across: 2.6, front: 4.4, hips: 1.5, up: [[0, 0], [0.25, 1], [4.2, 1], [4.5, 0]] as Keys };
/**
 * Sat on the floor (the sit emote; see FigurePose.floor): the hips just off it, both legs straight out in front and
 * spread wide, toes up, the body leaning a little forward with a hand on each thigh. How high off the floor the hips
 * are, how far each leg is spread from straight ahead (radians), the lean, and where the left hand rests, in the
 * torso's frame (the right is its mirror).
 */
const FLOOR = { hips: 1.1, spread: 0.8, lean: 0.15 };
const FLOOR_HAND = new THREE.Vector3(3.2, 1.1, 1.7);
const EMOTE_OVER: Record<Emote, number> = { wave: WAVE.over, cheer: CHEER.over, bow: BOW.over, dab: DAB.over, floss: FLOSS.over, dance: DANCE.over, runningman: RUNNING.over, breakdance: BREAK.over, sit: 0 };
/**
 * A jump from one tile to another. The figure only makes the shapes of it; whoever jumps it carries it through
 * the air (see WorldRenderer.leapUnit). A crouch with the arms drawn back (`coil`), and at `spring` the legs
 * straighten and the feet leave the ground, the body tipping forward all the while (`lean`, and `wind` for the arms). Off it, the arms are thrown forward and up (`arms`, -1 back to 1 up),
 * the body is laid forward into the leap and comes upright (`pitch`), one knee is driven ahead of the other
 * (`split`), both are drawn up at the top (`tuck`) and the feet are put out ahead to land on (`reach`): all keyed
 * to how far through the air it is, 0 to 1, however long that takes. Then it comes down into a deep crouch, arms
 * out for balance (`sink`, in seconds from landing), and stands, `land` seconds after touching down.
 */
const JUMP = {
  spring: 0.16,
  land: 0.36,
  coil: [[0, 0], [0.11, 1], [0.16, 0]] as Keys,
  wind: [[0, 0], [0.1, -1], [0.16, 0.3]] as Keys,
  lean: [[0, 0], [0.16, 0.5]] as Keys,
  arms: [[0, 0.3], [0.3, 1], [0.65, 0.8], [1, 0.3]] as Keys,
  pitch: [[0, 0.5], [0.35, 0.12], [0.7, -0.12], [1, 0.2]] as Keys,
  split: [[0, 0], [0.22, 1], [0.6, 0.35], [1, 0]] as Keys,
  tuck: [[0, 0], [0.5, 1], [0.82, 0.5], [1, 0.12]] as Keys,
  reach: [[0.45, 0], [0.88, 1], [1, 0.6]] as Keys,
  sink: [[0, 0], [0.07, 1], [0.16, 0.85], [0.36, 0]] as Keys,
};
/** Where a bell rung in the hand sounds from, in the hand's frame: its mouth, hanging below the fist. */
const BELL_MOUTH = new THREE.Vector3(0, -2.2, 0);
/** Up along a flute played like a recorder, toward the mouth from its foot (down and out ahead of the chest). */
const RECORDER_UP = new THREE.Vector3(0, 0.74, -0.67).normalize();
/** How long a flute is, played like a recorder, from its foot to the lips. */
const RECORDER_LENGTH = 6.4;
/**
 * Work at a trade, not a fight: a smith's blow on the anvil (`hammer`), and a stir of a cauldron (`stir`). Neither
 * steps in. The hammer is raised high on the near side of the head, brought straight down to the anvil before the
 * figure as the body drops behind it (`hit`), bounces off it, and is lifted a little for the next. `up` is how high
 * the hammer is, 0 (on the anvil) to 1 (raised). A stir goes twice round the pot before the figure, in `over`
 * seconds (a long while, so a keeper asked to stir again and again does not straighten up between), the paddle
 * pointing down into it in both hands.
 */
const HAMMER = { hit: 0.4, over: 0.86, up: [[0, 0.25], [0.3, 1], [0.4, 0], [0.48, 0.18], [0.86, 0.25]] as Keys };
const STIR = { over: 30, turns: 25 };
/**
 * Bent over a chart with a magnifying glass (`peer`): the glass held out over the page in the right hand and drawn
 * slowly about it, `sweeps` loops in `over` seconds, the left hand on the edge of the counter, the head bent to follow
 * it.
 */
const PEER = { over: 30, sweeps: 6 };
/** How long each kind of action lasts. */
const ACT_OVER: Record<Act["kind"], number> = { strike: SWING.over, stab: THRUST.over, slices: SLICES.over, slam: SLAM.over, drop: SEAT_DROP.over, pound: POUND.over, channel: CHANNEL.over, spook: SPOOK.over, claw: CLAW.over, flurry: FLURRY.over, howl: HOWL.over, breathe: BREATHE.over, flare: FLARE.over, rake: RAKE.over, roar: ROAR.over, grasp: GRASP.over, wail: WAIL.over, hurl: HURL.over, engulf: ENGULF.over, spit: SPIT.over, fang: FANG.over, web: WEB.over, lash: TENTACLE_LASH.over, coil: TENTACLE_COIL.over, snap: KRAKEN_SNAP.over, dive: DIVE.into + DIVE.flare + DIVE.settle, pounce: POUNCE.over, heavy: SWEEP.over, twin: TWIN.over, cast: CAST.over, play: PLAY.over, fire: FIRE.ends, guard: GUARD.over, taunt: TAUNT.over, hit: FLINCH.over, hammer: HAMMER.over, stir: STIR.over, peer: PEER.over, jump: JUMP.spring + JUMP.land, ...EMOTE_OVER };
/** When each kind of blow lands. */
const ACT_HIT = { strike: SWING.hit, stab: THRUST.hit, slices: SLICES.hit, slam: SLAM.hit, pounce: POUNCE.hit, heavy: SWEEP.hit, twin: TWIN.hit };
/**
 * Seconds from a person's `strike(how)` to its blow landing, for one of the swings a person makes with a weapon ("light"
 * by the usual sword swing): to start it so that it lands at a given time (WorldRenderer.leapAt).
 */
export const swingLands = (how: "light" | "stab" | "heavy" | "slices" | "slam") => (how === "light" ? SWING.hit : ACT_HIT[how]);
/**
 * The weapons whose ordinary blow is not a cut, by weapon or by the icon in the hand: a dagger's is a leap and a
 * stab downward (see POUNCE), a rapier's a straight thrust at arm's length (see THRUST). An archer strikes with
 * the knife kept for it (see heldGear), as with a dagger; and bare hands jab straight out, a punch.
 */
const LIGHT: Record<string, "pounce" | "stab"> = { gutting_knives: "pounce", dirk: "pounce", ritual_dagger: "stab", rapier: "stab", shortbow: "pounce", crossbow: "pounce", pistol: "pounce", blunderbuss: "pounce", harpoon_gun: "pounce", bow: "pounce", none: "stab" };
/** The blows a knife kept out of sight is drawn for (see biped's sidearm). */
const DRAWN = new Set<Act["kind"]>(["strike", "stab", "pounce", "heavy", "twin", "slices", "slam"]);
/** Things cast with by being held up, not swung: lifted high beside the head, then presented to the mark in both hands, upright all the while. */
const FOCUS = new Set(["orb", "astrolabe", "bilge-chalice"]);

interface Rig {
  parts: Part[];
  /** Where effects attach on it (fx/anchors.ts); set by rigFor from the kind's entry in CREATURE_ANCHORS (the person's if none). */
  anchors?: AnchorSpec;
  animate(a: Anim): void;
  /**
   * How far down it stands from the pose its anchors are drawn for, in the figure's own units, now: a flier come down to
   * land (the anchors' core, head, spots and height follow it down). Absent: it stays where the anchors say.
   */
  dropped?: () => number;
  /** Never touches the ground (a ghost, a bat) or is all one wet thing (a slime): no mud on it. */
  clean?: boolean;
  /** A person's fists, right then left: where they hold things, and take hold of oars. */
  hands?: [THREE.Object3D, THREE.Object3D];
  /** A person's head: where a portrait looks (see Figure.head). */
  head?: THREE.Object3D;
  /** What the right hand carries on a hold of its own (an open book, a long gun): put down at the oars with the rest. */
  carried?: THREE.Object3D[];
  /** Draw and loose the bow carried, if one is (see Figure.loose). */
  loose?: () => number;
  /** Plays strikes and hits as timed animations of its own (see Act); a rig without is leant into them, as it always was. */
  acts?: boolean;
  /**
   * A beast that swipes with a forepaw (see CLAW): it plays that one blow as an animation of its own, though it is
   * leant into every other, as a rig without `acts` is.
   */
  claws?: boolean;
  /** A beast that howls (see HOWL, Figure.howl): it plays that as an animation of its own. */
  howls?: boolean;
  /** A beast on four legs that breathes something out (see BREATHE, Figure.strike "breathe"): it plays that as an animation of its own. */
  breathes?: boolean;
  /** A beast on four legs that lets what burns in it out all round (see FLARE, Figure.strike "flare"): it plays that as an animation of its own. */
  flares?: boolean;
  /** A flier that dives (see DIVE, Figure.dive): it plays that as an animation of its own. */
  dives?: boolean;
  /** A creature that plays being hit (see Anim.act "hit") as an animation of its own, and is leant into the rest. */
  hurts?: boolean;
  /** A ghost: it plays its grasp and its wail (see GRASP, WAIL) as animations of its own, and is leant into the rest. */
  spectral?: boolean;
  /** An ooze: it plays its engulf and its spit (see ENGULF, SPIT) as animations of its own, and is leant into the rest. */
  oozes?: boolean;
  /** A spider: it plays its fang strike and its silk throw (see FANG, WEB) as animations of its own, and is leant into the rest. */
  spins?: boolean;
  /** A great tentacle: it plays its slap and its grip (see TENTACLE_LASH, TENTACLE_COIL) as animations of its own. */
  tentacle?: boolean;
  /**
   * It is drawn far from the shape it stands in at rest (a great tentacle laid over a deck onto someone): its own
   * pieces throw its shadow, as they lie, in place of the one still shape at rest every other figure throws (castShape).
   */
  reshapes?: boolean;
  /**
   * It never falls as a ragdoll, but in a way of its own: lying, its own `animate` draws it, going by Anim.down (dead,
   * or only knocked flat) and Anim.fell. For what a ragdoll does not suit: a great tentacle is a chain of loose
   * segments it would throw about every way, and sinks where it is; a slime is one squat blob it would leave standing
   * as it stood in life, and melts. The number is how many seconds it takes to be down, as far as anyone watching can
   * tell (Figure.fall `onDown`): 0, at once.
   */
  ownFall?: number;
  /** How far it has gone over to holding what it holds (Anim.holding): 0 not at all, 1 reached right out to it. */
  holdReached?: () => number;
  /** A great sea beast with a beak: it plays its bite (see KRAKEN_SNAP) as an animation of its own, out to Anim.aim. */
  snaps?: boolean;
  /** Its ordinary strike, where what it carries does not cut (see LIGHT): a leaping stab, or a straight thrust. */
  light?: "pounce" | "stab";
  /** It carries an instrument, and plays it (see Figure.play). */
  plays?: boolean;
  /** It carries a gun or a crossbow, and fires it (see Figure.fire); `long` is one that takes both hands. */
  fires?: boolean;
  long?: boolean;
  /** A weapon in each hand: its heavy strike is both flipped over and jabbed downward, not a sweep. */
  twin?: boolean;
  /** The stages it goes through getting up (see GetUp), posed by `animate`; without, it eases straight up from how it lay. */
  getUp?: readonly GetUp[];
}

// ---------- people ----------

/** The joints every two-legged figure shares, and how they move. */
function biped(top: THREE.Group, parts: Part[], drawnElbow = ELBOW) {
  const part = (parent: THREE.Object3D, x: number, y: number, z: number) => {
    const p = new Part(parent, x, y, z);
    parts.push(p);
    return p;
  };
  // The proportions chosen (all 1 for a stock figure): longer legs lift the hips, broader shoulders set the arms out.
  const hipY = 5 * m.legs;
  // Longer or shorter arms: the elbow and the fist are that much further from the shoulder, and what is drawn on
  // the arm (in its own space, the elbow at `drawnElbow`) is stretched to fit. Everything that poses the arm goes by
  // `elbow` and `fist`, so it reaches as far as the arm does.
  const armK = m.armLen;
  const elbow = drawnElbow * armK;
  /** How long a thigh is, and a shin: this figure's own (the measures in force now are the next figure's later). */
  const shank = -KNEE * m.legs;
  const torso = part(top, 0, hipY, 0);
  const head = part(torso.joint, 0, 6 + (lowPoly ? headLift() : 0), 0);
  const shoulderX = lowPoly ? 4.05 * m.shoulders + 0.45 : 4.5;
  const armR = part(torso.joint, -shoulderX, 5.5, 0);
  const armL = part(torso.joint, shoulderX, 5.5, 0);
  // A leg is a thigh from the hip and a shin from the knee. It is drawn as one limb in the hip's space (see
  // `limb`), and whatever crosses the knee is cut in two there, so it can bend.
  const thighR = part(top, -1.7 * m.girth * m.hips, hipY, 0);
  const thighL = part(top, 1.7 * m.girth * m.hips, hipY, 0);
  const shinR = part(thighR.joint, 0, KNEE * m.legs, 0);
  const shinL = part(thighL.joint, 0, KNEE * m.legs, 0);
  // The feet stand on the ground below the shins, kept their own size however long the legs are.
  // The knee is -KNEE above the ground, so the sole is that far below it.
  const footR = part(shinR.joint, 0, KNEE * m.legs, 0);
  const footL = part(shinL.joint, 0, KNEE * m.legs, 0);
  const legGirth = m.girth * m.legGirth;
  for (const leg of [thighR, thighL, shinR, shinL]) leg.skin.scale.set(legGirth, m.legs, legGirth);
  // Wide hips carry fuller thighs; the shins stay as they are.
  for (const thigh of [thighR, thighL]) thigh.skin.scale.x = legGirth * (0.5 + 0.5 * m.hips);
  // An arm is an upper arm from the shoulder and a forearm from the elbow. It is still drawn as one limb in the
  // shoulder's space: the part shares what is drawn on it between the two, and cuts a sleeve at the elbow.
  const foreR = part(armR.joint, 0, elbow, 0);
  const foreL = part(armL.joint, 0, elbow, 0);
  armR.jointAt(drawnElbow, foreR);
  armL.jointAt(drawnElbow, foreL);
  const limbGirth = ((1 + m.girth) / 2) * m.armGirth;
  for (const arm of [armR, armL, foreR, foreL]) arm.skin.scale.set(limbGirth, armK, limbGirth);
  const legR = limb(thighR, shinR);
  const legL = limb(thighL, shinL);
  // What a weight swinging from the right hand can bump: all but that arm, which carries it.
  bodyParts = [torso, head, thighR, thighL, shinR, shinL, armL, foreL];
  // What each hand holds, in the middle of the fist, kept upright however the arm is bent.
  const fist = (lowPoly ? -5.25 : -5) * armK;
  const heldR = part(foreR.joint, 0, fist - elbow, 0);
  const heldL = part(foreL.joint, 0, fist - elbow, 0);
  /** How far forward each upper arm rests, how far its elbow is bent (forward is below zero), and how what it holds is tipped. */
  const rest = { armR: -0.15, armL: -0.05, bendR: FREE_BEND, bendL: FREE_BEND, twistL: 0, twistR: 0, tiltR: 0, tiltL: 0 };
  // A forearm turns about the upper arm before it bends, so it can be brought across the body (a shield arm).
  foreL.joint.rotation.order = foreR.joint.rotation.order = "YXZ";
  /** What the left arm carries across the front (a shield's strap, a bow's grip): each kept standing as the body does. */
  /** A shield on the left arm (see shield): what a guard is made with. */
  let shielded = false;
  const levels: THREE.Object3D[] = [];
  /** And what the right arm carries before the chest (an open book), kept standing the same way. */
  const levelsR: THREE.Object3D[] = [];
  const level = { arm: new THREE.Quaternion() };
  /**
   * Carry a shield: the left arm bent round in front of the body, and on its forearm a strap that keeps the
   * shield upright and facing the front however the arm is bent. Returns the part to draw the shield on, laid
   * out as it always was on a straight arm (its middle about half a unit out, three down and two forward).
   */
  const shield = (): Part => {
    shielded = true;
    rest.armL = SHIELD_ARM.arm;
    rest.bendL = SHIELD_ARM.bend;
    rest.twistL = SHIELD_ARM.twist;
    const on = part(foreL.joint, 0, -1.7, 0);
    levels.push(on.joint);
    return part(on.joint, -0.5, 2.6, -0.7);
  };
  /**
   * Carry something in the right hand before the chest (an open book): the forearm turned in across the front.
   * Returns a part at the fist that stands as the body does, +y up and +z to the front.
   */
  const before = (): Part => {
    rest.twistR = BEFORE_TWIST;
    const on = part(foreR.joint, 0, fist - elbow, 0);
    levelsR.push(on.joint);
    return on;
  };
  /**
   * Carry something in the left fist across the front of the body (a bow): the arm bent round before the
   * belly. Returns a part at the fist that stands as the body does, +y up and +z to the front.
   */
  const across = (): Part => {
    rest.armL = ACROSS_ARM.arm;
    rest.bendL = ACROSS_ARM.bend;
    rest.twistL = ACROSS_ARM.twist;
    const on = part(foreL.joint, 0, fist - elbow, 0);
    levels.push(on.joint);
    return on;
  };
  /**
   * Hold something up in the left fist (a lit torch): the arm forward and bent so the fist is at the shoulder,
   * out in front. Returns a part at the fist that stands as the body does, +y up and +z to the front.
   */
  const aloft = (): Part => {
    rest.armL = TORCH_ARM.arm;
    rest.bendL = TORCH_ARM.bend;
    rest.twistL = TORCH_ARM.twist;
    const on = part(foreL.joint, 0, fist - elbow, 0);
    levels.push(on.joint);
    return on;
  };
  // What the hands hold leans out from the body, far enough to clear the head (see heldLean).
  const lean = lowPoly ? heldLean(shoulderX) : 0;
  /** A strung bow in the left hand (see heldGear), and the shot being made with it: when it began, and whether the next strike starts another. */
  let strung: Strung | null = null;
  const shot = { at: -Infinity, asked: false };
  /** Begin a shot on the next frame, if a bow is carried. Returns the seconds until the arrow leaves the string (0 with no bow). */
  const loose = (): number => {
    if (!strung) return 0;
    shot.asked = true;
    return BOW_DRAW;
  };
  const string = (bow: Strung) => {
    strung = bow;
    stringTo(bow, 0, true);
  };
  /** Lay the string from each tip to the nock, drawn back `pull`, the arrow on it (or gone, once loosed). */
  const stringTo = (bow: Strung, pull: number, nocked: boolean) => {
    bow.halves.forEach((half, i) => {
      const dy = (i === 0 ? -1 : 1) * bow.tip.y;
      half.joint.rotation.z = Math.atan2(-pull, -dy);
      half.joint.scale.y = Math.hypot(pull, dy);
    });
    bow.arrow.joint.position.x = bow.tip.x - pull;
    bow.arrow.joint.visible = nocked;
  };
  const aim = { grip: new THREE.Vector3(), nock: new THREE.Vector3(), down: new THREE.Vector3(0.5, -1, -0.2), back: new THREE.Vector3(-0.7, 0.15, -0.7), m: new THREE.Matrix4() };
  /** Keep what the left arm carries across the front standing as the body does, however the arm is posed just now. */
  const settle = () => {
    if (levels.length > 0) {
      level.arm.copy(armL.joint.quaternion).multiply(foreL.joint.quaternion).invert();
      for (const joint of levels) joint.quaternion.copy(level.arm);
    }
    if (levelsR.length > 0) {
      level.arm.copy(armR.joint.quaternion).multiply(foreR.joint.quaternion).invert();
      for (const joint of levelsR) joint.quaternion.copy(level.arm);
    }
  };
  /**
   * Shooting a bow, `since` seconds into it: the archer turns side-on, pushes the bow out toward the mark (it
   * comes upright, its belly to the mark), the other hand takes the string and draws it back with the arrow,
   * and looses; then the hand stays back a moment as the bow comes down.
   */
  const shoot = (bow: Strung, since: number) => {
    const ease = (a: number, b: number) => {
      const t = Math.min(1, Math.max(0, (since - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    const up = ease(0, 0.1) * (1 - ease(0.5, SHOT.over));
    const loosed = since >= SHOT.loose;
    const draw = ease(0.05, SHOT.loose - 0.03);
    top.rotation.y = -SHOT.turn * up;
    head.joint.rotation.y = SHOT.turn * 0.85 * up;
    // The bow hand: out toward the mark, which lies to the left of a body turned side-on, at chest height.
    const [ux, uz] = [Math.sin(SHOT.turn), Math.cos(SHOT.turn)];
    const reachOut = -bow.tip.x;
    aim.grip.set(-0.5 + reachOut * ux, 5.2, 2.8 + reachOut * uz);
    reach(armL.joint, foreL.joint, -elbow, elbow - fist, aim.grip, aim.down, up);
    settle();
    bow.bow.joint.rotation.set(0, -(HALF_PI - SHOT.turn) * up, BOW_CANT + (-0.12 - BOW_CANT) * up);
    bow.bow.joint.position.z = BOW_OUT * (1 - up);
    stringTo(bow, loosed ? 0 : draw * SHOT.pull, !loosed);
    // The string hand: to the nock, back with it, and a little further as it lets go.
    torso.joint.updateWorldMatrix(true, true);
    aim.nock.set(bow.tip.x - (draw + (loosed ? 0.2 * ease(SHOT.loose, SHOT.loose + 0.1) : 0)) * SHOT.pull, 0, 0);
    aim.nock.applyMatrix4(aim.m.copy(torso.joint.matrixWorld).invert().multiply(bow.bow.joint.matrixWorld));
    reach(armR.joint, foreR.joint, -elbow, elbow - fist, aim.nock, aim.back, up);
  };
  /** An instrument played in the hands (see sling): where it is held at rest, how long it is, and the notes of its song. */
  let music: { kind: Instrument; joint: THREE.Object3D; home: { pos: THREE.Vector3; quat: THREE.Quaternion }; span: number; notes: ReturnType<typeof makeNotes>; from: THREE.Vector3; mouth: THREE.Vector3; axis: THREE.Vector3 } | null = null;
  const instrument = (kind: Instrument, held: Part, span: number, color: string) => {
    const notes = makeNotes(color, kind === "squeeze_box" ? 1.8 : 1);
    torso.joint.add(notes.group);
    music = { kind, joint: held.joint, home: { pos: held.joint.position.clone(), quat: held.joint.quaternion.clone() }, span, notes, from: new THREE.Vector3(), mouth: new THREE.Vector3(), axis: new THREE.Vector3(1, 0.14, 0).normalize() };
  };
  /** Motes of light off what the right hand holds (see makeMotes): where on it they rise from, in the hand's frame. */
  /**
   * A gun or a crossbow carried (see heldGear and GUNS): the joint it is held by (the right hand's hold for a
   * pistol, its own for a long gun, which is turned to aim), its muzzle and its fore-end in that frame, and the
   * smoke it makes. The smoke hangs in the figure's own frame, not the torso's, so it stays put as the body turns.
   */
  let gun: { long: boolean; frame: THREE.Object3D; muzzle: THREE.Vector3; ahead: THREE.Vector3; fore: THREE.Vector3; smoke: ReturnType<typeof makeSmoke> | null; at: THREE.Vector3; way: THREE.Vector3 } | null = null;
  const armed = (long: boolean, frame: THREE.Object3D, muzzle: Pt, smoke: number) => {
    const fumes = smoke > 0 ? makeSmoke(smoke) : null;
    if (fumes) top.parent?.add(fumes.group);
    gun = { long, frame, muzzle: new THREE.Vector3(...muzzle), ahead: new THREE.Vector3(muzzle[0], muzzle[1], muzzle[2] + 1), fore: new THREE.Vector3(0, -0.25, 3.8), smoke: fumes, at: new THREE.Vector3(), way: new THREE.Vector3() };
  };
  /**
   * Which way what the right hand holds cuts, in the hold's frame: +z, for a model turned edge-forward in the
   * hand (an axe, a hammer's face, a curved blade) and for anything drawn in place; +x, for one held as its
   * model is made, flat to the front (a straight sword). A sweep leads with it.
   */
  let cuts: "x" | "z" = "z";
  const cutsAlong = (axis: "x" | "z") => {
    cuts = axis;
  };
  /** The swooshes behind what the hands swing, made the first time a blow is struck: the hold, how far up it the weapon reaches, and where that is this frame. */
  let swung: { hold: THREE.Object3D; tipAt: THREE.Vector3; handAt: THREE.Vector3; tip: THREE.Vector3; hand: THREE.Vector3; swoosh: ReturnType<typeof makeSwoosh> }[] | null = null;
  const trails = (a: Anim) => {
    const striking = !!a.act && DRAWN.has(a.act.kind) && !a.lying && a.sitting === 0;
    if (!swung) {
      if (!striking || !top.parent) return;
      swung = [];
      for (const held of [heldR, heldL]) {
        // Only something long enough to swing: not a bare fist, nor a thing that hangs below it.
        const far = reachUp(held.joint);
        if (far < 2.5) continue;
        const swoosh = makeSwoosh();
        top.parent.add(swoosh.mesh);
        swung.push({ hold: held.joint, tipAt: new THREE.Vector3(0, far, 0), handAt: new THREE.Vector3(), tip: new THREE.Vector3(), hand: new THREE.Vector3(), swoosh });
      }
    }
    // Each blow leaves its own colour, kept as it fades after the blow is done.
    const tint = striking ? (SWOOSH_TINT[a.act!.kind] ?? { color: SWOOSH.color, bright: SWOOSH.bright }) : null;
    for (const s of swung) {
      if (tint) s.swoosh.tint(tint.color, tint.bright);
      if (a.lying || !top.parent) s.swoosh.hide();
      else s.swoosh.track(a.t, placeOf(s.hold, s.handAt, s.hand, top.parent), placeOf(s.hold, s.tipAt, s.tip, top.parent), striking);
    }
  };
  /** A focus in the right hand (see FOCUS): cast with by being held aloft. */
  let focus = false;
  const focuses = () => {
    focus = true;
  };
  /** A knife in the right fist, out of sight until a blow is struck with it (an archer's: see heldGear). */
  let sidearm: THREE.Object3D | null = null;
  const sidearms = (knife: THREE.Object3D) => {
    sidearm = knife;
    knife.visible = false;
  };
  /** A weapon in each hand (see carryLeft): the heavy strike is both together. */
  let paired = false;
  const pair = () => {
    paired = true;
  };
  /** An open book carried before the chest (see openBook): a cast is the other hand waved over it. */
  let reading: THREE.Object3D | null = null;
  const reads = (book: THREE.Object3D) => {
    reading = book;
    castPace = BOOK_CAST_PACE;
  };
  const chain = new THREE.Matrix4();
  /** Where `at`, a point in `frame` (any joint hung, however far down, from the torso), is in the torso's own frame (or `root`'s, further up). */
  const placeOf = (frame: THREE.Object3D, at: THREE.Vector3, out: THREE.Vector3, root: THREE.Object3D = torso.joint) => {
    chain.identity();
    for (let joint: THREE.Object3D | null = frame; joint && joint !== root; joint = joint.parent) {
      joint.updateMatrix();
      chain.premultiply(joint.matrix);
    }
    return out.copy(at).applyMatrix4(chain);
  };
  let glow: { motes: ReturnType<typeof makeMotes>; at: THREE.Vector3; frame: THREE.Object3D; from: THREE.Vector3 } | null = null;
  /** Motes rise from `at`, in the frame of `frame` (the right hand's hold unless given: any joint hung, however far down, from the torso). */
  const emits = (color: string, at: Pt, frame: THREE.Object3D = heldR.joint) => {
    const motes = makeMotes(color);
    torso.joint.add(motes.group);
    glow = { motes, at: new THREE.Vector3(...at), frame, from: new THREE.Vector3() };
  };
  const sweep = {
    dir: new THREE.Vector3(),
    grip: new THREE.Vector3(),
    /** Over an open book's left page, in the book's frame: where a hand is waved (see the cast). */
    over: new THREE.Vector3(1.6, 1.9, -0.6),
    poleR: new THREE.Vector3(-0.6, -0.8, -0.2),
    poleL: new THREE.Vector3(0.6, -0.8, -0.2),
    want: new THREE.Quaternion(),
    hold: new THREE.Quaternion(),
    euler: new THREE.Euler(),
    edge: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), HALF_PI),
    lead: new THREE.Vector3(),
    side: new THREE.Vector3(),
    m: new THREE.Matrix4(),
  };
  /**
   * A strike or a hit, laid over the pose just set: the weapon arm, the hand's hold, the body and the legs follow
   * the action's keys, easing in from however the figure stood and back out to it.
   */
  const blow = (act: Act, scale: number) => {
    const t = act.t;
    /**
     * Step in toward the mark, `by` of a STRIDE: the body goes forward, the left foot ahead of it and the right
     * trailing on a bent knee, the hips coming down as the legs part, so by the full stride it stands in a lunge.
     */
    const stride = (by: number) => {
      top.position.z += by * STRIDE * scale;
      const gait = Math.sin(Math.min(1, Math.max(0, by)) * HALF_PI);
      thighL.joint.rotation.x -= gait * 0.75;
      thighR.joint.rotation.x += gait * 0.75;
      shinR.joint.rotation.x += gait * 0.5;
      footL.joint.rotation.x += gait * 0.75;
      top.position.y -= shank * (1 - Math.cos(gait * 0.75)) * 1.6;
    };
    /** Bend at the knees by `c`: the thighs forward, the shins back under them, the feet flat, and the hips lowered by what the legs give up, so the feet stay on the ground. */
    const knees = (c: number) => {
      for (const thigh of [thighL, thighR]) thigh.joint.rotation.x -= c * 0.9;
      for (const shin of [shinL, shinR]) shin.joint.rotation.x += c * 1.8;
      for (const foot of [footL, footR]) foot.joint.rotation.x -= c * 0.9;
      top.position.y -= 2 * shank * (1 - Math.cos(c * 0.9));
    };
    /** Lean and turn, most of it at the waist and the rest through the whole body, so the feet stay planted. */
    const bow = (lean: number, twist: number) => {
      top.rotation.x += lean * 0.3;
      top.rotation.y += twist * 0.3;
      torso.joint.rotation.x += lean * 0.7;
      torso.joint.rotation.y += twist * 0.7;
    };
    if (act.kind === "hit") {
      const fling = along(FLINCH.fling, t);
      bow(along(FLINCH.lean, t), 0);
      // Rocked to one side or the other, turn about.
      top.rotation.z += along(FLINCH.sway, t) * (act.n % 2 ? 1 : -1);
      top.position.z += along(FLINCH.back, t);
      head.joint.rotation.x += along(FLINCH.head, t);
      armL.joint.rotation.x += 0.35 * fling;
      armR.joint.rotation.x += 0.35 * fling;
      armL.joint.rotation.z += 0.5 * fling;
      armR.joint.rotation.z -= 0.5 * fling;
      foreL.joint.rotation.x -= 0.45 * fling;
      foreR.joint.rotation.x -= 0.3 * fling;
      knees(along(FLINCH.crouch, t));
      return;
    }
    if (act.kind === "jump") {
      const air = act.air ?? 0.4;
      // How far through the air, held at 0 on the way up to the spring; and the seconds since coming down.
      const u = Math.min(1, Math.max(0, (t - JUMP.spring) / air));
      const down = t - JUMP.spring - air;
      const coil = along(JUMP.coil, t);
      const sink = along(JUMP.sink, down);
      // What the limbs were doing in the air goes out of them as the ground takes the weight.
      const k = Math.min(1, Math.max(0, down / 0.09));
      const aloft = t < JUMP.spring ? 0 : 1 - k * k * (3 - 2 * k);
      const tuck = along(JUMP.tuck, u) * aloft;
      const split = along(JUMP.split, u) * aloft;
      const ahead = along(JUMP.reach, u) * aloft;
      // Crouched to spring, and again to take the landing: the feet are on the ground for both.
      knees(0.62 * coil + 0.8 * sink);
      const pitch = t < JUMP.spring ? along(JUMP.lean, t) : along(JUMP.pitch, u) * aloft;
      bow(pitch + 0.5 * sink, 0);
      head.joint.rotation.x -= (pitch + 0.5 * sink) * 0.55;
      // In the air nothing holds the feet down: the left knee is driven up ahead and the right leg trails, both
      // are drawn up under the body over the top, and then the feet go out in front to meet the ground.
      thighL.joint.rotation.x -= 0.75 * split + 0.95 * tuck + 0.35 * ahead;
      shinL.joint.rotation.x += 0.9 * split + 1.5 * tuck - 0.55 * ahead * tuck;
      thighR.joint.rotation.x += 0.6 * split - 0.8 * tuck - 0.35 * ahead;
      shinR.joint.rotation.x += 0.35 * split + 1.3 * tuck - 0.5 * ahead * tuck;
      // Toes pointed while off the ground.
      const toes = 0.45 * aloft * Math.sin(Math.PI * Math.min(1, u * 1.15));
      footL.joint.rotation.x += toes;
      footR.joint.rotation.x += toes;
      // The arms: drawn back in the crouch, thrown forward and up with the spring, and brought down and out to
      // the sides for balance on landing. An arm with something carried across the front keeps mostly to its work,
      // and both keep to an instrument held in both hands (a lute, a flute, a squeeze box), so it goes up with them.
      const swing = t < JUMP.spring ? along(JUMP.wind, t) : along(JUMP.arms, u) * (1 - Math.min(1, Math.max(0, down / 0.22)));
      const lift = swing < 0 ? -0.9 * swing : -2.2 * swing;
      const wide = 0.55 * sink + 0.25 * Math.max(0, swing);
      const twoHanded = !!music && music.kind !== "bell";
      const left = twoHanded ? 0 : levels.length > 0 ? 0.25 : 1;
      const right = twoHanded ? 0 : levelsR.length > 0 ? 0.25 : 0.7;
      armL.joint.rotation.x += lift * left;
      armL.joint.rotation.z += wide * left;
      foreL.joint.rotation.x -= 0.5 * foreL.joint.rotation.x * Math.max(0, -swing) * left;
      // The weapon arm goes up less far, and what it holds stays pointing as it did, not swung over with the arm.
      armR.joint.rotation.x += lift * right;
      armR.joint.rotation.z -= wide * right;
      heldR.joint.rotation.x -= lift * right;
      if (levels.length === 0) heldL.joint.rotation.x -= lift * left;
      return;
    }
    if (act.kind === "channel") {
      const c = CHANNEL;
      const open = along(c.open, t);
      const lift = along(c.lift, t);
      const shiver = along(c.shiver, t) * Math.sin(t * 55) * 0.035;
      const jolt = along(c.jolt, t);
      // Leant back, the chest out to what it is drawing in; the head lifted with it.
      bow(-0.28 * lift + shiver, 0);
      head.joint.rotation.x -= 0.35 * lift;
      // Both arms swung out wide to the sides and a little up and forward, the elbows nearly straight, the hands open
      // to the front; trembling while it is held, and thrown a little wider as it is let go.
      const wide = 1.25 * open + 0.25 * jolt;
      armL.joint.rotation.z += wide + shiver;
      armR.joint.rotation.z -= wide + shiver;
      armL.joint.rotation.x -= 0.35 * open;
      armR.joint.rotation.x -= 0.35 * open;
      foreL.joint.rotation.x *= 1 - 0.85 * open;
      foreR.joint.rotation.x *= 1 - 0.85 * open;
      // Feet set apart and planted: a little down into the knees.
      knees(0.18 * open);
      top.position.y -= 0.25 * jolt;
      return;
    }
    if (act.kind === "spook") {
      const k = SPOOK;
      const tilt = along(k.tilt, t);
      const jerk = along(k.jerk, t);
      // Which jerk it is on: each held until the next, and the next comes a little early or late.
      const i = Math.floor(t * k.rate + 0.4 * twitch(Math.floor(t * k.rate), 9));
      const j = (salt: number) => twitch(i, salt) * jerk;
      // The head tipped over to one side (the same side each time for one figure, turn about between goes), and
      // snapping about on top of that.
      const side = act.n % 2 ? 1 : -1;
      head.joint.rotation.z += side * 0.6 * tilt + 0.28 * j(1);
      head.joint.rotation.y += 0.35 * j(2);
      head.joint.rotation.x += 0.15 * j(3) - 0.12 * tilt;
      // A shudder through the body, and the shoulders and arms flicking.
      bow(0.12 * j(4), 0.25 * j(5));
      top.rotation.z += 0.05 * j(6) - side * 0.04 * tilt;
      top.position.x += 0.12 * j(7);
      armL.joint.rotation.z += 0.18 + 0.3 * j(8);
      armR.joint.rotation.z -= 0.18 + 0.3 * j(9);
      armL.joint.rotation.x += 0.25 * j(10);
      armR.joint.rotation.x += 0.25 * j(11);
      foreL.joint.rotation.x -= 0.35 * Math.abs(j(12));
      foreR.joint.rotation.x -= 0.35 * Math.abs(j(13));
      knees(0.1 * tilt + 0.06 * Math.abs(j(14)));
      return;
    }
    if (act.kind === "pound") {
      const p = POUND;
      const lift = along(p.lift, t);
      const down = along(p.down, t);
      const jolt = along(p.jolt, t);
      const lean = along(p.lean, t);
      knees(along(p.crouch, t));
      // Drawn up tall as the fists go up: a little up on its toes.
      top.position.y += 0.5 * along(p.rise, t);
      bow(lean, 0);
      head.joint.rotation.x -= lean * 0.45;
      // Both arms together: straight up overhead, then driven down and forward to the ground before its feet, fists
      // close together; the forearms straight for the blow.
      const arm = -2.9 * lift - 1.05 * down;
      const close = 0.22 * (lift + down);
      armL.joint.rotation.x += arm;
      armR.joint.rotation.x += arm;
      armL.joint.rotation.z -= close;
      armR.joint.rotation.z += close;
      foreL.joint.rotation.x *= 1 - 0.8 * Math.max(lift, down);
      foreR.joint.rotation.x *= 1 - 0.8 * Math.max(lift, down);
      // The shock of it: the body thrown down a little, and the head jerked.
      top.position.y -= 0.35 * jolt;
      head.joint.rotation.x += 0.2 * jolt;
      return;
    }
    if (act.kind === "drop") {
      const d = SEAT_DROP;
      const seat = along(d.seat, t);
      const jolt = along(d.jolt, t);
      const arms = along(d.arms, t);
      // Crouched to spring and to get back up: the feet on the ground for both, then the legs go out ahead to sit.
      // The sit sets the hips' height itself, so what the knees take off them goes as far into it as it is.
      const hips = top.position.y;
      knees(0.75 * along(d.coil, t) + along(d.rise, t));
      top.position.y = hips + (top.position.y - hips) * (1 - seat);
      bow(along(d.lean, t), 0);
      head.joint.rotation.x -= along(d.lean, t) * 0.5;
      floorSit(seat);
      const air = (t - d.spring) / (d.hit - d.spring);
      if (air > 0 && air < 1) top.position.y += 4 * d.high * air * (1 - air);
      // Down on its backside: rocked back, the legs bounced up off the ground, the hips squashed into it.
      torso.joint.rotation.x -= 0.35 * jolt;
      head.joint.rotation.x += 0.3 * jolt;
      for (const thigh of [thighL, thighR]) thigh.joint.rotation.x -= 0.3 * jolt;
      top.position.y -= 0.4 * jolt;
      // The arms: swung back in the crouch, thrown up with the spring, and flung out wide as it lands.
      const lift = arms < 0 ? -0.9 * arms : -2.6 * arms;
      const wide = 0.3 * Math.max(0, arms) + 1.1 * jolt;
      armL.joint.rotation.x += lift;
      armR.joint.rotation.x += lift;
      armL.joint.rotation.z += wide;
      armR.joint.rotation.z -= wide;
      return;
    }
    const k = act.kind === "stab" ? THRUST : act.kind === "pounce" ? POUNCE : act.kind === "twin" ? TWIN : act.kind === "slices" ? SLICES : act.kind === "slam" ? SLAM : SWING;
    // Eased in over the first moments and back out over the last, so it starts and ends wherever the figure was.
    const over = act.kind === "heavy" ? SWEEP.over : act.kind === "cast" ? CAST.over : act.kind === "play" ? PLAY.over : act.kind === "guard" ? GUARD.over : act.kind === "taunt" ? TAUNT.over : act.kind === "hammer" || act.kind === "stir" || act.kind === "peer" ? ACT_OVER[act.kind] : k.over;
    const fade = Math.min(1, Math.max(0, (over - t) / 0.18));
    const w = Math.min(1, t / 0.05) * fade * fade * (3 - 2 * fade);
    /**
     * Carry what the right hand holds to `sweep.grip`, lying along `sweep.dir` (both in the torso's frame), `w` of
     * the way from however it was held: the arm bends to reach, and the hold turns to keep the line.
     */
    if (act.kind === "fire") {
      if (!gun) return;
      const f = gun.long ? FIRE.long : FIRE.hand;
      const ease = (from: number, till: number) => {
        const k = Math.min(1, Math.max(0, (t - from) / (till - from)));
        return k * k * (3 - 2 * k);
      };
      // Brought up to the aim and let down again; and from the shot, a kick that dies away.
      const up = ease(0, f.aim) * (1 - ease(f.down, f.over));
      const kick = t >= f.shot ? Math.exp(-(t - f.shot) * 9) : 0;
      if (!gun.long) {
        // A pistol: straight out from the shoulder, level; the shot throws the hand back and up, the muzzle with it.
        bow((0.08 - 0.22 * kick) * up, 0);
        sweep.grip.set(armR.joint.position.x * 0.75, 6.2 + 0.7 * kick, 4.6 - 1.0 * kick);
        reach(armR.joint, foreR.joint, -elbow, elbow - fist, sweep.grip, sweep.poleR, up);
        sweep.want.setFromEuler(sweep.euler.set(-0.6 * kick, 0, 0));
        sweep.hold.copy(armR.joint.quaternion).multiply(foreR.joint.quaternion).invert().multiply(sweep.want);
        heldR.joint.quaternion.slerp(sweep.hold, up);
        if (levels.length === 0) armL.joint.rotation.x += 0.4 * up;
        return;
      }
      // A long gun: the body turns side-on behind it and the head stays on the mark. The gun is levelled at the
      // chest and held out from the body in both hands (the other goes with it: see `steady`), not brought up to
      // the cheek: a head this size, and any helmet on it, hangs out over the shoulders, and a gun at the
      // shoulder would be inside it. The shot rocks the shooter back and jumps the muzzle.
      top.rotation.y -= FIRE.turn * up;
      head.joint.rotation.y += FIRE.turn * 0.85 * up;
      head.joint.rotation.x += 0.12 * up;
      bow((0.12 - 0.3 * kick) * up, 0);
      knees(0.15 * up);
      const [ux, uz] = [Math.sin(FIRE.turn), Math.cos(FIRE.turn)];
      const fwd = GUN_AIM.along - 0.7 * kick;
      sweep.grip.set(ux * fwd - uz * GUN_AIM.out, GUN_AIM.high + 0.15 * kick, uz * fwd + ux * GUN_AIM.out);
      reach(armR.joint, foreR.joint, -elbow, elbow - fist, sweep.grip, sweep.poleR, up);
      gun.frame.rotation.set(GUN_PORT.pitch + (-0.3 * kick - GUN_PORT.pitch) * up, GUN_PORT.yaw + (FIRE.turn - GUN_PORT.yaw) * up, 0);
      return;
    }
    if (act.kind === "play") {
      if (!music) return;
      // In time: about three strums (or breaths) a second, the body rocking at half that.
      const beat = t * 20;
      bow(0.04 * Math.sin(beat) * w, 0);
      top.rotation.z += 0.045 * Math.sin(beat * 0.5) * w;
      knees(0.07 * (0.5 + 0.5 * Math.sin(beat)) * w);
      if (music.kind === "bell") {
        // Rung: lifted high and out beside the head, and swung from the wrist to and fro on the beat, hanging
        // below the fist however the arm is turned; the head tips to it and the free arm comes out for balance.
        const rock = Math.sin(beat);
        sweep.grip.set(armR.joint.position.x * 0.8, 8.4 + 0.25 * Math.abs(rock), 3.8);
        reach(armR.joint, foreR.joint, -elbow, elbow - fist, sweep.grip, sweep.poleR, w);
        sweep.want.setFromEuler(sweep.euler.set(0, 0, 0.6 * rock));
        sweep.hold.copy(armR.joint.quaternion).multiply(foreR.joint.quaternion).invert().multiply(sweep.want);
        heldR.joint.quaternion.slerp(sweep.hold, w);
        head.joint.rotation.z += 0.1 * Math.sin(beat * 0.5 + 0.6) * w;
        if (levels.length === 0) armL.joint.rotation.z += 0.3 * w;
        placeOf(heldR.joint, BELL_MOUTH, music.from);
      } else if (music.kind === "lute") {
        // The strumming hand goes down and up across the strings, the wrist loose; the head nods and tilts along.
        armR.joint.rotation.x += 0.17 * Math.sin(beat) * w;
        foreR.joint.rotation.x += (-0.3 + 0.12 * Math.sin(beat)) * w;
        armL.joint.rotation.x += 0.03 * Math.sin(beat * 0.5 + 1) * w;
        head.joint.rotation.z += 0.12 * Math.sin(beat * 0.5 + 0.6) * w;
        head.joint.rotation.x += 0.06 * Math.sin(beat) * w;
        music.from.copy(music.home.pos);
        music.from.y += 1.6;
      } else if (music.kind === "squeeze_box") {
        // Squeezed shut and drawn open on the beat, an end board in each hand, about its middle; the head sways along.
        const open = 1 + 0.16 * Math.sin(beat * 0.5) * w;
        music.axis.set(0, 1, 0).applyQuaternion(music.home.quat);
        music.from.copy(music.home.pos).addScaledVector(music.axis, music.span / 2);
        music.joint.position.copy(music.from).addScaledVector(music.axis, (-music.span / 2) * open);
        music.joint.scale.y = open;
        reach(armR.joint, foreR.joint, -elbow, elbow - fist, music.joint.position, sweep.poleR, w);
        sweep.grip.copy(music.from).addScaledVector(music.axis, (music.span / 2) * open);
        reach(armL.joint, foreL.joint, -elbow, elbow - fist, sweep.grip, sweep.poleL, w);
        head.joint.rotation.z += 0.12 * Math.sin(beat * 0.5 + 0.6) * w;
        music.from.y += 2;
        // And a jig to it: a foot kicked out ahead on every squeeze and every draw, the right then the left, the
        // knee bent as it comes up and straight at the top of the kick, the body leaning back a little into each.
        const step = Math.sin(beat * 0.5);
        for (const [thigh, shin, foot, kick] of [[thighR, shinR, footR, Math.max(0, step)], [thighL, shinL, footL, Math.max(0, -step)]] as const) {
          thigh.joint.rotation.x -= 0.8 * kick * w;
          shin.joint.rotation.x += 1.6 * kick * (1 - kick) * w;
          foot.joint.rotation.x += 0.35 * kick * w;
        }
        bow(-0.08 * Math.abs(step) * w, 0);
      } else {
        // Played like a recorder, blown at its end: the mouthpiece at the lips and the flute angled down and out
        // before the chest, so the face shows above it; the left hand high on it and the right lower down, the
        // fingers working, the head bowed a little over it.
        const big = head.joint.scale.x;
        music.mouth.set(0, head.joint.position.y + 1.45 * big - 0.75, 2.95 * big + 0.35);
        // Up the flute toward the mouth: from its foot, down and out ahead of the chest. Drawn out hand to hand
        // across the body, it is drawn in to a recorder's length to be played.
        music.axis.copy(RECORDER_UP);
        const reach0 = music.span + 0.6;
        const len = Math.min(reach0, RECORDER_LENGTH);
        music.joint.scale.y = 1 + (len / reach0 - 1) * w;
        layAlong(laid, music.from.copy(music.mouth).addScaledVector(music.axis, -len), music.axis);
        music.joint.position.lerp(laid.position, w);
        music.joint.quaternion.slerp(laid.quaternion, w);
        sweep.grip.copy(music.mouth).addScaledVector(music.axis, -len * 0.4);
        sweep.grip.y += 0.06 * Math.sin(beat * 2);
        reach(armL.joint, foreL.joint, -elbow, elbow - fist, sweep.grip, sweep.poleL, w);
        sweep.grip.copy(music.mouth).addScaledVector(music.axis, -len * 0.78);
        sweep.grip.y += 0.06 * Math.sin(beat * 2 + 2);
        reach(armR.joint, foreR.joint, -elbow, elbow - fist, sweep.grip, sweep.poleR, w);
        head.joint.rotation.x += 0.12 * w;
        music.from.copy(music.mouth);
        music.from.y += 0.3;
      }
      music.notes.show(t, music.from);
      return;
    }
    /** The right hand to `sweep.grip`, what it holds turned as `sweep.want` says (in the torso's frame): `by` of the way, the action's own easing unless given. */
    const carry = (by = w) => {
      reach(armR.joint, foreR.joint, -elbow, elbow - fist, sweep.grip, sweep.poleR, by);
      sweep.hold.copy(armR.joint.quaternion).multiply(foreR.joint.quaternion).invert().multiply(sweep.want);
      heldR.joint.quaternion.slerp(sweep.hold, by);
    };
    /** What the right hand holds, lying along `sweep.dir` by the shortest turn from upright; `edged`, a quarter turn round its own length besides. */
    const wield = (by = w, edged = true) => {
      sweep.want.setFromUnitVectors(scratch.up, sweep.dir);
      if (edged) sweep.want.multiply(sweep.edge);
      carry(by);
    };
    if (act.kind === "hammer") {
      // At the anvil: the hammer goes up beside the head and comes straight down on the work before the figure,
      // the body bowing and the knees giving behind the blow; the other hand holds the work steady with the tongs.
      const up = along(HAMMER.up, t);
      const side = armR.joint.position.x;
      // The anvil stands low, at the knuckles: the blow comes down to it with a bend at the waist and knees.
      bow((0.16 - 0.24 * up) * w, 0.12 * up * w);
      knees((0.12 * (1 - up)) * w);
      head.joint.rotation.x += 0.26 * w;
      // At the bottom of the blow the hammer's face stops on the work on her anvil, whose face is 0.44 above the
      // floor (measured in the smithy, against the anvil itself); raised, it is up over her head.
      sweep.grip.set(side * 0.7, 6.8 + 3.8 * up, 3.6 - 2.4 * up);
      // The handle stays in the plane of the swing (straight ahead and up), and the hammer's face (the head's +z)
      // always leads, at right angles to the handle on the side it is swinging toward: raised, the face is to the
      // sky; at the blow the handle is level and the face comes straight down on the anvil. Never rolled sideways.
      sweep.dir.set(0, -0.12 + 0.95 * up, 1 - 1.8 * up).normalize();
      sweep.lead.set(0, -sweep.dir.z, sweep.dir.y);
      sweep.side.crossVectors(sweep.dir, sweep.lead);
      sweep.m.makeBasis(sweep.side, sweep.dir, sweep.lead);
      sweep.want.setFromRotationMatrix(sweep.m);
      carry();
      if (levels.length === 0) reach(armL.joint, foreL.joint, -elbow, elbow - fist, sweep.grip.set(-side * 0.5, 4.3, 3.6), sweep.poleL, w);
      return;
    }
    if (act.kind === "stir") {
      // Over the cauldron: both hands on the paddle, its blade down in the pot, going round and round; the body
      // sways with it and the head is bent to the brew.
      const a = (t / STIR.over) * STIR.turns * Math.PI * 2;
      const side = armR.joint.position.x;
      // The paddle is angled out ahead into the pot, not straight down, so its shaft shows between the figure and
      // the brew under a wide hat.
      bow(0.32 * w, 0.12 * Math.sin(a) * w);
      knees(0.1 * w);
      head.joint.rotation.x += 0.3 * w;
      sweep.grip.set(side * 0.2 + 1.3 * Math.cos(a), 5.2, 3.9 + 0.9 * Math.sin(a));
      sweep.dir.set(-0.2 * Math.cos(a), -0.68, 0.72 - 0.12 * Math.sin(a)).normalize();
      wield(w, false);
      if (levels.length === 0) reach(armL.joint, foreL.joint, -elbow, elbow - fist, sweep.grip.addScaledVector(sweep.dir, -2.6), sweep.poleL, w);
      return;
    }
    if (act.kind === "peer") {
      // Over the chart on her counter: nearly upright (a counter stands high to a figure this size), the glass held
      // out ahead in the right hand and flat over the page a hand's breadth above it, drawn slowly round in loops;
      // the left hand rests on the counter's edge and the head follows the glass.
      const a = (t / PEER.over) * PEER.sweeps * Math.PI * 2;
      const side = armR.joint.position.x;
      bow(0.1 * w, 0.04 * Math.sin(a) * w);
      head.joint.rotation.x += 0.3 * w;
      head.joint.rotation.y += 0.14 * Math.sin(a) * w;
      sweep.grip.set(side * 0.3 + 0.9 * Math.sin(a), 5.0 + 0.2 * Math.sin(2 * a), 3.6 + 0.5 * Math.cos(a));
      sweep.dir.set(0, 0.05, 1).normalize();
      wield(w, true);
      if (levels.length === 0) reach(armL.joint, foreL.joint, -elbow, elbow - fist, sweep.grip.set(-side * 0.6, 5.0, 4.6), sweep.poleL, w);
      return;
    }
    if (act.kind === "wave") {
      // The free hand (the left) up beside the head, the elbow out and down, rocked from side to side.
      const up = along(WAVE.up, t);
      const rock = Math.sin(t * 11) * up;
      sweep.grip.copy(armL.joint.position).add(sweep.side.set(2.4 + 0.9 * rock, 4.6, 0.9));
      sweep.lead.set(1, -0.7, 0.1);
      reach(armL.joint, foreL.joint, -elbow, elbow - fist, sweep.grip, sweep.lead, up);
      head.joint.rotation.y -= 0.12 * up;
      top.rotation.z -= 0.05 * up;
      return;
    }
    if (act.kind === "cheer") {
      // Both fists flung up in a V, clear of the head, shaken, and a hop or two on bent knees.
      const up = along(CHEER.up, t);
      const hop = Math.max(0, Math.sin((t - 0.2) * 9)) * up;
      const shake = 0.5 * Math.sin(t * 14) * up;
      sweep.lead.set(1, 0, -0.4);
      sweep.grip.copy(armL.joint.position).add(sweep.side.set(4.2, 8 + shake, 1.2));
      reach(armL.joint, foreL.joint, -elbow, elbow - fist, sweep.grip, sweep.lead, up);
      sweep.lead.set(-1, 0, -0.4);
      sweep.grip.copy(armR.joint.position).add(sweep.side.set(-4.2, 8 - shake, 1.2));
      reach(armR.joint, foreR.joint, -elbow, elbow - fist, sweep.grip, sweep.lead, up);
      // Whatever each hand holds stands straight up beside the head, as it would in the torso at rest, not swung
      // over with the arm into the face: the hold undoes the arm's turn.
      for (const [arm, fore, held] of [[armL, foreL, heldL], [armR, foreR, heldR]] as const) {
        sweep.hold.copy(arm.joint.quaternion).multiply(fore.joint.quaternion).invert();
        held.joint.quaternion.slerp(sweep.hold, up);
      }
      head.joint.rotation.x -= 0.25 * up;
      knees(0.18 * up * (1 - hop));
      top.position.y += 0.9 * hop;
      return;
    }
    if (act.kind === "dab") {
      const up = along(DAB.up, t);
      bow(0.18 * up, 0.25 * up);
      // The right arm straight up and out, reaching well past where it can go so it is held straight.
      sweep.grip.copy(armR.joint.position).add(sweep.side.set(-8, 6, 2.5));
      sweep.lead.set(0, -1, -0.3);
      reach(armR.joint, foreR.joint, -elbow, elbow - fist, sweep.grip, sweep.lead, up);
      // The left fist across before the chin to the far side, below the brim (the head is too big for an arm across
      // the face), the elbow up and out.
      sweep.grip.set(-2.6, 5.4, 4);
      sweep.lead.set(1, 0.7, 0);
      reach(armL.joint, foreL.joint, -elbow, elbow - fist, sweep.grip, sweep.lead, up);
      // The head tipped a little down and turned toward the crook of the left arm, not into it.
      head.joint.rotation.x += 0.15 * up;
      head.joint.rotation.y += 0.35 * up;
      head.joint.rotation.z -= 0.12 * up;
      // What the flung hand holds points straight on out along the arm's line, past the fist (the line from the
      // shoulder to where the arm reaches); what the other holds stays upright.
      sweep.dir.set(-8, 6, 2.5).normalize();
      sweep.want.setFromUnitVectors(scratch.up, sweep.dir);
      sweep.hold.copy(armR.joint.quaternion).multiply(foreR.joint.quaternion).invert().multiply(sweep.want);
      heldR.joint.quaternion.slerp(sweep.hold, up);
      sweep.hold.copy(armL.joint.quaternion).multiply(foreL.joint.quaternion).invert();
      heldL.joint.quaternion.slerp(sweep.hold, up);
      return;
    }
    if (act.kind === "bow") {
      // The right hand to the chest, the left swept back, and a bend at the waist with the head down.
      const down = along(BOW.down, t);
      bow(0.5 * down, 0);
      head.joint.rotation.x += 0.25 * down;
      sweep.grip.set(0.4, 6.4, 3.1);
      sweep.lead.set(-1, -0.6, 0);
      reach(armR.joint, foreR.joint, -elbow, elbow - fist, sweep.grip, sweep.lead, down);
      armL.joint.rotation.x += 0.6 * down;
      armL.joint.rotation.z += 0.2 * down;
      return;
    }
    if (act.kind === "breakdance") {
      // Laid back onto the floor as the lying pose is (the front up, the head toward -z), and spun about the middle
      // of the body round the upright: the spin is turned first, about the world's up, over the lie.
      const down = along(BREAK.down, t);
      const tuck = along(BREAK.tuck, t);
      const side = along(BREAK.side, t);
      const k = Math.min(1, Math.max(0, (t - BREAK.spin[0]) / (BREAK.spin[1] - BREAK.spin[0])));
      // On the side the head end is raised off the floor, propped up on the elbow.
      top.rotation.x -= HALF_PI * down - BREAK_LIFT * side;
      top.quaternion.premultiply(spinning.q.setFromAxisAngle(spinning.up, k * BREAK.turns * Math.PI * 2));
      // Rolled a quarter turn about its own length onto the left side (the left, +x, to the floor).
      top.quaternion.multiply(spinning.roll.setFromAxisAngle(spinning.up, HALF_PI * side));
      // Kept where it spins: the middle of the body comes down from where it stands to just off the floor.
      spinning.at.copy(SPIN_AT).applyQuaternion(top.quaternion);
      top.position.set(-spinning.at.x, SPIN_AT.y - (3.4 - BREAK_HIP * side) * down - spinning.at.y, -spinning.at.z);
      // Tucked: the knees drawn right up to the chest, the shins folded under, the arms wrapped round the knees and
      // the head tipped forward.
      for (const thigh of [thighL, thighR]) thigh.joint.rotation.x -= 2.1 * tuck;
      for (const shin of [shinL, shinR]) shin.joint.rotation.x += 2.3 * tuck;
      armL.joint.rotation.x -= 1.1 * tuck;
      armR.joint.rotation.x -= 1.1 * tuck;
      armL.joint.rotation.z -= 0.25 * tuck;
      armR.joint.rotation.z += 0.25 * tuck;
      foreL.joint.rotation.x -= 1.3 * tuck;
      foreR.joint.rotation.x -= 1.3 * tuck;
      head.joint.rotation.x += 0.45 * tuck;
      if (side > 0) {
        // The last pose. The legs out long and a little bent, the top (right) knee drawn forward over the other.
        thighL.joint.rotation.x -= 0.2 * side;
        shinL.joint.rotation.x += 0.3 * side;
        thighR.joint.rotation.x -= 0.75 * side;
        shinR.joint.rotation.x += 0.9 * side;
        // The left elbow on the floor below the shoulder, the fist up under the cheek; the head laid on it.
        sweep.grip.copy(BREAK_FIST);
        reach(armL.joint, foreL.joint, -elbow, elbow - fist, sweep.grip, sweep.lead.copy(BREAK_ELBOW), side);
        head.joint.rotation.z -= 0.3 * side;
        // The right arm flung straight up to the sky (the torso's -x, now that it lies on its left side), and what
        // it holds pointed on out along it.
        sweep.grip.copy(armR.joint.position).add(BREAK_SKY);
        reach(armR.joint, foreR.joint, -elbow, elbow - fist, sweep.grip, sweep.lead.set(0, 0, -1), side);
        sweep.dir.copy(BREAK_SKY).normalize();
        sweep.want.setFromUnitVectors(scratch.up, sweep.dir);
        sweep.hold.copy(armR.joint.quaternion).multiply(foreR.joint.quaternion).invert().multiply(sweep.want);
        heldR.joint.quaternion.slerp(sweep.hold, side);
        sweep.hold.copy(armL.joint.quaternion).multiply(foreL.joint.quaternion).invert();
        heldL.joint.quaternion.slerp(sweep.hold, side);
      }
      return;
    }
    if (act.kind === "runningman") {
      const up = along(RUNNING.up, t);
      const step = t * RUNNING.beat;
      const legs = [
        { thigh: thighL, shin: shinL, foot: footL, u: step % 1 },
        { thigh: thighR, shin: shinR, foot: footR, u: (step + 0.5) % 1 },
      ];
      // How far each foot reaches below the hips; the hips come down to whichever is planted (the longer), so a foot
      // stays on the floor however the legs are split.
      let reachDown = 0;
      let push = 0;
      for (const leg of legs) {
        const a = along(RUNNING.thigh, leg.u) * up;
        const b = along(RUNNING.shin, leg.u) * up;
        leg.thigh.joint.rotation.x += a;
        leg.shin.joint.rotation.x += b;
        // The foot kept flat to the floor.
        leg.foot.joint.rotation.x -= a + b;
        reachDown = Math.max(reachDown, shank * (Math.cos(a) + Math.cos(a + b)));
        push = Math.max(push, along(RUNNING.push, leg.u));
      }
      top.position.y -= (2 * shank - reachDown);
      bow(-0.06 * up, 0);
      // Both arms driven down together as each knee comes up, elbows bent and fists ahead, then brought back up.
      push *= up;
      for (const [arm, fore] of [[armL, foreL], [armR, foreR]] as const) {
        arm.joint.rotation.x -= (1.0 - 0.75 * push) * up;
        fore.joint.rotation.x -= (1.5 - 0.6 * push) * up;
      }
      // Whatever is held stays upright, not swung round with the pumping arms.
      for (const [arm, fore, held] of [[armL, foreL, heldL], [armR, foreR, heldR]] as const) {
        sweep.hold.copy(arm.joint.quaternion).multiply(fore.joint.quaternion).invert();
        held.joint.quaternion.slerp(sweep.hold, up);
      }
      return;
    }
    if (act.kind === "floss") {
      const up = along(FLOSS.up, t);
      // Which side the arms are on, -1 (the right) to 1 (the left), snapped to each end rather than swung evenly.
      const ph = t * FLOSS.beat * Math.PI * 2;
      const wave = Math.sin(ph);
      const to = Math.sign(wave) * Math.abs(wave) ** 0.55;
      // Each arm: `u` 0 out at its own side, 1 across the body to the other side. The right arm crosses when the
      // arms go left (at a quarter of each swing), the left arm when they go right (at three quarters). Each arm's
      // crossings take turns in front of the body and behind it, so the arms go round the front once (right, then
      // left) and then round the back. Which way an arm crosses changes only while it is out at its own side.
      for (const [arm, fore, own, u, from] of [[armR, foreR, -1, (1 + to) / 2, -HALF_PI], [armL, foreL, 1, (1 - to) / 2, HALF_PI]] as const) {
        const n = Math.floor((ph - from) / (Math.PI * 2));
        const way = n > 0 && n % 2 === 1 ? -1 : 1;
        const across = Math.min(1, Math.max(0, u / 0.4));
        sweep.grip.set(own * (FLOSS.side - (FLOSS.side + FLOSS.across) * u), -0.6 - 0.6 * u, -0.6 * way + way * (FLOSS.front + 0.6) * across * across * (3 - 2 * across));
        reach(arm.joint, fore.joint, -elbow, elbow - fist, sweep.grip, own < 0 ? sweep.poleR : sweep.poleL, up);
      }
      // The hips thrust out the other way on each beat over feet that stay where they are: the legs slant to carry
      // the hips across (and the hips sink by what that costs), the feet stay flat, and the body leans back from
      // the waist so the shoulders stay over the feet. The bend is in the middle; nothing slides.
      const dx = -FLOSS.hips * to * up;
      const slant = Math.asin(Math.max(-1, Math.min(1, dx / (2 * shank))));
      top.position.x += dx;
      top.position.y -= 2 * shank * (1 - Math.cos(slant));
      for (const thigh of [thighL, thighR]) thigh.joint.rotation.z -= slant;
      for (const foot of [footL, footR]) foot.joint.rotation.z += slant;
      torso.joint.rotation.z += (1.3 * dx) / 6;
      head.joint.rotation.z -= (0.5 * dx) / 6;
      for (const [arm, fore, held] of [[armL, foreL, heldL], [armR, foreR, heldR]] as const) {
        sweep.hold.copy(arm.joint.quaternion).multiply(fore.joint.quaternion).invert();
        held.joint.quaternion.slerp(sweep.hold, up);
      }
      return;
    }
    if (act.kind === "dance") {
      // A jig: hopping from foot to foot, each knee lifted in turn, the arms pumping and the body swaying with it.
      const up = along(DANCE.up, t);
      const ph = t * DANCE.beat * Math.PI * 2;
      const side = Math.sin(ph);
      const hop = Math.abs(Math.sin(ph)) * up;
      thighL.joint.rotation.x -= Math.max(0, side) * 1.1 * up;
      shinL.joint.rotation.x += Math.max(0, side) * 1.5 * up;
      thighR.joint.rotation.x -= Math.max(0, -side) * 1.1 * up;
      shinR.joint.rotation.x += Math.max(0, -side) * 1.5 * up;
      top.position.y += 0.7 * hop;
      top.rotation.z += 0.12 * side * up;
      top.rotation.y += 0.25 * Math.sin(ph / 2) * up;
      head.joint.rotation.z -= 0.1 * side * up;
      armL.joint.rotation.z += (1.1 + 0.6 * side) * up;
      armR.joint.rotation.z -= (1.1 - 0.6 * side) * up;
      foreL.joint.rotation.x -= 0.6 * up;
      foreR.joint.rotation.x -= 0.6 * up;
      return;
    }
    if (act.kind === "taunt") {
      // Drawn back for breath, then thrown forward: the chest out, the arms flung wide and up, the head back, the
      // knees planted; held with a shake of the fists, and let go.
      const open = along(TAUNT.spread, t);
      bow(along(TAUNT.lean, t), 0);
      knees(along(TAUNT.crouch, t));
      head.joint.rotation.x += along(TAUNT.head, t);
      const shake = t > TAUNT.roar && t < 0.85 ? Math.sin(t * 42) * 0.08 * open : 0;
      armL.joint.rotation.z += 1.15 * open + shake;
      armR.joint.rotation.z -= 1.15 * open + shake;
      armL.joint.rotation.x -= 0.55 * open;
      armR.joint.rotation.x -= 0.55 * open;
      return;
    }
    if (act.kind === "guard") {
      // Braced: the knees bent, the weight forward, the head down behind the guard; held, then let go.
      const up = along(GUARD.up, t);
      knees(0.32 * up);
      head.joint.rotation.x += 0.14 * up;
      if (shielded) {
        // The shield side leads, and the shield comes up and round before the chest and chin.
        bow(0.16 * up, -0.35 * up);
        head.joint.rotation.y += 0.3 * up;
        sweep.grip.set(1.2, 6.5, 4.2);
        reach(armL.joint, foreL.joint, -elbow, elbow - fist, sweep.grip, sweep.poleL, up);
        return;
      }
      bow(0.16 * up, 0.15 * up);
      // No shield: what the right hand holds is laid across the front like a bar, below the chin and tipped
      // forward (clear of the head, however long it is), and the other forearm comes up behind it.
      if (levelsR.length === 0) {
        sweep.grip.set(-1.8, 5.8, 3.6);
        sweep.dir.set(0.8, 0.45, 0.4).normalize();
        wield(up, false);
      }
      if (levels.length === 0) reach(armL.joint, foreL.joint, -elbow, elbow - fist, sweep.grip.set(2.0, 6.3, 3.7), sweep.poleL, up);
      return;
    }
    if (act.kind === "cast" && reading && levels.length === 0) {
      // From an open book: the free hand is waved round over the pages, the head bent to them, and then comes
      // forward to point at the mark as the spell leaves. The book stays where it is held.
      const p = along(CAST.point, t);
      bow((0.12 + 0.1 * p) * w, 0.3 * p * w);
      head.joint.rotation.x += 0.18 * (1 - p) * w;
      knees(along(CAST.crouch, t) * 0.6);
      const round = along(CAST.turn, t) * 1.7;
      placeOf(reading, sweep.over, sweep.grip);
      sweep.grip.x += 0.9 * Math.cos(round);
      sweep.grip.z += 0.6 * Math.sin(round);
      sweep.grip.lerp(sweep.dir.set(armL.joint.position.x * 0.62, 5.9, 4.8), p);
      reach(armL.joint, foreL.joint, -elbow, elbow - fist, sweep.grip, sweep.poleL, w);
      return;
    }
    if (act.kind === "cast") {
      bow(along(CAST.lean, t), along(CAST.twist, t));
      top.position.y += along(CAST.rise, t);
      knees(along(CAST.crouch, t));
      if (focus) {
        // A focus is not swung: it is lifted high beside the head, trembling as the spell gathers, then brought
        // down before the chest and presented to the mark, upright all the way, the other hand coming up to it.
        const p = along(CAST.point, t);
        const side = armR.joint.position.x;
        const [hx, hy, hz] = [side, 10.4 + 0.1 * Math.sin(t * 46), 1.0];
        sweep.grip.set(hx + (-1.6 - hx) * p, hy + (6.2 - hy) * p, hz + (4.2 - hz) * p);
        sweep.dir.set(0, 1, 0.3 * p).normalize();
        wield(w, false);
        if (levels.length > 0) return;
        armL.joint.rotation.x += along(CAST.off, t) * (1 - p);
        reach(armL.joint, foreL.joint, -elbow, elbow - fist, sweep.grip.set(1.5, 5.9, 4.0), sweep.poleL, p * w);
        return;
      }
      // The hand goes round a circle held out to the side and a little forward, clear of the head, what it holds
      // tipped out along the circle and leaning away from the head, then comes down and forward to arm's length,
      // levelled at the mark.
      const turn = along(CAST.turn, t);
      const p = along(CAST.point, t);
      const side = armR.joint.position.x;
      const out = Math.sign(side);
      const [cx, cy, cz] = [side * 1.5 + 0.6 * Math.cos(turn), 8.4, 1.7 + 0.6 * Math.sin(turn)];
      sweep.grip.set(cx + (side * 0.62 - cx) * p, cy + (5.9 - cy) * p, cz + (4.8 - cz) * p);
      sweep.dir.set((0.4 * Math.cos(turn) + 0.75 * out) * (1 - p) + 0.1 * p, 0.8 * (1 - p) + 0.1 * p, (0.45 * Math.sin(turn) + 0.15) * (1 - p) + p).normalize();
      wield();
      if (levels.length === 0) armL.joint.rotation.x += along(CAST.off, t);
      return;
    }
    if (act.kind === "heavy") {
      const twist = along(SWEEP.twist, t);
      bow(along(SWEEP.lean, t), twist);
      stride(along(SWEEP.step, t));
      // The eyes stay on the mark while the body turns under them.
      head.joint.rotation.y -= twist * 0.75;
      knees(along(SWEEP.crouch, t));
      // Which way the weapon points, in the torso's frame, and where the right hand holds it: before the chest,
      // drawn a little toward the side it points.
      const yaw = along(SWEEP.yaw, t);
      const tilt = along(SWEEP.tilt, t);
      sweep.dir.set(-Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt));
      sweep.grip.set(-0.7 * Math.sin(yaw), 4.3, 2.5);
      // The weapon lies along that line with its edge (an axe's blade, a hammer's face) turned level to the way
      // the line sweeps, and kept so all the way round: never rolled over, as the shortest turn from upright
      // would roll it, to face up at the back of the swing and down at the end of it.
      sweep.lead.crossVectors(scratch.up, sweep.dir).normalize();
      if (cuts === "z") sweep.m.makeBasis(sweep.side.crossVectors(sweep.dir, sweep.lead), sweep.dir, sweep.lead);
      else sweep.m.makeBasis(sweep.lead, sweep.dir, sweep.side.crossVectors(sweep.lead, sweep.dir));
      sweep.want.setFromRotationMatrix(sweep.m);
      carry();
      // The other hand, if it carries nothing across the front, takes the haft below the first.
      if (levels.length > 0) return;
      sweep.grip.addScaledVector(sweep.dir, -1);
      reach(armL.joint, foreL.joint, -elbow, elbow - fist, sweep.grip, sweep.poleL, w);
      return;
    }
    const to = (from: number, goal: number) => from + (goal - from) * w;
    const lean = along(k.lean, t);
    const twist = along(k.twist, t);
    bow(lean, twist);
    stride(along(k.step, t));
    top.position.y += along(k.rise, t);
    head.joint.rotation.x -= lean * 0.5;
    head.joint.rotation.y -= twist * 0.6;
    knees(along(k.crouch, t));
    armR.joint.rotation.x = to(armR.joint.rotation.x, along(k.arm, t));
    armR.joint.rotation.z = to(armR.joint.rotation.z, -along(k.out, t));
    foreR.joint.rotation.x = to(foreR.joint.rotation.x, along(k.bend, t));
    // What the hand holds points as the keys say, whatever the arm is doing to carry it there.
    heldR.joint.rotation.x = to(heldR.joint.rotation.x, along(k.blade, t) - (armR.joint.rotation.x + foreR.joint.rotation.x));
    if (act.kind === "twin") {
      // The left hand and its blade do as the right, on their own side.
      armL.joint.rotation.x = to(armL.joint.rotation.x, along(k.arm, t));
      armL.joint.rotation.z = to(armL.joint.rotation.z, along(k.out, t));
      foreL.joint.rotation.x = to(foreL.joint.rotation.x, along(k.bend, t));
      heldL.joint.rotation.x = to(heldL.joint.rotation.x, along(k.blade, t) - (armL.joint.rotation.x + foreL.joint.rotation.x));
      // Tossed: the blades leave the hands, straight up however the arms are turned, spinning a whole turn as
      // they go over, and come back down into them. The eyes go up after them.
      const air = along(TWIN.toss, t) * w;
      const spin = (along(TWIN.spin, t) % (Math.PI * 2)) * w;
      for (const [held, arm, fore] of [[heldR, armR, foreR], [heldL, armL, foreL]]) {
        held.joint.rotation.x += spin;
        level.arm.copy(arm.joint.quaternion).multiply(fore.joint.quaternion).invert();
        held.joint.position.add(sweep.dir.set(0, air, 0).applyQuaternion(level.arm));
      }
      head.joint.rotation.x -= 0.3 * Math.min(1, air / 3);
      return;
    }
    // The other arm, if it carries nothing across the front, is thrown back and through for balance.
    if (levels.length === 0) armL.joint.rotation.x += along(k.off, t);
  };
  /** Sat on the floor, `k` of the way down from however it stood (see FLOOR). */
  const floorSit = (k: number) => {
    top.position.y -= (hipY - FLOOR.hips) * k;
    // Each leg out straight ahead and level (the shin in line with the thigh), turned out to its own side.
    for (const [thigh, shin, foot, side] of [[thighL, shinL, footL, 1], [thighR, shinR, footR, -1]] as const) {
      thigh.joint.rotation.x += (-HALF_PI - thigh.joint.rotation.x) * k;
      thigh.joint.rotation.z += (side * FLOOR.spread - thigh.joint.rotation.z) * k;
      shin.joint.rotation.x *= 1 - k;
      foot.joint.rotation.x *= 1 - k;
    }
    torso.joint.rotation.x += FLOOR.lean * k;
    // A hand on each thigh, the elbows out to the sides; what each holds stays upright.
    for (const [arm, fore, held, side] of [[armL, foreL, heldL, 1], [armR, foreR, heldR, -1]] as const) {
      sweep.grip.copy(FLOOR_HAND).setX(FLOOR_HAND.x * side);
      reach(arm.joint, fore.joint, -elbow, elbow - fist, sweep.grip, sweep.lead.set(side, -0.3, 0), k);
      sweep.hold.copy(arm.joint.quaternion).multiply(fore.joint.quaternion).invert();
      held.joint.quaternion.slerp(sweep.hold, k);
    }
  };
  const animate = (a: Anim) => {
    pose(a);
    // A long gun is back at the port unless it is being fired (see blow).
    if (gun?.long) gun.frame.rotation.set(GUN_PORT.pitch, GUN_PORT.yaw, 0);
    if (sidearm) sidearm.visible = !!a.act && DRAWN.has(a.act.kind) && !a.lying && a.sitting === 0 && a.oars < 0;
    if (music) {
      // Back where it is carried (a bell stays in the hand, which the pose has already set), and silent, unless
      // a song is being played (see blow).
      if (music.kind !== "bell") {
        music.joint.position.copy(music.home.pos);
        music.joint.quaternion.copy(music.home.quat);
        music.joint.scale.y = 1;
      }
      if (a.act?.kind !== "play" || a.lying || a.sitting !== 0) music.notes.hide();
    }
    if (a.act && !a.lying && a.sitting === 0 && a.floor === 0) blow(a.act, a.scale);
    if (a.floor > 0 && !a.lying && a.sitting === 0) floorSit(a.floor);
    if (strung) {
      // A shot asked for begins now, and plays out on its own clock.
      if (shot.asked) [shot.at, shot.asked] = [a.t, false];
      const since = a.t - shot.at;
      if (since >= 0 && since < SHOT.over && !a.lying && a.sitting === 0) {
        shoot(strung, since);
        return shine(a);
      }
      strung.bow.joint.rotation.set(0, 0, BOW_CANT);
      strung.bow.joint.position.z = BOW_OUT;
      stringTo(strung, 0, true);
    }
    settle();
    steady(a);
    shine(a);
    fume(a);
    trails(a);
  };
  /**
   * A long gun is a two-handed thing: the other hand has it by the barrel, wherever the gun and the body have
   * got to this frame (carried, aimed, kicking, on the march). Not a shield arm, which has its own work, nor at
   * the oars.
   */
  const steady = (a: Anim) => {
    if (!gun?.long || levels.length > 0 || a.lying || a.oars >= 0) return;
    reach(armL.joint, foreL.joint, -elbow, elbow - fist, placeOf(gun.frame, gun.fore, sweep.grip), sweep.poleL, 1);
  };
  /** A shot's flash and smoke, from where the muzzle is and the way it points, in the figure's own frame (see makeSmoke). */
  const fume = (a: Anim) => {
    if (!gun?.smoke) return;
    const since = a.act?.kind === "fire" ? a.act.t - (gun.long ? FIRE.long : FIRE.hand).shot : -1;
    if (since < 0 || a.lying || !top.parent) return gun.smoke.hide();
    placeOf(gun.frame, gun.muzzle, gun.at, top.parent);
    placeOf(gun.frame, gun.ahead, gun.way, top.parent).sub(gun.at).normalize();
    gun.smoke.show(since, gun.at, gun.way);
  };
  /** The motes off what the hand holds, risen from where it is this frame (worked out through the arm, in the torso's frame). */
  const shine = (a: Anim) => {
    if (!glow) return;
    if (a.lying || !heldR.joint.visible) return glow.motes.hide();
    glow.motes.show(a.t, a.act?.kind === "cast" ? a.act.t : -1, placeOf(glow.frame, glow.at, glow.from));
  };
  /** From the shoulder to the knuckles, and from the hip to a knee on the ground. */
  const armLength = -fist + 0.7;
  const kneeling = shank + 0.35;
  /**
   * A stage of getting up (see GetUp), its hips GET_UP_HIPS along the ground. Face down: the hands set flat under
   * the shoulders and the head lifted. On hands and knees: the thighs and arms straight down, the shins along the
   * ground behind. On one knee: the body upright, the right foot planted before it, a hand on that knee.
   */
  const gettingUp = (stage: GetUp) => {
    const grown = top.scale.y;
    if (stage === "front") {
      top.rotation.set(HALF_PI, 0, 0);
      top.position.set(0, 2.2 * grown, (GET_UP_HIPS - hipY) * grown);
      thighL.joint.rotation.set(0, 0, 0.08);
      thighR.joint.rotation.set(0, 0, -0.08);
      shinL.joint.rotation.x = shinR.joint.rotation.x = 0;
      footL.joint.rotation.x = footR.joint.rotation.x = 0.9;
      armL.joint.rotation.set(0.25, 0, 0.55);
      armR.joint.rotation.set(0.25, 0, -0.55);
      foreL.joint.rotation.x = foreR.joint.rotation.x = -1.5;
      head.joint.rotation.x = -0.6;
      return;
    }
    if (stage === "crawl") {
      // Tipped up from flat so both the hands and the knees reach the ground.
      const tilt = Math.acos(Math.max(0.15, Math.min(0.95, (armLength - kneeling) / 5.5)));
      top.rotation.set(tilt, 0, 0);
      top.position.set(0, (kneeling - hipY * Math.cos(tilt)) * grown, (GET_UP_HIPS - hipY * Math.sin(tilt)) * grown);
      thighL.joint.rotation.set(-tilt, 0, 0.1);
      thighR.joint.rotation.set(-tilt, 0, -0.1);
      shinL.joint.rotation.x = shinR.joint.rotation.x = HALF_PI;
      footL.joint.rotation.x = footR.joint.rotation.x = 0.4;
      armL.joint.rotation.set(-tilt, 0, 0.08);
      armR.joint.rotation.set(-tilt, 0, -0.08);
      foreL.joint.rotation.x = foreR.joint.rotation.x = -0.1;
      head.joint.rotation.x = -(HALF_PI - tilt) * 0.5 - 0.3;
      return;
    }
    // On one knee.
    const forward = 0.15;
    top.rotation.set(forward, 0, 0);
    top.position.set(0, (kneeling - hipY) * grown, GET_UP_HIPS * grown);
    thighL.joint.rotation.set(-forward, 0, 0.08);
    shinL.joint.rotation.x = HALF_PI;
    footL.joint.rotation.x = 0.4;
    thighR.joint.rotation.set(-HALF_PI + 0.1 - forward, 0, -0.12);
    shinR.joint.rotation.x = HALF_PI - 0.1;
    footR.joint.rotation.x = -(forward + thighR.joint.rotation.x + shinR.joint.rotation.x);
    armR.joint.rotation.set(-0.55, 0, -0.2);
    foreR.joint.rotation.x = -0.7;
    armL.joint.rotation.set(-0.15, 0, 0.18);
    foreL.joint.rotation.x = -0.35;
    head.joint.rotation.x = -0.1;
  };
  const pose = (a: Anim) => {
    // The waist and the ankles are straight unless a blow bends them (see blow).
    torso.joint.rotation.set(0, 0, 0);
    footL.joint.rotation.set(0, 0, 0);
    footR.joint.rotation.set(0, 0, 0);
    // Set whole every frame: a blow or a shot adds to these, or turns them outright, and must leave nothing behind.
    head.joint.rotation.set(0, 0, 0);
    heldR.joint.position.set(0, fist - elbow, 0);
    heldL.joint.position.set(0, fist - elbow, 0);
    heldR.joint.rotation.set(-(rest.armR + rest.bendR) + rest.tiltR, 0, lean);
    heldL.joint.rotation.set(-(rest.armL + rest.bendL) + rest.tiltL, 0, -lean);
    foreR.joint.rotation.y = rest.twistR;
    foreR.joint.rotation.x = rest.bendR;
    foreL.joint.rotation.x = rest.bendL;
    foreL.joint.rotation.y = rest.twistL;
    if (a.getUp) return gettingUp(a.getUp);

    if (a.lying) {
      // On their back, the head toward -z, centred on where they stood.
      top.rotation.set(-HALF_PI, 0, 0);
      top.position.set(0, 2.4, 9);
      for (const leg of [thighL, thighR, shinL, shinR]) leg.joint.rotation.x = 0;
      armL.joint.rotation.set(rest.armL, 0, 0.12);
      armR.joint.rotation.set(rest.armR, 0, -0.12);
      head.joint.rotation.x = 0;
      return;
    }
    top.position.set(0, (a.breath + 1) * 0.07, 0);
    top.rotation.set(a.strike * 0.3, 0, 0);
    if (a.sitting > 0) {
      // Thighs out along the seat, a little apart, shins hanging; the free hand forward, as if on the table.
      // Part way there, on the way down onto the seat or up off it, everything is that share of the way.
      const k = a.sitting;
      // Hips down to where a seat is for anyone (longer legs reach further below it).
      top.position.y -= (hipY - 5) * k;
      thighL.joint.rotation.set(-SIT * k, 0, 0.12 * k);
      thighR.joint.rotation.set(-SIT * k, 0, -0.12 * k);
      shinL.joint.rotation.x = shinR.joint.rotation.x = (SIT - 0.1) * k;
      if (a.oars >= 0) {
        // At the oars, facing the bow: both arms reach forward and up to the handles to push the blades back
        // through the water, then come down and back in to lift them out. The body leans into each push.
        const pull = a.oars;
        const forward = -1.12 + pull * 0.6;
        armL.joint.rotation.set(forward, 0, 0.03 + pull * 0.05);
        armR.joint.rotation.set(forward, 0, -0.03 - pull * 0.05);
        // Straight-armed at the oars: the stroke was laid out for arms that reach.
        foreL.joint.rotation.x = foreR.joint.rotation.x = 0;
        top.rotation.x = 0.12 - pull * 0.2;
        head.joint.rotation.x = -top.rotation.x * 0.7 + a.breath * 0.02;
        return;
      }
      // An arm already carried forward (a shield, an instrument) stays as it is; a free one comes up, bent at the elbow.
      const carried = rest.armL + rest.bendL < -0.5;
      const reach = rest.armL + ((carried ? rest.armL : -0.45) - rest.armL) * k;
      const crook = rest.bendL + ((carried ? rest.bendL : -0.95) - rest.bendL) * k;
      heldL.joint.rotation.x = -(reach + crook) + rest.tiltL;
      foreL.joint.rotation.x = crook;
      armL.joint.rotation.set(reach + a.breath * 0.02, 0, 0.1 - 0.05 * k);
      armR.joint.rotation.set(rest.armR, 0, -0.1 - a.breath * 0.015);
      head.joint.rotation.x = a.breath * 0.02;
      return;
    }
    if (a.grip) {
      // Both hands on a handle before them at waist height (a harpoon gun's), standing square behind it, leaning in a
      // little, breathing; what was in hand is put away meanwhile (see `heldAway`).
      thighL.joint.rotation.set(-0.12, 0, 0.06);
      thighR.joint.rotation.set(0.1, 0, -0.06);
      shinL.joint.rotation.x = 0.16;
      shinR.joint.rotation.x = 0.05;
      armL.joint.rotation.set(-0.95 + a.breath * 0.02, 0, -0.18);
      armR.joint.rotation.set(-0.95 - a.breath * 0.02, 0, 0.18);
      foreL.joint.rotation.x = foreR.joint.rotation.x = -0.55;
      top.rotation.x = 0.1;
      head.joint.rotation.x = -0.06 + a.breath * 0.02;
      return;
    }
    thighL.joint.rotation.set(a.swing * 0.8, 0, 0);
    thighR.joint.rotation.set(-a.swing * 0.8, 0, 0);
    // The knee of the leg swinging back bends a little.
    shinL.joint.rotation.x = Math.max(0, a.swing) * 0.6;
    shinR.joint.rotation.x = Math.max(0, -a.swing) * 0.6;
    // An arm carrying a shield or a bow is held where it is on the march; a free one swings.
    const free = levels.length > 0 ? 0.25 : 1;
    armL.joint.rotation.set(rest.armL - a.swing * 0.6 * free, 0, 0.1 + a.breath * 0.015);
    // The elbow of the arm swinging forward bends a little more.
    foreL.joint.rotation.x = rest.bendL - Math.max(0, a.swing) * 0.35 * free;
    // The weapon arm swings less on the march, and comes up and over in an attack, straightening as it comes down.
    armR.joint.rotation.set(rest.armR + a.swing * 0.3 - a.strike * 1.7, 0, -0.1 - a.breath * 0.015);
    foreR.joint.rotation.x = rest.bendR * (1 - 0.55 * a.strike) - Math.max(0, -a.swing) * 0.15;
    head.joint.rotation.x = a.breath * 0.02 - a.strike * 0.15;
  };
  return { torso, head, armR, armL, foreR, foreL, legR, legL, thighR, thighL, shinR, shinL, footR, footL, heldR, heldL, rest, carried: levelsR, shield, across, aloft, string, loose, instrument, plays: () => !!music, emits, before, reads, pair, focuses, sidearms, cutsAlong, twin: () => paired, armed, fires: () => !!gun, longGun: () => !!gun?.long, animate };
}

type Biped = ReturnType<typeof biped>;

/** Where the elbow is, below the shoulder. */
const ELBOW = -2.3;
/** How far an elbow is bent with nothing in the hand: a little, as an arm hangs. */
const FREE_BEND = -0.25;
/** How far it is bent to carry a weapon: the forearm well forward, the fist closed round the haft. */
const HELD_BEND = -1.35;
/** And how far back the upper arm is drawn for it, so the hand stays low at the side, clear of the face. */
const HELD_BACK = 0.3;
/** And a shield: the upper arm a little forward, the elbow well bent, and the forearm turned in across the front of the body. */
const SHIELD_ARM = { arm: -0.2, bend: -1.2, twist: -0.85 };
/** How far the right forearm turns in to carry an open book before the chest. */
const BEFORE_TWIST = 0.8;
/** And a bow, carried across the body: the fist before the belly. */
const ACROSS_ARM = { arm: -0.05, bend: -1.2, twist: -0.75 };
/** A torch held up: the upper arm forward, the forearm raised, the fist out before the shoulder. */
const TORCH_ARM = { arm: -0.55, bend: -1.35, twist: -0.2 };
/** How far a bow carried across the body leans, its upper limb toward the left shoulder, and how far before the fist it is carried. */
const BOW_CANT = -0.6;
const BOW_OUT = 0.55;
/** A shot: how far the archer turns side-on to it, how far the string is drawn, and (in seconds) when it is loosed and when the shot is over. */
const SHOT = { turn: 0.9, pull: 1.9, loose: 0.24, over: 0.8 };
/** How long an archer takes to draw before the arrow flies, in seconds: what throws the arrow waits for it (see Figure.loose). */
const BOW_DRAW = SHOT.loose;

/** A bow in the hand, strung: its string in two halves from the tips (`tip`, in the bow's frame) to the nock, and the arrow on it. */
interface Strung {
  bow: Part;
  halves: Part[];
  arrow: Part;
  tip: { x: number; y: number };
}

const ik = { t: new THREE.Vector3(), pole: new THREE.Vector3(), upper: new THREE.Vector3(), fore: new THREE.Vector3(), x: new THREE.Vector3(), y: new THREE.Vector3(), z: new THREE.Vector3(), m: new THREE.Matrix4(), q: new THREE.Quaternion() };
/**
 * Bend an arm (upper arm `arm` hung at `shoulder`, forearm `fore` from its elbow `upper` below, the fist `lower`
 * below that) so its fist reaches `target`, `w` of the way from however it is posed: the elbow kept toward
 * `pole`. All in the frame the shoulder is set in (the torso's). A target out of reach is reached toward.
 */
function reach(arm: THREE.Object3D, fore: THREE.Object3D, upper: number, lower: number, target: THREE.Vector3, pole: THREE.Vector3, w: number) {
  if (w <= 0) return;
  ik.t.copy(target).sub(arm.position);
  const far = Math.min(upper + lower - 0.02, Math.max(Math.abs(upper - lower) + 0.05, ik.t.length()));
  ik.t.normalize();
  const open = Math.acos(Math.min(1, Math.max(-1, (upper * upper + far * far - lower * lower) / (2 * upper * far))));
  ik.pole.copy(pole).addScaledVector(ik.t, -pole.dot(ik.t)).normalize();
  ik.upper.copy(ik.t).multiplyScalar(Math.cos(open)).addScaledVector(ik.pole, Math.sin(open));
  ik.fore.copy(ik.t).multiplyScalar(far).addScaledVector(ik.upper, -upper).normalize();
  const bend = Math.acos(Math.min(1, Math.max(-1, ik.upper.dot(ik.fore))));
  // The upper arm hangs along its own -y, and bends toward its own +z.
  ik.y.copy(ik.upper).negate();
  ik.z.copy(ik.fore).addScaledVector(ik.upper, -ik.fore.dot(ik.upper));
  if (ik.z.lengthSq() < 1e-6) ik.z.copy(ik.pole).negate();
  ik.z.normalize();
  ik.x.crossVectors(ik.y, ik.z);
  arm.quaternion.slerp(ik.q.setFromRotationMatrix(ik.m.makeBasis(ik.x, ik.y, ik.z)), w);
  fore.rotation.x += (-bend - fore.rotation.x) * w;
  fore.rotation.y *= 1 - w;
}

/** Where the knee is, below the hip, and how far a thigh swings forward to sit. */
const KNEE = -2.5;
const SIT = HALF_PI - 0.08;

/** A leg to draw boxes on in the hip's space: each goes to the thigh or the shin, and one that crosses the knee is cut there. */
type Limb = ReturnType<typeof limb>;
function limb(thigh: Part, shin: Part) {
  return {
    box(color: string, w: number, h: number, d: number, x = 0, y = 0, z = 0) {
      const high = y + h / 2;
      const low = y - h / 2;
      if (low >= KNEE) thigh.box(color, w, h, d, x, y, z);
      else if (high <= KNEE) shin.box(color, w, h, d, x, y - KNEE, z);
      else {
        thigh.box(color, w, high - KNEE, d, x, (high + KNEE) / 2, z);
        shin.box(color, w, KNEE - low, d, x, (KNEE + low) / 2 - KNEE, z);
      }
    },
  };
}

// ---------- low-poly people (see BLOCKY_KEY) ----------

/** The head's outline, ring by ring from the chin up, for each head shape: all about as wide at the top, so hats fit. */
const HEAD_RINGS: Record<string, Ring[]> = {
  round: [[0.45, 1.6, 1.5, 0.55], [1.5, 2.8, 2.6, 0.25], [3.2, 3.35, 3.05, 0], [4.9, 3.25, 3, -0.05], [6, 2.4, 2.25, -0.1], [6.45, 1, 1, -0.1]],
  long: [[-0.35, 1.45, 1.4, 0.6], [1.1, 2.7, 2.55, 0.3], [3.2, 3.3, 3.05, 0], [4.9, 3.25, 3, -0.05], [6, 2.4, 2.25, -0.1], [6.45, 1, 1, -0.1]],
  squat: [[1, 2, 1.85, 0.45], [1.8, 3.05, 2.75, 0.2], [3.25, 3.45, 3.1, 0], [4.9, 3.3, 3.02, -0.05], [5.85, 2.45, 2.3, -0.1], [6.3, 1.05, 1.05, -0.1]],
  pointed: [[0.05, 0.55, 0.6, 0.75], [1.3, 2.2, 2.2, 0.4], [3.2, 3.35, 3.05, 0], [4.9, 3.25, 3, -0.05], [6, 2.4, 2.25, -0.1], [6.45, 1, 1, -0.1]],
  square: [[0.35, 2.65, 2.15, 0.35], [1.45, 3.2, 2.75, 0.2], [3.2, 3.35, 3.05, 0], [4.9, 3.25, 3, -0.05], [6, 2.4, 2.25, -0.1], [6.45, 1, 1, -0.1]],
  pear: [[0.35, 2.55, 2.2, 0.4], [1.6, 3.6, 2.95, 0.15], [3.2, 3.45, 3.1, 0], [4.9, 2.95, 2.85, -0.05], [6, 2.15, 2.05, -0.1], [6.45, 0.9, 0.9, -0.1]],
};
/** Where the mouth sits for each head shape (a long face has it lower, a squat one higher). */
const MOUTH_Y: Record<string, number> = { long: 1.15, squat: 1.7 };

/**
 * How far (in radians) what a hand holds leans out from the body: a little for anyone, and more when the head,
 * with its ears and hair, is wider than the shoulders, so a staff held upright passes beside it, not through it.
 */
function heldLean(shoulderX: number): number {
  const rings = HEAD_RINGS[(chosen ?? face)?.headShape ?? "round"] ?? HEAD_RINGS.round;
  const k = BIG_HEAD * m.head;
  const half = (Math.max(...rings.map((r) => r[1])) + 0.5) * k;
  // From the hand (about half a unit above the hips) up to the widest of the head.
  const rise = 6 + headLift() + 3.2 * k - 0.5;
  const out = Math.max(0, half + 0.8 - shoulderX);
  return 0.06 + Math.atan2(out, rise);
}

/** How far a head of the chosen shape sits above the usual, on its neck, in the torso's units. */
function headLift(): number {
  return (chosen ?? face)?.headShape === "long" ? 0.45 : (chosen ?? face)?.headShape === "squat" ? -0.35 : 0;
}

/** A head's half-width, half-depth and forward offset at height `y`, from its rings. */
function ringAt(rings: readonly Ring[], y: number): { rx: number; rz: number; dz: number } {
  const at = (r: Ring) => ({ rx: r[1], rz: r[2], dz: r[3] ?? 0 });
  if (y <= rings[0][0]) return at(rings[0]);
  for (let i = 0; i + 1 < rings.length; i++) {
    const [y0] = rings[i];
    const [y1] = rings[i + 1];
    if (y <= y1) {
      const t = (y - y0) / (y1 - y0);
      const a = at(rings[i]);
      const b = at(rings[i + 1]);
      return { rx: a.rx + (b.rx - a.rx) * t, rz: a.rz + (b.rz - a.rz) * t, dz: a.dz + (b.dz - a.dz) * t };
    }
  }
  return at(rings[rings.length - 1]);
}

/** How far forward the face is at height `y`: the flat front face of the head's rings. */
const faceAt = (rings: readonly Ring[], y: number) => {
  const r = ringAt(rings, y);
  return r.rz * Math.cos(Math.PI / 8) + r.dz;
};

/**
 * A low-poly head, in the head's space before its scale: the chosen head shape, eyes, nose and facial hair
 * (or the usual round face, for a stock figure), ears and a cap of hair.
 */
function lowHead(head: Part, look: Look, asleep: boolean, covered = false) {
  const skin = look.skin;
  const shape = (chosen ?? face)?.headShape ?? "round";
  const rings = HEAD_RINGS[shape] ?? HEAD_RINGS.round;
  head.loft(skin, rings);
  const chinY = rings[0][0];
  const mouthY = MOUTH_Y[shape] ?? 1.45;
  const earX = ringAt(rings, 3).rx * 0.97;
  lowEars(head, tone(skin, -0.05), (chosen ?? face)?.ears ?? "round", earX, covered);
  {
    // The nose on a part of its own, so it can be sized about where it meets the face (it grows out from the face,
    // not off it) and set higher or lower, as the hero chose.
    const k = chosen?.noseSize ?? 1;
    const lift = chosen?.noseLift ?? 0;
    const base = faceAt(rings, 2.3 + lift);
    const nose = new Part(head.joint, 0, 2.3 * (1 - k) + lift, base * (1 - k));
    nose.joint.scale.setScalar(k);
    lowNose(nose, tone(skin, -0.05), chosen?.nose ?? look.nose ?? face?.nose ?? "pointy", base);
    extraParts.push(nose);
  }
  const eyes = chosen?.eyes ?? look.eyes ?? face?.eyes ?? "round";
  if (talkFace && !asleep) {
    // A townsperson's mouth and eyelids move as they talk to you: each is a part of its own on the head.
    const mouth = new Part(head.joint, 0, mouthY, faceAt(rings, mouthY) + 0.03);
    mouth.box(tone(skin, -0.25), 1, 0.24, 0.3);
    extraParts.push(mouth);
    mouths.push(mouth.joint);
    const [rx, ry] = EYE_SIZE[eyes] ?? EYE_SIZE.round;
    for (const s of [-1, 1]) {
      // Laid on the face like the eye itself (an inlay, no outline), just over it and a little larger: skin, with
      // the shut eye's lash line across it, as a sleeper's.
      const x = s * (eyes === "beady" ? 1.05 : 1.15);
      const y = 3.05 + (eyes === "big" ? 0.05 : 0);
      const lid = new Part(head.joint);
      lid.inlay(skin, inlayPoints(rings, x, y, rx + 0.09, ry + 0.09, 0.13));
      lid.inlay(OUTLINE, inlayPoints(rings, x, y - 0.1, 0.5, 0.09, 0.15, (px, py) => py + 0.16 * ((px - x) / 0.5) ** 2));
      lid.joint.visible = false;
      extraParts.push(lid);
      lids.push(lid.joint);
    }
  } else head.box(tone(skin, -0.25), 1, 0.24, 0.3, 0, mouthY, faceAt(rings, mouthY) + 0.03);
  lowEyes(head, look.hair, eyes, asleep, rings, chosen?.hairStyle === "bald", chosen?.eyeColor, skin, chosen?.brows, eyePatchOf(chosen));
  if (look.glowEyes && !asleep) {
    // Alight over the eyes the face has: a glow in each (not under a patch). For a look whose eyes light only with
    // a spell, each is a part of its own, swelled and shrunk as the spell is cast (see castEyes).
    const patch = eyePatchOf(chosen);
    for (const s of [-1, 1]) {
      if ((patch === "right" && s < 0) || (patch === "left" && s > 0)) continue;
      const x = s * 1.15;
      const z = faceZ(rings, x, 3.05) + 0.12;
      if (look.glowOnCast) {
        const eye = new Part(head.joint, x, 3.05, z);
        eye.glowBall(look.glowEyes, 0.36);
        extraParts.push(eye);
        castEyes.push(eye.joint);
      } else head.glowBall(look.glowEyes, 0.36, x, 3.05, z);
    }
  }
  if (look.mask) {
    // A scarf pulled up over the mouth and the nose, a little loose, gathered under the chin.
    const r = (y: number, by: number): Ring => {
      const at = ringAt(rings, y);
      return [y, at.rx + by, at.rz + by, at.dz + by * 0.6];
    };
    head.loft(look.mask, [r(chinY + 0.15, 0.1), r(1.2, 0.13), r(2, 0.24), r(2.5, 0.14)], 10);
    head.loft(tone(look.mask, -0.12), [r(2.4, 0.16), r(2.56, 0.16)], 10);
  }
  lowHair(head, look.hair, chosen?.hairStyle ?? look.hairStyle ?? face?.hairStyle ?? "short", rings, covered);
  if (look.bandana) {
    // A cloth band round the brow, knotted behind with two short tails.
    head.loft(look.bandana, fitted([[3.85, 3.86, 3.56], [4.5, 3.89, 3.59]]), 10);
    const d = headDelta(4.2);
    const back = d.dz - d.rz;
    head.ball(tone(look.bandana, -0.1), 0.45, 0, 4.15, -3.6 + back, 0);
    for (const s of [-1, 1]) head.shape(look.bandana, [[s * 0.1, 4.2, -3.6 + back], [s * 0.45, 4.2, -3.7 + back], [s * 1.1, 2.7, -3.85 + back], [s * 1.5, 2.85, -3.85 + back]]);
  }
  if (look.loupe) {
    // A jeweller's loupe: a leather band round the brow, and hung from it over one eye a short brass tube, wider at
    // the eye than at its end, with a glass in it.
    const band = "#4a3426";
    head.loft(band, fitted([[3.95, 3.86, 3.56], [4.4, 3.89, 3.59]]), 10);
    const x = 1.15;
    const z = faceZ(rings, x, 3.05);
    head.box(band, 0.3, 1.1, 0.25, x, 3.65, z + 0.12);
    head.cyl(look.loupe, 0.5, 0.62, 1.1, x, 3.05, z + 0.55, 8, [HALF_PI, 0, 0]);
    head.cyl(tone(look.loupe, -0.14), 0.66, 0.66, 0.2, x, 3.05, z + 0.12, 8, [HALF_PI, 0, 0]);
    head.cyl("#cfeaff", 0.4, 0.4, 0.08, x, 3.05, z + 1.1, 8, [HALF_PI, 0, 0]);
  }
  if (chosen?.ink) inkPart(head, "head", chosen.ink);
  else if (look.tattoos) tattooPart(head, "head", look.tattoos, face);
  if (chosen) lowFacialHair(head, chosen.beard, chosen.mustache, skin, look.hair, rings, chinY, mouthY);
  // A stock figure's own (the galley's cook, the fishmonger): just what its look names.
  else if (face || look.mustache || look.beard) lowFacialHair(head, look.beard ?? face?.beard ?? "none", look.mustache ?? face?.mustache ?? "none", skin, look.hair, rings, chinY, mouthY);
}

/**
 * Hair of each style, just outside a head of these rings: a cap down to the brow and a fall at the back,
 * longer or tied up or braided, or none. `covered` is a hat or helmet on top, which hides a bun.
 */
/** The cap of hair over a head of these rings, from the brow up: what a helm or a hat goes over (see fitted). */
function hairCap(rings: readonly Ring[]): Ring[] {
  const cap = (y: number, by: number) => ringAt(rings, y).rx + by;
  const capZ = (y: number, by: number) => ringAt(rings, y).rz + by;
  return [[4.35, cap(4, 0.2), capZ(4, 0.21), -0.05], [5.3, cap(4.9, 0.22), capZ(4.9, 0.22), -0.1], [6.3, cap(6, 0.35), capZ(6, 0.35), -0.15], [6.95, 1.25, 1.25, -0.15]];
}

/** How far down the face (the height its end reaches) each hair style's locks in front of the ears hang. */
const SIDE_LOCK_END: Record<string, number> = { short: 3.3, ponytail: 2.9, bun: 2.9, braids: 2.6, frontBraids: 2.6, long: 1.85 };

/**
 * A lock of hair down each side of the face, from under the hair over the temple down to `end`, over the front
 * of the ear: lying on the head's own facets (see surfaceAt), narrowing to its end, in short pieces. However
 * long, it narrows in the same way.
 */
function lowSideLocks(head: Part, hair: string, rings: readonly Ring[], end: number) {
  // Over the top of the ear the lock reaches back under the fall of hair behind it (see FALL_ARC), so no skin shows
  // between them there; from there down, as a share of the rest of its length, it is in front of the ear. Each
  // row: its height, its front and back edges (from +z toward the ear, degrees), and how far it stands off the head.
  const over = 3.85;
  const rows: [number, number, number, number][] = [
    [4.6, 64, 98, 0.24],
    [over, 66, 97, 0.28],
    ...([
      [0.3, 67, 85, 0.3],
      [0.65, 69, 83, 0.28],
      [1, 73, 79, 0.2],
    ] as const).map(([t, front, back, lift]): [number, number, number, number] => [over - t * (over - end), front, back, lift]),
  ];
  const grid = rows.map(([y, front, back, lift]): FacePt[] => [[y, front, lift], [y, (front + back) / 2, lift + 0.03], [y, back, lift]]);
  for (const s of [-1, 1]) lowFacePatch(head, hair, rings, s, 0.2, grid);
}

/** How far round the head the fall of hair at the back reaches from the middle of the back, either side: to behind the ears. */
const FALL_ARC = (85 / 180) * Math.PI;

function lowHair(head: Part, hair: string, style: string, rings: readonly Ring[], covered: boolean) {
  if (style === "bald") return;
  const cap = (y: number, by: number) => ringAt(rings, y).rx + by;
  const capZ = (y: number, by: number) => ringAt(rings, y).rz + by;
  head.loft(hair, hairCap(rings));
  // The fall down the back: the back of a loft that comes out of the cap just under the crown and lies close over
  // it down the back of the head, so the two are one head of hair with no ledge between them, then on to the
  // nape, or (long) on down between the shoulders, narrowing. Built as the front of a loft (its middles' forward
  // offsets turned round with it) and turned half about.
  const nape = ringAt(rings, 1.9);
  const fall: Ring[] = [
    [6.95, 1.1, 1.1, 0.15],
    [6.3, cap(6, 0.39), capZ(6, 0.39), 0.15],
    [5.3, cap(4.9, 0.27), capZ(4.9, 0.27), 0.1],
    [4.35, cap(4, 0.25), capZ(4, 0.26), 0.05],
    [1.9, nape.rx + 0.36, nape.rz + 0.36, 0.15],
  ];
  const arcs = fall.map(() => FALL_ARC);
  if (style === "long") {
    fall.push([-0.6, nape.rx + 0.15, nape.rz + 0.2, 0.15], [-2.7, nape.rx - 0.45, nape.rz - 0.15, 0.15]);
    arcs.push((70 / 180) * Math.PI, (55 / 180) * Math.PI);
  }
  head.frontLoft(hair, fall, arcs, 8, [0, Math.PI, 0]);
  if (!covered) lowSideLocks(head, hair, rings, SIDE_LOCK_END[style] ?? SIDE_LOCK_END.short);
  const back = -capZ(4.5, 0.3);
  const tie = tone(hair, -0.18);
  if (style === "ponytail") {
    // Tied high at the back and hanging a little away from the neck, in two pieces that swing (see swingBraids).
    head.loft(tie, [[4.2, 0.62, 0.62], [4.75, 0.62, 0.62]], 6, 0, 0, back - 0.25);
    const root = new Part(head.joint, 0, 4.45, back - 0.35);
    root.loft(hair, [[0.15, 0.55, 0.55, 0], [-1.1, 0.78, 0.74, -0.35], [-1.9, 0.8, 0.75, -0.5], [-2.45, 0.72, 0.7, -0.58]]);
    const end = new Part(root.joint, 0, -2.1, -0.55);
    end.loft(hair, [[0.25, 0.74, 0.72, 0], [-1.2, 0.62, 0.6, -0.12], [-2.5, 0.42, 0.4, 0.02], [-3.4, 0.2, 0.2, 0.15]]);
    hang(root, end, 0);
  } else if (style === "bun" && !covered) {
    head.ball(hair, 1.45, 0, 5.9, back + 0.1, 1);
    // The band round its foot, where it meets the head.
    head.ball(tie, 1, 0, 5.05, back + 0.35, 0, [1.05, 0.45, 0.8]);
  } else if (style === "braids" || style === "frontBraids") {
    // Two braids from behind the ears, banded at the ends: down the back (braids), or forward over the
    // shoulders and down the chest (front braids). Each hangs in two pieces, jointed at the root and over
    // the shoulder, so it can swing (see swingBraids). They are laid out in the torso's units, not the
    // head's, so they clear the jaw, the shoulder and the arm whatever the head size, the shoulders and the
    // build: from behind the ear (outside the widest of the jaw), to a point above the shoulder and clear of
    // the top of the arm, then down the chest or the back, inside the arm.
    const front = style === "frontBraids";
    const k = BIG_HEAD * m.head;
    const neckY = 6 + headLift();
    let jaw = ringAt(rings, 3).rx - 0.15;
    for (let y = 0.6; y <= 2.6; y += 0.4) jaw = Math.max(jaw, ringAt(rings, y).rx + 0.05);
    const shoulderX = 4.05 * m.shoulders + 0.45;
    const armIn = shoulderX - 1.32 * ((1 + m.girth) / 2);
    for (const s of [-1, 1]) {
      const from = new THREE.Vector3(s * jaw * k, neckY + 2.6 * k, -1.1 * k);
      const inside = Math.min(3.2, Math.max(2.1, armIn - 0.75));
      const over = front
        ? new THREE.Vector3(s * Math.min(from.x * s - 0.2, shoulderX), 7.1, 1.6 * m.girth + 0.75)
        : new THREE.Vector3(s * Math.min(from.x * s - 0.3, inside + 0.3), 6.9, -(1.6 * m.girth + 0.8));
      const down = front
        ? new THREE.Vector3(s * inside, 7.1 - 3.9, 2.25 * m.girth + 0.65)
        : new THREE.Vector3(s * inside, 6.9 - 3.9, -(2.05 * m.girth + 0.65));
      const root = new Part(head.joint, from.x / k, (from.y - neckY) / k, from.z / k);
      root.joint.scale.setScalar(1 / k);
      const upper = over.clone().sub(from);
      aimDown(root.skin, upper);
      root.loft(hair, plait(0.35, -upper.length() - 0.3, 0, 0, 0.6));
      const end = new Part(root.joint, upper.x, upper.y, upper.z);
      const lower = down.clone().sub(over);
      const len = lower.length();
      aimDown(end.skin, lower);
      end.loft(hair, plait(0.3, -len, 0, 0, 0.55, 0.42));
      end.loft(tie, [[-len + 0.35, 0.52, 0.52], [-len + 0.7, 0.52, 0.52]]);
      hang(root, end, s, front ? 1 : -1);
    }
  }
}

/**
 * A long wizard's beard from under the chin down the chest, laid out like the braids in the torso's units so it
 * clears the chest however stout the hero: forward, then down, in two pieces that swing (see swingBraids), wide
 * and flat, tapering to a point. Its top is inside the jaw's beard (`w` wide across the cheeks, in the head's
 * units), which carries on down past the chin to meet it, so it grows out of that with no edge showing.
 */
function lowWizardBeard(head: Part, c: string, rings: readonly Ring[], chinY: number, w: number) {
  const k = BIG_HEAD * m.head;
  const neckY = 6 + headLift();
  const g = m.girth;
  const chin = ringAt(rings, chinY);
  const from = new THREE.Vector3(0, neckY + (chinY - 0.35) * k, (chin.dz + 0.35) * k);
  const mid = new THREE.Vector3(0, Math.min(from.y - 2.6, 4.6), 2.15 * g + 1.25);
  const tip = new THREE.Vector3(0, mid.y - 3.4, 2.25 * g + 1.1);
  const root = new Part(head.joint, 0, (from.y - neckY) / k, from.z / k);
  root.joint.scale.setScalar(1 / k);
  const upper = mid.clone().sub(from);
  aimDown(root.skin, upper);
  const a = upper.length();
  // As wide at the top as the jaw's beard where it meets it (in the body's units, not the head's), narrowing to the point.
  const wb = w * k;
  root.loft(c, [[0.4, wb * 0.8, 0.95], [-a * 0.35, wb * 0.85, 1.0], [-a * 0.7, wb * 0.75, 0.95], [-a - 0.3, wb * 0.62, 0.85]], 8);
  // An amulet is worn over it, where it would otherwise be hidden (see lowAmulet).
  beardFront = { part: root, at: [0, -a * 0.5, 1.0] };
  const end = new Part(root.joint, upper.x, upper.y, upper.z);
  const lower = tip.clone().sub(mid);
  aimDown(end.skin, lower);
  const b = lower.length();
  end.loft(c, [[0.3, wb * 0.62, 0.85], [-b * 0.35, wb * 0.5, 0.75], [-b * 0.7, wb * 0.3, 0.55], [-b, 0.15, 0.15, 0.25]], 8);
  hang(root, end, 0, 1);
}

/**
 * Hang a length of hair in two jointed pieces, to swing as the figure moves. `side` staggers its idle stir;
 * `drape` is a braid lying over a shoulder and down the chest, which can lift off them but not swing into them.
 */
function hang(root: Part, end: Part, side: number, drape: Drape = 0, leg?: THREE.Object3D, fence?: Fence) {
  extraParts.push(root, end);
  braids.push({ root, end, side, drape, leg, fence, x: 0, vx: 0, z: 0, vz: 0, ex: 0, evx: 0, ez: 0, evz: 0, last: -1 });
}

/** Turn a part's meshes, drawn hanging straight down, to hang along `dir` instead. */
function aimDown(skin: THREE.Group, dir: THREE.Vector3) {
  skin.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.clone().normalize());
}

/** The rings of a plaited length of hair from `y0` down to `y1`, leaning forward from `dz0` to `dz1`: fat and thin by turns. */
function plait(y0: number, y1: number, dz0: number, dz1: number, r: number, rEnd = r): Ring[] {
  const out: Ring[] = [];
  const n = 8;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const rr = (r + (rEnd - r) * t) * (i % 2 ? 0.8 : 1);
    out.push([y0 + (y1 - y0) * t, rr, rr, dz0 + (dz1 - dz0) * t]);
  }
  return out;
}

/**
 * What a sash's end may not swing into: where its two pieces hang from (in the torso's frame), how long each is,
 * and the body's section at a height `y` as an ellipse about the torso's axis (half-widths across and front to
 * back, and how far forward its middle is).
 */
interface Fence {
  at: Pt;
  lengths: [number, number];
  section(y: number): [rx: number, rz: number, dz: number];
}

/** The direction a piece hangs when it is turned `x` about the across axis and `z` about the front-to-back one. */
function hangDir(x: number, z: number, out: THREE.Vector3): THREE.Vector3 {
  return out.set(Math.sin(z), -Math.cos(z) * Math.cos(x), -Math.cos(z) * Math.sin(x));
}
const _hang = new THREE.Vector3();
/** How far inside a section a point is: over 0 when it is within it (1 at its middle), 0 or under outside. */
function sunk(fence: Fence, x: number, y: number, z: number): number {
  const [rx, rz, dz] = fence.section(y);
  return 1 - Math.hypot(x / rx, (z - dz) / rz);
}

/** Where hair hangs against the body: 0 free (a ponytail), 1 down the chest, -1 down the back. */
type Drape = 0 | 1 | -1;

/** A braid's (or a ponytail's) two joints, and the springs that swing them: the root's angles and speeds, then the end's. */
interface Braid {
  root: Part;
  end: Part;
  side: number;
  drape: Drape;
  /** The thigh it hangs beside, on the outside of it (a sash's end): pushed ahead and out by it, never through it. */
  leg?: THREE.Object3D;
  /** The body (a coat's skirts, the hips and thighs) it hangs against, which it may not swing into. */
  fence?: Fence;
  x: number;
  vx: number;
  z: number;
  vz: number;
  ex: number;
  evx: number;
  ez: number;
  evz: number;
  last: number;
}
/** Set by makeFigure for the figure being built: parts hung on others outside the rig (braids), and the braids to swing. */
let extraParts: Part[] = [];
let braids: Braid[] = [];
/**
 * How many times longer than CAST a spell takes the figure being built (set by makeFigure, and by a rig carrying
 * an open book): the hand waved over the pages is slow and deliberate, so a book's cast is played slower, the
 * spell leaving as much later.
 */
let castPace = 1;
const BOOK_CAST_PACE = 2;
/** A townsperson's face and hair, picked for them from a name (see faceFor): what a hero chooses for themselves. */
type Face = Pick<Appearance, "headShape" | "ears" | "hairStyle" | "eyes" | "nose" | "mustache" | "beard"> & { skin?: string; hair?: string };
/** Set by makeFigure for the figure being built: a townsperson's or an enemy's own face, or null (a hero has `chosen`; beasts neither). */
let face: Face | null = null;
/** The kinds that are townsfolk, each given a face of their own (see faceFor). */
const TOWNSFOLK = /^(npc|dealer|regular_|salesman_|keeper_)/;
/** The enemies drawn as people, each given a face of its own by its id (see faceFor), so no two in a fight are twins. */
const FACED_FOES = new Set(["bandit", "brute", "archer", "cultist", "acolyte", "cutthroat", "gunner", "fanatic", "dark_knight"]);
/** Of those, the living raiders, who also get their own skin, hair colour and facial hair; the drowned and the stone keep their look's. */
const COLOURED_FOES = new Set(["bandit", "brute", "archer", "cutthroat", "gunner", "fanatic"]);
/** Whether a kind's figure picks its face from a key (makeFigure's `face`): townsfolk and the enemies drawn as people. */
export const hasOwnFace = (kind: string) => TOWNSFOLK.test(kind) || FACED_FOES.has(kind);
/** Skin tones and hair colours a townsperson may have: the everyday ones, not the painted. */
const TOWN_SKIN = SKIN_TONES.slice(0, 8);
const TOWN_HAIR = HAIR_COLORS.slice(0, 9);

/**
 * A face for a townsperson, the same every time for the same `key` (their id, or their kind for one who is always
 * the same person): head shape, ears, hair, eyes and nose. With `colours` (a generic villager), their skin and
 * hair colour too, and a mustache or beard on some; a named one keeps the colouring and facial hair their look gives.
 */
function faceFor(key: string, colours: boolean): Face {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  const next = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
  const pick = <T extends { id: string }>(list: readonly T[]): T["id"] => list[Math.floor(next() * list.length)].id;
  const o = APPEARANCE_OPTIONS;
  // The eyes townsfolk are drawn with: the first six there were, so each keeps the eyes they had.
  const TOWN_EYES: readonly string[] = ["round", "big", "beady", "narrow", "sleepy", "fierce"];
  const f: Face = {
    headShape: pick(o.headShape),
    ears: pick(o.ears),
    hairStyle: pick(o.hairStyle),
    // (Not a patch: that is a hero's choice. Picked from the same six as ever, so each keeps the eyes they had.)
    eyes: pick(o.eyes.filter((e) => TOWN_EYES.includes(e.id))),
    // (From the noses there were before the rounded one, so each keeps the nose they had.)
    nose: pick(o.nose.filter((n) => n.id !== "rounded")),
    // A villager may have a mustache, a beard or both; a named townsperson has only what their look gives them.
    mustache: !colours || next() < 0.6 ? "none" : pick(o.mustache),
    // (From the beards there were before big chops, so each keeps the beard they had.)
    beard: !colours || next() < 0.65 ? "none" : pick(o.beard.filter((b) => b.id !== "bigChops")),
  };
  if (colours) {
    f.skin = TOWN_SKIN[Math.floor(next() * TOWN_SKIN.length)];
    f.hair = TOWN_HAIR[Math.floor(next() * TOWN_HAIR.length)];
  }
  return f;
}

/** How high above the hips a long coat's skirts are hinged, in the torso's units: at the hip joints, so each turns with its leg. */
const SKIRT_PIVOT = 0.15;
/** How much of its leg's swing a long coat's skirt follows: all of it, or the leg strides out through the cloth. */
const SKIRT_FOLLOW = 1;
/** How far a long coat's skirts stand off the legs, so a bent knee stays inside the cloth. */
const SKIRT_EASE = 0.18;
/** Set by makeFigure for the figure being built: its kind (a hero's class), for the rules that go by it. */
let figureKind = "";
/** Set by makeFigure for the figure being built: a long coat's two skirts, each folded at the knee, and the leg each swings with. */
let skirts: { joint: THREE.Object3D; thigh: THREE.Object3D; fold: THREE.Object3D; shin: THREE.Object3D }[] = [];
/** How much of the knee's bend the lower piece of a long coat's skirt follows: cloth bends less than a leg. */
const FOLD_FOLLOW = 0.6;
/** How far down a long coat's hem hangs, in the torso's units, for legs of the usual length: a little below the knee. Longer or shorter legs move it with the knee (see coatHem). */
const COAT_HEM = -3.7;
/** The hem of a long coat on the figure being built: as far below its knee as the legs are long, so it always folds at the knee. */
const coatHem = () => COAT_HEM * m.legs;
/** How far a long coat's upper and lower skirt pieces overlap above and below the knee, so a bend opens no gap. */
const FOLD_OVERLAP = 0.7;
/** Set by makeFigure for the figure being built: eyes that light only while a spell is cast (see Look.glowOnCast). */
let castEyes: THREE.Object3D[] = [];
/**
 * Set by makeFigure for the figure being built: a townsperson, whose face can talk and blink. Its mouth is a part of
 * its own (`mouths`), opened and shut as it speaks, and each eye has a lid (`lids`), shown for the blink of an eye.
 */
let talkFace = false;
let mouths: THREE.Object3D[] = [];
let lids: THREE.Object3D[] = [];
/** Set by makeFigure for the figure being built: the loose pupil of each googly eye (see rollGooglies). */
let googlies: Googly[] = [];

/**
 * A googly eye's pupil: a disc laid on the face (a part of its own on the head) that rolls loose in its white, as
 * the plastic one does, pulled down by gravity, left behind as the head moves and turns, and bounced off the rim.
 */
interface Googly {
  part: Part;
  rings: readonly Ring[];
  /** The middle of the white, in the head's space, and how far the pupil's middle may go from it across and up or down. */
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  /** Where the pupil's middle is from the white's, in the head's space. */
  du: number;
  dv: number;
  /** The pupil as built (at the white's middle), to slide over the face: see fitGoogly. Null until it is built. */
  drawn: { pos: THREE.BufferAttribute; geo: THREE.BufferGeometry; xy: Float32Array; lift: Float32Array; corner: Uint16Array; z: Float32Array; at: [number, number] } | null;
  /** Its middle and its speed in the world, and the white's middle in the world last frame. */
  at: THREE.Vector3;
  vel: THREE.Vector3;
  eye: THREE.Vector3;
  placed: boolean;
}

/** Gravity on a googly eye's pupil, in the head's units a second squared: about what a swing feels (DANGLE_GRAVITY). */
const GOOGLY_GRAVITY = 80;
/** How much of its speed across the white a pupil loses a second, rubbing on it. */
const GOOGLY_DRAG = 2.5;
/** How much of its speed into the rim a pupil keeps, bounced back off it, and of its speed along the rim as it bounces. */
const GOOGLY_BOUNCE = 0.55;
const GOOGLY_SLIDE = 0.9;
const _gq = new THREE.Quaternion();
const _gqInv = new THREE.Quaternion();
const _gs = new THREE.Vector3();
const _gp = new THREE.Vector3();
const _gEye = new THREE.Vector3();
const _gEyeAt = new THREE.Vector3();
const _gEyeVel = new THREE.Vector3();
const _gRel = new THREE.Vector3();
const _gOff = new THREE.Vector3();

/** Once a googly pupil is built: what it needs to slide over the face. Each corner keeps how far it lies proud of the face under it. */
function fitGoogly(g: Googly) {
  const mesh = g.part.skin.children.find((o): o is THREE.Mesh => o instanceof THREE.Mesh);
  if (!mesh) return;
  const geo = mesh.geometry;
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  // The corners stand on fewer points of the face (a front corner and its back share one): find each once.
  const points = new Map<string, number>();
  const xy: number[] = [];
  const corner = new Uint16Array(pos.count);
  const lift = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    const key = `${Math.round(x * 1e4)},${Math.round(y * 1e4)}`;
    let at = points.get(key);
    if (at === undefined) {
      at = xy.length / 2;
      points.set(key, at);
      xy.push(x, y);
    }
    corner[i] = at;
    lift[i] = z - faceZ(g.rings, x, y);
  }
  pos.setUsage(THREE.DynamicDrawUsage);
  geo.computeBoundingSphere();
  // Room for wherever it rolls in the white.
  if (geo.boundingSphere) geo.boundingSphere.radius += Math.max(g.rx, g.ry) + 0.1;
  g.drawn = { pos, geo, xy: new Float32Array(xy), lift, corner, z: new Float32Array(xy.length / 2), at: [0, 0] };
  showGoogly(g);
}

/** Lay the pupil on the face where it now is: each corner moved across and up, and onto the face there (it bends over the head's facets). */
function showGoogly(g: Googly) {
  const d = g.drawn;
  if (!d || (Math.abs(d.at[0] - g.du) < 1e-3 && Math.abs(d.at[1] - g.dv) < 1e-3)) return;
  d.at = [g.du, g.dv];
  for (let k = 0; k < d.z.length; k++) d.z[k] = faceZ(g.rings, d.xy[2 * k] + g.du, d.xy[2 * k + 1] + g.dv);
  for (let i = 0; i < d.pos.count; i++) {
    const k = d.corner[i];
    d.pos.setXYZ(i, d.xy[2 * k] + g.du, d.xy[2 * k + 1] + g.dv, d.z[k] + d.lift[i]);
  }
  d.pos.needsUpdate = true;
  d.geo.computeVertexNormals();
}

/**
 * Roll each googly pupil about its white for `dt` seconds. It is a weight loose in the world (so it keeps its
 * speed as the head moves under it, and gravity pulls it down whichever way the head is turned), held flat on the
 * face and within the white's rim, off which it bounces. A first frame, or a jump across the map, puts it at rest
 * at the bottom of the white.
 */
function rollGooglies(list: Googly[], dt: number, top: THREE.Object3D) {
  top.updateWorldMatrix(true, true);
  for (const g of list) {
    const joint = g.part.joint;
    joint.matrixWorld.decompose(_gp, _gq, _gs);
    const scale = _gs.x || 1;
    _gqInv.copy(_gq).invert();
    _gEye.set(g.cx, g.cy, faceZ(g.rings, g.cx, g.cy)).applyMatrix4(joint.matrixWorld);
    if (!g.placed || dt <= 0 || _gEye.distanceTo(g.eye) > 30 * scale) {
      // At rest, straight down the white from its middle as the head is turned.
      _gOff.set(0, -1, 0).applyQuaternion(_gqInv);
      const k = Math.hypot(_gOff.x / g.rx, _gOff.y / g.ry);
      [g.du, g.dv] = k > 1e-6 ? [_gOff.x / k, _gOff.y / k] : [g.du, g.dv];
      g.at.copy(_gOff.set(g.du, g.dv, 0).applyQuaternion(_gq).multiplyScalar(scale).add(_gEye));
      g.vel.set(0, 0, 0);
      g.eye.copy(_gEye);
      g.placed = true;
      showGoogly(g);
      continue;
    }
    _gEyeVel.subVectors(_gEye, g.eye).divideScalar(dt);
    // A few small steps, the white carried along from last frame's place to this one's.
    const steps = Math.min(8, Math.max(1, Math.ceil(dt * 240)));
    const h = dt / steps;
    const keep = Math.exp(-GOOGLY_DRAG * h);
    for (let i = 1; i <= steps; i++) {
      _gEyeAt.copy(g.eye).lerp(_gEye, i / steps);
      // Pulled down, and slowed as it rubs on the white (by its speed across the white, not through the world).
      g.vel.y -= GOOGLY_GRAVITY * scale * h;
      g.vel.sub(_gEyeVel).multiplyScalar(keep).add(_gEyeVel);
      g.at.addScaledVector(g.vel, h);
      // Into the head's space, from the white's middle: held flat on the face, and inside the rim.
      _gOff.subVectors(g.at, _gEyeAt).applyQuaternion(_gqInv).divideScalar(scale);
      _gRel.subVectors(g.vel, _gEyeVel).applyQuaternion(_gqInv).divideScalar(scale);
      _gOff.z = 0;
      _gRel.z = 0;
      const out = Math.hypot(_gOff.x / g.rx, _gOff.y / g.ry);
      if (out > 1) {
        _gOff.x /= out;
        _gOff.y /= out;
        // Off the rim: its speed out through the rim turned back (some of it), along the rim kept (most of it).
        let nx = _gOff.x / (g.rx * g.rx);
        let ny = _gOff.y / (g.ry * g.ry);
        const n = Math.hypot(nx, ny) || 1;
        [nx, ny] = [nx / n, ny / n];
        const into = _gRel.x * nx + _gRel.y * ny;
        if (into > 0) {
          const [tx, ty] = [_gRel.x - into * nx, _gRel.y - into * ny];
          _gRel.set(tx * GOOGLY_SLIDE - into * GOOGLY_BOUNCE * nx, ty * GOOGLY_SLIDE - into * GOOGLY_BOUNCE * ny, 0);
        }
      }
      g.du = _gOff.x;
      g.dv = _gOff.y;
      g.at.copy(_gOff.applyQuaternion(_gq).multiplyScalar(scale).add(_gEyeAt));
      g.vel.copy(_gRel.applyQuaternion(_gq).multiplyScalar(scale).add(_gEyeVel));
    }
    g.eye.copy(_gEye);
    showGoogly(g);
  }
}
/** The front of a long (wizard's) beard on the figure being built, if it has one: where an amulet goes. */
let beardFront: { part: Part; at: Pt } | null = null;

/**
 * Swing the braids and ponytails: each joint is a damped spring. The root is pulled back on the march, side to side with
 * the stride and back in a strike, with a little idle stir; the end is flung by how fast the root moves, so
 * it lags and whips after it.
 */
function swingBraids(list: Braid[], a: Anim) {
  for (const b of list) {
    const dt = b.last < 0 ? 0 : Math.min(0.05, Math.max(0, a.t - b.last));
    b.last = a.t;
    const still = a.lying || a.sitting > 0.5 || a.floor > 0.5;
    const s = b.side;
    // A ponytail swings back on the march; a braid over the shoulder is bounced up off it on each step.
    // Draped on the body, it is bounced off it on each step (forward off the chest, back off the back).
    const tx = still ? 0 : b.drape ? -b.drape * (0.1 * Math.abs(a.swing) + 0.35 * a.strike + 0.02 * (1 + Math.sin(a.t * 1.7 + s))) : 0.22 * Math.abs(a.swing) + 0.45 * a.strike + 0.035 * Math.sin(a.t * 1.7 + s);
    const tz = still ? 0 : b.drape ? 0.15 * a.swing - s * 0.05 : 0.2 * a.swing + 0.03 * Math.sin(a.t * 1.3 + s * 2);
    const spring = (at: number, v: number, goal: number, k: number, damp: number) => {
      const nv = v + (-(at - goal) * k - v * damp) * dt;
      return [at + nv * dt, nv] as const;
    };
    [b.x, b.vx] = spring(b.x, b.vx, tx, 70, 6);
    [b.z, b.vz] = spring(b.z, b.vz, tz, 70, 6);
    [b.ex, b.evx] = spring(b.ex, b.evx, -b.vx * 0.09, 95, 5);
    [b.ez, b.evz] = spring(b.ez, b.evz, -b.vz * 0.09, 95, 5);
    if (b.drape) {
      // The body stops it: tipping toward it (forward for a braid down the back, back for one down the
      // chest) would push it into the body, and outward (toward the side it hangs on) into the arm. It stops
      // dead there, and swings back out.
      const d = b.drape;
      if (d * b.x > 0) [b.x, b.vx] = [0, d * b.vx > 0 ? 0 : b.vx];
      if (s * b.z > 0) [b.z, b.vz] = [0, s * b.vz > 0 ? 0 : b.vz];
      if (d * b.ex > 0) [b.ex, b.evx] = [0, d * b.evx > 0 ? 0 : b.evx];
      if (s * b.ez > 0.04) [b.ez, b.evz] = [s * 0.04, s * b.evz > 0 ? 0 : b.evz];
    }
    if (b.leg) {
      // The thigh swings under it: forward (its angle falling) it shoves the end ahead of it and out to the
      // side; back, it falls away and the end swings free. Neither piece may swing in toward the leg.
      const front = b.leg.rotation.x + 0.12;
      const out = 0.05 + 0.35 * Math.max(0, -b.leg.rotation.x);
      if (b.x > front) [b.x, b.vx] = [front, Math.min(0, b.vx)];
      if (b.x + b.ex > front + 0.08) [b.ex, b.evx] = [front + 0.08 - b.x, Math.min(0, b.evx)];
      if (b.z < out) [b.z, b.vz] = [out, Math.max(0, b.vz)];
      if (b.z + b.ez < out) [b.ez, b.evz] = [out - b.z, Math.max(0, b.evz)];
    }
    if (b.fence) {
      // A sash's end is stopped by the coat or the legs it hangs over: whichever of its two pieces is inside the
      // body is swung out (and then the lower one, if it is still), a step at a time, its speed lost where it
      // is stopped, so it rides over the cloth instead of sinking into it.
      const f = b.fence;
      const [x0, y0, z0] = f.at;
      for (let i = 0; i < 24; i++) {
        const d1 = hangDir(b.x, b.z, _hang);
        const [x1, y1, z1] = [x0 + f.lengths[0] * d1.x, y0 + f.lengths[0] * d1.y, z0 + f.lengths[0] * d1.z];
        const d2 = hangDir(b.x + b.ex, b.z + b.ez, _hang);
        const [x2, y2, z2] = [x1 + f.lengths[1] * d2.x, y1 + f.lengths[1] * d2.y, z1 + f.lengths[1] * d2.z];
        const upper = Math.min(sunk(f, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), sunk(f, x1, y1, z1));
        const lower = Math.min(sunk(f, (x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2), sunk(f, x2, y2, z2));
        // (Never out past a third of a turn, whatever is in the way.)
        if (upper > -0.02 && b.z < 0.6) {
          b.z += 0.05;
          b.vz = Math.max(0, b.vz);
        } else if (lower > -0.02 && b.ez < 0.6) {
          b.ez += 0.05;
          b.evz = Math.max(0, b.evz);
        } else break;
      }
    }
    b.root.joint.rotation.set(b.x, 0, b.z);
    b.end.joint.rotation.set(b.ex, 0, b.ez);
  }
}

/**
 * Ears of each kind at the sides of the head, `x` out from its middle. Pointed ones reach up through the hair;
 * under a hat or helm (`covered`) they are cut shorter.
 */
function lowEars(head: Part, c: string, kind: string, x: number, covered: boolean) {
  for (const s of [-1, 1]) {
    switch (kind) {
      case "wide":
        // Standing out from the head, fanned back.
        head.shape(c, [[s * x, 3.75, 0.15], [s * x, 2.25, 0.15], [s * x, 3.65, -0.65], [s * x, 2.35, -0.6], [s * (x + 1.05), 3.95, -0.55], [s * (x + 1.15), 2.55, -0.65], [s * (x + 0.95), 3.35, -0.95]]);
        break;
      case "thin":
        head.ball(c, 0.8, s * x, 3, -0.15, 0, [0.3, 0.95, 0.45]);
        break;
      case "tall":
        head.ball(c, 0.8, s * x, 3.2, -0.15, 0, [0.42, 1.45, 0.7]);
        break;
      case "pointy": {
        // Long and swept up and back to a point.
        const tip = covered ? 4.2 : 5.1;
        head.shape(c, [[s * x, 3.7, 0.1], [s * x, 2.3, 0.1], [s * x, 2.4, -0.6], [s * x, 3.6, -0.75], [s * (x + 0.45), 3.2, -0.3], [s * (x + 0.6), tip, -1.45], [s * (x + 0.35), tip - 0.45, -1.3]]);
        break;
      }
      default:
        head.ball(c, 0.8, s * x, 3, -0.15, 0, [0.45, 0.95, 0.85]);
    }
  }
}

/**
 * An inlay on the face: an ellipse `rx` by `ry` about (`cx`, `cy`), laid on the head's own faceted surface
 * (`rings`) `lift` proud of it. The head is an eight-sided loft, and an eye sits across the crease between its
 * front facets; a ball there sinks into one facet and floats off the other, and its outline comes adrift of it.
 * An inlay follows the facets (it holds points over its middle as well as round its rim, so it bends over the
 * crease instead of bridging under it). `clip` reshapes the rim: it returns the height a point should be at.
 */
function inlayPoints(rings: readonly Ring[], cx: number, cy: number, rx: number, ry: number, lift: number, clip?: (x: number, y: number) => number): Pt[] {
  const pts: Pt[] = [];
  for (const k of [1, 0.6, 0.25]) {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const x = cx + Math.cos(a) * rx * k;
      let y = cy + Math.sin(a) * ry * k;
      if (clip) y = clip(x, y);
      const z = faceZ(rings, x, y);
      pts.push([x, y, z + lift]);
      // Its back, well inside the head, so it is solid and never shows an edge.
      if (k === 1) pts.push([x, y, z - 0.3]);
    }
  }
  const mid = clip ? clip(cx, cy) : cy;
  pts.push([cx, mid, faceZ(rings, cx, mid) + lift]);
  return pts;
}

/**
 * The eyes (and brows over them) of each kind, on a head of these `rings`. Each is ink laid on the face (see
 * inlayPoints) with no outline of its own, since it is the outline's colour; its catchlight and a sleepy lid are
 * laid flat over it, so each shades as one colour rather than as a faceted ball. The brows are laid on the face
 * the same way, each over a dark band that is its outline.
 */
/** How wide and tall (half of each) each kind of eye is drawn by lowEyes: what a lid has to cover. */
/** Each kind of eye's half-width and half-height, roughly: what a blinking lid has to cover. */
const EYE_SIZE: Record<string, [number, number]> = {
  big: [0.55, 0.8], beady: [0.3, 0.3], narrow: [0.5, 0.3], round: [0.42, 0.62], sleepy: [0.45, 0.5], fierce: [0.42, 0.62],
  lashed: [0.45, 0.6], glancing: [0.45, 0.62], lashes: [0.4, 0.55], startled: [0.45, 0.47], drowsy: [0.37, 0.37], square: [0.49, 0.47],
  almond: [0.5, 0.5], doe: [0.47, 0.57], arched: [0.45, 0.69], googly: [0.47, 0.5],
};

/**
 * An eye with a colour: the plain dark eye's shape, its middle filled with the iris colour `iris` (a shade darker,
 * to sit in the eye rather than glow on it), and a dark pupil in that, each a little prouder than the one under it
 * (see inlayPoints). No whites: a white round a coloured middle reads as a stare. Every layer is cut to the eye
 * (and by `clip`, a sleepy or fierce lid).
 */
function colouredEye(head: Part, rings: readonly Ring[], x: number, y: number, rx: number, ry: number, iris: string, clip?: (px: number, py: number) => number) {
  const inEye = (px: number, py: number) => {
    const u = Math.min(1, Math.abs(px - x) / rx);
    const h = ry * Math.sqrt(1 - u * u) * 0.97;
    const c = Math.max(y - h, Math.min(y + h, py));
    return clip ? clip(px, c) : c;
  };
  const [ix, iy] = [rx - 0.09, ry - 0.09];
  head.inlay(OUTLINE, inlayPoints(rings, x, y, rx, ry, 0.07, clip));
  head.inlay(tone(iris, -0.06), inlayPoints(rings, x, y, ix, iy, 0.1, inEye));
  head.inlay(OUTLINE, inlayPoints(rings, x, y - iy * 0.05, ix * 0.45, iy * 0.45, 0.13, inEye));
}

/** A point on the face's front, `x` across and `y` up (head units). */
type P2 = [number, number];

/** How an eye is outlined (see eyeOutline): half its width, its height above and below its middle, and how square it is. */
interface EyeOutline {
  rx: number;
  up: number;
  down: number;
  /** 2 is an ellipse; more is squarer. */
  sq?: number;
  /** Turned this far (radians) so its outer corner is higher: an almond. */
  tilt?: number;
  /** Its bottom cut flat this far up from the lowest point, as a share of `down`. */
  flat?: number;
}

/**
 * The outline of an eye on side `s` round (`cx`, `cy`), counter-clockwise as seen from the front, grown by
 * `grow` all round: `rx` out from its middle, `up` above and `down` below, squarer as `sq` rises past 2.
 */
function eyeOutline(o: EyeOutline, cx: number, cy: number, s: number, grow = 0): P2[] {
  const e = 2 / (o.sq ?? 2);
  const [rx, up, down] = [o.rx + grow, o.up + grow, o.down + grow];
  const pts: P2[] = [];
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    let px = rx * Math.sign(c) * Math.abs(c) ** e;
    let py = (sn >= 0 ? up : down) * Math.sign(sn) * Math.abs(sn) ** e;
    if (o.flat) py = Math.max(py, -down * (1 - o.flat));
    if (o.tilt) [px, py] = [px * Math.cos(o.tilt) - py * Math.sin(o.tilt), px * Math.sin(o.tilt) + py * Math.cos(o.tilt)];
    pts.push([cx + s * px, cy + py]);
  }
  // Mirrored on the -x side, it runs clockwise: turned back.
  return s < 0 ? pts.reverse() : pts;
}

/** A circle (or ellipse) as a polygon, counter-clockwise. */
function ellipse2(cx: number, cy: number, rx: number, ry: number): P2[] {
  return Array.from({ length: 24 }, (_, i): P2 => [cx + Math.cos((i / 24) * Math.PI * 2) * rx, cy + Math.sin((i / 24) * Math.PI * 2) * ry]);
}

/** `poly` cut to the side of a line where `side` is not negative (Sutherland–Hodgman, one edge). */
function clipBy(poly: readonly P2[], side: (p: P2) => number): P2[] {
  const out: P2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const [da, db] = [side(a), side(b)];
    if (da >= 0) out.push(a);
    if (da >= 0 !== db >= 0) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

/** `poly` cut to inside the convex, counter-clockwise `within`. */
function clipTo(poly: readonly P2[], within: readonly P2[]): P2[] {
  let out = [...poly];
  for (let i = 0; i < within.length && out.length; i++) {
    const [a, b] = [within[i], within[(i + 1) % within.length]];
    out = clipBy(out, (p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));
  }
  return out;
}

/**
 * A convex shape `poly` laid on the face `lift` proud of it (an inlay, no outline): its rim and rings inside it
 * follow the head's facets, and its back is well inside the head so it is solid (as inlayPoints). Its edges are
 * cut into short steps and it is pinned to the face at rings close together, so where it lies across a fold
 * between two of the head's facets it bends there instead of sinking under the shape laid beneath it.
 */
function facePoly(head: Part, c: string, rings: readonly Ring[], shape: readonly P2[], lift: number) {
  if (shape.length < 3) return;
  const poly: P2[] = [];
  for (let i = 0; i < shape.length; i++) {
    const [a, b] = [shape[i], shape[(i + 1) % shape.length]];
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.06));
    for (let j = 0; j < steps; j++) poly.push([a[0] + ((b[0] - a[0]) * j) / steps, a[1] + ((b[1] - a[1]) * j) / steps]);
  }
  const mx = poly.reduce((n, p) => n + p[0], 0) / poly.length;
  const my = poly.reduce((n, p) => n + p[1], 0) / poly.length;
  const pts: Pt[] = [[mx, my, faceZ(rings, mx, my) + lift]];
  for (const k of [1, 0.8, 0.6, 0.4, 0.2]) {
    for (const [px, py] of poly) {
      const [x, y] = [mx + (px - mx) * k, my + (py - my) * k];
      const z = faceZ(rings, x, y);
      pts.push([x, y, z + lift]);
      if (k === 1) pts.push([x, y, z - 0.3]);
    }
  }
  head.inlay(c, pts);
}

/** A line along `path` on the face, `w` wide, `lift` proud: a lash, a lid's edge. */
function faceStroke(head: Part, c: string, rings: readonly Ring[], path: readonly P2[], w: number, lift: number) {
  for (let i = 0; i + 1 < path.length; i++) {
    const [a, b] = [path[i], path[i + 1]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    // Across it, and a little past each end so the pieces overlap at the bends.
    const [nx, ny] = [(-(b[1] - a[1]) / len) * (w / 2), ((b[0] - a[0]) / len) * (w / 2)];
    const [ex, ey] = [((b[0] - a[0]) / len) * (w / 3), ((b[1] - a[1]) / len) * (w / 3)];
    facePoly(head, c, rings, [[a[0] - ex - nx, a[1] - ey - ny], [b[0] + ex - nx, b[1] + ey - ny], [b[0] + ex + nx, b[1] + ey + ny], [a[0] - ex + nx, a[1] - ey + ny]], lift);
  }
}

/** The iris drawn when no eye colour is chosen: a dark brown. */
const DARK_IRIS = "#3b2722";
const EYE_WHITE = "#f7f3ec";

/**
 * The cartoon eyes, each kind on side `s` round (`x`, `y`): an outline, its white, an
 * iris of `iris` (looking a little to the figure's left, both the same way), a pupil, and the lids and lashes the
 * kind has. Returns false for a kind it does not draw.
 */
function sheetEye(head: Part, rings: readonly Ring[], kind: string, s: number, x: number, y: number, iris: string, skin: string): boolean {
  // How proud of the face each layer lies: far enough apart that none shows through the one over it.
  const L = { rim: 0.07, white: 0.1, iris: 0.13, pupil: 0.16, lid: 0.19, line: 0.21 };
  const pupil = tone(iris, -0.2);
  // Outward from the middle of the face, at angle `a` round the eye from its outer side (a = 0) over the top.
  const round = (o: EyeOutline, a: number, by = 0): P2 => [x + s * Math.cos(a) * (o.rx + by), y + Math.sin(a) * ((Math.sin(a) >= 0 ? o.up : o.down) + by)];
  const ticks = (o: EyeOutline, angles: number[], len = 0.17) => {
    for (const a of angles) faceStroke(head, OUTLINE, rings, [round(o, a, 0.04), round(o, a, 0.04 + len)], 0.07, L.line);
  };
  // An eye with whites: its outline, white and iris (cut to the white), and a pupil in the iris.
  const whiteEye = (o: EyeOutline, ix: number, iy: number, irx: number, iry: number, dot = 0.45) => {
    const white = eyeOutline(o, x, y, s);
    facePoly(head, OUTLINE, rings, eyeOutline(o, x, y, s, 0.07), L.rim);
    facePoly(head, EYE_WHITE, rings, white, L.white);
    facePoly(head, iris, rings, clipTo(ellipse2(x + ix, y + iy, irx, iry), white), L.iris);
    if (dot) facePoly(head, pupil, rings, clipTo(ellipse2(x + ix, y + iy, irx * dot, iry * dot), white), L.pupil);
    return white;
  };
  // A lid over the top of the eye down to a line through (x, `at`) dropping `slope` toward the outer corner, with
  // a dark edge along it reaching `past` beyond the eye at each side.
  const lid = (o: EyeOutline, at: number, slope: number, past: number, color: string) => {
    const lineY = (px: number) => at - slope * (s * (px - x)) / o.rx;
    facePoly(head, color, rings, clipBy(eyeOutline(o, x, y, s, 0.07), (p) => p[1] - lineY(p[0])), L.lid);
    const ends = [x - (o.rx + 0.07 + past), x + (o.rx + 0.07 + past)];
    faceStroke(head, OUTLINE, rings, [[ends[0], lineY(ends[0]) - (past ? 0.06 : 0)], [x, lineY(x)], [ends[1], lineY(ends[1]) - (past ? 0.06 : 0)]], 0.09, L.line);
  };
  // A single lash out from the eye at angle `a`, `len` long, swept `sweep` toward the outer corner at its tip.
  const lash = (o: EyeOutline, a: number, len: number, sweep = 0) => {
    const [bx, by] = round(o, a, 0.04);
    const [tx, ty] = round(o, a, 0.04 + len);
    faceStroke(head, OUTLINE, rings, [[bx, by], [tx + s * sweep, ty]], 0.07, L.line);
  };
  // Eyeliner: a thin line close under the eye the whole way from its inner corner to its outer.
  const under = (o: EyeOutline) => {
    const path: P2[] = [];
    for (let i = 0; i <= 10; i++) path.push(round(o, -Math.PI + 0.12 + ((Math.PI - 0.24) * i) / 10, 0.1));
    faceStroke(head, OUTLINE, rings, path, 0.055, L.line);
  };
  const glance = 0.09;
  switch (kind) {
    case "lashed": {
      // All iris, no white, under a heavy lash line over the top that runs on down the outer side, ending in a
      // lash swept out at the outer corner, and one short lash under it.
      const o: EyeOutline = { rx: 0.4, up: 0.55, down: 0.5, sq: 2.3 };
      facePoly(head, iris, rings, eyeOutline(o, x, y, s), L.iris);
      facePoly(head, pupil, rings, ellipse2(x + glance, y + 0.04, 0.14, 0.19), L.pupil);
      const arc: P2[] = [];
      for (let a = Math.PI - 0.15; a >= -0.3; a -= 0.3) arc.push(round(o, a, 0.06));
      faceStroke(head, OUTLINE, rings, arc, 0.11, L.line);
      lash(o, 0.35, 0.2, 0.08);
      lash(o, -0.75, 0.12, 0.04);
      return true;
    }
    case "glancing": {
      // A tall white with a big iris low and to one side of it, the white a crescent on the other; one lash out
      // from the top of the outer corner.
      const o: EyeOutline = { rx: 0.38, up: 0.55, down: 0.55 };
      whiteEye(o, glance, -0.07, 0.28, 0.4);
      lash(o, 0.55, 0.18, 0.07);
      return true;
    }
    case "lashes": {
      // Smaller than glancing, a rounder iris, two long lashes swept out over its outer half and a short one under.
      const o: EyeOutline = { rx: 0.35, up: 0.47, down: 0.47 };
      whiteEye(o, glance * 0.8, -0.03, 0.26, 0.31);
      lash(o, 1.0, 0.22, 0.08);
      lash(o, 0.55, 0.24, 0.1);
      lash(o, -0.6, 0.12, 0.04);
      return true;
    }
    case "startled": {
      // Round, the iris a ring round the pupil, sitting a little low in the white; one lash at the outer top.
      const o: EyeOutline = { rx: 0.38, up: 0.42, down: 0.4 };
      whiteEye(o, 0, -0.05, 0.24, 0.24, 0.5);
      lash(o, 0.6, 0.14, 0.05);
      return true;
    }
    case "sleepy": {
      // Round, half under a lid that drops toward the outer corner, two little lashes off the lid's outer end.
      const o: EyeOutline = { rx: 0.42, up: 0.44, down: 0.44 };
      whiteEye(o, glance * 0.5, -0.12, 0.29, 0.29);
      lid(o, y + 0.08, 0.1, 0, tone(skin, -0.1));
      const end: P2 = [x + s * (o.rx + 0.05), y + 0.08 - 0.12];
      for (const [dx, dy] of [[0.16, -0.06], [0.12, -0.16]]) faceStroke(head, OUTLINE, rings, [end, [end[0] + s * dx, end[1] + dy]], 0.06, L.line);
      return true;
    }
    case "drowsy": {
      // Small, mostly under a lid whose edge reaches on past the outer corner only, eyeliner under it.
      const o: EyeOutline = { rx: 0.3, up: 0.3, down: 0.3 };
      whiteEye(o, 0.03, -0.1, 0.2, 0.2);
      const lineY = y - 0.02;
      facePoly(head, tone(skin, -0.12), rings, clipBy(eyeOutline(o, x, y, s, 0.07), (p) => p[1] - lineY), L.lid);
      faceStroke(head, OUTLINE, rings, [[x - s * (o.rx + 0.07), lineY], [x + s * (o.rx + 0.17), lineY - 0.05]], 0.09, L.line);
      under(o);
      return true;
    }
    case "narrow": {
      // Half shut: a lash line arched over the lower half of a round iris, ending in a short wing at the outer
      // corner, with a lash under the outer corner.
      const disc = ellipse2(x + glance * 0.6, y - 0.08, 0.27, 0.27);
      facePoly(head, iris, rings, clipBy(disc, (p) => y + 0.02 - p[1]), L.iris);
      facePoly(head, pupil, rings, clipBy(ellipse2(x + glance * 0.6, y - 0.1, 0.12, 0.12), (p) => y + 0.02 - p[1]), L.pupil);
      const o: EyeOutline = { rx: 0.46, up: 0.16, down: 0.16 };
      const arc: P2[] = [];
      for (let a = Math.PI - 0.15; a >= 0.05; a -= 0.3) arc.push(round(o, a, 0));
      faceStroke(head, OUTLINE, rings, [...arc, [x + s * 0.58, y + 0.12]], 0.11, L.line);
      faceStroke(head, OUTLINE, rings, [[x + s * 0.3, y - 0.3], [x + s * 0.42, y - 0.4]], 0.06, L.line);
      return true;
    }
    case "square": {
      // A rounded square, the iris a little low and to one side, one lash up from its outer top corner.
      const o: EyeOutline = { rx: 0.42, up: 0.4, down: 0.4, sq: 5 };
      whiteEye(o, glance, -0.05, 0.25, 0.29);
      lash(o, 0.65, 0.16, 0.06);
      return true;
    }
    case "almond": {
      // Tipped up at the outer corner, two short lashes off its top there, and eyeliner under it.
      const o: EyeOutline = { rx: 0.43, up: 0.4, down: 0.36, tilt: 0.22 };
      whiteEye(o, glance, -0.02, 0.27, 0.3);
      lash(o, 0.75, 0.13, 0.05);
      lash(o, 0.4, 0.15, 0.07);
      under(o);
      return true;
    }
    case "doe": {
      // Round over a flatter bottom, mostly iris, lashes off its outer side, and eyeliner under it.
      const o: EyeOutline = { rx: 0.4, up: 0.5, down: 0.46, sq: 2.4, flat: 0.25 };
      whiteEye(o, glance * 0.7, -0.02, 0.31, 0.4);
      lash(o, 0.5, 0.16, 0.05);
      lash(o, 0.1, 0.15, 0.03);
      under(o);
      return true;
    }
    case "arched": {
      // A tall arch over a flat bottom, the iris low in it, two lashes off the top of the arch's outer slope.
      const o: EyeOutline = { rx: 0.38, up: 0.62, down: 0.3, sq: 2.2 };
      whiteEye(o, glance, -0.06, 0.27, 0.32);
      lash(o, 1.1, 0.15, 0.04);
      lash(o, 0.7, 0.17, 0.07);
      return true;
    }
    case "googly": {
      // A round white with a small pupil of the eye's colour loose in it, one lash on top. The pupil is a part of
      // its own, rolled about the white as the head moves (see rollGooglies).
      const o: EyeOutline = { rx: 0.4, up: 0.43, down: 0.43 };
      const white = eyeOutline(o, x, y, s);
      facePoly(head, OUTLINE, rings, eyeOutline(o, x, y, s, 0.07), L.rim);
      facePoly(head, EYE_WHITE, rings, white, L.white);
      const r = 0.14;
      const pupilPart = new Part(head.joint);
      facePoly(pupilPart, iris === DARK_IRIS ? OUTLINE : iris, rings, ellipse2(x, y, r, r), L.iris);
      extraParts.push(pupilPart);
      googlies.push({ part: pupilPart, rings, cx: x, cy: y, rx: o.rx - r - 0.03, ry: o.down - r - 0.03, du: 0, dv: 0, drawn: null, at: new THREE.Vector3(), vel: new THREE.Vector3(), eye: new THREE.Vector3(), placed: false });
      lash(o, Math.PI / 2 - 0.2, 0.16, 0.05);
      return true;
    }
  }
  return false;
}

/**
 * A brow's shape, from its inner end (u = 0) to its outer (u = 1): how much higher its outer end is than its inner
 * (`rise`, negative lower), how far its middle bows up (`arch`), its half-thickness (`th`), what share of that is
 * left at the outer end (`taper`), how much longer than the usual it is at each end (`len`), how far below the
 * usual it sits (`drop`), and whether its inner end runs on to meet the other brow (`join`).
 */
interface BrowShape {
  rise: number;
  arch: number;
  th: number;
  taper?: number;
  len?: number;
  drop?: number;
  join?: boolean;
}
const BROW_SHAPES: Record<string, BrowShape> = {
  natural: { rise: -0.14, arch: 0, th: 0.16 },
  arched: { rise: -0.12, arch: 0.17, th: 0.12, taper: 0.55 },
  thick: { rise: -0.1, arch: 0.02, th: 0.24, len: 0.08 },
  thin: { rise: -0.08, arch: 0.07, th: 0.075, taper: 0.7 },
  angry: { rise: 0.43, arch: 0, th: 0.19, drop: 0.2 },
  worried: { rise: -0.55, arch: 0.08, th: 0.14, drop: 0.02 },
  bushy: { rise: -0.22, arch: 0.16, th: 0.32, len: 0.16, taper: 1.15 },
  unibrow: { rise: -0.1, arch: 0.04, th: 0.17, join: true },
};

function lowEyes(head: Part, hair: string, kind: string, asleep: boolean, rings: readonly Ring[], bald = false, iris?: string, skin = "#f1c9a5", browKind = "natural", patch?: "right" | "left") {
  const y = 3.05;
  // A patch over one eye (the right is s = -1), the other eye as chosen.
  const patched = patch === "right" ? -1 : patch === "left" ? 1 : 0;
  if (patched) lowEyePatch(head, rings, patched, bald);
  const fierce = kind === "fierce";
  for (const s of [-1, 1]) {
    const x = s * (kind === "beady" ? 1.05 : 1.15);
    const glint = (gx: number, gy: number, r: number) => head.inlay("#ffffff", inlayPoints(rings, gx, gy, r, r, 0.1));
    // Round and big eyes are all one colour (the chosen eye colour, else the dark of the outline) with glints.
    const fill = iris ? tone(iris, -0.06) : OUTLINE;
    if (s === patched) {
      // Under the patch.
    } else if (asleep) {
      // Shut: a lid line, sagging a little in the middle.
      head.inlay(OUTLINE, inlayPoints(rings, x, y - 0.1, 0.5, 0.09, 0.07, (px, py) => py + 0.16 * ((px - x) / 0.5) ** 2));
    } else if (sheetEye(head, rings, kind, s, x, y, iris ?? DARK_IRIS, skin)) {
      // One of the cartoon eyes (see sheetEye).
    } else if (fierce && iris) {
      // A fierce eye with a colour: the colour round a dark pupil, cut level with the brow.
      const [rx, ry] = EYE_SIZE.fierce;
      colouredEye(head, rings, x, y, rx, ry, iris, (px: number, py: number) => Math.min(py, y + 0.3 + (s * px - 1.15) * 0.55));
    } else if (kind === "big") {
      head.inlay(fill, inlayPoints(rings, x, y + 0.05, 0.55, 0.8, 0.07));
      glint(x + 0.18, y + 0.35, 0.21);
      glint(x - 0.15, y - 0.27, 0.1);
    } else if (kind === "beady") {
      head.inlay(OUTLINE, inlayPoints(rings, x, y, 0.3, 0.3, 0.07));
    } else {
      // Round and fierce eyes. A fierce one is cut level with its brow, low at the inner corner.
      const clip = fierce ? (px: number, py: number) => Math.min(py, y + 0.3 + (s * px - 1.15) * 0.55) : undefined;
      head.inlay(fill, inlayPoints(rings, x, y, 0.42, 0.62, 0.07, clip));
      glint(x + 0.12, y + (fierce ? 0.1 : 0.22), 0.16);
    }
    // The brow, in its shape (natural over fierce eyes is the angry one), laid on the face in short pieces
    // along it so it can bow and taper, over a dark band a little larger all round: its outline, even on every
    // side (an outline shell shows only on the side turned from the viewer, a bar at one end and nothing over
    // the top).
    if (browKind === "none") continue;
    const b = browKind === "natural" && fierce ? BROW_SHAPES.angry : BROW_SHAPES[browKind] ?? BROW_SHAPES.natural;
    const half = 0.575 + (b.len ?? 0);
    const inner = b.join ? 0.02 : 1.2 - half;
    const outer = 1.2 + half;
    const by = y + (kind === "big" ? 1.02 : 0.9) - (b.drop ?? 0);
    const brow = (color: string, grow: number, lift: number) => {
      const n = b.join ? 12 : 8;
      // Along it from a little past its inner end to a little past its outer (by `grow`): where it is and how thick.
      const at = (i: number) => {
        const u = (i / n) * (1 + (2 * grow) / (outer - inner)) - grow / (outer - inner);
        const along = Math.min(1, Math.max(0, u));
        const px = s * (inner + u * (outer - inner));
        const py = by + b.rise * (along - 0.5) + b.arch * (1 - (2 * along - 1) ** 2);
        return { px, py, th: b.th * (1 - (1 - (b.taper ?? 1)) * along) + grow };
      };
      for (let i = 0; i < n; i++) {
        const pts: Pt[] = [];
        for (const { px, py, th } of [at(i), at(i + 1)]) {
          for (const dy of [-th, 0, th]) {
            const z = faceZ(rings, px, py + dy);
            pts.push([px, py + dy, z + lift]);
            if (dy !== 0) pts.push([px, py + dy, z - 0.3]);
          }
        }
        head.inlay(color, pts);
      }
    };
    brow(OUTLINE, 0.09, 0.06);
    brow(hair, 0, 0.14);
  }
}

/** The eye patch's cloth and its strap. */
const PATCH = "#1f1a1c";
const PATCH_STRAP = "#3a2a22";

/**
 * A patch over the eye on side `s` (-1 the right), laid on the face like an eye (see inlayPoints) and a little
 * larger, and its strap: from the patch's outer edge round the side of the head above the ear to the back, and from
 * its inner edge up across the brow to the far temple and on round, a loop that sits over the hair where there is
 * some (see crownOf).
 */
function lowEyePatch(head: Part, rings: readonly Ring[], s: number, bald: boolean) {
  const [x, y] = [s * 1.15, 3.05];
  // Flat along the top, under the brow, and rounded below: a patch, not a big dark eye. A stitched rim round it.
  const top = y + 0.5;
  head.inlay(tone(PATCH, 0.22), inlayPoints(rings, x, y - 0.02, 0.8, 0.84, 0.13, (_px, py) => Math.min(py, top + 0.08)));
  head.inlay(PATCH, inlayPoints(rings, x, y - 0.02, 0.7, 0.74, 0.17, (_px, py) => Math.min(py, top)));
  const over = bald ? rings : crownOf(rings);
  // The strap's height going round the head: `a` is the angle from straight ahead toward the patched side. Low
  // at the patch, level round the back above the ear, and steeply up across the brow to clear the other eye.
  const heightAt = (a: number): number => {
    if (a >= 0.62) return 3.4 + 0.55 * Math.min(1, (a - 0.62) / (Math.PI - 0.62));
    if (a >= 0.1) return 3.45;
    if (a >= -0.55) return 3.45 + (1.05 * (0.1 - a)) / 0.65;
    return 4.5 - (0.55 * (a + 0.55)) / (0.55 - Math.PI);
  };
  const pts: Pt[] = [];
  const steps = 28;
  for (let i = 0; i <= steps; i++) {
    // From just inside the patch, the long way round, back to just outside it.
    const a = 0.1 - ((2 * Math.PI - 0.52) * i) / steps;
    const turn = a < -Math.PI ? a + 2 * Math.PI : a;
    const h = heightAt(turn);
    const [px, pz] = surfaceAt(over, h, s * turn);
    pts.push([px + Math.sin(s * turn) * 0.08, h, pz + Math.cos(s * turn) * 0.08]);
  }
  // Each piece a round band laid over the head with no outline of its own, as the patch is: an outlined strap
  // came out as a string of beads, each piece edged in black.
  const r = 0.11;
  const along = new THREE.Vector3();
  const side = new THREE.Vector3();
  const up = new THREE.Vector3();
  for (let i = 0; i + 1 < pts.length; i++) {
    const [a, b] = [new THREE.Vector3(...pts[i]), new THREE.Vector3(...pts[i + 1])];
    along.subVectors(b, a).normalize();
    side.set(0, 1, 0).cross(along).normalize();
    up.crossVectors(along, side);
    const band: Pt[] = [];
    // A little past each end, so neighbouring pieces overlap round the bends.
    for (const [end, out] of [[a, -0.04], [b, 0.04]] as const) {
      for (let k = 0; k < 6; k++) {
        const t = (k / 6) * Math.PI * 2;
        const p = end.clone().addScaledVector(along, out).addScaledVector(side, Math.cos(t) * r).addScaledVector(up, Math.sin(t) * r);
        band.push([p.x, p.y, p.z]);
      }
    }
    head.inlay(PATCH_STRAP, band);
  }
}

/** Where a straight line out from the middle of a loft of `rings` (8-sided) at height `y`, `a` from +z toward +x, meets its side. */
function surfaceAt(rings: readonly Ring[], y: number, a: number): [number, number] {
  const pts = section(rings, 8, y);
  const [dx, dz] = [Math.sin(a), Math.cos(a)];
  let best = 0;
  for (let k = 0; k < pts.length; k++) {
    const [ax, az] = pts[k];
    const [bx, bz] = pts[(k + 1) % pts.length];
    const [ex, ez] = [bx - ax, bz - az];
    const den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-9) continue;
    const t = (ax * ez - az * ex) / den;
    const u = (ax * dz - az * dx) / den;
    if (u >= 0 && u <= 1 && t > best) best = t;
  }
  return [dx * best, dz * best];
}

/**
 * A rounded nose: the smallest solid round a run of little rounded lumps, each `[y, z, rx, ry, rz]` (where it is,
 * and how far it reaches across, up and down, and back and forth), from the bridge down to the tip, with a soft
 * nostril wing either side at its base (`wing`: where the right one is, and how big). Many faces, so it reads as
 * a nose, not a beak.
 */
function roundNose(head: Part, c: string, lumps: readonly (readonly [number, number, number, number, number])[], wing: readonly [x: number, y: number, z: number, r: number]) {
  const pts: Pt[] = [];
  for (const [y, z, rx, ry, rz] of lumps) {
    for (const up of [-0.7, 0, 0.7]) {
      const ring = Math.cos(up * (Math.PI / 2));
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        pts.push([Math.cos(a) * rx * ring, y + Math.sin(up * (Math.PI / 2)) * ry, z + Math.sin(a) * rz * ring]);
      }
    }
  }
  head.shape(c, pts);
  const [wx, wy, wz, wr] = wing;
  for (const s of [-1, 1]) head.ball(c, wr, s * wx, wy, wz, 1, [1, 0.8, 0.9]);
}

/** A nose of each kind, its bridge between the eyes, on a face whose front is at `z`. */
function lowNose(head: Part, c: string, kind: string, z: number) {
  switch (kind) {
    case "button":
      head.ball(c, 0.5, 0, 2.2, z + 0.15, 0, [1.1, 0.85, 0.9]);
      return;
    case "broad":
      head.shape(c, sym([[0.75, 1.9, z - 0.2], [0.5, 2.6, z - 0.15], [0.3, 3, z - 0.1], [0.62, 1.95, z + 0.35], [0, 1.95, z + 0.5], [0, 2.6, z + 0.3]]));
      return;
    case "long":
      // Long and straight, well out from the face, a rounded tip.
      roundNose(head, c, [[3.05, z - 0.1, 0.13, 0.1, 0.1], [2.45, z + 0.38, 0.21, 0.14, 0.14], [1.84, z + 0.78, 0.2, 0.17, 0.17], [1.76, z + 0.15, 0.34, 0.1, 0.12]], [0.3, 1.8, z + 0.3, 0.19]);
      return;
    case "hooked":
      // A hump along the bridge, the tip coming down over the nostrils.
      roundNose(head, c, [[2.95, z - 0.1, 0.13, 0.1, 0.1], [2.5, z + 0.52, 0.2, 0.13, 0.13], [2.08, z + 0.7, 0.19, 0.16, 0.15], [1.86, z + 0.5, 0.13, 0.1, 0.1], [1.92, z + 0.08, 0.36, 0.1, 0.12]], [0.31, 1.97, z + 0.22, 0.19]);
      return;
    case "rounded":
      // A soft bridge down from between the eyes to a smooth round tip, all the skin's own colour.
      head.shape(c, sym([[0.36, 2.15, z - 0.2], [0, 2.95, z - 0.05], [0, 2.3, z + 0.45]]));
      head.ball(c, 0.58, 0, 2.08, z + 0.38, 1, [1.15, 0.95, 1]);
      for (const s of [-1, 1]) head.ball(c, 0.3, s * 0.5, 1.98, z + 0.15, 0, [1, 0.85, 0.9]);
      return;
    case "bulbous": {
      // A great round nose, ruddier than the face it is on, a wing to each side and a bridge up between the eyes.
      const ruddy = "#" + new THREE.Color(c).lerp(new THREE.Color("#b8493f"), 0.38).getHexString();
      head.shape(c, sym([[0.5, 2.3, z - 0.2], [0, 3.2, z - 0.05], [0, 2.4, z + 0.6]]));
      head.ball(ruddy, 0.92, 0, 2.3, z + 0.5, 1, [1.05, 0.95, 1]);
      for (const s of [-1, 1]) head.ball(ruddy, 0.5, s * 0.78, 2.02, z + 0.22, 0, [1, 0.85, 0.9]);
      return;
    }
    default:
      // Pointy: a straight bridge out to a small rounded tip.
      roundNose(head, c, [[2.9, z - 0.1, 0.13, 0.1, 0.1], [2.45, z + 0.24, 0.22, 0.14, 0.14], [2.06, z + 0.5, 0.19, 0.16, 0.16], [1.97, z + 0.1, 0.36, 0.1, 0.12]], [0.32, 2.0, z + 0.22, 0.19]);
  }
}

/** A point on a face: its height, its angle round from the front toward the +x ear (degrees), and how far it stands off the face. */
type FacePt = readonly [y: number, deg: number, lift: number];

/**
 * A patch of hair lying on the face, `th` thick, over a grid of points on it (rows of the same length), on the
 * side `s` (-1 for the -x one): one sheet, its corners on the head's own facets (see surfaceAt), so it bends with
 * them rather than bridging under them.
 */
function lowFacePatch(head: Part, c: string, rings: readonly Ring[], s: number, th: number, rows: readonly (readonly FacePt[])[]) {
  // Each row and the next a third of the way apart, as well: a head bulges between them, and a piece reaching
  // straight from one row to the next would sink into it.
  const grid: FacePt[][] = [];
  for (let i = 0; i < rows.length; i++) {
    if (i === 0) {
      grid.push([...rows[0]]);
      continue;
    }
    for (const t of [1 / 3, 2 / 3, 1]) grid.push(rows[i].map((p, j) => p.map((v, k) => rows[i - 1][j][k] + (v - rows[i - 1][j][k]) * t) as unknown as FacePt));
  }
  const at = ([y, deg, lift]: FacePt, by: number): Pt => {
    const [x, z] = surfaceAt(rings, y, (deg / 180) * Math.PI);
    const k = 1 + by / Math.hypot(x, z);
    return [s * x * k, y, z * k];
  };
  head.sheet(
    c,
    grid.map((row) => row.map((p) => at(p, p[2]))),
    grid.map((row) => row.map((p) => at(p, Math.max(-0.05, p[2] - th)))),
  );
}

/** How far round the head facial hair grows from the front of the face, either side: back to under the ears, not round the neck. */
const JAW_ARC = (110 / 180) * Math.PI;

/** How far forward the face is at height `y`, `x` across it: on its rings' front, flat face or not. */
function faceZ(rings: readonly Ring[], x: number, y: number): number {
  const pts = section(rings, 8, y);
  let best = -Infinity;
  for (let k = 0; k < pts.length; k++) {
    const [ax, az] = pts[k];
    const [bx, bz] = pts[(k + 1) % pts.length];
    if (ax === bx || x < Math.min(ax, bx) || x > Math.max(ax, bx)) continue;
    best = Math.max(best, az + ((x - ax) / (bx - ax)) * (bz - az));
  }
  return Number.isFinite(best) ? best : faceAt(rings, y);
}

/** Facial hair of each kind, around a head of these rings. */
function lowFacialHair(head: Part, beard: string, mustache: string, skin: string, hair: string, rings: readonly Ring[], chinY: number, mouthY: number) {
  const c = tone(hair, -0.04);
  const out = (y: number, by: number): Ring => {
    const r = ringAt(rings, y);
    return [y, r.rx + by, r.rz + by, r.dz];
  };
  switch (beard) {
    case "stubble": {
      // Where a full beard grows (the jaw, the cheeks up to the sideburns, the upper lip and under the chin), but
      // lying close on the skin: the skin itself, only darker (its own hue, none of the hair's, whatever colour that
      // is). Darkened as the colour shows on screen, not in the renderer's linear light, where the same share
      // looks hardly darker at all.
      const shade = `#${darker(skin, 0.6)}`;
      head.frontLoft(shade, [out(chinY - 0.04, 0.07), out(chinY + 0.1, 0.08), out(1.6, 0.08), out(2.5, 0.07)], JAW_ARC);
      break;
    }
    case "goatee": {
      const cz = faceAt(rings, chinY + 0.4);
      head.shape(c, sym([[0.55, mouthY - 0.25, cz - 0.05], [0.45, chinY - 0.45, cz - 0.2], [0, chinY - 0.75, cz - 0.05], [0.35, mouthY - 0.2, cz + 0.25], [0, mouthY - 0.15, cz + 0.3]]));
      break;
    }
    case "full": {
      const chin = ringAt(rings, chinY);
      head.frontLoft(c, [[chinY - 0.9, chin.rx * 0.5, chin.rz * 0.45, chin.dz + 0.4], out(chinY + 0.1, 0.28), out(1.6, 0.2), out(2.5, 0.12)], JAW_ARC);
      break;
    }
    case "wizard": {
      // A full beard on the jaw that does not draw in to the chin but carries on down past it, as wide as the
      // cheeks whatever the head's shape, and from inside the bottom of it a long one down the chest.
      const chin = ringAt(rings, chinY);
      const w = ringAt(rings, 1.6).rx + 0.2;
      head.frontLoft(c, [[chinY - 0.7, w * 0.85, chin.rz + 0.1, chin.dz + 0.45], [chinY + 0.1, w * 0.95, chin.rz + 0.3, chin.dz + 0.2], out(1.6, 0.2), out(2.5, 0.12)], JAW_ARC);
      lowWizardBeard(head, c, rings, chinY, w);
      // Sideburns from the top of it up the sides of the face, in front of the ears, to the hair.
      for (const s of [-1, 1]) {
        const row = (y: number, front: number, back: number, lift: number): FacePt[] =>
          [0, 1, 2, 3].map((i) => [y, front + ((back - front) * i) / 3, lift + (i === 0 ? -0.06 : 0)]);
        lowFacePatch(head, c, rings, s, 0.3, [row(2.2, 60, 86, 0.3), row(3.05, 66, 86, 0.24), row(3.9, 70, 86, 0.16)]);
      }
      break;
    }
    case "chops":
      for (const s of [-1, 1]) {
        const pts: Pt[] = [];
        for (const y of [1.2, 2.2, 3.2]) {
          const r = ringAt(rings, y);
          for (const deg of [42, 72, 102]) {
            const a = (deg / 180) * Math.PI;
            pts.push([s * Math.sin(a) * (r.rx + 0.16), y, Math.cos(a) * (r.rz + 0.16) + r.dz]);
          }
        }
        head.shape(c, pts);
      }
      break;
    case "bigChops":
      // An old sailor's: great bushy chops from the sideburns down the cheeks and forward to the corners of the
      // mouth, where a mustache (chosen on its own) runs into them. The chin and the jaw under the ears are shaved.
      for (const s of [-1, 1]) {
        const row = (y: number, front: number, back: number, lift: number): FacePt[] =>
          [0, 1, 2, 3].map((i) => [y, front + ((back - front) * i) / 3, lift + (i === 0 ? -0.08 : 0)]);
        // Each chop sweeps down from the sideburn and forward to the corner of the mouth: its back edge comes forward
        // as it goes down, so the jaw under the ear is bare.
        const low = Math.max(mouthY - 0.6, chinY + 0.1);
        lowFacePatch(head, c, rings, s, 0.34, [
          row(mouthY + 2.25, 70, 90, 0.16),
          row(mouthY + 1.35, 48, 88, 0.3),
          row(mouthY + 0.45, 26, 78, 0.38),
          row(mouthY - 0.2, 20, 60, 0.34),
          row(low, 24, 46, 0.26),
        ]);
      }
      break;
  }
  // The mustache, over a full beard where there is one.
  const mz = faceAt(rings, mouthY) + (beard === "full" || beard === "wizard" ? 0.22 : 0);
  const y = mouthY;
  switch (mustache) {
    case "bushy":
      // Wide past the corners of the mouth, up to the nose, its ends drooping.
      head.shape(c, sym([[1.55, y - 0.05, mz - 0.12], [1.3, y + 0.55, mz + 0.02], [0.4, y + 0.82, mz + 0.3], [0, y + 0.78, mz + 0.4], [0.5, y + 0.02, mz + 0.45], [0, y + 0.12, mz + 0.45], [1.75, y - 0.6, mz - 0.25], [1.15, y - 0.32, mz + 0.18]]));
      return;
    case "standard": {
      // A plain bar under the nose as thick and wide as a handlebar's, its ends rounded off at the corners of
      // the mouth rather than swept up: the same run of short pieces lying on the face, thinning a little.
      const lift = beard === "full" || beard === "wizard" ? 0.22 : 0;
      const along: [number, number, number][] = [[0, 0.5, 0.3], [0.55, 0.44, 0.3], [1.05, 0.34, 0.27], [1.45, 0.22, 0.2], [1.62, 0.12, 0.12]];
      for (const s of [-1, 1]) {
        for (let i = 0; i + 1 < along.length; i++) {
          const pts: Pt[] = [];
          for (const [x, dy, th] of [along[i], along[i + 1]]) {
            const z = faceZ(rings, x, y + dy) + lift;
            for (const t of [-th, th]) pts.push([s * x, y + dy + t, z - 0.05], [s * x, y + dy + t, z + 0.12 + th]);
          }
          head.shape(c, pts);
        }
      }
      return;
    }
    case "pencil":
      // A thin line along the lip.
      head.shape(c, sym([[1.1, y + 0.28, mz - 0.02], [1.1, y + 0.42, mz - 0.02], [0.5, y + 0.36, mz + 0.2], [0.5, y + 0.5, mz + 0.2], [0, y + 0.38, mz + 0.26], [0, y + 0.52, mz + 0.26]]));
      return;
    case "handlebar": {
      // A thick bar under the nose, swept out past the mouth and curled up at the ends, lying on the face
      // all the way: a run of short pieces, each between two points along it, thinning toward the tips.
      const lift = beard === "full" || beard === "wizard" ? 0.22 : 0;
      const along: [number, number, number][] = [[0, 0.5, 0.3], [0.55, 0.44, 0.3], [1.05, 0.34, 0.27], [1.5, 0.42, 0.22], [1.8, 0.72, 0.18], [1.88, 1.05, 0.14], [1.68, 1.25, 0.1]];
      for (const s of [-1, 1]) {
        for (let i = 0; i + 1 < along.length; i++) {
          const pts: Pt[] = [];
          for (const [x, dy, th] of [along[i], along[i + 1]]) {
            const z = faceZ(rings, x, y + dy) + lift;
            for (const t of [-th, th]) pts.push([s * x, y + dy + t, z - 0.05], [s * x, y + dy + t, z + 0.12 + th]);
          }
          head.shape(c, pts);
        }
      }
      return;
    }
    case "walrus":
      // Heavy, hanging down over the mouth.
      head.shape(c, sym([[1.4, y - 0.6, mz - 0.12], [1.3, y + 0.62, mz], [0.4, y + 0.88, mz + 0.35], [0, y + 0.84, mz + 0.45], [0, y - 0.55, mz + 0.52], [0.75, y - 0.68, mz + 0.38]]));
      return;
  }
}

/** Rings just over the hair, from the brow to the crown: what a close helm or cap is built on. */
const OVER_HAIR: Ring[] = [[3.95, 3.72, 3.42], [5.4, 3.66, 3.38, -0.05], [6.7, 2.95, 2.75, -0.1], [7.5, 1.65, 1.55, -0.1], [7.8, 0.35, 0.35, -0.1]];

/** Rings made `by` larger all round. */
const grown = (rings: readonly Ring[], by: number): Ring[] => rings.map(([y, rx, rz, dz = 0]) => [y, rx + by, rz + by, dz]);

/** The rings of the head being dressed: its chosen shape, or the usual round one. */
const headRings = (): readonly Ring[] => HEAD_RINGS[(chosen ?? face)?.headShape ?? "round"] ?? HEAD_RINGS.round;

/** A head of these rings as headgear meets it: the face and jaw, and the cap of hair from the brow up. */
const crownOf = (rings: readonly Ring[]): Ring[] => [...rings.filter((r) => r[0] < 4), ...hairCap(rings)];
const ROUND_CROWN = crownOf(HEAD_RINGS.round);

/** How much wider, deeper and further forward the head being dressed (with its hair) is than the round head, at height `y`. */
function headDelta(y: number): { rx: number; rz: number; dz: number } {
  const a = ringAt(crownOf(headRings()), y);
  const b = ringAt(ROUND_CROWN, y);
  return { rx: a.rx - b.rx, rz: a.rz - b.rz, dz: a.dz - b.dz };
}

/**
 * Rings drawn round the usual round head (a helm, a hat's crown), fitted to the head being dressed: at each
 * height moved out or in by as much as it (with its hair) is wider or narrower there, so a helm sits as close on
 * a pear head's narrow crown or a square jaw as on a round one. Long spans are cut into shorter ones first, so
 * the fit holds between the rings too (a squat head's crown falls away faster than a round one's).
 */
function fitted(rings: readonly Ring[]): Ring[] {
  if (headRings() === HEAD_RINGS.round) return rings.slice();
  const fine: Ring[] = [];
  rings.forEach((r, i) => {
    const next = rings[i + 1];
    fine.push(r);
    if (!next) return;
    const steps = Math.ceil(Math.abs(next[0] - r[0]) / 0.45);
    for (let k = 1; k < steps; k++) {
      const t = k / steps;
      fine.push([r[0] + (next[0] - r[0]) * t, r[1] + (next[1] - r[1]) * t, r[2] + (next[2] - r[2]) * t, (r[3] ?? 0) + ((next[3] ?? 0) - (r[3] ?? 0)) * t]);
    }
  });
  const out: Ring[] = fine.map(([y, rx, rz, dz = 0]) => {
    const d = headDelta(y);
    return [y, rx + d.rx, rz + d.rz, dz + d.dz];
  });
  // Rigid: it curves over a dip in the head (a squat head's crown falling away), never in after it.
  const rx = rounded(out.map((r) => [r[0], r[1]]));
  const rz = rounded(out.map((r) => [r[0], r[2]]));
  return out.map((r, i) => [r[0], rx[i], rz[i], r[3] ?? 0]);
}

/** The heights of a profile ([y, r] in order of y) lifted to the least that bows only outward: its upper hull. */
function rounded(profile: [number, number][]): number[] {
  const hull: [number, number][] = [];
  for (const p of profile) {
    while (hull.length >= 2) {
      const [a, b] = [hull[hull.length - 2], hull[hull.length - 1]];
      // Drop b if it lies on or under the line from a to p.
      if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= 0) hull.pop();
      else break;
    }
    hull.push(p);
  }
  return profile.map(([y, r]) => {
    for (let i = 0; i + 1 < hull.length; i++) {
      const [y0, r0] = hull[i];
      const [y1, r1] = hull[i + 1];
      if (y >= y0 && y <= y1) return Math.max(r, y1 === y0 ? Math.max(r0, r1) : r0 + ((r1 - r0) * (y - y0)) / (y1 - y0));
    }
    return r;
  });
}

/**
 * A plate over each cheek, from the brow band down to the jaw: hugging the side of the head being dressed,
 * its foot a little in from its top as the face narrows to the chin.
 */
function cheekGuards(head: Part, c: string, top = 4.2, foot = 1.8) {
  const at = (y: number, out: number) => ringAt(headRings(), y).rx + out;
  for (const s of [-1, 1]) {
    head.shape(c, [
      [s * at(top, 0.2), top, 1.6], [s * at(top, 0.2), top, -1], [s * at(top, 0.62), top, 1.4], [s * at(top, 0.62), top, -0.8],
      [s * at(foot, 0.16), foot, 1.15], [s * at(foot, 0.16), foot + 0.3, -0.6], [s * at(foot, 0.55), foot + 0.2, 0.9],
    ]);
  }
}

/**
 * The middle of one face of a loft (`sides` sides, see loftGeometry) at height `y`: the `k`th round from the
 * front (negative toward -x), and the turn about y that faces something along it. For laying plates, slits
 * and studs flat on a rounded helm.
 */
function facet(rings: readonly Ring[], sides: number, y: number, k: number, out = 0.12): { x: number; z: number; turn: number } {
  const pts = section(rings, sides, y);
  const j = (((k - 1) % sides) + sides) % sides;
  const [ax, az] = pts[j];
  const [bx, bz] = pts[(j + 1) % sides];
  const turn = (k * 2 * Math.PI) / sides;
  return { x: (ax + bx) / 2 + Math.sin(turn) * out, z: (az + bz) / 2 + Math.cos(turn) * out, turn };
}

/** A steel dome with a brow band, cheek guards and a crest: the paladin's helm, or (with a nasal) a diving helm. */
function lowHelm(head: Part, c: string, band: string, crest: string, nasal = false) {
  const dome = fitted(OVER_HAIR);
  head.loft(c, dome, 10);
  head.loft(band, fitted([[3.85, 3.84, 3.54], [4.45, 3.82, 3.52, -0.02]]), 10);
  cheekGuards(head, c);
  head.shape(crest, sym([[0.42, 7.2, 2.2], [0.42, 8.7, 1.2], [0.42, 9.1, -0.6], [0.42, 8.3, -2.7], [0.42, 7, -2.6]]));
  if (nasal) {
    const f = facet(dome, 10, 3.9, 0, 0.25);
    head.shape(c, sym([[0.38, 3.95, f.z], [0.3, 2.35, f.z + 0.45], [0, 2.2, f.z + 0.6], [0, 3.95, f.z + 0.2]]));
  }
}

/**
 * A hood, low-poly: a cloth shell round the head, from an oval opening that frames the face, swelling over
 * the ears and crown and tapering to a soft point down the back; dark inside round the face. `trim` bands the
 * opening (a worn hood). Its mantle over the shoulders is drawn on the body (see lowMantle).
 *
 * The shell is a loft run front to back and laid on its side (turned so the loft's +y runs back, -z): each
 * ring's rx is its half-width, its rz its half-height and its dz how far up its middle is from `mid`. The
 * opening reaches from the brow to just under the chin of a head of these rings.
 */
function lowHood(head: Part, c: string, rings: readonly Ring[], trim?: string) {
  const side: Rot = [-HALF_PI, 0, 0];
  const chin = Math.min(0.6, rings[0][0] + 0.1);
  const brow = 5.3;
  const mid = (brow + chin) / 2;
  const half = (brow - chin) / 2;
  // As much wider as the face is anywhere from the chin to the brow than a round one (a square or pear jaw),
  // so it is framed by the opening, not pushed through the sides; the crown follows a narrower top in.
  let wide = 0;
  for (let y = chin; y <= brow; y += 0.25) wide = Math.max(wide, ringAt(rings, y).rx - ringAt(HEAD_RINGS.round, y).rx);
  const crown = Math.min(0, ringAt(rings, 4.9).rx - ringAt(HEAD_RINGS.round, 4.9).rx);
  // The opening stands out past the hair at the brow, so the face sits back inside the hood.
  const shell: Ring[] = [
    [-3.3, 2.85 + wide, half, 0],
    [-2.4, 3.65 + wide, half + 1, 0.45],
    [-0.5, 4.05 + wide, 3.75, 3.5 - mid],
    [1.5, 3.85 + (wide + crown) / 2, 3.55 + crown, 3.6 - mid],
    [3, 2.75 + crown, 2.75 + crown, 3.9 - mid],
    [4, 1.2, 1.2, 4.15 - mid],
    [4.5, 0.15, 0.15, 4.05 - mid],
  ];
  // Drawn up to a peak over the brow: the opening itself rises to a point, a pointed arch round the face, and
  // the point carries back over the crown, easing off toward the back of the head.
  const apex = [0.9, 0.72, 0.38, 0.12, 0, 0, 0];
  head.shell(c, shell, 12, { open: "start", apex }, 0, mid, 0, side);
  // The lining round the face, in shadow.
  const lining: Ring[] = shell.slice(0, 3).map(([y, rx, rz, dz = 0]) => [y + 0.05, rx - 0.14, rz - 0.14, dz]);
  head.shell(tone(c, -0.32), lining, 12, { open: "both", inward: true, apex }, 0, mid, 0, side);
  // Its rim round the face, following the arch: a band of the trim (a worn hood's, or a look's own hood trim), or
  // else a thin line of outline ink, so the edge of the opening is drawn as every other edge is.
  // It is a slanted frame, narrower at its front edge than behind, so it faces the viewer and reads as a rim.
  const rim = (c: string, by: number) =>
    head.shell(c, [[-3.42, 2.66 + wide, half - 0.2, 0], [-3.2, 2.95 + wide + by, half + 0.1 + by, 0]], 12, { open: "both", apex: [0.95, 0.88] }, 0, mid, 0, side);
  rim(trim ?? OUTLINE, trim ? 0.12 : 0);
}

/**
 * A hood's mantle, low-poly, on the body (so it sits on the shoulders however the head turns): up the neck
 * under the hood, out over the tops of the arms, and down the chest and back, to a point behind and parted in
 * front from the hem up to a bow tied below the throat. It stands `over` past whatever is worn on the chest (see
 * amuletOver). `tie` is the bow's colour; `trim` bands the hem (a worn hood).
 */
function lowMantle(torso: Part, c: string, over: number, tie: string, trim?: string) {
  // In the torso's own units (its girth is its part's scale): where the arms hang, and how far a sleeve reaches
  // out from there at its widest and at its top.
  const arm = (4.05 * m.shoulders + 0.45) / m.girth;
  const [widest, top] = [1.32 / m.girth, 0.75 / m.girth];
  const t = over + 0.18;
  const hem = (a: number) => (Math.cos(a) > 0 ? 1.9 : 2.2) * Math.abs(Math.cos(a)) ** 2.2;
  // The opening: wide at the hem, closing to the bow.
  const rings: HemRing[] = [
    [4.85, arm + widest + t + 0.3, 2.4 + t, 0.1, 1, 0.95],
    [5.75, arm + widest + t + 0.08, 2.3 + t, 0.08, 0.12, 0.06],
    [6.45, arm + top + t + 0.1, 2.1 + t, 0.02, 0],
    [6.8, 2.6 + t, 1.95 + t, 0, 0],
    [7.1, 2, 1.75, 0, 0],
  ];
  torso.hanging(c, rings, 16, hem);
  if (trim) {
    const [y, rx, rz, dz, , open = 0] = rings[0];
    torso.hanging(trim, [[y - 0.03, rx + 0.07, rz + 0.07, dz, 1, open], [y + 0.3, rx + 0.07, rz + 0.07, dz, 1, open - 0.08]], 16, hem);
  }
  // The bow, where the opening closes: a knot, two loops out to the sides and two ends hanging down the opening.
  const [y1, , rz1, dz1, fall1] = rings[1];
  const knot: Pt = [0, y1 - fall1 * hem(0) + 0.05, rz1 + dz1 + 0.25];
  torso.ball(tie, 0.3, ...knot, 0, [1.1, 0.9, 0.8]);
  for (const s of [-1, 1]) {
    torso.ball(tie, 0.36, knot[0] + s * 0.5, knot[1] + 0.08, knot[2] - 0.05, 0, [1.3, 0.65, 0.5]);
    strut(torso, tie, knot, [knot[0] + s * 0.32, knot[1] - 1.05, knot[2] + 0.12], 0.12, 0.09);
  }
}

/**
 * The Lighthouse Paladin's Lantern Helm, low-poly: a steel dome banded in brass, cheek guards, and on top a little
 * lantern burning, its brass posts round the light and a peaked cap over it in `cap`. Worn, it lights the dark
 * (wearsLanternHelm).
 */
function lowLanternHelm(head: Part, cap: string) {
  const c = "#aeb6c2";
  const dome = fitted(OVER_HAIR);
  const band = fitted([[3.85, 3.84, 3.54], [4.45, 3.82, 3.52, -0.02]]);
  head.loft(c, dome, 10);
  // The brow band a twist of brass rope: a rounded roll, its strands slanting round the head.
  const roll = fitted([[3.8, 3.84, 3.54], [3.98, 4.04, 3.74], [4.15, 4.12, 3.82, -0.01], [4.32, 4.04, 3.74, -0.02], [4.5, 3.82, 3.52, -0.02]]);
  head.loft(GEAR.gold, roll, 14);
  const b = ringAt(roll, 4.15);
  const strands = 30;
  for (let i = 0; i < strands; i++) {
    const t = (i / strands) * Math.PI * 2;
    head.box(tone(GEAR.gold, -0.22), 0.09, 0.66, 0.08, Math.sin(t) * (b.rx + 0.02), 4.15, Math.cos(t) * (b.rz + 0.02) + b.dz, [0, t, 0.7]);
  }
  // A brass comb from the brow up over the crown and down the back, under the lantern: a hull of its edge, the
  // inside lost in the dome.
  const comb: Pt[] = [];
  for (const [y, out] of [[4.6, 0.2], [5.6, 0.42], [6.7, 0.55], [7.4, 0.6]] as const) {
    const r = ringAt(dome, y);
    comb.push([0.24, y, r.dz + r.rz + out], [0.24, y, r.dz - r.rz - out]);
  }
  const top = ringAt(dome, 7.75);
  comb.push([0.24, 8.35, top.dz + 0.9], [0.24, 8.35, top.dz - 0.9]);
  head.shape(GEAR.gold, sym(comb));
  // A short peak over the brow, angled a little down, following the curve of the band.
  const f = ringAt(band, 3.85);
  const peak: Pt[] = [];
  // Short: the camera looks down on heroes, and a longer one hides their eyes.
  for (const [x, out] of [[0, 0.8], [1.6, 0.58], [2.9, 0.2]] as const) {
    const z = f.dz + f.rz * Math.sqrt(Math.max(0, 1 - (x / f.rx) ** 2));
    peak.push([x, 3.9, z - 0.1], [x, 3.7, z - 0.1], [x, 3.84 - out * 0.15, z + out], [x, 3.68 - out * 0.15, z + out]);
  }
  head.shape(c, sym(peak));
  cheekGuards(head, c);
  // Brass rivets on each cheek guard, and the same line of them carried on up each side of the dome over the
  // band, as far apart and in line with them.
  const rivetZ = 0.35;
  const rivetGap = 1.1;
  for (const s of [-1, 1]) {
    for (const y of [2.45, 2.45 + rivetGap]) head.ball(GEAR.gold, 0.19, s * (ringAt(headRings(), y).rx + 0.66), y, rivetZ, 0);
    for (let y = 4.75; y < 7.3; y += rivetGap) {
      const r = ringAt(dome, y);
      const across = r.rx * Math.sqrt(Math.max(0, 1 - ((rivetZ - r.dz) / r.rz) ** 2));
      head.ball(GEAR.gold, 0.19, s * (across + 0.04), y, rivetZ, 0);
    }
  }
  const d = headDelta(7.6);
  const z = d.dz - 0.1;
  head.cyl(GEAR.gold, 1.15, 1.35, 0.5, 0, 7.95, z, 8);
  head.glowBox("#ffd27a", 1.3, 1.5, 1.3, 0, 8.95, z);
  for (const [x, k] of [[-0.75, -0.75], [0.75, -0.75], [-0.75, 0.75], [0.75, 0.75]]) head.box(GEAR.gold, 0.26, 1.7, 0.26, x, 8.95, z + k);
  head.cyl(GEAR.gold, 1.2, 1.2, 0.3, 0, 9.85, z, 8);
  head.cone(cap, 1.2, 1.1, 0, 10.5, z, 8);
  head.ball(GEAR.gold, 0.25, 0, 11.15, z, 0);
}

/** The headgear a class, townsperson or enemy has by default, rounded to go with low-poly heads. */
function lowHat(head: Part, look: Look) {
  const rings = HEAD_RINGS[(chosen ?? face)?.headShape ?? "round"] ?? HEAD_RINGS.round;
  switch (look.hat) {
    case "helm":
      lowHelm(head, "#aeb6c2", tone("#aeb6c2", 0.07), look.accent);
      return;
    case "lamphelm":
      lowLanternHelm(head, look.accent);
      return;
    case "coral": {
      // A band of kelp round the brow, and on it a crown of branching coral, taller at the front, with a little
      // shell at its middle.
      const c = look.hatColor ?? look.accent;
      const kelp = "#3d6b2e";
      head.loft(kelp, fitted([[3.95, 3.84, 3.54], [4.65, 3.88, 3.58, -0.03]]), 10);
      const d = headDelta(4.6);
      for (let i = 0; i < 7; i++) {
        const a = ((i - 3) / 3) * 1.9;
        const tall = 1 - Math.abs(i - 3) * 0.12;
        const base: Pt = [Math.sin(a) * (3.75 + d.rx), 4.55, Math.cos(a) * (3.5 + d.rz) + d.dz];
        const tip: Pt = [base[0] * 1.18, 4.55 + 3.3 * tall, base[2] * 1.18];
        const col = i % 2 ? c : tone(c, 0.1);
        strut(head, col, base, tip, 0.42, 0.22);
        head.ball(tone(col, 0.15), 0.26, ...tip, 0);
        // Two side branches off each, forking up and away to either side, each with a knobbed end.
        for (const [at, side, up] of [[0.35, 1, 1.5], [0.6, -1, 1.2]] as const) {
          const mid: Pt = [base[0] + (tip[0] - base[0]) * at, base[1] + (tip[1] - base[1]) * at, base[2] + (tip[2] - base[2]) * at];
          const end: Pt = [mid[0] + Math.cos(a) * 0.95 * side, mid[1] + up, mid[2] - Math.sin(a) * 0.95 * side];
          strut(head, col, mid, end, 0.22, 0.14);
          head.ball(tone(col, 0.15), 0.18, ...end, 0);
        }
      }
      head.ball("#f0dcc8", 0.45, 0, 4.4, 3.75 + d.rz + d.dz, 0, [1, 0.8, 0.5]);
      return;
    }
    case "wizard": {
      // A wide brim just over the brows, a band, and a tall crown that bends back to its tip. A hat of its own
      // colour (a witch's) is that colour brim and all; otherwise the crown is the robe's and the brim the trim's.
      const c = look.hatColor ?? look.body;
      head.loft(look.hatColor ? tone(c, 0.04) : look.accent, fitted([[4.3, 5.3, 5.05, -0.05], [4.68, 5.3, 5.05, -0.05]]), 14);
      head.loft(c, fitted([[4.5, 3.82, 3.52, -0.05], [6.2, 3.22, 2.97, -0.15], [7.8, 2.25, 2.05, -0.4], [9.3, 1.3, 1.2, -0.85], [10.5, 0.55, 0.55, -1.5], [11.1, 0.1, 0.1, -1.95]]), 10);
      head.loft(tone(c, -0.08), fitted([[4.65, 3.86, 3.56, -0.05], [5.3, 3.72, 3.44, -0.08]]), 10);
      const f = facet(fitted(OVER_HAIR), 10, 5, 0, 0.3);
      head.shape(look.accent, sym([[0, 5.55, f.z], [0.5, 5, f.z], [0, 4.45, f.z], [0, 5, f.z + 0.25]]));
      return;
    }
    case "hood":
      lowHood(head, look.hatColor ?? look.body, rings, look.hoodTrim);
      return;
    case "leaves": {
      // A wreath: a band of twigs, leaves round it, and a berry.
      head.loft(tone(look.accent, -0.3), fitted([[4.4, 3.8, 3.5], [4.85, 3.8, 3.5]]), 10);
      const d = headDelta(4.85);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        head.ball(i % 2 ? look.accent : tone(look.accent, -0.1), 0.95, Math.sin(a) * (3.85 + d.rx), 4.85 + (i % 2) * 0.3, Math.cos(a) * (3.55 + d.rz) + d.dz, 0, [1.25, 0.5, 1.25]);
      }
      head.ball("#c8433d", 0.55, 1.5 + d.rx * 0.4, 5.35, 3.3 + d.rz + d.dz, 1);
      return;
    }
    case "feather": {
      // A soft cap pushed back, a band, and a long feather sweeping up behind.
      const c = look.body;
      head.loft(c, fitted([[4.2, 3.84, 3.54], [5.2, 3.9, 3.6, -0.15], [6.3, 3.35, 3.1, -0.4], [7, 2.15, 2.05, -0.65], [7.35, 0.6, 0.6, -0.8]]), 10);
      head.loft(tone(c, -0.08), fitted([[4.12, 3.9, 3.6], [4.6, 3.92, 3.62]]), 10);
      head.shape(look.accent, [[-2.3, 5.6, -1.6], [-2.75, 5.6, -1.8], [-3.2, 8.4, -2.9], [-3.55, 9.6, -3.6], [-3.8, 10.6, -4.5], [-3.0, 8.6, -2.5], [-2.9, 7.4, -2.1]]);
      return;
    }
    case "tricorn": {
      // A low round crown, and round it a broad brim cocked up into three walls that meet in three points: one
      // over the brow and one behind each ear. Each wall bows out where it passes the crown, rises highest there,
      // and leans out a little; a gold braid runs along its top edge.
      const c = look.hatColor ?? look.body;
      const d = headDelta(4.6);
      const rx = (r: number) => r + d.rx;
      const rz = (r: number) => r + d.rz;
      head.loft(c, fitted([[4.2, 3.86, 3.56], [5.5, 3.78, 3.48, -0.05], [6.5, 3.2, 2.95, -0.1], [7.05, 2, 1.85, -0.1], [7.25, 0.4, 0.4, -0.1]]), 10);
      // Where the walls stand, going round from the front point: a point, the middle of a wall, the next point...
      const foot: { a: number; r: number; y: number; top: number }[] = [];
      for (let i = 0; i < 6; i++) {
        const point = i % 2 === 0;
        foot.push({ a: (i / 6) * Math.PI * 2, r: point ? 6.1 : 4.35, y: point ? 4.75 : 4.35, top: point ? 5.15 : 6.75 });
      }
      const at = (f: (typeof foot)[number], k: number, y: number, out = 1): Pt => [Math.sin(f.a) * rx(f.r) * k * out, y, Math.cos(f.a) * rz(f.r) * k * out + d.dz];
      for (let i = 0; i < 6; i++) {
        const f = foot[i];
        const g = foot[(i + 1) % 6];
        const pts: Pt[] = [];
        for (const k of [1, 0.9]) pts.push(at(f, k, f.y), at(g, k, g.y), at(f, k, f.top, 1.05), at(g, k, g.top, 1.05));
        head.shape(c, pts);
        strut(head, GEAR.gold, at(f, 0.97, f.top + 0.05, 1.05), at(g, 0.97, g.top + 0.05, 1.05), 0.17);
      }
      // A cockade of the sash's red on the left wall.
      const w = foot[1];
      head.ball(look.accent, 0.62, ...at(w, 1.06, 5.7, 1.03), 0, [1, 1, 0.45]);
      head.ball(GEAR.gold, 0.25, ...at(w, 1.13, 5.7, 1.03), 0);
      return;
    }
    case "circlet": {
      const band = fitted([[4.3, 3.66, 3.36], [4.75, 3.66, 3.36]]);
      head.loft(look.accent, band, 10);
      const f = facet(band, 10, 4.5, 0, 0.2);
      head.glowBall("#7fe3ff", 0.55, 0, 4.6, f.z);
      return;
    }
    case "brim": {
      // A round crown on a wide brim, the hair showing under it.
      const c = look.hatColor ?? look.body;
      head.loft(c, fitted([[4.9, 5.5, 5.3, -0.05], [5.25, 5.5, 5.3, -0.05]]), 14);
      head.loft(c, fitted([[5, 3.62, 3.35, -0.05], [6.6, 3.35, 3.1, -0.1], [7.9, 3.05, 2.82, -0.12], [8.3, 2.4, 2.25, -0.12], [8.45, 0.5, 0.5, -0.12]]), 10);
      head.loft(look.accent, fitted([[5.25, 3.7, 3.42, -0.05], [5.9, 3.62, 3.36, -0.07]]), 10);
      return;
    }
    case "turban": {
      const c = look.hatColor ?? look.accent;
      head.loft(c, fitted([[4, 3.8, 3.5], [5, 4.18, 3.88, -0.1], [6.4, 3.92, 3.62, -0.15], [7.4, 2.8, 2.6, -0.15], [7.95, 1, 1, -0.1]]), 10);
      head.loft(tone(c, -0.08), fitted([[5.6, 4.15, 3.85, -0.12], [6.05, 4.05, 3.75, -0.14]]), 10);
      head.ball(c, 1.15, 0.6, 7.95, -0.3, 1);
      const f = facet(fitted([[5, 4.18, 3.88, -0.1], [6.4, 3.92, 3.62, -0.15]]), 10, 5.5, 0, 0.2);
      head.ball(look.accent, 0.55, 0, 5.5, f.z, 0);
      return;
    }
    case "watchcap": {
      // A fisherman's knit cap: snug over the hair and standing a little proud of the crown, its foot turned up
      // into a thick cuff round the brow.
      const c = look.hatColor ?? look.accent;
      head.loft(c, fitted([[4.6, 3.86, 3.56, -0.05], [5.6, 3.8, 3.52, -0.06], [6.8, 3.3, 3.05, -0.1], [7.7, 2.5, 2.3, -0.12], [8.2, 1.3, 1.2, -0.12], [8.35, 0.3, 0.3, -0.12]]), 10);
      head.loft(tone(c, -0.08), fitted([[3.85, 4.02, 3.72, -0.02], [4.3, 4.14, 3.84, -0.03], [5.25, 4.1, 3.8, -0.05], [5.6, 3.92, 3.62, -0.06]]), 10);
      return;
    }
    case "kerchief": {
      // Tied close over the hair, knotted at the back with two tails.
      const c = look.hatColor ?? look.accent;
      head.loft(c, fitted(grown(OVER_HAIR, -0.05)), 10);
      if (look.knotSide) {
        // Knotted on the left side, above the ear, its two tails hanging down past the jaw.
        const d = headDelta(4.4);
        const x = 3.85 + d.rx;
        const z = d.dz - 0.7;
        head.ball(tone(c, -0.08), 0.65, x + 0.1, 4.45, z, 1);
        head.shape(c, [[x + 0.1, 4.4, z - 0.1], [x + 0.35, 4.3, z - 0.45], [x + 0.75, 2.2, z - 0.9], [x + 0.6, 2.0, z - 0.35], [x + 0.45, 2.3, z - 0.6]]);
        head.shape(tone(c, -0.08), [[x + 0.1, 4.4, z + 0.15], [x + 0.35, 4.3, z + 0.45], [x + 0.55, 2.7, z + 0.25], [x + 0.45, 2.85, z + 0.75]]);
        return;
      }
      // The knot and its tails stay on the back of the head, however deep it is.
      const d = headDelta(4.9);
      const back = d.dz - d.rz;
      head.ball(tone(c, -0.08), 0.7, 0, 4.9, -3.55 + back, 1);
      head.shape(c, [[0.15, 4.9, -3.5 + back], [0.65, 4.9, -3.65 + back], [1.45, 2.9, -3.75 + back], [1.95, 3.05, -3.75 + back], [1.7, 2.6, -3.85 + back]]);
      head.shape(tone(c, -0.08), [[-0.15, 4.9, -3.5 + back], [-0.6, 4.9, -3.65 + back], [-0.95, 3.3, -3.75 + back], [-1.4, 3.4, -3.75 + back]]);
      return;
    }
    case "greathelm": {
      // A great helm over the whole head, its front pushed out over the nose, a slit for the eyes, breaths
      // below, and a crest.
      const c = look.hatColor ?? "#8b95a5";
      // Down past the chin of a long face or a pointed one.
      const low = Math.min(0, headRings()[0][0] - 0.35);
      // Its front out over the nose, and deep enough behind to close over the hair at the nape.
      const helm = fitted([[0.1 + low, 3.1, 3.2, 0.3], [1.4, 3.88, 3.8, 0.35], [3.2, 3.98, 3.87, 0.2], [5.4, 3.8, 3.55, -0.1], [6.7, 3.05, 2.85, -0.1], [7.5, 1.75, 1.6, -0.1], [7.85, 0.4, 0.4, -0.1]]);
      head.loft(c, helm, 10);
      head.loft(tone(c, -0.1), fitted([[low, 3.2, 3.3, 0.3], [0.5 + low, 3.45, 3.5, 0.33]]), 10);
      for (const k of [-1, 0, 1]) {
        const f = facet(helm, 10, 3.3, k, 0.02);
        head.box(OUTLINE, 2.1, 0.5, 0.3, f.x, 3.3, f.z, [0, f.turn, 0]);
      }
      const f = facet(helm, 10, 2, 0, 0.02);
      for (const x of [-0.5, 0, 0.5]) head.box(OUTLINE, 0.22, 1.1, 0.3, x, 2, f.z);
      head.shape(look.accent, sym([[0.42, 7.3, 2.1], [0.42, 8.8, 0.9], [0.42, 9.1, -0.8], [0.42, 8.2, -2.8], [0.42, 7.1, -2.6]]));
      // A look with spikes has a row of them down the crest's sides and one at each cheek.
      if (look.spikes) {
        for (const s of [-1, 1]) {
          for (const [y, z] of [[7.2, 1.4], [7.9, -0.2], [7.3, -1.9]] as const) spike(head, look.spikes, [s * 1.7, y, z], [s * 0.7, 1, 0], 1.5, 0.3);
          spike(head, look.spikes, [s * 3.4, 2.4, 1.4], [s, 0.1, 0.5], 1.5, 0.3);
        }
      }
      return;
    }
    case "diver": {
      const c = look.hatColor ?? "#c2893a";
      lowDiverHelm(head, c, tone(c, -0.2));
      return;
    }
    case "horns": {
      head.loft(look.accent, fitted([[4.3, 3.74, 3.44], [4.8, 3.74, 3.44]]), 10);
      for (const s of [-1, 1]) {
        // Each horn curls out and up from the band.
        head.loft(look.accent, [[0, 0.85, 0.85], [1.2, 0.7, 0.7, 0.25], [2.3, 0.45, 0.45, 0.8], [3.1, 0.12, 0.12, 1.5]], 6, s * (3.2 + headDelta(5.2).rx), 5.2, 0, [0, 0, -s * 0.7]);
      }
      return;
    }
  }
}

/**
 * A deep-sea diver's helmet, low-poly: a round bowl over the whole head on a collar round the neck, bolted at
 * its foot, a clear round window in front (an opening, so the face shows through), a smaller one of glass on
 * each side, and a valve on top, in `c` trimmed with `dark`. The Warden's own is brass; the Diving Helm worn as
 * armor is iron trimmed in brass. The bowl is a loft run front to back and laid on its side (as the hood is):
 * its first ring is the window, and each ring's rx is its half-width, rz its half-height and dz how far up its
 * middle is from `mid`.
 */
function lowDiverHelm(head: Part, c: string, dark: string) {
  const d = headDelta(4);
  const w = (r: number) => r + d.rx;
  const mid = 4;
  const portY = 3;
  const side: Rot = [-HALF_PI, 0, 0];
  // Round as a ball, front to back, but for the window cut flat across its front.
  const bowl: Ring[] = [[-3.75, 2.05, 2.05, portY - mid]];
  for (const y of [-3.55, -3.1, -2.6, -1.8, -0.8, 0.3, 1.4, 2.4, 3.2, 3.8, 4.15, 4.3]) {
    const k = Math.sqrt(Math.max(0, 1 - (y / 4.35) ** 2));
    bowl.push([y, Math.max(0.3, w(4.05) * k), Math.max(0.3, 4.15 * k), (portY - mid) * Math.min(1, Math.max(0, (-y - 1.8) / 1.95))]);
  }
  head.shell(c, bowl, 16, { open: "start" }, 0, mid, d.dz, side);
  // Its lining, in shadow, round the window.
  head.shell(tone(c, -0.45), bowl.slice(0, 3).map(([y, rx, rz, dz = 0]) => [y + 0.05, rx - 0.14, rz - 0.14, dz] as Ring), 16, { open: "both", inward: true }, 0, mid, d.dz, side);
  // The window's rim, and a glint on the glass at its edge.
  head.ring(dark, 2.15, 0.34, 0, portY, 3.8 + d.dz);
  head.box("#e8f6f8", 0.2, 0.6, 0.08, -1.3, portY + 1.15, 3.78 + d.dz, [0, 0, 0.6]);
  // The collar round the neck that the bowl sits on, bolted round.
  head.loft(c, fitted([[-0.6, 3.15, 3.15, 0.1], [0.4, 3.45, 3.45, 0.1], [1, 3.2, 3.2, 0.1]]), 12);
  head.loft(dark, fitted([[-0.75, 3.3, 3.3, 0.1], [-0.2, 3.35, 3.35, 0.1]]), 12);
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    head.ball(tone(c, 0.12), 0.2, Math.sin(a) * 3.42, -0.45, Math.cos(a) * 3.42 + 0.1, 0);
  }
  // A small window of glass on each side.
  for (const s of [-1, 1]) {
    const x = s * (w(4.05) + 0.05);
    const pts: Pt[] = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      for (const k of [-0.25, 0.06]) pts.push([x + s * k, 3.6 + Math.sin(a) * 0.75, Math.cos(a) * 0.75 + d.dz]);
    }
    head.shape("#2c5560", pts);
    head.ring(dark, 0.87, 0.26, x + s * 0.1, 3.6, d.dz, [0, s * HALF_PI, 0]);
  }
  // The air valve on top, and the hose coupling at the back.
  head.cyl(dark, 0.4, 0.55, 0.5, 0, mid + 4.1, d.dz, 8);
  head.cyl(c, 0.6, 0.6, 0.9, 0, 5, -4.05 + d.dz, 8, [HALF_PI, 0, 0]);
  head.cyl(dark, 0.75, 0.75, 0.3, 0, 5, -4.5 + d.dz, 8, [HALF_PI, 0, 0]);
}

/**
 * The Spyglass Visor, low-poly: a lookout's cap. Leather snug over the crown with a seam up the middle, a riveted
 * brass band round the brow and flaps down over the ears; goggles over the eyes on a strap round the back; and a
 * spyglass drawn out over one eye, in three lengths, held on an arm hinged at the temple. The far lens is alight
 * in `trim`.
 */
function lowSpyglassVisor(head: Part, trim: string) {
  const rings = headRings();
  const leather = "#7a4a2a";
  const stitch = "#5a3520";
  const brass = DIVE_BRASS;
  const bright = tone(DIVE_BRASS, 0.18);
  // The cap, snug over the hair, and a raised seam over the top from the brow to the nape.
  const cap = fitted([[3.95, 3.8, 3.5], [5.3, 3.77, 3.47, -0.05], [6.5, 3.14, 2.94, -0.1], [7.25, 1.98, 1.88, -0.1], [7.62, 0.6, 0.6, -0.1]]);
  head.loft(leather, cap, 12);
  const seam: Pt[] = [];
  for (const y of [4.6, 5.6, 6.5, 7.1, 7.5]) {
    const r = ringAt(cap, y);
    seam.unshift([0, y, r.dz + r.rz + 0.04]);
    seam.push([0, y, r.dz - r.rz - 0.04]);
  }
  seam.splice(seam.length / 2, 0, [0, 7.66, -0.1]);
  for (let i = 0; i + 1 < seam.length; i++) strut(head, stitch, seam[i], seam[i + 1], 0.2);
  // The brass band round the brow, studded with rivets.
  const band = fitted([[3.75, 3.98, 3.68], [4.55, 3.96, 3.66, -0.02]]);
  head.loft(brass, band, 12);
  for (let k = -5; k <= 6; k++) {
    if (k === 0) continue;
    const f = facet(band, 12, 4.15, k, 0.04);
    head.ball(bright, 0.14, f.x, 4.15, f.z);
  }
  // Flaps over the ears, a brass stud on each.
  const at = (y: number, out: number) => ringAt(rings, y).rx + out;
  for (const s of [-1, 1]) {
    head.shape(leather, [
      [s * at(4, 0.3), 4, 1.2], [s * at(4, 0.3), 4, -1.5], [s * at(4, 0.78), 4, 1.05], [s * at(4, 0.78), 4, -1.35],
      [s * at(1.5, 0.22), 1.5, 0.65], [s * at(1.5, 0.22), 1.5, -0.85], [s * at(1.5, 0.62), 1.5, 0.5], [s * at(1.5, 0.62), 1.5, -0.7],
    ]);
    head.ball(bright, 0.2, s * at(2.2, 0.68), 2.2, -0.1);
  }
  // The goggles: an eyecup over each eye on a strap round the head, a bridge between them over the nose.
  const eye = (s: number): Pt => [s * 1.15, 3.05, faceZ(rings, s * 1.15, 3.05)];
  const strapR = ringAt(rings, 3.05);
  const strap: Pt[] = [];
  for (let i = 0; i <= 8; i++) {
    const a = 0.95 + (i / 8) * (Math.PI * 2 - 1.9);
    strap.push([Math.sin(a) * (strapR.rx + 0.85), 3.05, strapR.dz + Math.cos(a) * (strapR.rz + 0.45)]);
  }
  for (let i = 0; i + 1 < strap.length; i++) strut(head, stitch, strap[i], strap[i + 1], 0.24);
  for (const s of [-1, 1]) strut(head, stitch, strap[s < 0 ? 0 : strap.length - 1], [eye(s)[0] + s * 0.55, 3.05, eye(s)[2] + 0.25], 0.24);
  for (const s of [-1, 1]) {
    const [x, y, z] = eye(s);
    head.cyl(brass, 0.66, 0.72, 0.5, x, y, z + 0.2, 10, [HALF_PI, 0, 0]);
    head.ring(bright, 0.62, 0.14, x, y, z + 0.47);
  }
  const [rx, ry, rz] = eye(1);
  head.cyl(GEAR.dark, 0.55, 0.55, 0.06, rx, ry, rz + 0.44, 10, [HALF_PI, 0, 0]);
  head.box("#e8f6f8", 0.14, 0.42, 0.06, rx - 0.22, ry + 0.16, rz + 0.48, [0, 0, 0.6]);
  strut(head, brass, [eye(-1)[0] + 0.6, 3.2, eye(-1)[2] + 0.3], [eye(1)[0] - 0.6, 3.2, eye(1)[2] + 0.3], 0.13);
  // The spyglass over the other eye, angled a little out: an eyepiece, a bright drawn length, a leather grip and
  // the brass barrel, rimmed at each joint, and the lens at its end.
  const [ex, ey, ez] = eye(-1);
  const out = -0.14;
  const along = (t: number, up = 0): Pt => [ex + Math.sin(out) * t, ey + up, ez + 0.2 + Math.cos(out) * t];
  strut(head, bright, along(0.2), along(1.3), 0.5, 0.5, 10);
  head.ring(GEAR.dark, 0.54, 0.1, ...along(1.3), [0, out, 0]);
  strut(head, leather, along(1.3), along(2.15), 0.62, 0.62, 10);
  head.ring(brass, 0.65, 0.12, ...along(1.45), [0, out, 0]);
  head.ring(brass, 0.65, 0.12, ...along(2.0), [0, out, 0]);
  strut(head, brass, along(2.15), along(2.95), 0.72, 0.82, 10);
  head.ring(bright, 0.82, 0.16, ...along(2.95), [0, out, 0]);
  head.glowBall(trim, 0.6, ...along(2.7));
  // Its arm, from a knurled wheel on the band at the temple to a clamp round the drawn length.
  const temple: Pt = [-(ringAt(band, 4.1).rx + 0.15), 4.1, 1.4];
  head.cyl(brass, 0.5, 0.5, 0.32, ...temple, 10, [0, 0, HALF_PI]);
  head.ball(bright, 0.2, temple[0] - 0.2, temple[1], temple[2]);
  strut(head, brass, temple, along(0.85, 0.55), 0.14);
  head.ring(brass, 0.54, 0.1, ...along(0.85), [0, out, 0]);
}

/** The hats worn in the helmet slot that are drawn by their ref (lowWornHat, blockyHat): no diving helm's bowl. */
const WORN_HATS = new Set(["tricorn", "sun_hat", "bandana", "lookout_cap", "miners_lamp", "storm_crown", "keepers_cap", "souwester", "watch_cap", "feathered_cap", "beret"]);

/** Headgear worn as a hood (a mantle over the shoulders, see lowHood), by its ref: the hood's colour. */
const HOODS: Record<string, string> = { hood: GEAR.leather, cowl: "#3a3644" };
/** Whether worn headgear is a hood (see HOODS; an icon of "hood" is one too). */
const isHood = (helmet: { ref: string; icon: string }) => helmet.ref in HOODS || helmet.icon === "hood";

/**
 * A peaked cap: a crown wider at the top than its band, a line round the top of the band, a short shiny peak, and a
 * badge on the front (the Lookout's Cap's brass spyglass, or the Lightkeeper's Cap's lighthouse with its lamp lit).
 */
function peakedCap(head: Part, crownColor: string, bandColor: string, line: string, trim: string, badge: "spyglass" | "lighthouse") {
  const crown = fitted([[3.9, 3.86, 3.56], [4.9, 3.9, 3.6, -0.02], [6.0, 4.25, 4.0, 0.05], [6.55, 4.15, 3.9, 0], [6.8, 3.3, 3.05, -0.05], [6.9, 0.5, 0.5, -0.05]]);
  head.loft(crownColor, crown, 12);
  const band = fitted([[3.85, 3.96, 3.66], [4.7, 3.98, 3.68, -0.02]]);
  head.loft(bandColor, band, 12);
  head.loft(line, fitted([[4.7, 4.0, 3.7, -0.02], [4.86, 4.0, 3.7, -0.02]]), 12);
  brimPeak(head, GEAR.dark, band, 3.9);
  if (badge === "spyglass") {
    const f = facet(crown, 12, 5.4, 0, 0.12);
    spot(head, DIVE_BRASS, 0.62, 0.5, 0.2, 0, 5.4, f.z, [-0.25, 0, 0]);
    head.ball(trim, 0.2, 0, 5.4, f.z + 0.14, 0);
    return;
  }
  // A little gold lighthouse standing on the band, its lamp alight in the trim.
  const f = facet(band, 12, 4.3, 0, 0.1);
  head.box(GEAR.gold, 0.42, 0.9, 0.2, 0, 4.75, f.z + 0.05, [-0.1, 0, 0]);
  head.glowBall(trim, 0.24, 0, 5.4, f.z + 0.02);
  head.cone(GEAR.gold, 0.3, 0.35, 0, 5.75, f.z, 4);
}

/**
 * A short peak over the brow, angled a little down, following the curve of a band (rings round the head, its
 * lowest at `y`), as the Lantern Helm's: short, as the camera looks down on heroes and a longer one hides the eyes.
 */
function brimPeak(head: Part, c: string, band: readonly Ring[], y: number) {
  const f = ringAt(band, y);
  const peak: Pt[] = [];
  for (const [x, out] of [[0, 0.95], [1.6, 0.7], [2.9, 0.22]] as const) {
    const z = f.dz + f.rz * Math.sqrt(Math.max(0, 1 - (x / f.rx) ** 2));
    peak.push([x, y + 0.05, z - 0.1], [x, y - 0.15, z - 0.1], [x, y - 0.01 - out * 0.15, z + out], [x, y - 0.17 - out * 0.15, z + out]);
  }
  head.shape(c, sym(peak));
}

/** A hat worn in the helmet slot, rounded, by its ref (see WORN_HATS). False for a ref it does not draw. */
function lowWornHat(head: Part, ref: string, trim: string, look: Look): boolean {
  switch (ref) {
    case "tricorn":
      // Tricorn: black, edged in gold braid, with a cockade of the trim (the class tricorn's shape).
      lowHat(head, { ...look, hat: "tricorn", hatColor: "#25222c", accent: trim });
      return true;
    case "bandana": {
      // Bandana: red cloth tied close over the head, knotted at the back with two tails, spotted white, its hem
      // at the brow in the trim.
      const red = "#c23a30";
      lowHat(head, { ...look, hat: "kerchief", hatColor: red, knotSide: false });
      const cloth = fitted(grown(OVER_HAIR, -0.05));
      for (const [y, a] of [[4.5, 0.5], [4.6, -0.6], [5.5, 0], [5.6, 1.2], [5.4, -1.3], [6.4, 0.6], [6.5, -0.5], [4.7, 1.6], [4.8, -1.75], [6.2, 1.9], [6.3, -2.0], [7.0, 0]] as const) {
        head.ball("#f3ede0", 0.17, ...onRing(cloth, y, a, 0.04), 0, [1, 1, 0.6]);
      }
      head.loft(trim, fitted([[3.92, 3.76, 3.46], [4.15, 3.78, 3.48]]), 10);
      return true;
    }
    case "sun_hat": {
      // Straw Sun Hat: a wide brim of straw drooping a little at its edge, a ring of the weave across it, a round
      // crown and a band of the trim.
      const straw = "#e3c77e";
      head.loft(straw, fitted([[4.72, 5.95, 5.7, -0.05], [4.95, 5.95, 5.7, -0.05], [5.2, 3.9, 3.62, -0.05]]), 16);
      head.loft(tone(straw, -0.14), fitted([[5.02, 5.35, 5.1, -0.05], [5.1, 4.95, 4.7, -0.05]]), 16);
      head.loft(straw, fitted([[5.0, 3.72, 3.45, -0.05], [6.6, 3.45, 3.2, -0.1], [7.6, 3.05, 2.85, -0.12], [7.95, 2.0, 1.9, -0.12], [8.05, 0.4, 0.4, -0.12]]), 12);
      head.loft(trim, fitted([[5.15, 3.82, 3.55, -0.05], [5.85, 3.72, 3.45, -0.07]]), 12);
      return true;
    }
    case "lookout_cap":
      // Lookout's Cap: a navy peaked cap, its band dark with a line of the trim, and a brass spyglass badge.
      peakedCap(head, "#24365a", tone("#24365a", -0.25), trim, trim, "spyglass");
      return true;
    case "keepers_cap":
      // Lightkeeper's Cap: a white-topped peaked cap, a dark band with a gold cord, a gold lighthouse on the front.
      peakedCap(head, "#e8e4da", "#2a2a34", GEAR.gold, trim, "lighthouse");
      return true;
    case "souwester": {
      // Sou'wester: a yellow oilskin rain hat, a round crown, the brim short at the front and long behind, tipped
      // down at the back to keep the rain off the neck; a band of the trim.
      const oil = "#d8b13a";
      head.loft(oil, fitted([[4.6, 3.86, 3.56, -0.05], [5.8, 3.8, 3.5, -0.08], [6.9, 3.2, 2.95, -0.1], [7.5, 2.1, 1.95, -0.1], [7.75, 0.5, 0.5, -0.1]]), 12);
      head.loft(oil, fitted([[4.3, 5.1, 5.6, -1.0], [4.55, 5.1, 5.6, -1.0], [4.8, 3.9, 3.6, -0.05]]), 14, 0, 0, 0, [-0.16, 0, 0]);
      head.loft(trim, fitted([[4.8, 3.9, 3.6, -0.05], [5.3, 3.86, 3.56, -0.06]]), 12);
      return true;
    }
    case "watch_cap":
      // Watch Cap: a slate knitted cap with its cuff turned up, a stripe of the trim round the cuff.
      lowHat(head, { ...look, hat: "watchcap", hatColor: "#3a4a5e" });
      head.loft(trim, fitted([[4.75, 4.18, 3.88, -0.04], [4.98, 4.17, 3.87, -0.045]]), 10);
      return true;
    case "feathered_cap":
      // Feathered Cap: a soft green cap pushed back, and a long feather of the trim sweeping up behind, pinned with gold.
      lowHat(head, { ...look, hat: "feather", body: "#2f6a4a", accent: trim });
      head.ball(GEAR.gold, 0.32, -2.45, 5.6, -1.55, 0);
      return true;
    case "beret": {
      // Shanty Beret: a soft beret of deep red on a narrow band of the same cloth set straight on the brow, its full
      // crown puffed out past the head all round and slouched down over one ear, a pompom of the trim on top. One
      // loft from the band up, so no hair shows between them; the crown is tipped about the band (moved back across
      // by as much as the tip carries the band over) so the band stays put.
      const ber = "#8a3040";
      const tip = -0.16;
      head.loft(tone(ber, -0.1), fitted([[3.95, 3.9, 3.6], [4.35, 3.92, 3.62, -0.02]]), 12);
      head.loft(ber, fitted([[4.2, 3.86, 3.56, -0.02], [4.75, 4.45, 4.15, -0.08], [5.4, 5.0, 4.7, -0.14], [6.15, 5.05, 4.75, -0.16], [6.85, 4.4, 4.12, -0.16], [7.45, 3.2, 3.0, -0.16], [7.85, 1.5, 1.4, -0.16], [7.95, 0.3, 0.3, -0.16]]), 14, Math.sin(tip) * 4.2, 0, 0, [0, 0, tip]);
      // A seam round the crown where the top meets the side, a shade deeper.
      head.loft(tone(ber, -0.12), fitted([[5.98, 5.09, 4.79, -0.16], [6.18, 5.09, 4.79, -0.16]]), 14, Math.sin(tip) * 4.2, 0, 0, [0, 0, tip]);
      head.ball(trim, 0.45, -Math.sin(tip) * 3.75, 8.2, -0.16, 1);
      return true;
    }
    case "miners_lamp": {
      // Miner's Lamp: a snug leather cap with a dark band, and on its front a brass lamp on a bracket, its lens lit,
      // rimmed in the trim.
      const leather = "#6b4a2e";
      const cap = fitted([[3.95, 3.82, 3.52], [5.3, 3.8, 3.5, -0.05], [6.5, 3.16, 2.96, -0.1], [7.25, 2.0, 1.9, -0.1], [7.6, 0.6, 0.6, -0.1]]);
      head.loft(leather, cap, 12);
      const band = fitted([[3.8, 3.98, 3.68], [4.55, 3.98, 3.68, -0.02]]);
      head.loft(tone(leather, -0.2), band, 12);
      brimPeak(head, tone(leather, -0.1), band, 3.85);
      const f = facet(cap, 12, 5.3, 0, 0);
      head.box(DIVE_BRASS, 1.1, 1.3, 0.3, 0, 5.2, f.z + 0.1);
      head.cyl(DIVE_BRASS, 0.62, 0.7, 1.0, 0, 5.4, f.z + 0.7, 10, [HALF_PI, 0, 0]);
      head.cyl(tone(DIVE_BRASS, 0.15), 0.85, 0.65, 0.35, 0, 5.4, f.z + 1.3, 10, [HALF_PI, 0, 0]);
      head.ring(trim, 0.78, 0.11, 0, 5.4, f.z + 1.48);
      head.glowBall("#fff0b0", 0.62, 0, 5.4, f.z + 1.4);
      return true;
    }
    case "storm_crown": {
      // Storm Crown: a band of dark silver, rising round it in points like lightning bolts (tallest at the front),
      // and a stone of the trim, glowing, set in the front of the band.
      const silver = "#6c7380";
      const band = fitted([[4.25, 3.86, 3.56], [4.95, 3.86, 3.56, -0.02]]);
      head.loft(silver, band, 12);
      head.loft(tone(silver, 0.22), fitted([[4.9, 3.92, 3.62, -0.02], [5.05, 3.92, 3.62, -0.02]]), 12);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const tall = 1.4 + 0.9 * Math.max(0, Math.cos(a));
        const base = onRing(band, 4.95, a, -0.05);
        const side: Pt = [Math.cos(a), 0, -Math.sin(a)];
        const step = (p: Pt, up: number, along: number, out: number): Pt => [p[0] + side[0] * along + Math.sin(a) * out, p[1] + up, p[2] + side[2] * along + Math.cos(a) * out];
        const p1 = step(base, 0.45 * tall, 0.3, 0.06);
        const p2 = step(p1, 0.12 * tall, -0.45, 0.04);
        const p3 = step(p2, 0.5 * tall, 0.22, 0.06);
        strut(head, silver, base, p1, 0.24, 0.18);
        strut(head, silver, p1, p2, 0.17, 0.16);
        strut(head, silver, p2, p3, 0.17, 0.03);
        head.ball(tone(silver, 0.3), 0.08, ...p3, 0);
      }
      const f = facet(band, 12, 4.6, 0, 0.14);
      head.ring(tone(silver, 0.25), 0.46, 0.1, 0, 4.6, f.z);
      head.glowBall(trim, 0.42, 0, 4.6, f.z + 0.05);
      return true;
    }
  }
  return false;
}

/** A hat worn in the helmet slot, on the box figure, by its ref (see WORN_HATS). False for a ref it does not draw. */
function blockyHat(head: Part, ref: string, trim: string, look: Look): boolean {
  switch (ref) {
    case "tricorn":
      drawHat(head, { ...look, hat: "tricorn", hatColor: "#25222c", accent: trim });
      for (const s of [-1, 1]) head.box(GEAR.gold, 0.3, 0.3, 8, s * 5.3, 6.4, 0, [0, 0, -s * 0.4]);
      head.box(GEAR.gold, 9.5, 0.3, 0.3, 0, 6.85, -5.05, [-0.25, 0, 0]);
      return true;
    case "bandana":
      drawHat(head, { ...look, hat: "kerchief", hatColor: "#c23a30" });
      for (const [x, z] of [[-1.8, 3.3], [1.2, 3.3], [3.55, 0.5], [-3.55, -0.8]] as const) head.box("#f3ede0", Math.abs(x) > 3 ? 0.2 : 0.5, 0.5, Math.abs(x) > 3 ? 0.5 : 0.2, x, 5.6, z);
      head.box(trim, 7.1, 0.3, 6.6, 0, 4.7, -0.1);
      return true;
    case "sun_hat":
      head.cyl("#e3c77e", 6.6, 6.6, 0.4, 0, 5.9, 0, 12);
      head.cyl(tone("#e3c77e", -0.14), 5.2, 5.2, 0.45, 0, 5.9, 0, 12);
      head.cyl("#e3c77e", 4.4, 4.4, 0.5, 0, 5.95, 0, 12);
      head.cyl("#e3c77e", 3, 3.3, 2.4, 0, 7.3, 0, 8);
      head.cyl(trim, 3.4, 3.4, 0.6, 0, 6.5, 0, 8);
      return true;
    case "lookout_cap":
      head.box("#24365a", 7.2, 1.8, 6.8, 0, 6, 0);
      head.box("#24365a", 7.8, 0.6, 7.4, 0, 7.1, 0.1);
      head.box(tone("#24365a", -0.25), 7.3, 0.8, 6.9, 0, 5.1, 0);
      head.box(trim, 7.35, 0.2, 6.95, 0, 5.55, 0);
      head.box(GEAR.dark, 5, 0.3, 2, 0, 4.8, 3.9, [0.2, 0, 0]);
      head.box(DIVE_BRASS, 1.2, 1, 0.3, 0, 6.3, 3.5);
      return true;
    case "miners_lamp":
      head.box("#6b4a2e", 7.1, 3, 6.7, 0, 5.4, 0);
      head.box(tone("#6b4a2e", -0.2), 7.3, 0.7, 6.9, 0, 4.2, 0);
      head.cyl(DIVE_BRASS, 0.8, 0.9, 1.4, 0, 5.6, 3.9, 6, [HALF_PI, 0, 0]);
      head.box(trim, 1.6, 1.6, 0.2, 0, 5.6, 4.6);
      head.glowBox("#fff0b0", 1.1, 1.1, 0.3, 0, 5.6, 4.7);
      return true;
    case "storm_crown":
      head.box("#6c7380", 7.1, 0.9, 6.6, 0, 5.0, -0.1);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const [x, z] = [Math.sin(a) * 3.3, Math.cos(a) * 3.1];
        const tall = i === 0 ? 1.4 : 1;
        head.box("#6c7380", 0.45, 1 * tall, 0.45, x, 5.9 * 1, z, [0, a, 0.4]);
        head.box("#6c7380", 0.4, 1.1 * tall, 0.4, x + Math.cos(a) * 0.2, 6.8 + (tall - 1), z - Math.sin(a) * 0.2, [0, a, -0.4]);
      }
      head.glowBox(trim, 0.9, 0.9, 0.3, 0, 5.0, 3.3);
      return true;
  }
  return false;
}

/** Armor on the head, rounded: a hat (see WORN_HATS), a leather hood, the Spyglass Visor, or a diving helm (anything else). */
function lowWornHelmet(head: Part, helmet: { ref: string; icon: string }, trim: string, look: Look) {
  if (lowWornHat(head, helmet.ref, trim, look)) return;
  const rings = HEAD_RINGS[(chosen ?? face)?.headShape ?? "round"] ?? HEAD_RINGS.round;
  if (isHood(helmet)) {
    lowHood(head, HOODS[helmet.ref] ?? GEAR.leather, rings, trim);
    return;
  }
  if (helmet.ref === "boarding_helm") {
    // Boarding Helm: a steel morion, its brim swept up to a point front and back, a tall comb over the crown, gold
    // rivets round it, and a plume of the trim at the side.
    const steel = "#b8c0cb";
    const dome = fitted([[4.2, 3.95, 3.65], [5.5, 3.95, 3.65, -0.05], [6.8, 3.4, 3.15, -0.1], [7.7, 2.3, 2.15, -0.1], [8.1, 0.5, 0.5, -0.1]]);
    head.loft(steel, dome, 12);
    head.loft(GEAR.steel, fitted([[3.95, 4.75, 5.9, -0.1], [4.2, 4.75, 5.9, -0.1], [4.45, 3.98, 3.68]]), 14);
    for (const sz of [-1, 1]) head.shape(GEAR.steel, sym([[1.4, 4.0, sz * 5.4], [0, 5.2, sz * 6.6], [0, 3.95, sz * 6.1], [1.0, 4.25, sz * 5.1]]));
    head.shape(steel, [-0.13, 0.13].flatMap((x): Pt[] => [[x, 7.0, -2.8], [x, 8.05, 0], [x, 7.0, 2.6], [x, 8.4, -2.4], [x, 9.6, -0.2], [x, 8.5, 2.3]]));
    for (let i = 0; i < 10; i++) head.ball(GEAR.gold, 0.12, ...onRing(dome, 4.7, (i / 10) * Math.PI * 2, 0.03), 0);
    strut(head, trim, [-3.6, 5.4, -0.6], [-4.5, 7.7, -1.7], 0.36, 0.24);
    head.ball(trim, 0.42, -4.6, 7.9, -1.8, 0);
    return;
  }
  if (helmet.ref === "kettle_helm") {
    // Kettle Helm: a round steel cap on a broad brim drooping a little all round, a band of the trim, a knob on top.
    const steel = "#aeb6c2";
    head.loft(steel, fitted([[4.4, 3.95, 3.65], [5.8, 3.95, 3.65, -0.05], [7.0, 3.3, 3.05, -0.1], [7.8, 2.0, 1.9, -0.1], [8.05, 0.5, 0.5, -0.1]]), 12);
    head.loft(tone(steel, -0.1), fitted([[4.1, 6.1, 5.8, -0.05], [4.35, 6.2, 5.9, -0.05], [4.6, 3.98, 3.68]]), 16);
    head.loft(trim, fitted([[4.6, 4.0, 3.7], [5.1, 4.0, 3.7, -0.02]]), 12);
    head.ball(tone(steel, -0.1), 0.32, 0, 8.15, -0.1, 0);
    return;
  }
  if (helmet.ref === "visor" || helmet.icon === "brutal-helm") {
    lowSpyglassVisor(head, trim);
    return;
  }
  // The Diving Helm: a diver's helmet in dark iron, trimmed in brass, with a knob of its trim on the valve.
  lowDiverHelm(head, DIVE_IRON, DIVE_BRASS);
  head.ball(trim, 0.32, 0, 8.45, headDelta(4).dz);
}

/**
 * A chest over a narrow waist with the neck above it: the torso's own girth is its part's scale, and `sh` is
 * how much broader (or narrower) than that the shoulders are. `belt` is drawn at the waist if given.
 */
function lowChest(torso: Part, skin: string, cloth: string, sh: number, belt?: string): Ring[] {
  const rings = chestRings(sh);
  torso.cyl(skin, 1, 1.15, 1.6, 0, 6.6, 0, 6);
  torso.loft(cloth, rings);
  if (belt) torso.loft(belt, [around(rings, 0.85, 0.1, 0.02), around(rings, 1.75, 0.1, 0.05)]);
  return rings;
}

/**
 * The low-poly chest's rings, hips to neck, for shoulders `sh` as broad as the girth (see lowChest). A female
 * body's chest is fuller: its front comes forward from just above the waist to a bust and back to the usual
 * below the collarbone, the back as it was. Everything worn on the chest is built over these rings, so it fits.
 */
function chestRings(sh: number): Ring[] {
  const hip = m.hips;
  // Down at the hips the clothes come out over the tops of the thighs, so the legs don't poke through at the sides.
  const rings: Ring[] = [[-0.6, Math.max(2.85 * hip, thighReach(-0.6)), 1.95 + (hip - 1) * 0.6, 0], [0.4, Math.max(2.6 * hip, thighReach(0.4)), 1.8 + (hip - 1) * 0.5, 0], [1.6, 2.45 * (1 + hip) * 0.5, 1.7, 0.05], [3.6, 3.3 * (1 + sh) * 0.5, 2.05, 0.15], [5.3, 4.05 * sh, 2, 0.05], [6.1, 3.1 * sh, 1.6, -0.05], [6.5, 1.4, 1.2, 0]];
  if (!m.bust) return rings;
  // Brought forward by `by` at `y`: half on its depth and half on its middle, so its back stays where it was.
  const fuller = (y: number, by: number): Ring => {
    const r = ringAt(rings, y);
    return [y, r.rx, r.rz + by / 2, r.dz + by / 2];
  };
  const bust = 0.65 * m.bust;
  return [...rings.slice(0, 4), fuller(4.15, bust), fuller(4.75, bust * 0.55), ...rings.slice(4)];
}

/**
 * A point on the front of the low-poly chest (`rings`) at `x` across and `y` up, `out` further out along the
 * surface, and which way the surface faces there (radians about y, 0 straight ahead): where to lay a chain or
 * pin a badge so it lies on the chest, not in it.
 */
function onChest(rings: readonly Ring[], x: number, y: number, out: number): { at: Pt; yaw: number } {
  const r = ringAt(rings, y);
  const u = Math.min(0.95, Math.abs(x) / r.rx);
  const z = r.rz * Math.sqrt(1 - u * u);
  // The ellipse's outward normal at (x, z): (x / rx², z / rz²).
  const nx = x / (r.rx * r.rx);
  const nz = z / (r.rz * r.rz);
  const n = Math.hypot(nx, nz);
  return { at: [x + (nx / n) * out, y, z + r.dz + (nz / n) * out], yaw: Math.atan2(nx, nz) };
}

/**
 * An amulet worn over the low-poly chest, big enough to read on a figure across the harbour: a chain from the
 * shoulders down the front to a pendant at mid-chest, below the chin (and a hood's mantle), or a badge pinned
 * over the heart. `over` is how far whatever is worn stands out past the chest (a hauberk's plates, a
 * greatcoat's buttons), so it lies on top of them. A long beard down the chest would hide it, so with one the
 * pendant hangs (or the badge is pinned) on the front of the beard and swings with it. The stone glows in the
 * item's rarity colour.
 */
/** What hangs from an amulet's chain (see AMULET_LOOKS). */
type Pendant = "stone" | "key" | "rock" | "anchor" | "shell" | "wood" | "locket" | "bolt" | "compass" | "tooth" | "whistle" | "medallion";

/** How an amulet is worn, by its ref: a badge pinned on, or a pendant on a chain or cord. */
type AmuletLook = { badge: true } | { pendant: Pendant; chain: string; cord?: boolean; beads?: string };

const AMULET_LOOKS: Record<string, AmuletLook> = {
  badge: { badge: true },
  lighthouse_key: { pendant: "key", chain: GEAR.gold },
  lanyard: { pendant: "stone", chain: GEAR.gold },
  ballast_pendant: { pendant: "rock", chain: GEAR.leather, cord: true },
  anchor_pendant: { pendant: "anchor", chain: GEAR.iron },
  shell_necklace: { pendant: "shell", chain: GEAR.paper, cord: true, beads: "#f2b8a8" },
  driftwood_charm: { pendant: "wood", chain: GEAR.leather, cord: true },
  star_locket: { pendant: "locket", chain: GEAR.gold },
  storm_pendant: { pendant: "bolt", chain: GEAR.iron },
  compass: { pendant: "compass", chain: GEAR.gold },
  scrimshaw: { pendant: "tooth", chain: GEAR.leather, cord: true },
  tin_whistle: { pendant: "whistle", chain: GEAR.leather, cord: true },
  medallion: { pendant: "medallion", chain: GEAR.gold },
};

function lowAmulet(torso: Part, ref: string, trim: string, sh: number, over: number) {
  const look = AMULET_LOOKS[ref] ?? AMULET_LOOKS.lanyard;
  const rings = chestRings(sh);
  const lift = over + 0.2;
  // The part it is drawn on, where on it the pendant hangs from (or the badge is pinned), and which way that
  // faces; `put` is a frame there: `dx` across, `dy` up, `dz` out.
  const beard = beardFront;
  const on = beard?.part ?? torso;
  const { at, yaw } = beard ? { at: [beard.at[0], beard.at[1], beard.at[2] + 0.1] as Pt, yaw: 0 } : "badge" in look ? onChest(rings, 1.75, 3.05, lift) : onChest(rings, 0, 3.2, lift);
  const rot: Rot = [0, yaw, 0];
  const put = (dx: number, dy: number, dz: number): [number, number, number] => [at[0] + Math.cos(yaw) * dx + Math.sin(yaw) * dz, at[1] + dy, at[2] - Math.sin(yaw) * dx + Math.cos(yaw) * dz];
  if ("badge" in look) {
    // The Harbormaster's Badge: a crowned heart on a gold boss, facing out.
    spot(on, GEAR.gold, 1.05, 1.15, 0.3, ...put(0, 0, 0), rot);
    // A heart: two lobes and a point, a little proud of the boss.
    for (const s of [-1, 1]) on.glowBall(trim, 0.38, ...put(s * 0.3, 0.12, 0.25));
    on.glowBox(trim, 0.6, 0.6, 0.25, ...put(0, -0.2, 0.25), [0, yaw, Math.PI / 4]);
    // Its crown: three gold points over the top.
    for (const s of [-1, 0, 1]) on.cone(GEAR.gold, 0.2, s === 0 ? 0.6 : 0.45, ...put(s * 0.42, 1.05 + (s === 0 ? 0.08 : 0), 0.2), 4, rot);
    return;
  }
  const thick = look.cord ? 0.13 : 0.17;
  if (beard) {
    // Over a beard, the chain comes out from under it at the top.
    for (const s of [-1, 1]) strut(on, look.chain, put(s * 0.95, 1.6, -0.15), put(0, 0, 0), thick);
  } else {
    // The chain: from either shoulder, close round the neck, down over the chest to where the pendant hangs.
    const path: [number, number][] = [[1.45, 5.85], [1.4, 5.1], [1.15, 4.2], [0.65, 3.45], [0, 3.2]];
    for (const s of [-1, 1]) {
      for (let i = 0; i + 1 < path.length; i++) {
        const a = onChest(rings, s * path[i][0], path[i][1], lift - 0.05).at;
        const b = onChest(rings, s * path[i + 1][0], path[i + 1][1], lift - 0.05).at;
        strut(torso, look.chain, a, b, thick);
        // Beads strung along it (a string of shells), at each bend below the collar.
        if (look.beads && i > 0) torso.ball(look.beads, 0.22, ...b);
      }
    }
  }
  pendant(on, look.pendant, trim, put, rot);
}

/** What hangs at the foot of an amulet's chain, by its kind (see lowAmulet: `put` is the frame there). */
function pendant(on: Part, kind: Pendant, trim: string, put: (dx: number, dy: number, dz: number) => [number, number, number], rot: Rot) {
  const yaw = rot[1];
  const turned = (z: number): Rot => [0, yaw, z];
  switch (kind) {
    case "key":
      // The Lighthouse Key, hanging by its bow: a gold ring with the stone in it, a shaft, and two teeth.
      on.ring(GEAR.gold, 0.55, 0.18, ...put(0, -0.5, 0.05), rot);
      on.glowBall(trim, 0.4, ...put(0, -0.5, 0.1));
      on.box(GEAR.gold, 0.34, 1.25, 0.3, ...put(0, -1.55, 0), rot);
      on.box(GEAR.gold, 0.55, 0.3, 0.3, ...put(0.4, -2, 0), rot);
      on.box(GEAR.gold, 0.4, 0.3, 0.3, ...put(0.33, -1.62, 0), rot);
      return;
    case "rock":
      // A smooth grey stone, bound round its middle.
      on.ball("#7c8088", 0.72, ...put(0, -0.9, 0.05), 1, [1, 1.15, 0.7]);
      on.box(trim, 1.5, 0.2, 1.05, ...put(0, -0.8, 0.05), rot);
      return;
    case "anchor":
      on.ring(trim, 0.17, 0.07, ...put(0, -0.35, 0.1), rot);
      on.box(trim, 0.2, 1.2, 0.2, ...put(0, -1.05, 0.1), rot);
      on.box(GEAR.iron, 0.85, 0.16, 0.22, ...put(0, -0.65, 0.1), rot);
      on.box(trim, 1, 0.18, 0.2, ...put(0, -1.62, 0.1), rot);
      for (const s of [-1, 1]) on.cone(trim, 0.13, 0.35, ...put(s * 0.5, -1.42, 0.1), 4, turned(s * 0.35));
      return;
    case "shell":
      // A scallop, its ridges darker.
      spot(on, trim, 0.62, 0.55, 0.25, ...put(0, -0.8, 0.05), rot);
      for (const s of [-1, 0, 1]) on.box(darker(trim, 0.7), 0.07, 0.75, 0.08, ...put(s * 0.28, -0.8, 0.2), turned(-s * 0.35));
      return;
    case "wood":
      // A bead, and a twist of driftwood hung crosswise below it.
      on.ball(trim, 0.24, ...put(0, -0.35, 0.12));
      on.box("#a89880", 1.5, 0.28, 0.28, ...put(0, -0.85, 0.1), turned(0.15));
      on.box("#a89880", 0.16, 0.5, 0.16, ...put(0.35, -1.12, 0.1), turned(0.5));
      return;
    case "locket":
      // A round gold locket, an eight-pointed star glowing on its lid.
      spot(on, GEAR.gold, 0.66, 0.66, 0.32, ...put(0, -0.85, 0), rot);
      for (const z of [0, Math.PI / 4]) on.glowBox(trim, 0.36, 0.36, 0.1, ...put(0, -0.85, 0.2), turned(z));
      return;
    case "bolt":
      // A bolt of lightning, in three strokes.
      on.glowBox(trim, 0.2, 0.6, 0.14, ...put(0.12, -0.55, 0.12), turned(-0.5));
      on.glowBox(trim, 0.45, 0.16, 0.14, ...put(0, -0.86, 0.12), turned(0.3));
      on.glowBox(trim, 0.18, 0.65, 0.14, ...put(-0.1, -1.2, 0.12), turned(-0.5));
      return;
    case "compass":
      // A brass compass, open: its card, and the needle's north end glowing.
      spot(on, GEAR.gold, 0.68, 0.68, 0.32, ...put(0, -0.85, 0), rot);
      spot(on, GEAR.paper, 0.52, 0.52, 0.1, ...put(0, -0.85, 0.16), rot);
      on.glowBox(trim, 0.1, 0.4, 0.06, ...put(0, -0.68, 0.24), rot);
      on.box(GEAR.dark, 0.1, 0.34, 0.06, ...put(0, -1.03, 0.24), rot);
      return;
    case "tooth":
      // A whale's tooth hung point down from a leather cap, a line scratched on it.
      on.cyl(GEAR.leather, 0.3, 0.3, 0.16, ...put(0, -0.45, 0.1), 6, rot);
      on.cone(GEAR.bone, 0.3, 1.05, ...put(0, -1.05, 0.1), 6, turned(Math.PI));
      on.box(trim, 0.32, 0.07, 0.06, ...put(0, -0.8, 0.36), rot);
      return;
    case "whistle":
      // A tin whistle hung mouthpiece up, a band of colour below the mouth.
      on.box(GEAR.iron, 0.3, 0.3, 0.3, ...put(0, -0.45, 0.12), rot);
      on.cyl(GEAR.steel, 0.13, 0.13, 1.1, ...put(0, -1.1, 0.12), 6, rot);
      on.cyl(trim, 0.16, 0.16, 0.18, ...put(0, -0.7, 0.12), 6, rot);
      return;
    case "medallion":
      // A broad gold disc, a disc of colour in its middle.
      spot(on, GEAR.gold, 0.88, 0.88, 0.3, ...put(0, -1, 0), rot);
      spot(on, trim, 0.48, 0.48, 0.1, ...put(0, -1, 0.16), rot);
      return;
    case "stone":
      // The Lucky Lanyard: a stone in a gold setting.
      spot(on, GEAR.gold, 0.75, 0.9, 0.3, ...put(0, -0.7, 0), rot);
      on.glowBall(trim, 0.55, ...put(0, -0.7, 0.2));
  }
}

/** What sits on the outside of a worn ring (see RING_LOOKS). */
type RingTop = "stone" | "seal" | "glass" | "blade" | "coral" | "knot" | "inlay" | "scroll" | "link" | "whipping" | "stripe";

/** How a ring is worn on the low-poly mitt, by its ref: its band's colour ("trim", the rarity's), and what is on it. */
interface RingLook {
  band: string;
  /** One on each hand (the Mooring Bands); else on the right. */
  both?: boolean;
  /** A broad band, taller and thicker. */
  broad?: boolean;
  top?: RingTop;
}

const RING_LOOKS: Record<string, RingLook> = {
  ring: { band: GEAR.gold, top: "stone" },
  bands: { band: "trim", both: true },
  chain_ring: { band: GEAR.iron, top: "link" },
  hawser_ring: { band: ROPE, broad: true, top: "whipping" },
  signet: { band: GEAR.gold, top: "seal" },
  whalebone_ring: { band: GEAR.bone, broad: true, top: "inlay" },
  coral_ring: { band: GEAR.gold, top: "coral" },
  stormglass_ring: { band: GEAR.steel, top: "glass" },
  cutpurse_ring: { band: "#4a4f5c", top: "blade" },
  seaglass_ring: { band: GEAR.steel, top: "stone" },
  fiddlers_ring: { band: GEAR.gold, top: "scroll" },
  hornpipe_band: { band: "#c87a4a", both: true, broad: true, top: "stripe" },
  knot_ring: { band: GEAR.leather, top: "knot" },
};

/**
 * A ring on the low-poly mitt (lowHand), round the knuckles below the thumb, as RING_LOOKS has it: a band on the
 * right hand (or one on each), with whatever sits on its outside out to the side and a little forward.
 */
function lowRing(armR: Part, armL: Part, ref: string, trim: string, hook = 0) {
  const look = RING_LOOKS[ref] ?? RING_LOOKS.ring;
  const band = look.band === "trim" ? trim : look.band;
  const rings: Ring[] = look.broad ? [[-5.95, 1.2, 1.15, 0.15], [-5.62, 1.32, 1.27, 0.14], [-5.28, 1.22, 1.17, 0.13]] : [[-5.82, 1.2, 1.15, 0.15], [-5.42, 1.26, 1.2, 0.13]];
  // A hook has no fingers to wear one on (see lowHook): a pair on the hand there is, a single ring on the left.
  const hands = look.both ? ([[armR, -1], [armL, 1]] as const).filter(([, s]) => hook !== s) : [hook === -1 ? ([armL, 1] as const) : ([armR, -1] as const)];
  for (const [arm, s] of hands) {
    arm.loft(band, rings, 8);
    if (look.top) ringTop(arm, look.top, s, band, trim);
  }
}

/** What sits on the outside of a ring on the hand `s` (the right is -1: outward is -x), by its kind. */
function ringTop(arm: Part, top: RingTop, s: number, band: string, trim: string) {
  const a = 0.75;
  const y = -5.62;
  /** A point `r` out from the finger's middle at `a` round from straight ahead (outward). */
  const on = (r: number, at = a, dy = 0): [number, number, number] => [s * Math.sin(at) * r, y + dy, Math.cos(at) * r * 0.94 + 0.14];
  const facing: Rot = [0, s * a, 0];
  switch (top) {
    case "stone":
      arm.ball(band, 0.44, ...on(1.3));
      arm.glowBall(trim, 0.42, ...on(1.6));
      return;
    case "seal":
      arm.box(band, 0.85, 0.85, 0.35, ...on(1.42), facing);
      arm.glowBox(trim, 0.55, 0.55, 0.1, ...on(1.62), facing);
      return;
    case "glass":
      arm.ball(band, 0.36, ...on(1.3));
      arm.glowBall(trim, 0.4, ...on(1.62));
      arm.glowBall(trim, 0.28, ...on(1.95));
      return;
    case "blade":
      arm.box(GEAR.steel, 0.16, 0.26, 0.85, ...on(1.65), facing);
      arm.glowBall(trim, 0.26, ...on(1.35, 0.15));
      return;
    case "coral":
      for (const [dx, lean] of [[-0.18, 0.4], [0.05, 0], [0.22, -0.45]] as const) {
        const [x, , z] = on(1.4);
        arm.cone("#e0604e", 0.13, 0.65, x + dx, y + 0.3, z, 4, [0, 0, lean]);
      }
      arm.ball(trim, 0.26, ...on(1.5, a, 0.05));
      return;
    case "knot":
      arm.ball(trim, 0.42, ...on(1.4));
      for (const dy of [-0.25, 0.25]) arm.ball(trim, 0.22, ...on(1.5, a + 0.3, dy));
      return;
    case "inlay":
      arm.glowBox(trim, 0.6, 0.3, 0.12, ...on(1.36), facing);
      return;
    case "scroll":
      arm.ring(GEAR.wood, 0.3, 0.11, ...on(1.55, a, 0.1), [0, s * a + Math.PI / 2, 0]);
      arm.glowBall(trim, 0.2, ...on(1.55, a, 0.1));
      return;
    case "link":
      arm.ring(trim, 0.32, 0.1, ...on(1.62), facing);
      return;
    case "whipping": {
      // Turns of twine bound round the rope, across it.
      const [tx, tz] = [s * Math.cos(a), -Math.sin(a)];
      arm.ring(trim, 0.3, 0.12, ...on(1.24), [0, Math.atan2(tx, tz), 0]);
      return;
    }
    case "stripe":
      arm.loft(trim, [[-5.72, 1.36, 1.31, 0.14], [-5.52, 1.37, 1.32, 0.14]], 8);
  }
}

/**
 * How far out from the middle the outside of a thigh reaches at height `y` (the torso's own units; the hips are
 * at 0), with room for trousers or greaves over it: what the clothes at the waist have to cover.
 */
function thighReach(y: number): number {
  const fuller = 0.5 + 0.5 * m.hips;
  return 1.7 * m.hips + (ringAt(THIGH, y).rx * m.legGirth + 0.14) * fuller + 0.12;
}

/** A ring just outside `rings` at height `y`, `by` larger all round. */
function around(rings: readonly Ring[], y: number, by: number, dz = 0): Ring {
  const r = ringAt(rings, y);
  return [y, r.rx + by, r.rz + by, r.dz + dz];
}

/** The class's tunic, belted, with a placket down the front. */
function lowTorso(torso: Part, look: Look, sh: number) {
  const rings = lowChest(torso, look.skin, look.body, sh, look.accent);
  placket(torso, tone(look.body, 0.08), rings, 0.4, 2.8, 5.4, 0.08);
  torso.shape(GEAR.gold, sym([[0.6, 0.85, 1.75], [0.6, 1.75, 1.8], [0.5, 0.95, 2.05], [0.5, 1.65, 2.08]]));
}

/**
 * A strip down the front of the chest (`rings`), `w` either side of the middle, from `y0` up to `y1`, lying on it
 * `lift` proud: a placket, following the chest's shape however full it is.
 */
function placket(torso: Part, c: string, rings: readonly Ring[], w: number, y0: number, y1: number, lift: number) {
  const ys = Array.from({ length: 7 }, (_, i) => y0 + ((y1 - y0) * i) / 6);
  const at = (by: number) => ys.map((y): Pt[] => [-w, 0, w].map((x): Pt => [x, y, faceAt(rings, y) + by]));
  torso.sheet(c, at(lift), at(-0.12));
}

/** What is under the clothes: a plain linen vest, and short drawers on the hips. */
const LINEN = "#e6dcc4";
function lowUndershirt(torso: Part, skin: string, sh: number) {
  const rings = lowChest(torso, skin, LINEN, sh);
  // Its neckline: the skin of the chest showing in a little V, laid flat on the chest's front face (an inlay,
  // with no outline), not standing off it as a block.
  const v: [number, number][] = [[-0.8, 5.95], [0.8, 5.95], [0, 4.65], [0, 6.3]];
  torso.inlay(skin, v.flatMap(([x, y]): Pt[] => [[x, y, faceAt(rings, y) + 0.03], [x, y, faceAt(rings, y) - 0.12]]));
  // The drawers' waistband, round the hips.
  torso.loft(tone(LINEN, -0.06), [around(rings, -0.7, 0.06), around(rings, 0.3, 0.06)]);
}

/**
 * The skirts of a long coat, open at the front, as two panels round the legs from the waist to the shin:
 * each a slice of a flaring ring from `a0` to `a1` (radians from +z, toward +x), a little thick.
 */
function coatPanel(part: Part, color: string, s: number, a0: number, a1: number, grow = 0, span?: [top: number, bottom: number]) {
  const steps = 6;
  // The skirts flare over the hips, wider for wide ones, and out over the tops of the thighs.
  const all: [number, number, number, number][] = [
    [1.4, 2.85 * (1 + m.hips) * 0.5 + grow, 2 + grow, 0.05],
    [0.2, Math.max(3.1 * m.hips, thighReach(0.2) + 0.1) + grow, 2.25 + grow, 0],
    [coatHem(), Math.max(3.4 * m.hips, thighReach(0.2) + 0.25) + grow, 2.6 + grow, -0.15],
  ];
  // Only the stretch from `span`'s top to its bottom (a skirt folded at the knee is two): the rings inside it, and
  // one at each end, between the rings either side of it.
  const at = (y: number): [number, number, number, number] => {
    const i = Math.max(0, all.findIndex(([ry], k) => k + 1 < all.length && y <= ry && y >= all[k + 1][0]));
    const [p, q] = [all[i], all[i + 1]];
    const t = (p[0] - y) / (p[0] - q[0]);
    return [y, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t, p[3] + (q[3] - p[3]) * t];
  };
  const rings = span ? [at(span[0]), ...all.filter(([y]) => y < span[0] && y > span[1]), at(span[1])] : all;
  // A thin shell of cloth, hollow inside: built as small curved tiles, one per step round and per band down, each
  // the smallest solid holding its corners on the outer face and the same a cloth's thickness further in. (One
  // solid round the whole arc would fill the inside of the curve, a slab between the legs.)
  const thick = 0.16;
  const on = (a: number, [y, rx, rz, dz]: [number, number, number, number], inset: number): Pt => [s * Math.sin(a) * (rx - inset), y, Math.cos(a) * (rz - inset) + dz];
  for (let i = 0; i < steps; i++) {
    const [p, q] = [a0 + ((a1 - a0) * i) / steps, a0 + ((a1 - a0) * (i + 1)) / steps];
    for (let j = 0; j + 1 < rings.length; j++) {
      const pts: Pt[] = [];
      for (const a of [p, q]) for (const r of [rings[j], rings[j + 1]]) for (const inset of [0, thick]) pts.push(on(a, r, inset));
      part.shape(color, pts);
    }
  }
}

/** An arm in a sleeve with a cuff, from the shoulder joint down. */
const SLEEVE: Ring[] = [[-3.9, 0.95, 0.95], [-2.6, 1.05, 1.05], [-1, 1.2, 1.22], [0.2, 1.32, 1.32], [0.95, 0.75, 0.75]];
function lowSleeve(arm: Part, cloth: string, cuff: string) {
  arm.loft(cloth, SLEEVE, 6);
  arm.loft(cuff, [[-4.15, 1.08, 1.08], [-3.45, 1.1, 1.1]], 6);
}

/** A tunic sleeve rolled up above the elbow, the turned-back cuff fat round the arm, and the forearm bare below. */
function lowRolledSleeve(arm: Part, skin: string, cloth: string) {
  arm.loft(skin, BARE_ARM.slice(0, 3), 6);
  arm.loft(cloth, [[-1.6, 1.2, 1.22], [-1, 1.22, 1.24], [0.2, 1.32, 1.32], [0.95, 0.75, 0.75]], 6);
  arm.loft(tone(cloth, 0.07), [[-2.05, 1.24, 1.26], [-1.8, 1.36, 1.38], [-1.4, 1.36, 1.38], [-1.2, 1.26, 1.28]], 6);
}

/** A bare arm, with the vest's short sleeve over the shoulder. */
const BARE_ARM: Ring[] = [[-4.2, 0.85, 0.85], [-2.6, 0.98, 0.98], [-1, 1.12, 1.14], [0.2, 1.2, 1.2], [0.85, 0.7, 0.7]];
function lowBareArm(arm: Part, skin: string) {
  arm.loft(skin, BARE_ARM, 6);
  arm.loft(LINEN, [[-1.2, 1.24, 1.26], [0.3, 1.36, 1.36], [1, 0.8, 0.8]], 6);
}

// ---------- tattoos ----------

/** How big an ink cell is on the body, in its part's units before scaling. */
const INK_CELL = 0.13;

/**
 * Where an ink region's grid lies on the body (see INK_REGIONS): the loft it is drawn on, in its part's space
 * before the part is scaled, with how many sides it has; and the grid's half width and top there. The grid is
 * seen square on, from the front or the back, so a cell lands on the body where it is seen to be.
 */
export interface InkSurface {
  rings: readonly Ring[];
  sides: number;
  half: number;
  top: number;
  cell: number;
}

export function inkSurface(region: InkRegion, look?: Pick<Appearance, "headShape"> | null): InkSurface {
  const cell = INK_CELL;
  const half = (INK_REGIONS[region].cols * cell) / 2;
  switch (region) {
    case "head":
      return { rings: HEAD_RINGS[look?.headShape ?? "round"] ?? HEAD_RINGS.round, sides: 8, half, top: 6.64, cell };
    case "armR":
    case "armL":
      // From just under the vest's sleeve to the wrist.
      return { rings: BARE_ARM, sides: 6, half, top: -0.87, cell };
    case "thighR":
    case "thighL":
      // From just under the drawers to the knee.
      return { rings: THIGH, sides: 6, half, top: -1.46, cell };
    default:
      // From the knee down to the ankle.
      return { rings: SHIN, sides: 6, half, top: 0, cell };
  }
}

/** A loft's cross-section at height `y`: its corners, round from the front, in (x, z). */
function section(rings: readonly Ring[], sides: number, y: number): [number, number][] {
  const r = ringAt(rings, y);
  return Array.from({ length: sides }, (_, k) => {
    const a = ((k + 0.5) / sides) * Math.PI * 2;
    return [Math.sin(a) * r.rx, Math.cos(a) * r.rz + r.dz];
  });
}

/** How far out to either side a loft reaches at height `y` (0 above or below it): its outline seen square on. */
export function inkAcross(surface: InkSurface, y: number): number {
  const { rings } = surface;
  if (y < rings[0][0] || y > rings[rings.length - 1][0]) return 0;
  return Math.max(...section(rings, surface.sides, y).map(([x]) => Math.abs(x)));
}

/**
 * The point on a loft at height `y` and across `x`, on its front (or back), lifted a little off it, outward
 * along the face it lies on.
 */
function onSurface(surface: InkSurface, x: number, y: number, back: boolean): [number, number, number] {
  const pts = section(surface.rings, surface.sides, y);
  const reach = Math.max(...pts.map(([px]) => Math.abs(px)));
  const cx = Math.max(-reach * 0.999, Math.min(reach * 0.999, x));
  let best: { z: number; nx: number; nz: number } | null = null;
  for (let k = 0; k < pts.length; k++) {
    const [ax, az] = pts[k];
    const [bx, bz] = pts[(k + 1) % pts.length];
    if (ax === bx || cx < Math.min(ax, bx) || cx > Math.max(ax, bx)) continue;
    const z = az + ((cx - ax) / (bx - ax)) * (bz - az);
    if (best && (back ? z >= best.z : z <= best.z)) continue;
    // Outward from the loft: the edge's normal, turned away from its middle.
    let nx = bz - az;
    let nz = -(bx - ax);
    const len = Math.hypot(nx, nz) || 1;
    nx /= len;
    nz /= len;
    const midZ = (az + bz) / 2 - ringAt(surface.rings, y).dz;
    if (nx * (ax + bx) / 2 + nz * midZ < 0) {
      nx = -nx;
      nz = -nz;
    }
    best = { z, nx, nz };
  }
  if (!best) return [cx, y, 0];
  const lift = 0.035;
  return [cx + best.nx * lift, y, best.z + best.nz * lift];
}

/**
 * Lay one side's inked cells over a loft on `part`: each cell cut where the loft's faces turn and where its
 * rings change, so every piece lies flat on the face under it, and gathered into one mesh per shade.
 */
function inkOn(part: Part, surface: InkSurface, cols: number, view: InkView, cells: Map<number, number>) {
  const { half, top, cell, rings } = surface;
  const back = view === "b";
  // Seen from the front, the grid's left is the figure's right (-x); from the back, its left.
  const xAt = (c: number) => (back ? half - c * cell : -half + c * cell);
  /** The triangles of each ink (a colour at a level), to lie over the skin as see-through as it was inked. */
  const byInk = new Map<number, number[]>();
  for (const [at, ink] of cells) {
    const c = at % cols;
    const r = Math.floor(at / cols);
    const yTop = top - r * cell;
    const yBottom = yTop - cell;
    const xa = Math.min(xAt(c), xAt(c + 1));
    const xb = Math.max(xAt(c), xAt(c + 1));
    if (Math.abs((xa + xb) / 2) >= inkAcross(surface, (yTop + yBottom) / 2)) continue;
    if (!byInk.has(ink)) byInk.set(ink, []);
    const out = byInk.get(ink)!;
    const ys = [yBottom, ...rings.map((ring) => ring[0]).filter((y) => y > yBottom && y < yTop), yTop];
    for (let i = 0; i + 1 < ys.length; i++) {
      const [y0, y1] = [ys[i], ys[i + 1]];
      const mid = (y0 + y1) / 2;
      const reach = inkAcross(surface, mid);
      if (reach <= 0) continue;
      const turns = section(rings, surface.sides, mid).map(([x]) => x);
      const xs = [Math.max(xa, -reach), ...turns.filter((x) => x > xa && x < xb), Math.min(xb, reach)].sort((p, q) => p - q);
      for (let j = 0; j + 1 < xs.length; j++) {
        const [x0, x1] = [xs[j], xs[j + 1]];
        if (x1 - x0 < 1e-4) continue;
        const a = onSurface(surface, x0, y0, back);
        const b = onSurface(surface, x1, y0, back);
        const c2 = onSurface(surface, x1, y1, back);
        const d = onSurface(surface, x0, y1, back);
        // Wound to face out: toward +z on the front, -z on the back.
        if (back) out.push(...a, ...c2, ...b, ...a, ...d, ...c2);
        else out.push(...a, ...b, ...c2, ...a, ...c2, ...d);
      }
    }
  }
  for (const [ink, positions] of byInk) {
    if (positions.length) part.inkGeometry(INK_COLORS[inkColorOf(ink) - 1] ?? INK_COLORS[0], inkLevelOf(ink) / INK_LEVELS, positions);
  }
}

/** The colour a cell of ink shows on this skin: its ink laid over the skin, as strongly as it was inked. */
export function inkOver(skin: string, cell: number): string {
  const ink = INK_COLORS[inkColorOf(cell) - 1] ?? INK_COLORS[0];
  return `#${new THREE.Color(skin).lerp(new THREE.Color(ink), inkLevelOf(cell) / INK_LEVELS).getHexString()}`;
}

/** Draw the tattoos a hero drew on `region`, front and back, on the part it lies on. */
function inkPart(part: Part, region: InkRegion, ink: Ink) {
  const surface = inkSurface(region, chosen);
  const { cols } = INK_REGIONS[region];
  for (const view of ["f", "b"] as const) {
    const cells = decodeInk(ink[`${region}.${view}`], cols);
    if (cells.size) inkOn(part, surface, cols, view, cells);
  }
}

/**
 * The ink a stock figure's Look `tattoos` lays on `region` seen from `view`: its cells, on the same grids a hero draws
 * theirs on, so it is laid by the same code (inkOn). Bare forearms get bands at the elbow and wrist with a zigzag
 * between; the head, a diamond and a line on the brow and a pair of stripes on each cheek from the front, and
 * zigzag bands across the crown from behind. Any look can have them: the pattern follows its region, not its kind.
 */
function tattooCells(region: InkRegion, view: InkView, color: number): Map<number, number> {
  const { cols } = INK_REGIONS[region];
  const cells = new Map<number, number>();
  const ink = inkCell(color, INK_LEVELS);
  const put = (row: number, col: number) => {
    if (col >= 0 && col < cols && row >= 0) cells.set(row * cols + col, ink);
  };
  const run = (row: number, from: number, to: number) => {
    for (let c = from; c <= to; c++) put(row, c);
  };
  if (region === "armR" || region === "armL") {
    for (const r of [1, 2, 23, 24]) run(r, 0, cols - 1);
    // A zigzag down the arm, two cells thick, between the bands.
    for (let r = 5; r <= 20; r++) {
      const k = Math.abs(((r - 5) % 8) - 4);
      run(r, 5 + k * 2, 6 + k * 2);
    }
  } else if (region === "head") {
    if (view === "f") {
      // A diamond over the brow with a line rising from it, and two stripes down each cheek.
      for (let r = 11; r <= 17; r++) {
        const d = Math.abs(r - 14);
        run(r, 28 - (3 - d), 27 + (3 - d));
      }
      for (let r = 4; r <= 10; r++) run(r, 27, 28);
      for (const [a, b] of [[17, 18], [20, 21], [34, 35], [37, 38]]) for (let r = 28; r <= 35; r++) run(r, a, b);
    } else {
      for (const top of [12, 22]) {
        for (let c = 12; c <= 43; c++) {
          const k = Math.abs(((c - 12) % 8) - 4);
          run(top + (k >> 1), c, c);
        }
      }
    }
  }
  return cells;
}

/** A stock figure's tattoos (its Look `tattoos`) on `region` of `part`, front and back. */
function tattooPart(part: Part, region: InkRegion, color: number, head?: Pick<Appearance, "headShape"> | null) {
  const surface = inkSurface(region, head);
  const { cols } = INK_REGIONS[region];
  for (const view of ["f", "b"] as const) inkOn(part, surface, cols, view, tattooCells(region, view, color));
}

/**
 * Where the face is on a head of the chosen look, in the head grid's units, for the paper doll to sketch
 * under the ink: the eyes, brows, nose, mouth and ears, and where the hair covers.
 */
export function inkGuides(look: Appearance | null | undefined) {
  const shape = look?.headShape ?? "round";
  const rings = HEAD_RINGS[shape] ?? HEAD_RINGS.round;
  return {
    eyeY: 3.05,
    eyeX: look?.eyes === "beady" ? 1.05 : 1.15,
    browY: 3.95,
    noseY: 2.3,
    mouthY: MOUTH_Y[shape] ?? 1.45,
    earX: ringAt(rings, 3).rx * 0.97,
    earY: 3,
    /** The cap of hair comes down to here all round, and the fall at the back to `napeY`. */
    capY: 4.35,
    napeY: 1.9,
    bald: look?.hairStyle === "bald",
  };
}

/** A big round mitt of a hand, the thumb forward and toward the body. `s` is the side (-1 right, 1 left). */
function lowHand(arm: Part, skin: string, s: number) {
  arm.loft(skin, [[-6.35, 0.5, 0.55, 0.1], [-5.85, 1.12, 1.05, 0.15], [-4.9, 1.18, 1.1, 0.1], [-4.15, 0.85, 0.85]], 6);
  arm.ball(skin, 0.48, -s * 0.55, -4.95, 0.95);
}

/** A tapered leg in two pieces that meet at the knee, so it can bend: the thigh on `thigh`, the shin on `shin`. */
const THIGH: Ring[] = [[-2.95, 1.08, 1.12], [-1.4, 1.3, 1.36], [0.2, 1.5, 1.5], [0.85, 1.1, 1.1]];
const SHIN: Ring[] = [[-2.25, 0.92, 0.98], [-1, 1.15, 1.2, -0.05], [0.4, 1.1, 1.14]];
function lowLeg(thigh: Part, shin: Part | null, color: string) {
  thigh.loft(color, THIGH, 6);
  shin?.loft(color, SHIN, 6);
}

/** A bare leg, the drawers over the top of the thigh. (No shin on a peg leg's side: see lowPegLeg.) */
function lowBareLeg(thigh: Part, shin: Part | null, skin: string) {
  lowLeg(thigh, shin, skin);
  thigh.loft(LINEN, [[-1.5, 1.42, 1.48], [0.3, 1.6, 1.6], [0.9, 1.2, 1.2]], 6);
}

/** How mail is drawn: iron, and the darker line of each course of rings across it. */
const MAIL_COURSE = tone(GEAR.iron, -0.2);

/**
 * Courses of mail on a loft through `rings`, from `y0` down to `y1`: a thin darker band round it every `step`,
 * standing `by` proud of it, so the iron reads as rows of rings rather than a plate.
 */
function mailCourses(part: Part, rings: readonly Ring[], y0: number, y1: number, by: number, step = 0.42, sides = 8) {
  for (let y = y0; y > y1; y -= step) part.loft(MAIL_COURSE, [around(rings, y - 0.07, by), around(rings, y + 0.07, by)], sides);
}

/**
 * The Hauberk of Calm Seas over the chest, low-poly: a mail shirt in courses of rings down to a mail skirt over the
 * hips, rounded steel breast and back plates over it with a ridge down the middle and rivets along the top, a gold
 * belt, and on the breastplate a roundel in the trim's colour with a calm sea across it. Returns how far forward
 * its front is (for an amulet over it).
 */
function lowHauberk(torso: Part, skin: string, sh: number, trim: string): number {
  const rings = lowChest(torso, skin, GEAR.iron, sh, GEAR.gold);
  const hip = ringAt(rings, -0.6);
  const skirt: Ring[] = [around(rings, 0.55, 0.1), [-1.5, hip.rx + 0.35, hip.rz + 0.3, hip.dz]];
  torso.loft(tone(GEAR.iron, -0.06), skirt, 8);
  // The mail: courses of rings round the skirt and the waist, and its hem a darker roll.
  mailCourses(torso, [...skirt].reverse(), 0.2, -1.4, 0.05);
  mailCourses(torso, rings, 2.3, 1.8, 0.03);
  torso.loft(MAIL_COURSE, [[-1.62, hip.rx + 0.4, hip.rz + 0.35, hip.dz], [-1.3, hip.rx + 0.37, hip.rz + 0.32, hip.dz]], 8);
  for (const back of [false, true]) {
    const pts: Pt[] = [];
    for (const y of [2.3, 3.5, 4.15, 4.75, 5.45]) {
      const r = ringAt(rings, y);
      for (const deg of [-64, -32, 0, 32, 64]) {
        const a = (deg / 180) * Math.PI;
        // A ridge down the middle: the plate comes a little further forward there.
        const z = Math.cos(a) * (r.rz + 0.24 + (deg === 0 ? 0.14 : 0));
        pts.push([Math.sin(a) * (r.rx + 0.24), y, back ? -z + r.dz : z + r.dz]);
      }
    }
    torso.shape(GEAR.steel, pts);
    // Rivets along its top edge.
    for (const deg of [-50, -25, 0, 25, 50]) {
      const a = (deg / 180) * Math.PI;
      const r = ringAt(rings, 5.25);
      const z = Math.cos(a) * (r.rz + 0.34 + (deg === 0 ? 0.1 : 0));
      torso.ball(GEAR.shine, 0.13, Math.sin(a) * (r.rx + 0.3), 5.25, back ? -z + r.dz : z + r.dz);
    }
  }
  const front = ringAt(rings, 4.2).rz + ringAt(rings, 4.2).dz + 0.4;
  // The roundel: a gold rim round a disc of the trim, and a calm sea across it, a low swell in gold.
  spot(torso, GEAR.gold, 0.85, 0.85, 0.3, 0, 4.1, front - 0.02);
  spot(torso, trim, 0.68, 0.68, 0.3, 0, 4.1, front + 0.06);
  for (const [x0, x1, y0, y1] of [[-0.5, -0.12, 3.92, 4.06], [-0.12, 0.25, 4.06, 3.92], [0.25, 0.55, 3.92, 4.04]]) strut(torso, GEAR.gold, [x0, y0, front + 0.2], [x1, y1, front + 0.2], 0.07);
  return front;
}

/**
 * An oilskin greatcoat over the chest, low-poly (the skirts are coat panels, drawn with the other long coats, and
 * the cape over the shoulders is drawn with the head: see lowCape): a stand-up collar, double-breasted, its front
 * buttoned over to one side in two rows of gold buttons with its edge in the trim, and a dark belt with a buckle in
 * the trim's colour. Returns how far forward its front is.
 */
function lowGreatcoat(torso: Part, skin: string, oilskin: string, sh: number, trim: string): number {
  const rings = lowChest(torso, skin, oilskin, sh, GEAR.dark);
  torso.loft(tone(oilskin, -0.1), [around(rings, 5.55, 0.18, -0.05), [6.55, 1.95, 1.75, -0.3]], 8);
  const front = (y: number) => ringAt(rings, y).rz * Math.cos(Math.PI / 8) + ringAt(rings, y).dz;
  // The front buttoned over: a wide flap from the waist to the collar, its edge on the wearer's left in the trim.
  placket(torso, tone(oilskin, 0.06), rings, 1.15, 1.9, 5.55, 0.1);
  for (let i = 0; i < 4; i++) {
    const [y0, y1] = [1.9 + (3.65 * i) / 4, 1.9 + (3.65 * (i + 1)) / 4];
    strut(torso, trim, onChest(rings, 1.15, y0, 0.14).at, onChest(rings, 1.15, y1, 0.14).at, 0.11);
  }
  for (const y of [2.5, 3.5, 4.5]) for (const x of [-0.7, 0.7]) torso.ball(GEAR.gold, 0.24, ...onChest(rings, x, y, 0.3).at, 0);
  torso.box(trim, 1.2, 1.1, 0.4, 0, 1.3, front(1.3) + 0.12);
  return front(4.5) + 0.1;
}

/**
 * The greatcoat's cape, low-poly: a short cape of oilskin over the shoulders and the tops of the arms, all round,
 * hemmed in a darker band, under the collar. `over` is how far the coat stands out past the chest.
 */
function lowCape(torso: Part, oilskin: string, over: number) {
  const arm = (4.05 * m.shoulders + 0.45) / m.girth;
  const [widest, top] = [1.32 / m.girth, 0.75 / m.girth];
  const t = over + 0.18;
  // Longest at the back, shortest at the sides where it lies over the arms.
  const hem = (a: number) => 0.2 + 0.25 * Math.abs(Math.cos(a)) + (Math.cos(a) < 0 ? 0.3 : 0);
  const rings: HemRing[] = [
    [4.95, arm + widest + t + 0.12, 2.4 + t, 0.1, 1],
    [5.75, arm + top + t + 0.22, 2.28 + t, 0.08, 0.1],
    [6.35, 3.2 + t, 2.1 + t, 0.02, 0],
    [6.75, 2.45 + t, 1.9 + t, 0, 0],
    [6.95, 2, 1.75, 0, 0],
  ];
  torso.hanging(oilskin, rings, 16, hem);
  const [y, rx, rz, dz] = rings[0];
  torso.hanging(tone(oilskin, -0.14), [[y - 0.03, rx + 0.07, rz + 0.07, dz, 1], [y + 0.28, rx + 0.07, rz + 0.07, dz, 1]], 16, hem);
}

/**
 * Diver's Plate over the chest, low-poly: riveted iron plate over a dark canvas suit, a brass corselet on the
 * shoulders bolted round, a length of chain slung from one shoulder across the chest, and rope wound round the
 * waist and knotted, its end hanging. The trim's colour on the corselet's front plate. Returns how far forward
 * its front is.
 */
function lowDiverPlate(torso: Part, skin: string, sh: number, trim: string): number {
  const rings = lowChest(torso, skin, DIVE_IRON, sh);
  const hip = ringAt(rings, -0.6);
  torso.loft(tone(DIVE_IRON, -0.12), [around(rings, 0.55, 0.1), [-1.5, hip.rx + 0.32, hip.rz + 0.28, hip.dz]], 8);
  // Rivets down the front and across the chest.
  for (const y of [1.9, 2.9, 3.9]) {
    for (const x of [-1.5, 1.5]) {
      const p = onChest(rings, x, y, 0.08);
      torso.ball(tone(DIVE_IRON, 0.2), 0.17, ...p.at, 0);
    }
  }
  // The corselet: brass over the shoulders, up to a collar, bolted round, with a plate of the trim at its front.
  torso.loft(DIVE_BRASS, [around(rings, 3.9, 0.12, 0.02), around(rings, 4.8, 0.28, 0.02), around(rings, 5.7, 0.3, 0), [6.45, 2.1, 1.85, 0], [6.9, 1.75, 1.6, 0]]);
  torso.loft(tone(DIVE_BRASS, -0.22), [around(rings, 3.75, 0.16, 0.02), around(rings, 4.05, 0.16, 0.02)]);
  const at = ringAt(rings, 4.85);
  for (let i = 0; i < 10; i++) {
    const a = ((i + 0.5) / 10) * Math.PI * 2;
    torso.ball(tone(DIVE_BRASS, 0.14), 0.22, Math.sin(a) * (at.rx + 0.38), 4.85, Math.cos(a) * (at.rz + 0.38) + at.dz, 0);
  }
  const plate = onChest(rings, 0, 4.75, 0.42);
  torso.box(trim, 1.2, 0.6, 0.25, ...plate.at);
  // A chain from the right shoulder down across the chest to the left hip: links turned by turns.
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const x = -2.3 + 4.4 * t;
    const y = 4.4 - 3.3 * t;
    const p = onChest(rings, x, y, 0.22);
    torso.ring(GEAR.dark, 0.32, 0.1, ...p.at, [0, p.yaw + (i % 2 ? HALF_PI : 0), -0.64]);
  }
  // Rope round the waist, wound twice and knotted at the front, its end hanging.
  torso.loft(ROPE, [around(rings, 0.55, 0.2, 0.02), around(rings, 0.95, 0.22, 0.02)]);
  torso.loft(tone(ROPE, -0.1), [around(rings, 1.05, 0.2, 0.03), around(rings, 1.45, 0.2, 0.03)]);
  const knot = onChest(rings, -0.9, 0.9, 0.3);
  torso.ball(ROPE, 0.45, ...knot.at, 0);
  strut(torso, ROPE, knot.at, [knot.at[0] - 0.25, knot.at[1] - 2.3, knot.at[2] + 0.15], 0.17, 0.15);
  return ringAt(rings, 4.2).rz + ringAt(rings, 4.2).dz + 0.3;
}

/**
 * Bands of `color` round a loft through `rings`, from `y0` down to `y1`, one every `step`, `half` either side of its
 * line and standing `by` proud of it: mail's courses of rings, a quilt's stitching, a jersey's stripes.
 */
function bands(part: Part, color: string, rings: readonly Ring[], y0: number, y1: number, by: number, step = 0.42, sides = 8, half = 0.07) {
  for (let y = y0; y > y1; y -= step) part.loft(color, [around(rings, y - half, by), around(rings, y + half, by)], sides);
}

/** What the new tops are made of. */
const JERSEY = "#f2efe6";
const JERSEY_BLUE = "#2d4f8a";
const SHIRT = "#ebe3cf";
const JERKIN = "#7a5030";
const LACE = "#d8c39a";
const PAD = "#dccfa8";
const STOKER_SHIRT = "#3b3c44";
const APRON = "#5e3e26";
const SCORCH = "#2a1c14";
const BARNACLE_IRON = "#7c8985";
const VERDIGRIS = "#4f9e88";
const SHELL = "#d4ccb6";
const GHOST = "#dde2e8";
const GHOST_SHADE = "#aeb7c4";
const GHOST_SHIRT = "#4a4f5c";
/** The tops drawn here by their ref (lowTop, lowTopArm, blockyTop), and the cloth of each one's sleeves. */
const BRIGANDINE = "#7a2a2a";
const KEEPER_NAVY = "#2a3550";
const KELP = "#3f5a34";
const KELP_DARK = "#2c4224";
const STAR_ROBE = "#2a2858";
const STORM_SLATE = "#3a4052";
const FROCK = "#3a2228";
const DOUBLET = "#c48a2a";
const TOP_CLOTH: Record<string, string> = {
  jersey: JERSEY,
  jerkin: SHIRT,
  gambeson: PAD,
  stoker_apron: STOKER_SHIRT,
  barnacle_mail: BARNACLE_IRON,
  ghostsail: GHOST,
  brigandine: BRIGANDINE,
  keepers_coat: KEEPER_NAVY,
  kelp_robe: KELP,
  star_robe: STAR_ROBE,
  storm_mantle: STORM_SLATE,
  frock_coat: FROCK,
  doublet: DOUBLET,
};

/**
 * A top whose skirts hang below the knee from the hips (see the skirts in buildFigure), by its ref: the skirts' front
 * edge ("trim" for the rarity's colour), how far round from the front they open (radians; a robe barely does), a
 * flap pocket at each hip, and a short cape over the shoulders (lowCape).
 */
interface LongTop {
  edge: string;
  open?: number;
  pocket?: boolean;
  cape?: boolean;
}
const LONG_TOPS: Record<string, LongTop> = {
  greatcoat: { edge: "trim", pocket: true, cape: true },
  ghostsail: { edge: GHOST_SHADE },
  keepers_coat: { edge: "trim", pocket: true },
  kelp_robe: { edge: KELP_DARK, open: 0.14 },
  star_robe: { edge: GEAR.gold, open: 0.14 },
  storm_mantle: { edge: "trim", open: 0.2, cape: true },
  frock_coat: { edge: GEAR.gold },
};

/**
 * A barnacle on a surface at `at` facing `yaw` (radians about y, 0 straight ahead): a little cone of shell standing
 * out of it, open at its top, dark inside.
 */
function barnacle(part: Part, at: Pt, yaw: number, r: number) {
  const n: Pt = [Math.sin(yaw), 0, Math.cos(yaw)];
  part.cyl(SHELL, r * 0.45, r, r * 1.1, ...at, 8, [HALF_PI, 0, -yaw]);
  part.ball(tone(SHELL, -0.5), r * 0.36, at[0] + n[0] * r * 0.5, at[1], at[2] + n[2] * r * 0.5, 0);
}

/**
 * A top worn on the body, low-poly, by its ref (see TOP_CLOTH). Returns how far forward its front is (for an amulet
 * over it, on the box figure), or null for a ref it does not draw.
 */
function lowTop(torso: Part, ref: string, skin: string, sh: number, trim: string): number | null {
  const front = (rings: readonly Ring[], by: number) => ringAt(rings, 4.2).rz + ringAt(rings, 4.2).dz + by;
  switch (ref) {
    case "jersey": {
      // Striped Jersey: a sailor's jersey of white banded round in blue from the hips to the shoulders, a ribbed
      // hem, a boat neck of blue, and a patch of the trim on the left breast with an anchor on it.
      const rings = lowChest(torso, skin, JERSEY, sh);
      bands(torso, JERSEY_BLUE, rings, 5.0, -0.4, 0.06, 0.75, 8, 0.18);
      torso.loft(tone(JERSEY, -0.08), [around(rings, -0.7, 0.07), around(rings, -0.25, 0.07)]);
      torso.loft(JERSEY_BLUE, [around(rings, 5.75, 0.07), around(rings, 6.15, 0.05)]);
      const p = onChest(rings, 1.45, 3.85, 0.12);
      spot(torso, trim, 0.52, 0.58, 0.16, ...p.at, [0, p.yaw, 0]);
      const on = (dx: number, dy: number): Pt => [p.at[0] + Math.cos(p.yaw) * dx + Math.sin(p.yaw) * 0.1, p.at[1] + dy, p.at[2] - Math.sin(p.yaw) * dx + Math.cos(p.yaw) * 0.1];
      strut(torso, JERSEY, on(0, 0.35), on(0, -0.32), 0.06);
      strut(torso, JERSEY, on(-0.22, 0.18), on(0.22, 0.18), 0.05);
      cord(torso, JERSEY, [on(-0.3, -0.12), on(-0.16, -0.32), on(0, -0.36), on(0.16, -0.32), on(0.3, -0.12)], 0.05);
      return front(rings, 0.1);
    }
    case "jerkin": {
      // Leather Jerkin: brown leather with no sleeves over a pale shirt, from the hips to the shoulders, open up the
      // front and laced across, with brass eyelets; a dark belt buckled in the trim.
      const rings = lowChest(torso, skin, SHIRT, sh);
      const jerkin = [-0.75, 0.4, 1.6, 3.6, 4.6, 5.3, 5.75].map((y) => around(rings, y, 0.12));
      torso.loft(JERKIN, jerkin);
      torso.loft(tone(JERKIN, -0.12), [around(jerkin, -0.8, 0.03), around(jerkin, -0.55, 0.03)]);
      placket(torso, tone(JERKIN, -0.38), jerkin, 0.3, 1.05, 5.55, 0.04);
      const z = (y: number) => faceAt(jerkin, y) + 0.08;
      for (let i = 0; i < 5; i++) {
        const y = 1.35 + i * 0.85;
        strut(torso, LACE, [-0.45, y, z(y)], [0.45, y + 0.42, z(y + 0.42)], 0.07);
        strut(torso, LACE, [0.45, y, z(y)], [-0.45, y + 0.42, z(y + 0.42)], 0.07);
        for (const x of [-0.48, 0.48]) for (const dy of [0, 0.42]) torso.ball(GEAR.gold, 0.09, x, y + dy, z(y + dy), 0);
      }
      torso.loft(GEAR.dark, [around(jerkin, 0.6, 0.06), around(jerkin, 1.05, 0.06)]);
      torso.box(trim, 0.9, 0.7, 0.3, 0, 0.82, faceAt(jerkin, 0.82) + 0.12);
      return front(jerkin, 0.12);
    }
    case "gambeson": {
      // Quilted Gambeson: a padded coat of pale tan, thick over the chest and down over the hips, quilted in a
      // grid of stitched lines, with a padded collar and toggles of the trim down the front.
      const rings = lowChest(torso, skin, PAD, sh);
      const hip = ringAt(rings, -0.6);
      const quilt: Ring[] = [[-1.5, hip.rx + 0.42, hip.rz + 0.38, hip.dz], ...[-0.6, 0.4, 1.6, 3.6, 4.6, 5.3, 5.75].map((y) => around(rings, y, 0.2))];
      torso.loft(PAD, quilt);
      const stitch = tone(PAD, -0.2);
      bands(torso, stitch, quilt, 5.2, -1.3, 0.015, 0.62, 8, 0.035);
      for (let k = 0; k < 8; k++) cord(torso, stitch, [-1.4, -0.6, 0.4, 1.6, 3.6, 4.6, 5.3].map((y): Pt => {
        const f = facet(quilt, 8, y, k, 0.015);
        return [f.x, y, f.z];
      }), 0.035);
      torso.loft(tone(PAD, -0.06), [[5.95, 2.2, 1.85, -0.05], [6.75, 1.75, 1.55, 0]]);
      torso.loft(tone(PAD, -0.16), [around(quilt, -1.55, 0.03), around(quilt, -1.3, 0.03)]);
      for (const y of [1.1, 2.3, 3.5, 4.7]) {
        torso.box(trim, 0.75, 0.24, 0.24, 0, y, faceAt(quilt, y) + 0.1);
        torso.ball(tone(PAD, -0.25), 0.1, -0.5, y, faceAt(quilt, y) + 0.05, 0);
      }
      return front(quilt, 0.1);
    }
    case "stoker_apron": {
      // Stoker's Apron: a heavy leather apron over a dark shirt, its bib up the chest on straps over the shoulders,
      // riveted in brass at its corners and buckled in the trim, a pocket on it, and scorched black here and there
      // (its skirt hangs from the hips: see lowApronSkirt).
      const rings = lowChest(torso, skin, STOKER_SHIRT, sh, GEAR.dark);
      const bib: Pt[] = [];
      for (const [y, w] of [[0.9, 1.9], [2.4, 1.8], [3.9, 1.6], [5.1, 1.4]] as const) {
        for (const x of [-w, -w / 2, 0, w / 2, w]) bib.push(onChest(rings, x, y, 0.14).at, onChest(rings, x, y, -0.25).at);
      }
      torso.shape(APRON, bib);
      cord(torso, tone(APRON, -0.12), [-1.4, -0.7, 0, 0.7, 1.4].map((x) => onChest(rings, x, 5.1, 0.12).at), 0.1);
      for (const s of [-1, 1]) {
        const back = (y: number, x: number): Pt => {
          const r = ringAt(rings, y);
          return [s * x, y, r.dz - r.rz * Math.sqrt(Math.max(0, 1 - (x / r.rx) ** 2)) - 0.14];
        };
        cord(torso, tone(APRON, -0.1), [onChest(rings, s * 1.3, 5.0, 0.16).at, [s * 1.6, 6.62, 0.3], [s * 1.6, 6.5, -1.05], back(5.3, 1.45), back(3.8, 1.3)], 0.16);
        torso.box(trim, 0.5, 0.5, 0.22, ...onChest(rings, s * 1.3, 4.95, 0.32).at, [0, onChest(rings, s * 1.3, 4.95, 0).yaw, 0]);
      }
      for (const [x, y] of [[-1.75, 1.05], [1.75, 1.05], [-1.35, 4.9], [1.35, 4.9]] as const) torso.ball(DIVE_BRASS, 0.14, ...onChest(rings, x, y, 0.22).at, 0);
      const pocket = onChest(rings, 0.85, 1.7, 0.2);
      torso.box(tone(APRON, -0.1), 1.0, 0.85, 0.2, ...pocket.at, [0, pocket.yaw, 0]);
      for (const [x, y, rx, ry, t] of [[-0.7, 2.5, 0.55, 0.38, 0.5], [0.6, 3.6, 0.42, 0.3, -0.4], [-0.2, 4.5, 0.3, 0.22, 0.2]] as const) {
        const p = onChest(rings, x, y, 0.18);
        spot(torso, SCORCH, rx, ry, 0.1, ...p.at, [0, p.yaw, t]);
      }
      return front(rings, 0.2);
    }
    case "barnacle_mail": {
      // Barnacle Mail: a mail shirt of sea-worn iron in courses of rings down to a skirt over the hips, patched green
      // with verdigris and crusted with barnacles, belted in weed-green, and a sea-glass pearl of the trim at its
      // buckle.
      const rings = lowChest(torso, skin, BARNACLE_IRON, sh, "#3d5a4a");
      const hip = ringAt(rings, -0.6);
      const skirt: Ring[] = [around(rings, 0.55, 0.1), [-1.5, hip.rx + 0.35, hip.rz + 0.3, hip.dz]];
      torso.loft(tone(BARNACLE_IRON, -0.06), skirt, 8);
      const course = tone(BARNACLE_IRON, -0.22);
      bands(torso, course, [...skirt].reverse(), 0.2, -1.4, 0.05);
      bands(torso, course, rings, 5.5, 1.8, 0.03);
      torso.loft(course, [[-1.62, hip.rx + 0.4, hip.rz + 0.35, hip.dz], [-1.3, hip.rx + 0.37, hip.rz + 0.32, hip.dz]], 8);
      for (const [x, y, rx, ry, t, k] of [[-1.3, 3.2, 0.9, 0.6, 0.4, 0], [1.0, 4.6, 0.7, 0.5, -0.3, 0.1], [0.5, 2.0, 0.8, 0.45, 0.2, -0.06], [-0.4, 5.3, 0.5, 0.4, 0, 0.12]] as const) {
        const p = onChest(rings, x, y, 0.08);
        spot(torso, tone(VERDIGRIS, k), rx, ry, 0.12, ...p.at, [0, p.yaw, t]);
      }
      for (const [x, y, r] of [[-2.2, 4.85, 0.42], [-1.75, 4.35, 0.32], [-2.55, 4.2, 0.3], [-1.95, 5.3, 0.26], [1.55, 2.25, 0.38], [1.95, 2.7, 0.3], [2.1, 1.95, 0.26], [-0.8, 0.95, 0.3], [0.2, 3.3, 0.24]] as const) {
        const p = onChest(rings, x, y, 0.06);
        barnacle(torso, p.at, p.yaw, r);
      }
      const pearl = onChest(rings, 0, 1.3, 0.24);
      torso.ring(tone(BARNACLE_IRON, 0.2), 0.4, 0.1, ...pearl.at);
      torso.glowBall(trim, 0.34, ...pearl.at);
      return front(rings, 0.25);
    }
    case "brigandine": {
      // Boarding Brigandine: a coat of deep red cloth over mail, riveted all over the front in rows of brass where the
      // plates inside it are fixed, a dark collar, and a dark belt buckled in the trim.
      const rings = lowChest(torso, skin, GEAR.iron, sh);
      const coat = [-0.75, 0.4, 1.6, 3.6, 4.6, 5.3, 5.75].map((y) => around(rings, y, 0.14));
      torso.loft(BRIGANDINE, coat);
      torso.loft(tone(BRIGANDINE, -0.15), [around(coat, -0.8, 0.03), around(coat, -0.55, 0.03)]);
      torso.loft(tone(BRIGANDINE, -0.22), [around(coat, 5.55, 0.02, -0.03), [6.25, 1.9, 1.7, -0.1]], 8);
      for (const y of [-0.1, 1.9, 2.75, 3.6, 4.45, 5.2]) {
        const r = ringAt(coat, y);
        for (const x of [-2.4, -1.6, -0.8, 0, 0.8, 1.6, 2.4]) if (Math.abs(x) < r.rx * 0.82) torso.ball(GEAR.gold, 0.1, ...onChest(coat, x, y, 0.04).at, 0);
      }
      torso.loft(GEAR.dark, [around(coat, 0.6, 0.06), around(coat, 1.05, 0.06)]);
      torso.box(trim, 0.9, 0.7, 0.3, 0, 0.82, faceAt(coat, 0.82) + 0.12);
      return front(coat, 0.14);
    }
    case "keepers_coat": {
      // Lightkeeper's Coat: a long navy coat, double-breasted with two rows of brass buttons, a stand-up collar,
      // piped down its front edge in the trim (the skirts hang to the shins: see LONG_TOPS).
      const rings = lowChest(torso, skin, KEEPER_NAVY, sh, GEAR.dark);
      torso.loft(tone(KEEPER_NAVY, -0.1), [around(rings, 5.55, 0.18, -0.05), [6.55, 1.95, 1.75, -0.3]], 8);
      placket(torso, tone(KEEPER_NAVY, 0.06), rings, 1.15, 1.9, 5.55, 0.1);
      for (let i = 0; i < 4; i++) {
        const [y0, y1] = [1.9 + (3.65 * i) / 4, 1.9 + (3.65 * (i + 1)) / 4];
        strut(torso, trim, onChest(rings, 1.15, y0, 0.14).at, onChest(rings, 1.15, y1, 0.14).at, 0.09);
      }
      for (const y of [2.5, 3.5, 4.5]) for (const x of [-0.7, 0.7]) torso.ball(GEAR.gold, 0.22, ...onChest(rings, x, y, 0.28).at, 0);
      return ringAt(rings, 4.5).rz * Math.cos(Math.PI / 8) + ringAt(rings, 4.5).dz + 0.1;
    }
    case "kelp_robe": {
      // Kelpweave Robe: a long robe woven of kelp, dark strands hanging down it, a dark cowl collar, and a shell
      // clasp at the collar with a pearl of the trim, glowing.
      const rings = lowChest(torso, skin, KELP, sh, KELP_DARK);
      for (let k = 0; k < 8; k++) {
        if (k === 0) continue;
        const ys = [5.3, 4.6, 3.6, 1.6, 0.4, -0.6].filter((y) => y < 5.3 - (k % 3) * 0.8);
        cord(torso, KELP_DARK, ys.map((y): Pt => {
          const f = facet(rings, 8, y, k, 0.03);
          return [f.x, y, f.z];
        }), 0.07);
      }
      torso.loft(KELP_DARK, [around(rings, 5.55, 0.16, -0.03), [6.45, 2.0, 1.8, -0.15]], 8);
      const clasp = onChest(rings, 0, 5.0, 0.16);
      spot(torso, "#f0dcc8", 0.5, 0.42, 0.18, ...clasp.at, [0, clasp.yaw, 0]);
      torso.glowBall(trim, 0.2, clasp.at[0], clasp.at[1] - 0.05, clasp.at[2] + 0.12);
      return front(rings, 0.12);
    }
    case "star_robe": {
      // Stargazer's Robe: a long indigo robe scattered with little stars that glow, a gold cord round the waist, and a
      // crescent of the trim at the chest, glowing.
      const rings = lowChest(torso, skin, STAR_ROBE, sh);
      for (const [x, y] of [[-1.6, 4.6], [1.9, 3.4], [-0.9, 2.2], [2.2, 1.2], [-2.3, 0.4], [0.6, -0.3], [-0.3, 4.9], [1.2, 5.3]] as const) {
        torso.glowBall("#ffe27a", 0.09, ...onChest(rings, x, y, 0.03).at);
      }
      torso.loft(GEAR.gold, [around(rings, 0.8, 0.07), around(rings, 1.0, 0.07)]);
      for (const dx of [-0.2, 0.2]) strut(torso, GEAR.gold, onChest(rings, dx, 0.9, 0.12).at, onChest(rings, dx * 1.8, -0.4, 0.2).at, 0.06);
      torso.loft(tone(STAR_ROBE, 0.12), [around(rings, 5.6, 0.1, -0.03), [6.3, 1.85, 1.65, -0.1]], 8);
      const moon = onChest(rings, 0, 4.0, 0.12);
      torso.glowBall(trim, 0.34, ...moon.at);
      torso.ball(STAR_ROBE, 0.3, moon.at[0] + 0.18, moon.at[1] + 0.06, moon.at[2] + 0.12, 0);
      return front(rings, 0.15);
    }
    case "storm_mantle": {
      // Stormcaller's Mantle: a long slate robe, a bolt of the trim zigzagging down its front, glowing (the short cape
      // over the shoulders and the skirts: see LONG_TOPS).
      const rings = lowChest(torso, skin, STORM_SLATE, sh, GEAR.dark);
      const zig: Pt[] = [5.2, 4.5, 3.8, 3.1, 2.4, 1.7, 1.0, 0.3, -0.4].map((y, i): Pt => onChest(rings, i % 2 ? 0.35 : -0.35, y, 0.05).at);
      for (let i = 0; i + 1 < zig.length; i++) glowStroke(torso, trim, zig[i], zig[i + 1], 0, 0.11);
      torso.loft(tone(STORM_SLATE, -0.12), [around(rings, 5.55, 0.18, -0.05), [6.55, 1.95, 1.75, -0.3]], 8);
      return front(rings, 0.12);
    }
    case "frock_coat": {
      // Smuggler's Frock Coat: a long wine-red coat, open over a waistcoat of the trim with gold buttons, its lapels
      // edged in gold, and a white jabot at the throat (the skirts: see LONG_TOPS).
      const rings = lowChest(torso, skin, FROCK, sh, GEAR.dark);
      placket(torso, trim, rings, 0.85, 0.6, 5.3, 0.06);
      for (const y of [1.4, 2.3, 3.2, 4.1]) torso.ball(GEAR.gold, 0.12, 0, y, faceAt(rings, y) + 0.14, 0);
      for (const s of [-1, 1]) cord(torso, GEAR.gold, [5.5, 4.2, 2.4, 0.6].map((y, i): Pt => onChest(rings, s * (0.95 + (i === 0 ? 0.2 : 0)), y, 0.1).at), 0.08);
      torso.loft(tone(FROCK, -0.12), [around(rings, 5.55, 0.18, -0.05), [6.45, 1.95, 1.75, -0.25]], 8);
      const jabot = onChest(rings, 0, 5.45, 0.2);
      torso.ball("#f0ebe0", 0.42, ...jabot.at, 0, [1, 1.2, 0.6]);
      return front(rings, 0.15);
    }
    case "doublet": {
      // Minstrel's Doublet: a short mustard doublet slashed down the front to show the trim beneath, gold buttons, a
      // short flared skirt at the waist, and a white ruff.
      const rings = lowChest(torso, skin, DOUBLET, sh);
      for (const x of [-1.7, -0.9, 0.9, 1.7]) for (const y of [2.2, 3.8]) {
        const p = onChest(rings, x, y, 0.04);
        spot(torso, trim, 0.12, 0.55, 0.1, ...p.at, [0, p.yaw, 0]);
      }
      for (const y of [1.6, 2.6, 3.6, 4.6]) torso.ball(GEAR.gold, 0.12, 0, y, faceAt(rings, y) + 0.08, 0);
      const hip = ringAt(rings, -0.6);
      torso.loft(tone(DOUBLET, -0.14), [[-1.1, hip.rx + 0.5, hip.rz + 0.45, hip.dz], around(rings, 0.6, 0.1)], 8);
      torso.loft("#f0ebe0", [[6.0, 2.0, 1.8, 0], [6.25, 2.35, 2.1, 0], [6.5, 2.0, 1.8, 0]], 12);
      return front(rings, 0.1);
    }
    case "ghostsail": {
      // Ghostsail Cloak: a pale grey-white cloak over a dark shirt, round the back and over the shoulders and open
      // down the front, its edges in shade, fastened over the cape with a clasp of the trim, glowing. Its skirts
      // hang to the knees in tatters (drawn with the other long coats) and its cape and hood with the head: see
      // lowGhostCape.
      const rings = lowChest(torso, skin, GHOST_SHIRT, sh);
      for (const s of [-1, 1]) {
        const pts: Pt[] = [];
        for (const y of [0.4, 2.4, 4.4, 5.3, 5.9, 6.3]) {
          const r = ringAt(rings, y);
          for (const deg of [s * 30, s * 60, s * 95, s * 130, s * 160, s * 180]) {
            const a = (deg / 180) * Math.PI;
            pts.push([Math.sin(a) * (r.rx + 0.16), y, Math.cos(a) * (r.rz + 0.16) + r.dz]);
          }
        }
        torso.shape(GHOST, pts);
        const edge = [0.4, 1.4, 2.4, 3.5, 4.5, 5.3, 5.95].map((y): Pt => onRing(rings, y, s * 0.5, 0.18));
        cord(torso, GHOST_SHADE, edge, 0.15);
      }
      return front(rings, 0.15);
    }
  }
  return null;
}

/**
 * The sleeves and what is on the arm for a top drawn by lowTop, on one arm (`s` the side: -1 right, 1 left). `hood`
 * is a hood's mantle over the shoulders, under which nothing stands out from them.
 */
function lowTopArm(arm: Part, ref: string, s: number, trim: string, hood: boolean) {
  switch (ref) {
    case "jersey":
      lowSleeve(arm, JERSEY, JERSEY_BLUE);
      bands(arm, JERSEY_BLUE, SLEEVE, 0.0, -3.4, 0.05, 0.75, 6, 0.16);
      return;
    case "jerkin":
      // Full shirt sleeves, billowing over the forearm.
      lowSleeve(arm, SHIRT, tone(SHIRT, -0.1));
      arm.loft(SHIRT, [[-3.6, 1.12, 1.12], [-3.0, 1.34, 1.34], [-2.3, 1.22, 1.22]], 6);
      return;
    case "gambeson": {
      const padded = grown(SLEEVE, 0.14);
      arm.loft(PAD, padded, 6);
      bands(arm, tone(PAD, -0.2), padded, 0.3, -3.5, 0.01, 0.6, 6, 0.035);
      arm.loft(tone(PAD, -0.1), [[-4.15, 1.2, 1.2], [-3.45, 1.26, 1.26]], 6);
      return;
    }
    case "stoker_apron":
      // Dark shirt sleeves, and heavy leather gauntlets to the forearm, scorched at their flared tops.
      lowSleeve(arm, STOKER_SHIRT, STOKER_SHIRT);
      arm.loft(APRON, [[-4.2, 1.18, 1.18], [-3.2, 1.3, 1.3], [-2.6, 1.52, 1.52]], 6);
      arm.loft(SCORCH, [[-2.78, 1.56, 1.56], [-2.55, 1.56, 1.56]], 6);
      arm.ball(DIVE_BRASS, 0.12, s * 1.36, -3.4, 0.2, 0);
      return;
    case "barnacle_mail":
      // Mail sleeves, and barnacles and a sprig of coral crusted over the top of the shoulder.
      lowSleeve(arm, BARNACLE_IRON, tone(BARNACLE_IRON, -0.15));
      bands(arm, tone(BARNACLE_IRON, -0.22), SLEEVE, -1.1, -2.7, 0.03, 0.5, 6);
      if (hood) return;
      for (const [x, z, r] of [[0.35, 0.3, 0.36], [0.75, -0.25, 0.3], [0.1, -0.45, 0.26], [0.95, 0.45, 0.24], [-0.2, 0.55, 0.22]] as const) {
        arm.cyl(SHELL, r * 0.45, r, r * 1.1, s * x, 1.3, z, 8);
        arm.ball(tone(SHELL, -0.5), r * 0.36, s * x, 1.3 + r * 0.5, z, 0);
      }
      arm.ball(VERDIGRIS, 0.5, s * 1.25, 0.1, 0.2, 0, [0.4, 1, 1]);
      strut(arm, "#c4604f", [s * 0.45, 1.3, 0.1], [s * 0.6, 2.2, 0.25], 0.12, 0.07);
      strut(arm, "#c4604f", [s * 0.52, 1.75, 0.16], [s * 0.95, 2.15, 0], 0.08, 0.05);
      arm.ball(trim, 0.12, s * 0.6, 2.25, 0.25, 0);
      return;
    case "brigandine":
      // Mail sleeves in courses of rings, and a red shoulder piece riveted in brass, edged in the trim.
      lowSleeve(arm, GEAR.iron, GEAR.steel);
      mailCourses(arm, SLEEVE, -1.1, -2.7, 0.03, 0.5, 6);
      if (hood) return;
      arm.ball(BRIGANDINE, 1.5, s * 0.25, 0.35, 0, 0, [1.05, 0.72, 1.15]);
      for (const z of [-0.6, 0, 0.6]) arm.ball(GEAR.gold, 0.1, s * 1.45, 0.25, z, 0);
      arm.loft(trim, [[-0.7, 1.45, 1.45], [-0.45, 1.45, 1.45]], 8, s * 0.2);
      return;
    case "keepers_coat":
      // Navy sleeves cuffed in gold, piped above the cuff in the trim.
      lowSleeve(arm, KEEPER_NAVY, GEAR.gold);
      arm.loft(trim, [[-3.45, 1.12, 1.12], [-3.28, 1.12, 1.12]], 6);
      return;
    case "kelp_robe":
      // Wide sleeves of kelp flaring at the wrist, hemmed dark.
      arm.loft(KELP, grown(SLEEVE, 0.1), 6);
      arm.loft(KELP, [[-4.1, 1.5, 1.5], [-3.4, 1.26, 1.26]], 6);
      arm.loft(KELP_DARK, [[-4.15, 1.53, 1.53], [-3.95, 1.5, 1.5]], 6);
      return;
    case "star_robe":
      // Wide indigo sleeves flaring at the wrist, cuffed in gold, a star or two on them.
      arm.loft(STAR_ROBE, grown(SLEEVE, 0.1), 6);
      arm.loft(STAR_ROBE, [[-4.1, 1.5, 1.5], [-3.4, 1.26, 1.26]], 6);
      arm.loft(GEAR.gold, [[-4.15, 1.53, 1.53], [-3.97, 1.5, 1.5]], 6);
      for (const [y, a] of [[-1.5, 0.4], [-2.8, -0.9]] as const) arm.glowBall("#ffe27a", 0.08, ...onRing(SLEEVE, y, s * a, 0.12));
      return;
    case "storm_mantle":
      // Slate sleeves, cuffed in the trim.
      lowSleeve(arm, STORM_SLATE, trim);
      return;
    case "frock_coat":
      // Wine-red sleeves with deep turned-back cuffs, edged in gold and buttoned.
      lowSleeve(arm, FROCK, FROCK);
      arm.loft(tone(FROCK, -0.12), [[-3.75, 1.3, 1.3], [-2.95, 1.42, 1.42]], 6);
      arm.loft(GEAR.gold, [[-3.0, 1.45, 1.45], [-2.85, 1.45, 1.45]], 6);
      for (const y of [-3.5, -3.15]) arm.ball(GEAR.gold, 0.09, s * 1.38, y, 0.3, 0);
      return;
    case "doublet": {
      // Puffed sleeves at the shoulder, slashed to show the trim, narrowing to a close sleeve below.
      arm.loft(DOUBLET, [[-3.9, 0.95, 0.95], [-2.6, 1.0, 1.0], [-1.7, 1.12, 1.12], [-1.2, 1.5, 1.5], [0.1, 1.62, 1.62], [0.75, 1.3, 1.3], [0.95, 0.75, 0.75]], 8);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        arm.box(trim, 0.18, 1.0, 0.1, Math.sin(a) * 1.64, -0.45, Math.cos(a) * 1.64, [0, a, 0]);
      }
      arm.loft(tone(DOUBLET, -0.14), [[-4.15, 1.06, 1.06], [-3.6, 1.08, 1.08]], 6);
      return;
    }
    case "ghostsail":
      // Wide pale sleeves, flaring to ragged cuffs with tatters hanging from them.
      arm.loft(GHOST, grown(SLEEVE, 0.12), 6);
      arm.loft(GHOST, [[-4.1, 1.55, 1.55], [-3.4, 1.28, 1.28]], 6);
      for (let k = 0; k < 3; k++) {
        const a = k * 2.1 + s;
        arm.cone(k % 2 ? GHOST : GHOST_SHADE, 0.26, 0.85, Math.sin(a) * 1.3, -4.45, Math.cos(a) * 1.3, 4, [Math.PI, 0, 0]);
      }
      return;
  }
}

/**
 * The ring a long coat's skirts are cut from (see coatPanel) at height `y`, `grow` further out: its half-width,
 * half-depth and how far forward its middle is. For putting things on a skirt.
 */
function skirtRing(y: number, grow: number): [number, number, number] {
  const all: [number, number, number, number][] = [
    [1.4, 2.85 * (1 + m.hips) * 0.5, 2, 0.05],
    [0.2, Math.max(3.1 * m.hips, thighReach(0.2) + 0.1), 2.25, 0],
    [coatHem(), Math.max(3.4 * m.hips, thighReach(0.2) + 0.25), 2.6, -0.15],
  ];
  const i = y >= all[1][0] ? 0 : 1;
  const [p, q] = [all[i], all[i + 1]];
  const t = Math.max(0, Math.min(1, (p[0] - y) / (p[0] - q[0])));
  return [p[1] + (q[1] - p[1]) * t + grow, p[2] + (q[2] - p[2]) * t + grow, p[3] + (q[3] - p[3]) * t];
}

/** A point on a skirt (see skirtRing) on side `s`, `a` radians round from the front, at height `y`. */
function onSkirt(s: number, y: number, a: number, grow: number): Pt {
  const [rx, rz, dz] = skirtRing(y, grow);
  return [s * Math.sin(a) * rx, y, Math.cos(a) * rz + dz];
}

/**
 * A pair of skirts hung from the hips, one each side, each on a joint of its own that turns with the thigh on that
 * side (as a long coat's do: see the skirts in person): `draw` dresses each one, in the torso's units.
 */
function hipSkirts(b: Biped, draw: (skirt: Part, s: number) => void) {
  for (const s of [-1, 1]) {
    const skirt = new Part(b.torso.joint, 0, SKIRT_PIVOT, 0);
    skirt.skin.position.y = -SKIRT_PIVOT;
    skirt.skin.scale.set(m.girth, 1, m.girth);
    draw(skirt, s);
    extraParts.push(skirt);
    // Nothing below the knee to fold: a loose joint stands in for the lower piece.
    skirts.push({ joint: skirt.joint, thigh: (s > 0 ? b.thighL : b.thighR).joint, fold: new THREE.Group(), shin: (s > 0 ? b.shinL : b.shinR).joint });
  }
}

/**
 * Tatters hanging from the hem of a long coat's lower skirt (see coatPanel), on side `s` from `a0` to `a1`: `n`
 * ragged strips of the cloth, each a different length.
 */
function tatters(part: Part, color: string, s: number, a0: number, a1: number, grow: number, n: number) {
  const y = coatHem();
  for (let i = 0; i < n; i++) {
    const a = a0 + ((a1 - a0) * (i + 0.5)) / n;
    const w = ((a1 - a0) / n) * 0.42;
    const len = 0.5 + 0.35 * ((i * 7 + (s > 0 ? 1 : 0)) % 3);
    part.shape(i % 2 ? color : tone(color, -0.08), [onSkirt(s, y + 0.3, a - w, grow), onSkirt(s, y + 0.3, a + w, grow), onSkirt(s, y + 0.3, a - w, grow - 0.14), onSkirt(s, y + 0.3, a + w, grow - 0.14), onSkirt(s, y - len, a, grow - 0.05)]);
  }
}

/**
 * The Kilt's kilt, low-poly: tartan of green crossed with navy and lines of the trim, round the hips to above the
 * knee, its apron lapped over the front and held with a pin; it hangs as a long coat's skirts do, so the legs stride
 * under it. And a sporran on the front, of leather with a face of pale fur and tassels.
 */
function lowKilt(b: Biped, torso: Part, trim: string) {
  const tartan = "#2e5a3c";
  const dark = "#1f2f4a";
  // Its hem a little above the knee, so the knees show over a tall boot.
  const hem = KNEE * m.legs + 0.8;
  const span: [number, number] = [1.0, hem];
  hipSkirts(b, (skirt, s) => {
    coatPanel(skirt, tartan, s, 0, Math.PI, 0.06, span);
    for (const a of [0.3, 0.95, 1.6, 2.25, 2.9]) coatPanel(skirt, dark, s, a, a + 0.12, 0.08, span);
    for (const y of [0.4, -0.6, -1.6]) coatPanel(skirt, dark, s, 0, Math.PI, 0.09, [y, y - 0.22]);
    for (const y of [-0.1, -1.1]) coatPanel(skirt, trim, s, 0, Math.PI, 0.1, [y, y - 0.08]);
    if (s < 0) return;
    // The apron, from the left over the front, and its pin.
    coatPanel(skirt, tartan, s, -0.45, 0.55, 0.14, span);
    for (const y of [0.4, -0.6, -1.6]) coatPanel(skirt, dark, s, -0.45, 0.55, 0.16, [y, y - 0.22]);
    for (const y of [-0.1, -1.1]) coatPanel(skirt, trim, s, -0.45, 0.55, 0.17, [y, y - 0.08]);
    coatPanel(skirt, dark, s, 0.05, 0.17, 0.16, span);
    const pin = onSkirt(s, hem + 0.7, -0.3, 0.2);
    strut(skirt, GEAR.steel, [pin[0], pin[1] - 0.45, pin[2]], [pin[0], pin[1] + 0.45, pin[2]], 0.07);
    skirt.ball(trim, 0.18, pin[0], pin[1] + 0.45, pin[2], 0);
  });
  // The sporran, on the torso over the front of the kilt, hung from a chain round the hips.
  const z = skirtRing(-0.5, 0.2)[1] + skirtRing(-0.5, 0.2)[2];
  torso.shape("#5a3a24", [[-0.75, 0.15, z], [0.75, 0.15, z], [-0.85, -1.4, z + 0.2], [0.85, -1.4, z + 0.2], [-0.6, 0.15, z + 0.4], [0.6, 0.15, z + 0.4], [-0.75, -1.35, z + 0.65], [0.75, -1.35, z + 0.65]]);
  spot(torso, "#ece6d8", 0.62, 0.62, 0.2, 0, -0.75, z + 0.58, [0.12, 0, 0]);
  torso.box(GEAR.gold, 1.5, 0.25, 0.3, 0, 0.05, z + 0.3);
  for (const x of [-0.35, 0, 0.35]) {
    strut(torso, GEAR.dark, [x, -0.6, z + 0.75], [x, -1.5, z + 0.82], 0.06);
    torso.ball(trim, 0.13, x, -1.55, z + 0.82, 0);
  }
}

/** The Stoker's Apron's skirt, on one of the skirts hung from the hips (see hipSkirts): leather to the knee, riveted and scorched. */
function lowApronSkirt(skirt: Part, s: number) {
  const hem = KNEE * m.legs - 0.25;
  // The two halves lap a little at the middle, the left over the right.
  const grow = s > 0 ? 0.27 : 0.24;
  coatPanel(skirt, APRON, s, -0.04, 0.95, grow, [1.2, hem]);
  for (const y of [hem + 0.25, 0.9]) skirt.ball(DIVE_BRASS, 0.14, ...onSkirt(s, y, 0.85, grow + 0.06), 0);
  const p = onSkirt(s, -1.1, 0.45, grow + 0.04);
  spot(skirt, SCORCH, 0.5, 0.38, 0.1, ...p, [0, s * 0.45, s * 0.6]);
}

/**
 * The Ghostsail Cloak's cape and hood, low-poly, drawn with the head as the greatcoat's cape is (see lowCape): pale
 * cloth over the shoulders and the tops of the arms, its hem ragged all round; and its hood, down, a soft fold lying
 * over the back of the shoulders below the neck, shadowed inside (`hoodDown`: under a diving helm there is no room).
 */
function lowGhostCape(torso: Part, over: number, hoodDown: boolean, trim: string) {
  const arm = (4.05 * m.shoulders + 0.45) / m.girth;
  const [widest, top] = [1.32 / m.girth, 0.75 / m.girth];
  const t = over + 0.18;
  const hem = (a: number) => 0.35 + 0.3 * Math.abs(Math.cos(a)) + (Math.cos(a) < 0 ? 0.55 : 0) + 0.32 * Math.abs(Math.sin(a * 5));
  const rings: HemRing[] = [
    [4.95, arm + widest + t + 0.12, 2.4 + t, 0.1, 1],
    [5.75, arm + top + t + 0.22, 2.28 + t, 0.08, 0.1],
    [6.35, 3.2 + t, 2.1 + t, 0.02, 0],
    [6.75, 2.45 + t, 1.9 + t, 0, 0],
    [6.95, 2, 1.75, 0, 0],
  ];
  torso.hanging(GHOST, rings, 20, hem);
  // Its clasp at the front, glowing in the trim, on a little chain either side.
  const clasp: Pt = [0, 5.25, 2.35 + t + 0.28];
  for (const s of [-1, 1]) strut(torso, GEAR.steel, clasp, [s * 0.9, 5.45, clasp[2] - 0.12], 0.07);
  torso.ring(GEAR.steel, 0.42, 0.1, ...clasp);
  torso.glowBall(trim, 0.34, ...clasp);
  if (!hoodDown) return;
  torso.ball(GHOST, 1.7, 0, 6.05, -(2.1 + t), 1, [1.35, 0.7, 0.75]);
  torso.ball(GHOST_SHADE, 1.05, 0, 6.6, -(1.6 + t), 1, [1.25, 0.42, 0.55]);
}

/**
 * A top worn on the body, on the box figure, by its ref (see TOP_CLOTH). Returns how far forward its front is (for an
 * amulet over it), or null for a ref it does not draw.
 */
function blockyTop(torso: Part, ref: string, trim: string): number | null {
  switch (ref) {
    case "jersey":
      torso.box(JERSEY, 7, 6, 3.8, 0, 3, 0);
      for (const y of [0.5, 1.7, 2.9, 4.1, 5.3]) torso.box(JERSEY_BLUE, 7.1, 0.5, 3.9, 0, y, 0);
      torso.box(trim, 1, 1, 0.3, 1.8, 3.5, 1.95);
      return 2;
    case "jerkin":
      torso.box(SHIRT, 7, 6, 3.8, 0, 3, 0);
      torso.box(JERKIN, 7.2, 5.6, 4.1, 0, 2.8, 0);
      torso.box(tone(JERKIN, -0.38), 0.7, 4.6, 0.2, 0, 3.2, 2.07);
      for (const y of [1.6, 2.7, 3.8, 4.9]) for (const k of [-1, 1]) torso.box(LACE, 1.1, 0.18, 0.2, 0, y, 2.17, [0, 0, k * 0.5]);
      torso.box(GEAR.dark, 7.4, 0.8, 4.3, 0, 1.0, 0);
      torso.box(trim, 1, 0.8, 0.3, 0, 1.0, 2.25);
      return 2.15;
    case "gambeson": {
      const stitch = tone(PAD, -0.2);
      torso.box(PAD, 7.4, 6.2, 4.2, 0, 3, 0);
      torso.box(PAD, 7.6, 1.6, 4.4, 0, -0.4, 0);
      for (const y of [0.6, 1.8, 3.0, 4.2, 5.4]) torso.box(stitch, 7.45, 0.12, 4.25, 0, y, 0);
      for (const x of [-2.4, -0.8, 0.8, 2.4]) torso.box(stitch, 0.12, 7.6, 4.45, x, 2.6, 0);
      for (const y of [1.2, 2.4, 3.6, 4.8]) torso.box(trim, 0.8, 0.3, 0.3, 0, y, 2.2);
      torso.box(tone(PAD, -0.06), 3.4, 0.9, 3.2, 0, 6.3, 0);
      return 2.2;
    }
    case "stoker_apron":
      torso.box(STOKER_SHIRT, 7, 6, 3.8, 0, 3, 0);
      torso.box(GEAR.dark, 7.2, 0.7, 4.05, 0, 1.3, 0);
      torso.box(APRON, 4.4, 3.8, 0.4, 0, 3.6, 2.05);
      for (const s of [-1, 1]) {
        torso.box(tone(APRON, -0.1), 0.55, 1.8, 0.3, s * 1.75, 5.7, 1.72, [-0.6, 0, -s * 0.12]);
        torso.box(trim, 0.6, 0.5, 0.25, s * 1.6, 5.2, 2.3);
        for (const y of [1.9, 5.2]) torso.box(DIVE_BRASS, 0.35, 0.35, 0.2, s * 2, y - (y > 5 ? 0.5 : 0), 2.3);
      }
      torso.box(APRON, 5.8, 5.4, 0.45, 0, -1.2, 2.45, [-0.07, 0, 0]);
      torso.box(SCORCH, 1.2, 0.8, 0.2, -0.8, 3.0, 2.28);
      torso.box(SCORCH, 1.4, 1, 0.2, 1.0, -1.6, 2.72, [-0.07, 0, 0]);
      return 2.3;
    case "barnacle_mail":
      torso.box(BARNACLE_IRON, 7, 6, 3.8, 0, 3, 0);
      torso.box(tone(BARNACLE_IRON, -0.1), 7.3, 1.4, 4.1, 0, 0.1, 0);
      torso.box("#3d5a4a", 7.4, 0.8, 4.2, 0, 1.3, 0);
      for (const [x, y, w] of [[-1.4, 3.2, 1.6], [1.2, 4.6, 1.2], [0.6, 2.2, 1.4]] as const) torso.box(VERDIGRIS, w, 0.9, 0.2, x, y, 1.95);
      for (const [x, y] of [[-2.4, 4.8], [-1.8, 4.3], [1.9, 2.4], [2.4, 2.0], [-0.8, 0.9]] as const) {
        torso.ball(SHELL, 0.45, x, y, 2.0);
        torso.box(tone(SHELL, -0.5), 0.3, 0.3, 0.2, x, y, 2.4);
      }
      torso.glowBox(trim, 0.8, 0.8, 0.3, 0, 1.3, 2.25);
      return 2.2;
    case "ghostsail":
      torso.box(GHOST_SHIRT, 7, 6, 3.8, 0, 3, 0);
      torso.box(GHOST, 7.6, 6.6, 0.7, 0, 3, -1.9);
      for (const s of [-1, 1]) {
        torso.box(GHOST, 1.8, 6.6, 4.4, s * 2.95, 3, 0);
        torso.box(GHOST_SHADE, 0.3, 6.6, 0.3, s * 2.05, 3, 2.1);
      }
      torso.box(GHOST, 8, 1.2, 4.6, 0, 5.7, 0);
      torso.box(GHOST, 4.2, 1.8, 2, 0, 6.2, -2.6);
      torso.glowBox(trim, 0.8, 0.8, 0.4, 0, 5.4, 2.4);
      return 2.1;
  }
  // Any other top (one with no box look of its own): its cloth, with a buckle of the trim.
  if (!(ref in TOP_CLOTH)) return null;
  torso.box(TOP_CLOTH[ref], 7.2, 6, 4, 0, 3, 0);
  torso.box(trim, 1, 0.8, 0.3, 0, 1.0, 2.05);
  return 2.05;
}

/** What is on the arm, on the box figure, for a top drawn by blockyTop (over the sleeve drawn in its TOP_CLOTH). */
function blockyTopArm(arm: Part, ref: string, s: number, trim: string): boolean {
  switch (ref) {
    case "jersey":
      for (const y of [-0.5, -1.7, -2.9]) arm.box(JERSEY_BLUE, 2.1, 0.5, 2.5, 0, y, 0);
      arm.box(JERSEY_BLUE, 2.2, 0.7, 2.6, 0, -4, 0);
      return true;
    case "jerkin":
      arm.box(tone(SHIRT, -0.1), 2.2, 0.7, 2.6, 0, -4, 0);
      return true;
    case "gambeson":
      arm.box(PAD, 2.7, 1.4, 3, s * 0.1, 0.1, 0);
      for (const y of [-1.2, -2.4]) arm.box(tone(PAD, -0.2), 2.1, 0.12, 2.5, 0, y, 0);
      arm.box(tone(PAD, -0.1), 2.2, 0.7, 2.6, 0, -4, 0);
      return true;
    case "stoker_apron":
      arm.box(APRON, 2.4, 1.8, 2.8, 0, -3.7, 0);
      arm.box(SCORCH, 2.5, 0.3, 2.9, 0, -2.85, 0);
      return true;
    case "barnacle_mail":
      arm.box(tone(BARNACLE_IRON, 0.06), 2.9, 1.5, 3.3, s * 0.2, 0.2, 0);
      for (const [x, z] of [[0.3, 0.6], [0.8, -0.5], [-0.1, -0.2]] as const) arm.ball(SHELL, 0.4, s * x, 1.1, z);
      arm.box(trim, 0.4, 0.4, 0.4, s * 0.6, 1.3, 0.6);
      arm.box(tone(BARNACLE_IRON, -0.15), 2.2, 0.7, 2.6, 0, -4, 0);
      return true;
    case "ghostsail":
      arm.box(GHOST, 2.7, 1.1, 3, 0, -4, 0);
      arm.box(GHOST_SHADE, 0.6, 1, 0.3, s * 0.6, -4.9, 1.2);
      return true;
  }
  if (!(ref in TOP_CLOTH)) return false;
  arm.box(TOP_CLOTH[ref], 2.2, 4.6, 2.6, 0, -2.1, 0);
  return true;
}

/** How far out from the chest each top drawn by lowTop stands, where an amulet lies over it (see amuletOver). */
const TOP_OVER: Record<string, number> = { jersey: 0.14, jerkin: 0.24, gambeson: 0.3, stoker_apron: 0.3, barnacle_mail: 0.36, brigandine: 0.3, doublet: 0.18 };

/**
 * What is worn on one leg, on the box figure, by its ref (the leg's box runs from the hip at 0 down to the ground at
 * -5; `s` is the side, -1 right, 1 left). False for a ref it does not draw.
 */
function blockyLegs(leg: Limb, thigh: Part, shin: Part, ref: string, trim: string, skin: string, s: number): boolean {
  switch (ref) {
    case "breeches":
      leg.box("#2f4a6e", 2.7, 3.1, 2.9, 0, -1.5, 0);
      for (const x of [-0.7, 0.7]) leg.box("#e8e0c8", 0.3, 3.1, 2.95, x, -1.5, 0);
      leg.box(trim, 2.8, 0.4, 3, 0, -3.0, 0);
      leg.box(STOCKING, 2.4, 2, 2.6, 0, -4, 0);
      return true;
    case "chaps":
      leg.box("#3a3634", 2.4, 5, 2.6, 0, -2.5, 0);
      leg.box("#8a5a34", 2.7, 4.6, 0.5, 0, -2.4, 1.2);
      leg.box("#8a5a34", 0.5, 4.6, 2.5, s * 1.3, -2.4, 0.1);
      for (let y = -0.6; y > -4.6; y -= 0.8) leg.box(tone("#8a5a34", -0.1), 0.5, 0.15, 0.5, s * 1.7, y, -0.4);
      leg.box(trim, 0.4, 0.4, 0.4, s * 1.6, -1.2, 0.6);
      return true;
    case "kilt":
      leg.box(skin, 2.4, 5, 2.6, 0, -2.5, 0);
      leg.box("#e2d8c0", 2.6, 1.8, 2.8, 0, -4, 0);
      leg.box(trim, 0.3, 0.7, 0.6, s * 1.35, -3.4, 0.2);
      return true;
    case "sea_legs":
      leg.box("#22365a", 2.9, 3.4, 3.1, 0, -1.7, 0);
      leg.box("#22365a", 3.6, 1.8, 3.8, 0, -4.1, 0.2);
      leg.box(trim, 0.2, 5, 0.4, s * 1.5, -2.4, 0);
      return true;
    case "pathfinders":
      leg.box("#5f5a3a", 2.7, 3.1, 2.9, 0, -1.5, 0);
      leg.box(tone("#5f5a3a", -0.1), 0.4, 1.3, 1.4, s * 1.45, -1.6, 0.1);
      leg.box(trim, 0.3, 0.3, 0.3, s * 1.7, -1.1, 0.1);
      for (let i = 0; i < 4; i++) shin.box(i % 2 ? "#8a7a58" : tone("#8a7a58", -0.08), 2.6, 0.45, 2.8, 0, -3.2 - i * 0.45 - KNEE, 0, [0, 0, (i % 2 ? 1 : -1) * 0.12]);
      return true;
    case "windrunners":
      leg.box("#e3e8ef", 2.5, 5, 2.7, 0, -2.5, 0);
      leg.box(trim, 2.6, 0.4, 2.8, 0, -2.5, 0);
      shin.box(trim, 0.2, 0.4, 2.4, s * 1.4, -2.8 - KNEE, -1.6, [0.35, 0, 0]);
      thigh.box(trim, 0.2, 0.4, 2.2, s * 1.4, -0.4, -1.5, [0.35, 0, 0]);
      return true;
  }
  return false;
}

/**
 * Footwear on one leg, on the box figure, by its ref (the ground is at -5). `under` is the ref worn on the legs, or
 * "" for none. False for a ref it does not draw.
 */
function blockyBoots(leg: Limb, shin: Part, ref: string, trim: string, skin: string, under: string): boolean {
  // In the shin's own space (the knee at 0), for what is not a plain box.
  const lo = (y: number) => y - KNEE;
  switch (ref) {
    case "clogs":
      leg.box(CORK, 3, 0.6, 4.6, 0, -4.7, 0.6);
      leg.box(CLOG_WOOD, 2.9, 1.2, 4.3, 0, -3.85, 0.5);
      shin.box(CLOG_WOOD, 2.2, 0.8, 1, 0, lo(-3.65), 2.5, [-0.4, 0, 0]);
      leg.box(trim, 1.2, 0.2, 0.9, 0, -3.22, 1.4);
      return true;
    case "sandals":
      leg.box(skin, 2.4, 1.2, 3.3, 0, -4.4, 0.4);
      leg.box(ROPE, 2.7, 0.35, 3.8, 0, -4.85, 0.5);
      leg.box(ROPE, 2.6, 0.3, 0.4, 0, -4.1, 1.3);
      for (const y of [-3.6, -3.1]) shin.box(ROPE, 2.6, 0.3, 2.8, 0, lo(y), 0, [0, 0, y < -3.3 ? 0.15 : -0.15]);
      leg.box(trim, 0.4, 0.4, 0.4, 0, -3.0, 1.45);
      return true;
    case "buckled_shoes":
      if (!under) leg.box(STOCKING, 2.5, 1.8, 2.7, 0, -3.1, 0);
      leg.box("#26232b", 2.7, 1.2, 3.6, 0, -4.4, 0.45);
      leg.box(trim, 2.7, 0.5, 1, 0, -4.8, -0.8);
      leg.box(GEAR.gold, 1.3, 0.9, 0.2, 0, -3.95, 2.25);
      return true;
    case "cleats":
      leg.box("#5a3d2a", 2.9, 2.4, 3.2, 0, -3.8, 0.1);
      leg.box("#5a3d2a", 2.9, 1.2, 1.3, 0, -4.35, 2);
      leg.box("#e6dccb", 3.4, 1, 3.7, 0, -2.5, 0.1);
      leg.box(trim, 3, 0.4, 0.5, 0, -4.2, 2.5);
      for (const x of [-1, 1]) for (const z of [-0.9, 0.8, 2.2]) leg.box(GEAR.iron, 0.3, 0.4, 0.3, x, -5.1, z);
      return true;
    case "springheels":
      leg.box("#7a4a2a", 2.9, 3.1, 3.2, 0, -3.1, 0.1);
      leg.box("#7a4a2a", 2.9, 1.2, 1.3, 0, -4.3, 2);
      leg.box(tone("#7a4a2a", 0.1), 3.2, 0.8, 3.5, 0, -1.6, 0.1);
      leg.box(trim, 3.25, 0.4, 3.55, 0, -2.1, 0.1);
      for (const y of [-4.95, -4.65]) shin.cyl(y < -4.8 ? DIVE_BRASS : tone(DIVE_BRASS, 0.15), 0.65, 0.65, 0.2, 0, lo(y), -0.7, 6);
      return true;
    case "couriers":
      leg.box("#ece6d6", 2.7, 1.1, 3.6, 0, -4.45, 0.45);
      leg.box(trim, 2.8, 0.25, 3.7, 0, -4.95, 0.45);
      for (const x of [-1.4, 1.4]) shin.box(trim, 0.2, 0.7, 1.4, x, lo(-3.7), -0.5, [0.5, 0, 0]);
      return true;
    case "sneaks":
      leg.box("#3a3442", 2.6, 1, 3.6, 0, -4.5, 0.5);
      for (const [i, y] of [-3.8, -3.3, -2.8].entries()) shin.box(tone("#3a3442", i % 2 ? 0.12 : 0.04), 2.6, 0.35, 2.8, 0, lo(y), 0, [0, 0, (i % 2 ? 1 : -1) * 0.15]);
      leg.box(trim, 0.4, 0.4, 0.4, 0.6, -2.7, 1.4);
      return true;
    case "cloudsteps":
      leg.box(SKY, 2.9, 2.7, 3.2, 0, -3.6, 0.1);
      leg.box(CLOUD, 2.9, 1.2, 1.3, 0, -4.35, 2);
      leg.box(CLOUD, 3.2, 0.8, 3.5, 0, -2.2, 0.1);
      leg.box(GEAR.gold, 3.25, 0.4, 3.55, 0, -2.8, 0.1);
      shin.glowBox(trim, 0.6, 0.6, 0.2, 0, lo(-3.4), 1.75);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        puff(shin, i % 2 ? CLOUD : "#e1edf9", 0.65, Math.sin(a) * 1.5, lo(-4.95), 0.6 + Math.cos(a) * 2.1);
      }
      return true;
    case "phase_treads":
      leg.box("#3b2a55", 2.9, 2.7, 3.2, 0, -3.6, 0.1);
      leg.box("#3b2a55", 2.9, 1.2, 1.3, 0, -4.35, 2);
      leg.box(tone("#3b2a55", 0.12), 3.2, 0.8, 3.5, 0, -2.2, 0.1);
      shin.glowBox(trim, 0.2, 1.8, 0.1, 0, lo(-3.5), 1.72);
      shin.glowBox(trim, 0.8, 0.15, 0.1, 0, lo(-3.2), 1.72, [0, 0, 0.6]);
      shin.glowBox(trim, 0.15, 0.15, 1, 0, lo(-3.8), 2.6);
      return true;
  }
  return false;
}

/** The Kilt on the box figure: tartan round the hips over the tops of the legs, and a sporran. */
function blockyKilt(torso: Part, trim: string) {
  torso.box("#2e5a3c", 7.6, 3.4, 4.4, 0, -1.3, 0);
  for (const y of [-0.4, -1.8]) torso.box("#1f2f4a", 7.7, 0.35, 4.5, 0, y, 0);
  for (const x of [-2.4, -0.8, 0.8, 2.4]) torso.box("#1f2f4a", 0.3, 3.4, 4.5, x, -1.3, 0);
  torso.box(trim, 7.75, 0.15, 4.55, 0, -1.1, 0);
  torso.box("#5a3a24", 1.6, 1.6, 0.6, 0, -0.9, 2.5);
  torso.box("#ece6d8", 1.1, 1.1, 0.2, 0, -0.9, 2.85);
  torso.box(trim, 0.3, 0.3, 0.3, 0, -1.9, 2.6);
}

/**
 * Cloud that drifts, set by makeFigure for the figure being built: puffs round Cloudstep Boots' soles and under a
 * hero floating on them, each wandering a little round where it was put, out of step with the rest (see drift).
 */
let puffs: { joint: THREE.Object3D; at: THREE.Vector3; phase: number }[] = [];

/** A puff of cloud on `parent` at (x, y, z), on a joint of its own so it can drift (see puffs). */
function puff(parent: Part, color: string, r: number, x: number, y: number, z: number) {
  const p = new Part(parent.joint, x, y, z);
  p.ball(color, r, 0, 0, 0, 1, [1, 0.7, 1]);
  extraParts.push(p);
  puffs.push({ joint: p.joint, at: new THREE.Vector3(x, y, z), phase: puffs.length * 2.39 });
}

/** Each puff wandering a short way round its spot, and swelling and easing a little, out of step with the others. */
function drift(list: typeof puffs, t: number) {
  for (const p of list) {
    const k = p.phase;
    p.joint.position.set(p.at.x + 0.2 * Math.sin(t * 0.8 + k), p.at.y + 0.08 * Math.sin(t * 1.27 + k * 1.7), p.at.z + 0.2 * Math.cos(t * 0.63 + k * 0.6));
    p.joint.scale.setScalar(1 + 0.09 * Math.sin(t * 1.05 + k * 2.3));
  }
}

/**
 * Cloudstep Boots: how high the wearer floats over the ground, and how far up and down they bob on it and how fast
 * (radians a second: about once every 1.8 seconds), in the figure's own units (22 to its height).
 */
const HOVER = 1.6;
const HOVER_BOB = 0.6;
const HOVER_RATE = (Math.PI * 2) / 1.8;

/** The little cloud under a hero floating on Cloudstep Boots, below the feet in the figure's top's space. */
function hoverCloud(top: THREE.Group): Part {
  const cloud = new Part(top, 0, 0, 0);
  extraParts.push(cloud);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const r = i % 3 === 0 ? 2.6 : 1.7;
    puff(cloud, i % 2 ? CLOUD : "#e4eefa", 0.75 + 0.2 * (i % 3), Math.sin(a) * r * 1.2, -0.7 - 0.12 * (i % 2), Math.cos(a) * r + 0.4);
  }
  return cloud;
}

/**
 * Armor on the legs, low-poly. Boots come up over the shin to just under the knee, so what tells one from another
 * is on the thigh and the knee, and over the top of the boot. `s` is the side (-1 right, 1 left). On a peg leg's
 * side (no `shin`), only what is over the thigh.
 */
function lowLegArmor(thigh: Part, shin: Part | null, ref: string, trim: string, s: number, skin = "#f1c9a5") {
  const outside = (rings: readonly Ring[], y: number, by: number): Pt => [s * (ringAt(rings, y).rx + by), y, 0];
  if (ref === "diving_legs") {
    // Riveted Leggings: dark canvas, a riveted iron plate down the front of the thigh, a round iron knee plate
    // rimmed in brass with rivets round it and a boss of the trim, and a brass band round the top of the boot.
    const canvas = "#4d4a3e";
    const legs = grown(THIGH, 0.12);
    thigh.loft(canvas, legs, 6);
    shin?.loft(canvas, grown(SHIN, 0.1), 6);
    thigh.shape(DIVE_IRON, sym([[0.82, -0.35, 1.42], [0.78, -2.2, 1.22], [0, -0.3, 1.78], [0, -2.25, 1.55]]));
    for (const y of [-0.6, -1.45, -2.05]) for (const x of [-0.55, 0.55]) thigh.ball(tone(DIVE_IRON, 0.22), 0.13, x, y, 1.58 + (y + 0.35) * 0.11);
    // A seam down the outside of the canvas.
    strut(thigh, tone(canvas, -0.12), outside(legs, -2.5, 0.02), outside(legs, -0.2, 0.02), 0.08);
    if (!shin) return;
    // The plate over a brass lip a little wider than it, which shows round its edge.
    shin.ball(DIVE_BRASS, 1.1, 0, 0.1, 0.72, 1, [1.24, 1.06, 0.72]);
    shin.ball(DIVE_IRON, 1.0, 0, 0.1, 0.82, 1, [1.2, 1.02, 0.82]);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      shin.ball(tone(DIVE_IRON, 0.22), 0.12, Math.cos(a) * 0.72, 0.1 + Math.sin(a) * 0.72, 1.52);
    }
    shin.ball(trim, 0.3, 0, 0.1, 1.68);
    shin.loft(DIVE_BRASS, [[-0.62, 1.58, 1.62], [-0.3, 1.58, 1.62]], 8);
    return;
  }
  if (ref === "trousers") {
    // Sailcloth Trousers: loose pale canvas, sewn in panels with a seam down the outside, a patch on the knee,
    // bloused out over the top of the boot and tied there with a cord in the trim, knotted with its ends hanging.
    const cloth = "#d8cfb4";
    const legs = grown(THIGH, 0.22);
    thigh.loft(cloth, legs, 6);
    strut(thigh, tone(cloth, -0.12), outside(legs, -2.8, 0.02), outside(legs, 0.2, 0.02), 0.08);
    thigh.box(tone(cloth, -0.1), 0.9, 1.1, 0.3, 0.45, -1.7, 1.52);
    if (!shin) return;
    // Under the boot it is a plain leg (it shows above a short boot); over the boot top it billows out.
    shin.loft(cloth, [[-2.15, 1.12, 1.18], [-1, 1.26, 1.32, -0.05], [-0.72, 1.66, 1.7], [-0.25, 1.74, 1.78], [0.45, 1.48, 1.52]], 6);
    shin.loft(trim, [[-0.82, 1.62, 1.66], [-0.6, 1.64, 1.68]], 6);
    const knot: Pt = [s * 0.75, -0.7, 1.55];
    shin.ball(tone(trim, -0.06), 0.24, ...knot, 0);
    for (const k of [-1, 1]) strut(shin, trim, knot, [knot[0] + s * 0.12 * (k + 2), knot[1] - 0.75, knot[2] + 0.05], 0.08, 0.06);
    return;
  }
  // Stripes down a leg: one down the middle of each face of a six-sided loft through `rings`, from `y0` up to `y1`.
  const stripes = (part: Part, color: string, rings: readonly Ring[], ys: readonly number[], r: number) => {
    for (let k = 0; k < 6; k++) cord(part, color, ys.map((y): Pt => {
      const f = facet(rings, 6, y, k, 0.02);
      return [f.x, y, f.z];
    }), r);
  };
  if (ref === "breeches") {
    // Striped Breeches: navy breeches striped down the leg in cream, buttoned at the knee under a band of the trim,
    // and pale stockings below them.
    const cloth = "#2f4a6e";
    const legs = grown(THIGH, 0.16);
    thigh.loft(cloth, legs, 6);
    stripes(thigh, "#e8e0c8", legs, [-2.75, -1.4, 0.2, 0.75], 0.13);
    if (!shin) return;
    shin.loft(STOCKING, grown(SHIN, 0.03), 6);
    const knee: Ring[] = [[-0.65, 1.3, 1.34, -0.04], [0.4, 1.3, 1.32]];
    shin.loft(cloth, knee, 6);
    stripes(shin, "#e8e0c8", knee, [-0.6, 0.35], 0.12);
    shin.loft(trim, [[-0.75, 1.38, 1.42, -0.04], [-0.5, 1.39, 1.43, -0.04]], 6);
    for (const y of [-0.3, 0.1]) shin.ball(GEAR.gold, 0.15, s * 1.36, y, 0.3);
    return;
  }
  if (ref === "chaps") {
    // Leather Chaps: brown leather over the front and the outside of each leg, from the hip to the boot, fringed down
    // its outer edge and studded with silver conchos round a boss of the trim, over dark trousers.
    const under = "#3a3634";
    const hide = "#8a5a34";
    const turn: Rot = [0, s * 0.55, 0];
    thigh.loft(under, grown(THIGH, 0.06), 6);
    const chap = grown(THIGH, 0.2);
    thigh.frontLoft(hide, chap, 1.9, 8, turn);
    // The fringe, standing out along the outer edge, and the conchos.
    const edge = s * (0.55 + 1.82);
    for (let y = -2.6; y < 0.3; y += 0.38) strut(thigh, tone(hide, -0.1), onRing(chap, y, edge, -0.05), onRing(chap, y - 0.25, edge, 0.4), 0.07, 0.05);
    for (const y of [-0.4, -1.6]) {
      const at = onRing(chap, y, s * 1.35, 0.06);
      thigh.ball(GEAR.steel, 0.26, ...at, 0, [1, 1, 0.5]);
      thigh.ball(trim, 0.13, at[0] + s * 0.12, at[1], at[2], 0);
    }
    if (!shin) return;
    shin.loft(under, grown(SHIN, 0.06), 6);
    const lower = grown(SHIN, 0.18);
    shin.frontLoft(hide, lower, 1.9, 8, turn);
    for (let y = -2.0; y < 0.3; y += 0.38) strut(shin, tone(hide, -0.1), onRing(lower, y, edge, -0.05), onRing(lower, y - 0.25, edge, 0.4), 0.07, 0.05);
    return;
  }
  if (ref === "kilt") {
    // Kilt: the kilt itself hangs from the hips (see lowKilt); below it bare knees, and wool socks turned down under
    // the knee with a flash of the trim on the outside.
    lowLeg(thigh, shin, skin);
    if (!shin) return;
    const sock = "#e2d8c0";
    shin.loft(sock, [[-2.3, 1.0, 1.04], [-1, 1.22, 1.27, -0.05], [-0.78, 1.22, 1.27, -0.05]], 6);
    shin.loft(tone(sock, -0.08), [[-0.95, 1.3, 1.35, -0.05], [-0.55, 1.3, 1.35, -0.05]], 6);
    for (const k of [-1, 1]) shin.shape(trim, [[s * 1.3, -0.95, k * 0.12 + 0.1], [s * 1.38, -0.95, k * 0.12 + 0.2], [s * 1.3, -1.65, k * 0.28 + 0.1], [s * 1.38, -1.65, k * 0.28 + 0.2]]);
    return;
  }
  if (ref === "sea_legs") {
    // Sea-Legs Slops: wide navy bell-bottoms flaring out over the feet (so a boot's shaft is not drawn under them: see
    // lowBoots), a darker hem, a stripe of the trim down the outside, and brass buttons on the front flap.
    const navy = "#22365a";
    const legs = grown(THIGH, 0.24);
    thigh.loft(navy, legs, 8);
    strut(thigh, trim, outside(legs, -2.8, 0.03), outside(legs, 0.3, 0.03), 0.09);
    for (const y of [-0.6, -0.05]) thigh.ball(GEAR.gold, 0.15, -s * 0.45, y, ringAt(legs, y).rz * 0.93 + 0.08);
    if (!shin) return;
    const bell: Ring[] = [[-2.15, 1.85, 2.0, 0.35], [-1.6, 1.62, 1.72, 0.2], [-0.6, 1.48, 1.52, 0.05], [0.45, 1.52, 1.55]];
    shin.loft(navy, bell, 8);
    shin.loft(tone(navy, -0.14), [around(bell, -2.2, 0.03), around(bell, -1.95, 0.03)], 8);
    strut(shin, trim, outside(bell, -1.95, 0.03), outside(bell, 0.4, 0.03), 0.09);
    return;
  }
  if (ref === "kelp_greaves") {
    // Kelpwoven Greaves: thick sea-grass woven tight over the leg, darker bands of the weave round it, a pale shell
    // knee cop, and a strap of the trim binding the shin over the boot.
    const [kelp, weave, shell] = ["#3f6b3a", "#2c4f2a", "#e6dcc4"];
    const legs = grown(THIGH, 0.1);
    thigh.loft(kelp, legs, 6);
    for (const y of [-2.2, -1.4, -0.6]) thigh.loft(weave, [around(legs, y - 0.12, 0.04), around(legs, y + 0.12, 0.04)], 6);
    if (!shin) return;
    const lower = grown(SHIN, 0.1);
    shin.loft(kelp, lower, 6);
    for (const y of [-1.9, -1.3]) shin.loft(weave, [around(lower, y - 0.12, 0.04), around(lower, y + 0.12, 0.04)], 6);
    shin.ball(shell, 0.9, 0, 0.1, 0.9, 1, [1.15, 1, 0.75]);
    shin.ball("#fff6e4", 0.2, 0, 0.35, 1.62);
    shin.loft(trim, [[-0.98, 1.56, 1.6], [-0.74, 1.56, 1.6]], 8);
    return;
  }
  if (ref === "pathfinders") {
    // Pathfinder's Breeches: green-brown breeches with a big pocket on the outside of each thigh, its flap buttoned
    // with the trim, buckled below the knee; and below that, puttees wound round the shin to the ankle.
    const cloth = "#5f5a3a";
    const wrap = "#8a7a58";
    const legs = grown(THIGH, 0.16);
    thigh.loft(cloth, legs, 6);
    const side = outside(legs, -1.35, 0.06);
    thigh.box(tone(cloth, -0.08), 0.35, 1.35, 1.3, side[0], -1.4, 0.1);
    thigh.box(tone(cloth, -0.16), 0.45, 0.42, 1.38, side[0] + s * 0.04, -0.7, 0.1);
    thigh.ball(trim, 0.15, side[0] + s * 0.24, -0.78, 0.1, 0);
    strut(thigh, tone(cloth, -0.12), outside(legs, -2.8, 0.02), outside(legs, 0.2, 0.02), 0.07);
    if (!shin) return;
    for (let i = 0; i < 7; i++) {
      const y = -2.2 + i * 0.27;
      const r = ringAt(SHIN, y);
      shin.loft(i % 2 ? wrap : tone(wrap, -0.08), [[-0.16, r.rx + 0.1, r.rz + 0.1], [0.16, r.rx + 0.1, r.rz + 0.1]], 6, 0, y, r.dz, [0, 0, 0.22]);
    }
    shin.loft(cloth, [[-0.45, 1.3, 1.34, -0.04], [0.4, 1.28, 1.32]], 6);
    shin.loft(GEAR.leather, [[-0.5, 1.36, 1.4, -0.04], [-0.3, 1.36, 1.4, -0.04]], 6);
    shin.box(GEAR.gold, 0.3, 0.3, 0.2, s * 0.75, -0.4, 1.15, [0, s * 0.6, 0]);
    return;
  }
  if (ref === "windrunners") {
    // Windrunner Leggings: sleek pale leggings seamed down the side, a band of the trim round each knee and at the
    // hip, and from each a pair of ribbons of the trim streaming out behind.
    const pale = "#e3e8ef";
    const legs = grown(THIGH, 0.04);
    thigh.loft(pale, legs, 6);
    strut(thigh, tone(pale, -0.14), outside(legs, -2.8, 0.02), outside(legs, 0.4, 0.02), 0.06);
    const hip = onRing(legs, 0.2, s * 1.4, 0.06);
    thigh.ball(trim, 0.28, ...hip, 0);
    ribbon(thigh, trim, hip, [hip[0] + s * 0.35, -0.6, hip[2] - 1.6], 0.42, 0.22);
    ribbon(thigh, tone(trim, 0.12), [hip[0] + s * 0.35, -0.6, hip[2] - 1.6], [hip[0] + s * 0.5, -1.5, hip[2] - 2.8], 0.22, 0.1);
    ribbon(thigh, tone(trim, -0.1), hip, [hip[0] + s * 0.5, -1.0, hip[2] - 1.2], 0.34, 0.12);
    if (!shin) return;
    shin.loft(pale, grown(SHIN, 0.04), 6);
    const knee: Ring[] = [[0.0, 1.18, 1.22], [0.28, 1.17, 1.21]];
    shin.loft(trim, knee, 6);
    const tie = onRing(knee, 0.14, s * 1.6, 0.05);
    ribbon(shin, trim, tie, [tie[0] + s * 0.3, -0.7, tie[2] - 1.4], 0.32, 0.16);
    ribbon(shin, tone(trim, 0.12), [tie[0] + s * 0.3, -0.7, tie[2] - 1.4], [tie[0] + s * 0.4, -1.4, tie[2] - 2.4], 0.16, 0.08);
    return;
  }
  if (ref === "tassets") {
    // Plated Tassets: dark leather over the leg, and over the front and outside of the thigh three steel lames hung
    // from the belt, each lapping the one below, the last edged in the trim; a steel knee cop and greave below.
    const leather = "#4a3a2c";
    const legs = grown(THIGH, 0.06);
    thigh.loft(leather, legs, 6);
    const turn: Rot = [0, s * 0.45, 0];
    for (const [i, top] of [[0, 0.45], [1, -0.3], [2, -1.05]] as const) {
      thigh.frontLoft(i % 2 ? GEAR.iron : GEAR.steel, [around(legs, top - 0.95, 0.14 + 0.06 * i), around(legs, top, 0.18 + 0.06 * i)], 2.3, 8, turn);
    }
    thigh.frontLoft(trim, [around(legs, -2.08, 0.32), around(legs, -1.9, 0.32)], 2.3, 8, turn);
    for (const a of [-0.55, 0.55]) thigh.ball(GEAR.gold, 0.12, ...onRing(legs, 0.25, s * 0.45 + a, 0.24), 0);
    if (!shin) return;
    shin.loft(GEAR.iron, grown(SHIN, 0.08), 6);
    shin.ball(GEAR.steel, 0.95, 0, 0.1, 0.9, 1, [1.15, 1, 0.8]);
    shin.shape(GEAR.steel, sym([[0.95, -0.35, 1.4], [0.85, -1.85, 1.3], [0, -0.3, 1.82], [0, -1.95, 1.68]]));
    return;
  }
  if (ref === "chausses") {
    // Mail Chausses: mail from the hip to the ankle, rows of its rings showing over it, a leather garter of the trim
    // buckled below the knee.
    const mail = "#9aa3ae";
    const links = (part: Part, rings: readonly Ring[], y0: number, y1: number) => {
      for (let y = y0, row = 0; y < y1; y += 0.45, row++) {
        for (let k = 0; k < 7; k++) part.ball(tone(mail, -0.22), 0.07, ...onRing(rings, y, ((k + (row % 2) * 0.5) / 7) * Math.PI * 2, 0.02), 0);
      }
    };
    const legs = grown(THIGH, 0.08);
    thigh.loft(mail, legs, 8);
    links(thigh, legs, -2.6, 0.3);
    if (!shin) return;
    const lower = grown(SHIN, 0.06);
    shin.loft(mail, lower, 8);
    links(shin, lower, -2.1, 0.3);
    shin.loft(trim, [around(lower, -0.45, 0.04), around(lower, -0.22, 0.04)], 8);
    shin.box(GEAR.gold, 0.28, 0.28, 0.16, ...onRing(lower, -0.34, s * 0.6, 0.1), [0, s * 0.6, 0]);
    return;
  }
  if (ref === "oilskin_trousers") {
    // Oilskin Trousers: loose yellow oilskin, seamed down the outside and patched on one knee, the legs turned up in
    // a deep cuff over the boot with a band of the trim above it.
    const oil = "#d8b13a";
    const legs = grown(THIGH, 0.2);
    thigh.loft(oil, legs, 6);
    strut(thigh, tone(oil, -0.14), outside(legs, -2.8, 0.02), outside(legs, 0.2, 0.02), 0.08);
    if (s > 0) thigh.box(tone(oil, -0.12), 0.9, 1.0, 0.3, 0.4, -1.7, 1.5);
    if (!shin) return;
    shin.loft(oil, [[-2.15, 1.12, 1.18], [-1, 1.3, 1.36, -0.05], [-0.65, 1.42, 1.48], [0.45, 1.46, 1.5]], 6);
    shin.loft(tone(oil, -0.15), [[-0.95, 1.5, 1.56], [-0.55, 1.54, 1.6]], 6);
    shin.loft(trim, [[-0.5, 1.5, 1.56], [-0.32, 1.51, 1.57]], 6);
    return;
  }
  if (ref === "waders") {
    // Tidepool Waders: olive waders in one piece to the top of the thigh, a band of the trim round the top with a
    // brass buckle, worn patches over the knees.
    const wade = "#5c6b4a";
    const legs = grown(THIGH, 0.14);
    thigh.loft(wade, legs, 6);
    thigh.loft(trim, [around(legs, 0.0, 0.04), around(legs, 0.3, 0.04)], 6);
    thigh.box(GEAR.gold, 0.32, 0.32, 0.16, ...onRing(legs, 0.15, s * 0.5, 0.1), [0, s * 0.5, 0]);
    strut(thigh, tone(wade, -0.12), outside(legs, -2.8, 0.02), outside(legs, 0.0, 0.02), 0.07);
    if (!shin) return;
    shin.loft(wade, grown(SHIN, 0.12), 6);
    shin.ball(tone(wade, -0.12), 0.85, 0, 0.1, 0.85, 1, [1.12, 1, 0.65]);
    return;
  }
  if (ref === "star_hose") {
    // Astronomer's Hose: close-fitting indigo hose scattered with little stars that glow, a band of the trim at the
    // knee.
    const ind = "#2c2a5a";
    const stars = (part: Part, rings: readonly Ring[], at: readonly [number, number][]) => {
      for (const [y, a] of at) part.glowBall("#ffe27a", 0.085, ...onRing(rings, y, s * a, 0.03));
    };
    const legs = grown(THIGH, 0.04);
    thigh.loft(ind, legs, 6);
    stars(thigh, legs, [[-0.2, 0.3], [-0.9, 1.4], [-1.5, -0.4], [-2.2, 0.9], [-0.5, 2.4], [-2.6, -1.2], [0.1, -1.6]]);
    if (!shin) return;
    const lower = grown(SHIN, 0.03);
    shin.loft(ind, lower, 6);
    stars(shin, lower, [[-0.9, 0.6], [-1.5, -0.7], [-2.0, 1.5], [-1.2, 2.5]]);
    shin.loft(trim, [around(lower, -0.05, 0.04), around(lower, 0.2, 0.04)], 6);
    return;
  }
  if (ref === "storm_trousers") {
    // Stormcloth Trousers: dark slate trousers, a bolt of the trim zigzagging down the outside of each leg, glowing.
    const slate = "#3c4250";
    const zig = (part: Part, rings: readonly Ring[], y0: number, y1: number) => {
      const pts: Pt[] = [];
      for (let y = y1, i = 0; y >= y0; y -= 0.5, i++) pts.push(onRing(rings, y, s * (HALF_PI + (i % 2 ? 0.2 : -0.2)), 0.03));
      for (let i = 0; i + 1 < pts.length; i++) glowStroke(part, trim, pts[i], pts[i + 1], s * HALF_PI, 0.09);
    };
    const legs = grown(THIGH, 0.16);
    thigh.loft(slate, legs, 6);
    zig(thigh, legs, -2.7, 0.3);
    if (!shin) return;
    const lower: Ring[] = [[-2.15, 1.12, 1.18], [-1, 1.26, 1.32, -0.05], [0.45, 1.42, 1.46]];
    shin.loft(slate, lower, 6);
    zig(shin, lower, -1.9, 0.3);
    return;
  }
  if (ref === "padded_trousers") {
    // Padded Trousers: thick quilted trousers in pale brown, rows of quilting round each leg, a patch of the trim over
    // each knee.
    const pad = "#b39a72";
    const quilt = (part: Part, rings: readonly Ring[], ys: readonly number[]) => {
      for (const y of ys) part.loft(tone(pad, -0.12), [around(rings, y, 0.02), around(rings, y + 0.1, 0.02)], 6);
    };
    const legs = grown(THIGH, 0.2);
    thigh.loft(pad, legs, 6);
    quilt(thigh, legs, [-2.4, -1.7, -1.0, -0.3]);
    if (!shin) return;
    const lower = grown(SHIN, 0.16);
    shin.loft(pad, lower, 6);
    quilt(shin, lower, [-1.8, -1.1]);
    shin.ball(trim, 0.72, 0, 0.1, 0.98, 1, [1.15, 1, 0.5]);
    return;
  }
  // Deckhand Greaves: iron over the thigh with a steel lame across it, a domed steel knee cop with a wing on the
  // outside, and a steel greave down the front of the shin, buckled on over the boot with a strap in the trim.
  const legs = grown(THIGH, 0.06);
  thigh.loft(GEAR.iron, legs, 6);
  thigh.loft(GEAR.steel, [around(legs, -1.75, 0.05), around(legs, -1.2, 0.07)], 6);
  thigh.loft(tone(GEAR.iron, -0.15), [around(legs, -0.7, 0.04), around(legs, -0.5, 0.04)], 6);
  if (!shin) return;
  shin.loft(GEAR.iron, grown(SHIN, 0.08), 6);
  shin.ball(GEAR.steel, 0.95, 0, 0.1, 0.9, 1, [1.15, 1, 0.8]);
  shin.ball(GEAR.shine, 0.18, 0, 0.35, 1.68);
  // The wing: a fan of steel on the outside of the knee.
  shin.shape(GEAR.steel, [[s * 1.05, 0.75, 0.55], [s * 1.05, -0.55, 0.55], [s * 1.55, 0.1, 0.25], [s * 1.25, 0.1, 0.95], [s * 1.2, 0.6, 0.2], [s * 1.2, -0.4, 0.2]]);
  shin.shape(GEAR.steel, sym([[0.95, -0.35, 1.4], [0.85, -1.85, 1.3], [0, -0.3, 1.82], [0, -1.95, 1.68]]));
  shin.loft(trim, [[-0.98, 1.56, 1.6], [-0.74, 1.56, 1.6]], 8);
  shin.box(GEAR.gold, 0.4, 0.4, 0.2, s * 0.9, -0.86, 1.3, [0, s * 0.6, 0]);
}

/** A point `by` outside a loft through `rings` at height `y`, `a` radians round from +z toward +x. */
function onRing(rings: readonly Ring[], y: number, a: number, by: number): Pt {
  const r = ringAt(rings, y);
  return [Math.sin(a) * (r.rx + by), y, Math.cos(a) * (r.rz + by) + r.dz];
}

/** A rod through each of `pts` in turn, a joint at each bend: a cord, a strap, a lace. */
function cord(part: Part, color: string, pts: readonly Pt[], r: number) {
  for (let i = 0; i + 1 < pts.length; i++) {
    strut(part, color, pts[i], pts[i + 1], r);
    if (i > 0) part.ball(color, r, ...pts[i], 0);
  }
}

/** A strap over the top of a low-poly shoe (lowShoe), across it `z` forward of the heel. */
function overFoot(foot: Part, color: string, z: number, r: number, top = 1.3) {
  cord(foot, color, [[-1.42, 0.3, z], [-1.3, top - 0.1, z], [0, top, z], [1.3, top - 0.1, z], [1.42, 0.3, z]], r);
}

/** A flat ribbon from `a` to `b`, `w` wide (up and down) and thin across x: a streamer, a feather. */
function ribbon(part: Part, color: string, a: Pt, b: Pt, w: number, wb = w) {
  const pts: Pt[] = [];
  for (const [p, h] of [[a, w], [b, wb]] as const) for (const dy of [-h / 2, h / 2]) for (const dx of [-0.05, 0.05]) pts.push([p[0] + dx, p[1] + dy, p[2]]);
  part.shape(color, pts);
}

/**
 * The shaft of a boot on the shin, from the ankle up to `top` (the knee is 0), a little wider as it goes up, and
 * its rings (for bands round it).
 */
function bootShaft(shin: Part, color: string, top: number, by = 0): Ring[] {
  const rings: Ring[] = [[-2.35, 1.1 + by, 1.14 + by], [-1, 1.3 + by, 1.34 + by, -0.05], [top, 1.32 + by, 1.36 + by, -0.05]];
  shin.loft(color, rings, 6);
  return rings;
}

/** A thin glowing line from `a` to `b` on a surface facing `yaw` (radians about y): a rune's stroke. */
function glowStroke(part: Part, color: string, a: Pt, b: Pt, yaw: number, w = 0.1) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  const across = dx * Math.cos(yaw) - dz * Math.sin(yaw);
  const len = Math.hypot(dx, dy, dz);
  part.glowBox(color, w, len, 0.06, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, [0, yaw, -Math.atan2(across, dy)]);
}

/** What the new footwear is made of. */
const CLOG_WOOD = "#dcc08a";
const CORK = "#8a5a34";
const STOCKING = "#ece6d8";
const CLOUD = "#f3f7fc";
const SKY = "#a9cdf0";

/**
 * Boots, low-poly, by the ref worn. `skin` shows through what is open (sandals); `under` is what is worn on the legs
 * (a ref, or "" for none): wide slops hang down over a boot's shaft, so only the foot is drawn under them, and bare
 * shins (none) show the stockings that go with low shoes.
 */
function lowBoots(foot: Part, leg: Part, ref: string, trim: string, skin = "#f1c9a5", under = "") {
  // Under the Sea-Legs Slops only the foot shows: what goes on the shin is drawn on a part that is never built.
  const shin = under === "sea_legs" ? new Part(new THREE.Group()) : leg;
  if (ref === "clogs") {
    // Cork Clogs: a deep clog of pale wood on a thick cork sole, its toe rounded and turned up, a band of the trim
    // painted over the toe; a wool sock rolled at the ankle above it.
    foot.shape(CORK, sym([[1.34, 0, -1.45], [1.42, 0, 1.4], [1.02, 0, 2.7], [0, 0, 3.0], [1.34, 0.52, -1.45], [1.42, 0.52, 1.4], [1.02, 0.6, 2.75], [0, 0.72, 3.1]]));
    foot.shape(CLOG_WOOD, sym([[1.3, 0.45, -1.4], [1.38, 0.45, 1.4], [1.0, 0.55, 2.65], [0, 0.7, 3.05], [1.22, 1.62, -1.2], [1.28, 1.5, 0.45], [0.95, 1.3, 1.95], [0.35, 1.35, 3.0], [0, 1.4, 3.3]]));
    foot.loft(tone(CLOG_WOOD, -0.16), [[1.5, 1.02, 1.08, -0.45], [1.72, 1.02, 1.08, -0.45]], 8);
    spot(foot, trim, 0.5, 0.32, 0.14, 0, 1.38, 2.4, [-1.0, 0, 0]);
    shin.loft("#d7cdb2", [[-2.35, 1.02, 1.06], [-1.75, 1.1, 1.14]], 6);
    shin.loft(tone("#d7cdb2", -0.08), [[-1.85, 1.2, 1.24], [-1.55, 1.2, 1.24]], 6);
    return;
  }
  if (ref === "sandals") {
    // Rope Sandals: the bare foot on a plaited rope sole, a strap over the toes and two crossing over the instep,
    // and cords wound crossing up the ankle, knotted at the front with a bead of the trim.
    lowBareFoot(foot, skin);
    foot.shape(ROPE, sym([[1.08, 0, -1.15], [1.18, 0, 1.35], [0.82, 0, 2.38], [0, 0, 2.62], [1.08, 0.32, -1.15], [1.18, 0.32, 1.35], [0.82, 0.32, 2.38], [0, 0.32, 2.62]]));
    cord(foot, ROPE, [[-0.95, 0.3, 1.55], [-0.5, 0.74, 1.6], [0.5, 0.74, 1.6], [0.95, 0.3, 1.55]], 0.12);
    for (const s of [-1, 1]) cord(foot, tone(ROPE, -0.06), [[s * 1.0, 0.3, 0.65], [0, 1.08, 0.05], [-s * 0.9, 1.05, -0.75]], 0.11);
    const ankle: Ring[] = [[-2.5, 0.9, 0.96], ...SHIN];
    for (const turn of [-1, 1]) {
      const pts: Pt[] = [];
      for (let i = 0; i <= 10; i++) pts.push(onRing(ankle, -2.3 + i * 0.1, turn * (i / 10) * Math.PI * 2.5, 0.12));
      cord(shin, tone(ROPE, turn > 0 ? 0 : -0.08), pts, 0.09);
    }
    shin.ball(trim, 0.22, ...onRing(ankle, -1.25, 0, 0.18), 0);
    return;
  }
  if (ref === "buckled_shoes") {
    // Buckled Shoes: low black shoes on a heel of the trim, a tongue up the front with a big square brass buckle on
    // it; pale stockings above (on bare shins: under anything worn on the legs, those show).
    const black = "#26232b";
    lowShoe(foot, black);
    foot.box(trim, 2.7, 0.5, 1.15, 0, 0.25, -0.9);
    foot.shape(black, sym([[0.55, 0.9, 0.35], [0.55, 1.75, 0.15], [0.5, 0.8, 1.35], [0.5, 1.7, 0.75]]));
    const [tl, tr, br, bl]: Pt[] = [[-0.46, 1.55, 0.92], [0.46, 1.55, 0.92], [0.46, 0.98, 1.36], [-0.46, 0.98, 1.36]];
    cord(foot, GEAR.gold, [tl, tr, br, bl, tl], 0.1);
    strut(foot, tone(GEAR.gold, 0.15), [0, 1.55, 0.92], [0, 0.98, 1.36], 0.06);
    if (!under) shin.loft(STOCKING, [[-2.35, 1.0, 1.04], [-1, 1.2, 1.25, -0.05], [-0.6, 1.2, 1.25, -0.05]], 6);
    return;
  }
  if (ref === "cleats") {
    // Ice Cleats: stout dark boots, a thick cuff of pale fur round the top, a strap of the trim over the instep, and
    // small iron spikes standing out under the sole round its edge.
    const hide = "#5a3d2a";
    lowShoe(foot, hide);
    overFoot(foot, trim, 0.55, 0.13, 1.3);
    for (const [x, z] of [[1.1, -1.15], [1.22, 0.1], [1.15, 1.3], [0.7, 2.3], [0, 2.6], [0, -1.3]] as const) {
      for (const k of x ? [-1, 1] : [0]) foot.cone(GEAR.iron, 0.17, 0.45, k * x, 0.02, z, 4, [Math.PI, 0, 0]);
    }
    const shaft = bootShaft(shin, hide, -1.2, 0.06);
    shin.loft(tone(hide, -0.12), [around(shaft, -2.0, 0.04), around(shaft, -1.85, 0.04)], 6);
    shin.loft("#e6dccb", [[-1.4, 1.5, 1.55], [-1.0, 1.66, 1.7], [-0.55, 1.5, 1.55]], 8);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      shin.ball(tone("#e6dccb", i % 2 ? -0.07 : 0.04), 0.42, Math.sin(a) * 1.58, -1.0 + (i % 3) * 0.12 - 0.12, Math.cos(a) * 1.62, 0, [1, 0.8, 1]);
    }
    return;
  }
  if (ref === "springheels") {
    // Springheel Boots: tall brown leather boots, their heels raised on coiled brass springs (the toe on the
    // ground), a brass buckle up each side, and a cuff with a band of the trim at the top.
    const hide = "#7a4a2a";
    const lift = 0.75;
    // Raised at the heel, sloping to the toe on the ground.
    const up = (pts: Pt[]): Pt[] => pts.map(([x, y, z]) => [x, y + lift * Math.max(0, Math.min(1, (1.9 - z) / 3)), z]);
    foot.shape(hide, sym(up([[1.22, 0, -1.3], [1.3, 0, 1.4], [0.9, 0, 2.45], [0, 0, 2.7], [1.05, 1.35, -1.05], [1.1, 1.15, 0.7], [0.75, 0.75, 2.15], [0, 0.85, 2.4]])));
    foot.shape(tone(hide, -0.16), sym(up([[1.3, 0, -1.4], [1.38, 0, 1.45], [0.95, 0, 2.55], [0, 0, 2.8], [1.3, 0.3, -1.4], [1.38, 0.3, 1.45], [0.95, 0.3, 2.55], [0, 0.3, 2.8]])));
    foot.cyl(DIVE_BRASS, 0.56, 0.56, 0.12, 0, 0.06, -0.85, 8);
    for (let k = 0; k < 4; k++) foot.ring(k % 2 ? tone(DIVE_BRASS, 0.15) : DIVE_BRASS, 0.42, 0.09, 0, 0.2 + k * 0.15, -0.85, [HALF_PI, 0, 0.12]);
    const shaft = bootShaft(shin, hide, -0.3, 0.02);
    shin.loft(tone(hide, 0.1), [[-0.45, 1.46, 1.5, -0.05], [-0.05, 1.5, 1.54, -0.05]], 6);
    shin.loft(trim, [around(shaft, -0.62, 0.05), around(shaft, -0.42, 0.05)], 6);
    for (const y of [-1.9, -1.2]) {
      const r = ringAt(shaft, y);
      for (const s of [-1, 1]) shin.box(GEAR.gold, 0.15, 0.36, 0.42, s * (r.rx + 0.08), y, 0);
    }
    return;
  }
  if (ref === "couriers") {
    // Courier's Shoes: light pale running shoes on a thin sole of the trim, a pale sock above, and a small wing of
    // the trim on each side of the ankle, swept back.
    const pale = "#ece6d6";
    lowShoe(foot, pale);
    foot.shape(tone(trim, -0.05), sym([[1.32, 0, -1.42], [1.4, 0, 1.45], [0.96, 0, 2.56], [0, 0, 2.82], [1.32, 0.2, -1.42], [1.4, 0.2, 1.45], [0.96, 0.2, 2.56], [0, 0.2, 2.82]]));
    overFoot(foot, tone(pale, -0.12), 0.9, 0.08, 1.22);
    overFoot(foot, tone(pale, -0.12), 0.3, 0.08, 1.28);
    shin.loft("#f1ede4", [[-2.35, 1.0, 1.04], [-1.75, 1.08, 1.12]], 6);
    for (const s of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const root: Pt = [s * 1.05, -1.95 + k * 0.05, 0.1 - k * 0.1];
        const tip: Pt = [s * (1.25 + k * 0.06), -1.45 + k * 0.25, -1.0 - k * 0.22];
        ribbon(shin, k === 1 ? tone(trim, 0.15) : trim, root, tip, 0.34 - k * 0.04, 0.12);
      }
    }
    return;
  }
  if (ref === "sneaks") {
    // Soft-Sole Sneaks: slippers of dark felt with no sole to speak of, a soft point at the toe, bound up the ankle
    // with wraps of felt crossing one way and the other, the end tucked under a tie of the trim.
    const felt = "#3a3442";
    foot.shape(felt, sym([[1.15, 0, -1.25], [1.22, 0, 1.3], [0.82, 0, 2.45], [0, 0, 2.85], [1.0, 1.2, -1.0], [1.0, 1.0, 0.7], [0.6, 0.62, 2.2], [0, 0.66, 2.65]]));
    foot.shape(tone(felt, -0.16), sym([[1.2, 0, -1.3], [1.27, 0, 1.33], [0.85, 0, 2.5], [0, 0, 2.9], [1.2, 0.16, -1.3], [1.27, 0.16, 1.33], [0.85, 0.16, 2.5], [0, 0.16, 2.9]]));
    overFoot(foot, tone(felt, 0.1), 0.2, 0.12, 1.25);
    for (let i = 0; i < 6; i++) {
      const y = -2.2 + i * 0.3;
      const r = ringAt(SHIN, y);
      shin.loft(tone(felt, i % 2 ? 0.12 : 0.04), [[-0.13, r.rx + 0.1, r.rz + 0.1], [0.13, r.rx + 0.1, r.rz + 0.1]], 6, 0, y, r.dz, [0, 0, (i % 2 ? 1 : -1) * 0.2]);
    }
    shin.ball(trim, 0.22, ...onRing(SHIN, -0.5, 0.4, 0.15), 0);
    strut(shin, trim, onRing(SHIN, -0.5, 0.4, 0.15), onRing(SHIN, -0.95, 0.55, 0.16), 0.08, 0.05);
    return;
  }
  if (ref === "cloudsteps") {
    // Cloudstep Boots: white boots with sky-blue shafts banded in gold, a soft white cuff, a stone of the trim at
    // the front, and puffs of cloud all round the soles (the wearer floats a little: see HOVER).
    lowShoe(foot, CLOUD);
    overFoot(foot, GEAR.gold, 0.8, 0.09, 1.22);
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      puff(foot, i % 2 ? CLOUD : "#e1edf9", 0.42 + 0.1 * (i % 3), Math.sin(a) * 1.45, 0.15, 0.7 + Math.cos(a) * 2.25);
    }
    const shaft = bootShaft(shin, SKY, -0.55);
    shin.loft(GEAR.gold, [around(shaft, -0.75, 0.06), around(shaft, -0.55, 0.06)], 6);
    shin.loft(CLOUD, [[-0.55, 1.44, 1.48, -0.05], [-0.15, 1.48, 1.52, -0.05]], 6);
    shin.glowBall(trim, 0.24, ...onRing(shaft, -1.25, 0, 0.08));
    return;
  }
  if (ref === "phase_treads") {
    // Phase Treads: dark violet boots, runes in the trim glowing down the front and sides of the shafts and a line of
    // it along the toe.
    const violet = "#3b2a55";
    lowShoe(foot, violet);
    foot.glowBox(trim, 0.12, 0.08, 1.3, 0, 1.0, 1.55, [-0.42, 0, 0]);
    const shaft = bootShaft(shin, violet, -0.5);
    shin.loft(tone(violet, 0.12), [[-0.7, 1.42, 1.46, -0.05], [-0.25, 1.46, 1.5, -0.05]], 6);
    for (const a of [0, 1.45, -1.45]) {
      const p = (y: number, da: number) => onRing(shaft, y, a + da, 0.03);
      glowStroke(shin, trim, p(-2.0, 0), p(-1.0, 0), a);
      glowStroke(shin, trim, p(-1.75, -0.22), p(-1.35, 0), a);
      glowStroke(shin, trim, p(-1.35, 0), p(-1.1, 0.22), a);
    }
    return;
  }
  if (ref === "lead_boots") {
    // Lead Boots: heavy and dark, a brass cap over the toe, tall shafts with a brass band, a strap in the trim.
    lowShoe(foot, "#3d3f44");
    foot.shape(DIVE_BRASS, sym([[1.32, 0.3, 0.9], [1.0, 0.3, 2.55], [0, 0.3, 2.85], [1.1, 1.1, 0.9], [0.8, 0.85, 2.3], [0, 0.95, 2.55]]));
    foot.shape(tone("#3d3f44", -0.1), sym([[1.45, -0.05, -1.5], [1.5, -0.05, 1.5], [1.05, -0.05, 2.75], [0, -0.05, 3], [1.45, 0.45, -1.5], [1.5, 0.45, 1.5], [1.05, 0.45, 2.75], [0, 0.45, 3]]));
    shin.loft("#3d3f44", [[-2.35, 1.22, 1.26], [-1.2, 1.36, 1.4], [-0.55, 1.4, 1.44]], 6);
    shin.loft(DIVE_BRASS, [[-1, 1.48, 1.52], [-0.55, 1.5, 1.54]], 6);
    shin.loft(trim, [[-1.75, 1.36, 1.4], [-1.5, 1.37, 1.41]], 6);
    return;
  }
  if (ref === "treads") {
    lowShoe(foot, "#5a4632");
    foot.shape(GEAR.iron, sym([[1.42, -0.05, -1.5], [1.5, -0.05, 1.5], [1.02, -0.05, 2.7], [0, -0.05, 2.95], [1.42, 0.4, -1.5], [1.5, 0.4, 1.5], [1.02, 0.4, 2.7], [0, 0.4, 2.95]]));
    shin.loft("#5a4632", [[-2.35, 1.06, 1.1], [-1.75, 1.1, 1.14]], 6);
    shin.loft(trim, [[-1.8, 1.14, 1.18], [-1.5, 1.14, 1.18]], 6);
    return;
  }
  if (ref === "wading_boots") {
    // Wading Boots: tall green waterproof boots up to the knee on a thick sole, the top turned down, a band of the trim
    // below it.
    const rub = "#3e5a48";
    lowShoe(foot, rub);
    foot.shape(tone(rub, -0.18), sym([[1.42, -0.05, -1.5], [1.48, -0.05, 1.5], [1.02, -0.05, 2.7], [0, -0.05, 2.95], [1.42, 0.42, -1.5], [1.48, 0.42, 1.5], [1.02, 0.42, 2.7], [0, 0.42, 2.95]]));
    const shaft = bootShaft(shin, rub, 0.25, 0.04);
    shin.loft(tone(rub, 0.12), [[-0.2, 1.52, 1.56, -0.05], [0.45, 1.62, 1.66, -0.05]], 6);
    shin.loft(trim, [around(shaft, -0.55, 0.05), around(shaft, -0.32, 0.05)], 6);
    return;
  }
  if (ref === "dock_boots") {
    // Dockhand's Boots: broad dark work boots to the ankle on a thick sole, an iron cap over the toe, a strap of the
    // trim across the instep, and a rolled cuff at the top.
    const hide = "#4a3a2c";
    lowShoe(foot, hide);
    foot.shape("#211b17", sym([[1.45, -0.05, -1.5], [1.5, -0.05, 1.5], [1.05, -0.05, 2.75], [0, -0.05, 3], [1.45, 0.45, -1.5], [1.5, 0.45, 1.5], [1.05, 0.45, 2.75], [0, 0.45, 3]]));
    foot.shape(GEAR.iron, sym([[1.3, 0.35, 1.6], [1.0, 0.35, 2.6], [0, 0.35, 2.9], [1.1, 1.05, 1.6], [0.8, 0.85, 2.3], [0, 0.95, 2.55]]));
    overFoot(foot, trim, 0.9, 0.09, 1.3);
    const shaft = bootShaft(shin, hide, -0.9);
    shin.loft("#6a5440", [around(shaft, -1.25, 0.08), around(shaft, -0.95, 0.1)], 6);
    return;
  }
  if (ref === "hobnails") {
    // Hobnail Boots: stout brown boots to the shin, laced up the front in the trim, iron nail heads all round the
    // edge of the thick sole.
    const hide = "#6a4a30";
    lowShoe(foot, hide);
    foot.shape("#2e2a2a", sym([[1.4, -0.05, -1.48], [1.47, -0.05, 1.48], [1.0, -0.05, 2.65], [0, -0.05, 2.9], [1.4, 0.38, -1.48], [1.47, 0.38, 1.48], [1.0, 0.38, 2.65], [0, 0.38, 2.9]]));
    for (const [x, z] of [[1.47, -1.1], [1.5, -0.1], [1.5, 0.9], [1.3, 1.9], [0.8, 2.6]] as const) for (const s of [-1, 1]) foot.ball(GEAR.steel, 0.12, s * x, 0.18, z, 0);
    foot.ball(GEAR.steel, 0.12, 0, 0.18, 2.95, 0);
    overFoot(foot, trim, 1.05, 0.07, 1.22);
    const shaft = bootShaft(shin, hide, -1.0);
    shin.loft(tone(hide, -0.15), [around(shaft, -1.15, 0.05), around(shaft, -0.92, 0.05)], 6);
    for (const y of [-2.05, -1.7, -1.35]) for (const s of [-1, 1]) strut(shin, trim, onRing(shaft, y, s * 0.35, 0.04), onRing(shaft, y + 0.22, -s * 0.35, 0.04), 0.05);
    return;
  }
  if (ref === "reef_walkers") {
    // Reef Walkers: snug sea-green shoes on a pale ridged sole, a strap of the trim over the instep with a little
    // pink shell on its side.
    const sea = "#3f8f8a";
    lowShoe(foot, sea);
    foot.shape("#d9d0b8", sym([[1.36, -0.02, -1.44], [1.42, -0.02, 1.46], [0.98, -0.02, 2.6], [0, -0.02, 2.86], [1.36, 0.26, -1.44], [1.42, 0.26, 1.46], [0.98, 0.26, 2.6], [0, 0.26, 2.86]]));
    for (const [w, z] of [[1.46, -1.1], [1.48, 0], [1.46, 1.1], [1.15, 2.1]] as const) foot.box("#b8ac8e", w * 2, 0.12, 0.22, 0, 0.06, z);
    overFoot(foot, trim, 1.0, 0.14, 1.26);
    foot.ball("#f2b8a8", 0.2, 1.38, 0.95, 1.0, 0, [0.5, 1, 1]);
    shin.loft(sea, [[-2.35, 1.0, 1.04], [-2.05, 1.05, 1.09]], 6);
    return;
  }
  if (ref === "slippers") {
    // Storm Slippers: soft slate slippers with a pointed toe curled up, a glowing zigzag of the trim along each side.
    const blue = "#3a4466";
    foot.shape(blue, sym([[1.15, 0, -1.25], [1.22, 0, 1.3], [0.72, 0, 2.6], [0, 0, 3.05], [1.0, 1.15, -1.0], [1.02, 0.95, 0.7], [0.5, 0.55, 2.35], [0, 0.6, 2.8]]));
    foot.shape(tone(blue, -0.18), sym([[1.2, 0, -1.3], [1.27, 0, 1.33], [0.76, 0, 2.65], [0, 0, 3.12], [1.2, 0.14, -1.3], [1.27, 0.14, 1.33], [0.76, 0.14, 2.65], [0, 0.14, 3.12]]));
    foot.cone(blue, 0.26, 0.9, 0, 0.66, 3.22, 6, [0.6, 0, 0]);
    foot.glowBall(trim, 0.13, 0, 1.05, 3.48);
    for (const s of [-1, 1]) {
      const zig: Pt[] = [-0.9, -0.3, 0.3, 0.9, 1.5].map((z, i): Pt => [s * 1.14, i % 2 ? 0.75 : 0.35, z]);
      for (let i = 0; i + 1 < zig.length; i++) glowStroke(foot, trim, zig[i], zig[i + 1], s * HALF_PI, 0.08);
    }
    shin.loft(tone(blue, 0.1), [[-2.35, 0.98, 1.02], [-2.1, 1.0, 1.04]], 6);
    return;
  }
  if (ref === "felt_boots") {
    // Felt Boots: thick grey felt boots to mid-calf, rounded and seamless, a pale cuff, and an embroidered band of the
    // trim with pale stitches round it.
    const felt = "#a49c90";
    foot.shape(felt, sym([[1.28, 0, -1.32], [1.36, 0, 1.38], [0.98, 0, 2.42], [0, 0, 2.68], [1.14, 1.45, -1.05], [1.18, 1.25, 0.7], [0.88, 0.9, 2.1], [0, 1.0, 2.38]]));
    foot.shape(tone(felt, -0.18), sym([[1.32, 0, -1.36], [1.4, 0, 1.42], [1.0, 0, 2.48], [0, 0, 2.74], [1.32, 0.18, -1.36], [1.4, 0.18, 1.42], [1.0, 0.18, 2.48], [0, 0.18, 2.74]]));
    const shaft = bootShaft(shin, felt, -0.6, 0.08);
    shin.loft(tone(felt, 0.12), [[-0.75, 1.5, 1.55, -0.05], [-0.3, 1.56, 1.6, -0.05]], 6);
    shin.loft(trim, [around(shaft, -1.6, 0.04), around(shaft, -1.3, 0.04)], 6);
    for (let i = 0; i < 6; i++) shin.ball(tone(felt, 0.22), 0.1, ...onRing(shaft, -1.45, (i / 6) * Math.PI * 2, 0.08), 0);
    return;
  }
  if (ref === "dancing_shoes") {
    // Dancing Shoes: light cream shoes on a thin brown sole, pale stockings, and ribbons of the trim wound crossing up
    // the ankle, tied in a bow at the front.
    const cream = "#e8dcc8";
    foot.shape(cream, sym([[1.12, 0, -1.2], [1.2, 0, 1.3], [0.8, 0, 2.35], [0, 0, 2.6], [0.95, 0.95, -0.95], [1.0, 0.8, 0.7], [0.65, 0.55, 2.1], [0, 0.6, 2.35]]));
    foot.shape("#7a4a2a", sym([[1.16, -0.02, -1.24], [1.24, -0.02, 1.33], [0.83, -0.02, 2.4], [0, -0.02, 2.65], [1.16, 0.12, -1.24], [1.24, 0.12, 1.33], [0.83, 0.12, 2.4], [0, 0.12, 2.65]]));
    if (!under) shin.loft(STOCKING, [[-2.35, 0.98, 1.02], [-1, 1.18, 1.23, -0.05], [-0.6, 1.18, 1.23, -0.05]], 6);
    const ankle: Ring[] = [[-2.5, 0.9, 0.96], ...SHIN];
    for (const turn of [-1, 1]) {
      const pts: Pt[] = [];
      for (let i = 0; i <= 10; i++) pts.push(onRing(ankle, -2.3 + i * 0.12, turn * (i / 10) * Math.PI * 2, 0.12));
      cord(shin, turn > 0 ? trim : tone(trim, -0.08), pts, 0.08);
    }
    for (const s of [-1, 1]) shin.ball(trim, 0.17, ...onRing(ankle, -1.05, s * 0.28, 0.2), 0, [1.2, 0.7, 0.6]);
    return;
  }
  lowShoe(foot, GEAR.leather);
  shin.loft(GEAR.leather, [[-2.35, 1.1, 1.14], [-1, 1.3, 1.34, -0.05], [-0.5, 1.32, 1.36]], 6);
  shin.loft(tone(GEAR.leather, 0.08), [[-0.85, 1.44, 1.48], [-0.2, 1.48, 1.52]], 6);
  shin.loft(trim, [[-1.15, 1.36, 1.4], [-0.92, 1.37, 1.41]], 6);
}

/** What a peg leg is turned from, and the iron shod on its end. */
const PEG_WOOD = "#9a7448";

/**
 * A wooden peg in place of a shin and a foot (see LEGS), on the shin's part: a cup the knee sits in, strapped
 * on, and a post tapering down to the ground, shod in iron. The ground is KNEE below the knee, in the shin's
 * own space, as it is under a foot.
 */
function lowPegLeg(shin: Part) {
  shin.loft(tone(PEG_WOOD, -0.08), [[-0.85, 0.62, 0.62], [-0.35, 1.08, 1.1], [0.35, 1.22, 1.26], [0.6, 1.1, 1.14]], 6);
  shin.loft(GEAR.leather, [[-0.05, 1.28, 1.32], [0.25, 1.3, 1.34]], 6);
  shin.ball(GEAR.gold, 0.16, 0, 0.1, 1.36, 0);
  shin.loft(PEG_WOOD, [[KNEE + 0.25, 0.3, 0.3], [-1.5, 0.38, 0.38], [-0.6, 0.6, 0.6]], 6);
  shin.loft(tone(PEG_WOOD, 0.1), [[-1.35, 0.44, 0.44], [-1.15, 0.46, 0.46]], 6);
  shin.loft(GEAR.iron, [[KNEE, 0.26, 0.26], [KNEE + 0.35, 0.33, 0.33]], 6);
}

/**
 * An iron hook in place of a hand (see ARMS), on the arm's part where the mitt would be: a leather cuff over the
 * wrist, a short shaft, and the hook curling forward and up to its point.
 */
function lowHook(arm: Part) {
  arm.loft(GEAR.leather, [[-5.05, 0.78, 0.78], [-4.7, 1.02, 1.02], [-4.1, 0.92, 0.92]], 6);
  arm.loft(tone(GEAR.leather, -0.14), [[-4.75, 1.08, 1.08], [-4.5, 1.08, 1.08]], 6);
  arm.ball(GEAR.iron, 0.5, 0, -5.12, 0, 0, [1, 0.5, 1]);
  // Down from the cuff, then round a half circle forward and up past it, thinning to the point.
  const r = 0.62;
  const pts: Pt[] = [[0, -5.1, 0], [0, -6.2, 0]];
  for (let i = 1; i <= 6; i++) {
    const t = (i / 6) * 1.2 * Math.PI;
    pts.push([0, -6.2 - r * Math.sin(t), r - r * Math.cos(t)]);
  }
  const thick = (i: number) => 0.24 - (0.16 * i) / (pts.length - 1);
  for (let i = 0; i + 1 < pts.length; i++) {
    strut(arm, GEAR.steel, pts[i], pts[i + 1], thick(i), thick(i + 1));
    if (i > 0) arm.ball(GEAR.steel, thick(i), ...pts[i], 0);
  }
}

/** A chunky round-toed shoe, its sole on the ground at the foot's origin. */
function lowShoe(foot: Part, color: string) {
  foot.shape(color, sym([[1.22, 0, -1.3], [1.3, 0, 1.4], [0.9, 0, 2.45], [0, 0, 2.7], [1.05, 1.35, -1.05], [1.1, 1.15, 0.7], [0.75, 0.75, 2.15], [0, 0.85, 2.4]]));
  foot.shape(tone(color, -0.12), sym([[1.3, 0, -1.4], [1.38, 0, 1.45], [0.95, 0, 2.55], [0, 0, 2.8], [1.3, 0.35, -1.4], [1.38, 0.35, 1.45], [0.95, 0.35, 2.55], [0, 0.35, 2.8]]));
}

/** A bare foot: a rounded wedge, flat on the ground, the ankle into the shin. */
function lowBareFoot(foot: Part, skin: string) {
  foot.shape(skin, sym([[0.95, 0, -1], [1.05, 0, 1.3], [0.7, 0, 2.2], [0, 0, 2.4], [0.8, 1.1, -0.7], [0.75, 0.7, 1.1], [0, 0.55, 2.1], [0, 1.25, -0.6]]));
}

/** A head: skin, ears, hair, and a face. */
function drawHead(head: Part, look: Look, asleep: boolean) {
  const skin = look.skin;
  head.box(skin, 6.4, 5.8, 5.8, 0, 3.2, 0);
  for (const s of [-1, 1]) head.box(tone(skin, -0.05), 0.7, 1.5, 1.3, s * 3.4, 2.8, 0);
  head.box(look.hair, 6.8, 1.6, 6.2, 0, 5.5, -0.1);
  head.box(look.hair, 6.8, 4.2, 1.4, 0, 3.9, -2.6);
  for (const s of [-1, 1]) head.box(look.hair, 0.6, 2.6, 3.2, s * 3.3, 4.2, -0.6);
  head.box(look.hair, 6.6, 0.9, 0.6, 0, 4.6, 2.9);
  for (const s of [-1, 1]) {
    if (asleep) head.box(OUTLINE, 1.5, 0.4, 0.3, s * 1.5, 2.7, 2.95);
    else if (look.eyes === "beady") head.box(OUTLINE, 0.7, 0.7, 0.3, s * 1.4, 3, 2.95);
    else {
      head.box(OUTLINE, 1.1, 1.5, 0.3, s * 1.5, 2.9, 2.95);
      head.box("#ffffff", 0.45, 0.5, 0.3, s * 1.5 + 0.3, 3.35, 3.0);
    }
  }
  if (look.nose === "bulbous") head.box("#" + new THREE.Color(skin).lerp(new THREE.Color("#b8493f"), 0.38).getHexString(), 1.6, 1.4, 1, 0, 2.2, 3.2);
  else head.box(tone(skin, -0.07), 0.9, 0.8, 0.5, 0, 2.05, 3.05);
  head.box(tone(skin, -0.22), 1.6, 0.35, 0.3, 0, 1.1, 2.95);
  if (look.mustache) {
    // A bar under the nose, and for the heavier ones its ends hanging past the mouth.
    head.box(look.hair, look.mustache === "pencil" ? 2.2 : 3, look.mustache === "pencil" ? 0.35 : 0.7, 0.4, 0, 1.55, 3.05);
    if (look.mustache !== "pencil") for (const s of [-1, 1]) head.box(look.hair, 0.6, 1, 0.4, s * 1.3, look.mustache === "handlebar" ? 1.85 : 1.1, 3.05);
  }
  if (look.loupe) {
    // A jeweller's loupe over one eye, on a leather band round the brow.
    head.box("#4a3426", 6.9, 0.5, 6.3, 0, 4.25, -0.05);
    head.box(look.loupe, 1.5, 1.5, 1.1, 1.5, 2.95, 3.5);
    head.box("#cfeaff", 0.9, 0.9, 0.2, 1.5, 2.95, 4.1);
  }
}

/** The headgear a class or enemy has by default. */
function drawHat(head: Part, look: Look) {
  const hat = look.hat;
  if (hat === "helm") {
    const c = "#aeb6c2";
    head.box(c, 7, 2.8, 6.6, 0, 5.3, 0);
    head.box(tone(c, 0.06), 5.4, 0.7, 5, 0, 7, 0);
    for (const s of [-1, 1]) head.box(c, 0.7, 2.6, 3.2, s * 3.45, 2.9, 0.4);
    head.box(look.accent, 1, 1.5, 3.6, 0, 7.9, -0.2);
  } else if (hat === "wizard") {
    const c = look.hatColor ?? look.body;
    head.cyl(look.hatColor ? tone(c, 0.04) : look.accent, 5.3, 5.3, 0.6, 0, 6.2, 0, 10);
    head.cyl(c, 2.1, 3.4, 3, 0, 8, 0, 8);
    head.cone(c, 2.1, 4.2, 0, 11.4, -0.5, 8, [-0.25, 0, 0]);
    head.box(look.accent, 1, 1, 0.5, 0, 7.6, 3.1);
  } else if (hat === "hood") {
    drawHood(head, look.hatColor ?? look.body);
  } else if (hat === "leaves") {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      head.box(i % 2 ? look.accent : tone(look.accent, -0.1), 1.9, i % 2 ? 2 : 1.4, 0.7, Math.sin(a) * 3.3, i % 2 ? 6.3 : 6, Math.cos(a) * 3.1, [0, a, 0]);
    }
    head.ball("#c8433d", 0.6, 1.4, 6.3, 3.3);
  } else if (hat === "feather") {
    head.box(look.body, 7.2, 1.5, 6.8, 0, 6, 0);
    head.box(look.body, 2.6, 1.1, 4.6, 3.8, 5.5, -0.2, [0, 0, -0.25]);
    head.box(tone(look.body, -0.08), 7.3, 0.5, 6.9, 0, 5.3, 0);
    head.box(look.accent, 0.5, 4, 1.5, -2.6, 8.2, -1, [-0.35, 0, 0.15]);
  } else if (hat === "tricorn") {
    const c = look.hatColor ?? look.body;
    head.cyl(c, 3.4, 3.7, 1.6, 0, 6, 0, 8);
    head.cyl(look.accent, 3.8, 3.8, 0.5, 0, 5.4, 0, 8);
    head.box(tone(c, 0.05), 10, 0.5, 10, 0, 5, 0);
    for (const s of [-1, 1]) head.box(c, 0.7, 1.6, 8, s * 5, 5.6, 0, [0, 0, -s * 0.4]);
    head.box(c, 9.5, 2, 0.7, 0, 5.9, -4.8, [-0.25, 0, 0]);
  } else if (hat === "circlet") {
    head.box(look.accent, 7.1, 0.7, 6.6, 0, 4.9, -0.1);
    head.glowBox("#7fe3ff", 1.2, 1.2, 0.5, 0, 5.2, 3.3);
  } else if (hat === "brim") {
    const c = look.hatColor ?? look.body;
    head.cyl(c, 5.7, 5.7, 0.5, 0, 6, 0, 10);
    head.cyl(c, 3, 3.3, 2.6, 0, 7.5, 0, 8);
    head.cyl(look.accent, 3.4, 3.4, 0.7, 0, 6.6, 0, 8);
  } else if (hat === "turban") {
    const c = look.hatColor ?? look.accent;
    head.ball(c, 4.2, 0, 6.2, -0.1, 1, [1, 0.6, 1]);
    head.box(tone(c, -0.08), 7.2, 1.2, 6.6, 0, 5, -0.1);
    head.ball(c, 1.4, 0.8, 8.4, 0);
    head.box(look.accent, 1.1, 1.1, 0.6, 0, 5.8, 3.6);
  } else if (hat === "watchcap") {
    const c = look.hatColor ?? look.accent;
    head.box(c, 7, 2.6, 6.5, 0, 6.2, -0.1);
    head.box(c, 5.6, 0.9, 5.2, 0, 7.9, -0.1);
    head.box(tone(c, -0.08), 7.5, 1.3, 7, 0, 4.7, -0.1);
  } else if (hat === "kerchief") {
    const c = look.hatColor ?? look.accent;
    head.box(c, 7, 1.9, 6.5, 0, 5.5, -0.1);
    head.box(c, 1.2, 2.8, 0.8, 1.6, 3.4, -3.6, [0, 0, 0.2]);
    head.box(tone(c, -0.08), 1, 2.2, 0.8, -0.4, 3.7, -3.7, [0, 0, -0.15]);
  } else if (hat === "lamphelm") {
    head.box("#aeb6c2", 7, 2.8, 6.6, 0, 5.3, 0);
    head.box(GEAR.gold, 7.2, 0.6, 6.8, 0, 4.2, 0);
    head.glowBox("#ffd27a", 1.6, 1.6, 1.6, 0, 7.6, 0);
    head.box(look.accent, 2, 0.8, 2, 0, 8.8, 0);
  } else if (hat === "coral") {
    head.box("#3d6b2e", 7.2, 0.9, 6.8, 0, 4.6, 0);
    for (const x of [-2.4, -0.8, 0.8, 2.4]) head.box(look.hatColor ?? look.accent, 0.6, 2.4, 0.6, x, 6, 3);
  } else if (hat === "diver") {
    const c = look.hatColor ?? "#c2893a";
    head.box(c, 8, 8.4, 7.8, 0, 3.6, 0);
    head.box("#1d3a44", 3.2, 3, 0.4, 0, 3.3, 3.9);
    head.box(tone(c, -0.2), 3.8, 0.45, 0.45, 0, 4.9, 3.95);
    head.box(tone(c, -0.2), 8.3, 0.8, 8.1, 0, -0.4, 0);
  } else if (hat === "greathelm") {
    const c = look.hatColor ?? "#8b95a5";
    head.box(c, 7.4, 6.6, 6.8, 0, 3.6, 0);
    head.box(tone(c, 0.06), 6, 0.8, 5.6, 0, 7.2, 0);
    head.box(tone(c, -0.1), 7.6, 0.8, 7, 0, 0.6, 0);
    head.box(OUTLINE, 5.6, 0.9, 0.4, 0, 3.3, 3.3);
    head.box(OUTLINE, 0.8, 1.8, 0.4, 0, 2, 3.3);
    head.box(look.accent, 1.4, 1.5, 4.8, 0, 8.2, 0);
  } else if (hat === "horns") {
    head.box(look.accent, 7, 0.8, 6.5, 0, 5, -0.1);
    for (const s of [-1, 1]) head.cone(look.accent, 0.9, 3.2, s * 3.1, 7.4, 0, 5, [0, 0, -s * 0.4]);
  }
}

/** A hood: over the crown, down the back and the sides of the head, onto the shoulders. */
function drawHood(head: Part, c: string, trim?: string) {
  head.box(c, 7.5, 2.2, 7, 0, 5.7, -0.2);
  head.box(c, 7.5, 5.6, 1.6, 0, 3.4, -2.95);
  for (const s of [-1, 1]) head.box(c, 0.9, 5.2, 5.4, s * 3.55, 3.3, -0.4);
  head.box(tone(c, -0.07), 2.2, 1.1, 2.4, 0, 7, -1.6);
  head.box(tone(c, -0.07), 8, 1, 5.4, 0, 0.5, -0.8);
  if (trim) head.box(trim, 7.6, 0.6, 0.5, 0, 4.9, 3.1);
}

/**
 * A spike standing out of `part`: a thin cone with its foot at `at`, pointing along `dir` (any length, it is turned to one),
 * `len` long and `wid` wide at its foot. What a look's `spikes` studs its armour with (shoulders, helm, shield rim).
 */
function spike(part: Part, color: string, at: Pt, dir: Pt, len: number, wid: number) {
  const d = new THREE.Vector3(...dir).normalize();
  const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d));
  part.cone(color, wid, len, at[0] + d.x * len / 2, at[1] + d.y * len / 2, at[2] + d.z * len / 2, 4, [e.x, e.y, e.z]);
}

/**
 * What is carried, in the frame of the hand that carries it: the grip at the origin, up along +y.
 * Returns how far forward the arm rests and how the thing is tipped, where it is not held upright at the side.
 */
function drawHeld(id: string, b: Biped, trim: string, look: Look, shield: boolean, icon?: string): Carry {
  // Low-poly, a weapon with an icon is held as that icon's model: what is in the hand is what is in the bag.
  const fromIcon = lowPoly && icon ? heldGear(icon, b, trim, shield) : null;
  if (fromIcon) return fromIcon;
  const w = b.heldR;
  const shaft = (c: string, h: number, y: number) => w.cyl(c, 0.42, 0.42, h, 0, y, 0, 6);
  const dagger = (p: Part) => {
    p.box(GEAR.wood, 0.7, 1.6, 0.7, 0, 0.1, 0);
    p.box(trim, 0.9, 0.5, 2, 0, 1, 0);
    p.box(GEAR.steel, 0.4, 3.4, 0.9, 0, 2.9, 0);
    p.box(GEAR.shine, 0.4, 0.9, 0.5, 0, 5, 0);
  };
  /** Two points mirrored across the blade's flat (x), `t` either side of it. */
  const flat = (t: number, y: number, z: number): Pt[] => [[t, y, z], [-t, y, z]];
  const axe = (band: string) => {
    if (lowPoly && gear(w, "foghorn-axe", band, HOLD["foghorn-axe"])) {
      return;
    }
    shaft(GEAR.wood, 14, 3.4);
    w.box(GEAR.steel, 0.5, 4, 2.6, 0, 9.4, 1.7);
    w.box(GEAR.shine, 0.52, 5, 0.8, 0, 9.4, 3.2);
    w.box(GEAR.iron, 0.5, 1.4, 1.2, 0, 9.4, -0.9);
    w.cyl(band, 0.6, 0.6, 0.8, 0, 7, 0, 6);
  };
  const lantern = (y: number, z: number) => {
    if (lowPoly) {
      // A round iron base, glowing glass between four slim posts, a band and a domed roof with a knob.
      w.loft(GEAR.iron, [[y - 1.35, 0.95, 0.95], [y - 0.95, 1.02, 1.02]], 8, 0, 0, z);
      w.glowLoft("#ffd98a", [[y - 0.95, 0.72, 0.72], [y + 0.95, 0.72, 0.72]], 8, 0, 0, z);
      for (let k = 0; k < 4; k++) {
        const a = ((k + 0.5) * Math.PI) / 2;
        w.cyl(GEAR.iron, 0.12, 0.12, 1.9, Math.sin(a) * 0.82, y, z + Math.cos(a) * 0.82, 6);
      }
      w.loft(GEAR.iron, [[y + 0.95, 1.02, 1.02], [y + 1.25, 0.95, 0.95], [y + 1.75, 0.55, 0.55], [y + 2.05, 0.15, 0.15]], 8, 0, 0, z);
      w.ball(GEAR.iron, 0.24, 0, y + 2.15, z, 0);
      return;
    }
    w.box(GEAR.iron, 1.7, 0.4, 1.7, 0, y + 1.2, z);
    w.cone(GEAR.iron, 1, 0.7, 0, y + 1.7, z);
    w.glowBox("#ffd98a", 1.3, 1.9, 1.3, 0, y, z);
    for (const [x, zz] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) w.box(GEAR.iron, 0.25, 2, 0.25, x, y, z + zz);
    w.box(GEAR.iron, 1.7, 0.4, 1.7, 0, y - 1.2, z);
  };
  switch (id) {
    case "sword":
      w.box(GEAR.wood, 0.8, 1.8, 0.8, 0, 0.2, 0);
      w.box(look.accent, 1, 1, 1, 0, -0.9, 0);
      // Edge forward, the guard fore and aft.
      w.box(look.accent, 1, 0.6, 3.2, 0, 1.3, 0);
      w.box(GEAR.steel, 0.45, 7.5, 1.1, 0, 5.3, 0);
      w.box(GEAR.shine, 0.5, 7.5, 0.35, 0, 5.3, 0);
      w.box(GEAR.steel, 0.45, 0.9, 0.7, 0, 9.5, 0);
      return { tilt: 0.55 };
    case "cutlass":
      w.box(GEAR.wood, 0.9, 2.6, 0.9, 0, 0.4, 0);
      w.box(trim, 1.2, 1.2, 1.2, 0, -1.2, 0);
      w.box(GEAR.gold, 1.1, 0.7, 4.6, 0, 1.9, 0);
      w.box(GEAR.steel, 0.5, 11, 1.7, 0, 7.8, 0);
      w.box(GEAR.shine, 0.56, 10.6, 0.5, 0, 7.8, 0);
      w.box(GEAR.steel, 0.5, 1, 1, 0, 13.6, 0);
      return { tilt: 0.4 };
    case "ritual_dagger": {
      // A ceremonial dagger: a short grip wound in cord, a gold guard with a red stone, and a wavy blade (a kris's) in steel.
      w.box(GEAR.wood, 0.7, 1.7, 0.7, 0, 0.1, 0);
      w.box(look.coatTrim ?? look.accent, 0.9, 0.4, 0.9, 0, -0.7, 0);
      w.box(GEAR.gold, 0.9, 0.6, 2.6, 0, 1.1, 0);
      w.glowBall("#c4362e", 0.32, 0, 1.1, 0.95);
      for (let i = 0; i < 5; i++) {
        const z = (i % 2 ? -1 : 1) * 0.28;
        w.box(GEAR.steel, 0.36, 1.1, 0.8 - i * 0.1, 0, 2.2 + i * 1.05, z);
      }
      w.box(GEAR.shine, 0.4, 0.8, 0.3, 0, 7.4, 0);
      return { tilt: 0.6 };
    }
    case "staff":
      shaft(GEAR.wood, 17, 3.2);
      w.cyl(GEAR.gold, 0.75, 0.75, 0.6, 0, 11.6, 0, 6);
      for (const s of [-1, 1]) w.box(GEAR.gold, 0.35, 1.9, 0.35, s * 1.35, 12.7, 0);
      w.glowBall(trim, 1.4, 0, 13.1, 0);
      return {};
    case "driftwood_staff":
      shaft(GEAR.wood, 16, 2.8);
      w.box(GEAR.wood, 0.7, 3.4, 0.7, -0.9, 12, 0, [0, 0, 0.35]);
      w.box(GEAR.wood, 0.7, 4, 0.7, 1, 12.3, 0, [0, 0, -0.4]);
      w.glowBall(trim, 0.8, 0, 12.6, 0);
      w.box("#a6d06a", 1.5, 0.4, 0.9, 2.2, 14.3, 0);
      w.box("#a6d06a", 1.1, 0.4, 0.8, -1.9, 13.6, 0.2);
      return {};
    case "undertow_staff":
      shaft(GEAR.dark, 16, 2.8);
      w.ring(GEAR.dark, 1.5, 0.42, 0, 12.4, 0);
      w.glowBall(trim, 0.65, 0, 12.4, 0);
      return {};
    case "mace":
      shaft(GEAR.wood, 8, 2.5);
      w.cyl(trim, 0.62, 0.62, 0.7, 0, 5.4, 0, 6);
      w.ball(GEAR.iron, 1.9, 0, 7.5, 0);
      w.box(GEAR.steel, 0.5, 2.6, 4.3, 0, 7.5, 0);
      w.box(GEAR.steel, 4.3, 2.6, 0.5, 0, 7.5, 0);
      return { tilt: 0.4 };
    case "ships_anchor":
      // An anchor upside down: the shank, a stock across it, and the crown with its arms hanging to the flukes.
      shaft(GEAR.iron, 13, 3);
      w.box(GEAR.wood, 0.6, 0.6, 4.6, 0, 1.4, 0);
      w.box(trim, 0.9, 0.5, 0.9, 0, 0.4, 0);
      w.box(GEAR.iron, 6.4, 0.9, 0.9, 0, 10.6, 0);
      for (const s of [-1, 1]) w.box(GEAR.steel, 2.4, 1.3, 0.7, s * 3.6, 9.8, 0, [0, 0, -s * 0.6]);
      return { tilt: 0.2 };
    case "foghorn_axe":
      axe(trim);
      return { tilt: 0.25 };
    case "sickle":
      shaft(GEAR.wood, 4.4, 1);
      w.box(trim, 0.9, 0.9, 0.9, 0, -1.4, 0);
      w.box(GEAR.steel, 0.4, 2.8, 0.8, 0, 4.4, 0);
      w.box(GEAR.steel, 0.4, 0.8, 3.2, 0, 5.9, 1.3);
      w.box(GEAR.shine, 0.4, 1.7, 0.8, 0, 5, 2.9);
      return { tilt: 0.4 };
    case "gutting_knives": {
      // One in each fist (the second unless a shield is there), both tipped forward the same and angled out
      // from the body, up and away from the hands.
      dagger(outward(w, 1));
      if (!shield) {
        dagger(outward(b.heldL, -1));
        carryLeft(b, 0.7);
      }
      return { tilt: 0.7 };
    }
    case "shortbow":
    case "bow": {
      // Held beside the fist, the belly forward and the string toward the arm.
      for (let i = -2; i <= 2; i++) w.box(GEAR.wood, 0.6, 2.6, 0.6, -1.4, i * 2.2, 0.3 - Math.abs(i) * 0.85, [i * 0.3, 0, 0]);
      w.box(id === "bow" ? look.accent : GEAR.paper, 0.2, 9.4, 0.2, -1.4, 0, -1.5);
      w.box(id === "bow" ? GEAR.leather : trim, 0.9, 1.6, 0.9, -1.4, 0, 0.3);
      return {};
    }
    case "logbook":
      w.box(trim, 1.3, 4.2, 3.2, 0, -0.4, 0.4);
      w.box(GEAR.paper, 0.9, 3.8, 3.3, 0, -0.4, 0.5);
      w.box(GEAR.dark, 1.35, 4.2, 0.5, 0, -0.4, -1.1);
      w.box(GEAR.gold, 1.4, 0.6, 0.5, 0, -0.4, 2);
      b.emits(trim, [0, 2, 0.4]);
      return {};
    case "grimoire": {
      // Held open in front, the pages alight.
      const cover = look.weapon === "grimoire" && trim === look.accent ? "#3a2a4a" : GEAR.dark;
      const page = trim === look.accent ? look.accent : "#6dff9e";
      for (const s of [-1, 1]) {
        w.box(cover, 2.6, 0.5, 3.4, s * 1.3, 0.9, 0.6, [0, 0, s * 0.3]);
        w.glowBox(page, 2.2, 0.3, 3, s * 1.25, 1.3, 0.6, [0, 0, s * 0.3]);
      }
      w.box(trim, 0.6, 0.6, 3.5, 0, 0.6, 0.6);
      // The pages give off motes of their own light (see makeMotes).
      b.emits(page, [0, 1.6, 0.6]);
      return { arm: -0.9 };
    }
    case "lute":
      if (lowPoly) {
        // Played across the body: its belly in front of the waist by the strumming hand, the neck reaching up
        // and across to the other hand, raised to hold it near the head. Laid from where that hand is, so it
        // grips the neck however broad the shoulders.
        const grip = handAt(1, LUTE_ARMS.left, 0.1);
        const belly = new THREE.Vector3(-1.4, 2, 2.25 * m.girth + 1.35);
        const along = grip.clone().sub(belly).normalize();
        belly.copy(grip).addScaledVector(along, -6.8);
        const lute = new Part(b.torso.joint);
        layAlong(lute.joint, belly, along);
        drawLute(lute, trim);
        // And the same lute slung across the back, for while they walk: its belly behind the right hip, the
        // neck up past the left shoulder, clear of the head (turned about, so it faces out behind).
        const back = new Part(b.torso.joint, -1, 2, -(1.9 * m.girth + 1.25));
        back.joint.rotation.set(0, Math.PI, 0.75);
        drawLute(back, trim);
        return sling(b, lute, back, LUTE_ARMS, "lute", 6.8, trim);
      }
      w.ball(GEAR.leather, 2.3, 0, -2.2, 1.1, 1, [1, 1.25, 0.55]);
      w.cyl(GEAR.dark, 0.7, 0.7, 0.2, 0, -2, 2.4, 8, [HALF_PI, 0, 0]);
      w.box(GEAR.wood, 0.7, 5.4, 0.6, 0, 2.6, 1.1);
      w.box(trim, 1.2, 1.3, 0.8, 0, 5.6, 1.1);
      w.box(GEAR.paper, 0.3, 6.4, 0.1, 0, 1.6, 1.5);
      return {};
    case "bosuns_pipe":
      if (lowPoly) {
        // Held across the chest in both hands, the lower end in the right, the upper in the left.
        const low = handAt(-1, FLUTE_ARMS.right, -0.1);
        const high = handAt(1, FLUTE_ARMS.left, 0.1);
        const span = high.clone().sub(low);
        const flute = new Part(b.torso.joint);
        layAlong(flute.joint, low, span);
        drawFlute(flute, trim, span.length());
        // Slung across the back while they walk, the mouthpiece up past the left shoulder.
        const back = new Part(b.torso.joint, -0.6, 2.6, -(1.9 * m.girth + 0.55));
        back.joint.rotation.set(0, Math.PI, 0.85);
        drawFlute(back, trim, 8.5);
        return sling(b, flute, back, FLUTE_ARMS, "bosuns_pipe", span.length(), trim);
      }
      w.cyl(GEAR.paper, 0.38, 0.38, 8, 0, 2.6, 0, 6);
      for (const y of [1.5, 3, 4.5]) w.box(GEAR.dark, 0.3, 0.4, 0.3, 0, y, 0.3);
      w.cyl(trim, 0.5, 0.5, 0.8, 0, 6.8, 0, 6);
      return { tilt: 0.6 };
    case "squeeze_box":
      if (lowPoly) {
        // Held before the chest by an end board in each hand, the bellows between.
        const right = handAt(-1, ACCORDION_ARMS.right, -0.1);
        const left = handAt(1, ACCORDION_ARMS.left, 0.1);
        const span = left.clone().sub(right);
        const box = new Part(b.torso.joint);
        layAlong(box.joint, right, span);
        drawAccordion(box, trim, span.length());
        // Slung across the back while they walk, lying along the shoulders.
        const back = new Part(b.torso.joint, -4, 2.6, -(1.9 * m.girth + 1.4));
        back.joint.rotation.set(0, Math.PI, HALF_PI - 0.12);
        drawAccordion(back, trim, 8);
        return sling(b, box, back, ACCORDION_ARMS, "squeeze_box", span.length(), trim);
      }
      w.box("#b8333a", 2.4, 2.6, 1.6, 0, 1.4, 0.6);
      w.box(GEAR.paper, 2, 2.2, 1.4, 0, 3.6, 0.6);
      w.box("#b8333a", 2.4, 2.6, 1.6, 0, 5.8, 0.6);
      w.box(trim, 0.4, 7, 0.5, 1.3, 3.6, 0);
      return { arm: -0.9 };
    case "orb":
      shaft(GEAR.wood, 6, 0.6);
      w.cyl(GEAR.gold, 1, 0.5, 0.9, 0, 4, 0, 6);
      w.glowBall(trim, 1.7, 0, 6, 0);
      w.glowBox("#ffffff", 0.5, 0.5, 0.5, -0.6, 6.7, 1.2);
      return { arm: -0.5 };
    case "scepter":
      w.cyl(GEAR.gold, 0.36, 0.36, 9, 0, 2, 0, 6);
      w.cyl(GEAR.gold, 0.9, 0.5, 0.8, 0, 6.6, 0, 6);
      w.ball(trim, 1.25, 0, 7.9, 0);
      for (const s of [-1, 1]) w.cone(GEAR.gold, 0.4, 1.3, s * 1.3, 7.6, 0);
      return { tilt: 0.3 };
    case "club":
      if (lowPoly) {
        // A knobbly cudgel, thin at the grip and swelling to a rounded head, with knots in it.
        w.loft(GEAR.wood, [[-1.2, 0.45, 0.45], [1.5, 0.5, 0.5], [3.6, 0.78, 0.75], [5.4, 1.05, 1], [6.2, 1.12, 1.08], [6.45, 0.6, 0.6]], 8);
        for (const [r, x, y, z] of [[0.42, 0.85, 5, 0.35], [0.38, -0.8, 3.9, -0.4], [0.35, 0.2, 5.75, -0.95]]) w.ball(tone(GEAR.wood, -0.12), r, x, y, z, 0);
        return { tilt: 0.5 };
      }
      w.cyl(GEAR.wood, 1, 0.45, 7.6, 0, 2.6, 0, 6);
      w.box(tone(GEAR.wood, -0.1), 0.6, 0.6, 0.6, 0.8, 5.2, 0.3);
      w.box(tone(GEAR.wood, -0.1), 0.6, 0.6, 0.6, -0.7, 4, -0.4);
      return { tilt: 0.5 };
    case "rod": {
      // A fishing rod held out over the water: cork grip and reel, a long tapering blank, the line hanging
      // from its tip with a float on the end.
      w.cyl("#b8875a", 0.5, 0.5, 2.4, 0, 0.6, 0, 6);
      w.cyl(GEAR.iron, 0.8, 0.8, 0.5, 0.7, 1.4, 0, 8, [0, 0, HALF_PI]);
      w.cyl(rodInHand === "gilded" ? GEAR.gold : "#3a2a1c", 0.18, 0.38, 15, 0, 9.3, 0, 5);
      // The line: from the tip of the blank (y 16.8) down to the float, so the two meet at both ends.
      {
        const tip = new THREE.Vector3(0, 16.8, 0);
        const float = new THREE.Vector3(0, 11.4, 4.3);
        const mid = tip.clone().add(float).multiplyScalar(0.5);
        const run = float.clone().sub(tip);
        w.box("#e8eef2", 0.12, run.length(), 0.12, mid.x, mid.y, mid.z, [Math.atan2(-run.z, -run.y), 0, 0]);
        w.ball("#d8352a", 0.5, float.x, float.y, float.z);
      }
      return { arm: -0.85, tilt: 0.75 };
    }
    case "lantern":
      w.ring(GEAR.iron, 0.6, 0.18, 0, -0.9, 0.9, [0, HALF_PI, 0]);
      lantern(-3.4, 0.9);
      return { arm: -0.7 };
    case "scroll": {
      // Rolled plans under the other arm, tied with blue.
      const p = b.heldL;
      p.cyl(GEAR.paper, 0.8, 0.8, 6, -0.3, 1.2, 0.6, 8, [HALF_PI, 0, 0]);
      p.cyl("#3f6fa8", 0.88, 0.88, 1, -0.3, 1.2, 0.6, 8, [HALF_PI, 0, 0]);
      for (const s of [-1, 1]) {
        if (lowPoly) p.ball("#c9b58a", 0.55, -0.3, 1.2, 0.6 + s * 3.2, 1);
        else p.cyl("#c9b58a", 0.5, 0.5, 0.3, -0.3, 1.2, 0.6 + s * 3, 8, [HALF_PI, 0, 0]);
      }
      return {};
    }
    case "pack": {
      // A big pack on the back, with a rolled blanket on top.
      const t = b.torso;
      if (lowPoly) {
        // A rounded leather sack on the back, a flap over its top, a bedroll strapped on above, straps over the
        // shoulders and down the chest.
        const strap = "#5f3f24";
        t.loft("#7a5230", [[0.7, 2.3, 1.05], [2.2, 2.75, 1.35], [4.4, 2.7, 1.35], [5.9, 2.05, 1.05], [6.25, 1, 0.6]], 10, 0, 0, -3.25);
        const flapPts: Pt[] = [];
        for (const [y, rx, rz] of [[6.15, 1.65, 1], [5.6, 2.35, 1.3], [4.2, 2.8, 1.45]]) {
          for (let deg = 110; deg <= 250; deg += 28) {
            const a = (deg / 180) * Math.PI;
            flapPts.push([Math.sin(a) * rx, y, Math.cos(a) * rz - 3.25]);
          }
        }
        t.shape(strap, flapPts);
        t.ball(GEAR.gold, 0.4, 0, 4.15, -4.78, 0);
        t.cyl(look.accent, 1.05, 1.05, 5.6, 0, 6.95, -3, 10, [0, 0, HALF_PI]);
        for (const x of [-1.6, 1.6]) t.cyl(strap, 1.13, 1.13, 0.35, x, 6.95, -3, 10, [0, 0, HALF_PI]);
        for (const s of [-1, 1]) {
          t.shape(strap, [[s * 1.8, 6, -1.7], [s * 2.4, 6, -1.7], [s * 1.85, 6.68, 0], [s * 2.45, 6.58, 0], [s * 1.8, 6, 1.6], [s * 2.4, 6, 1.6], [s * 1.85, 6.86, 0], [s * 2.45, 6.76, 0]]);
          t.shape(strap, [[s * 1.75, 5.75, 1.82], [s * 2.35, 5.75, 1.72], [s * 1.75, 3, 2.18], [s * 2.35, 3, 2.08], [s * 1.75, 5.75, 2.02], [s * 2.35, 5.75, 1.92], [s * 1.75, 3, 2.38], [s * 2.35, 3, 2.28]]);
        }
        return {};
      }
      t.box("#7a5230", 5.4, 5.6, 2.6, 0, 3.2, -3.2);
      t.box("#5f3f24", 5.5, 2, 2.7, 0, 5, -3.2);
      t.cyl(look.accent, 1.1, 1.1, 5.8, 0, 6.8, -3.1, 8, [0, 0, HALF_PI]);
      t.box(GEAR.gold, 0.8, 0.8, 0.3, 0, 3.8, -4.6);
      for (const s of [-1, 1]) t.box("#5f3f24", 0.6, 5.4, 0.3, s * 2.3, 3.3, 2);
      return {};
    }
    case "smith_hammer":
      // A forging hammer: a short ash handle and a heavy iron head across it, a flat face one side and a peen the other.
      shaft(GEAR.wood, 8.6, 2.6);
      w.cyl(GEAR.iron, 0.5, 0.5, 0.7, 0, 6.6, 0, 6);
      w.box(GEAR.iron, 1.5, 1.6, 2.4, 0, 7.6, 0.5);
      w.box(GEAR.steel, 1.6, 1.7, 0.4, 0, 7.6, 1.8);
      w.box(GEAR.iron, 0.6, 1.0, 1.2, 0, 7.6, -1.3);
      return { tilt: 0.5 };
    case "cleaver":
      // The cook's cleaver: a short dark handle with brass rivets and a broad, heavy blade standing off it on the side
      // the forging hammer's face is, so the same blow that lands a hammer flat lands this edge down. The edge is
      // ground bright; a hole at the corner to hang it by.
      shaft("#4a321c", 4.0, 0.6);
      for (const y of [-0.5, 0.9]) w.ball(GEAR.gold, 0.22, 0.46, y, 0, 0);
      w.box(GEAR.iron, 0.34, 5.2, 3.1, 0, 5.3, 0.5);
      w.box(GEAR.steel, 0.36, 5.2, 0.5, 0, 5.3, 1.82);
      w.box("#2a2623", 0.38, 0.5, 0.5, 0, 7.3, -0.5);
      return { tilt: 0.5 };
    case "dop":
      // The chartmaker's dop: a short turned stick with a brass ferrule, a lump of dark wax on its end and the stone
      // being cut set in the wax. It is what she holds the stone to the wheel with.
      w.cyl("#8a6a44", 0.34, 0.42, 4.6, 0, 1.9, 0, 6);
      w.cyl(GEAR.gold, 0.46, 0.46, 0.5, 0, 4.2, 0, 6);
      w.ball("#3a2a22", 0.6, 0, 4.9, 0, 0);
      w.glowBall(look.accent, 0.42, 0, 5.5, 0);
      return { tilt: 0.3 };
    case "magnifier":
      // The chartmaker's magnifying glass: a turned handle with a brass ferrule, and a broad brass ring at its end
      // with the glass in it, the ring's face across the handle's length so the glass lies flat over a chart held out.
      w.cyl("#5a3d22", 0.36, 0.44, 3.4, 0, 1.1, 0, 6);
      w.cyl(GEAR.gold, 0.5, 0.5, 0.5, 0, 3.0, 0, 6);
      w.ring(GEAR.gold, 1.5, 0.3, 0, 4.7, 0, [0, HALF_PI, 0]);
      w.cyl("#cfe8f2", 1.35, 1.35, 0.12, 0, 4.7, 0, 12, [0, 0, HALF_PI]);
      w.glowBall("#ffffff", 0.22, 0.12, 5.1, 0.5);
      return { tilt: 0.3 };
    case "paddle":
      // A brewer's paddle, taller than he is: a long shaft of pale, scrubbed ash, a dark band where it is gripped,
      // and a broad blade on the end, stained green where it goes into the brew. Pale so it shows against the
      // dark of the pot and his green coat.
      w.cyl("#efe2c4", 0.55, 0.55, 21, 0, 6, 0, 6);
      w.cyl("#5a3d22", 0.6, 0.6, 2.2, 0, 0.4, 0, 6);
      w.box("#f6ecd4", 0.6, 4.4, 2.4, 0, 16, 0);
      w.box("#9fe08a", 0.62, 1.4, 2.45, 0, 17.4, 0);
      return {};
    case "basket": {
      // A basket of greens on the other arm.
      const p = b.heldL;
      if (lowPoly) {
        // A woven bowl, banded, with a rim and a round handle, full of greens.
        const wicker = "#b98b5a";
        p.loft(wicker, [[-2.75, 1.45, 1.45], [-1.6, 1.95, 1.95], [-0.55, 2.1, 2.1]], 10, 0, 0, 0.8);
        for (const y of [-2.05, -1.3]) p.loft(tone(wicker, -0.12), [[y, 1.86, 1.86], [y + 0.25, 1.92, 1.92]], 10, 0, 0, 0.8);
        p.loft("#8a6a44", [[-0.72, 2.18, 2.18], [-0.32, 2.18, 2.18]], 10, 0, 0, 0.8);
        p.ring("#8a6a44", 1.7, 0.2, 0, -0.4, 0.8);
        for (const [x, z] of [[-0.8, 0.4], [0.7, 0.5], [0, 1.5]]) p.ball("#6fae4a", 0.9, x, -0.35, z, 1, [1, 0.75, 1]);
        return {};
      }
      p.cyl("#b98b5a", 2, 1.6, 2.2, 0, -1.6, 0.8, 8);
      p.cyl("#8a6a44", 2.05, 2.05, 0.5, 0, -1, 0.8, 8);
      p.ring("#8a6a44", 1.7, 0.2, 0, -0.4, 0.8);
      for (const [x, z] of [[-0.8, 0.4], [0.7, 0.5], [0, 1.5]]) p.ball("#6fae4a", 0.9, x, -0.4, z);
      return {};
    }
    case "axe_shield":
    case "sword_shield": {
      // A big axe (or, for a knight, a broadsword) in the right hand, a tower shield on the left arm.
      if (id === "sword_shield") {
        w.box(GEAR.wood, 0.8, 2, 0.8, 0, 0.1, 0);
        w.ball(look.accent, 0.7, 0, -1.1, 0);
        w.box(GEAR.iron, 1, 0.7, 4.6, 0, 1.4, 0);
        w.box(GEAR.steel, 0.5, 10.5, 1.5, 0, 7, 0);
        w.box(GEAR.shine, 0.54, 10, 0.4, 0, 7, 0.1);
        w.box(GEAR.steel, 0.5, 1.4, 0.9, 0, 12.7, 0);
      } else axe(look.accent);
      const s = b.shield();
      if (lowPoly) {
        // A tall shield, rounded at the shoulders and pointed at the foot: a steel rim, its face in the accent,
        // a steel band across it.
        const turn: Rot = [0, 0.35, 0];
        const outline: [number, number][] = [[-2.3, 3.9], [2.3, 3.9], [2.55, 3.1], [2.55, -3.4], [1.9, -4.1], [0, -4.45], [-1.9, -4.1], [-2.55, -3.4], [-2.55, 3.1]];
        const plate = (k: number, z0: number, z1: number): Pt[] => outline.flatMap(([x, y]): Pt[] => [[x * k, y * k, z0], [x * k, y * k, z1]]);
        s.shape("#6f7480", plate(1, -0.35, 0.15), 0.4, -2.6, 1.9, turn);
        s.shape(look.accent, plate(0.84, 0.12, 0.36), 0.4, -2.6, 1.9, turn);
        s.shape(GEAR.steel, [[-2.2, 0.55, 0.3], [2.2, 0.55, 0.3], [-2.2, 1.3, 0.3], [2.2, 1.3, 0.3], [-2.2, 0.55, 0.5], [2.2, 0.55, 0.5], [-2.2, 1.3, 0.5], [2.2, 1.3, 0.5]], 0.4, -2.6, 1.9, turn);
        // A look with spikes has them all round the rim, a serrated edge, standing out of the face's plane and outward.
        if (look.spikes) {
          const cos = Math.cos(0.35), sin = Math.sin(0.35);
          const at = (x: number, y: number, z: number): Pt => [0.4 + x * cos + z * sin, -2.6 + y, 1.9 - x * sin + z * cos];
          for (let i = 0; i < outline.length; i++) {
            const [x, y] = outline[i], [nx, ny] = outline[(i + 1) % outline.length];
            for (const t of [0.25, 0.75]) {
              const px = x + (nx - x) * t, py = y + (ny - y) * t;
              // Outward from the middle of the shield, a little forward.
              const out = new THREE.Vector2(px, py + 0.2).normalize();
              const base = at(px * 1.02, py * 1.02, 0.1);
              spike(s, look.spikes, base, [out.x * cos + 0.25 * sin, out.y, -out.x * sin + 0.25 * cos], 1.15, 0.28);
            }
          }
        }
        return { tilt: 0.25 };
      }
      s.box("#6f7480", 4.8, 8.4, 0.7, 0.4, -2.6, 1.9, [0, 0.35, 0]);
      s.box(look.accent, 3.2, 6.6, 0.3, 0.3, -2.6, 2.35, [0, 0.35, 0]);
      s.box(GEAR.steel, 3.4, 0.8, 0.35, 0.3, -2.4, 2.45, [0, 0.35, 0]);
      return { tilt: 0.25 };
    }
    // The signature weapons.
    case "chainshot_flail":
      shaft(GEAR.wood, 6.4, 1.6);
      w.cyl(trim, 0.62, 0.62, 0.7, 0, 4.4, 0, 6);
      // The Chainshot Flail: three chains from the head, a small cannon ball on each.
      for (const [y, z] of [[5.3, 0.5], [5.7, 1.3], [5.3, 2.1]]) w.box(GEAR.iron, 0.5, 0.5, 0.6, 0.6, y, z);
      for (const [y, z] of [[4.8, 0.5], [4.2, 1.2], [3.5, 1.8]]) w.box(GEAR.iron, 0.5, 0.5, 0.6, -0.6, y, z);
      w.ball(GEAR.iron, 0.95, 0.7, 4.6, 3.0, 1);
      w.ball(GEAR.iron, 0.95, -0.7, 2.6, 2.5, 1);
      w.ball(GEAR.iron, 0.95, 0, 3.3, 4.3, 1);
      return { tilt: 0.3 };
    case "barometer_rod":
      shaft(GEAR.wood, 15, 2.4);
      for (const y of [10.1, 13.7]) w.cyl(GEAR.gold, 0.95, 0.95, 0.5, 0, y, 0, 6);
      w.glowBox("#8fd3ff", 0.9, 3.1, 0.9, 0, 11.9, 0);
      for (const s of [-1, 1]) w.box(GEAR.gold, 0.25, 3.2, 0.25, s * 0.75, 11.9, 0);
      w.ball(trim, 0.75, 0, 14.6, 0);
      return {};
    case "gaff_hook": {
      const hook = (p: Part) => {
        p.cyl(GEAR.wood, 0.42, 0.42, 4.6, 0, 1.2, 0, 6);
        p.cyl(trim, 0.6, 0.6, 0.6, 0, 3.2, 0, 6);
        p.box(GEAR.steel, 0.4, 2.2, 0.6, 0, 4.5, 0);
        p.box(GEAR.steel, 0.4, 0.6, 2.2, 0, 5.6, 0.8);
        p.box(GEAR.shine, 0.4, 1.7, 0.6, 0, 4.9, 1.8);
      };
      hook(w);
      if (!shield) {
        hook(b.heldL);
        carryLeft(b, 0);
      }
      return { tilt: 0.5 };
    }
    case "coral_staff": {
      const coral = "#ff8f7a";
      shaft(GEAR.wood, 16, 2.8);
      w.box(coral, 0.8, 2.8, 0.8, -1, 12, 0, [0, 0, 0.4]);
      w.box(coral, 0.8, 3.4, 0.8, 1, 12.4, 0, [0, 0, -0.35]);
      w.box(tone(coral, 0.08), 0.6, 1.6, 0.6, 2, 14.2, 0, [0, 0, -0.9]);
      w.box(tone(coral, 0.08), 0.6, 1.4, 0.6, -2, 13.5, 0, [0, 0, 0.9]);
      w.glowBall(trim, 0.7, 0, 12.4, 0);
      return {};
    }
    case "ships_bell":
      w.box(GEAR.wood, 0.8, 1.8, 0.8, 0, -0.2, 0);
      w.cyl(GEAR.gold, 0.7, 2.1, 2.6, 0, -2.6, 0.2, 8);
      w.cyl("#b88a1e", 2.3, 2.3, 0.4, 0, -3.9, 0.2, 8);
      w.ball(trim, 0.55, 0, -4.4, 0.2);
      return { arm: -0.7 };
    case "astrolabe":
      w.cyl(GEAR.gold, 0.32, 0.32, 3, 0, 1, 0, 6);
      w.ring(GEAR.gold, 2, 0.3, 0, 4.8, 0);
      w.box(GEAR.gold, 3.6, 0.3, 0.3, 0, 4.8, 0);
      w.box(GEAR.gold, 0.3, 3.6, 0.3, 0, 4.8, 0);
      w.box(GEAR.steel, 0.3, 4.2, 0.36, 0, 4.8, 0.05, [0, 0, 0.7]);
      w.glowBall(trim, 0.6, 0, 4.8, 0.2);
      return { arm: -0.5 };
    case "boarding_pike":
      shaft(GEAR.wood, 15, 3.4);
      w.cyl(trim, 0.6, 0.6, 0.8, 0, 6, 0, 6);
      w.cyl(GEAR.iron, 0.55, 0.55, 1.2, 0, 10.8, 0, 6);
      w.box(GEAR.iron, 3.4, 0.5, 0.5, 0, 11.6, 0);
      w.cone(GEAR.steel, 0.95, 4.8, 0, 14, 0, 4);
      return { tilt: 0.15 };
    case "bilge_chalice": {
      w.cyl(GEAR.gold, 0.36, 0.36, 2.4, 0, 1.2, 0, 6);
      w.cyl(GEAR.gold, 1.7, 0.8, 2.2, 0, 3.4, 0, 8);
      w.cyl(trim, 1.78, 1.78, 0.4, 0, 4.2, 0, 8);
      w.glowBox("#6dff9e", 2.2, 0.2, 2.2, 0, 4.55, 0);
      // What it brims with bubbles up off it (see makeMotes).
      b.emits("#6dff9e", [0, 4.8, 0]);
      return { arm: -0.9 };
    }
  }
  return {};
}

/** A shield on the left forearm, held across the front. */
/** A lit torch in the fist: a stick, pitch-soaked rag bound round its head, and a live flame on it (torchFlame.ts). */
function drawTorch(fist: Part) {
  fist.cyl("#6b4a2b", 0.4, 0.48, 9.5, 0, 2.4, 0, 6);
  fist.cyl("#2a1d14", 0.82, 0.82, 0.45, 0, 6.6, 0, 7);
  fist.cyl("#3a2a1e", 1.05, 0.72, 2.4, 0, 7.9, 0, 7);
  // A torch's fire, not a candle's: broad at the rag and licking well up past the head.
  const flame = torchFlame(2.5);
  flame.position.set(0, 8.6, 0);
  fist.joint.add(flame);
}

function drawShield(arm: Part, ref: string, icon: string, trim: string) {
  // Low-poly, it is its icon's model.
  if (lowPoly && HOLD[icon] && gear(arm, icon, trim, HOLD[icon])) return;
  const turn = ON_ARM;
  if (ref === "buckler" || icon === "round-shield") {
    // A barrel lid: planks, an iron hoop and a boss.
    arm.cyl("#9a7448", 2.7, 2.7, 0.6, 0.5, -3.4, 1.9, 10, [HALF_PI, 0, 0.35]);
    arm.ring(GEAR.iron, 2.7, 0.36, 0.5, -3.4, 1.9, turn);
    arm.box("#6f5030", 0.3, 5, 0.2, 0.6, -3.4, 2.25, turn);
    arm.ball(trim, 0.85, 0.65, -3.4, 2.4);
    return;
  }
  // A tall shield, pointed at the foot.
  arm.box(GEAR.iron, 4.6, 5.2, 0.6, 0.5, -2.6, 1.9, turn);
  arm.box(GEAR.iron, 3.4, 1.2, 0.6, 0.5, -5.8, 1.9, turn);
  arm.box(GEAR.iron, 1.8, 1, 0.6, 0.5, -6.9, 1.9, turn);
  arm.box(GEAR.steel, 4.8, 0.8, 0.7, 0.5, -0.3, 1.9, turn);
  arm.box(trim, 3.2, 3.6, 0.3, 0.62, -2.7, 2.25, turn);
  arm.box(GEAR.gold, 1, 1, 0.3, 0.7, -2.5, 2.45, turn);
}

/**
 * A person: a class in its own clothes, a townsperson, or an enemy. With an
 * `outfit`, a hero wearing what they have equipped: helmet or hood on the
 * head (the class's own hat shows until one is worn), armor on the chest,
 * arms and legs, boots, a ring and an amulet, the weapon in the right hand
 * and a shield on the left arm.
 */
function person(top: THREE.Group, look: Look, outfit: Outfit | undefined, asleep: boolean): Rig {
  const parts: Part[] = [];
  const b = biped(top, parts);
  const trim = (slot: Slot) => RARITY_COLOR[outfit![slot]!.rarity];
  const { torso, head, armL, armR } = b;
  // Starting clothes are items like any other (garb, gear.ts): worn, they are the class's own look; taken off
  // a hero who chose how they look, what is under them shows. Anything else in a slot is armor.
  const garb = (slot: Slot) => !!outfit?.[slot]?.ref.startsWith(GARB_PREFIX);
  const bare = (slot: Slot) => !!chosen && !outfit?.[slot];
  const armor = (slot: Slot) => (garb(slot) ? undefined : outfit?.[slot]);

  // Legs and feet.
  const legs = armor("legs");
  const boots = armor("boots");
  const sides = [
    [b.legR, b.thighR, b.shinR, b.footR],
    [b.legL, b.thighL, b.shinL, b.footL],
  ] as const;
  // Under the hem of whatever is worn on the body.
  tier = TIER.legs;
  for (const [leg, thigh, shin, foot] of sides) {
    // A peg in place of this shin and foot (see LEGS): the thigh dressed as ever, and nothing worn below the knee.
    const peg = lowPoly && m.peg !== 0 && thigh === (m.peg < 0 ? b.thighR : b.thighL);
    if (peg) lowPegLeg(shin);
    const below = peg ? null : shin;
    if (lowPoly && !legs) {
      if (bare("legs")) {
        lowBareLeg(thigh, below, look.skin);
        if (chosen?.ink) {
          const right = thigh === b.thighR;
          inkPart(thigh, right ? "thighR" : "thighL", chosen.ink);
          if (below) inkPart(below, right ? "shinR" : "shinL", chosen.ink);
        }
      }
      else lowLeg(thigh, below, look.legs);
    }
    else if (lowPoly && legs) lowLegArmor(thigh, below, legs.ref, trim("legs"), thigh === b.thighR ? -1 : 1, look.skin);
    else if (legs && blockyLegs(leg, thigh, shin, legs.ref, trim("legs"), look.skin, thigh === b.thighR ? -1 : 1)) {
      // Drawn by its ref (see blockyLegs).
    } else if (legs?.ref === "trousers") {
      // Sailcloth: pale, loose, tied at the shin.
      const cloth = "#d8cfb4";
      leg.box(cloth, 3, 4.4, 3.1, 0, -2.2, 0);
      leg.box(tone(cloth, -0.1), 1, 1.2, 0.3, 0.4, -2.4, 1.6);
      leg.box(trim("legs"), 3.15, 0.6, 3.25, 0, -3.9, 0);
      leg.box(look.legs, 2.2, 0.8, 2.4, 0, -4.4, 0);
    } else if (legs) {
      // Greaves: plate over the thigh, the knee and the shin.
      leg.box(GEAR.iron, 2.6, 5, 2.8, 0, -2.5, 0);
      leg.box(GEAR.steel, 2.8, 1.3, 0.7, 0, -1.9, 1.3);
      leg.box(GEAR.steel, 2.2, 1.7, 0.5, 0, -3.6, 1.35);
      leg.box(trim("legs"), 2.8, 0.6, 3, 0, -0.5, 0);
    } else {
      leg.box(look.legs, 2.4, 5, 2.6, 0, -2.5, 0);
    }
    if (peg) continue;
    if (lowPoly && !boots) {
      if (bare("boots")) lowBareFoot(foot, look.skin);
      else if (look.boots) lowBoots(foot, shin, "sea", look.boots, look.skin, legs?.ref ?? "");
      else lowShoe(foot, GEAR.dark);
    }
    else if (lowPoly && boots) lowBoots(foot, shin, boots.ref, trim("boots"), look.skin, legs?.ref ?? "");
    else if (boots && blockyBoots(leg, shin, boots.ref, trim("boots"), look.skin, legs?.ref ?? "")) {
      // Drawn by its ref (see blockyBoots).
    } else if (boots?.ref === "treads") {
      // Short and iron-shod.
      leg.box("#5a4632", 2.9, 1.8, 3.2, 0, -4, 0.1);
      leg.box("#5a4632", 2.9, 1.1, 1.3, 0, -4.35, 2);
      leg.box(GEAR.iron, 3.1, 0.7, 4.7, 0, -4.8, 0.6);
      leg.box(trim("boots"), 3, 0.5, 3.3, 0, -3.1, 0.1);
    } else if (boots) {
      // Tall sea boots, turned down at the top.
      leg.box(GEAR.leather, 2.9, 2.7, 3.2, 0, -3.6, 0.1);
      leg.box(GEAR.leather, 2.9, 1.2, 1.3, 0, -4.35, 2);
      leg.box(tone(GEAR.leather, 0.08), 3.2, 0.8, 3.5, 0, -2.2, 0.1);
      leg.box(trim("boots"), 3.25, 0.4, 3.55, 0, -2.8, 0.1);
      leg.box(GEAR.dark, 3, 0.4, 4.5, 0, -4.95, 0.6);
    } else {
      leg.box(GEAR.dark, 2.6, 1.2, 3.5, 0, -4.4, 0.4);
    }
  }

  tier = TIER.body;
  // The Kilt hangs from the hips over the tops of the legs, with its sporran on the front.
  if (legs?.ref === "kilt") {
    if (lowPoly) lowKilt(b, torso, trim("legs"));
    else blockyKilt(torso, trim("legs"));
  }

  // Chest, belt and coat-tails.
  const body = armor("body");
  const undressed = bare("body");
  const greatcoat = body?.ref === "greatcoat";
  const oilskin = "#b1933c";
  const ghostsail = body?.ref === "ghostsail";
  // A coat to below the knee, its skirts hung from the hips (see the skirts below).
  const longTop = body ? LONG_TOPS[body.ref] : undefined;
  const longCoat = !!longTop;
  const cloth = greatcoat ? oilskin : body ? (TOP_CLOTH[body.ref] ?? GEAR.iron) : look.body;
  let front = 1.95;
  if (!lowPoly) torso.box(look.skin, 2.6, 0.8, 2.6, 0, 6.1, 0);
  // The torso is as stout as chosen (box armor is as broad as the shoulders it sits on).
  torso.skin.scale.set(lowPoly ? m.girth : m.shoulders, 1, m.girth);
  if (lowPoly && !greatcoat && !body) {
    if (undressed) lowUndershirt(torso, look.skin, m.shoulders / m.girth);
    else lowTorso(torso, look, m.shoulders / m.girth);
  } else if (lowPoly && greatcoat) {
    front = lowGreatcoat(torso, look.skin, oilskin, m.shoulders / m.girth, trim("body"));
  } else if (lowPoly && body?.ref === "diving_plate") {
    front = lowDiverPlate(torso, look.skin, m.shoulders / m.girth, trim("body"));
  } else if (lowPoly && body && body.ref in TOP_CLOTH) {
    front = lowTop(torso, body.ref, look.skin, m.shoulders / m.girth, trim("body")) ?? front;
  } else if (lowPoly && body) {
    front = lowHauberk(torso, look.skin, m.shoulders / m.girth, trim("body"));
  } else if (greatcoat) {
    torso.box(oilskin, 7.2, 6, 4, 0, 3, 0);
    torso.box(tone(oilskin, -0.1), 7.5, 1.2, 4.5, 0, 5.6, -0.2);
    for (const s of [-1, 1]) torso.box(tone(oilskin, 0.08), 1.3, 3.2, 0.3, s * 1.3, 3.9, 2.1);
    for (const y of [1.9, 3.1, 4.3]) torso.box(GEAR.gold, 0.6, 0.6, 0.3, 0, y, 2.15);
    torso.box(GEAR.dark, 7.4, 0.9, 4.2, 0, 1, 0);
    torso.box(trim("body"), 1.2, 1.1, 0.4, 0, 1, 2.2);
    front = 2.2;
  } else if (body && body.ref in TOP_CLOTH) {
    front = blockyTop(torso, body.ref, trim("body")) ?? front;
  } else if (body) {
    // A hauberk: mail, with a breastplate over it and a gold belt.
    torso.box(GEAR.iron, 7, 6, 3.8, 0, 3, 0);
    torso.box(GEAR.steel, 5.6, 3.4, 0.6, 0, 4, 1.9);
    torso.box(GEAR.steel, 5.6, 3.4, 0.5, 0, 4, -1.9);
    torso.box(trim("body"), 1.4, 1.4, 0.5, 0, 4.2, 2.3);
    torso.box(tone(GEAR.iron, -0.1), 7.3, 1.4, 4.1, 0, 0.1, 0);
    torso.box(GEAR.gold, 7.4, 0.9, 4.2, 0, 1.3, 0);
    front = 2.3;
  } else {
    torso.box(look.body, 7, 6, 3.8, 0, 3, 0);
    torso.box(tone(look.body, 0.07), 1, 3.6, 0.2, 0, 3.9, 1.95);
    torso.box(tone(look.body, -0.07), 7.2, 1, 4, 0, 0.3, 0);
    torso.box(look.accent, 7.3, 1, 4.1, 0, 1.3, 0);
    torso.box(GEAR.gold, 1.2, 1, 0.3, 0, 1.3, 2.15);
  }
  if (longCoat || (look.coat && !body && !undressed)) {
    // A long coat, open at the front, down over the legs (the Ghostsail Cloak's edged in shade, ragged at the hem).
    const edgeColor = longTop ? (longTop.edge === "trim" ? trim("body") : longTop.edge) : look.coatTrim ?? look.accent;
    const open = longTop?.open ?? 0.42;
    if (lowPoly) {
      // Each side's skirt hangs from the hip on a joint of its own and turns with the leg on that side (see
      // skirts), so the legs stride under the coat instead of through it: hinged level with the hip joints, so
      // skirt and leg turn about the same line, and standing a little off the leg. It is the torso's girth, as the
      // torso's own cloth is.
      for (const s of [-1, 1]) {
        const skirt = new Part(torso.joint, 0, SKIRT_PIVOT, 0);
        skirt.skin.position.y = -SKIRT_PIVOT;
        skirt.skin.scale.set(m.girth, 1, m.girth);
        const coatCloth = longCoat ? cloth : look.coatColor ?? cloth;
        const thigh = (s > 0 ? b.thighL : b.thighR).joint;
        // Folded at the knee: the upper skirt turns with the thigh, and below the knee a second piece, hinged
        // there, bends with the shin, so the hem follows the lower leg as it kicks back.
        // The two overlap round the knee, the lower just inside the upper, so a bend slides one under the other
        // instead of opening a gap between them.
        const knee = KNEE * m.legs;
        coatPanel(skirt, coatCloth, s, open, Math.PI + 0.05, SKIRT_EASE, [1.4, knee - FOLD_OVERLAP]);
        coatPanel(skirt, edgeColor, s, open - 0.04, open + 0.1, SKIRT_EASE + 0.06, [1.4, knee - FOLD_OVERLAP]);
        // A flap pocket on each skirt, at the hip (the greatcoat's).
        if (longTop?.pocket) coatPanel(skirt, tone(coatCloth, -0.1), s, 0.8, 1.3, SKIRT_EASE + 0.1, [0, -0.5]);
        const fold = new Part(skirt.joint, 0, knee - SKIRT_PIVOT, 0);
        fold.skin.position.y = -knee;
        fold.skin.scale.set(m.girth, 1, m.girth);
        coatPanel(fold, coatCloth, s, open, Math.PI + 0.05, SKIRT_EASE - 0.14, [knee + FOLD_OVERLAP, coatHem()]);
        coatPanel(fold, edgeColor, s, open - 0.04, open + 0.1, SKIRT_EASE - 0.08, [knee + FOLD_OVERLAP, coatHem()]);
        if (ghostsail) tatters(fold, coatCloth, s, open, Math.PI + 0.05, SKIRT_EASE - 0.14, 9);
        extraParts.push(skirt, fold);
        skirts.push({ joint: skirt.joint, thigh, fold: fold.joint, shin: (s > 0 ? b.shinL : b.shinR).joint });
      }
    } else {
      for (const s of [-1, 1]) {
        torso.box(longCoat ? cloth : look.coatColor ?? cloth, 2.7, 4.6, 4.3, s * 2.4, -2, 0);
        torso.box(edgeColor, 0.5, 4.6, 0.4, s * 1.25, -2, 2.05);
        // Tatters below the hem.
        if (ghostsail) for (const [x, z, h] of [[1.6, 1.6, 1.2], [3.2, 1.2, 0.8], [3.6, -0.6, 1.3], [2.4, -1.9, 1]] as const) torso.box(GHOST_SHADE, 0.7, h, 0.4, s * x, -4.3 - h / 2, z);
      }
      torso.box(longCoat ? cloth : look.coatColor ?? cloth, 7.3, 4.6, 1, 0, -2, -1.7);
    }
  }
  // The Stoker's Apron's skirt, hung from the hips so the legs stride under it.
  if (lowPoly && body?.ref === "stoker_apron") hipSkirts(b, lowApronSkirt);
  if (look.apron && !body && !undressed) {
    // An apron over the clothes: a bib on the chest with a strap over each shoulder, a darker tape round the
    // waist, and a skirt hanging a little clear of the thighs to the knees, a pocket on it.
    const apron = look.apron;
    torso.box(apron, 4.2, 3.4, 0.4, 0, 3.7, 2.08);
    for (const s of [-1, 1]) torso.box(tone(apron, -0.1), 0.5, 1.8, 0.3, s * 1.55, 5.75, 1.72, [-0.6, 0, -s * 0.12]);
    torso.box(tone(apron, -0.14), 5.8, 0.6, 0.45, 0, 1.75, 2.14);
    torso.box(apron, 5.6, 5.2, 0.4, 0, -0.9, 2.45, [-0.07, 0, 0]);
    torso.box(tone(apron, -0.08), 2.4, 1.4, 0.3, 0, -0.5, 2.52, [-0.07, 0, 0]);
  }
  if (look.corselet && !body && !undressed) {
    // A diver's brass corselet: a plate over the shoulders and the top of the chest and back, up to a collar
    // the helmet seats on, with a ring of bolts round it.
    const c = look.corselet;
    if (lowPoly) {
      const rings = chestRings(m.shoulders / m.girth);
      torso.loft(c, [around(rings, 3.9, 0.12, 0.02), around(rings, 4.8, 0.28, 0.02), around(rings, 5.7, 0.3, 0), [6.45, 2.1, 1.85, 0], [6.9, 1.75, 1.6, 0]]);
      torso.loft(tone(c, -0.2), [around(rings, 3.75, 0.16, 0.02), around(rings, 4.05, 0.16, 0.02)]);
      const at = ringAt(rings, 4.85);
      for (let i = 0; i < 10; i++) {
        const a = ((i + 0.5) / 10) * Math.PI * 2;
        torso.ball(tone(c, 0.12), 0.24, Math.sin(a) * (at.rx + 0.38), 4.85, Math.cos(a) * (at.rz + 0.38) + at.dz, 0);
      }
    } else {
      torso.box(c, 7.8, 1.8, 4.6, 0, 5.3, 0);
      torso.box(tone(c, -0.2), 7.9, 0.4, 4.7, 0, 4.4, 0);
    }
  }
  if (lowPoly && !body && !undressed) {
    const rings = chestRings(m.shoulders / m.girth);
    if (look.coat) {
      // The coat's front edges, trimmed, carried up from the skirts over the chest to the collar: the same line as
      // the skirts' edge, so it reads as one coat from the hem to the neck.
      const trimEdge = look.coatTrim ?? look.accent;
      for (const s of [-1, 1]) {
        const line = [1.3, 2.4, 3.5, 4.5, 5.3, 5.95].map((y, i, ys): Pt => {
          const r = ringAt(rings, y);
          // It turns out a little toward the shoulder at the top, a lapel opening round the neck.
          const a = 0.47 + 0.25 * Math.max(0, (i - (ys.length - 3)) / 2);
          return [s * Math.sin(a) * (r.rx + 0.16), y, Math.cos(a) * (r.rz + 0.16) + r.dz];
        });
        for (let i = 0; i + 1 < line.length; i++) strut(torso, trimEdge, line[i], line[i + 1], 0.17);
      }
    }
    if (look.coat && look.coatColor) {
      // The coat over the chest, all round the back and up over the shoulders to a collar at the neck, open down
      // the front where the shirt shows.
      for (const s of [-1, 1]) {
        const pts: Pt[] = [];
        for (const y of [0.4, 2.4, 4.4, 5.3, 5.9, 6.3]) {
          const r = ringAt(rings, y);
          for (const deg of [s * 28, s * 60, s * 95, s * 130, s * 160, s * 180]) {
            const a = (deg / 180) * Math.PI;
            pts.push([Math.sin(a) * (r.rx + 0.14), y, Math.cos(a) * (r.rz + 0.14) + r.dz]);
          }
        }
        torso.shape(look.coatColor, pts);
      }
    }
    if (look.vines) {
      // Kelp growing up round the torso: three vines from the waist, each winding half round the body as it climbs
      // to the shoulders, a little wavy, thinning toward the top, with a frond off it here and there.
      const out = (a: number, y: number, by: number): Pt => {
        const r = ringAt(rings, y);
        return [Math.sin(a) * (r.rx + by), y, Math.cos(a) * (r.rz + by) + r.dz];
      };
      for (let v = 0; v < 3; v++) {
        const start = (v / 3) * Math.PI * 2 + 0.4;
        const pts: Pt[] = [];
        for (let i = 0; i <= 8; i++) {
          const t = i / 8;
          const y = 0.6 + t * 5.2;
          pts.push(out(start + t * Math.PI * (v % 2 ? -1 : 1) + 0.18 * Math.sin(t * 9 + v), y, 0.14));
        }
        for (let i = 0; i + 1 < pts.length; i++) strut(torso, i % 2 ? tone(look.vines, -0.08) : look.vines, pts[i], pts[i + 1], 0.26 - i * 0.014, 0.25 - i * 0.014);
        // Fronds: long, flat blades sprouting off the vine, lying along the body.
        for (const i of [2, 4, 6]) {
          const a = start + (i / 8) * Math.PI * (v % 2 ? -1 : 1) + (i % 4 ? 0.28 : -0.28);
          torso.ball(tone(look.vines, 0.12), 0.32, ...out(a, 0.6 + (i / 8) * 5.2 + 0.35, 0.2), 0, [0.7, 1.7, 0.35]);
        }
      }
    }
    if (look.stripes) {
      // Bands round the chest, like a lighthouse's.
      for (const [y0, y1] of [[1.9, 2.7], [3.5, 4.3]]) torso.loft(look.stripes, [around(rings, y0, 0.07), around(rings, y1, 0.08)]);
    }
    if (look.vest) {
      // A vest over the shirt, open down the front: the shirt shows in a strip between its fronts.
      torso.loft(look.vest, [around(rings, 0.7, 0.1), around(rings, 3.6, 0.12), around(rings, 5.45, 0.12), around(rings, 5.95, 0.08)]);
      const f = (y: number) => onChest(rings, 0, y, 0.16).at;
      torso.shape(look.body, [[-0.55, 5.6, f(5.6)[2] - 0.3], [0.55, 5.6, f(5.6)[2] - 0.3], [-0.45, 0.8, f(0.8)[2] - 0.2], [0.45, 0.8, f(0.8)[2] - 0.2], [-0.5, 5.6, f(5.6)[2]], [0.5, 5.6, f(5.6)[2]], [-0.4, 0.8, f(0.8)[2]], [0.4, 0.8, f(0.8)[2]]]);
      for (const y of [2.2, 3.3]) for (const s of [-1, 1]) torso.ball(GEAR.gold, 0.16, ...onChest(rings, s * 0.75, y, 0.18).at, 0);
    }
    if (look.straps) {
      // A strap from the right shoulder across the chest to the left hip, buckled; a belt with a pouch on each hip.
      const pts = [0, 0.25, 0.5, 0.75, 1].map((t) => onChest(rings, -2.2 + 4.2 * t, 5.2 - 4 * t, 0.16).at);
      for (let i = 0; i + 1 < pts.length; i++) strut(torso, look.straps, pts[i], pts[i + 1], 0.24);
      torso.box(GEAR.iron, 0.6, 0.6, 0.2, ...onChest(rings, -0.1, 3.2, 0.32).at);
      torso.loft(look.straps, [around(rings, 0.25, 0.14, 0.02), around(rings, 0.75, 0.14, 0.02)]);
      torso.box(GEAR.iron, 0.75, 0.6, 0.25, ...onChest(rings, 0, 0.5, 0.2).at);
      for (const s of [-1, 1]) {
        const p = onChest(rings, s * 0.85 * ringAt(rings, 0).rx, -0.1, 0.3);
        torso.box(tone(look.straps, -0.08), 1, 1.1, 0.6, ...p.at, [0, p.yaw, 0]);
      }
    }
    if (look.teeth) {
      // Teeth strung round the throat, pointing down, with a stone at the middle.
      for (let i = 0; i < 9; i++) {
        const x = -1.7 + (3.4 * i) / 8;
        const y = 5.55 - 0.35 * Math.cos((x / 1.7) * HALF_PI);
        // Over a hood's mantle, where there is one, and low enough to clear its tie.
        const p = onChest(rings, x, y - (look.hat === "hood" ? 0.9 : 0), look.hat === "hood" ? 1.05 : 0.12);
        torso.cone(GEAR.bone, 0.18, 0.7, p.at[0], p.at[1] - 0.35, p.at[2], 6, [Math.PI, p.yaw, 0]);
      }
      torso.glowBall(look.teeth, 0.3, ...onChest(rings, 0, look.hat === "hood" ? 4.2 : 5.1, look.hat === "hood" ? 1.15 : 0.22).at);
    }
  }
  if (look.mask && lowPoly && !body && !undressed) {
    // The scarf's end, hanging from the throat down the chest.
    const rings = chestRings(m.shoulders / m.girth);
    const p = onChest(rings, 0.4, 5.6, 0.12);
    const q = onChest(rings, 0.7, 3.4, 0.12);
    torso.shape(look.mask, [[p.at[0] - 0.7, 6.1, p.at[2]], [p.at[0] + 0.7, 6.1, p.at[2]], [q.at[0] - 0.45, 3.4, q.at[2]], [q.at[0] + 0.5, 3.1, q.at[2]], [p.at[0], 6, p.at[2] - 0.2], [q.at[0], 3.3, q.at[2] - 0.2]]);
  }
  if (look.sash && !body && !undressed) {
    // A sash wound tight round the waist over the belt, knotted on the left hip, its two ends hanging to the
    // thigh and swinging as the figure moves (see swingBraids).
    const sash = look.sash;
    if (lowPoly) {
      const rings = chestRings(m.shoulders / m.girth);
      torso.loft(sash, [around(rings, 0.45, 0.13, 0.02), around(rings, 1.15, 0.15, 0.03), around(rings, 1.95, 0.13, 0.05)]);
      // The fold where it is wound round a second time.
      torso.loft(tone(sash, -0.16), [around(rings, 1.08, 0.17, 0.03), around(rings, 1.24, 0.17, 0.03)]);
      const knot = onChest(rings, 0.78 * ringAt(rings, 1.1).rx, 1.1, 0.35);
      torso.ball(tone(sash, -0.06), 0.8, ...knot.at, 0, [1.1, 0.85, 0.7]);
      // The ends hang from under the knot, a little proud of the hip, turned to lie along it.
      for (const [n, len, lean] of [[0, 2.4, 0.1], [1, 1.8, -0.12]] as const) {
        const root = new Part(torso.joint, knot.at[0] * m.girth + (n ? -0.2 : 0.15), knot.at[1] - 0.3, knot.at[2] * m.girth + 0.15 + n * 0.15);
        root.skin.rotation.set(0, knot.yaw, lean);
        root.loft(sash, [[0.35, 0.55, 0.14, 0], [-len * 0.35, 0.68, 0.15, 0.14], [-len * 0.7, 0.74, 0.15, -0.06], [-len - 0.1, 0.78, 0.15, 0.1]], 6);
        const end = new Part(root.joint, Math.sin(lean) * len, -len, 0);
        end.skin.rotation.set(0, knot.yaw, -lean * 0.5);
        const tail = len * 0.85;
        end.loft(tone(sash, -0.05), [[0.15, 0.78, 0.15, 0.1], [-tail * 0.4, 0.84, 0.15, -0.14], [-tail * 0.8, 0.88, 0.14, 0.12], [-tail, 0.84, 0.13, 0]], 6);
        // A fringe of gold thread at the end.
        end.loft(GEAR.gold, [[-tail - 0.05, 0.85, 0.13], [-tail - 0.4, 0.78, 0.1]], 6);
        // The body it hangs over: a long coat's skirts (flaring over the hips and out to the shin), or the hips
        // and tops of the thighs; a little thicker than the cloth so the sash lies on it.
        const hip = m.hips;
        const g = m.girth;
        const section = (y: number): [number, number, number] => {
          if (look.coat) {
            const t = Math.min(1, Math.max(0, (1.4 - y) / 6));
            return [(2.85 * (1 + hip) * 0.5 + (Math.max(3.5 * hip, thighReach(0.2) + 0.25) - 2.85 * (1 + hip) * 0.5) * t) * g + 0.25, (2 + 0.7 * t) * g + 0.25, 0.05 * (1 - t) - 0.2 * t];
          }
          return [Math.max(2.85 * hip, thighReach(y)) * g + 0.2, (1.95 + (hip - 1) * 0.6) * g + 0.2, 0];
        };
        hang(root, end, 1.5 + n * 2, 0, b.thighL.joint, { at: [root.joint.position.x, root.joint.position.y, root.joint.position.z], lengths: [len, tail], section });
      }
    } else {
      torso.box(sash, 7.4, 1.5, 4.15, 0, 1.1, 0);
      torso.ball(tone(sash, -0.1), 0.85, 3.2, 1, 1.4, 1, [1, 1, 0.8]);
      for (const [k, x] of [[0, 3.4], [1, 3.9]] as const) {
        for (let i = 0; i < 3 - k; i++) torso.box(i % 2 ? tone(sash, -0.07) : sash, 1.1, 1.4, 0.35, x + Math.sin(i + k) * 0.3, 0.1 - i * 1.2, 1.4 + k * 0.3);
      }
    }
  }
  const amulet = outfit?.amulet;
  // Low-poly, it lies over whatever is worn (a hauberk's plates, a greatcoat's buttons, a tunic's placket), and
  // is drawn once the head is, in case a long beard is in its way.
  const amuletOver = longCoat ? 0.45 : body ? (TOP_OVER[body.ref] ?? 0.36) : undressed ? 0.04 : 0.14;
  if (amulet && !lowPoly) {
    torso.box(GEAR.gold, 3.4, 0.4, 0.3, 0, 5.3, front + 0.1);
    if (amulet.ref === "lighthouse_key") {
      // A key on its cord.
      torso.box(GEAR.gold, 0.5, 1.9, 0.3, 0, 4.2, front + 0.15);
      torso.box(GEAR.gold, 1, 0.4, 0.3, 0.4, 3.5, front + 0.15);
      torso.box(trim("amulet"), 1.1, 0.9, 0.35, 0, 5, front + 0.2);
    } else if (amulet.ref === "badge") {
      // A badge pinned over the heart.
      torso.box(trim("amulet"), 1.5, 1.5, 0.35, 1.8, 4.3, front + 0.15, [0, 0, Math.PI / 4]);
      torso.box(GEAR.gold, 0.7, 0.7, 0.4, 1.8, 4.3, front + 0.25);
    } else {
      torso.box(trim("amulet"), 1.1, 1.1, 0.4, 0, 4.5, front + 0.2);
    }
  }

  // Arms and hands.
  // A hero with ink on either arm wears the tunic with both sleeves rolled up.
  const inkedArms = !!chosen?.ink && (["armR.f", "armR.b", "armL.f", "armL.b"] as const).some((side) => !!chosen?.ink?.[side]);
  const helmet = armor("helmet");
  // A hood, worn or the class's own: its mantle covers the shoulders (see lowMantle).
  // A lantern helm on the head (the Lantern Helm on anyone, or any starter hat on a Paladin: wearsLanternHelm, the
  // same rule that lights the dark round them) is drawn as one, and is no hood.
  const lantern = !!outfit?.helmet && wearsLanternHelm(figureKind, outfit);
  const hood = helmet ? isHood(helmet) : !bare("helmet") && !lantern && look.hat === "hood";
  for (const [arm, s] of [[armR, -1], [armL, 1]] as const) {
    if (lowPoly) {
      // An iron hook in place of this hand (see ARMS), or the hand.
      if (m.hook === s) lowHook(arm);
      else lowHand(arm, look.skin, s);
      if (!greatcoat && !body) {
        const region = s < 0 ? "armR" : "armL";
        if (undressed || look.sleeveless) {
          // Bare arms: undressed, or a shirt with no sleeves.
          lowBareArm(arm, look.skin);
          if (chosen?.ink) inkPart(arm, region, chosen.ink);
          else if (look.tattoos) tattooPart(arm, region, look.tattoos);
        } else if (inkedArms) {
          // Sleeves rolled up, to show off the ink on the forearms.
          lowRolledSleeve(arm, look.skin, cloth);
          inkPart(arm, region, chosen!.ink!);
        } else lowSleeve(arm, look.coat && look.coatColor ? look.coatColor : cloth, look.accent);
        if (look.shell && !undressed) {
          // A scallop shell on the outside of each shoulder: a ribbed fan, its hinge low, opening upward.
          const x = s * 1.45;
          const rim = (k: number, a: number, out: number): Pt => [x + s * out, 1.9 * k * Math.cos(a), 1.9 * k * Math.sin(a)];
          const fan: Pt[] = [[x, -0.2, 0], [x + s * 0.25, -0.2, 0]];
          for (let i = 0; i <= 8; i++) {
            const a = -1.15 + (2.3 * i) / 8;
            fan.push(rim(1, a, 0), rim(1, a, 0.3));
          }
          arm.shape(look.shell, fan);
          for (let i = 0; i <= 6; i++) {
            const a = -1 + (2 * i) / 6;
            strut(arm, tone(look.shell, -0.18), [x + s * 0.32, -0.1, 0], rim(0.97, a, 0.34), 0.07, 0.09);
          }
          arm.ball(tone(look.shell, -0.2), 0.3, x + s * 0.2, -0.2, 0, 0);
        }
        if (look.epaulettes && !undressed) {
          // A gold pad over the shoulder, fringed all along its edge.
          arm.box(look.epaulettes, 2.3, 0.4, 2.5, s * 0.35, 1.35, 0);
          for (let i = 0; i < 6; i++) arm.box(tone(look.epaulettes, -0.08), 0.16, 0.85, 0.16, s * 1.45, 0.85, -1 + (2 * i) / 5);
          for (let i = 0; i < 3; i++) arm.box(tone(look.epaulettes, -0.08), 0.16, 0.85, 0.16, s * (1.0 - i * 0.45), 0.85, 1.2);
        }
        if (look.spikes && !undressed) {
          // Spiked pauldrons: a big domed plate over the shoulder with a fan of spikes standing off the top and outside, and
          // short ones along the gauntlet's back.
          arm.ball(tone(cloth, 0.05), 1.55, s * 0.35, 0.85, 0, 1, [1.15, 0.7, 1.1]);
          for (const [dx, dy, dz, len] of [[0.55, 1, 0, 1.9], [1, 0.55, 0.2, 1.6], [0.2, 1, 0.7, 1.4], [0.2, 1, -0.7, 1.4], [1, 0.4, -0.5, 1.2]] as const) {
            spike(arm, look.spikes, [s * (0.35 + dx * 0.9), 0.85 + dy * 0.45, dz * 0.9], [s * dx, dy, dz], len, 0.3);
          }
          for (const z of [-0.45, 0.45]) spike(arm, look.spikes, [0, -3.5, z], [s * 0.35, -0.2, z * 1.4], 0.9, 0.2);
        }
        if (look.barnacles && !undressed) {
          // Barnacles crusted over the top of the shoulder, and a sprig of red coral among them.
          for (const [x, z, r] of [[0.35, 0.3, 0.34], [0.75, -0.25, 0.28], [0.1, -0.45, 0.24], [0.95, 0.45, 0.22], [-0.2, 0.55, 0.2]] as const) {
            arm.ball(r > 0.25 ? "#cfc6b0" : "#b3ab95", r, s * x, 1.25, z, 0, [1, 0.75, 1]);
          }
          strut(arm, "#c4604f", [s * 0.45, 1.3, 0.1], [s * 0.6, 2.2, 0.25], 0.12, 0.07);
          strut(arm, "#c4604f", [s * 0.52, 1.75, 0.16], [s * 0.95, 2.15, 0], 0.08, 0.05);
        }
        continue;
      }
      if (greatcoat) {
        // Oilskin sleeves, cuffed in the coat's trim.
        lowSleeve(arm, oilskin, trim("body"));
      } else {
        if (body && body.ref in TOP_CLOTH) {
          lowTopArm(arm, body.ref, s, trim("body"), hood);
          continue;
        }
        if (body?.ref === "diving_plate") {
          // Riveted iron sleeves, a big round pauldron rimmed in brass with a boss of the trim, and an iron
          // vambrace banded in brass.
          lowSleeve(arm, tone(DIVE_IRON, -0.08), DIVE_BRASS);
          if (!hood) {
            arm.ball(DIVE_IRON, 1.75, s * 0.3, 0.35, 0, 1, [1.05, 0.78, 1.12]);
            arm.loft(DIVE_BRASS, [[-0.55, 1.72, 1.72], [-0.2, 1.72, 1.72]], 10, s * 0.25);
            arm.ball(trim("body"), 0.4, s * 1.65, 0.75, 0, 0);
          }
          arm.loft(DIVE_IRON, [[-3.75, 1.18, 1.18], [-2.55, 1.24, 1.24]], 8);
          arm.loft(DIVE_BRASS, [[-2.75, 1.3, 1.3], [-2.5, 1.3, 1.3]], 8);
          continue;
        }
        // Mail sleeves in courses of rings, a steel pauldron over the shoulder edged in the trim (under a hood's
        // mantle, none), and a steel vambrace.
        lowSleeve(arm, GEAR.iron, GEAR.steel);
        mailCourses(arm, SLEEVE, -1.1, -2.7, 0.03, 0.5, 6);
        if (!hood) {
          arm.ball(GEAR.steel, 1.55, s * 0.25, 0.35, 0, 0, [1.05, 0.72, 1.15]);
          arm.loft(trim("body"), [[-0.75, 1.5, 1.5], [-0.45, 1.5, 1.5]], 8, s * 0.2);
        }
        arm.loft(GEAR.steel, [[-3.75, 1.12, 1.12], [-2.75, 1.18, 1.18]], 8);
      }
      continue;
    } else {
      arm.box(cloth, 2, 4.6, 2.4, 0, -2.1, 0);
      arm.box(look.skin, 1.8, 1.5, 2, 0, -5, 0);
    }
    if (greatcoat) {
      arm.box(trim("body"), 2.3, 0.8, 2.7, 0, -3.9, 0);
      arm.box(tone(oilskin, -0.1), 2.6, 1, 3, s * 0.1, 0.1, 0);
    } else if (body && blockyTopArm(arm, body.ref, s, trim("body"))) {
      // Drawn by its ref (see blockyTopArm).
    } else if (body) {
      arm.box(GEAR.steel, 2.9, 1.5, 3.3, s * 0.2, 0.2, 0);
      arm.box(trim("body"), 3, 0.4, 3.4, s * 0.2, -0.7, 0);
      arm.box(GEAR.steel, 2.3, 1.5, 2.7, 0, -3.5, 0);
    } else {
      arm.box(look.accent, 2.2, 0.7, 2.6, 0, -4, 0);
    }
  }
  const ring = outfit?.ring;
  if (ring && lowPoly) {
    lowRing(armR, armL, ring.ref, trim("ring"), m.hook);
  } else if (ring?.ref === "bands") {
    for (const arm of [armR, armL]) arm.box(trim("ring"), 2.4, 0.6, 2.8, 0, -4.2, 0);
  } else if (ring) {
    armR.box(GEAR.gold, 2, 0.4, 2.2, 0, -5.1, 0);
    armR.box(trim("ring"), 0.7, 0.7, 0.5, 0, -5.1, 1.2);
  }

  // Head.
  if (lowPoly) {
    head.joint.scale.setScalar(BIG_HEAD * m.head);
    // Something on the head: worn headgear, or the class's own hat on a figure that has no choice in it.
    // (The starting hat is the class's own, so it covers the hair only if the class has one.)
    const hatted = (!!outfit?.helmet && !garb("helmet")) || lantern || ((!chosen || garb("helmet")) && look.hat !== "none");
    lowHead(head, look, asleep, hatted);
  } else drawHead(head, look, asleep);
  // Over the hair and the head.
  tier = TIER.headgear;
  if (lowPoly && helmet) {
    lowWornHelmet(head, helmet, trim("helmet"), look);
  } else if (helmet && isHood(helmet)) {
    drawHood(head, HOODS[helmet.ref] ?? GEAR.leather, trim("helmet"));
  } else if (helmet && blockyHat(head, helmet.ref, trim("helmet"), look)) {
    // A hat drawn by its ref (see blockyHat).
  } else if (helmet?.ref === "visor" || helmet?.icon === "brutal-helm") {
    // A lookout's leather cap banded in brass, flaps over the ears, goggles, and a spyglass over one eye alight at its end.
    head.box("#7a4a2a", 7.1, 3, 6.7, 0, 5.4, 0);
    head.box(DIVE_BRASS, 7.3, 0.7, 6.9, 0, 4.1, 0);
    for (const s of [-1, 1]) head.box("#7a4a2a", 0.7, 2.8, 2.6, s * 3.45, 2.4, -0.1);
    head.box("#5a3520", 7.2, 0.5, 6.8, 0, 2.9, -0.3);
    head.box(DIVE_BRASS, 1.5, 1.5, 0.6, 1.5, 2.9, 3.5);
    head.box(GEAR.dark, 1, 1, 0.2, 1.5, 2.9, 3.85);
    head.cyl(DIVE_BRASS, 0.75, 0.75, 0.6, -1.5, 2.9, 3.6, 6, [HALF_PI, 0, 0]);
    head.cyl(tone(DIVE_BRASS, 0.18), 0.55, 0.55, 1, -1.6, 2.9, 4.4, 6, [HALF_PI, 0, 0]);
    head.cyl(DIVE_BRASS, 0.85, 0.7, 1.2, -1.75, 2.9, 5.4, 6, [HALF_PI, 0, 0]);
    head.glowBox(trim("helmet"), 1, 1, 0.2, -1.75, 2.9, 6.05);
  } else if (helmet) {
    // A diving helm: a steel dome with a crest, cheek plates and a nasal.
    head.box(GEAR.steel, 7.1, 3.4, 6.7, 0, 5.2, 0);
    head.box(GEAR.shine, 5.4, 0.8, 5.2, 0, 7.2, 0);
    head.box(GEAR.gold, 7.2, 0.6, 6.8, 0, 3.9, 0);
    for (const s of [-1, 1]) {
      head.box(GEAR.steel, 0.8, 3.2, 3.6, s * 3.45, 2.3, 0.6);
      head.box(GEAR.gold, 0.6, 0.6, 0.3, s * 2.5, 5.4, 3.4);
    }
    head.box(GEAR.steel, 0.9, 2.4, 0.5, 0, 3.2, 3.2);
    head.box(GEAR.steel, 7.1, 2.6, 1, 0, 2.6, -3);
    head.box(trim("helmet"), 1.2, 1.6, 5.2, 0, 8.2, -0.2);
  } else if (lowPoly && lantern) {
    // A lantern helm, whatever the wearer's class (it can be passed on through the crew's chest): it lights the dark
    // round them in the caves. Its cap is in their colours.
    lowLanternHelm(head, look.accent);
  } else if (!bare("helmet")) {
    // No helmet equipped: the class keeps its own hat (a hero who chose their look wears it as an item).
    if (lowPoly) lowHat(head, look);
    else drawHat(head, look);
  }
  // A hood's mantle lies on the shoulders, over what is worn on the body and under the hood.
  if (lowPoly && hood) {
    tier = TIER.mantle;
    lowMantle(torso, helmet ? (HOODS[helmet.ref] ?? GEAR.leather) : (look.hatColor ?? look.body), amuletOver, helmet ? trim("helmet") : look.accent, helmet ? trim("helmet") : undefined);
  } else if (lowPoly && longTop?.cape) {
    // A short cape (the greatcoat's), where no hood's mantle covers the shoulders already.
    tier = TIER.mantle;
    lowCape(torso, cloth, amuletOver);
  } else if (lowPoly && ghostsail) {
    // The cloak's cape, and its hood down behind the neck where a diving helm's bowl leaves room for it.
    tier = TIER.mantle;
    lowGhostCape(torso, amuletOver, !helmet || WORN_HATS.has(helmet.ref) || helmet.ref === "visor" || helmet.icon === "brutal-helm", trim("body"));
  }
  tier = TIER.body;

  if (amulet && lowPoly) lowAmulet(torso, amulet.ref, trim("amulet"), m.shoulders / m.girth, amuletOver);

  // Hands: a hero's weapon (signature weapons that have no shape of their own are drawn as the one they are like).
  const shield = outfit?.off_hand;
  if (shield?.icon === "torch") drawTorch(b.aloft());
  else if (shield) {
    const carry = lowPoly ? OFF_HAND_CARRY[shield.icon] : undefined;
    drawShield(carry === "aloft" ? b.aloft() : carry === "across" ? b.across() : b.shield(), shield.ref, shield.icon, trim("off_hand"));
  }
  if (rodInHand) {
    // A townsperson, or a hero with nothing in hand, has no trim for it: the look's accent instead.
    apply(b, drawHeld("rod", b, outfit?.main_hand ? trim("main_hand") : look.accent, look, !!shield));
  } else if (outfit) {
    const held = outfit.main_hand;
    if (held) {
      const like = WEAPONS[held.ref]?.looksLike;
      const grips = extraParts.length;
      apply(b, drawHeld(held.ref, b, trim("main_hand"), look, !!shield, held.icon));
      // Nothing drawn for it (no model, no shape of its own): drawn as the weapon it is like.
      if (b.heldR.empty && extraParts.length === grips && like) apply(b, drawHeld(like, b, trim("main_hand"), look, !!shield));
    }
  } else if (look.weapon !== "none") {
    apply(b, drawHeld(look.weapon, b, look.accent, look, false, STOCK_ICON[look.weapon]));
  }
  // How what is in hand strikes: by the weapon (its own, or the one it is drawn as), its icon, or the stock look's.
  const main = outfit?.main_hand;
  const light = outfit ? (main ? (LIGHT[main.ref] ?? LIGHT[WEAPONS[main.ref]?.looksLike ?? ""] ?? LIGHT[main.icon]) : LIGHT.none) : LIGHT[look.weapon];
  return { parts, animate: b.animate, hands: [b.heldR.joint, b.heldL.joint], head: b.head.joint, carried: b.carried, loose: b.loose, acts: true, light, plays: b.plays(), twin: b.twin(), fires: b.fires(), long: b.longGun(), getUp: BIPED_GET_UP };
}

/** A lute in its own part's frame: the belly at the origin facing +z, the neck up +y. Its icon's model, low-poly. */
function drawLute(p: Part, trim: string) {
  if (gear(p, "lute", trim, HOLD.lute)) return;
  p.ball(GEAR.leather, 2.3, 0, 0, 0, 1, [1, 1.2, 0.5]);
  p.ball(tone(GEAR.leather, 0.08), 2.1, 0, 0.05, 0.2, 1, [0.92, 1.1, 0.42]);
  p.cyl(GEAR.dark, 0.7, 0.7, 0.2, 0, 0.5, 1.05, 10, [HALF_PI, 0, 0]);
  p.box(GEAR.wood, 0.75, 5.6, 0.55, 0, 4.6, 0.3);
  p.box(trim, 1.2, 1.3, 0.8, 0, 7.7, 0.1, [-0.3, 0, 0]);
  p.box(GEAR.paper, 0.35, 7.4, 0.1, 0, 3, 1.15);
}

/** How far forward each arm comes (radians) to play a lute across the body, and to hold a flute across the chest. */
const LUTE_ARMS = { right: -0.5, left: -1.35 };
const FLUTE_ARMS = { right: -0.9, left: -1.2 };

/** How far forward each arm comes (radians) to hold a squeeze box before the chest. */
const ACCORDION_ARMS = { right: -1.0, left: -1.0 };

/** A squeeze box in its own part's frame: from the end board at the origin up +y to the other at `span`, keys to the front. */
function drawAccordion(p: Part, trim: string, span: number) {
  // Its icon's model, drawn out to reach from hand to hand: 15.5 long from board to board.
  if (gear(p, "squeeze_box", trim, { grip: [0, -7.75, 0], scale: [0.5, span / 15.5, 0.5] })) return;
  p.box("#b8333a", 3.4, 1, 2.2, 0, 0.5, 0);
  p.box(GEAR.paper, 3, span - 2, 1.9, 0, span / 2, 0);
  p.box("#b8333a", 3.4, 1, 2.2, 0, span - 0.5, 0);
  p.box(trim, 0.3, span - 2, 0.8, -1.7, span / 2, -0.5);
}

/** A flute in its own part's frame: a pipe up +y from just below the grip at the origin to past `span`, finger holes to the front. */
function drawFlute(p: Part, trim: string, span: number) {
  // Its icon's model, slimmed and drawn out to reach from hand to hand: 16 long from foot to mouthpiece.
  if (gear(p, "bosuns_pipe", trim, { grip: [0, -8, 0], scale: [0.45, (span + 1.6) / 16, 0.45], at: [0, -0.8, 0] })) return;
  p.cyl(GEAR.paper, 0.38, 0.38, span + 1.6, 0, span / 2, 0, 8);
  for (const t of [0.3, 0.45, 0.6]) p.box(GEAR.dark, 0.3, 0.4, 0.3, 0, span * t, 0.3);
  p.cyl(trim, 0.5, 0.5, 0.8, 0, span + 0.4, 0, 8);
}

/** Where a hand is, in the torso's frame, its arm (on side `side`, -1 right) turned `forward` and `out` as the biped turns it. */
function handAt(side: number, forward: number, out: number): THREE.Vector3 {
  const shoulderX = 4.05 * m.shoulders + 0.45;
  return new THREE.Vector3(0, -5.1 * m.armLen, 0).applyEuler(new THREE.Euler(forward, 0, out)).add(new THREE.Vector3(side * shoulderX, 5.5, 0));
}

/** Set a joint at `at`, its +y along `dir` and its +z as near the front (+z) as that allows. */
function layAlong(joint: THREE.Object3D, at: THREE.Vector3, dir: THREE.Vector3) {
  const y = dir.clone().normalize();
  const z = new THREE.Vector3(0, 0, 1).addScaledVector(y, -y.z).normalize();
  const x = new THREE.Vector3().crossVectors(y, z);
  joint.position.copy(at);
  joint.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

/** An instrument played in front and slung behind (see stow): its two parts, and the arms it is played with. */
function sling(b: Biped, front: Part, back: Part, arms: { right: number; left: number }, kind: Exclude<Instrument, "bell">, span: number, color: string) {
  extraParts.push(front, back);
  b.instrument(kind, front, span, color);
  slung = {
    front,
    back,
    rest: b.rest,
    arms,
    stowed: false,
    since: 0,
    p: 0,
    home: { pos: back.joint.position.clone(), quat: back.joint.quaternion.clone() },
    held: null,
  };
  // Played straight-armed: the instrument is laid from hand to hand (see handAt).
  b.rest.armL = arms.left;
  b.rest.bendL = 0;
  return { arm: arms.right, bend: 0 };
}

/**
 * An instrument carried two ways: in the hands, played across the body, while standing (or fighting), and
 * slung on the back while walking, the arms free to swing. Set by drawHeld for the figure being built.
 */
interface Slung {
  front: Part;
  back: Part;
  rest: Biped["rest"];
  /** How far forward each arm comes to play it. */
  arms: { right: number; left: number };
  /** Where it should be: on the back (or in the hands). */
  stowed: boolean;
  /** How long the hero has been doing the other thing, to swap only once they keep at it. */
  since: number;
  /** Where it is: 0 in the hands, 1 on the back, between while it swings round. */
  p: number;
  /** The slung lute's own place on the back, in the torso's frame. */
  home: { pos: THREE.Vector3; quat: THREE.Quaternion };
  /** Where the lute in the hands was last seen, in the torso's frame: where a swing to the back starts. */
  held: { pos: THREE.Vector3; quat: THREE.Quaternion } | null;
}
let slung: Slung | null = null;

/** How long the lute takes to swing round from the hands to the back, or back again, in seconds. */
const SWING_ROUND = 0.45;
const scratch = { m: new THREE.Matrix4(), scale: new THREE.Vector3(), sweep: new THREE.Quaternion(), up: new THREE.Vector3(0, 1, 0) };

/**
 * Sling it on the back once they have walked a moment, and bring it round again once they stop (or strike).
 * In between it swings round the right side of the body: the slung lute starts where the one in the hands
 * is, goes round the hip in an arc, a little up and out as it passes, turning as it goes, and settles on the
 * back; the arms ease from playing to swinging free (or back) with it.
 */
function stow(s: Slung, walking: boolean, strike: number, dt: number) {
  const want = walking && strike < 0.05;
  if (want === s.stowed) s.since = 0;
  else {
    s.since += dt;
    if (s.since > (want ? 0.15 : 0.35)) {
      s.stowed = want;
      s.since = 0;
    }
  }
  const torso = s.back.joint.parent;
  // While it is held, keep track of where it is against the torso (from the frame just drawn).
  if (s.p === 0 && torso) {
    scratch.m.copy(torso.matrixWorld).invert().multiply(s.front.joint.matrixWorld);
    const held = s.held ?? { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
    scratch.m.decompose(held.pos, held.quat, scratch.scale);
    // Before anything has been drawn there is nothing to go by.
    s.held = held.pos.lengthSq() > 0.01 ? held : null;
  }
  const goal = s.stowed ? 1 : 0;
  // A swing needs somewhere to start from; with none (a portrait, the first frame) it just goes there.
  if (!s.held) s.p = goal;
  else if (s.p < goal) s.p = Math.min(goal, s.p + dt / SWING_ROUND);
  else if (s.p > goal) s.p = Math.max(goal, s.p - dt / SWING_ROUND);
  const e = s.p * s.p * (3 - 2 * s.p);

  s.front.joint.visible = s.p === 0;
  s.back.joint.visible = s.p > 0;
  const { pos, quat } = s.home;
  if (s.p === 0 || s.p === 1 || !s.held) {
    s.back.joint.position.copy(pos);
    s.back.joint.quaternion.copy(quat);
  } else {
    const from = s.held;
    // Round the right side (toward -x): the angle about the body falls from the front to the back.
    const a0 = Math.atan2(from.pos.x, from.pos.z);
    let a1 = Math.atan2(pos.x, pos.z);
    if (a1 > a0) a1 -= Math.PI * 2;
    const lift = Math.sin(Math.PI * e);
    const a = a0 + (a1 - a0) * e;
    const r = Math.hypot(from.pos.x, from.pos.z) * (1 - e) + Math.hypot(pos.x, pos.z) * e + lift * 0.9;
    s.back.joint.position.set(Math.sin(a) * r, from.pos.y + (pos.y - from.pos.y) * e + lift * 1.4, Math.cos(a) * r);
    // Turned with the sweep round the body, and eased into its own lie on the back.
    scratch.sweep.setFromAxisAngle(scratch.up, a - a0);
    s.back.joint.quaternion.copy(scratch.sweep).multiply(from.quat).slerp(quat, e);
  }
  s.rest.armL = s.arms.left + (-0.05 - s.arms.left) * e;
  s.rest.armR = s.arms.right + (-0.35 - s.arms.right) * e;
  s.rest.bendL = s.rest.bendR = FREE_BEND * e;
}

/**
 * Carry what the right hand holds. `arm` is how far forward a straight arm would have held it: with the elbow
 * bent (`bend`, HELD_BEND unless given) the upper arm is drawn back a little (HELD_BACK), less the further
 * forward that was, and the forearm does the reaching. A `bend` of 0 keeps the arm straight, exactly at `arm`;
 * `upper` sets the upper arm outright, whatever `arm` is.
 */
function apply(b: Biped, pose: Carry) {
  const arm = pose.arm ?? -0.35;
  const bend = pose.bend ?? HELD_BEND;
  b.rest.armR = pose.upper ?? (bend === 0 ? arm : HELD_BACK + 0.4 * (arm + 0.35));
  b.rest.bendR = bend;
  b.rest.tiltR = pose.tilt ?? 0;
}
type Carry = { arm?: number; tilt?: number; bend?: number; upper?: number };

/** The left hand carries the twin of what the right does (a second dagger, a second hook): the same crook of the arm. */
function carryLeft(b: Biped, tilt: number) {
  b.pair();
  b.rest.armL = HELD_BACK;
  b.rest.bendL = HELD_BEND;
  b.rest.tiltL = tilt;
}

/**
 * One of the smugglers' dead: a skeleton with a rusted cutlass and a scrap of its old bandana. `drowned`: one of a
 * Warlock's sunken sailors, called up off the sea floor: the same bones, sea-green, handed on to drownedSailor to dress.
 */
function skeleton(top: THREE.Group, drowned?: "cutlass" | "pistol"): Rig {
  const parts: Part[] = [];
  const b = biped(top, parts);
  const bone = drowned ? SEA_FLOOR.bone : "#e8e2d0";
  const dim = drowned ? SEA_FLOOR.hollow : "#c9c1aa";
  const rag = "#8a3b2f";
  for (const [thigh, shin, foot] of [[b.thighR, b.shinR, b.footR], [b.thighL, b.shinL, b.footL]]) {
    // A thigh bone from a round head at the hip, a kneecap, a shin bone, and a long bony foot.
    thigh.loft(bone, [[0.55, 0.5, 0.5], [0.15, 0.72, 0.72], [-0.5, 0.48, 0.48], [-1.9, 0.4, 0.4], [-2.55, 0.62, 0.6]], 6);
    shin.ball(dim, 0.72, 0, -0.05, 0.15);
    shin.loft(bone, [[-0.15, 0.58, 0.56], [-0.8, 0.4, 0.4], [-2, 0.36, 0.36], [-2.45, 0.52, 0.52]], 6);
    foot.shape(bone, sym([[0.6, 0, -0.85], [0.72, 0, 1], [0.45, 0, 2.05], [0, 0, 2.2], [0.48, 0.55, -0.7], [0.42, 0.42, 1], [0, 0.48, 1.9], [0, 0.85, -0.5]]));
  }
  const t = b.torso;
  // The pelvis, a bowl wider at its rim; the spine up the back, a knuckle of bone at each vertebra.
  t.loft(dim, [[-0.3, 1.5, 0.95, 0.05], [0.45, 2.3, 1.25], [1.4, 2.65, 1.35, -0.1]], 8);
  const spine: Ring[] = [];
  for (let i = 0, y = 1.1; y <= 6.9; i++, y += 0.48) spine.push([y, i % 2 ? 0.66 : 0.46, i % 2 ? 0.62 : 0.44]);
  t.loft(bone, spine, 6, 0, 0, -0.6);
  // Three ribs a side, sweeping round from the spine and down to the breastbone.
  ([[2.4, 2.35], [3.6, 2.65], [4.8, 2.75]] as const).forEach(([y, w]) => {
    for (const s of [-1, 1]) {
      const at = (k: number): Pt => {
        const a = Math.PI * (1 - k);
        return [s * Math.sin(a) * w, y - 0.55 * k, Math.cos(a) * 1.35 + 0.2];
      };
      const steps = [0, 0.25, 0.5, 0.75, 0.93];
      for (let i = 0; i + 1 < steps.length; i++) strut(t, dim, at(steps[i]), at(steps[i + 1]), 0.3, 0.3, 5);
    }
  });
  strut(t, bone, [0, 1.75, 1.5], [0, 5.3, 1.6], 0.4, 0.5);
  // Collarbones out to the round of each shoulder.
  strut(t, bone, [-3.9, 5.75, 0.15], [3.9, 5.75, 0.15], 0.42);
  for (const s of [-1, 1]) t.ball(bone, 0.78, s * 4.3, 5.6, 0, 1);
  for (const arm of [b.armR, b.armL]) {
    arm.loft(bone, [[0.4, 0.52, 0.52], [0, 0.58, 0.58], [-0.6, 0.4, 0.4], [-1.9, 0.36, 0.36], [-2.3, 0.52, 0.52]], 6);
    arm.ball(dim, 0.62, 0, -2.35, -0.05);
    arm.loft(bone, [[-2.4, 0.46, 0.46], [-3.2, 0.34, 0.34], [-4.2, 0.38, 0.4], [-4.5, 0.48, 0.48]], 6);
    // A bony hand: a narrow palm and the fingers curled under it.
    arm.shape(bone, sym([[0.5, -4.35, 0.45], [0.5, -4.35, -0.35], [0.62, -5.2, 0.7], [0.55, -5.4, -0.4], [0.3, -5.95, 0.35], [0, -6, 0.85], [0, -5.7, -0.45]]));
  }
  // The skull, round over a narrower jaw, hollow eyes and a nose hole.
  const h = b.head;
  const skull: Ring[] = [[1.5, 2.25, 2.1, 0.55], [2.3, 2.85, 2.65, 0.3], [3.5, 3.1, 2.9, 0], [4.9, 3.05, 2.85, -0.1], [5.8, 2.45, 2.35, -0.15], [6.3, 1, 1, -0.15]];
  h.loft(bone, skull, 10);
  // A drowned one's jaw hangs on a hinge under the skull, so it can clack; a plain skull's is part of it.
  const jaw = drowned ? new Part(h.joint, 0, 1.7, 0) : h;
  if (drowned) parts.push(jaw);
  const jy = drowned ? 1.7 : 0;
  jaw.loft(dim, [[0.05 - jy, 1.45, 1.15, 0.95], [0.55 - jy, 1.9, 1.5, 0.85], [1.65 - jy, 2.15, 1.85, 0.6]], 8);
  for (const s of [-1, 1]) h.ball(OUTLINE, 1, s * 1.3, 3.45, 2.55, 1, [0.82, 0.92, 0.5]);
  h.shape(OUTLINE, sym([[0.42, 2.55, 2.2], [0.42, 2.55, 2.95], [0, 1.75, 2.2], [0, 1.75, 2.95]]));
  for (const x of [-1.2, -0.4, 0.4, 1.2]) jaw.shape(bone, [[x - 0.26, 1.55 - jy, 1.9], [x + 0.26, 1.55 - jy, 1.9], [x - 0.22, 1.55 - jy, 2.45 - Math.abs(x) * 0.18], [x + 0.22, 1.55 - jy, 2.45 - Math.abs(x) * 0.18], [x, 0.75 - jy, 2.25 - Math.abs(x) * 0.18]]);
  // One of the drowned: the same bones, dressed and animated on their own (see drownedSailor).
  if (drowned) return drownedSailor(top, b, parts, drowned, jaw);
  // The bandana tied over its crown, a tail of it hanging behind.
  h.loft(rag, [[4.55, 3.2, 3, -0.1], [5.1, 3.18, 2.98, -0.11], [5.85, 2.6, 2.5, -0.15], [6.45, 1.15, 1.15, -0.15]], 10);
  h.ball(rag, 0.6, 1.9, 5.05, -2.75, 0);
  h.shape(rag, [[1.55, 5.1, -2.7], [2.35, 5.1, -2.65], [2.65, 2.7, -3.15], [3.3, 2.95, -3], [2.2, 4.3, -3.2]]);
  const w = b.heldR;
  const wood = "#6b4a2b";
  const rust = "#a3896a";
  // A rusted cutlass: a wrapped grip, a knuckle guard, and a broad blade curving forward to its point.
  w.loft(wood, [[-0.7, 0.36, 0.36], [1.1, 0.42, 0.42]], 6);
  w.ball(wood, 0.5, 0, -0.85, 0);
  w.shape(wood, sym([[1.4, 1.15, 0.65], [1.4, 1.5, 0.65], [1.4, 1.15, -0.2], [1.4, 1.5, -0.2], [0.5, 1.0, 0.85], [0.5, 1.65, 0.85], [0.5, 1.0, -0.45], [0.5, 1.65, -0.45]]));
  w.shape(rust, sym([[0.5, 1.5, 0.14], [0.5, 1.5, -0.14], [0.6, 6.3, 0.32], [0.6, 6.3, 0.02]]));
  w.shape(rust, [...sym([[0.6, 6.1, 0.32], [0.6, 6.1, 0.02], [0.42, 8, 0.82], [0.42, 8, 0.52]]), [0, 9.05, 1.35], [0, 9, 1.08]]);
  apply(b, { tilt: 0.55 });
  return { parts, animate: b.animate, acts: true, getUp: BIPED_GET_UP };
}

/** Which blows swing the blade (a drowned cutlass flings water off it as it comes round). */
const SAILOR_SWINGS = new Set(["strike", "heavy", "slam", "slices", "pounce", "stab"]);

/**
 * One of a Warlock's sunken sailors, dressed on the bones skeleton() drew: barnacles and coral crusted on sea-green
 * bone, rotted sailor's clothes, kelp over the shoulders, dark empty eyes, and water always running
 * off it (drownedKit.ts). The `cutlass` is a squat brawler in a bandana and a torn striped shirt, a rusted cutlass
 * that flings spray as it swings; the `pistol` a leaner gunner in a long coat and a battered tricorn with a broken
 * feather, a flintlock it aims and fires (kick and smoke are the biped's own, see Biped.armed). Slow swaying as if
 * still under water, a jaw that clacks, a shambling half-floating walk; a hit rattles it and throws drops; down, it
 * falls as any biped does, into its bones and kelp.
 */
function drownedSailor(top: THREE.Group, b: Biped, parts: Part[], kind: "cutlass" | "pistol", jaw: Part): Rig {
  const gunner = kind === "pistol";
  const part = (parent: THREE.Object3D, x: number, y: number, z: number) => {
    const p = new Part(parent, x, y, z);
    parts.push(p);
    return p;
  };
  const t = b.torso;
  const h = b.head;
  const w = b.heldR;
  const cloth = gunner ? "#2f4d5e" : "#bdb79c";
  const stripe = "#2e4660";
  const patch = "#7a6f56";
  const brass = "#a78a3c";
  const iron = "#5d6670";
  const wood = "#6b4a2b";
  const rust = "#8f6a4c";

  // --- Bare bones: barnacles on the bone, coral growing out of it.
  barnacles(t, [[3.9, 5.95, 0.5], [-4.4, 5.3, 0.3], [1.7, 0.6, 1.2], [-0.6, 3.6, -0.75], [-2.4, 2.2, 1.5]], 0.3);
  barnacles(h, [[2.4, 3.1, 1.6], [-2.1, 4.1, 1.5], [0.2, 5.6, 2.2]], 0.3);
  coralTuft(t, [4.5, 6.1, 0], 1.1);
  coralTuft(h, [-2.7, 4.6, 0.3], 0.9, "#d9928a");
  for (const [shin, s] of [[b.shinR, -1], [b.shinL, 1]] as const) {
    barnacles(shin, [[s * 0.3, -1.1, 0.5]], 0.28);
    // The sea's pale sheen where it is wettest.
    shin.ball(SEA_FLOOR.sheen, 0.22, 0, -1.2, 0.58, 0, [0.5, 2.2, 0.4]);
  }
  for (const arm of [b.armR, b.armL]) barnacles(arm, [[0.25, -1.4, 0.35]], 0.26);
  for (const [x, y, z] of [[-1.3, 5.7, 2.05], [1.5, 5.4, 2.15], [-3.9, 6.1, 0.1]] as const) (z > 1 ? h : t).ball(SEA_FLOOR.sheen, 0.3, x, y, z, 0, [1.6, 0.35, 0.6]);

  // --- Clothes, torn.
  const rags = (p: Part, color: string, n: number, rx: number, rz: number, y: number, size: number) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.4;
      p.cone(color, size * (0.8 + (i % 3) * 0.2), size * 2.2 * (0.7 + (i % 2) * 0.6), Math.sin(a) * rx, y, Math.cos(a) * rz, 4, [Math.PI, 0, 0]);
    }
  };
  if (gunner) {
    // A long coat, hanging past the hips in ragged skirts, one lapel turned back and brass buttons down its front.
    t.loft(cloth, [[5.4, 2.95, 1.75], [3.6, 2.85, 1.65], [1.4, 2.8, 1.7], [-0.8, 3.2, 1.95], [-2.6, 3.5, 2.1]], 9);
    t.loft(tint(cloth, "#8fb0b0", 0.25), [[5.5, 3.05, 1.82], [5.1, 3.0, 1.8]], 9);
    rags(t, cloth, 8, 3.3, 2.0, -2.9, 0.6);
    for (const y of [4.6, 3.6, 2.6, 1.6]) t.ball(brass, 0.2, 0, y, 1.82, 0, [1, 1, 0.5]);
    t.shape(tint(cloth, "#8fb0b0", 0.3), [[-0.4, 5.5, 1.7], [-2.2, 5.2, 1.55], [-0.6, 3.3, 1.8], [-2.5, 3.7, 1.6]]);
    // Wrists of torn cuff.
    for (const arm of [b.foreR, b.foreL]) arm.loft(cloth, [[-0.4, 0.7, 0.7], [-1.9, 0.78, 0.78]], 6);
    for (const arm of [b.armR, b.armL]) arm.loft(cloth, [[0.5, 0.88, 0.88], [-1, 0.84, 0.84], [-2.3, 0.9, 0.9]], 6);
  } else {
    // A striped shirt in tatters over the lower ribs (the upper bare), a sash knotted at the hip, tattered breeches.
    t.loft(cloth, [[1.7, 2.75, 1.55], [2.6, 2.8, 1.65], [3.5, 2.6, 1.5]], 9);
    for (const y of [1.95, 2.55, 3.15]) t.loft(stripe, [[y - 0.14, 2.82, 1.7], [y + 0.14, 2.86, 1.72]], 9);
    rags(t, cloth, 7, 2.7, 1.5, 1.5, 0.5);
    t.shape(cloth, [[-3.3, 4.4, 0.4], [-2.2, 3.6, 1.1], [-3.8, 3.4, 0.3], [-3.4, 2.2, 0.6]]);
    t.loft("#8a3340", [[1.0, 2.7, 1.5], [1.9, 2.78, 1.58]], 9);
    t.ball("#8a3340", 0.55, 2.7, 1.5, 1.1);
    t.cone("#8a3340", 0.45, 1.8, 2.9, 0.5, 1.2, 4, [Math.PI, 0, 0.2]);
    t.cone("#6c2530", 0.4, 2.3, 2.3, 0.2, 1.4, 4, [Math.PI, 0, -0.15]);
    // A sleeve rag on one arm, a stripe on it.
    b.armL.loft(cloth, [[0.5, 0.9, 0.9], [-0.9, 0.86, 0.86], [-1.7, 0.95, 0.95]], 6);
    b.armL.loft(stripe, [[-0.5, 0.92, 0.92], [-0.8, 0.9, 0.9]], 6);
    rags(b.armL, cloth, 4, 0.8, 0.8, -1.8, 0.3);
  }
  for (const [thigh, shin, side] of [[b.thighR, b.shinR, -1], [b.thighL, b.shinL, 1]] as const) {
    // Breeches gone to rags above the knee (the gunner's coat hides most of them), a torn cuff on one shin.
    const pants = gunner ? "#33383f" : "#3f4a55";
    thigh.loft(pants, [[0.6, 1.05, 1.05], [-0.8, 1.0, 1.0], [-1.9, 1.15, 1.15]], 7);
    rags(thigh, pants, 5, 0.95, 0.95, -2.05, 0.3);
    if (side > 0 && !gunner) thigh.shape(patch, sym([[0.95, -0.2, 0.7], [0.95, -1.1, 0.7], [1.05, -0.3, 0.1], [1.05, -1.2, 0.1]]));
    if (side < 0) {
      shin.loft(pants, [[-0.1, 0.7, 0.7], [-0.9, 0.68, 0.68]], 6);
      rags(shin, pants, 4, 0.6, 0.6, -0.95, 0.22);
    }
  }

  // --- Headwear.
  if (gunner) {
    // A battered tricorn: a three-cornered brim of sodden felt round a low crown, gold lace along its edge, and a broken feather.
    const felt = "#26303a";
    h.loft(felt, [[5.15, 4.3, 4.3], [5.5, 4.3, 4.3]], 3, 0, 0, -0.15, [0, Math.PI, 0]);
    h.loft(felt, [[5.3, 2.75, 2.6, -0.15], [6.6, 2.5, 2.35, -0.15], [7.1, 1.6, 1.5, -0.15]], 8);
    h.loft(brass, [[5.45, 2.8, 2.65, -0.15], [5.8, 2.75, 2.6, -0.15]], 8);
    h.loft(felt, [[5.1, 4.4, 4.4], [5.2, 4.4, 4.4]], 3, 0, 0, -0.15, [0, Math.PI, 0]);
    // A feather snapped halfway and drooping: the quill up, then the vane hanging off the break.
    strut(h, "#d9dccd", [2.1, 6.2, 0.3], [3.4, 8.4, 0.2], 0.16, 0.12, 4);
    strut(h, "#9fc7c0", [3.4, 8.4, 0.2], [4.6, 7.2, 0.3], 0.34, 0.06, 4);
    barnacles(h, [[2.6, 5.7, 1.5], [-1.4, 6.2, 1.8]], 0.26);
  } else {
    // A sodden kerchief over the crown, its knot behind with two tails, and an old patch over one socket.
    h.loft("#2f5a73", [[4.55, 3.2, 3, -0.1], [5.1, 3.18, 2.98, -0.11], [5.85, 2.6, 2.5, -0.15], [6.45, 1.15, 1.15, -0.15]], 10);
    h.loft("#e1dccb", [[4.9, 3.22, 3.02, -0.1], [5.05, 3.22, 3.02, -0.1]], 10);
    h.ball("#2f5a73", 0.7, 1.9, 5.05, -2.75, 0);
    h.cone("#2f5a73", 0.55, 2.8, 2.2, 3.6, -3.1, 4, [Math.PI - 0.25, 0, 0.1]);
    h.cone("#27475b", 0.5, 2.3, 1.2, 3.8, -3.2, 4, [Math.PI - 0.2, 0, -0.2]);
    h.shape("#1b1830", [[-1.9, 4.2, 2.35], [-0.7, 4.2, 2.5], [-0.8, 2.8, 2.5], [-2, 2.9, 2.35]]);
    h.shape("#1b1830", [[-3, 5.1, 0], [-0.9, 4.4, 2.3], [-2.9, 4.8, 0.2], [-1.2, 4.0, 2.4]]);
  }

  // --- Kelp over the shoulders and from the hips, each strand its own length.
  const spawn = (parent: Part | null, x: number, y: number, z: number) => part((parent ?? t).joint, x, y, z);
  const strands = (
    gunner
      ? [[-3.6, 5.9, 0.4, 3.4], [3.4, 5.9, -0.2, 2.6], [-1.6, 5.9, -1.3, 4.4], [2.4, 1.4, -1.9, 2.9]]
      : [[-3.8, 5.9, 0.5, 3.6], [-1.9, 6, -0.8, 2.4], [3.5, 5.9, 0.1, 3.0], [1.2, 6, -1.3, 4.2], [-2.2, 0.9, 1.6, 2.6]]
  ).map(([x, y, z, len]) => kelpStrand(spawn, [x, y, z], len, 0.55, 2));

  // --- What is carried.
  if (gunner) {
    // A flintlock held out, barrel level and a little up: a curved wooden butt, the lock and its hammer, a belled muzzle.
    strut(w, wood, [0, 0.4, -0.3], [0, -1.7, -1.5], 0.42, 0.5, 6);
    w.ball(brass, 0.5, 0, -1.8, -1.55);
    w.loft(wood, [[0.4, 0.4, 0.4], [3.4, 0.42, 0.42]], 6, 0, 0.55, 0, [HALF_PI, 0, 0]);
    strut(w, iron, [0, 1.33, 0.4], [0, 1.33, 7.1], 0.32, 0.32, 8);
    strut(w, iron, [0, 1.33, 7.1], [0, 1.33, 7.7], 0.5, 0.42, 8);
    w.shape(iron, sym([[0.3, 0.7, 0.2], [0.3, 1.2, 0.2], [0.3, 0.7, 1.8], [0.3, 1.2, 1.8]]));
    strut(w, iron, [0, 1.5, 0.3], [0, 2.2, -0.3], 0.15);
    w.ball(SEA_FLOOR.crust, 0.26, 0.38, 1.55, 3.8);
    w.ball(SEA_FLOOR.weed, 0.22, 0.2, 0.2, 1.2);
    apply(b, { tilt: -0.4 });
    b.armed(false, w.joint, [0, 1.33, 7.7], 1);
  } else {
    // A rusted cutlass: a wrapped grip, a brass knuckle guard, a broad notched blade curving forward to its point, a barnacle on it.
    w.loft(wood, [[-0.7, 0.36, 0.36], [1.1, 0.42, 0.42]], 6);
    w.ball(brass, 0.55, 0, -0.85, 0);
    w.shape(brass, sym([[1.4, 1.15, 0.7], [1.4, 1.55, 0.7], [1.4, 1.15, -0.25], [1.4, 1.55, -0.25], [0.5, 1.0, 0.9], [0.5, 1.7, 0.9], [0.5, 1.0, -0.5], [0.5, 1.7, -0.5]]));
    w.shape(tint("#6e4c38", rust, 0.5), sym([[0.5, 1.5, 0.15], [0.5, 1.5, -0.15], [0.62, 6.3, 0.34], [0.62, 6.3, 0.02]]));
    w.shape(tint(rust, "#d2b28c", 0.8), [...sym([[0.62, 6.1, 0.34], [0.62, 6.1, 0.02], [0.45, 8.1, 0.86], [0.45, 8.1, 0.54]]), [0, 9.2, 1.4], [0, 9.1, 1.1]]);
    w.shape("#1b1830", [[0.62, 3.4, 0.4], [1.0, 3.7, 0.2], [0.62, 4, 0.4]]);
    w.ball(SEA_FLOOR.crust, 0.32, 0.4, 5, 0.3);
    w.ball(SEA_FLOOR.crust, 0.24, 0.55, 5.4, 0.2);
    w.ball(SEA_FLOOR.weed, 0.28, 0.2, 1.7, 0.6, 0, [0.7, 2.2, 0.7]);
    apply(b, { tilt: 0.55 });
  }

  // --- Water always running off it, and a flock of drops for a hit (and for the cutlass's swing).
  const drips = Array.from({ length: 6 }, () => part(top, 0, 0, 0).ball(SEA_FLOOR.drip, 0.3, 0, 0, 0, 0, [0.7, 1.3, 0.7]));
  const sources: [THREE.Object3D, Pt][] = [
    [b.foreR.joint, [0, -3.2, 0.3]], [b.foreL.joint, [0, -3.2, 0.3]], [t.joint, [-2.6, -1.8, 1.4]], [jaw.joint, [0, -0.2, 2.4]], [b.shinL.joint, [0, -1.8, 0.4]], [t.joint, [3, 3.5, 1.2]],
  ];
  const spray = makeSpray(8, gunner ? 5 : 3);
  const flock = spray.drops.map(() => part(top, 0, 0, 0).ball(SEA_FLOOR.drip, 0.4, 0, 0, 0, 0, [0.8, 1.1, 0.8]));
  const was = { hitN: -1, swingN: -1, move: 0, at: new THREE.Vector3(), from: new THREE.Vector3() };
  const crouch = gunner ? 0.12 : 0.4;

  const animate = (a: Anim) => {
    b.animate(a);
    const clock = a.t;
    const stood = !a.lying && !a.getUp && a.sitting === 0 && a.floor === 0 && a.oars < 0 && !a.grip;
    was.move += ((Math.abs(a.swing) > 0.02 ? 1 : 0) - was.move) * 0.12;
    const moving = stood ? was.move : 0;
    const quiet = stood && !a.act ? 1 - moving : 0;
    const hit = a.act?.kind === "hit" ? a.act.t : -1;

    // Jaw: clacks now and then; chattering at a hit; hanging open when down.
    jaw.joint.rotation.x = a.lying ? 0.4 : jawClack(clock, 0.3) + (hit >= 0 && hit < 0.5 ? Math.abs(Math.sin(hit * 40)) * 0.3 : 0);

    if (stood) {
      // Squat or lean: knees bent (cutlass), a hunch forward (gunner).
      const bend = crouch * (1 - a.sitting);
      for (const thigh of [b.thighL, b.thighR]) thigh.joint.rotation.x -= bend * 0.9;
      for (const shin of [b.shinL, b.shinR]) shin.joint.rotation.x += bend * 1.8;
      for (const foot of [b.footL, b.footR]) foot.joint.rotation.x -= bend * 0.9;
      top.position.y -= 2 * -KNEE * (1 - Math.cos(bend * 0.9));
      if (gunner) {
        t.joint.rotation.x += 0.1;
        h.joint.rotation.x -= 0.06;
      }
      // At rest it sways as if still in the current, its head and arms drifting a beat behind.
      const s = quiet;
      t.joint.rotation.z += sway(clock, 0, 0.055, 0.7) * s;
      t.joint.rotation.x += sway(clock, 1, 0.035, 0.55) * s;
      h.joint.rotation.z += sway(clock, 2, 0.07, 0.7) * s;
      h.joint.rotation.x += 0.07 * s;
      b.armL.joint.rotation.z += sway(clock, 3, 0.07, 0.7) * s;
      b.armR.joint.rotation.z -= sway(clock, 3.5, 0.06, 0.7) * s;
      top.position.y += sway(clock, 0, 0.12, 0.6) * s;
      // Walking: shambling, a lean forward, the head lolling, and every step half afloat.
      const k = moving;
      t.joint.rotation.x += 0.1 * k;
      t.joint.rotation.z += a.swing * 0.09 * k;
      h.joint.rotation.z -= a.swing * 0.1 * k;
      h.joint.rotation.x += 0.12 * k;
      top.position.y += (0.3 + 0.3 * Math.sin(clock * 4.6)) * k;
      b.armL.joint.rotation.z += 0.12 * k;
      b.armR.joint.rotation.z -= 0.12 * k;
    }
    // A hit: rattled, the bones chattering.
    if (hit >= 0 && hit < 0.45) {
      const r = (1 - hit / 0.45) * Math.sin(hit * 70);
      t.joint.rotation.z += r * 0.12;
      h.joint.rotation.z -= r * 0.18;
      b.armL.joint.rotation.z += r * 0.2;
      b.armR.joint.rotation.z -= r * 0.2;
    }

    // Kelp, swaying in the slow current (and streaming a little when it walks).
    strands.forEach((strand, i) => swayKelp(strand, clock, i, 0.17 + 0.1 * moving + (hit >= 0 && hit < 0.4 ? 0.3 : 0), 1 + moving));

    // Drips: a bead swells at its source, falls, and is gone at the ground.
    top.updateWorldMatrix(true, false);
    drips.forEach((drip, i) => {
      const [from, at] = sources[i % sources.length];
      was.at.set(...at);
      from.localToWorld(was.at);
      top.worldToLocal(was.at);
      const d = dripAt(clock, i, a.lying ? 0.2 : 0.45);
      const y = was.at.y - d.fall - 0.6;
      drip.joint.position.set(was.at.x, Math.max(y, 0.2), was.at.z);
      drip.joint.scale.setScalar(y < 0.3 || a.down ? 0.001 : Math.max(0.001, d.size));
    });

    // A burst of drops off a hit (from the chest) and off the cutlass's blade as it comes round.
    if (a.act?.kind === "hit" && a.act.n !== was.hitN && hit < 0.15) {
      was.hitN = a.act.n;
      throwSpray(spray, clock, was.from.set(0, 9, 1.5), Math.PI, 1.1, 12);
    } else if (!gunner && a.act && SAILOR_SWINGS.has(a.act.kind) && a.act.n !== was.swingN && a.act.t > 0.12) {
      was.swingN = a.act.n;
      was.at.set(0, 5, 0.4);
      w.joint.localToWorld(was.at);
      top.worldToLocal(was.at);
      throwSpray(spray, clock, was.from.copy(was.at), 0.9, 0.7, 11);
    }
    spray.drops.forEach((d, i) => {
      const at = dropAt(d, clock, 0.7);
      if (!at) return flock[i].joint.scale.setScalar(0.001);
      flock[i].joint.position.set(at.x, at.y, at.z);
      flock[i].joint.scale.setScalar(Math.max(0.001, at.size));
    });
  };
  return { parts, animate, head: b.head.joint, acts: true, fires: gunner, getUp: BIPED_GET_UP };
}

// ---------- giants ----------

/**
 * A big two-legged figure: built on a person's joints with the proportions `measures` (see biped), then
 * the whole of it grown by `grow`. The outline is thinned to match, so it is as fine as anyone else's.
 */
function giant(top: THREE.Group, parts: Part[], measures: Measures, grow: number, elbow = ELBOW): Biped {
  m = measures;
  edge /= grow;
  top.scale.setScalar(grow);
  return biped(top, parts, elbow);
}

/**
 * Stoop a biped forward by `lean` radians at the hips, its head lifted back to look ahead and its arms hanging
 * `reach` further forward than they would: a hulking carriage. Down, it lies flat like anyone.
 */
function stooped(b: Biped, lean: number, reach: number): (a: Anim) => void {
  return (a) => {
    b.animate(a);
    if (a.lying || a.getUp) {
      b.torso.joint.rotation.x = 0;
      return;
    }
    const k = lean * (1 - a.sitting);
    b.torso.joint.rotation.x += k;
    b.head.joint.rotation.x -= k * 0.9;
    for (const arm of [b.armR, b.armL]) arm.joint.rotation.x -= k + reach;
  };
}

/** A great bare foot, flat on the ground, with three blunt toes (or claws). */
function giantFoot(foot: Part, skin: string, nail: string, w: number, long: number, claws = false) {
  foot.shape(skin, sym([[w, 0, -1.3], [w * 1.1, 0, long * 0.55], [w * 0.8, 0, long], [0, 0, long * 1.08], [w * 0.85, 1.5, -1.05], [w * 0.85, 1.15, long * 0.45], [0, 0.95, long * 0.95], [0, 1.75, -0.85]]));
  for (const x of [-w * 0.55, 0, w * 0.55]) {
    if (claws) foot.shape(nail, [[x - 0.28, 0, long * 0.95], [x + 0.28, 0, long * 0.95], [x, 0.45, long * 0.95], [x, 0, long * 1.35]]);
    else foot.ball(tone(skin, -0.06), 0.42, x, 0.35, long * 0.98, 0, [1, 0.8, 1]);
  }
}

/**
 * An ogre: half again as broad as a brute and a head taller, with a great hanging belly, a small bald head
 * sunk between the shoulders under a heavy brow, tusks up from an underbite, a fur kilt, and an iron-banded
 * club the length of a man.
 */
function ogre(top: THREE.Group): Rig {
  const parts: Part[] = [];
  const b = giant(top, parts, { ...USUAL, legs: 0.85, girth: 1.4, shoulders: 1.5, hips: 1.3, head: 1 }, 1.3, -2.6);
  const skin = "#b3a46a";
  const dark = tone(skin, -0.12);
  const fur = "#6e4f30";
  const leather = "#5a3d22";
  // Short tree-trunk legs and wide bare feet.
  for (const [thigh, shin, foot] of [[b.thighR, b.shinR, b.footR], [b.thighL, b.shinL, b.footL]] as const) {
    lowLeg(thigh, shin, skin);
    shin.ball(dark, 0.95, 0, 0.1, 0.55, 0, [1, 0.8, 0.8]);
    giantFoot(foot, skin, GEAR.bone, 1.65, 2.9);
  }
  // The trunk: hips, a belly hanging out in front, a barrel of a chest, shoulders like a yoke and a hump of
  // muscle behind the neck.
  const t = b.torso;
  const trunk: Ring[] = [[-0.8, 4.3, 3.1, 0.2], [0.5, 4.7, 3.7, 0.65], [2, 5, 4, 0.95], [3.5, 5.05, 3.5, 0.55], [4.9, 6.2, 3.1, 0.05], [6, 5.5, 2.8, -0.25], [6.9, 2.9, 2.2, -0.2]];
  t.loft(skin, trunk, 10);
  // A paler belly and a navel.
  t.shape(tone(skin, 0.07), sym([[2.4, 0.6, 4.1], [2.7, 2, 4.6], [2.2, 3.4, 3.9], [0, 0.4, 4.45], [0, 2, 5.05], [0, 3.5, 4.15]]));
  t.ball(dark, 0.32, 0, 1.6, 5.0);
  // The fur kilt, round the hips and over the tops of the thighs, a rawhide belt and a bone toggle.
  t.loft(fur, [[-2.1, 5, 3.9, 0.35], [-0.9, 4.75, 3.75, 0.4], [0.35, 4.85, 3.85, 0.62]], 10);
  for (let i = 0; i < 10; i++) {
    const a = ((i + 0.5) / 10) * Math.PI * 2;
    const [x, z] = [Math.sin(a) * 5.05, Math.cos(a) * 4.05 + 0.35];
    t.shape(tone(fur, -0.06), [[x * 0.92, -1.9, z * 0.92], [x, -2.1, z], [x * 1.02 + Math.cos(a) * 0.5, -2.75, z * 1.02 - Math.sin(a) * 0.5], [x * 0.94 - Math.cos(a) * 0.5, -2.2, z * 0.94 + Math.sin(a) * 0.5]]);
  }
  t.loft(leather, [around(trunk, 0.3, 0.12, 0.02), around(trunk, 1.0, 0.12, 0.04)], 10);
  t.shape(GEAR.bone, [[-0.9, 0.5, 4.7], [0.9, 0.5, 4.7], [-0.9, 0.9, 4.95], [0.9, 0.9, 4.95], [0, 0.7, 5.25]]);
  // A shaggy pelt slung over one shoulder.
  t.ball(fur, 1.9, 4.9, 5.7, 0, 0, [1.1, 0.65, 1.25]);
  t.ball(tone(fur, 0.06), 1.4, 3.7, 6.3, -0.3, 0, [1.2, 0.5, 1.2]);
  // The head, small for the body, sat low and forward between the shoulders.
  const h = b.head;
  h.joint.position.set(0, 5.7, 1.5);
  const skull: Ring[] = [[0.1, 2.7, 2.45, 0.7], [1.4, 3.05, 2.75, 0.45], [2.9, 2.85, 2.6, 0.1], [4.2, 2.55, 2.4, -0.1], [5, 1.7, 1.65, -0.15], [5.35, 0.6, 0.6, -0.15]];
  h.loft(skin, skull, 8);
  // A heavy brow over little dark eyes, a broad flat nose, and a wide mouth with the lower jaw jutting.
  h.shape(dark, sym([[2.3, 3.3, 2.25], [2.2, 3.85, 2.25], [0.4, 3.45, 2.85], [0.4, 4, 2.75], [1.3, 3.25, 2.95], [0, 3.55, 2.95]]));
  for (const s of [-1, 1]) {
    h.ball(OUTLINE, 0.34, s * 1.0, 2.95, 2.62);
    h.ball("#ffffff", 0.1, s * 1.0 + 0.1, 3.05, 2.9);
  }
  h.shape(dark, sym([[0.8, 1.95, 2.8], [0.45, 2.85, 2.75], [0.7, 2.0, 3.3], [0, 1.95, 3.55], [0, 2.75, 3.15]]));
  h.box(OUTLINE, 2.4, 0.26, 0.3, 0, 1.2, 3.12);
  h.shape(skin, sym([[1.9, 0.15, 2.75], [1.6, 1.05, 3.05], [0, 0.0, 3.25], [0, 1.0, 3.35]]));
  // Tusks up out of the underbite, past the lip.
  for (const s of [-1, 1]) h.shape(GEAR.bone, [[s * 1.0, 0.85, 3.05], [s * 1.45, 0.85, 3.0], [s * 1.2, 0.85, 3.45], [s * 1.35, 2.05, 3.2]]);
  // Small round ears, low on the head, and a topknot tied with a thong.
  for (const s of [-1, 1]) h.ball(tone(skin, -0.05), 0.75, s * 2.85, 2.55, -0.1, 0, [0.5, 1, 0.85]);
  h.ball("#2a1c14", 0.75, 0, 5.4, -0.4, 0, [1, 0.8, 1]);
  h.loft(leather, [[5.85, 0.45, 0.45, -0.4], [6.15, 0.45, 0.45, -0.4]], 6);
  h.shape("#2a1c14", [[-0.35, 6.1, -0.2], [0.35, 6.1, -0.2], [-0.25, 6.1, -0.7], [0.25, 6.1, -0.7], [0, 4.4, -2.3]]);
  // Great arms, a rawhide bracer on each, and fists like buckets.
  for (const arm of [b.armR, b.armL]) {
    arm.loft(skin, [[1, 1.3, 1.3], [0.2, 1.75, 1.75], [-1.3, 1.5, 1.5], [-2.6, 1.2, 1.25], [-3.6, 1.45, 1.45], [-4.7, 1.3, 1.3]], 8);
    arm.loft(leather, [[-4.5, 1.42, 1.42], [-3.4, 1.58, 1.58]], 8);
    arm.ball(skin, 1.35, 0, -5.6, 0.15, 1, [1, 1.05, 1]);
  }
  // A club: a crooked bough, thick at the head, bound with iron and studded.
  const w = b.heldR;
  const wood = "#7a5530";
  w.loft(wood, [[-1.6, 0.5, 0.5], [1.5, 0.6, 0.6], [4.2, 0.95, 0.95, 0.1], [6.8, 1.4, 1.4, 0.2], [8.7, 1.3, 1.3, 0.15], [9.3, 0.7, 0.7, 0.1]], 7);
  w.loft(GEAR.iron, [[6.1, 1.42, 1.42, 0.18], [6.7, 1.5, 1.5, 0.2]], 7);
  for (const [y, a] of [[7.6, 0.4], [7.9, 2.5], [8.1, 4.6], [5.2, 1.5], [5.4, 3.6]] as const) w.cone(GEAR.iron, 0.3, 0.7, Math.sin(a) * 1.35, y, Math.cos(a) * 1.35 + 0.18, 5, [Math.cos(a) * HALF_PI, 0, -Math.sin(a) * HALF_PI]);
  b.rest.armR = -0.1;
  b.rest.bendR = -0.8;
  b.rest.tiltR = 0.75;
  b.rest.armL = -0.15;
  return { parts, animate: stooped(b, 0.18, 0.05), acts: true, getUp: BIPED_GET_UP };
}

/**
 * A Sea Imp (an Acolyte's Call Sea Imp): a small hunched sprite of sea-green skin, a potbelly, big finned ears and a fin
 * down its back, webbed claws and feet, a thin tail ending in a fin that lashes behind it, and wide glowing eyes over a
 * toothy grin. Built on the giant's joints but grown small (it stands about as high as a person's chest, hunched).
 */
function seaImp(top: THREE.Group): Rig {
  const parts: Part[] = [];
  const b = giant(top, parts, { ...USUAL, legs: 0.7, girth: 1.1, shoulders: 0.9, hips: 0.9, head: 1.15 }, 0.62);
  const skin = "#3fa89a";
  const dark = tone(skin, -0.14);
  const belly = "#a8dcc6";
  const fin = "#2f8f9a";
  const finEdge = "#7fe0d0";
  const claw = "#efe8d2";
  const eye = "#fff27a";
  // Short bowed legs and big webbed feet: three clawed toes with skin between them.
  for (const [thigh, shin, foot] of [[b.thighR, b.shinR, b.footR], [b.thighL, b.shinL, b.footL]] as const) {
    lowLeg(thigh, shin, skin);
    shin.ball(dark, 0.7, 0, 0.1, 0.4, 0, [1, 0.8, 0.8]);
    giantFoot(foot, skin, claw, 1.2, 2.5, true);
    foot.shape(fin, sym([[1.2, 0.05, 2.3], [0, 0.05, 2.3], [0.6, 0.05, 3.4], [0, 0.05, 3.4]]));
  }
  const t = b.torso;
  // A narrow chest over a round potbelly, hunched.
  const trunk: Ring[] = [[-0.6, 3.2, 2.4, 0.1], [1, 3.9, 3.1, 0.55], [2.6, 3.6, 3, 0.45], [4.4, 3.2, 2.5, 0.1], [6, 2.7, 2.1, -0.1], [6.8, 1.6, 1.4, -0.1]];
  t.loft(skin, trunk, 8);
  t.shape(belly, sym([[2.2, 0.6, 2.9], [2.5, 2.2, 3.4], [1.7, 3.8, 2.8], [0, 0.4, 3.3], [0, 2.2, 3.8], [0, 3.7, 3]]));
  // A fin down its back, a row of spines each shorter than the last, with a pale edge.
  for (const [y, h] of [[6.2, 2.4], [4.6, 2.9], [3, 2.8], [1.4, 2.2]] as const) {
    t.shape(fin, [[-0.25, y, -2.1], [0.25, y, -2.1], [-0.25, y - 1.3, -2.5], [0.25, y - 1.3, -2.5], [0, y + 0.3, -2.1 - h]]);
    t.shape(finEdge, [[-0.12, y + 0.2, -2.15 - h * 0.6], [0.12, y + 0.2, -2.15 - h * 0.6], [0, y + 0.3, -2.1 - h]]);
  }
  // The head, big for the body and pushed forward on a short neck.
  const h = b.head;
  h.joint.position.set(0, 6.2, 1.5);
  h.loft(skin, [[0.1, 2.3, 2.1, 0.7], [1.2, 3.0, 2.7, 0.5], [2.7, 3.1, 2.7, 0.15], [4, 2.5, 2.2, -0.05], [4.8, 1.2, 1.2, -0.1], [5.1, 0.4, 0.4, -0.1]], 8);
  // Great round glowing eyes under a heavy brow, a snub nose, and a wide grin of little teeth.
  for (const s of [-1, 1]) {
    h.shape(dark, [[s * 0.4, 3.9, 2.7], [s * 2.3, 3.5, 2.5], [s * 0.4, 3.45, 2.95], [s * 2.3, 3.0, 2.7]]);
    h.glowBall(eye, 0.7, s * 1.25, 2.95, 2.55);
    h.ball(OUTLINE, 0.26, s * 1.25, 2.95, 3.15);
    h.ball(dark, 0.22, s * 0.35, 1.75, 3.15);
  }
  h.box(OUTLINE, 3, 0.26, 0.3, 0, 1.0, 2.95);
  for (const x of [-1.1, -0.35, 0.4, 1.15]) h.cone(claw, 0.2, 0.55, x, 0.78, 3.02, 4, [Math.PI, 0, 0]);
  // Ears like great fins, out to either side and swept up and back, a pale edge along each, with a crest between.
  for (const s of [-1, 1]) {
    h.shape(fin, [[s * 2.6, 2.1, 0.3], [s * 2.6, 3.7, 0.3], [s * 2.6, 2.1, -0.3], [s * 2.6, 3.7, -0.3], [s * 6.6, 6.2, -0.4], [s * 5.4, 3.0, -0.4]]);
    h.shape(finEdge, [[s * 4.2, 4.6, -0.2], [s * 4.2, 4.8, -0.2], [s * 6.6, 6.2, -0.4], [s * 5.8, 4.6, -0.3]]);
  }
  h.shape(fin, [[-0.25, 4.4, 1.2], [0.25, 4.4, 1.2], [-0.25, 4.6, -1.8], [0.25, 4.6, -1.8], [0, 6.8, -0.5]]);
  // Thin arms to webbed claws, the three fingers spread with skin between.
  for (const arm of [b.armR, b.armL]) {
    arm.loft(skin, [[0.6, 0.95, 0.95], [-1.4, 0.8, 0.8], [-3.2, 0.7, 0.7], [-4.3, 0.85, 0.85]], 6);
    arm.shape(fin, sym([[1.1, -4.2, 0.2], [0, -4.2, 0.2], [1.4, -5.6, 0.9], [0, -5.9, 1.2]]));
    for (const x of [-0.9, 0, 0.9]) strut(arm, claw, [x * 0.5, -4.4, 0.2], [x * 1.1, -6.1, 0.9], 0.28, 0.06, 4);
  }
  // A thin tail with a fin on its end, lashing behind it.
  const tail = new Part(t.joint, 0, 0.4, -2.2);
  parts.push(tail);
  strut(tail, skin, [0, 0, 0], [0, -0.6, -3], 0.8, 0.55);
  strut(tail, skin, [0, -0.6, -3], [0, 0.4, -6], 0.55, 0.3);
  tail.shape(fin, [[-0.2, 0.4, -5.8], [0.2, 0.4, -5.8], [-0.2, -1.4, -7.4], [0.2, -1.4, -7.4], [0, 2.4, -7.6], [-0.2, 0.4, -8.4], [0.2, 0.4, -8.4]]);
  const walk = stooped(b, 0.32, 0.08);
  const animate = (a: Anim) => {
    walk(a);
    // It lashes its tail as it stands, and harder as it goes.
    tail.joint.rotation.set(a.lying ? 0.2 : 0.35 + Math.sin(a.t * 5) * 0.12, a.lying ? 0.4 : Math.sin(a.t * 3.4) * (0.35 + Math.abs(a.swing) * 0.4), 0);
  };
  return { parts, animate, acts: true, getUp: BIPED_GET_UP };
}

/**
 * A troll: tall, gaunt and stooped, its arms hanging to its knees and ending in claws; grey-green hide with
 * moss and stony warts on it, a long drooping nose, small yellow eyes, ears out to the sides and fangs up
 * from the jaw. A ragged hide round its hips and nothing in its hands.
 */
function troll(top: THREE.Group): Rig {
  const parts: Part[] = [];
  const b = giant(top, parts, { ...USUAL, legs: 1.15, girth: 0.9, shoulders: 1.1, hips: 0.95, head: 1 }, 1.18, -3.8);
  const skin = "#7f9474";
  const dark = tone(skin, -0.12);
  const moss = "#4e6a33";
  const wart = "#8d8a7a";
  const hide = "#6b5a3e";
  const nail = "#2f2a24";
  for (const [thigh, shin, foot] of [[b.thighR, b.shinR, b.footR], [b.thighL, b.shinL, b.footL]] as const) {
    thigh.loft(skin, [[-2.95, 0.9, 0.95], [-1.4, 1.05, 1.1], [0.2, 1.3, 1.3], [0.85, 0.95, 0.95]], 6);
    // Knobbled knees and stringy shins.
    shin.ball(dark, 0.85, 0, 0, 0.35);
    shin.loft(skin, [[-2.25, 0.75, 0.8], [-1, 0.9, 0.95, -0.1], [0.4, 0.85, 0.9]], 6);
    giantFoot(foot, skin, nail, 1.3, 2.8, true);
  }
  const t = b.torso;
  // A narrow waist, ribs up to a bony chest, and the shoulders high and humped behind.
  const trunk: Ring[] = [[-0.6, 2.75, 1.95], [1, 2.35, 1.7, 0.1], [3, 3.1, 2.2, 0.2], [4.8, 4, 2.4, -0.1], [5.9, 4.7, 2.55, -0.5], [6.7, 3.2, 2.1, -0.45], [7.3, 1.3, 1.2, 0.3]];
  t.loft(skin, trunk, 8);
  for (const y of [2.6, 3.4]) t.shape(dark, sym([[2.4, y, 1.75], [2.4, y + 0.22, 1.8], [1.1, y - 0.35, 2.25], [1.1, y - 0.13, 2.3]]));
  // Moss down its back and over a shoulder, and warts like little stones.
  t.shape(moss, sym([[2.6, 6.4, -2.55], [3.3, 5.5, -2.8], [1.8, 3.2, -2.3], [0, 6.8, -2.6], [0, 3, -2.4], [0, 5, -3.1]]));
  t.ball(moss, 1.2, -3.8, 6.3, -0.3, 0, [1.2, 0.55, 1.4]);
  for (const [x, y, z, r] of [[1.4, 5.6, -2.9, 0.42], [-1.1, 4.4, -2.65, 0.35], [2.2, 4.1, 1.9, 0.3], [-2.9, 5.4, 1.6, 0.34], [0.4, 6.3, -2.8, 0.3]] as const) t.ball(wart, r, x, y, z);
  // A ragged hide about the hips, a flap hanging before and behind.
  t.loft(hide, [[-1.5, 3.05, 2.2, 0.05], [-0.4, 2.95, 2.15], [0.5, 2.7, 2.0, 0.05]], 8);
  for (const s of [-1, 1]) t.shape(tone(hide, -0.05), [[-1.2, -1.2, s * 2.15], [1.2, -1.2, s * 2.15], [-1.1, -1.2, s * 1.9], [1.1, -1.2, s * 1.9], [-0.9, -3.6, s * 2.3], [0.7, -3.9, s * 2.3], [0, -3.4, s * 2.15]]);
  // The head, pushed out ahead on its neck.
  const h = b.head;
  h.joint.position.set(0, 6.7, 1.6);
  const skull: Ring[] = [[0.3, 1.9, 1.8, 0.75], [1.3, 2.55, 2.25, 0.45], [2.9, 2.6, 2.35, 0.05], [4.3, 2.3, 2.2, -0.2], [5.1, 1.45, 1.45, -0.3], [5.45, 0.5, 0.5, -0.3]];
  h.loft(skin, skull, 8);
  // A long nose drooping past the mouth, a ridge of brow, and small yellow eyes under it.
  h.shape(dark, sym([[0.55, 3.35, 2.3], [0.7, 2.4, 2.45], [0.35, 1.6, 3.5], [0, 1.15, 4.35], [0, 3.5, 2.55], [0, 1.9, 4.4]]));
  h.shape(dark, sym([[2.1, 3.65, 1.95], [2.0, 4.05, 1.9], [0.3, 3.75, 2.5], [0.3, 4.15, 2.4], [1.1, 3.55, 2.55]]));
  for (const s of [-1, 1]) h.glowBall("#ffc23a", 0.34, s * 1.05, 3.25, 2.25);
  // A wide slot of a mouth, and fangs up from the jaw.
  h.box(OUTLINE, 2.6, 0.24, 0.3, 0, 0.95, 2.4);
  for (const s of [-1, 1]) h.shape(GEAR.paper, [[s * 0.75, 0.75, 2.35], [s * 1.1, 0.75, 2.3], [s * 0.9, 0.75, 2.7], [s * 0.95, 1.65, 2.45]]);
  // Ears out to the sides and drooping, and a few hanks of mossy hair.
  for (const s of [-1, 1]) h.shape(tone(skin, -0.05), [[s * 2.4, 3.7, 0.2], [s * 2.4, 2.6, 0.2], [s * 2.4, 3.5, -0.6], [s * 4.3, 2.3, -0.9], [s * 4.1, 2.0, -0.7]]);
  for (const [x, z] of [[0, -0.4], [-1.1, -1.2], [1.1, -1.2], [0, -1.9]] as const) h.shape(moss, [[x - 0.45, 5.2, z + 0.3], [x + 0.45, 5.2, z + 0.3], [x, 5.45, z], [x + 0.2 * Math.sign(x || 1), 3.2, z - 1.6]]);
  // Long arms to the knee, knobbed at the elbow, and three-clawed hands.
  for (const arm of [b.armR, b.armL]) {
    arm.loft(skin, [[0.8, 1.05, 1.05], [0.1, 1.2, 1.2], [-1.8, 0.88, 0.92], [-3.4, 0.72, 0.76], [-3.95, 0.9, 0.9], [-5.6, 0.82, 0.84], [-6.7, 0.66, 0.68]], 6);
    arm.ball(wart, 0.32, 0, -3.8, -0.75);
    arm.loft(skin, [[-8.0, 0.65, 0.5, 0.15], [-7.4, 1.05, 0.85, 0.15], [-6.7, 0.75, 0.72]], 6);
    for (const [x, z] of [[-0.55, 0.45], [0, 0.6], [0.55, 0.45]] as const) arm.shape(nail, [[x - 0.2, -7.9, z - 0.2], [x + 0.2, -7.9, z - 0.2], [x, -7.9, z + 0.2], [x, -9.1, z + 0.45]]);
  }
  b.rest.armR = -0.1;
  b.rest.armL = -0.1;
  return { parts, animate: stooped(b, 0.42, 0.1), acts: true, getUp: BIPED_GET_UP };
}

/**
 * A guardian: a golem of sea-worn stone, only roughly a body. A great craggy boulder of a chest, hunched forward,
 * with boulders heaped up over each shoulder; a small blunt block of a head sunk low between them, no face but two
 * slits of cyan light; long arms of stacked stones ending in fists bigger than its head, hanging near the ground;
 * short stumps of legs on slab feet. A seam of cyan light glows out of its chest and along the joins of its stones,
 * and it is crusted with barnacles and patched with weed from the sea.
 */
function golem(top: THREE.Group): Rig {
  const parts: Part[] = [];
  const b = giant(top, parts, { ...USUAL, legs: 0.8, girth: 1.5, shoulders: 1.7, hips: 1.3, head: 1 }, 1.3, -3.0);
  const stone = "#8b9097";
  const pale = tone(stone, 0.1);
  const dark = tone(stone, -0.14);
  const weed = "#4f6b34";
  const shell = "#e2dccb";
  const glow = "#7fe3ff";
  // Stumps of legs: a block of a thigh, a boulder of a knee, a pillar of a shin, and a slab of a foot.
  for (const [thigh, shin, foot] of [[b.thighR, b.shinR, b.footR], [b.thighL, b.shinL, b.footL]] as const) {
    thigh.loft(stone, [[-2.8, 1.55, 1.6], [-1.2, 1.85, 1.9, 0.1], [0.7, 1.7, 1.75]], 5);
    shin.ball(dark, 1.25, 0, 0.1, 0.35, 0, [1, 0.85, 0.9]);
    shin.loft(stone, [[-2.4, 1.75, 1.8], [-1, 1.55, 1.6], [0.2, 1.3, 1.35]], 5);
    foot.box(dark, 3.6, 1.3, 4.4, 0, 0.6, 0.9);
    foot.box(stone, 3.2, 0.7, 1.6, 0, 1.35, 1.9, [0.25, 0, 0]);
  }
  // The trunk: a craggy boulder, broad and deep, its front pushed out like a cliff.
  const t = b.torso;
  t.loft(stone, [[-0.9, 3.8, 3.0, 0.1], [1, 4.6, 3.5, 0.35], [3.3, 5.6, 3.9, 0.55], [5.3, 6.0, 3.6, 0.2], [6.7, 4.6, 3.0, -0.3], [7.5, 2.4, 2.0, -0.5]], 6);
  // Stones set into it: slabs over the chest and the belly, a great one over the back.
  t.box(pale, 3.6, 2.6, 1.2, -1.6, 4.6, 3.75, [0.1, -0.25, 0.08]);
  t.box(pale, 3.4, 2.4, 1.1, 1.8, 4.4, 3.8, [0.05, 0.3, -0.1]);
  t.box(dark, 4.2, 2.2, 1.0, 0, 1.2, 3.4, [-0.15, 0, 0.05]);
  t.box(dark, 6.4, 4.6, 1.4, 0, 4.5, -3.4, [-0.15, 0, 0.04]);
  // Boulders heaped over each shoulder, and one more across the top of the back.
  for (const s of [-1, 1]) {
    t.ball(stone, 2.5, s * 4.7, 6.6, -0.2, 0, [1, 0.85, 1]);
    t.ball(pale, 1.5, s * 3.4, 7.7, -1.3, 0, [1.1, 0.8, 1]);
  }
  t.ball(dark, 2.0, 0, 7.4, -1.8, 0, [1.4, 0.7, 1]);
  // The seam of light: a core glowing out of a crack in the chest, and thin lines of it along the joins.
  // The core is a piece of its own, riding on the chest, so an effect can find it apart from the seams (Figure.glowAt).
  const gem = new Part(t.skin);
  gem.fluff = true;
  gem.glowTag = "gem";
  parts.push(gem);
  gem.glowBall(glow, 0.85, 0, 4.4, 4.15);
  t.glowBox(glow, 0.22, 2.4, 0.2, 0.05, 3.1, 4.05, [0, 0, 0.25]);
  t.glowBox(glow, 1.8, 0.16, 0.2, -1.3, 4.0, 4.05, [0, 0, -0.35]);
  t.glowBox(glow, 1.5, 0.16, 0.2, 1.3, 5.0, 4.0, [0, 0, 0.3]);
  // From the sea: barnacles crusted over a shoulder and the back, and weed hanging off the other.
  for (const [x, y, z, r] of [[4.2, 7.9, 1.2, 0.42], [5.1, 7.4, 1.6, 0.34], [3.6, 7.0, 2.0, 0.3], [-1.6, 6.2, -3.9, 0.36], [-0.6, 5.4, -4.0, 0.3], [1.4, 3.2, -4.0, 0.32], [-2.8, 1.6, 3.4, 0.3]] as const) {
    t.cone(shell, r, r * 1.1, x, y, z, 6);
  }
  t.ball(weed, 1.4, -4.6, 7.7, 0.3, 0, [1.3, 0.4, 1.3]);
  for (const [x, z] of [[-5.6, 1.2], [-4.8, 1.9], [-3.7, 1.6]] as const) t.shape(weed, [[x - 0.3, 7.6, z], [x + 0.3, 7.6, z], [x, 7.6, z - 0.4], [x + 0.2, 4.6, z + 0.5]]);
  // The head: a small blunt block of stone sunk low and forward between the shoulders, a ledge of brow over two
  // slits of light, and no more face than that.
  const h = b.head;
  h.joint.position.set(0, 6.4, 2.2);
  h.loft(stone, [[0, 1.9, 1.7, 0.2], [1.3, 2.2, 1.9, 0.15], [2.5, 1.9, 1.7, 0], [3.1, 1.1, 1.1, -0.1]], 5);
  h.shape(dark, sym([[2.0, 2.05, 1.5], [2.1, 2.55, 1.4], [0, 2.15, 2.25], [0, 2.7, 2.1], [1.0, 1.9, 2.15]]));
  h.glowTag = "eyes";
  for (const s of [-1, 1]) h.glowBox(glow, 0.8, 0.24, 0.2, s * 0.85, 1.6, 1.98, [0, 0, s * -0.12]);
  // Long arms of stacked stones, the elbows boulders, ending in fists bigger than its head.
  for (const arm of [b.armR, b.armL]) {
    arm.ball(stone, 1.6, 0, -0.4, 0, 0, [1, 1.1, 1]);
    arm.loft(dark, [[-0.6, 1.2, 1.2], [-2.4, 1.0, 1.05]], 5);
    arm.ball(stone, 1.25, 0, -3.0, 0.1, 0, [1, 0.9, 1]);
    arm.loft(stone, [[-3.6, 1.25, 1.3], [-4.6, 1.5, 1.5], [-5.6, 1.3, 1.35]], 5);
    arm.glowBox(glow, 0.15, 0.16, 2.2, 0, -3.0, 0, [0, 0, 0]);
    arm.box(stone, 2.7, 2.6, 2.7, 0, -6.9, 0.25, [0.12, 0.25, 0.05]);
    arm.box(pale, 2.0, 0.9, 1.0, 0, -6.4, 1.6, [0.12, 0.25, 0.05]);
  }
  b.rest.armR = -0.15;
  b.rest.armL = -0.15;
  return { parts, animate: stooped(b, 0.32, 0.12), acts: true, getUp: BIPED_GET_UP };
}

// ---------- creatures ----------

/** Rings for a loft lying along z, nose toward +z: each its z, half-width, half-height, and how high its middle is. */
type Span = readonly [z: number, rx: number, ry: number, up?: number];

/**
 * A faceted tube lying along z through `spans` (see Span): a body, a snout, a tail. Its flat faces are under
 * and over it and to each side. `pitch` tips its +z end up (and its -z end down), from (x, y, z).
 */
function lengthwise(part: Part, color: string, spans: readonly Span[], sides = 8, x = 0, y = 0, z = 0, pitch = 0) {
  part.loft(color, spans.map(([sz, rx, ry, up = 0]): Ring => [sz, rx, ry, -up]), sides, x, y, z, [HALF_PI - pitch, 0, 0]);
}

/**
 * A hide of fur over part of a lengthwise loft: between `z0` and `z1`, round it from angle `a0` to `a1`
 * (radians from straight up, toward +x), `by` outside it. A dark stripe down a back, a pale belly, frost.
 */
function pelt(part: Part, color: string, spans: readonly Span[], z0: number, z1: number, a0: number, a1: number, by = 0.14) {
  const pts: Pt[] = [];
  for (let i = 0; i <= 4; i++) {
    const z = z0 + ((z1 - z0) * i) / 4;
    const r = ringAt(spans as readonly Ring[], z);
    for (let j = 0; j <= 4; j++) {
      const a = a0 + ((a1 - a0) * j) / 4;
      pts.push([Math.sin(a) * (r.rx + by), r.dz + Math.cos(a) * (r.rz + by), z]);
    }
  }
  part.shape(color, pts);
}

/** A tapered, faceted rod from `a` to `b`: a bone, a post, a crossbar. */
function strut(part: Part, color: string, a: Pt, b: Pt, ra: number, rb = ra, sides = 6) {
  const along = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = along.length();
  const turn = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.normalize()));
  part.loft(color, [[0, ra, ra], [len, rb, rb]], sides, a[0], a[1], a[2], [turn.x, turn.y, turn.z]);
}

/** A flat pill `rx` by `ry` and `depth` thick, facing +z before `rot`: a shine, a stitched mouth. */
function spot(part: Part, color: string, rx: number, ry: number, depth: number, x: number, y: number, z: number, rot?: Rot) {
  const pts: Pt[] = [];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    for (const d of [-depth / 2, depth / 2]) pts.push([Math.cos(a) * rx, Math.sin(a) * ry, d]);
  }
  part.shape(color, pts, x, y, z, rot);
}

/**
 * The four-legged gait a wolf and a bear share. `across` is half the body's width, `tall` the back's height,
 * and `stoop` how far (radians) the head is carried nose-down: a wolf's, low and growling. `paws`, for a beast that
 * swipes (see CLAW, FLURRY): its forepaws, right then left, each with the point at its claws' tips and the swoosh
 * they leave. A single swipe is the right's.
 */
function fourLegs(top: THREE.Group, legs: Part[], head: Part, tail: Part | null, across: number, tall: number, stoop = 0, paws: Paw[] = []) {
  const pose = (a: Anim) => {
    if (a.getUp) {
      // On its belly, the forelegs out in front and the hind legs tucked forward beside it, the head up.
      top.rotation.set(0, 0, 0);
      top.position.set(0, 1.4 - legs[0].joint.position.y, 0);
      for (const leg of legs) {
        const fore = leg.joint.position.z > 0;
        leg.joint.rotation.set(fore ? -HALF_PI : -HALF_PI * 0.85, 0, fore ? 0 : Math.sign(leg.joint.position.x) * 0.35);
      }
      head.joint.rotation.set(stoop * 0.5 - 0.15, 0, 0);
      if (tail) tail.joint.rotation.y = 0;
      return;
    }
    if (a.lying) {
      // On its side.
      top.rotation.set(0, 0, HALF_PI);
      top.position.set(tall * 0.55, across, 0);
      for (const leg of legs) leg.joint.rotation.set(0, 0, 0);
      head.joint.rotation.set(0, 0, 0);
      return;
    }
    if (a.act?.kind === "breathe") {
      // Drawing breath with its front lifted and head thrown back, then braced and leant in, head thrust out and down,
      // trembling as the breath pours out. The forelegs splay a little to brace it.
      const t = a.act.t;
      const rear = along(BREATHE.rear, t);
      const behind = -Math.min(...legs.map((leg) => leg.joint.position.z));
      const hips = legs[0].joint.position.y;
      const shake = along(BREATHE.shake, t) * Math.sin(t * 50) * 0.035;
      const brace = Math.max(0, along(BREATHE.step, t));
      top.rotation.set(-rear, 0, shake * 0.4);
      top.position.set(0, (a.breath + 1) * 0.06 + Math.max(0, behind * Math.sin(rear) + hips * (1 - Math.cos(rear))), along(BREATHE.step, t) * STRIDE * 0.5 * a.scale);
      for (const leg of legs) {
        const fore = leg.joint.position.z > 0;
        const side = Math.sign(leg.joint.position.x) || 1;
        leg.joint.rotation.set(fore ? -rear * 0.6 - brace * 0.25 : rear + brace * 0.15, 0, fore ? -side * brace * 0.18 : 0);
      }
      head.joint.rotation.set(stoop + rear + along(BREATHE.head, t) + shake, shake * 0.5, 0);
      if (tail) tail.joint.rotation.set(0, 0, 0);
      return;
    }
    if (a.act?.kind === "flare") {
      // Hunkered down, legs splayed out wide and fore and hind spread apart, the body sunk between them (by as much as
      // they lower the hips) and the head held low, trembling; then sprung up stiff-legged, legs flung out, head up.
      const t = a.act.t;
      const crouch = along(FLARE.crouch, t);
      const splay = along(FLARE.splay, t);
      const hips = legs[0].joint.position.y;
      const shake = along(FLARE.shake, t) * Math.sin(t * 60) * 0.05;
      const out = splay * 0.6;
      const spread = splay * 0.5;
      const sunk = hips * (1 - Math.cos(out) * Math.cos(spread)) * Math.max(0, Math.min(1, crouch + 0.6));
      top.rotation.set(shake * 0.3, 0, shake);
      top.position.set(shake * 0.4, (a.breath + 1) * 0.06 - sunk + Math.max(0, -crouch) * hips * 0.45, 0);
      for (const leg of legs) {
        const fore = leg.joint.position.z > 0;
        const side = Math.sign(leg.joint.position.x) || 1;
        leg.joint.rotation.set(fore ? -spread : spread, 0, -side * out);
      }
      head.joint.rotation.set(stoop + along(FLARE.head, t) + shake, shake * 0.6, 0);
      if (tail) tail.joint.rotation.set(Math.max(0, -crouch) * -0.6, 0, 0);
      return;
    }
    if (a.act?.kind === "howl") {
      // Sat back on its haunches (lifted as it tips, so the hind feet stay on the ground), forelegs reaching a little,
      // the head thrown right up at the sky and trembling as it holds the note.
      const t = a.act.t;
      const rear = along(HOWL.rear, t);
      const behind = -Math.min(...legs.map((leg) => leg.joint.position.z));
      const hips = legs[0].joint.position.y;
      top.rotation.set(-rear, 0, 0);
      top.position.set(0, (a.breath + 1) * 0.06 + behind * Math.sin(rear) + hips * (1 - Math.cos(rear)), 0);
      for (const leg of legs) leg.joint.rotation.set(leg.joint.position.z > 0 ? -rear * 0.6 : rear, 0, 0);
      const shake = along(HOWL.shake, t) * Math.sin(t * 55) * 0.04;
      head.joint.rotation.set(stoop + rear + along(HOWL.head, t) + shake, 0, shake * 0.5);
      if (tail) tail.joint.rotation.set(0, 0, 0);
      return;
    }
    if (paws.length > 0 && a.act && CLAW_ACTS.has(a.act.kind)) {
      // Reared back on the hind legs (lifted as it tips, so their feet stay on the ground), a paw (or both) raised and raked down.
      const t = a.act.t;
      const kind = a.act.kind;
      const blow = kind === "flurry" ? FLURRY : kind === "rake" ? RAKE : kind === "roar" ? ROAR : CLAW;
      const rear = along(blow.rear, t);
      const behind = -Math.min(...legs.map((leg) => leg.joint.position.z));
      const hips = legs[0].joint.position.y;
      top.rotation.set(-rear, 0, 0);
      top.position.set(0, (a.breath + 1) * 0.06 + behind * Math.sin(rear) + hips * (1 - Math.cos(rear)), along(blow.step, t) * STRIDE * 0.5 * a.scale);
      for (const leg of legs) {
        const i = paws.findIndex((p) => p.leg === leg);
        const swing = kind === "flurry" ? FLURRY.paws[i] : i === 0 && kind === "claw" ? CLAW : i === 0 && kind === "rake" ? RAKE : undefined;
        const side = Math.sign(leg.joint.position.x) || 1;
        if (swing) leg.joint.rotation.set(along(swing.lift, t), 0, -side * along(swing.sweep, t));
        // A foreleg not swiping comes up off the ground with the rest of the front, reaching a little; the hind legs stay upright.
        else leg.joint.rotation.set(leg.joint.position.z > 0 ? -rear * 0.8 : rear, 0, 0);
      }
      // The head kept on the target as the body rears (turned down by as much as it tips up), and dipped into each blow.
      // A roar shakes the head as it bellows.
      const shake = kind === "roar" && t > ROAR.shake[0] && t < ROAR.shake[1] ? Math.sin(t * 46) * 0.07 : 0;
      head.joint.rotation.set(stoop + rear + along(blow.head, t) + shake, shake * 0.6, 0);
      if (tail) tail.joint.rotation.set(0, 0, 0);
      return;
    }
    top.rotation.set(-a.strike * 0.3, 0, 0);
    top.position.set(0, (a.breath + 1) * 0.06 + a.strike * 1.2, 0);
    // (Every turn of a joint is set, not one of them: getting up from a fall, it is eased back from however it lay.)
    legs.forEach((leg, i) => leg.joint.rotation.set((i === 0 || i === 3 ? 1 : -1) * a.swing * 0.7, 0, 0));
    head.joint.rotation.set(stoop + a.breath * 0.04 + a.strike * 0.35, 0, 0);
    if (tail) tail.joint.rotation.set(0, Math.sin(a.t * 3.1) * 0.3, 0);
  };
  return (a: Anim) => {
    pose(a);
    paws.forEach((paw, i) => clawTrail(top, paw, i, a));
  };
}

/**
 * A beast's leg rings (top first) with its top rounded off into a dome, a haunch or a shoulder: a flat-cut top
 * showed its square edge wherever the leg stood out past the body.
 */
function domed(rings: Ring[]): Ring[] {
  const [y, rx, rz, dz = 0] = rings[0];
  const h = Math.min(rx, rz) * 0.9;
  return [[y + h, rx * 0.2, rz * 0.2, dz], [y + h * 0.8, rx * 0.62, rz * 0.62, dz], [y + h * 0.45, rx * 0.9, rz * 0.9, dz], ...rings];
}

/** A forepaw a beast swipes with (see fourLegs): the leg, where its claws' tips are on it, and the swoosh they leave. */
interface Paw {
  leg: Part;
  tip: THREE.Vector3;
  swoosh: ReturnType<typeof makeSwoosh>;
}

/** A forepaw to swipe with: the swoosh is made now, with the figure, so it is put away with it. */
function pawOf(leg: Part, tip: THREE.Vector3): Paw {
  return { leg, tip, swoosh: makeSwoosh() };
}

const pawAt = { shoulder: new THREE.Vector3(), claws: new THREE.Vector3() };
/**
 * The swoosh behind a swiping paw's claws, tracked each frame from the shoulder (what the paw turns about) to the
 * claws' tips, in the frame `top` hangs in (the figure's own units, as a held weapon's). `which` paw: 0 the right.
 */
function clawTrail(top: THREE.Group, paw: Paw, which: number, a: Anim) {
  const root = top.parent;
  if (!root) return;
  if (!paw.swoosh.mesh.parent) root.add(paw.swoosh.mesh);
  if (a.lying || a.getUp) return paw.swoosh.hide();
  // Only the rakes down leave one, not the paw going up.
  const t = a.act?.t ?? 0;
  const swiping =
    a.act?.kind === "claw" ? which === 0 && t >= CLAW.rake[0] && t <= CLAW.rake[1]
    : a.act?.kind === "rake" ? which === 0 && t >= RAKE.rake[0] && t <= RAKE.rake[1]
    : a.act?.kind === "flurry" ? FLURRY_BLOWS.some((h, n) => n % 2 === which && t >= h - FLURRY.trail[0] && t <= h + FLURRY.trail[1])
    : false;
  if (swiping) paw.swoosh.tint(SWOOSH_TINT[a.act!.kind]!.color, SWOOSH_TINT[a.act!.kind]!.bright);
  // (`track` keeps copies of what it is given.)
  paw.swoosh.track(a.t, placeIn(paw.leg.joint, ORIGIN, pawAt.shoulder, root), placeIn(paw.leg.joint, paw.tip, pawAt.claws, root), swiping);
}

const ORIGIN = new THREE.Vector3();
const chainOf = new THREE.Matrix4();
/** Where `at`, a point in `frame`, is in the frame of `root`, one of the joints it hangs from. */
function placeIn(frame: THREE.Object3D, at: THREE.Vector3, out: THREE.Vector3, root: THREE.Object3D) {
  chainOf.identity();
  for (let joint: THREE.Object3D | null = frame; joint && joint !== root; joint = joint.parent) {
    joint.updateMatrix();
    chainOf.premultiply(joint.matrix);
  }
  return out.copy(at).applyMatrix4(chainOf);
}

/** A number from 0 to 1 that is the same every time for the same `i` and `salt`: where a tuft of fur falls. */
const jitter = (i: number, salt: number) => {
  const s = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/**
 * A spike of ragged fur standing off a hide at `at`: it points along `out` (x and y, outward from the body),
 * `len` long, swept back toward -z by `back`, `w` wide at its root. Its root is sunk into the hide.
 */
function tuft(part: Part, color: string, at: Pt, out: readonly [number, number], len: number, w: number, back: number) {
  const [x, y, z] = at;
  const n = Math.hypot(out[0], out[1]) || 1;
  const ox = out[0] / n;
  const oy = out[1] / n;
  const base: Pt = [x - ox * 0.25, y - oy * 0.25, z];
  part.shape(color, [
    [base[0] + oy * w, base[1] - ox * w, z + w * 0.6],
    [base[0] - oy * w, base[1] + ox * w, z + w * 0.6],
    [base[0], base[1], z - w * 0.8],
    [x + ox * len, y + oy * len, z - back],
  ]);
}

/**
 * What years of fighting have done to a beast's coat and hide (any four-legged beast could take them, as the wolf does).
 * Each is optional and they go together or apart.
 */
interface BeastMarks {
  /** Its coat is matted: ragged clumps of fur hang off its flanks, belly and haunches, and the hackles are patchy. */
  matted?: boolean;
  /** The colour of old scars: pale slashes across its flank and haunch and over the bridge of its snout. */
  scars?: string;
  /** One ear torn: a stump of it, and the rest of it hanging in a ragged shred beside. */
  tornEar?: boolean;
}

/**
 * A wolf, nose toward +z. `ember` is the fire in an Ember Hound: it shows through cracks down its back and lights
 * its mouth. `mangy` is the Pack Leader's: a heavier build, most of all in the chest and shoulders, with thicker
 * legs and a broader head, a mane of spikes round the neck and taller hackles the length of its back. `marks` are
 * the Scarred Wolf's: a matted coat, scars and a torn ear (BeastMarks).
 */
function wolf(top: THREE.Group, fur = "#7d8793", dark = "#59616c", eye = "#ffd23f", ember?: string, mangy = false, marks: BeastMarks = {}): Rig {
  const parts: Part[] = [];
  const part = (parent: THREE.Object3D, x: number, y: number, z: number) => (parts[parts.length] = new Part(parent, x, y, z));
  const body = part(top, 0, 0, 0);
  // Lean hips, a tucked belly and a deep chest, a ruff of paler fur at the shoulders; dark down the back and under.
  // A mangy one is broader all through, and most of all in the chest and shoulders (from about the middle forward).
  const bulk = (spans: Span[], wide: number, deep: number): Span[] => {
    if (!mangy) return spans;
    const front = (z: number) => Math.min(1, Math.max(0, (z + 1) / 4));
    return spans.map(([z, rx, ry, up]) => [z, rx * (wide + front(z) * 0.18), ry * (deep + front(z) * 0.12), up] as const);
  };
  const trunk = bulk([[-5.1, 1.2, 1.2, 6.9], [-4.4, 1.95, 1.85, 6.6], [-2.6, 2, 1.7, 6.6], [-0.6, 2.1, 1.95, 6.45], [1.6, 2.4, 2.35, 6.4], [3.4, 2.35, 2.3, 6.55], [4.5, 1.5, 1.6, 6.8]], 1.15, 1.08);
  const ruff = bulk([[0.9, 2.3, 2.25, 6.5], [2.3, 2.7, 2.6, 6.6], [3.9, 2.6, 2.5, 6.85], [4.9, 1.8, 1.9, 7.2]], 1.22, 1.15);
  lengthwise(body, fur, trunk);
  lengthwise(body, tone(fur, 0.05), ruff);
  pelt(body, dark, trunk, -4.3, 1.2, -0.7, 0.7, 0.12);
  pelt(body, dark, trunk, -3.2, 1.2, Math.PI - 0.7, Math.PI + 0.7, 0.1);
  // Loose fur rides on its own parts (see Part.fluff), on whatever it grows from.
  const fluff = (on: Part) => {
    const coat = part(on.joint, 0, 0, 0);
    coat.fluff = true;
    return coat;
  };
  if (mangy) {
    const coat = fluff(body);
    // The mane: a collar of spikes round the neck, swept back over the shoulders.
    for (const [z, len, salt] of [[4.5, 1.6, 5], [3.6, 1.9, 6]] as const) {
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI + (i + 0.5 + (salt === 6 ? 0.5 : 0)) * ((Math.PI * 2) / 10);
        // Not under the throat, where it would bury the forelegs.
        if (Math.abs(a) > 2.5) continue;
        const l = len * (0.75 + jitter(i, salt) * 0.5) * (Math.abs(a) < 1.2 ? 1 : 0.8);
        tuft(coat, i % 3 === 1 ? dark : tone(fur, 0.05 + (i % 2) * 0.04), onHide(ruff, z, a), [Math.sin(a), Math.cos(a)], l, 0.5, 1.6 + jitter(i, salt + 10) * 0.5);
      }
    }
  }
  if (marks.matted) {
    // Clumps of matted fur hanging off the flanks and haunches in rows, long and short by turns, dark and dull by turns,
    // none under the belly where the forelegs are, and a few more along the spine.
    const coat = fluff(body);
    for (const [z, rowSalt] of [[-4.2, 1], [-2.7, 2], [-1.1, 3], [0.5, 4], [2, 5], [3.4, 6]] as const) {
      const spans = z > 0.9 ? ruff : trunk;
      for (const s of [-1, 1]) {
        for (const a of [0.85, 1.35, 1.9, 2.35]) {
          const k = jitter(rowSalt * 7 + a * 10, s + 3);
          if (k < 0.2) continue;
          const turn = s * (a + (k - 0.5) * 0.3);
          const long = 1.1 + k * 1.5;
          tuft(coat, k > 0.55 ? dark : tone(fur, -0.08), onHide(spans, z - k * 0.4, turn, -0.15), [Math.sin(turn), Math.cos(turn) - 0.4], long, 0.55 + k * 0.3, 1.2 + k * 1.3);
        }
      }
    }
  }
  // Old scars: three pale slashes slanting across the near flank and one across the far haunch, healed hard and bald.
  if (marks.scars) {
    const slash = (z: number, a: number, run: number, turn: number) => {
      const edge = (by: number): Pt[] => [onHide(trunk, z, a, by), onHide(trunk, z + 0.28, a, by), onHide(trunk, z - run, a + turn, by), onHide(trunk, z - run + 0.28, a + turn, by)];
      body.shape(marks.scars!, [...edge(0.15), ...edge(-0.1)]);
    };
    for (const [i, z] of [-0.2, 0.6, 1.4].entries()) slash(z, 1.15 + i * 0.07, 2.2, 0.8);
    slash(-3.2, -1.3, 1.7, -0.7);
  }
  // The hackles up, a crest of spiky fur from the nape back over the shoulders, tallest at the withers.
  // A mangy one's run the length of its back to the hips, and stand taller.
  for (let i = 0; i < (mangy ? 13 : 9); i++) {
    const z = 4.6 - i * 0.75;
    const r = ringAt((z > 0.9 ? ruff : trunk) as readonly Ring[], z);
    const rise = Math.max(0.7, 2.3 - Math.abs(z - 2.2) * 0.42) * (mangy ? 1.3 : 1);
    for (const s of i % 2 ? [-1, 1] : [0]) {
      const x = s * 0.7;
      const y = r.dz + r.rz - 0.4 - Math.abs(x) * 0.35;
      body.shape(i % 2 ? dark : tone(fur, 0.05), [[x - 0.65, y, z + 0.6], [x + 0.65, y, z + 0.6], [x, y, z - 0.6], [x + s * 0.45, y + rise, z - 0.75]]);
    }
  }
  if (ember) {
    // Cracks in the hide either side of the spine, slanting one way and then the other, and coals at the root of the tail.
    for (let i = 0; i < 7; i++) {
      const z = 4.1 - i * 1.3;
      const spans = z > 0.9 ? ruff : trunk;
      for (const s of [-1, 1]) {
        const a = s * (0.62 + (i % 2) * 0.3);
        body.glowBox(ember, 0.17, 0.5, 1.9 - (i % 3) * 0.3, ...onHide(spans, z, a, 0), [0, s * (i % 2 ? 0.75 : -0.55), -a]);
      }
    }
    for (const s of [-1, 1]) body.glowBall(ember, 0.3, ...onHide(trunk, -4.3, s * 0.5, 0.05));
  }
  // Head down, snarling (see fourLegs' stoop).
  const head = part(top, 0, 7.7, 4.4);
  // A mangy one's is heavier: broader across the skull and jaw.
  if (mangy) head.skin.scale.set(1.15, 1.08, 1.05);
  // A long skull, a dark tapering snout with a black nose, ears pinned back, bright eyes, and bared fangs.
  lengthwise(head, fur, [[-0.6, 1.6, 1.6, 1], [0.5, 2.25, 2.1, 0.95], [1.9, 2.25, 1.95, 0.85], [3, 1.7, 1.5, 0.55], [3.5, 1, 0.95, 0.35]]);
  lengthwise(head, dark, [[2.3, 1.3, 1.1, 0.2], [4, 1.08, 0.9, 0.05], [5.15, 0.8, 0.65, -0.05], [5.5, 0.45, 0.42, -0.05]]);
  head.ball(OUTLINE, 0.5, 0, 0.5, 5.4, 0, [1.15, 0.8, 0.9]);
  for (const s of [-1, 1]) {
    if (marks.tornEar && s === 1) {
      // The torn one: the ear stops at a stump, and a ragged strip of it hangs on beside, its tip bent back.
      head.shape(dark, [[0.6, 2.4, -0.2], [2.2, 2.4, -0.2], [1.4, 2.4, 1], [1.35, 2.6, -0.7], [1.5, 3.3, -0.9]]);
      head.shape(tone(dark, 0.06), [[1.7, 2.4, -0.2], [2.3, 2.4, -0.2], [2, 2.5, 0.6], [2.2, 3.8, -1.2]]);
    } else head.shape(dark, [[s * 0.6, 2.4, -0.2], [s * 2.2, 2.4, -0.2], [s * 1.4, 2.4, 1], [s * 1.35, 2.6, -0.7], [s * 1.7, 4.2, -1.1]]);
    head.glowBall(eye, 0.44, s * 1.25, 1.5, 3.05);
    // Upper fangs over the lip, and the lower ones up from the jaw.
    head.shape(GEAR.paper, [[s * 0.45, -0.5, 4.3], [s * 0.85, -0.5, 4.3], [s * 0.65, -0.5, 4.75], [s * 0.68, -1.5, 4.5]]);
    head.shape(GEAR.paper, [[s * 0.4, -1.3, 3.7], [s * 0.75, -1.3, 3.7], [s * 0.58, -1.3, 4.05], [s * 0.6, -0.65, 3.85]]);
  }
  // The jaw dropped a little, the dark of the mouth showing between.
  lengthwise(head, OUTLINE, [[2.6, 0.85, 0.3, -0.85], [4.7, 0.6, 0.25, -0.9]], 6);
  if (ember) head.glowBox(ember, 1.3, 0.34, 1.9, 0, -0.86, 3.6);
  lengthwise(head, dark, [[2.4, 1, 0.5, -1.15], [4.4, 0.78, 0.38, -1.25], [4.9, 0.5, 0.28, -1.22]], 6);
  // A scar slanting across the bridge of the snout, and another down through the brow over the eye.
  if (marks.scars) {
    const edge = (by: number): Pt[] => [[-0.7, 1.1 + by, 3.1], [-0.35, 1.1 + by, 3.1], [0.7, 0.9 + by, 4.3], [1.05, 0.9 + by, 4.3]];
    head.shape(marks.scars, [...edge(0.12), ...edge(-0.12)]);
    head.shape(marks.scars, [[-1.45, 2.3, 2.3], [-1.15, 2.3, 2.3], [-1.6, 1.4, 3.1], [-1.3, 1.4, 3.1], [-1.2, 2.15, 2.2], [-0.9, 2.15, 2.2], [-1.35, 1.25, 3], [-1.05, 1.25, 3]]);
  }
  // The lip curled back off the teeth: wrinkles over the snout.
  for (const z of [3.2, 3.75]) head.shape(tone(dark, -0.08), sym([[0.85, 0.85, z], [0.85, 0.85, z + 0.22], [0, 1.25, z], [0, 1.25, z + 0.22]]));
  const tail = part(top, 0, 7.6, -4.8);
  // A brush hanging down and back, dark at its tip.
  lengthwise(tail, fur, [[0.6, 0.6, 0.6], [-0.6, 0.85, 0.85], [-2.4, 1.05, 1], [-3.6, 0.9, 0.85]], 6, 0, 0, 0, 0.61);
  lengthwise(tail, dark, [[-3.3, 0.96, 0.9], [-4.6, 0.7, 0.66], [-5.2, 0.2, 0.2]], 6, 0, 0, 0, 0.61);
  const legs = [[-1.5, 3], [1.5, 3], [-1.5, -3.6], [1.5, -3.6]].map(([x, z]) => {
    const fore = z > 0;
    const leg = part(top, x * (mangy ? (fore ? 1.3 : 1.05) : 1), 4.6, z);
    // A mangy one's are thicker, the forelegs most (see bulk).
    if (mangy) leg.skin.scale.set(fore ? 1.35 : 1.15, 1, fore ? 1.25 : 1.15);
    // The hind legs bend back at the hock.
    const rings: Ring[] = z > 0 ? [[1.2, 1.05, 1.2, 0.1], [-0.6, 0.88, 0.98, 0.05], [-2.6, 0.68, 0.72, 0.05], [-3.9, 0.62, 0.68, 0.1]] : [[1.4, 1.2, 1.55, -0.25], [-0.6, 0.98, 1.12, -0.4], [-2.3, 0.66, 0.75, -0.6], [-3.1, 0.58, 0.66, -0.45], [-3.9, 0.62, 0.68, -0.15]];
    leg.loft(dark, domed(rings), 6);
    leg.shape(tone(dark, -0.06), sym([[0.72, -4.6, -0.55], [0.82, -4.6, 0.7], [0.5, -4.6, 1.35], [0, -4.6, 1.5], [0.58, -3.7, -0.5], [0.58, -3.8, 0.4], [0, -4, 1.2]]));
    return leg;
  });
  return { parts, animate: fourLegs(top, legs, head, tail, mangy ? 3.2 : 2.6, 9, 0.3), getUp: BEAST_GET_UP, howls: true, breathes: true, flares: true };
}

/**
 * A tuft of fur lying back over a lengthwise loft (see Span): a short wedge rooted at `z`, `a` round it (radians from
 * straight up, toward +x), its point `long` further back toward -z, raised only a little off the fur.
 */
function furTuft(part: Part, color: string, spans: readonly Span[], z: number, a: number, long: number) {
  const on = (turn: number, by: number, along: number): Pt => {
    const r = ringAt(spans as readonly Ring[], along);
    return [Math.sin(turn) * (r.rx + by), r.dz + Math.cos(turn) * (r.rz + by), along];
  };
  part.shape(color, [on(a - 0.14, -0.1, z), on(a + 0.14, -0.1, z), on(a, 0.3, z - long * 0.35), on(a, 0.1, z - long)]);
}

/**
 * A bear on all fours: heavier than the wolf, with a hump at the shoulders, round ears, a pale muzzle and
 * thick clawed legs. `mane` is the Great Bear's: tufts of slightly darker fur lying back along its body from the shoulders over the rump. `claw` is the colour of its claws (a Snow Bear's are dark against its white).
 */
function bear(top: THREE.Group, fur = "#7a5232", dark = "#4f3420", muzzle = "#b98a5a", eye = "#f2a33a", mane?: string, claw: string = GEAR.paper): Rig {
  const parts: Part[] = [];
  const part = (parent: THREE.Object3D, x: number, y: number, z: number) => (parts[parts.length] = new Part(parent, x, y, z));
  const body = part(top, 0, 0, 0);
  // A barrel of a body rising to the hump over the shoulders, darker underneath, and a stub of a tail.
  const trunk: Span[] = [[-6, 1.7, 1.7, 7.9], [-5.1, 3, 2.95, 7.7], [-2.8, 3.6, 3.35, 7.6], [-0.2, 3.65, 3.55, 7.85], [1.6, 3.55, 4.1, 8.5], [3.4, 3.25, 3.7, 8.3], [4.7, 2.5, 2.6, 8.6]];
  lengthwise(body, fur, trunk);
  pelt(body, dark, trunk, -4.6, 3.2, Math.PI - 0.75, Math.PI + 0.75, 0.12);
  body.ball(dark, 1, 0, 8.8, -6, 0);
  // The mane: rows of tufts from the front of the shoulders all the way back over the rump, over the top and down
  // the sides; none on the very back of it, where it rounds off to the tail.
  if (mane) {
    for (let row = 0; row < 10; row++) {
      const z = 4.4 - row * 0.9;
      for (let i = 0; i < 9; i++) furTuft(body, mane, trunk, z, -1.75 + (3.5 * (i + (row % 2) * 0.5)) / 9, 1.1 + ((i + row) % 3) * 0.2);
    }
  }
  const head = part(top, 0, 9.4, 4.2);
  const skull: Span[] = [[-0.6, 2.5, 2.45, 0.8], [0.5, 3.1, 2.9, 0.75], [2.2, 3.05, 2.75, 0.6], [3.5, 2.4, 2.1, 0.25], [4.1, 1.45, 1.3, 0]];
  lengthwise(head, fur, skull);
  lengthwise(head, muzzle, [[3, 1.55, 1.35, -0.55], [5, 1.45, 1.2, -0.55], [5.95, 1.05, 0.85, -0.45], [6.2, 0.5, 0.45, -0.4]]);
  head.ball(OUTLINE, 0.62, 0, 0.35, 6, 0, [1.2, 0.75, 0.8]);
  for (const s of [-1, 1]) {
    head.ball(dark, 1.1, s * 2.4, 3.7, 1.1, 0, [1, 1, 0.7]);
    head.glowBall(eye, 0.44, s * 1.6, 1.6, 3.4);
  }
  const legs = [[-2.3, 3.2], [2.3, 3.2], [-2.3, -4], [2.3, -4]].map(([x, z]) => {
    const leg = part(top, x, 4.8, z);
    const rings: Ring[] = z > 0 ? [[1.5, 1.55, 1.75], [-0.8, 1.35, 1.55, 0.1], [-3, 1.25, 1.45, 0.2], [-4.2, 1.35, 1.6, 0.35]] : [[1.8, 1.75, 2.2, -0.3], [-0.6, 1.45, 1.7, -0.3], [-2.8, 1.25, 1.45, -0.05], [-4.2, 1.35, 1.6, 0.25]];
    leg.loft(dark, domed(rings), 8);
    leg.shape(tone(dark, -0.05), sym([[1.4, -4.8, -1.25], [1.5, -4.8, 1], [1.1, -4.8, 1.85], [0, -4.8, 2.05], [1.35, -3.9, -1.15], [1.4, -3.9, 0.9], [0, -3.9, 1.7]]));
    for (const cx of [-0.8, 0, 0.8]) leg.shape(claw, [[cx - 0.25, -4.8, 1.55], [cx + 0.25, -4.8, 1.55], [cx, -4.25, 1.6], [cx, -4.75, 2.55]]);
    return leg;
  });
  // It swipes with its forepaws, right then left: the middle claw's tip leads each swoosh.
  const paws = [legs[0], legs[1]].map((leg) => pawOf(leg, new THREE.Vector3(0, -4.75, 2.55)));
  return { parts, animate: fourLegs(top, legs, head, null, 3.6, 12, 0, paws), getUp: BEAST_GET_UP, claws: true, breathes: true, flares: true };
}

/**
 * A Giant Wolverine on all fours: a bear's size but lower and broader, heavy through the shoulders, in shaggy dark
 * brown fur with a pale tan band down each side from shoulder to rump, short round ears, a broad blunt head, long
 * pale claws and a short bushy tail.
 */
function wolverine(top: THREE.Group, fur = "#4a3123", dark = "#2c1c14", band = "#b8975f", eye = "#e8a23a", claw: string = GEAR.paper): Rig {
  const parts: Part[] = [];
  const part = (parent: THREE.Object3D, x: number, y: number, z: number) => (parts[parts.length] = new Part(parent, x, y, z));
  const body = part(top, 0, 0, 0);
  // A long, low barrel, widest and deepest over the shoulders and rounding off at the rump.
  const trunk: Span[] = [[-5.8, 2.2, 2.2, 6.7], [-4.8, 3.2, 3, 6.6], [-2.6, 3.7, 3.3, 6.5], [-0.2, 3.8, 3.5, 6.7], [1.8, 4.1, 3.9, 7], [3.6, 3.9, 3.8, 7.1], [4.8, 3, 3, 7]];
  lengthwise(body, fur, trunk);
  pelt(body, dark, trunk, -4.6, 3.6, Math.PI - 0.8, Math.PI + 0.8, 0.12);
  // The pale band down each flank, from the shoulder back to the rump.
  for (const s of [-1, 1]) pelt(body, band, trunk, -4.8, 3.2, s * (HALF_PI - 0.65), s * (HALF_PI + 0.1), 0.1);
  // Shaggy fur lying back over the shoulders, the back and the flanks, in rows.
  for (let row = 0; row < 9; row++) {
    const z = 4.4 - row * 1.0;
    for (let i = 0; i < 9; i++) furTuft(body, row % 2 ? dark : tone(fur, 0.05), trunk, z, -1.9 + (3.8 * (i + (row % 2) * 0.5)) / 9, 1.2 + ((i + row) % 3) * 0.25);
  }
  const head = part(top, 0, 7.6, 4.6);
  // A broad, blunt head carried low, with a short wide muzzle.
  const skull: Span[] = [[-0.8, 2.6, 2.3, 0.6], [0.6, 3.2, 2.7, 0.6], [2.2, 3.1, 2.55, 0.45], [3.4, 2.5, 2.0, 0.2], [3.9, 1.6, 1.4, 0]];
  lengthwise(head, fur, skull);
  lengthwise(head, tone(fur, 0.12), [[2.8, 1.8, 1.4, -0.4], [4.3, 1.7, 1.25, -0.45], [5.1, 1.2, 0.9, -0.4], [5.35, 0.6, 0.5, -0.4]]);
  head.ball(OUTLINE, 0.62, 0, 0.1, 5.2, 0, [1.3, 0.8, 0.8]);
  // A pale blaze over the brow and the cheeks.
  for (const s of [-1, 1]) {
    head.shape(band, [[s * 1.6, 2.5, 0.2], [s * 2.6, 1.8, 0.4], [s * 2.5, 0.7, 2], [s * 1.9, 1.4, 2.8], [s * 1.2, 2.6, 2.4]]);
    // Short round ears set wide on the skull.
    head.ball(dark, 1, s * 2.5, 3.5, 0.4, 0, [1, 1, 0.65]);
    head.glowBall(eye, 0.4, s * 1.55, 1.7, 3.1);
    // Short fangs showing at the corner of the lip.
    head.shape(GEAR.paper, [[s * 0.9, -0.55, 4.1], [s * 1.3, -0.55, 4.1], [s * 1.1, -1.55, 4.3]]);
  }
  lengthwise(head, dark, [[2.4, 1.3, 0.5, -1.1], [4.2, 1.1, 0.4, -1.2], [4.9, 0.6, 0.3, -1.2]], 6);
  // A short bushy tail hanging back and down, shaggy to its tip.
  const tail = part(top, 0, 6.6, -5.4);
  lengthwise(tail, fur, [[0.5, 0.9, 0.9], [-0.8, 1.5, 1.5], [-2.4, 1.7, 1.6], [-3.6, 1.2, 1.1], [-4.2, 0.4, 0.4]], 7, 0, 0, 0, 0.5);
  lengthwise(tail, dark, [[-3, 1.3, 1.2], [-4.4, 0.9, 0.8], [-5, 0.25, 0.25]], 6, 0, 0, 0, 0.5);
  const legs = [[-2.5, 3.4], [2.5, 3.4], [-2.4, -3.8], [2.4, -3.8]].map(([x, z]) => {
    const leg = part(top, x, 4.2, z);
    // Thick, short legs, the forelegs stouter, ending in broad feet.
    const rings: Ring[] = z > 0 ? [[1.7, 1.75, 2, -0.1], [-0.6, 1.5, 1.7, 0.1], [-2.6, 1.35, 1.55, 0.2], [-3.7, 1.5, 1.8, 0.35]] : [[1.9, 1.85, 2.3, -0.3], [-0.5, 1.5, 1.8, -0.3], [-2.4, 1.3, 1.5, -0.05], [-3.7, 1.45, 1.7, 0.25]];
    leg.loft(dark, domed(rings), 8);
    leg.shape(tone(dark, -0.05), sym([[1.5, -4.2, -1.3], [1.6, -4.2, 1.1], [1.2, -4.2, 2], [0, -4.2, 2.2], [1.4, -3.3, -1.2], [1.5, -3.3, 1], [0, -3.3, 1.8]]));
    // Long pale claws, five of them fanned across the foot.
    for (const cx of [-1, -0.5, 0, 0.5, 1]) leg.shape(claw, [[cx - 0.2, -4.2, 1.7], [cx + 0.2, -4.2, 1.7], [cx, -3.8, 1.75], [cx * 1.15, -4.15, 3.1]]);
    return leg;
  });
  const paws = [legs[0], legs[1]].map((leg) => pawOf(leg, new THREE.Vector3(0, -4.15, 3.1)));
  return { parts, animate: fourLegs(top, legs, head, tail, 3.8, 10.5, 0.15, paws), getUp: BEAST_GET_UP, claws: true, breathes: true, flares: true };
}

/**
 * A ghost of the Haunted Caverns: a pale hooded shape with a ragged hem, hollow eyes and reaching hands,
 * hanging in the air. What sets one ghost apart from another is in `look` (GhostLook).
 */
interface GhostLook {
  /** The tarnished crown of whoever it was in life. */
  crown?: string;
  /** A gem set in the front of the crown, glowing. */
  gem?: string;
  /** Ice on it: shards stand from its shoulders and back, and it is the cold light in its eyes. */
  rime?: string;
  /** A light burning in its eyes (rime's light when not said). */
  glare?: string;
  /** A high collar standing up behind its head and a cape down its back: the state it kept in life. */
  mantle?: string;
  /** Iron on its wrists, each with a broken chain hanging from it: what binds it here. */
  shackles?: string;
}

function ghost(top: THREE.Group, pale = "#dfe8f2", shade = "#a7b6cc", eye = "#24203a", look: GhostLook = {}): Rig {
  const { crown, rime, mantle, shackles } = look;
  const glare = look.glare ?? rime;
  const parts: Part[] = [];
  const body = (parts[0] = new Part(top, 0, 2, 0));
  // One shape from the hem up over a round head, narrowing at the neck.
  body.loft(pale, [[4.2, 4.6, 4.5], [6.5, 4.3, 4.2, 0.05], [9.5, 3.75, 3.65, 0.15], [11.4, 3.7, 3.6, 0.15], [13.4, 3.9, 3.8, 0.05], [15.3, 3.1, 3, -0.1], [16.2, 1.75, 1.7, -0.15], [16.55, 0.4, 0.4, -0.15]], 10);
  // The ragged hem: tatters hanging below it, long and short by turns.
  for (let i = 0; i < 10; i++) {
    const a = ((i + 0.5) / 10) * Math.PI * 2;
    const half = Math.PI / 10;
    const long = i % 2 === 1;
    const at = (turn: number, r: number, y: number): Pt => [Math.sin(a + turn) * r, y, Math.cos(a + turn) * r];
    body.shape(long ? shade : pale, [at(-half, 4.62, 4.6), at(half, 4.62, 4.6), at(0, 3.5, 4.6), at(0, 4.3, 5.2), at(long ? 0.12 : -0.1, 4.15, long ? 1.3 : 2.2)]);
  }
  for (const s of [-1, 1]) body.ball(eye, 1, s * 1.5, 13, 3.35, 1, [0.92, 1.12, 0.55]);
  body.ball(eye, 1, 0, 10.2, 3.42, 1, [1.15, 0.8, 0.5]);
  if (glare) for (const s of [-1, 1]) body.glowBall(glare, 0.55, s * 1.5, 13, 3.72);
  if (mantle) {
    // The cape: from the shoulders to the hem, widening as it falls, over the back only (half a turn about y puts a
    // front loft behind). Its top is closed to its middle, so it stops below the head, inside the shoulders.
    body.frontLoft(mantle, [[4.4, 4.85, 4.75, 0.05], [7, 4.5, 4.4, 0.05], [10, 3.98, 3.88, 0.12], [12.4, 3.98, 3.88, 0.1]], [1.25, 1.2, 1.15, 1.25], 10, [0, Math.PI, 0]);
    // The collar: thin panels standing round the back of the neck and flaring out, each rising to a point, so
    // it is open above and the head shows through (a loft would be closed over the top of the head).
    for (let i = 0; i < 7; i++) {
      // As wide round as the cape's top (1.25 either side of straight back), so the two meet edge to edge.
      const a = Math.PI + (i - 3) * 0.33;
      const at = (r: number, y: number, turn = 0): Pt => [Math.sin(a + turn) * r, y, Math.cos(a + turn) * r];
      const panel = (out: number): Pt[] => [at(3.95 + out, 12.3, -0.26), at(3.95 + out, 12.3, 0.26), at(4.85 + out, 15.9, -0.3), at(4.85 + out, 15.9, 0.3), at(5.05 + out, 16.9 - Math.abs(i - 3) * 0.2)];
      body.shape(mantle, [...panel(0), ...panel(0.3)]);
    }
  }
  if (rime) {
    // Shards of ice round the shoulders and down the back (not the front, where the arms reach), long and short by turns.
    for (let i = 0; i < 7; i++) {
      const a = Math.PI + (i - 3) * 0.42;
      const long = i % 2 === 0 ? 3.4 : 2.1;
      const y = 10.6 + (i % 2) * 0.9;
      const at = (r: number, h: number, turn = 0): Pt => [Math.sin(a + turn) * r, h, Math.cos(a + turn) * r + 0.1];
      body.shape(rime, [at(3.3, y - 0.7, -0.14), at(3.3, y - 0.7, 0.14), at(3.3, y + 0.5), at(2.9, y), at(3.9 + long, y + long * 0.75)]);
    }
  }
  if (crown) {
    body.loft(crown, [[15.3, 3.15, 3.05, -0.1], [16.2, 3, 2.92, -0.12]], 8);
    for (let i = 0; i < 4; i++) {
      const a = i * HALF_PI + 0.4;
      const at = (r: number, y: number, turn = 0): Pt => [Math.sin(a + turn) * r, y, Math.cos(a + turn) * r - 0.1];
      body.shape(crown, [at(3.05, 16.1, -0.3), at(3.05, 16.1, 0.3), at(2.6, 16.1), at(2.85, 17.55)]);
    }
    if (look.gem) body.glowBall(look.gem, 0.5, 0, 15.75, 3.12);
  }
  const arms = [-1, 1].map((s) => {
    const arm = (parts[parts.length] = new Part(body.joint, s * 3.6, 9.6, 1));
    // A sleeve reaching forward, flaring at the cuff, and a pale hand with long fingers.
    lengthwise(arm, shade, [[-0.6, 1, 1], [1.5, 0.92, 0.88], [3.6, 0.82, 0.78], [4.4, 1.02, 0.95]], 6);
    arm.shape(pale, [[-0.7, 0.35, 4.2], [0.7, 0.35, 4.2], [-0.7, -0.45, 4.2], [0.7, -0.45, 4.2], [-0.75, 0.05, 5.55], [0, 0.2, 5.95], [0.75, 0.05, 5.55], [0, -0.55, 5.3]]);
    if (shackles) {
      // A cuff of iron round the sleeve, and a few links hanging from it, each turned across the last, ending broken.
      arm.ring(shackles, 1.02, 0.24, 0, 0, 3.05);
      for (let i = 0; i < 4; i++) arm.ring(shackles, 0.36, 0.11, 0, -1.4 - i * 0.6, 3.05 - i * 0.08, i % 2 ? [0, HALF_PI, 0] : undefined);
    }
    return arm;
  });
  const animate = (a: Anim) => {
    // A wail swells it and a grasp stretches its arms: back to size, unless one is under way.
    body.joint.scale.setScalar(1);
    for (const arm of arms) arm.joint.scale.set(1, 1, 1);
    if (a.lying) {
      top.rotation.set(-HALF_PI, 0, 0);
      top.position.set(0, 4.2, 10);
      return;
    }
    const hover = Math.sin(a.t * 1.8) * 0.7 + 0.7;
    const drift = (i: number) => Math.sin(a.t * 1.3 + i * 2) * 0.15;
    if (a.act?.kind === "grasp") {
      // Drawn up and back, then surged in at the target, leaning into it with its arms out level, stretched long.
      const t = a.act.t;
      top.rotation.set(along(GRASP.lean, t), 0, 0);
      top.position.set(0, hover + along(GRASP.rise, t), along(GRASP.step, t) * STRIDE * 0.5 * a.scale);
      const stretch = along(GRASP.stretch, t);
      arms.forEach((arm, i) => {
        arm.joint.rotation.set(along(GRASP.arms, t) + drift(i) * 0.3, 0, 0);
        arm.joint.scale.set(1, 1, stretch);
      });
      return;
    }
    if (a.act?.kind === "hurl") {
      // Risen and leaning back, arms high overhead and drawn together, then flung forward and down level at the mark.
      const t = a.act.t;
      top.rotation.set(along(HURL.lean, t), 0, 0);
      top.position.set(0, hover + along(HURL.rise, t), along(HURL.step, t) * STRIDE * 0.5 * a.scale);
      arms.forEach((arm, i) => arm.joint.rotation.set(along(HURL.arms, t) + drift(i) * 0.3, (i === 0 ? -1 : 1) * along(HURL.wide, t), 0));
      return;
    }
    if (a.act?.kind === "wail") {
      // Huddled in, then flung up and back, arms up and wide, swelling and trembling as it screams.
      const t = a.act.t;
      const shake = along(WAIL.shake, t);
      const tremble = (k: number) => shake * Math.sin(t * 61 + k) * 0.05;
      top.rotation.set(along(WAIL.lean, t) + tremble(0), 0, tremble(1.7));
      top.position.set(tremble(3) * 6, hover + along(WAIL.rise, t), 0);
      body.joint.scale.setScalar(along(WAIL.swell, t));
      arms.forEach((arm, i) => {
        const s = i === 0 ? -1 : 1;
        arm.joint.rotation.set(along(WAIL.lift, t) + tremble(i * 2.3) * 2, s * along(WAIL.wide, t), 0);
      });
      return;
    }
    top.rotation.set(a.strike * 0.35, 0, 0);
    top.position.set(0, hover, 0);
    arms.forEach((arm, i) => arm.joint.rotation.set(-0.25 + drift(i) - a.strike * 0.6, 0, 0));
  };
  return { parts, animate, clean: true, spectral: true };
}

/** A cave bat, wings spread, hanging in the air: small, dark and red-eyed. */
function bat(top: THREE.Group): Rig {
  const parts: Part[] = [];
  const dark = "#4a3b52";
  const wing = "#2f2538";
  const body = (parts[0] = new Part(top, 0, 10, 0));
  // A furry egg of a body, tall pointed ears, red eyes and a fang.
  body.loft(dark, [[-2.75, 0.7, 0.65], [-2.1, 1.7, 1.45], [-0.6, 2.3, 1.95], [0.9, 2.25, 1.95, 0.1], [2.1, 1.75, 1.6, 0.15], [2.8, 0.7, 0.7, 0.1]], 8);
  for (const s of [-1, 1]) {
    body.shape(dark, [[s * 0.45, 2, -0.35], [s * 1.75, 2, -0.35], [s * 1.1, 2, 0.6], [s * 1.35, 4, 0.05]]);
    body.glowBall("#ff4d4d", 0.4, s * 0.85, 0.75, 1.72);
  }
  body.shape(GEAR.paper, [[0.12, -0.4, 1.7], [0.52, -0.4, 1.7], [0.32, -0.4, 2], [0.32, -1.25, 1.85]]);
  const wings = [-1, 1].map((s) => {
    const p = (parts[parts.length] = new Part(body.joint, s * 1.6, 0.8, 0));
    // An arm out to the wrist and a long finger on to the tip along the top; two more fingers fanning down;
    // the skin between them scalloped from one fingertip to the next.
    const wrist: [number, number] = [s * 4.2, 1.3];
    const tip: [number, number] = [s * 7.8, 0.9];
    const lower: [number, number] = [s * 6.6, -2.2];
    const inner: [number, number] = [s * 4, -2.4];
    const skin = (pts: [number, number][]) => p.shape(wing, pts.flatMap(([x, y]): Pt[] => [[x, y, -0.13], [x, y, 0.13]]));
    skin([[0, 1], wrist, inner, [s * 1.9, -1]]);
    skin([[0, 1], [s * 1.9, -1], [s * 0.2, -1.3]]);
    skin([wrist, inner, [s * 5.4, -1.35]]);
    skin([wrist, [s * 5.4, -1.35], lower]);
    skin([wrist, lower, [s * 7, -0.35]]);
    skin([wrist, [s * 7, -0.35], tip]);
    strut(p, dark, [0, 0.95, 0], [wrist[0], wrist[1], 0], 0.38, 0.28, 5);
    for (const end of [tip, lower, inner]) strut(p, dark, [wrist[0], wrist[1], 0], [end[0], end[1], 0], 0.24, 0.12, 5);
    p.ball(dark, 0.4, wrist[0], wrist[1] + 0.2, 0);
    return p;
  });
  const animate = (a: Anim) => {
    if (a.lying) {
      top.rotation.set(-HALF_PI, 0, 0);
      top.position.set(0, -8, 10);
      wings.forEach((p, i) => p.joint.rotation.set(0, 0, (i ? -1 : 1) * 0.2));
      return;
    }
    // Diving (a Fell Swoop): nose-down and low, wings swept back along its sides and barely fluttering, then a flare.
    const dive = a.act?.kind === "dive" ? diveAt(a.act.t, a.act.air ?? 0) : null;
    const tuck = dive ? Math.min(1, Math.abs(dive.sweep) / DIVE.sweep) : 0;
    top.rotation.set(a.strike * 0.5 + (dive?.pitch ?? 0), 0, 0);
    top.position.set(0, Math.sin(a.t * 5) * 0.6 * (1 - tuck) + (dive?.drop ?? 0), 0);
    const flap = Math.sin(a.t * 15) * 0.6 * (1 - tuck * 0.85);
    wings.forEach((p, i) => {
      const s = i ? 1 : -1;
      p.joint.rotation.set(0, s * (dive?.sweep ?? 0), s * (flap + (dive?.fold ?? 0)));
    });
  };
  return { parts, animate, clean: true, dives: true };
}

/**
 * A seagull (Summon Seagulls), as the harbor's gulls are but larger and a cheekier bird: white, grey-backed, black at the
 * wingtips with a white spot in each, a yellow hooked beak with a red spot, pink legs, a beady eye. It hangs over its hex
 * on a hover: wing beats now and again between glides, its head cocking from side to side, a little bob. It flaps and
 * glides along as it moves; to peck it rises, then dives beak first and climbs away with its wings flared; struck, it
 * tumbles in a burst of loose feathers; down, it lies on the ground with its wings splayed. Wings and feathers are
 * posed by birdKit.ts.
 *
 * It only flies when it has cause to: on the move (Anim.swing), pecking or struck (Anim.strike, Anim.act). Otherwise
 * it stands on the ground on its legs with its wings folded, its head bobbing and turning and its tail waggled now
 * and then; it takes off and lands again in a blend (`air`, 0 landed to 1 flying). Rig.dropped tells the effect anchors
 * how far down it has come.
 */
function seagull(top: THREE.Group): Rig {
  /** How far the body sinks from its hover to stand on its feet (their soles hang 3.2 below the body's middle). */
  const STAND = 5.8;
  const parts: Part[] = [];
  const part = (parent: THREE.Object3D, x: number, y: number, z: number) => (parts[parts.length] = new Part(parent, x, y, z));
  const white = "#f6f4ec";
  const grey = "#a3adb8";
  const black = "#2f3238";
  const yellow = "#eab52f";
  const pink = "#e68c9c";
  const ROOT = 9;
  const body = part(top, 0, ROOT, 0);
  // A plump white body, a pale grey saddle over its back.
  lengthwise(body, white, [[-3.4, 0.35, 0.25], [-2.4, 0.95, 0.75], [-0.8, 1.4, 1.25], [0.9, 1.45, 1.35, 0.1], [2.2, 1.1, 1.1, 0.3], [2.9, 0.6, 0.65, 0.4]]);
  body.shape(grey, [[-1, 1.2, -2.2], [1, 1.2, -2.2], [-1.15, 1.0, 1.2], [1.15, 1.0, 1.2], [0, 1.65, -0.6], [0, 1.65, 0.6]]);
  // A tail fan: white over a grey underlayer, with a few quills.
  const tail = part(body.joint, 0, 0, -3.1);
  tail.shape(white, [[-0.6, 0.12, 0], [0.6, 0.12, 0], [-1.7, 0.05, -2.6], [1.7, 0.05, -2.6], [0, 0.25, -2.7]]);
  tail.shape(grey, [[-0.5, -0.1, 0], [0.5, -0.1, 0], [-1.2, -0.12, -2], [1.2, -0.12, -2]]);
  // The head on a short neck: round, a heavy brow, a hooked yellow beak, a beady eye ringed in yellow.
  const head = part(body.joint, 0, 1.2, 2.9);
  head.ball(white, 1.2, 0, 0.1, 0.35, 1, [1, 1.02, 1.1]);
  head.shape(grey, [[-0.55, 0.9, -0.4], [0.55, 0.9, -0.4], [-0.5, 1.1, 0.3], [0.5, 1.1, 0.3]]);
  for (const s of [-1, 1]) {
    head.ball(yellow, 0.34, s * 0.82, 0.38, 0.55);
    head.ball(OUTLINE, 0.22, s * 0.93, 0.4, 0.62);
    head.ball("#ffffff", 0.07, s * 1.02, 0.5, 0.72);
    // A brow, low, for the look of one that knows something you do not.
    head.shape(grey, [[s * 0.6, 0.78, 0.35], [s * 1.12, 0.78, 0.75], [s * 0.7, 0.62, 0.95], [s * 1.12, 0.6, 0.35]]);
  }
  head.shape(yellow, [[-0.42, 0.22, 1.1], [0.42, 0.22, 1.1], [-0.4, -0.18, 1.1], [0.4, -0.18, 1.1], [0, 0.1, 2.9], [0, -0.45, 2.7]]);
  head.shape("#cf9a22", [[-0.34, -0.2, 1.1], [0.34, -0.2, 1.1], [0, -0.4, 2.5], [0, -0.12, 2.5]]);
  head.ball("#d8443a", 0.17, 0, -0.38, 2.1);
  // Pink legs, with webbed feet: hung below as it hovers, drawn up in a dive.
  const legs = [-1, 1].map((s) => {
    const l = part(body.joint, s * 0.6, -1, -0.2);
    strut(l, pink, [0, 0, 0], [0, -1.3, -0.6], 0.2, 0.15);
    strut(l, pink, [0, -1.3, -0.6], [0, -2.2, -0.2], 0.15, 0.12);
    l.shape(pink, [[-0.9, -2.3, 0.7], [0.9, -2.3, 0.7], [0, -2.25, -0.4], [0, -2.1, 0.5]]);
    return l;
  });
  // Wings: a broad grey arm out to the wrist and a long swept hand beyond it, black at the tip with white spots.
  const wings = ([-1, 1] as const).map((s) => {
    const arm = part(body.joint, s * 1.1, 0.7, 0.3);
    const flat = (p: Part, color: string, pts: [number, number][], y = 0.12) => p.shape(color, pts.flatMap(([x, z]): Pt[] => [[x, -y, z], [x, y, z]]));
    flat(arm, grey, [[0, 1.4], [s * 4.4, 0.95], [s * 4.4, -0.9], [0, -1.6]]);
    flat(arm, white, [[0, -1.6], [s * 4.4, -0.9], [s * 4.1, -1.7], [s * 1.2, -2]]);
    const hand = part(arm.joint, s * 4.4, 0, 0);
    flat(hand, grey, [[0, 0.95], [s * 2.4, 0.2], [s * 2.5, -1.2], [0, -0.9]]);
    flat(hand, black, [[s * 2.4, 0.2], [s * 5.1, -1.5], [s * 2.6, -1.3], [s * 2.5, -1.2]]);
    flat(hand, white, [[s * 3.1, -0.5], [s * 3.6, -0.6], [s * 3.5, -1], [s * 3.05, -0.95]], 0.17);
    flat(hand, white, [[s * 3.9, -0.8], [s * 4.3, -0.95], [s * 4.1, -1.25], [s * 3.8, -1.15]], 0.17);
    return { arm, hand, side: s };
  });
  // Loose feathers, each a thin white leaf, shrunk to a speck till one is shed.
  const loose = Array.from({ length: 7 }, () => {
    const f = part(top, 0, ROOT, 0);
    f.shape(white, [[0, 0, 0.9], [0.22, 0.04, 0], [-0.22, 0.04, 0], [0, 0, -0.9], [0, 0.08, 0]]);
    f.joint.scale.setScalar(0.001);
    return f;
  });
  const puff = { joints: loose, life: 1 };
  hidePuff(puff);
  // What it keeps from one frame to the next: when its last peck and its last hurt began, its speed of flight.
  const was = { strike: 0, peckAt: -9, hurtN: -1, hurtAt: -9, t: 0, move: 0, air: 0, beat: 0 };
  const animate = (a: Anim) => {
    const dt = Math.max(0, Math.min(0.1, a.t - was.t));
    was.t = a.t;
    // How fast it is going: smoothed slowly, so the stride swinging either way does not pulse through the flight.
    was.move += (Math.min(1, Math.abs(a.swing) * 1.6) - was.move) * Math.min(1, dt * 3);
    const move = was.move;
    if (a.strike >= 0.55 && was.strike < 0.3 && !a.act) was.peckAt = a.t;
    was.strike = a.strike;
    if (a.act?.kind === "hit" && a.act.n !== was.hurtN) [was.hurtN, was.hurtAt] = [a.act.n, a.t];
    const hurt = a.t - was.hurtAt;
    // Feathers drift on after a blow, however it is tumbling.
    if (hurt >= 0 && hurt < puff.life && !a.lying) puffFeathers(puff, hurt, was.hurtN, 0, ROOT + 1, 0);
    else hidePuff(puff);
    if (a.lying) {
      // Flopped onto the ground, one wing flung out further than the other, the head to one side, legs stuck out.
      top.rotation.set(0.1, 0, 0.18);
      top.position.set(0, -ROOT + 1.5, 0);
      wings.forEach((w) => {
        w.arm.joint.rotation.set(0, w.side * -0.35, w.side * -0.1);
        w.hand.joint.rotation.set(0, w.side * -0.2, w.side * (w.side < 0 ? -0.35 : 0.05));
      });
      head.joint.rotation.set(0.3, 0.5, 0.7);
      tail.joint.rotation.set(0.2, 0, 0);
      legs.forEach((l, i) => l.joint.rotation.set(1 - i * 0.4, 0, (i ? 1 : -1) * 0.3));
      return;
    }
    // In the air for as long as it is moving, pecking, struck or doing anything else; on the ground otherwise.
    const peckAge = a.t - was.peckAt;
    const busy = move > 0.1 || a.strike > 0.05 || !!a.act || (peckAge >= 0 && peckAge < 1) || (hurt >= 0 && hurt < 0.9);
    was.air += ((busy ? 1 : 0) - was.air) * Math.min(1, dt * (busy ? 7 : 3.5));
    const air = was.air * was.air * (3 - 2 * was.air);
    // Idle: a hover with beats between glides, a bob on the air; moving, slow deep beats (a gull's, a little over one a
    // second) easing into a glide now and then rather than snapping into it.
    const glideAt = (x: number, from: number) => Math.max(0, Math.min(1, (x - from) / 0.3));
    const glide = 0.85 * (move > 0.1 ? glideAt(Math.sin(a.t * 1.3), 0.4) : glideAt(Math.sin(a.t * 0.9), 0.35));
    const rate = 8 - move * 1.5;
    const bob = Math.sin(a.t * 2.3) * 0.55;
    let lift = 0;
    let pitch = move * 0.18;
    let ahead = 0;
    let roll = Math.sin(a.t * 0.8) * 0.07;
    let spread = 0;
    let sweep = 0;
    let neck = 0;
    let flapDepth = 0.55 + move * 0.25;
    let hold = 0.1;
    // A peck: up on the first beats, a sharp dive and a jab of the beak, then back up and away, wings flared.
    const peck = a.t - was.peckAt;
    if (peck >= 0 && peck < 0.8) {
      lift = along([[0, 0], [0.2, 2.8], [0.3, 2.4], [0.4, -1.3], [0.5, -1], [0.8, 0]], peck);
      pitch = along([[0, 0], [0.2, -0.45], [0.3, -0.35], [0.4, 1.0], [0.5, 0.6], [0.8, 0]], peck);
      ahead = along([[0, 0], [0.22, -1], [0.4, 4.8], [0.5, 3.4], [0.8, 0]], peck);
      neck = along([[0, 0], [0.22, -0.4], [0.38, 0.9], [0.5, 0.4], [0.8, 0]], peck);
      sweep = along([[0, 0], [0.3, 0], [0.4, 0.6], [0.55, 0], [0.8, 0]], peck);
      spread = along([[0, 0], [0.2, 1], [0.34, 0.2], [0.5, 1], [0.8, 0]], peck);
      flapDepth = 0.55 + spread * 0.4;
      hold = 0.1 + spread * 0.35;
    }
    // A hurt: rolled over and thrown back, flapping wildly, a drop and a catch.
    if (hurt >= 0 && hurt < 0.6) {
      const k = hurt / 0.6;
      roll = along([[0, 0], [0.15, 0.9], [0.4, -0.8], [0.7, 0.35], [1, 0]], k) * (was.hurtN % 2 ? 1 : -1);
      pitch = along([[0, 0], [0.12, -0.7], [0.5, 0.3], [1, 0]], k);
      lift = along([[0, 0], [0.2, 0.8], [0.5, -1.6], [1, 0]], k);
      ahead = along([[0, 0], [0.15, -2], [1, 0]], k);
      flapDepth = 0.9;
      hold = 0.5;
    }
    // On the ground: upright, a little breath, its head forward and back and turned about; its tail now and then waggled.
    const stand = 1 - air;
    const waggle = Math.max(0, Math.sin(a.t * 0.55) * 2 - 1.4) * Math.sin(a.t * 14);
    const groundPeck = Math.max(0, Math.sin(a.t * 0.7 + 2) * 3 - 2);
    top.rotation.set(pitch * air - 0.1 * stand, 0, roll * air);
    top.position.set(0, (bob + lift) * air - STAND * stand + Math.sin(a.t * 1.6) * 0.06 * stand, ahead * air);
    // The beat's rate changes (moving, pecking, struck), so its phase is kept and moved on by it (Beat.phase).
    const beatRate = hurt >= 0 && hurt < 0.6 ? 20 : peck >= 0 && peck < 0.8 ? 14 : rate;
    was.beat = (was.beat + beatRate * dt) % (Math.PI * 200);
    beatWings(wings, { t: a.t, rate: beatRate, phase: was.beat, depth: flapDepth, hold: hold + (glide ? 0.05 : 0), glide: hurt >= 0 && hurt < 0.6 ? 0 : glide, whip: 0.7, sweep, fold: sweep * 0.8 });
    // The head cocks first one way and then the other, quick and a little too sure of itself; low and still when it dives.
    const cock = Math.sin(a.t * 1.7) * 0.55 + Math.sin(a.t * 4.1) * 0.08;
    head.joint.rotation.set(neck * air - pitch * 0.5 * air + stand * (0.1 + groundPeck * 0.5), Math.sin(a.t * 0.9 + 1) * 0.35 * (1 - move * air) + Math.sin(a.t * 0.37) * 0.4 * stand, cock * (1 - Math.abs(neck)) * 0.6);
    tail.joint.rotation.set(-pitch * 0.4 * air + 0.1 * stand + Math.sin(was.beat * 0.5) * 0.08 * air, Math.sin(a.t * 1.3) * 0.1 + waggle * 0.3 * stand, 0);
    legs.forEach((l, i) => l.joint.rotation.set((0.15 + move * 0.9 + Math.abs(neck) * 0.7 + Math.sin(a.t * 2 + i) * 0.05) * air + 0.1 * stand, 0, 0));
    // Wings folded back along the flanks (the arm swept back, the hand folded on it), and blended with the beat on the way.
    if (stand > 0.001) {
      wings.forEach((w) => {
        const r = w.arm.joint.rotation;
        const h = w.hand.joint.rotation;
        r.set(r.x * air, r.y * air + w.side * 1.3 * stand, r.z * air - w.side * 0.12 * stand);
        h.set(h.x * air, h.y * air + w.side * 0.7 * stand, h.z * air);
      });
    }
  };
  return { parts, animate, clean: true, hurts: true, dropped: () => STAND * (1 - (was.air * was.air * (3 - 2 * was.air))) };
}

/** A cave slime: a green blob with a shine on it, two dark eyes, and a drip. Dead, it melts into a puddle (MELT). */
function slime(top: THREE.Group): Rig {
  const green = "#6fcf5a";
  const deep = "#3f8f36";
  const body = new Part(top, 0, 0, 0);
  // A gumdrop, its foot spread wide and darker where it sits in its own ooze.
  body.loft(green, [[1.4, 5.6, 5.6], [2.4, 5.85, 5.85], [4, 6, 6], [5.6, 5.6, 5.6], [7, 4.75, 4.75], [8.1, 3.3, 3.3], [8.7, 1.6, 1.6], [8.85, 0.4, 0.4]], 12);
  body.loft(deep, [[0, 5.7, 5.7], [0.6, 6.05, 6.05], [1.9, 6.05, 6.05]], 12);
  body.ball(green, 1.1, -5.9, 0.7, 1.4, 1);
  spot(body, "#c9f5b8", 1, 0.42, 0.6, -2, 7.35, 3.7, [-0.9, -0.4, 0]);
  spot(body, "#c9f5b8", 0.36, 0.72, 0.6, -3.6, 5.6, 4.3, [-0.45, -0.65, 0]);
  // Its eyes, each on a joint of its own, with where it ends up on the puddle: one further off than the other.
  const eyes = [-1, 1].map((s) => {
    const part = new Part(top, s * 1.9, 4.6, 5.45);
    part.ball("#14301a", 1, 0, 0, 0, 1, [0.78, 0.95, 0.45]);
    return { part, from: part.joint.position.clone(), to: new THREE.Vector3(s < 0 ? -2.6 : 3.7, 0.95, s < 0 ? 5.9 : 4.3) };
  });
  // What it melts into, out of sight in life: a broad flat pool, lobes run out of it every way, and drops flung clear.
  const puddle = new Part(top, 0, 0, 0);
  const pool = (color: string, r: number, h: number, x: number, z: number, long = 1) => puddle.loft(color, [[0, r, r * long], [h * 0.6, r * 0.97, r * long * 0.97], [h, r * 0.82, r * long * 0.82]], 12, x, 0, z);
  pool(deep, 8, 0.5, 0, 0);
  for (const [r, h, x, z, long] of [[3.6, 0.42, 6.4, 3.2, 0.8], [3.2, 0.38, -6.6, 2.4, 1.1], [3.8, 0.45, -3.6, -6, 0.85], [3, 0.36, 4.6, -5.8, 1], [3.3, 0.4, 1.2, 7, 0.9], [1, 0.4, 10.8, -1.6, 0.8], [0.8, 0.35, -9.6, -3.6, 1]] as const) pool(deep, r, h, x, z, long);
  pool(green, 6.9, 0.75, 0.2, 0.2, 0.94);
  spot(puddle, "#c9f5b8", 1.5, 0.45, 0.2, -4.2, 0.75, -2.6, [HALF_PI, 0, 0.6]);
  /** Its height and breadth when last drawn alive, as shares of its own: what it melts from. */
  const living = { tall: 1, wide: 1 };
  const melt = (fell: number) => {
    const into = Math.min(1, fell / MELT_INTO);
    const tall = along(MELT.tall, fell) * (living.tall + (1 - living.tall) * into);
    const wide = along(MELT.wide, fell) * (living.wide + (1 - living.wide) * into);
    const slid = along(MELT.eyes, fell);
    const spread = along(MELT.puddle, fell);
    top.scale.set(1, 1, 1);
    top.position.set(0, 0, 0);
    top.rotation.x = 0;
    body.joint.scale.set(wide, tall, wide);
    puddle.joint.scale.set(spread, Math.min(1, spread), spread);
    for (const { part, from, to } of eyes) {
      // Carried on its front as that sags, and off it to where it is left, turned over to lie on its back.
      part.joint.position.set(from.x * wide, from.y * tall, from.z * wide).lerp(to, slid);
      part.joint.rotation.x = -HALF_PI * slid;
    }
  };
  const animate = (a: Anim) => {
    if (a.lying && a.down) return melt(a.fell);
    body.joint.scale.set(1, 1, 1);
    // Next to nothing, under its foot (a scale of 0 cannot be undone, as a fall or a shadow needs).
    puddle.joint.scale.setScalar(0.01);
    for (const { part, from } of eyes) {
      part.joint.position.copy(from);
      part.joint.rotation.x = 0;
    }
    shape(a);
    living.tall = top.scale.y;
    living.wide = top.scale.x;
  };
  /** In life: stretched and squashed, all of it at once. */
  const shape = (a: Anim) => {
    const act = a.act?.kind === "engulf" || a.act?.kind === "spit" ? a.act : null;
    if (act && !a.lying) {
      // Its own moves (ENGULF, SPIT): stretched and squashed as their keys say, and churning as it holds what it engulfs.
      const t = act.t;
      const engulf = act.kind === "engulf";
      const churn = engulf ? along(ENGULF.churn, t) * Math.sin(t * 30) * 0.07 : 0;
      const tall = along(engulf ? ENGULF.tall : SPIT.tall, t) + churn;
      const wide = along(engulf ? ENGULF.wide : SPIT.wide, t) - churn * 0.5;
      top.scale.set(wide, tall, wide);
      top.position.set(0, 0, engulf ? along(ENGULF.reach, t) * a.scale : 0);
      top.rotation.x = engulf ? 0 : along(SPIT.tip, t);
      return;
    }
    const squash = a.lying ? -0.6 : a.breath * 0.05 + Math.abs(a.swing) * 0.18 - a.strike * 0.25;
    top.scale.set(1 - squash * 0.5, 1 + squash, 1 - squash * 0.5);
    top.position.set(0, 0, a.strike * 1.5);
    top.rotation.x = 0;
  };
  // (Its own pieces throw its shadow: the one shape at rest would stand over the puddle.)
  return { parts: [body, puddle, ...eyes.map((e) => e.part)], animate, clean: true, oozes: true, reshapes: true, ownFall: MELT.down };
}

/**
 * A Druid's sea turtle, nose toward +z: a sturdy old green turtle under a smooth high dome, dark at its foot and bright at
 * the crown, barnacles crusted on, a pale plastron showing under the rim, broad mottled
 * flippers, and a beaked head on a thick neck with a heavy brow and calm, half-lidded eyes. At rest it breathes slowly,
 * its head easing in and out, a flipper paddling now and then, a slow blink. Over land its flippers crawl in turns, the
 * diagonal pairs together; afloat it rides low and rows with both front flippers in one long stroke. To bite, the neck
 * draws in, shoots out with the beak agape and snaps shut, and comes home; struck, head and flippers pull into the shell
 * and ease out again; down, it tips onto its side, head hanging, eyes shut.
 */
function seaTurtle(top: THREE.Group): Rig {
  const skin = "#7fa68a";
  const skinDark = "#4c6f5a";
  const belly = "#e0d093";
  const horn = "#c9a95a";
  const seam = "#2f3f1e";
  const barnacle = "#d8d4c4";
  const parts: Part[] = [];
  const part = (parent: THREE.Object3D, x: number, y: number, z: number) => (parts[parts.length] = new Part(parent, x, y, z));
  const body = part(top, 0, 0, 0);
  // The pale plastron under the rim, then the dark rim itself, then the dome in two tints, dark at its foot to bright at the crown.
  body.loft(belly, [[1.3, 6.3, 7.4], [2.1, 7.1, 8.2], [2.7, 7, 8.1]], 12);
  const dome: DomeRing[] = [[2.5, 7, 8.1], [4, 6.6, 7.6], [5.6, 5.5, 6.4], [7, 3.9, 4.6], [8, 1.9, 2.3], [8.5, 0.5, 0.6]];
  body.loft(seam, [[2.3, 7.1, 8.2], [3.1, 7.1, 8.2]], 12);
  body.loft(tint("#3b5426", "#4f6d30", 0.5), dome.slice(0, 3).map(([y, rx, rz]): [number, number, number] => [y, rx, rz]), 12);
  body.loft(tint("#4f6d30", "#7d9c45", 0.7), dome.slice(2).map(([y, rx, rz]): [number, number, number] => [y, rx, rz]), 12);
  // Barnacles crusted here and there.
  for (const [x, y, z, r] of [[3.7, 5.2, -2.4, 0.55], [4.1, 4.5, -1.7, 0.4], [-4.3, 4.2, 1.4, 0.5], [-3.8, 5.3, 2.2, 0.35], [1.4, 7.2, -3.4, 0.4], [-1.9, 7.0, -2.8, 0.45], [5.4, 3.3, 3.4, 0.38]]) {
    body.cone(barnacle, r, r * 1.5, x, y, z, 6);
    body.ball(seam, r * 0.4, x, y + r * 0.7, z);
  }

  // The head, out on a thick neck: the neck runs back inside the shell, so drawing the head in hides it there.
  const head = part(top, 0, 3.2, 7.4);
  lengthwise(head, skinDark, [[-5, 1.5, 1.4], [-2, 1.6, 1.45], [0, 1.65, 1.5, 0.05]], 8);
  lengthwise(head, skin, [[0, 1.65, 1.5, 0.05], [1.4, 1.55, 1.4, 0.15], [2.6, 1.3, 1.15, 0.2], [3.4, 0.95, 0.8, 0.15]], 8);
  // A few wrinkles round the neck, a pale throat.
  for (const z of [-0.8, -1.8]) head.ring(skinDark, 1.55, 0.14, 0, 0.05, z, [0, 0, 0]);
  head.ball(tint(skin, belly, 0.55), 1, 0, -1.0, 0.9, 0, [1.1, 0.5, 1.5]);
  // The upper beak, hooked at its tip, and the lower, hinged below it.
  head.ball(horn, 1, 0, 0.05, 3.4, 0, [0.95, 0.65, 1.0]);
  head.cone(horn, 0.5, 0.9, 0, -0.5, 4.15, 5, [Math.PI * 0.8, 0, 0]);
  const jaw = part(head.joint, 0, -0.55, 1.8);
  lengthwise(jaw, tint(horn, belly, 0.35), [[0, 0.95, 0.35], [1.4, 0.8, 0.3], [2.2, 0.45, 0.22]], 6, 0, -0.1, 0);
  // A heavy brow over each eye, calm half-lidded eyes under it, a lid that comes down for a blink.
  const lids = [-1, 1].map((s) => {
    head.box(skinDark, 1.1, 0.45, 1.5, s * 0.95, 0.95, 1.9, [0.12, s * -0.15, s * 0.32]);
    head.ball(OUTLINE, 0.38, s * 1.12, 0.6, 2.05);
    head.glowBall("#f4e8b0", 0.12, s * 1.28, 0.7, 2.3);
    const lid = part(head.joint, s * 1.12, 0.6, 2.05);
    lid.ball(skin, 0.46, 0, 0.25, 0.04, 0, [1, 0.6, 1]);
    return lid;
  });
  for (const s of [-1, 1]) head.ball(OUTLINE, 0.1, s * 0.3, 0.2, 4.1);

  // Four flippers, mottled: hinged at the shoulder, the broad pair in front.
  const flipper = (x: number, z: number, long: number, wide: number) => {
    const side = Math.sign(x);
    const f = part(top, x, 2.8, z);
    f.ball(skin, 1, side * long * 0.8, -0.1, wide * 0.1, 1, [long, 0.4, wide]);
    f.ball(skinDark, 1, side * long * 0.7, -0.45, wide * 0.1, 0, [long * 0.85, 0.2, wide * 0.8]);
    for (const [u, w, r] of [[0.45, 0.3, 0.5], [0.75, -0.25, 0.42], [1.05, 0.2, 0.34], [0.6, -0.5, 0.3]]) {
      spot(f, skinDark, r * wide * 0.6, r * wide * 0.5, 0.2, side * long * u, 0.38, w * wide, [-HALF_PI, 0, 0]);
    }
    f.ball(belly, 0.55, side * long * 1.55, -0.1, wide * 0.15, 0, [0.6, 0.4, 0.5]);
    return { part: f, side, front: z > 0 };
  };
  const flippers = [flipper(6.2, 3.8, 3.4, 1.6), flipper(-6.2, 3.8, 3.4, 1.6), flipper(5.6, -4.8, 2.1, 1.1), flipper(-5.6, -4.8, 2.1, 1.1)];
  // The tail, a short wedge.
  body.cone(skinDark, 0.7, 2.4, 0, 2.3, -8.6, 5, [-HALF_PI, 0, 0]);

  // The bite: draws in, shoots out and holds, comes home; the jaw agape on the way and snapping shut at the full reach.
  const BITE: Keys = [[0, 0], [0.14, -0.35], [0.24, 1], [0.34, 1], [0.7, 0]];
  const JAW: Keys = [[0, 0], [0.12, 0.2], [0.24, 0.8], [0.32, 0], [0.5, 0]];
  const BITE_OVER = 0.7;
  // Struck: everything in at once, a little past, then eased out.
  const TUCK: Keys = [[0, 0], [0.08, 1], [0.4, 0.9], [0.62, -0.1], [0.8, 0]];
  const HIT_OVER = 0.8;
  let prevStrike = 0;
  let biteAt = -9;
  let hitAt = -9;
  let wc = 0;
  let moving = 0;
  let was = -1;
  const animate = (a: Anim) => {
    const dt = was < 0 ? 0 : Math.min(0.1, Math.max(0, a.t - was));
    was = a.t;
    // A blow it deals begins with the full pulse; one it takes with half (see Figure.strike, Figure.hit).
    if (a.strike > prevStrike + 0.25 && prevStrike < 0.3) {
      if (a.strike > 0.65) biteAt = a.t;
      else hitAt = a.t;
    }
    prevStrike = a.strike;
    const walk = Math.abs(a.swing) > 0.03 ? 1 : 0;
    moving += (walk - moving) * Math.min(1, dt * 6);
    wc += dt * (1.2 + moving * (a.afloat ? 3.2 : 5));
    const down = a.lying ? ease(Number.isFinite(a.fell) ? a.fell : 9, 0, 0.7) : 0;
    const biteS = a.t - biteAt;
    const hitS = a.t - hitAt;
    const biting = !a.lying && biteS >= 0 && biteS < BITE_OVER;
    const reach = biting ? along(BITE, biteS) : 0;
    const jawOpen = biting ? along(JAW, biteS) : 0;
    const tuck = !a.lying && hitS >= 0 && hitS < HIT_OVER ? along(TUCK, hitS) : 0;
    const pulled = Math.max(0, tuck);

    // The shell: breathes slowly, rides low afloat, tips onto its side when down, dips when struck and leans into a bite.
    const rock = a.afloat ? Math.sin(a.t * 1.3) * 0.025 : 0;
    top.rotation.set(-reach * 0.06 + pulled * 0.05, 0, rock + down * 1.38);
    top.position.set(0, (a.afloat ? -0.7 : 0) + (a.breath + 1) * 0.07 - pulled * 0.35 + down * 7.8, reach * 1.2);
    top.scale.set(1, 1 + a.breath * 0.012 - pulled * 0.03, 1);

    // The head: eased in and out a little at rest, shot out to bite, drawn right in when struck, limp when down.
    const bob = a.lying ? 0 : Math.sin(a.t * 0.55) * 0.45 + a.breath * 0.15 + Math.sin(wc * 1.4) * moving * 0.35;
    head.joint.position.set(0, 3.2 - pulled * 0.4 - down * 0.9, 7.4 + bob + reach * 4.2 - pulled * 4.4 + down * 0.8);
    head.joint.rotation.set(-reach * 0.12 + pulled * 0.15 + down * 0.5, Math.sin(a.t * 0.4) * 0.08 * (1 - Math.abs(reach)) * (1 - pulled), 0);
    jaw.joint.rotation.x = 0.04 + jawOpen * 0.55 + pulled * 0.1 + down * 0.25;
    // Blinks every few seconds; lids half down at rest, shut when struck or down.
    const phase = (a.t * 0.23) % 1;
    const blink = phase < 0.03 ? Math.sin((phase / 0.03) * Math.PI) : 0;
    const lidClosed = Math.min(1, 0.32 + blink * 0.7 + pulled * 0.6 + down);
    lids.forEach((l) => l.joint.scale.set(1, Math.max(0.001, lidClosed * 1.9), 1));

    // Flippers. Over land the diagonal pairs go together; afloat the front pair row as one, the rear trailing.
    // At rest a front flipper paddles now and then.
    flippers.forEach((f, i) => {
      const right = f.side > 0;
      const idle = Math.max(0, Math.sin(a.t * (i === 0 ? 0.8 : 0.57) + i * 2)) ** 14;
      let back: number;
      let lift: number;
      if (a.afloat) {
        const st = flipperStroke(wc * 1.2 + (f.front ? 0 : 1.2), true, f.front ? 0.85 : 0.35);
        back = st.back * moving + (f.front ? idle * Math.sin(a.t * 6) * 0.35 : 0);
        lift = st.lift * moving;
      } else {
        const st = flipperStroke(wc + (right === f.front ? 0 : Math.PI), false, f.front ? 0.6 : 0.45);
        back = st.back * moving + (f.front ? idle * 0.5 : 0);
        lift = st.lift * moving + (f.front ? idle * 0.2 : 0);
      }
      // Struck: swept hard back against the shell; down: let drop.
      back = back * (1 - pulled) + pulled * (f.front ? 1.1 : 0.7) + down * 0.2;
      f.part.joint.rotation.set(0, f.side * back, f.side * (lift - 0.1 - pulled * 0.25 - down * 0.35));
      f.part.joint.scale.set(1 - pulled * 0.35, 1, 1 - pulled * 0.2);
    });
  };
  return { parts, animate, ownFall: 0.7 };
}

/**
 * A Druid's sea snake, head toward +z: a banded sea krait, teal with dark rings, its body a chain of tapered segments
 * lying in S-coils along the ground from a paddle-flat tail, the front third reared with a wedge head held over the
 * ground, bright eyes, a flicking forked tongue. A wave runs down it always, quicker as it slithers (quickest over
 * water); to bite it coils back, lunges with its jaws wide and a green glint of venom on its fangs, and recoils; struck,
 * it jerks back and writhes; down, it goes limp. Its spine is laid out and followed by serpent.ts.
 */
function seaSnake(top: THREE.Group): Rig {
  const teal = "#2fb3a6";
  const deep = "#0f4a52";
  const ring = "#0c2a31";
  const belly = "#d9f0c8";
  const venomColor = "#7dff4a";
  const parts: Part[] = [];
  const part = (parent: THREE.Object3D, x: number, y: number, z: number) => (parts[parts.length] = new Part(parent, x, y, z));
  /** How many pieces its body is, tail to neck. */
  const N = 18;
  const LEN = 15.5;
  const Z0 = -8.2;
  /** Its girth at `u` along it (0 tail, 1 neck): fine at the tail, thickest past the middle, narrowing into the neck. */
  const girth = (u: number) => 0.36 + 0.7 * ease(u, 0, 0.5) - 0.26 * ease(u, 0.8, 1);
  const segs = Array.from({ length: N }, (_, i) => {
    const u0 = i / N;
    const u1 = (i + 1) / N;
    const seg = part(top, 0, 0, 0);
    // A dark ring every third piece, pale underneath; shaded from a dark tail to a bright head.
    const ringed = i % 3 === 1;
    const base = tint(deep, teal, u0 * 1.1);
    const color = ringed ? tint(ring, deep, u0) : base;
    // One unit long along z, stretched to fit its stretch of the spine each frame.
    strut(seg, color, [0, 0, 0], [0, 0, 1], girth(u0), girth(u1), 7);
    seg.ball(color, girth(u0) * 1.02, 0, 0, 0, 0, [1, 1, 0.8]);
    seg.ball(belly, girth(u0) * 0.5, 0, -girth(u0) * 0.7, 0.4, 0, [1, 0.4, 1.4]);
    seg.skin.scale.y = 0.85;
    return { seg, u0 };
  });
  // The tail's paddle: flat and tall, behind the last piece, edged dark.
  const paddle = part(segs[0].seg.joint, 0, 0, 0);
  paddle.ball(deep, 1, 0, 0, -0.7, 0, [0.14, 1.7, 1.9]);
  paddle.ball(ring, 0.6, 0, 0.1, -1.7, 0, [0.12, 1.5, 1.2]);

  // The head: a wedge of a skull, a pale throat, eyes bright in dark sockets, fangs, and a jaw hinged below it.
  const head = part(top, 0, 0, 0);
  lengthwise(head, tint(deep, teal, 0.9), [[-0.9, 0.75, 0.5, 0], [0.3, 1.15, 0.55, 0.05], [1.5, 0.8, 0.42, 0], [2.3, 0.4, 0.28, -0.05]], 8);
  head.ball(ring, 0.5, 0, 0.5, 0.2, 0, [1.3, 0.3, 2]);
  head.ball("#b43c55", 0.6, 0, -0.38, 1, 0, [1, 0.25, 1.9]);
  for (const side of [-1, 1]) {
    head.ball(ring, 0.36, side * 0.72, 0.28, 0.85, 0, [1, 1, 1.1]);
    head.glowBall("#ffe45c", 0.27, side * 0.78, 0.3, 0.9);
    head.ball(OUTLINE, 0.14, side * 0.9, 0.3, 0.98, 0, [0.4, 1.4, 0.6]);
    head.cone(GEAR.bone, 0.13, 0.8, side * 0.34, -0.6, 1.6, 4, [Math.PI, 0, 0]);
  }
  const jaw = part(head.joint, 0, -0.3, -0.5);
  lengthwise(jaw, belly, [[0, 0.62, 0.2, 0], [1.4, 0.55, 0.18, 0], [2.4, 0.36, 0.14, 0], [3, 0.15, 0.1, 0]], 6);
  for (const side of [-1, 1]) jaw.cone(GEAR.bone, 0.09, 0.45, side * 0.28, 0.35, 2.4, 4);
  // Venom: a green glint at each fang's tip, swelling as it bites.
  const venom = [-1, 1].map((side) => {
    const p = part(head.joint, side * 0.34, -1.05, 1.62);
    p.glowBall(venomColor, 0.24);
    return p;
  });
  // The tongue: a red fork, out and in.
  const tongue = part(head.joint, 0, -0.35, 2.2);
  strut(tongue, "#ff4d4d", [0, 0, 0], [0, 0, 1.3], 0.07, 0.05);
  for (const side of [-1, 1]) strut(tongue, "#ff4d4d", [0, 0, 1.3], [side * 0.28, 0, 1.9], 0.05, 0.02);

  // The bite: back and coiled, out to the full reach, then home; as a fraction of the lunge.
  const BITE: Keys = [[0, 0], [0.22, -0.7], [0.3, -0.75], [0.42, 1], [0.55, 0.9], [0.95, 0], [1.05, 0]];
  const BITE_OVER = 1.05;
  const HIT_OVER = 0.7;

  let wc = 0;
  let moving = 0;
  let was = -1;
  let prevStrike = 0;
  let biteAt = -9;
  let hitAt = -9;
  const pts: SpinePt[] = Array.from({ length: N + 1 }, () => [0, 0, 0] as SpinePt);
  const joints = segs.map((s) => s.seg.joint);
  const animate = (a: Anim) => {
    const dt = was < 0 ? 0 : Math.min(0.1, Math.max(0, a.t - was));
    was = a.t;
    // A blow it deals begins with the full pulse; one it takes with half (see Figure.strike, Figure.hit).
    if (a.strike > prevStrike + 0.25 && prevStrike < 0.3) {
      if (a.strike > 0.65) biteAt = a.t;
      else hitAt = a.t;
    }
    prevStrike = a.strike;
    const dead = a.lying;
    const walk = Math.abs(a.swing) > 0.03 ? 1 : 0;
    moving += (walk - moving) * Math.min(1, dt * 5);
    // Quicker as it goes, quickest over water.
    wc += dt * (1.4 + moving * (3.4 + (a.afloat ? 2 : 0)));
    const biteS = a.t - biteAt;
    const hitS = a.t - hitAt;
    const lunge = dead ? 0 : biteS >= 0 && biteS < BITE_OVER ? along(BITE, biteS) : 0;
    const flinch = dead ? 0 : hitS >= 0 && hitS < HIT_OVER ? rebound(hitS, 5, 18) : 0;
    const reach = Math.max(0, lunge);
    const coil = Math.max(0, -lunge);

    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const front = ease(u, 0.55, 0.95);
      let x: number;
      let y: number;
      let z = Z0 + u * LEN;
      if (dead) {
        // Limp: a loose S on the ground, its front laid down.
        x = Math.sin(u * 8 + 0.6) * 1.7 * (0.4 + 0.6 * ease(u, 0, 0.3));
        y = girth(u) * 0.8;
        z -= front * 1.5;
      } else {
        // Coils lying wide along the ground, narrowing and straightening as it rears and when it strikes.
        const amp = (1.7 + moving * 0.9 + Math.abs(flinch) * 1.1) * (1 - 0.8 * front) * (1 - 0.7 * reach * ease(u, 0.3, 1)) + front * 0.35;
        x = travelling(u, wc, 3.2 + Math.abs(flinch) * 3, 1.35) * amp * (0.35 + 0.65 * ease(u, 0, 0.25));
        // Head sways over the coils.
        x += front * Math.sin(a.t * 1.3) * 0.7;
        y = girth(u) * 0.85 + 3.3 * front + Math.sin(a.t * 1.1 + u * 3) * 0.06 * front;
        // The coil draws it back and up; the lunge throws it forward and down; a hit jerks it back.
        z += front * (reach * 4.2 - coil * 2.1 - flinch * 1.8);
        y += front * (coil * 1.5 - reach * 1.4 + Math.abs(flinch) * 0.6) + Math.abs(Math.sin(wc * 2 + u * 6)) * moving * 0.1 * (1 - front);
        // Over water it rides low.
        if (a.afloat) y -= 0.25;
      }
      pts[i][0] = x;
      pts[i][1] = y;
      pts[i][2] = z;
    }
    const lens = chainAlong(joints, pts);
    segs.forEach((s, i) => s.seg.skin.scale.z = lens[i] * 1.14);
    const end = spineEnd(pts);
    head.joint.position.set(...pts[N]);
    head.joint.rotation.order = "YXZ";
    if (dead) {
      head.joint.position.y = 0.75;
      head.joint.rotation.set(0, end.yaw, HALF_PI);
      jaw.joint.rotation.x = 0.35;
      tongue.joint.scale.z = 0.001;
      venom.forEach((v) => v.joint.scale.setScalar(0.001));
      return;
    }
    // Its head tips to look down on what it strikes.
    head.joint.rotation.set(-end.pitch * 0.4 + 0.25 + reach * 0.35 - coil * 0.25 - flinch * 0.3, end.yaw + Math.sin(a.t * 1.7) * 0.08 * (1 - reach), flinch * 0.2);
    // Jaws: shut but for a flick, wide as it bites, gaping as it is struck.
    const gape = reach * 1.0 + coil * 0.2 + Math.abs(flinch) * 0.6;
    jaw.joint.rotation.x = 0.05 + gape;
    // The tongue flicks now and then, and is in as it bites.
    const flick = Math.max(0, Math.sin(a.t * 2.3 + 1)) ** 10;
    tongue.joint.scale.z = Math.max(0.001, (0.1 + flick * (0.9 + 0.3 * Math.sin(a.t * 40))) * (1 - Math.min(1, reach * 2 + gape)));
    const glint = Math.min(1, reach * 1.2 + Math.abs(flinch) * 0.2) ** 1;
    venom.forEach((v) => v.joint.scale.setScalar(Math.max(0.001, glint * (1 + 0.15 * Math.sin(a.t * 30)))));
  };
  return { parts: [...segs.map((s) => s.seg), paddle, head, jaw, ...venom, tongue], animate, ownFall: 0 };
}

/**
 * A Warlock's sea monster (Summon Sea Monster), facing +z, heaving up out of a patch of dark water that spreads over
 * all three hexes it stands on: a lumpen, barnacled heap of wet green flesh studded with eyes of every size that glow
 * a sickly green, blink and swivel each on its own, a small toothed mouth low at its front, and a ring of tentacles
 * of every length writhing out over the water, their tips curling and some dripping. Foam and ripples run round the
 * waterline. It heaves as it breathes, lumbers when it moves (it is slow), and to strike two of the tentacles at its
 * front rear back and whip out; struck, it flinches, its eyes screwed shut. Eyes and tentacles are posed by tentacle.ts.
 */
function seaMonster(top: THREE.Group): Rig {
  const deep = "#0f2a2e";
  const flesh = "#1b4744";
  const rise = "#2f6f62";
  const bright = "#78c4a0";
  const dark = "#0b1a1d";
  const pale = "#a9cdb4";
  const glow = "#c3ff5c";
  const foam = "#dcf1ec";
  const sheen = "#cdeee6";
  const parts: Part[] = [];
  const part = (parent: THREE.Object3D, x: number, y: number, z: number) => (parts[parts.length] = new Part(parent, x, y, z));
  /** How far its water spreads from the middle: the three hexes it stands on. */
  const FOOT = 18;
  /** A direction `axis` is turned to face, as the rotation to draw a piece in. */
  const facing = (axis: Pt, n: Pt): Rot => {
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(...axis), new THREE.Vector3(...n).normalize()));
    return [e.x, e.y, e.z];
  };

  // The water: a slab of dark sea over its whole footprint, its edge ragged with swells, foam in its rim.
  const water = part(top, 0, 0, 0);
  water.loft(deep, [[0, FOOT, FOOT], [1, FOOT, FOOT], [1.25, FOOT * 0.97, FOOT * 0.97]], 18);
  for (let i = 0; i < 11; i++) {
    const a = i * 0.571 + 0.3;
    const r = FOOT * (0.94 + (i % 3) * 0.03);
    water.ball(i % 2 ? deep : "#143638", 3.4 + (i % 4) * 0.7, Math.sin(a) * r, 0.7, Math.cos(a) * r, 1, [1, 0.28, 1]);
    water.ball(foam, 0.9 + (i % 3) * 0.3, Math.sin(a + 0.15) * (r + 1.8), 1.2, Math.cos(a + 0.15) * (r + 1.8), 0, [1.5, 0.35, 1]);
  }
  water.ring(foam, 11.5, 0.35, 0, 1.3, 0, [HALF_PI, 0, 0]);
  // Ripples running out from it, each rising out of the water, spreading, and sinking back (see animate).
  const ripples = [0, 1, 2].map(() => {
    const p = part(top, 0, 0, 0);
    p.ring(foam, FOOT * 0.95, 0.3, 0, 0, 0, [HALF_PI, 0, 0]);
    return p;
  });

  // The body: a lumpy heap, broad at the water and heaped up into a rounded crown.
  const body = part(top, 0, 0.8, 0);
  const SHAPE: readonly Ring[] = [[0, 9.8, 9.2], [2.5, 10.6, 10], [6, 9.6, 8.8], [9.5, 7, 6.6], [12.5, 4.2, 4], [14.2, 1.8, 1.7], [14.8, 0.3, 0.3]];
  body.loft(flesh, SHAPE, 13);
  /** How wide the body is at height `y`, and how steeply it narrows there. */
  const girth = (y: number): [number, number] => {
    for (let i = 1; i < SHAPE.length; i++) {
      if (y <= SHAPE[i][0] || i === SHAPE.length - 1) {
        const [y0, r0] = SHAPE[i - 1];
        const [y1, r1] = SHAPE[i];
        const k = Math.max(0, Math.min(1, (y - y0) / (y1 - y0)));
        return [(r0 + (r1 - r0) * k) * 0.95, (r0 - r1) / (y1 - y0)];
      }
    }
    return [0, 0];
  };
  /** The point on the body at angle `az` (0 straight ahead) and height `y`, and the way it faces. */
  const onBody = (az: number, y: number): { at: Pt; n: Pt } => {
    const [r, slope] = girth(y);
    return { at: [Math.sin(az) * r, y, Math.cos(az) * r], n: [Math.sin(az), slope, Math.cos(az)] };
  };
  // Lesser swellings heaped on it; the three on its crown breathe on their own (see animate).
  for (const [r, x, y, z] of [[4.6, -6, 3, -3], [4.2, 6.2, 3.4, -4], [3.8, -5.4, 3, 5.2], [3.9, 5.6, 3.1, 5], [3.6, 0.5, 5, -7.4]] as const) body.ball(flesh, r, x, y, z, 1, [1, 0.8, 1]);
  const swells = ([[3.4, 0.5, 11.2, -1.2], [3, -3.2, 9, 3], [3.1, 3.6, 8.6, 2.2]] as const).map(([r, x, y, z], i) => {
    const s = part(body.joint, x, y, z);
    s.ball(i % 2 ? rise : flesh, r, 0, 0, 0, 1, [1, 0.85, 1]);
    return s;
  });
  // The wet shine along its crown, and darker mottling lower down.
  for (let i = 0; i < 9; i++) {
    const { at, n } = onBody(i * 2.3, 8 + (i % 3) * 1.4);
    spot(body, sheen, 1.4 - (i % 3) * 0.3, 0.32, 0.3, at[0] * 1.02, at[1], at[2] * 1.02, facing([0, 0, 1], n));
  }
  for (let i = 0; i < 9; i++) {
    const { at, n } = onBody(i * 2.7 + 0.5, 2 + (i % 4) * 1.5);
    spot(body, dark, 1.6 - (i % 3) * 0.3, 1, 0.4, at[0], at[1], at[2], facing([0, 0, 1], n));
  }
  // Barnacles clustered over it: little pale cones, in threes.
  for (let i = 0; i < 12; i++) {
    const az = i * 2.399 + 0.4;
    const y = 1.5 + ((i * 7) % 11);
    for (let k = 0; k < 3; k++) {
      const { at, n } = onBody(az + k * 0.13, y + (k % 2) * 0.7);
      body.cone(k === 0 ? bright : pale, 0.5 + k * 0.1, 0.7 + (k === 1 ? 0.5 : 0.1), at[0], at[1], at[2], 5, facing([0, 1, 0], n));
    }
  }

  // The mouth: small and low at its front, two lips parting on a dark throat ringed with needle teeth.
  const MOUTH = { y: 3, z: girth(3)[0] - 0.6 };
  const lips: Part[] = [];
  for (const side of [-1, 1]) {
    const lip = part(body.joint, side * 0.4, MOUTH.y, MOUTH.z);
    lip.ball(bright, 1, 0, 0, 0, 1, [0.5, 1.7, 0.7]);
    for (let k = 0; k < 4; k++) lip.cone(GEAR.bone, 0.16, 0.8, -side * 0.4, -1.2 + k * 0.8, 0.2, 3, [0, 0, side * HALF_PI]);
    lips.push(lip);
  }
  body.ball("#05090b", 1.1, 0, MOUTH.y, MOUTH.z - 0.5, 1, [0.8, 1.9, 0.5]);

  // Its eyes: many, of every size, each in its own dark socket, a glowing ball with a slit of a pupil, blinking and
  // looking about on its own (see gaze). [size, angle round, height]
  const EYES: readonly (readonly [number, number, number])[] = [
    [2.1, 0.2, 7.6], [1.4, -0.75, 5.6], [1.2, 0.95, 5.4], [0.9, -0.2, 10.4], [1, 0.7, 9.6], [0.8, -1.3, 8.4], [0.7, 1.6, 7.2], [1.3, 2.2, 6.2],
    [1, -2.1, 7], [0.9, 3, 8.2], [1.5, -2.9, 5.2], [0.6, 2.6, 3.8], [0.7, -1.7, 3.6], [0.55, 1.25, 3.2], [0.5, 0.55, 11.4],
  ];
  const eyes = EYES.map(([r, az, y], i) => {
    const { at, n } = onBody(az, y);
    body.ball("#143634", r * 1.3, at[0] + n[0] * r * 0.1, at[1], at[2] + n[2] * r * 0.1, 1, [1, 1, 0.8]);
    const eye = part(body.joint, at[0] + n[0] * r * 0.4, at[1] + n[1] * r * 0.4, at[2] + n[2] * r * 0.4);
    // Looking out from the heap, the way its surface faces.
    eye.joint.rotation.order = "YXZ";
    eye.joint.rotation.set(-Math.asin(Math.max(-1, Math.min(1, n[1] / Math.hypot(...n)))), Math.atan2(n[0], n[2]), 0);
    // The look and the lid go on a part below it, so they turn and close about the eye's own middle.
    const ball = part(eye.joint, 0, 0, 0);
    ball.glowBall(glow, r);
    ball.ball(OUTLINE, r * 0.6, 0, 0, r * 0.62, 1, [0.24, 1, 0.4]);
    return { ball, phase: i * 1.37 + 0.4, rate: 0.14 + (i % 5) * 0.045, wander: 0.35 + (i % 3) * 0.12 };
  });

  // The tentacles: a ring of them out of the heap's foot, long and short, high and sprawling, each a chain thick at the
  // root and fine at its curling tip, dark at the root and bright at the tip, with suckers down the inside of the curl.
  // The first two, at its front, are the ones it lashes with.
  const ARMS = [
    { a: 0.2, y: 1.8, L: 16, root: 2.1, lean: 1.0, curl: 1.8, speed: 1.4 },
    { a: -0.55, y: 1.8, L: 15, root: 2, lean: 1.05, curl: 1.6, speed: 1.2 },
    { a: 0.95, y: 1.6, L: 13, root: 1.8, lean: 1.2, curl: 2.2, speed: 1.7 },
    { a: -1.4, y: 1.6, L: 14, root: 1.9, lean: 0.65, curl: 2.5, speed: 1.3 },
    { a: 1.8, y: 1.8, L: 12, root: 1.7, lean: 0.55, curl: 2.1, speed: 1.6 },
    { a: -2.1, y: 1.6, L: 17, root: 2, lean: 1.15, curl: 1.4, speed: 1.1 },
    { a: 2.5, y: 1.8, L: 15, root: 1.9, lean: 0.9, curl: 2, speed: 1.5 },
    { a: 3.05, y: 1.8, L: 14, root: 2, lean: 0.5, curl: 2.8, speed: 1.2 },
    { a: -2.8, y: 1.6, L: 13, root: 1.8, lean: 0.85, curl: 1.9, speed: 1.8 },
    { a: 0.55, y: 5.5, L: 9, root: 1.3, lean: 0.4, curl: 2.8, speed: 1.9 },
    { a: -1, y: 6, L: 8, root: 1.2, lean: 0.35, curl: 3, speed: 1.6 },
    { a: 2.1, y: 6.5, L: 10, root: 1.3, lean: 0.4, curl: 2.6, speed: 2 },
    { a: -2.45, y: 5.5, L: 8, root: 1.1, lean: 0.3, curl: 3.2, speed: 1.7 },
  ];
  const N_SEG = 7;
  const arms = ARMS.map((arm, i) => {
    const holder = new THREE.Group();
    // Out of the body at its foot, its own +z pointing out from the middle (a = 0 straight ahead).
    const out = girth(arm.y)[0] * 0.9;
    holder.position.set(Math.sin(arm.a) * out, arm.y + 0.8, Math.cos(arm.a) * out);
    holder.rotation.y = arm.a;
    top.add(holder);
    const len = arm.L / N_SEG;
    const widths = taper(N_SEG, arm.root, 0.28);
    const segs: Part[] = [];
    let parent: THREE.Object3D = holder;
    for (let j = 0; j < N_SEG; j++) {
      const seg = part(parent, 0, j === 0 ? 0 : len, 0);
      const [r0, r1] = widths[j];
      strut(seg, tint(flesh, bright, (j / (N_SEG - 1)) ** 1.3), [0, 0, 0], [0, len * 1.1, 0], r0, r1, 7);
      if (j >= 1) {
        // Suckers on the inside of the curl, and a wet shine on its outer side.
        seg.ball(pale, r0 * 0.32, 0, len * 0.35, -r0 * 0.8, 0, [1, 0.7, 0.6]);
        seg.ball(pale, r0 * 0.26, 0, len * 0.8, -r0 * 0.75, 0, [1, 0.7, 0.6]);
        if (j % 2) seg.ball(sheen, r0 * 0.2, r0 * 0.6, len * 0.5, r0 * 0.55, 0, [0.5, 1.6, 0.5]);
      }
      segs.push(seg);
      parent = seg.joint;
    }
    // Some of them drip from near the tip: a bead that swells, falls, and is gone (see animate).
    const drip = i % 3 === 1 || i === 0 ? part(top, 0, 0, 0) : null;
    drip?.ball("#a6dce6", 0.32, 0, 0, 0, 0, [0.7, 1.3, 0.7]);
    return { ...arm, segs, drip, phase: i * 1.9, front: i < 2 };
  });
  const joints = arms.map((arm) => arm.segs.map((s) => s.joint));

  // Ease in and out of the lash: back first, then out fast and slow home, as a fraction of a lean out to the mark.
  const LASH: Keys = [[0, 0], [0.11, -0.4], [0.27, 1], [0.6, 0.9], [1.1, 0]];
  const LASH_OVER = 1.1;
  const HIT_OVER = 0.6;

  /** The tentacle clock: it runs faster as it moves, and never jumps. */
  let wc = 0;
  /** How far it is lumbering along now, 0 to 1. */
  let moving = 0;
  let was = -1;
  /** How far it has sunk into the ground, dead: 0 as it dies, 1 gone. */
  let sinking = 0;
  let prevStrike = 0;
  let lashAt = -9;
  let hitAt = -9;
  const v = new THREE.Vector3();
  const animate = (a: Anim) => {
    const dt = was < 0 ? 0 : Math.min(0.1, Math.max(0, a.t - was));
    was = a.t;
    // A blow it deals begins with the full pulse; one it takes with half (see Figure.strike, Figure.hit).
    if (a.strike > prevStrike + 0.25 && prevStrike < 0.3) {
      if (a.strike > 0.65) lashAt = a.t;
      else hitAt = a.t;
    }
    prevStrike = a.strike;
    if (a.lying) {
      // Slumped flat, eyes shut, its tentacles limp on the water; dead, it settles down into it over a few seconds.
      sinking = a.down ? Math.min(1, sinking + dt / 3) : 0;
      top.scale.set(1.1, 0.55 * (1 - sinking * 0.9), 1.1);
      top.position.set(0, -sinking * 2, 0);
      body.joint.scale.set(1, 1, 1);
      body.joint.rotation.set(0, 0, 0);
      joints.forEach((js) => js.forEach((j, k) => j.rotation.set(k === 0 ? 1.3 : 0.06, 0, 0)));
      for (const e of eyes) e.ball.skin.scale.set(1, 0.06, 1);
      for (const lip of lips) lip.joint.position.x = Math.sign(lip.joint.position.x) * 0.4;
      for (const arm of arms) if (arm.drip) arm.drip.joint.scale.setScalar(0.001);
      ripples.forEach((r) => r.joint.position.y = -2);
      return;
    }
    sinking = 0;
    const walk = Math.abs(a.swing) > 0.03 ? 1 : 0;
    moving += (walk - moving) * Math.min(1, dt * 4);
    wc += dt * (1 + moving * 0.9);

    // How far each blow is along.
    const lashS = a.t - lashAt;
    const hitS = a.t - hitAt;
    const lashK = (delay: number) => (lashS - delay >= 0 && lashS - delay < LASH_OVER ? along(LASH, lashS - delay) : 0);
    const flinch = hitS >= 0 && hitS < HIT_OVER ? rebound(hitS, 5, 15) : 0;
    const lunge = lashK(0);

    // It heaves as it breathes, its crown swellings each in their own time; lumbering, it rolls from side to side and bobs.
    const b = a.breath;
    body.joint.scale.set(1 + b * 0.025 + flinch * 0.06, 1 - b * 0.035 - Math.max(0, flinch) * 0.16 + Math.max(0, lunge) * 0.05, 1 + b * 0.025 + flinch * 0.06);
    body.joint.rotation.set(0, 0, a.swing * 0.05 * moving);
    top.scale.set(1, 1, 1);
    top.position.set(0, Math.abs(a.swing) * 0.9 * moving, Math.max(0, lunge) * 1.6 + flinch * 1.2);
    swells.forEach((s, i) => {
      const k = Math.sin(a.t * 0.9 + i * 2.1);
      s.joint.scale.set(1 + k * 0.07, 1 + k * 0.12, 1 + k * 0.07);
    });

    // Tentacles: each writhes on its own; two at its front rear back and whip out to strike; a hit curls them all in.
    arms.forEach((arm, i) => {
      const whip = arm.front ? lashK(i * 0.07) : lashK(0) * 0.22;
      writhe(joints[i], {
        t: wc, phase: arm.phase, lean: arm.lean + moving * 0.22 * Math.sin(wc * 2 + arm.phase), curl: arm.curl, speed: arm.speed, whip, reach: arm.front ? 1.0 : arm.lean + 0.25,
        kick: -0.55 * flinch,
      });
    });

    // Drips from their tips: a bead swells, falls and is gone, each on its own beat.
    for (const arm of arms) {
      if (!arm.drip) continue;
      arm.segs[N_SEG - 2].joint.getWorldPosition(v);
      top.worldToLocal(v);
      const k = (a.t * 0.45 + arm.phase * 0.3) % 1;
      const fall = k * k * 9;
      const s = v.y - fall < 1.4 ? 0.001 : Math.min(1, k / 0.15) * Math.min(1, (1 - k) / 0.08 + 0.2);
      arm.drip.joint.position.set(v.x, v.y - fall - 1, v.z);
      arm.drip.joint.scale.setScalar(Math.max(0.001, s));
    }

    // Ripples spreading from it, and the rim of foam breathing.
    ripples.forEach((r, i) => {
      const k = (a.t * 0.3 + i / 3 + Math.max(0, lunge) * 0.1) % 1;
      const rad = 0.55 + k * 0.45;
      r.joint.position.y = 0.3 + 1.2 * Math.sqrt(Math.sin(k * Math.PI));
      r.joint.scale.set(rad, 1, rad);
    });
    water.joint.scale.set(1 + b * 0.01, 1, 1 + b * 0.01);

    // Its eyes blink and look about, each its own way; striking, they narrow and fix on the front; struck, they screw shut.
    eyes.forEach((e) => {
      const g = gaze(a.t, e.phase, e.rate, e.wander);
      const fix = Math.max(0, lunge);
      const lid = Math.max(g.lid, fix * 0.5, hitS >= 0 && hitS < 0.5 ? Math.exp(-hitS * 4) : 0);
      e.ball.joint.rotation.set(g.pitch * (1 - fix), g.yaw * (1 - fix), 0);
      e.ball.skin.scale.set(1, 1 - 0.94 * Math.min(1, lid), 1);
    });
    // Its mouth works as it waits, gapes as it strikes.
    const gape = 0.4 + Math.max(0, lunge) * 0.8 + Math.max(0, Math.sin(a.t * 1.7)) ** 6 * 0.25;
    for (const lip of lips) lip.joint.position.x = Math.sign(lip.joint.position.x) * gape;
  };
  // It slumps and sinks in its own way (`animate`, lying), never thrown about as a ragdoll.
  return { parts, animate, clean: true, ownFall: 0 };
}

/**
 * A water elemental (Water Elemental Form: drawn in place of whoever is in it), facing +z: a body of living seawater.
 * It stands out of a whirl of three counter-turning tiers, foam crests curling round their rims, and rises through a
 * hip, a waist and a broad chest (each a piece of its own, so a ripple climbs it) to a rounded head with a breaking
 * crest of foam, slit eyes of pale light (no mouth), a bright heart of light on its chest tinted by the
 * hero within. Its arms are surges of water in three links, ending in broad fists with drips off their knuckles; foam
 * bands turn about its hips and chest, and bubbles swell up its sides. It never stops flowing; it glides, leaning into
 * the way it goes, the whirl spinning faster; it rears up and crashes down for a blow (Water Slam), gathers and
 * thrusts a jet from its fists with a ring of foam spinning out of its feet for a spell (Gush, Whirlpool, Water Whip), and
 * ripples and throws spray when hit. Down, it sinks into a puddle.
 */
function waterElemental(top: THREE.Group, look?: Look): Rig {
  const w = waterShades(look?.accent);
  const parts: Part[] = [];
  const part = (parent: THREE.Object3D, x: number, y: number, z: number) => (parts[parts.length] = new Part(parent, x, y, z));
  const at = (a: number, r: number, y: number): Pt => [Math.sin(a) * r, y, Math.cos(a) * r];
  const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
  // It is modelled 16 units to the crown; drawn half again as big, it stands a head over a person (22).
  const BIG = 1.5;

  // The whirl it stands in: three tiers, each turning its own way, with a curling crest of foam round the rim (trailing
  // the way it turns), and a ring of foam on the ground that breathes out and in.
  const tiers = [
    { y: 0, r0: 4.9, r1: 4.2, h: 1.3, color: w.abyss, crest: w.shallow, n: 6, speed: 2.1 },
    { y: 1.0, r0: 4.2, r1: 3.4, h: 1.5, color: w.deep, crest: w.crest, n: 5, speed: -2.9 },
    { y: 2.2, r0: 3.4, r1: 2.7, h: 1.4, color: w.mid, crest: w.foam, n: 5, speed: 3.6 },
  ].map((tier, k) => {
    const p = part(top, 0, tier.y, 0);
    const mid = (tier.r0 + tier.r1) / 2;
    p.loft(tier.color, [[0, tier.r0, tier.r0], [tier.h * 0.5, mid + 0.25, mid + 0.25], [tier.h, tier.r1, tier.r1]], 7);
    const trail = -Math.sign(tier.speed);
    for (let i = 0; i < tier.n; i++) {
      const a = ((i + (k % 2) * 0.5) / tier.n) * Math.PI * 2 + k;
      const half = 0.3;
      p.shape(tier.crest, [at(a - half, mid + 0.2, 0.2), at(a + half, mid + 0.2, 0.2), at(a, mid - 0.9, tier.h * 0.5), at(a + trail * 0.6, mid + 0.4, tier.h + 0.9 + (i % 2) * 0.5)]);
    }
    return { p, speed: tier.speed };
  });
  const wake = part(top, 0, 0, 0);
  wake.ring(w.foam, 5.3, 0.2, 0, 0.25, 0, [HALF_PI, 0, 0]);
  for (let i = 0; i < 7; i++) wake.ball(w.foam, 0.4 + (i % 3) * 0.15, Math.sin(i * 0.9) * 5.3, 0.3, Math.cos(i * 0.9) * 5.3, 0);

  // Hips, waist and chest, one on the other, each swaying a beat behind the one below.
  const hipRings: Ring[] = [[-2.2, 2.7, 2.4], [-0.6, 3.2, 2.8], [1.2, 2.9, 2.5], [2.6, 2.4, 2.1]];
  const waistRings: Ring[] = [[-2.6, 2.4, 2.1], [-0.8, 2.2, 1.9], [1, 2.5, 2.2], [2.6, 3, 2.5]];
  const chestRings: Ring[] = [[-2.4, 2.8, 2.3], [-0.3, 3.5, 2.7], [1.5, 3.9, 2.8], [2.7, 3.1, 2.4], [3.5, 1.8, 1.6], [3.9, 1.4, 1.3]];
  const hips = part(top, 0, 2.2, 0);
  hips.loft(w.deep, hipRings, 8);
  const waist = part(hips.joint, 0, 2.8, 0);
  waist.loft(w.mid, waistRings, 8);
  const chest = part(waist.joint, 0, 2.8, 0);
  chest.loft(w.shallow, chestRings, 8);
  const column = [hips, waist, chest];
  // Foam bands, a circle a little inside the body's breadth, so the foam churns out of it and back; they turn.
  const band = (parent: Part, y: number, r: number, color: string, n: number) => {
    const p = part(parent.joint, 0, y, 0);
    p.ring(color, r, 0.3, 0, 0, 0, [HALF_PI, 0, 0]);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + y;
      p.ball(color, 0.5 + (i % 2) * 0.3, Math.sin(a) * r, 0.1, Math.cos(a) * r, 0, [1, 0.8, 1]);
    }
    return p;
  };
  const bands = [
    { p: band(hips, -0.2, 3.1, w.crest, 5), speed: -1.7 },
    { p: band(chest, 0.9, 3.3, w.foam, 6), speed: 1.4 },
    { p: band(chest, 2.9, 2.4, w.crest, 4), speed: -2.3 },
  ];
  // Broad swells for shoulders, foam on them and across the chest; the bright heart on its front, ringed in foam.
  for (const s of [-1, 1]) {
    chest.ball(w.shallow, 1.9, s * 3.7, 1.7, 0, 1);
    chest.shape(w.foam, [[s * 2.2, 3.1, 0.2], [s * 5.4, 2.4, 0.6], [s * 3.2, 3.8, -0.6], [s * 3.6, 3.3, 1.2]]);
  }
  chest.ball(w.crest, 1, 0, 0.2, 2.2, 0, [2, 0.4, 0.5]);
  const core = part(chest.joint, 0, 0.5, 2.15);
  core.glowBall(w.glow, 1.15);
  core.ring(w.foam, 1.7, 0.18, 0, 0, 0.1);
  // The head: a round of water with a breaking crest of foam and eyes of slit light; no mouth.
  const head = part(chest.joint, 0, 4.9, 0.2);
  head.ball(w.shallow, 2.1, 0, 0, 0, 1, [1.05, 1.08, 0.95]);
  head.shape(w.foam, sym([[0.3, 1.5, -2], [0.3, 1.9, 0.8], [0.25, 3.3, 2.4], [0.2, 1.8, 2.2]]));
  head.ball(w.crest, 0.9, 0, 2.1, -1, 0, [0.7, 1.2, 1.5]);
  head.ball(w.crest, 0.6, 0, 2.7, 0.7, 0);
  for (const s of [-1, 1]) {
    // Slanting down to the middle (inner ends low), so it glares rather than droops.
    head.glowBox(w.glow, 1.1, 0.45, 0.45, s * 0.85, 0.35, 2, [0, 0, s * 0.3]);
    head.ball(w.foam, 0.4, s * 2.2, -0.2, 0.2, 0, [0.6, 1.8, 1]);
  }
  // Bubbles that swell out of the water as they climb a piece of the column and pop at the top of it.
  const bubbles = column.flatMap((seg, i) => {
    const rings = [hipRings, waistRings, chestRings][i];
    return [0, 1].map((j) => {
      const b = part(seg.joint, 0, 0, 0);
      b.glowBall(w.bubble, 0.42 + j * 0.12);
      return { p: b, rings, phase: i * 0.31 + j * 0.5 };
    });
  });

  // Its arms: a swell from the shoulder, a surge down the forearm, and a broad fist, each link its own joint.
  const arm = (s: number) => {
    const up = part(chest.joint, s * 4.1, 1.6, 0);
    up.ball(w.shallow, 1.5, s * 0.2, -1.6, 0.1, 1, [1, 1.35, 1]);
    const fore = part(up.joint, s * 0.4, -3.1, 0.2);
    fore.ball(w.mid, 1.45, 0, -1, 0.2, 1, [1, 1.4, 1]);
    fore.shape(w.crest, [[s * 1.3, 0.2, -0.6], [s * 1.9, -1, 0.4], [s * 1.2, -2.2, 0.2], [s * 0.4, -0.6, 0.9]]);
    const hand = part(fore.joint, s * 0.1, -2.5, 0.3);
    hand.ball(w.shallow, 1.75, 0, -0.9, 0.2, 1, [1.1, 1.15, 1.3]);
    hand.ball(w.foam, 0.6, 0, -1.2, 1.55, 0, [2, 1, 1]);
    for (const [fx, fz] of [[-0.9, 0.5], [0, 0.9], [0.9, 0.4]]) hand.cone(w.crest, 0.45, 2, fx, -2.6, fz, 5, [Math.PI + 0.1, 0, 0]);
    return { s, up, fore, hand };
  };
  const arms = [arm(1), arm(-1)];

  // A jet it thrusts from its fists, and the ring of foam it throws out of its feet: unseen but at a spell or a blow.
  const jet = part(top, 0, 8.2, 2.2);
  lengthwise(jet, w.crest, [[0, 0.7, 0.7], [3, 1.5, 1.5], [8, 2.3, 2.3], [13, 1.4, 1.4], [15, 0.2, 0.2]], 6);
  for (const z of [3, 7.5, 11]) jet.ball(w.foam, 0.7, 1.4, 0, z, 0);
  const surge = part(top, 0, 0.6, 0);
  surge.ring(w.foam, 3.6, 0.35, 0, 0, 0, [HALF_PI, 0, 0]);
  surge.ring(w.crest, 2.4, 0.25, 0, 0.2, 0, [HALF_PI, 0, 0]);
  for (let i = 0; i < 6; i++) surge.ball(w.foam, 0.6, Math.sin(i * 1.05) * 3.6, 0.2, Math.cos(i * 1.05) * 3.6, 0);
  // Spray flung off it.
  const spray = makeSpray(10, 7);
  const drops = spray.drops.map((d, i) => ({ d, p: (() => {
    const p = part(top, 0, 0, 0);
    p.glowBall(w.bubble, 0.5 + (i % 3) * 0.15);
    return p;
  })() }));

  // How it moves now (eased, so a start and a stop flow), how far it has sunk, and the turn of each spinning piece.
  let lastT = 0;
  let moving = 0;
  let level = 1;
  const turn = [0, 0, 0];
  const bandTurn = [0, 0, 0];
  let seen = -1;
  let thrown = false;
  /** One value of a blow: along `pre` (0 to 1 of the way to the hit), then along `post` (0 to 1 of the way from the hit to its end). */
  const blow = (pre: Keys, post: Keys, t: number, hit: number, over: number) => (t < hit ? along(pre, t / hit) : along(post, (t - hit) / Math.max(0.01, over - hit)));
  const BLOW = {
    pitch: [[[0, 0.1], [0.62, -3], [1, -1]], [[0, -1], [0.3, -1.1], [1, 0.1]]] as const,
    lean: [[[0, 0], [0.62, -0.4], [1, 0.55]], [[0, 0.55], [0.3, 0.45], [1, 0]]] as const,
    rise: [[[0, 0], [0.62, 1.6], [1, -0.8]], [[0, -0.8], [0.3, -0.5], [1, 0]]] as const,
    shove: [[[0, 0], [0.62, -0.6], [1, 1.8]], [[0, 1.8], [0.3, 1.4], [1, 0]]] as const,
    bend: [[[0, 0.3], [0.62, 0.5], [1, 0.1]], [[0, 0.1], [1, 0.3]]] as const,
  };
  const BLOWS = new Set<Act["kind"]>(["strike", "stab", "pounce", "heavy", "twin", "slices", "slam"]);
  const SPELL = { pitch: [[0, 0.1], [0.3, 0.9], [0.44, -1.5], [0.7, -1.4], [0.88, 0.1]] as Keys, lean: [[0, 0], [0.3, -0.3], [0.44, 0.4], [0.7, 0.3], [0.88, 0]] as Keys, twist: [[0, 0], [0.3, -0.6], [0.44, 0.35], [0.88, 0]] as Keys, rise: [[0, 0], [0.3, 1], [0.44, -0.4], [0.88, 0]] as Keys, jet: [[0, 0], [0.42, 0], [0.5, 1], [0.7, 0.85], [0.88, 0]] as Keys, sweep: [[0, 0], [0.3, 0.5], [0.44, -0.5], [0.7, -0.2], [0.88, 0]] as Keys };

  const animate = (a: Anim) => {
    const t = a.t;
    const dt = Math.min(0.1, Math.max(0, t - lastT));
    lastT = t;
    moving += ((Math.abs(a.swing) > 0.1 ? 1 : 0) - moving) * Math.min(1, dt * 7);
    level += ((a.lying ? (a.down ? 0.1 : 0.28) : 1) - level) * Math.min(1, dt * (a.lying ? 8 : 5));

    // What it is doing: lean (forward is above 0), twist, how far it rears up, shoved ahead, and its arms (pitch, elbow bend, roll out, sweep across).
    let lean = a.breath * 0.03 + moving * 0.16;
    let twist = 0;
    let rise = 0;
    let shove = 0;
    let pitch: number | null = null;
    let bend = 0.3;
    let sweep = 0;
    let jetK = 0;
    let surgeAge = -1;
    let surgeMax = 3;
    let spin = 1 + moving * 0.8;
    let wobble = 0;
    const act = a.lying ? null : a.act;
    if (act) {
      if (act.n !== seen) {
        seen = act.n;
        thrown = false;
      }
      if (BLOWS.has(act.kind)) {
        // Rears up overhead and crashes down: a ring of foam bursts out from where it lands, and spray.
        const hit = ACT_HIT[act.kind as keyof typeof ACT_HIT] ?? SWING.hit;
        const over = ACT_OVER[act.kind];
        const [P, L, R, S, B] = [BLOW.pitch, BLOW.lean, BLOW.rise, BLOW.shove, BLOW.bend].map((k) => blow(k[0], k[1], act.t, hit, over));
        pitch = P;
        lean += L;
        rise = R;
        shove = S;
        bend = B;
        surgeAge = act.t - hit;
        surgeMax = 2.4;
        spin += act.t > hit ? 1.5 * (1 - clamp01((act.t - hit) / 0.5)) : 0;
        if (!thrown && act.t >= hit) {
          thrown = true;
          throwSpray(spray, t, new THREE.Vector3(0, 2, 3.6), 1.3, 1.2, 11);
        }
      } else if (act.kind === "cast") {
        // Gathers back, then thrusts: a jet shoots from its fists, and the whirl at its feet spins out wide.
        const c = act.t;
        pitch = along(SPELL.pitch, c);
        lean += along(SPELL.lean, c);
        twist = along(SPELL.twist, c);
        rise = along(SPELL.rise, c);
        sweep = along(SPELL.sweep, c);
        jetK = along(SPELL.jet, c);
        surgeAge = c - CAST.emit;
        surgeMax = 4;
        spin += 4 * clamp01(c / CAST.emit) * (c < CAST.emit + 0.3 ? 1 : 0.3);
        if (!thrown && c >= CAST.emit) {
          thrown = true;
          throwSpray(spray, t, new THREE.Vector3(0, 8.2, 3.2), 0.4, 0.3, 16);
        }
      } else if (act.kind === "hit") {
        // Knocked back, and rippling like jelly, spray thrown off it all round.
        lean += along(FLINCH.lean, act.t) * 1.4;
        wobble = Math.sin(act.t * 42) * 0.11 * (1 - act.t / FLINCH.over);
        if (!thrown) {
          thrown = true;
          throwSpray(spray, t, new THREE.Vector3(0, 7.6, 0), Math.PI, 1, 8);
        }
      }
    }

    // The whirl and the foam bands turn, faster as it moves or strikes; the whole body flows.
    tiers.forEach((tier, i) => {
      turn[i] += dt * tier.speed * spin;
      tier.p.joint.rotation.set(-moving * 0.07 * (i + 1) + lean * 0.2, turn[i], sway(t, i, 0.03, 1.2));
    });
    bands.forEach((b, i) => {
      bandTurn[i] += dt * b.speed * spin;
      b.p.joint.rotation.set(sway(t, i * 2, 0.12, 1.1), bandTurn[i], sway(t + 2, i, 0.1, 0.9));
    });
    wake.joint.scale.set(1 + sway(t, 0, 0.05, 1.3) + moving * 0.1, 1, 1 + sway(t, 0, 0.05, 1.3) + moving * 0.1);
    column.forEach((seg, i) => {
      seg.joint.rotation.set(lean / 3 + sway(t, i, 0.05, 1, 1) + (i === 2 ? wobble : 0), twist / 3, sway(t + 1.3, i, 0.06) + a.swing * 0.05 * moving - wobble * (i - 1) * 0.5);
      const pulse = 1 + sway(t + i, i, 0.035, 1.3) + wobble * (i % 2 ? 1 : -1);
      seg.joint.scale.set(pulse, 1 + sway(t, i + 2, 0.045, 1.1) - wobble * 0.5, pulse);
    });
    for (const b of bubbles) {
      const q = bubbleAt(t, b.phase);
      const y = -1.8 + q.k * 4;
      const r = ringAt(b.rings, y);
      b.p.joint.position.set(Math.sin(q.around) * r.rx * 0.96, y, Math.cos(q.around) * r.rz * 0.96);
      b.p.joint.scale.setScalar(0.001 + q.size);
    }
    core.joint.scale.setScalar(1 + sway(t, 0, 0.12, 1.8) + (act && act.kind === "cast" ? 0.35 * jetK : 0));
    head.joint.rotation.set(-lean * 0.7 + a.breath * 0.04 + (pitch !== null && pitch < -2 ? -0.25 : 0), sway(t, 0, 0.12, 0.4, 0) + twist * 0.5, sway(t, 1, 0.05, 0.9));

    // Arms: swinging against each other as it glides, flowing as it stands, thrown as it strikes.
    arms.forEach((m, i) => {
      const flow = sway(t, i * 2 + 1, 0.1, 0.8);
      const p = pitch !== null ? pitch : 0.1 + flow - m.s * a.swing * 0.55 * moving;
      m.up.joint.rotation.set(p, m.s * sweep * 0.8, m.s * (0.2 + sway(t + i, 0, 0.06, 1.4) + (pitch !== null ? sweep * 0.5 : 0)));
      m.fore.joint.rotation.set(-(bend + sway(t, i * 2 + 2, 0.12, 1.6, 0.5)), 0, m.s * sway(t, i, 0.08, 1.3));
      m.hand.joint.rotation.set(-0.2 * bend + sway(t, i * 2 + 3, 0.15, 1.9, 0.6), 0, m.s * sway(t, i + 3, 0.1, 1.5, 0.4));
    });

    jet.joint.rotation.z = t * 12;
    jet.joint.scale.set(0.2 + jetK * 0.8, 0.2 + jetK * 0.8, 0.001 + jetK);
    jet.joint.position.set(0, 8.2 + rise * 0.2, 2.2 + shove * 0.4);
    // The ring of foam: out and thinning as the blow or the spell lands, then gone.
    const reach = surgeAge >= 0 && surgeAge < 0.5 ? clamp01(surgeAge / 0.45) : 1;
    const ringShown = surgeAge >= 0 && surgeAge < 0.5;
    surge.joint.scale.set(ringShown ? 0.5 + (surgeMax - 0.5) * reach : 0.001, ringShown ? 1.2 - reach : 0.001, ringShown ? 0.5 + (surgeMax - 0.5) * reach : 0.001);
    surge.joint.rotation.y = t * 5;

    for (const { d, p } of drops) {
      const at = dropAt(d, t);
      if (at) p.joint.position.set(at.x, at.y, at.z);
      p.joint.scale.setScalar(at ? 0.001 + at.size : 0.001);
    }

    // The whole of it: bobbing as it breathes, squashed as it crashes down, stretched as it rears up, sunk when felled.
    const sink = Math.max(0.08, level);
    const wide = 1 + (1 - level) * 0.55;
    top.scale.set(BIG * wide * (1 - rise * 0.03), BIG * sink * (1 + rise * 0.05), BIG * wide * (1 - rise * 0.03));
    top.position.set(0, BIG * (a.breath * 0.12 + moving * Math.abs(Math.sin(t * 5)) * 0.2), BIG * shove);
    top.rotation.set(0, 0, 0);
  };
  // It sinks and spreads in its own way (`animate`, level), never thrown about as a ragdoll.
  return { parts, animate, acts: true, clean: true, reshapes: true, ownFall: 0.5 };
}

/** A point on a lengthwise loft: `z` along it, `a` radians round it from straight up (toward +x), `by` outside it. */
function onHide(spans: readonly Span[], z: number, a: number, by = 0): Pt {
  const r = ringAt(spans as readonly Ring[], z);
  return [Math.sin(a) * (r.rx + by), r.dz + Math.cos(a) * (r.rz + by), z];
}

/**
 * A hide over part of a lengthwise loft of `sides` sides (an even number) that swells and narrows along its
 * length, where pelt's one flat-sided piece would let the body show through: between `z0` and `z1`, round it
 * from angle `a0` to `a1` (radians from straight up, toward +x), `by` outside it, a piece to each stretch of
 * the loft and a face to each of its faces. Each piece goes a little way into the body, so a narrow one is still a solid.
 */
function hide(part: Part, color: string, spans: readonly Span[], sides: number, z0: number, z1: number, a0: number, a1: number, by = 0.12) {
  const along = [z0, ...spans.map((s) => s[0]).filter((z) => z > z0 && z < z1), z1];
  const step = (Math.PI * 2) / sides;
  const round = [a0];
  for (let a = (Math.floor(a0 / step) + 0.5) * step; a < a1; a += step) if (a > a0) round.push(a);
  round.push(a1);
  for (let i = 0; i + 1 < along.length; i++) part.shape(color, [along[i], along[i + 1]].flatMap((z) => round.flatMap((a) => [onHide(spans, z, a, by), onHide(spans, z, a, by - 0.4)])));
}

/**
 * A two-boned leg with its knee held high, as a spider's is: how far above level the thigh points and then the
 * shin (radians), for a foot `out` from the hip along the ground and `up` above it (below it: under 0). A foot
 * out of reach is brought in along the same line.
 */
function kneeHigh(out: number, up: number, thigh: number, shin: number): [number, number] {
  const d = Math.min(thigh + shin - 0.01, Math.max(Math.abs(thigh - shin) + 0.01, Math.hypot(out, up)));
  const toFoot = Math.atan2(up, out);
  const e1 = toFoot + Math.acos((thigh * thigh + d * d - shin * shin) / (2 * thigh * d));
  return [e1, Math.atan2(Math.sin(toFoot) * d - Math.sin(e1) * thigh, Math.cos(toFoot) * d - Math.cos(e1) * thigh)];
}

/**
 * A spider's four legs a side, front to back: where the hip is along the body (z, from its middle) and out from
 * it (x), which way the leg points (radians round from straight ahead), how far out its foot stands, and how
 * long it is beside the others. The first and last pairs are the longest.
 */
const SPIDER_LEGS: readonly (readonly [z: number, x: number, yaw: number, reach: number, long: number])[] = [
  [1.9, 1.65, 0.5, 7.4, 1],
  [0.8, 2.1, 1.15, 7, 0.94],
  [-0.3, 2.1, 1.9, 6.6, 0.9],
  [-1.3, 1.7, 2.5, 7.6, 1.04],
];
/** A spider's walk: how far each foot goes fore and aft of where it stands, and how high it is lifted on the way forward. */
const SCUTTLE = { stride: 1.9, lift: 2.2 };

/**
 * A giant hunting spider, eyes toward +z: a low head-and-chest with a cluster of lit eyes, two fangs and two
 * feelers under them, a fat abdomen behind with a marking down its back, and eight legs, each jointed at a knee
 * held high over its body. The legs walk in two sets of four, turn about; each foot is put where it should
 * stand and the leg bent to reach it (see kneeHigh), so the body can sink, sway and lunge over planted feet.
 * `look`: a Giant Spider (`hunter`, three pale diamonds down its back); the Broodmother (`brood`), a little bigger (a
 * boss is drawn larger besides) and much heavier, spined, and an hourglass for its marking; or one of her Spiderlings
 * (`hatchling`), with no marking at all (it is drawn small: WorldRenderer enemySize); or a Huntsman (`huntsman`): flat and
 * slim-bodied, its legs longer and spread far out and banded, mottled rather than marked, with a row of eyes across its brow.
 */
function spider(top: THREE.Group, shell = "#24332b", dark = "#121a16", back = "#3f7d3c", mark = "#dbe6b4", glow = "#9dff5a", look: "hunter" | "brood" | "hatchling" | "huntsman" = "hunter"): Rig {
  const brood = look === "brood";
  const huntsman = look === "huntsman";
  /** How flat its body is drawn (1: a hunter's), how far out its legs are spread, and how much longer they are. */
  const [flat, sprawl, lanky] = huntsman ? [0.62, 1.3, 1.18] : [1, 1, 1];
  const parts: Part[] = [];
  // Modelled at a hound's size, and drawn `k` times that: each part's meshes are scaled, and its joints set as far apart.
  const k = brood ? 1.08 : 1;
  const stout = brood ? 1.22 : huntsman ? 0.8 : 1;
  const part = (parent: THREE.Object3D, x: number, y: number, z: number) => {
    const p = (parts[parts.length] = new Part(parent, x * k, y * k, z * k));
    p.skin.scale.setScalar(k);
    return p;
  };
  /** The middle of the head-and-chest, above the ground and ahead of the figure's own middle. */
  const [cy, cz] = [huntsman ? 3.4 : 4.2, 1.6];
  const chest = part(top, 0, cy, cz);
  chest.skin.scale.y *= flat;
  // A low shield, widest behind its middle and blunt in front, its back coloured and the plate under it dark.
  const carapace: Span[] = [[-2.7, 1, 0.85, 0.15], [-1.9, 2.1, 1.5, 0.3], [-0.3, 2.65, 1.9, 0.4], [1.1, 2.45, 1.8, 0.3], [2.2, 1.95, 1.5, 0.15], [2.9, 1.45, 1.15, 0.05], [3.2, 0.75, 0.65, 0]];
  lengthwise(chest, shell, carapace, 10);
  hide(chest, back, carapace, 10, -2.1, 1.5, -0.8, 0.8, 0.1);
  hide(chest, dark, carapace, 10, -2.3, 0.3, -0.1, 0.1, 0.18);
  hide(chest, dark, carapace, 10, -2.2, 2.4, Math.PI - 0.8, Math.PI + 0.8, 0.1);
  // The brow the eyes sit in, and the eyes: two great ones in front, one out to each side of them, four small above.
  chest.ball(shell, 1.3, 0, 0.75, 2.05, 1, [1.2, 0.8, 1]);
  for (const s of [-1, 1]) {
    chest.glowBall(glow, 0.46, s * 0.58, 0.72, 3.12);
    chest.glowBall(glow, 0.32, s * 1.36, 0.86, 2.62);
    chest.glowBall(glow, 0.24, s * 0.5, 1.52, 2.55);
    chest.glowBall(glow, 0.22, s * 1.2, 1.42, 1.95);
  }
  // A huntsman's row of eyes across its brow, small and glinting.
  if (huntsman) for (const x of [-1.05, -0.35, 0.35, 1.05]) chest.glowBall(glow, 0.2, x, 1.5, 2.85);
  // The jaws: a stout dark base hung under the eyes, and a long pale fang curving down and in from it.
  const fangs = [-1, 1].map((s) => {
    const jaw = part(chest.joint, s * 0.66, -0.3, 2.7);
    strut(jaw, dark, [0, 0.35, -0.35], [s * 0.08, -1.15, 0.85], 0.68, 0.52, 6);
    jaw.shape(GEAR.bone, [[s * 0.08 - 0.3, -1.2, 0.85], [s * 0.08 + 0.3, -1.2, 0.85], [s * 0.08, -1.2, 1.25], [s * 0.08, -1.2, 0.5], [-s * 0.3, -2.7, 0.8]]);
    return jaw;
  });
  // A feeler either side of them, held out in front and bent down at its tip.
  const feelers = [-1, 1].map((s) => {
    const p = part(chest.joint, s * 1.35, -0.35, 2.3);
    strut(p, shell, [0, 0, 0], [s * 0.55, 0.45, 1.6], 0.44, 0.38, 6);
    p.ball(dark, 0.44, s * 0.55, 0.45, 1.6);
    strut(p, dark, [s * 0.55, 0.45, 1.6], [s * 0.4, -1.2, 2.5], 0.36, 0.2, 6);
    return p;
  });
  // The abdomen, hung from the waist: far bigger than the chest, highest behind its middle, its back coloured.
  const belly = part(chest.joint, 0, 0.2, -2.5);
  belly.skin.scale.y *= flat;
  const sac: Span[] = [[-8.1, 0.7, 0.65, 0.8], [-7.5, 1.8 * stout, 1.6 * stout, 1], [-6.3, 2.9 * stout, 2.6 * stout, 1.35], [-4.5, 3.5 * stout, 3.1 * stout, 1.5], [-2.5, 3.3 * stout, 2.9 * stout, 1.2], [-0.7, 2.3 * stout, 2 * stout, 0.6], [0.4, 0.9, 0.8, 0.1]];
  lengthwise(belly, shell, sac, 10);
  hide(belly, back, sac, 10, -7.3, -1, -1, 1, 0.12);
  hide(belly, dark, sac, 10, -7, -1.2, Math.PI - 0.7, Math.PI + 0.7, 0.1);
  for (const s of [-1, 1]) belly.ball(dark, 0.42, s * 0.35, 0.6, -8.15);
  /** A patch on the abdomen's back with its corners at (z, angle round): a marking. */
  const patch = (color: string, corners: [number, number][]) => {
    const z = corners.reduce((sum, c) => sum + c[0], 0) / corners.length;
    belly.shape(color, [...corners.map(([cz, a]) => onHide(sac, cz, a, 0.2)), onHide(sac, z, 0, 0.36), onHide(sac, z, 0, -0.7)]);
  };
  if (brood) {
    // An hourglass: two wedges, point to point.
    patch(mark, [[-2.3, -0.4], [-2.3, 0.4], [-4.1, -0.07], [-4.1, 0.07]]);
    patch(mark, [[-6.1, -0.44], [-6.1, 0.44], [-4.3, -0.07], [-4.3, 0.07]]);
    // A row of spines down each side of it.
    for (let i = 0; i < 6; i++) {
      const z = -1.5 - i * 1.05;
      for (const s of [-1, 1]) belly.shape(dark, [onHide(sac, z + 0.4, s * 0.8, -0.1), onHide(sac, z - 0.4, s * 0.8, -0.1), onHide(sac, z, s * 0.98, -0.1), onHide(sac, z, s * 0.62, -0.1), onHide(sac, z - 0.7, s * 0.86, 1.3 - Math.abs(i - 2) * 0.16)]);
    }
  } else if (huntsman) {
    // Mottled: blotches of the dark and of the pale scattered over the back, none the same.
    ([[-1.6, 0.5, 0.3, dark], [-2.7, -0.55, 0.36, mark], [-3.6, 0.2, 0.3, dark], [-4.4, -0.45, 0.28, dark], [-5.2, 0.5, 0.32, mark], [-6, -0.2, 0.26, dark]] as const).forEach(([z, a, size, color]) =>
      patch(color, [[z + size, a], [z, a + size * 0.7], [z - size, a], [z, a - size * 0.7]]),
    );
  } else if (look === "hunter") {
    // Three pale diamonds down the back, each smaller than the last, a lit speck either side of each.
    ([[-2.5, 1, 0.34], [-4.6, 0.85, 0.3], [-6.3, 0.6, 0.26]] as const).forEach(([z, half, wide]) => {
      patch(mark, [[z + half, 0], [z, wide], [z - half, 0], [z, -wide]]);
      for (const s of [-1, 1]) belly.glowBall(glow, 0.24, ...onHide(sac, z, s * (wide + 0.34), 0.06));
    });
  }
  // The legs. Each is made as it stands (thigh up and out to the knee, shin out and over to a second bend and
  // down to a point), in its own frame: +z out along the ground the way it points, so it lies in y and z.
  const hipY = cy - 0.45;
  const legs = SPIDER_LEGS.flatMap(([z, x0, yaw, reach0, long0], i) =>
    [1, -1].map((s) => {
      // A huntsman's are longer, and set down further out.
      const [x, reach, long] = [x0 * sprawl, reach0 * sprawl, long0 * lanky];
      const [thigh, shin] = [5.4 * long, 9.4 * long];
      const [e1, e2] = kneeHigh(reach, -hipY, thigh, shin);
      const knee = [Math.sin(e1) * thigh, Math.cos(e1) * thigh];
      const foot = [-hipY - knee[0], reach - knee[1]];
      const bend = [foot[0] * 0.44 + (foot[1] / shin) * 2, foot[1] * 0.44 - (foot[0] / shin) * 2];
      const limb = tone(shell, -0.04);
      const upper = part(top, s * x, hipY, cz + z);
      upper.joint.rotation.order = "YXZ";
      strut(upper, limb, [0, 0, 0], [0, knee[0], knee[1]], 0.68 * stout, 0.5 * stout, 6);
      // Banded: a dark ring part-way along the thigh, and another along the shin below.
      if (huntsman) strut(upper, dark, [0, knee[0] * 0.55, knee[1] * 0.55], [0, knee[0] * 0.72, knee[1] * 0.72], 0.6 * stout, 0.56 * stout, 6);
      const lower = part(upper.joint, 0, knee[0], knee[1]);
      lower.ball(dark, 0.66 * stout, 0, 0, 0, 1);
      strut(lower, limb, [0, 0, 0], [0, bend[0], bend[1]], 0.5 * stout, 0.4 * stout, 6);
      if (huntsman) strut(lower, dark, [0, bend[0] * 0.3, bend[1] * 0.3], [0, bend[0] * 0.55, bend[1] * 0.55], 0.52 * stout, 0.48 * stout, 6);
      lower.ball(dark, 0.5 * stout, 0, bend[0], bend[1], 1);
      strut(lower, dark, [0, bend[0], bend[1]], [0, foot[0], foot[1]], 0.38 * stout, 0.07, 6);
      // Where the foot stands, in the figure's space; which of the two sets of four it walks with.
      const stand = new THREE.Vector3(s * (x + Math.sin(yaw) * reach) * k, 0, (cz + z + Math.cos(yaw) * reach) * k);
      return { upper, lower, thigh: thigh * k, shin: shin * k, e1, e2, yaw: s * yaw, stand, first: (i + (s > 0 ? 0 : 1)) % 2 === 0, front: i === 0, pair: i, side: s };
    }),
  );
  /** Bend a leg so its thigh and shin point `e1` and `e2` above level, the leg turned `yaw` round from straight ahead. */
  const set = (leg: (typeof legs)[number], yaw: number, e1: number, e2: number) => {
    leg.upper.joint.rotation.set(leg.e1 - e1, yaw, 0);
    leg.lower.joint.rotation.set(leg.e2 - e2 - (leg.e1 - e1), 0, 0);
  };
  const inTop = new THREE.Matrix4();
  const at = new THREE.Vector3();
  /** Each spider fidgets on its own beat. */
  const quirk = Math.random() * 20;
  /** Where the walk is in its step, -1 to 1 a quarter turn ahead of the swing: above 0 the first set of feet is in the air. */
  let gait = 0;
  let wasAt = -1;
  let wasSwing = 0;
  const animate = (a: Anim) => {
    const dt = wasAt < 0 ? 0 : Math.max(0, a.t - wasAt);
    if (dt > 0) {
      const rate = (a.swing - wasSwing) / dt;
      const want = Math.sign(rate) * Math.sqrt(Math.max(0, 1 - a.swing * a.swing)) * Math.min(1, Math.abs(rate) / 1.5);
      gait += (want - gait) * Math.min(1, dt * 25);
    }
    wasAt = a.t;
    wasSwing = a.swing;
    if (a.lying) {
      // On its back, tail down, its legs drawn up over it and curled in.
      top.rotation.set(0.12, 0, Math.PI);
      top.position.set(0, (cy + 1.7 + 3.1 * stout) * k, 0);
      chest.joint.rotation.set(0, 0, 0);
      belly.joint.rotation.set(0, 0, 0);
      legs.forEach((leg, i) => set(leg, leg.yaw + (i % 2 ? 0.16 : 0), -0.7 - (i % 3) * 0.08, -2.45 - (i % 2) * 0.14));
      fangs.forEach((jaw) => jaw.joint.rotation.set(0.25, 0, 0));
      feelers.forEach((p) => p.joint.rotation.set(0.5, 0, 0));
      return;
    }
    // Its own moves (FANG, WEB) are posed from their keys; anything else it is leant into, rearing and lunging as it strikes.
    const fang = a.act?.kind === "fang" ? a.act.t : -1;
    const web = a.act?.kind === "web" ? a.act.t : -1;
    const rear = fang >= 0 ? along(FANG.rear, fang) : a.strike;
    const arch = web >= 0 ? along(WEB.arch, web) + Math.sin(web * 70) * along(WEB.shake, web) * 0.06 : 0;
    const pitch = web >= 0 ? along(WEB.pitch, web) : 0;
    const sink = web >= 0 ? along(WEB.sink, web) : 0;
    const brace = web >= 0 ? along(WEB.brace, web) : 0;
    const ahead = fang >= 0 ? along(FANG.reach, fang) * 2.8 : a.strike * 2.6;
    const frontUp = fang >= 0 ? along(FANG.legs, fang) : a.strike;
    // Its fangs: spread wide and lifted as it opens them; below 0, driven down and in.
    const gape = fang >= 0 ? along(FANG.gape, fang) : a.strike;
    // The body over its feet: it rises and sinks as it breathes, rides the walk, and on a strike rears and lunges.
    top.rotation.set(-rear * (fang >= 0 ? 0.42 : 0.24) + pitch, a.swing * 0.04, 0);
    top.position.set(Math.sin(a.t * 0.8 + quirk) * 0.14 * k, ((a.breath + 1) * 0.14 + gait * gait * 0.3 + Math.max(0, rear) * (fang >= 0 ? 1.3 : 0.7) + sink) * k, ahead * k);
    chest.joint.rotation.set(0, 0, 0);
    belly.joint.rotation.set(a.breath * 0.035 + Math.max(0, rear) * 0.14 + arch, -a.swing * 0.07, 0);
    fangs.forEach((jaw, i) => jaw.joint.rotation.set(Math.sin(a.t * 2.3 + i * 2 + quirk) * 0.05 - gape * 1.05, 0, (i ? 1 : -1) * gape * (fang >= 0 ? 0.55 : 0.4)));
    feelers.forEach((p, i) => p.joint.rotation.set(Math.sin(a.t * 3.1 + i * 1.7 + quirk) * 0.14 - a.strike * 0.6, 0, 0));
    top.updateMatrix();
    inTop.copy(top.matrix).invert();
    for (const leg of legs) {
      // Its foot: forward through the air and back along the ground, turn about with the other set.
      const step = leg.first ? 1 : -1;
      const lift = Math.max(0, step * gait);
      at.copy(leg.stand);
      at.z += step * a.swing * SCUTTLE.stride * k;
      at.y += lift * SCUTTLE.lift * k;
      if (leg.front) {
        // The first pair: thrown up and wide on a strike; now and then one taps the ground, standing.
        const tap = Math.max(0, Math.sin(a.t * 0.9 + quirk + leg.side) - 0.9) * 10;
        at.y += (frontUp * 9 + tap * 0.9) * k;
        at.x += leg.side * frontUp * (fang >= 0 ? 2.6 : 2) * k;
        at.z += frontUp * 2.2 * k;
      } else if (leg.pair === 1 && fang >= 0) {
        // The second pair is lifted a little with them as it rears.
        at.y += frontUp * 2.5 * k;
      }
      // Braced to throw silk: every foot set out a little wider.
      at.x += leg.side * brace * 0.9 * k;
      at.applyMatrix4(inTop).sub(leg.upper.joint.position);
      const [e1, e2] = kneeHigh(Math.hypot(at.x, at.z), at.y, leg.thigh, leg.shin);
      set(leg, Math.atan2(at.x, at.z), e1, e2);
    }
  };
  // (No mud: slung this low, all of it would be the colour of the ground.)
  return { parts, animate, clean: true, spins: true };
}

/** The sparring ring's training dummy: a straw sack on a post, with a target painted on its chest. */
function dummy(top: THREE.Group): Rig {
  const straw = "#d9b662";
  const shade = "#b08d3e";
  const body = new Part(top, 0, 0, 0);
  // A post on two crossed feet.
  body.loft(GEAR.wood, [[0, 0.95, 0.95], [6.6, 0.75, 0.75]], 6);
  for (const turn of [0, HALF_PI]) body.shape(GEAR.wood, [...sym([[4, 0, 0.75], [4, 0, -0.75], [4, 0.55, 0.6], [4, 0.55, -0.6]]), [0, 0.95, 0.85], [0, 0.95, -0.85]], 0, 0, 0, [0, turn, 0]);
  // The sack, tied at the bottom, with a target painted on its chest.
  body.loft(straw, [[6.1, 3.15, 2.95], [7.3, 3.5, 3.25], [9.6, 3.75, 3.45], [11.8, 3.75, 3.45], [12.9, 3.3, 3.05], [13.4, 2.4, 2.3]], 8);
  body.loft(shade, [[6, 3.3, 3.1], [6.75, 3.44, 3.22]], 8);
  body.loft("#f4efe2", [[0, 2.1, 2.1], [0.35, 2.1, 2.1]], 10, 0, 9.6, 3.1, [HALF_PI, 0, 0]);
  body.loft("#c8433d", [[0.3, 1, 1], [0.55, 1, 1]], 10, 0, 9.6, 3.1, [HALF_PI, 0, 0]);
  // A crossbar for arms, straw spilling from each end.
  strut(body, GEAR.wood, [-7.3, 11.2, 0], [7.3, 11.2, 0], 0.62);
  for (const s of [-1, 1]) body.loft(shade, [[9.3, 0.75, 0.95], [10.2, 0.92, 1.08], [12, 0.72, 0.88], [12.7, 0.36, 0.42]], 6, s * 6.8, 0, 0);
  // A sack of a head on a leather tie: two button eyes, a stitched mouth, a tuft on top.
  body.loft(GEAR.leather, [[13, 2.55, 2.45], [13.9, 2.45, 2.35]], 8);
  body.loft(straw, [[13.4, 1.6, 1.6], [14.1, 2.75, 2.65], [16, 3.15, 3.05], [17.8, 2.65, 2.55], [18.8, 1.3, 1.3], [19.1, 0.35, 0.35]], 8);
  body.loft(shade, [[18.6, 0.7, 0.7], [19.5, 0.5, 0.5], [20, 0.9, 0.85]], 5);
  for (const s of [-1, 1]) body.ball(OUTLINE, 0.5, s * 1.2, 16.6, 2.82, 1, [1, 1, 0.55]);
  spot(body, shade, 1, 0.22, 0.4, 0, 15, 2.85);
  const animate = (a: Anim) => {
    if (a.lying) {
      top.rotation.set(-HALF_PI, 0, 0);
      top.position.set(0, 3.6, 9);
    } else {
      top.rotation.set(-a.strike * 0.2, 0, Math.sin(a.t * 1.1) * 0.01);
      top.position.set(0, 0, 0);
    }
  };
  return { parts: [body], animate };
}

/**
 * A spitting squid, up out of the water beside a ship: a tall mantle with fins at its tip, two great eyes at the
 * waterline, and arms curled out round its foot. In the water it rides the swell; aboard, it stands on its arms on
 * the deck (Anim.afloat). It rears back to spit.
 */
function squid(top: THREE.Group): Rig {
  const skin = "#b8485a";
  const dark = "#7d2a3c";
  const pale = "#e7a2a8";
  const body = new Part(top, 0, 0, 0);
  // The mantle, standing up out of the water and narrowing to a point.
  body.loft(skin, [[0, 3.1, 3.1], [3, 3.6, 3.5], [7.5, 3.2, 3.1], [11.5, 2.2, 2.1], [14.5, 1.1, 1.05], [16, 0.25, 0.25]], 10);
  // Fins at the tip, and dark spots down its back.
  for (const s of [-1, 1]) body.shape(dark, [[0, 11, 0], [s * 3.4, 13.6, 0], [s * 2.6, 15.2, 0], [0, 15.6, 0]], 0, 0, -0.2);
  for (let i = 0; i < 4; i++) spot(body, dark, 0.7 - i * 0.08, 0.2, 0.4, (i % 2 ? 1 : -1) * 0.9, 4.5 + i * 2.4, -2.9);
  // Two great eyes, low on the mantle where it meets the water, and a pale mouth between them.
  for (const s of [-1, 1]) {
    body.ball("#f3ead8", 0.95, s * 1.8, 3, 2.75, 1, [1, 1, 0.6]);
    body.ball(OUTLINE, 0.55, s * 1.85, 3, 3.25, 1, [1, 1, 0.5]);
  }
  body.ball(pale, 0.7, 0, 1.4, 3.1, 1, [1.2, 0.6, 0.6]);
  // Arms curled out round its foot, at the waterline, and two longer tentacles reaching up.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const [x, z] = [Math.cos(a), Math.sin(a)];
    strut(body, skin, [x * 2.6, 0.6, z * 2.6], [x * 5.6, 0.2, z * 5.6], 0.55);
    strut(body, skin, [x * 5.6, 0.2, z * 5.6], [x * 6.8, 1.4, z * 6.8], 0.4);
  }
  for (const s of [-1, 1]) {
    strut(body, skin, [s * 3, 1.2, 1.4], [s * 6, 7, 2.4], 0.45);
    strut(body, skin, [s * 6, 7, 2.4], [s * 5.2, 9.6, 3.2], 0.35);
    body.ball(pale, 0.7, s * 5.2, 9.6, 3.2, 1, [1, 1.3, 1]);
  }
  const animate = (a: Anim) => {
    if (a.lying) {
      top.rotation.set(0, 0, HALF_PI * 0.9);
      top.position.set(0, -2, 0);
      return;
    }
    // In the water it rides the swell, sunk to its eyes. Come aboard, it stands up on its curled arms on the deck and
    // sways where it stands. Either way it rears back as it spits.
    if (a.afloat) {
      top.rotation.set(-a.strike * 0.35 + Math.sin(a.t * 1.3) * 0.04, 0, Math.sin(a.t * 0.9) * 0.06);
      top.position.set(0, Math.sin(a.t * 1.6) * 0.5 - 1, 0);
    } else {
      top.rotation.set(-a.strike * 0.35 + Math.sin(a.t * 1.1) * 0.03, 0, Math.sin(a.t * 0.8) * 0.05);
      top.position.set(0, Math.abs(Math.sin(a.t * 1.4)) * 0.15, 0);
    }
  };
  return { parts: [body], animate, clean: true };
}

/**
 * A Kraken hauled up onto a ship's rail by its arms on her mast (EnemyDef `climbs`), in its own units: where its body
 * sits (`sit` above the rail's height, its front `front` back from the rail), how far it leans onto her deck, how far
 * down its lesser arms hang, and its two anchoring arms (straight down, and stretched so much more long).
 */
const ABOARD = { sit: -3, front: 2.5, lean: 0.3, hangDip: 1.0, anchorDip: 1.35, anchorStretch: 1.6 };

/**
 * A kraken's colours, one skin for its body, its arms and the coils they wind round what they hold (SpellFx.coil): its
 * skin, its dark mottling (and the middles of its suckers), and its pale suckers.
 */
export const KRAKEN_LOOK = { skin: "#5d3a5e", dark: "#35203a", pale: "#c99ab0" } as const;

/**
 * A kraken, up out of the deep beside a ship: a great domed mantle, mottled and ridged, two huge eyes under heavy brows
 * at the waterline, a hooked beak between them, and the roots of its arms spread out round it in the water. It rides
 * the swell low and slow, and rears up to strike.
 */
function kraken(top: THREE.Group): Rig {
  const { skin, dark, pale } = KRAKEN_LOOK;
  const body = new Part(top, 0, 0, 0);
  // The mantle: broad at the water, swelling, then narrowing to a blunt crown leaning back.
  body.loft(skin, [[-1, 6.2, 5.6], [3, 7.4, 6.8], [8, 7, 6.4], [13, 5.6, 5.2], [17.5, 3.6, 3.4], [20.5, 1.6, 1.5], [21.6, 0.3, 0.3]], 12, 0, 0, -1.2);
  // Ridges down its back, and dark mottling.
  for (let i = 0; i < 5; i++) body.ball(dark, 0.9 - i * 0.08, 0, 6 + i * 3.1, -6.1 + i * 0.6, 1, [0.6, 1.6, 0.6]);
  for (let i = 0; i < 9; i++) spot(body, dark, 1 - (i % 3) * 0.2, 0.25, 0.4, (i % 2 ? 1 : -1) * (2 + (i % 4)), 4 + i * 1.6, -5.4 + (i % 3) * 0.6);
  // The eyes: huge, a hot amber, slit-pupilled and glaring: a heavy lid slants down across the top of each toward
  // the middle, under a ridged brow slanting the same way, so it scowls; a red rim round the bottom of each.
  for (const s of [-1, 1]) {
    body.ball("#f29a2e", 1.7, s * 3.4, 4.2, 5.3, 1, [1, 1, 0.55]);
    body.ball("#b8321e", 1.75, s * 3.4, 3.95, 5.2, 1, [1, 0.75, 0.5]);
    body.ball("#f29a2e", 1.45, s * 3.4, 4.3, 5.55, 1, [1, 0.95, 0.5]);
    body.ball(OUTLINE, 1.15, s * 3.45, 4.15, 6.15, 1, [0.2, 1, 0.35]);
    // The lid, low at the inner corner and higher at the outer, its edge cutting across the eye.
    strut(body, dark, [s * 5.3, 5.8, 5.4], [s * 1.7, 4.75, 6.05], 0.8, 0.7);
    // The brow over it, the same slant, standing out from the head.
    strut(body, dark, [s * 5.8, 6.7, 5.0], [s * 1.4, 5.35, 6.1], 0.95, 0.8);
  }
  // The beak, hooked down, between and below the eyes: its two halves on parts of their own, to gape and snap shut.
  const upper = new Part(body.joint, 0, 2.6, 6.4);
  upper.shape("#2b2420", [[-1.1, 0, 0], [1.1, 0, 0], [0, -2.2, 1.2]], 0, 0, 0);
  const lower = new Part(body.joint, 0, 1.2, 6.6);
  lower.shape("#2b2420", [[-0.8, 0, 0], [0.8, 0, 0], [0, -1.8, 0.6]], 0, 0, 0);
  /** How far short of whoever it bites its beak closes, in the world's units. */
  const SNAP_SHORT = 0.7;
  /** When it was last drawn, and how far it has sunk, dead: 0 as it dies, 1 gone under. */
  let was = -1;
  let sinking = 0;
  /** How far it is hauled up onto her rail (0 in the sea, 1 up), and where it was last hauled to, to ease back down from. */
  let aboard = 0;
  let last = { up: -2, z: 0 };
  /** Where its beak closes, in its own frame: what its bite brings to whoever it bites. */
  const BEAK = { y: 1.0, z: 7.4 };
  // Its lesser arms, spread round it in the water: each thick at the root and tapering to a fine tip that curls up out
  // of the sea, suckers along the inside of the curl, a chain of segments bent joint by joint (posed in `animate`, so
  // they writhe). None in front of its face, where its beak is.
  // (Its body sits 2 down in the water, so the sea is about 2 up its body: they root just under that, from its side,
  // and lie along the surface. Its eyes are a little either side of its front, so `gap` keeps them clear of those.)
  const SMALL = { count: 8, segs: 9, len: 1.7, root: 1.7, tip: 0.26, gap: 1.35, out: 6.2, up: 1.85 };
  const small: { segs: Part[]; curl: number; dip: number; phase: number; anchor: boolean }[] = [];
  for (let i = 0; i < SMALL.count; i++) {
    const a = Math.PI / 2 + SMALL.gap + ((Math.PI * 2 - SMALL.gap * 2) * i) / (SMALL.count - 1);
    // Laid out along the water, away from its body: its own +y runs outward, its -z up.
    const holder = new THREE.Group();
    holder.position.set(Math.cos(a) * SMALL.out, SMALL.up, Math.sin(a) * SMALL.out);
    holder.rotation.y = Math.PI / 2 - a;
    body.joint.add(holder);
    const segs: Part[] = [];
    let parent: THREE.Object3D = holder;
    for (let j = 0; j < SMALL.segs; j++) {
      const part = new Part(parent, 0, j === 0 ? 0 : SMALL.len, 0);
      if (j === 0) part.joint.rotation.x = Math.PI / 2;
      const [r0, r1] = [j / SMALL.segs, (j + 1) / SMALL.segs].map((k) => SMALL.root + (SMALL.tip - SMALL.root) * k);
      strut(part, skin, [0, 0, 0], [0, SMALL.len * 1.08, 0], r0, r1);
      // Suckers in a row down the inside of its curl, smaller toward the tip.
      if (j >= 1) part.ball(pale, r0 * 0.38, 0, SMALL.len * 0.5, -r0 * 0.78, 1, [1, 0.7, 0.6]);
      segs.push(part);
      parent = part.joint;
    }
    // Each its own: how steeply it runs down into the sea from its root (`dip`, radians), and how far its tip curls back up.
    // The two at its back (nearest straight behind it) anchor it: hauled up on her rail, they reach down into the sea.
    const anchor = Math.abs(Math.atan2(Math.sin(a - Math.PI * 1.5), Math.cos(a - Math.PI * 1.5))) < 0.45;
    small.push({ segs, curl: 0.75 + ((i * 37) % 10) / 20, dip: [0.3, 0.55, 0.4, 0.6, 0.25, 0.5, 0.45, 0.58][i % 8], phase: i * 1.7, anchor });
  }
  const animate = (a: Anim) => {
    const dt = was < 0 ? 0 : Math.min(0.1, Math.max(0, a.t - was));
    was = a.t;
    // Hauled up onto her rail (Anim.holding: a Kraken whose arms hold her mast, EnemyDef `climbs`), eased up and back.
    aboard += ((!a.lying && a.holding ? 1 : 0) - aboard) * Math.min(1, dt * 1.4);
    // Its lesser arms writhe: each lies a little down into the sea at the root and curls up toward its tip, the curl
    // and a sideways sway running along it as a slow wave. Limp, lying down. Up on her rail, they hang down, and the
    // two at its back reach right down into the sea, long and straight, to anchor it.
    for (const arm of small) {
      const reachDown = arm.anchor ? aboard : 0;
      const stretch = 1 + reachDown * ABOARD.anchorStretch;
      arm.segs.forEach((part, j) => {
        const k = j / (SMALL.segs - 1);
        const wave = Math.sin(a.t * 1.3 + arm.phase - j * 0.55);
        // Angled down into the sea from the root, so most of it is under the water and only some of it, and the curl
        // of its tip, shows; the wave lifts a little more of it out now and then.
        const dip = arm.dip + aboard * ((arm.anchor ? ABOARD.anchorDip : ABOARD.hangDip) - arm.dip);
        const bend = a.lying ? 0.04 : j === 0 ? dip + wave * 0.05 : -(k * k * arm.curl * 0.3 * (1 - reachDown) + wave * 0.08 * (0.2 + k));
        if (j === 0) part.joint.rotation.set(Math.PI / 2 + bend, 0, 0);
        else {
          part.joint.rotation.set(bend, 0, a.lying ? 0 : Math.sin(a.t * 0.9 + arm.phase + j * 0.4) * 0.07);
          part.joint.position.y = SMALL.len * stretch;
        }
        part.skin.scale.y = stretch;
      });
    }
    // Lying (Rig.ownFall): knocked flat, it slumps back in the water; dead (Anim.down), it goes on to sink slowly out of
    // sight where it is, tipping back as it goes, over three seconds or so.
    if (a.lying) {
      sinking = a.down ? Math.min(1, sinking + dt / 3.2) : 0;
      top.rotation.set(-0.3 - sinking * 0.35, 0, 0.12 + sinking * 0.1);
      top.position.set(0, -2.6 - sinking * sinking * 30, 0);
      return;
    }
    sinking = 0;
    // Low in the water, rising and falling slowly with the swell; it rears up and forward to strike. Hauled up on her
    // rail, its body lies over it, leaning onto her deck (its front at the rail, its base at her deck's height).
    const swell = Math.sin(a.t * 0.9) * 0.6 - 2;
    const hauled = a.holding ? { up: a.holding.up * a.scale + ABOARD.sit, z: Math.max(0, a.holding.across * a.scale - ABOARD.front) } : last;
    last = hauled;
    const base = { y: swell + (hauled.up - swell) * aboard, z: hauled.z * aboard, pitch: ABOARD.lean * aboard };
    const snap = a.act?.kind === "snap" ? a.act.t : -1;
    if (snap < 0) {
      top.rotation.set(base.pitch - a.strike * 0.25 + Math.sin(a.t * 0.7) * 0.03, 0, Math.sin(a.t * 0.5) * 0.04);
      top.position.set(0, base.y + a.strike * 2, base.z);
      upper.joint.position.y = 2.6;
      lower.joint.position.y = 1.2;
      lower.joint.rotation.x = 0;
      return;
    }
    // Its bite (KRAKEN_SNAP): reared up and back, then heaved forward over her rail, its beak brought to whoever it
    // bites (Anim.aim, in its own units: it faces them), its head pitched down onto them.
    const pitch = base.pitch + along(KRAKEN_SNAP.pitch, snap);
    const rise = along(KRAKEN_SNAP.rise, snap) * 5;
    const reach = along(KRAKEN_SNAP.reach, snap);
    const shake = along(KRAKEN_SNAP.shake, snap) * Math.sin(a.t * 38) * 0.035;
    const gape = along(KRAKEN_SNAP.gape, snap);
    const [c, s] = [Math.cos(pitch), Math.sin(pitch)];
    // Where its beak is with its head pitched so, and where it must be: at them, or a little ahead with nobody said.
    const beak = { y: BEAK.y * c - BEAK.z * s, z: BEAK.y * s + BEAK.z * c };
    // It bites at them from just in front, so its head does not swallow them from sight.
    const to = a.aim ? { y: a.aim.up * a.scale, z: Math.max(0, a.aim.across - SNAP_SHORT) * a.scale } : { y: BEAK.y + 3, z: BEAK.z + 4 };
    const restY = base.y + rise;
    top.rotation.set(pitch, 0, shake);
    top.position.set(0, restY + (to.y - beak.y - restY) * reach, base.z + Math.max(0, to.z - beak.z - base.z) * reach);
    upper.joint.position.y = 2.6 + gape * 0.5;
    lower.joint.position.y = 1.2 - gape * 1.1;
    lower.joint.rotation.x = -gape * 0.35;
  };
  return { parts: [body, upper, lower, ...small.flatMap((arm) => arm.segs)], animate, clean: true, snaps: true, ownFall: 0 };
}

/**
 * One of a kraken's arms, up out of the water beside a ship: a great tentacle rising and curling over at its tip, its
 * suckers along the inside of the curl. It sways, and whips forward to strike.
 */
function krakenArm(top: THREE.Group): Rig {
  // One skin, its body's (KRAKEN_LOOK), from the water to its tip.
  const { skin, dark, pale } = KRAKEN_LOOK;
  const body = new Part(top, 0, 0, 0);
  // Its line: up out of the water a little behind where it stands, high over her rail, and arching on over the deck,
  // its tip hanging down toward whoever it is reaching for (the way it faces). A long reach, so it clears the bulwark.
  const N = 32;
  /**
   * Where segment `i` starts along it (0 where it breaks the surface, 1 at its tip): set closer together low down, so its
   * rise out of the water curves smoothly, and starting well under the surface, so its foot is never seen.
   */
  const DEEP = 0.22;
  const tOf = (i: number) => -DEEP + (1 + DEEP) * Math.pow(i / N, 1.2);
  /** How many of its segments, at the tip, hang loose: they trail the rest as it moves. */
  const LOOSE = 10;
  const at = (t: number): THREE.Vector3 => {
    // Below the surface (t under 0) it runs on straight down into the deep.
    if (t < 0) return new THREE.Vector3(0, t * 60 - 2, -5 + t * 8);
    const up = Math.sin(t * Math.PI * 0.78) * 34 + t * 4;
    const reach = -5 + t * 26 - Math.pow(t, 3) * 4;
    return new THREE.Vector3(Math.sin(t * 4) * 1.4, up - 2, reach);
  };
  // Each segment is a part of its own, drawn along its own length from its foot, and posed every frame: where its foot
  // is, which way it lies, and how long it is drawn (never thicker). So the arm can be laid along any line: its own
  // shape as it stands and strikes, its loose tip trailing; or, holding someone, out of the sea and over her rail down
  // onto them (`held`).
  const UP_Y = new THREE.Vector3(0, 1, 0);
  const segs: { part: Part; a: THREE.Vector3; dir: THREE.Vector3; len: number }[] = [];
  for (let i = 0; i < N; i++) {
    const [t0, t1] = [tOf(i), tOf(i + 1)];
    const thick = 3.6 * (1 - Math.max(0, t0) * 0.72);
    const [a, b] = [at(t0), at(t1)];
    const along = b.clone().sub(a);
    const len = along.length();
    const part = new Part(body.joint, a.x, a.y, a.z);
    part.skin.quaternion.setFromUnitVectors(UP_Y, along.clone().normalize());
    strut(part, skin, [0, 0, 0], [0, len, 0], thick);
    // Suction cups in two rows down the inside of its curve, in the segment's own frame (its length along y, the
    // inside of the curve toward +z): smaller toward the tip, each a pale ring with a dark middle.
    if (i >= 1) {
      for (const [k, side] of [[0.3, -1], [0.75, 1]] as const) {
        const cup = thick * 0.34;
        part.ball(pale, cup, side * thick * 0.42, len * k, thick * 0.82, 1, [1, 0.7, 1]);
        part.ball(dark, cup * 0.45, side * thick * 0.42, len * k, thick * 0.82 + cup * 0.4, 1, [1, 0.6, 1]);
      }
    }
    if (i === N - 1) strut(part, skin, [0, len, 0], [0, len + 3, 1.5], 0.45);
    segs.push({ part, a, dir: along.normalize(), len });
  }
  const FIRST_LOOSE = N - LOOSE;
  // How each loose segment trails: a lagging copy of the arm's lean, each further up slower; its bend is the gap.
  const trail = Array.from({ length: LOOSE }, () => 0);
  let was = -1;
  /** How far it leans as drawn: its moves' poses as they go, and eased between them. */
  let shown = 0;
  /** How far it has gone over to holding someone (0: its own shape; 1: laid over her rail onto them). */
  let holdK = 0;
  /** How far it has sunk, down (Anim.down) and lying: 0 as it dies, 1 gone under. */
  let sinking = 0;
  const q = new THREE.Quaternion();
  const q2 = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const w = new THREE.Vector3();
  /** Turn a direction about the arm's crosswise axis (x), as a lean forward is turned. */
  const tip = (d: THREE.Vector3, by: number) => v.set(d.x, d.y * Math.cos(by) - d.z * Math.sin(by), d.y * Math.sin(by) + d.z * Math.cos(by));
  /** Its own shape, its loose tip bent by `bends` (one for each loose segment, adding up), into `out`: each segment's foot and way. */
  const ownShape = (bends: number[], out: { at: THREE.Vector3; dir: THREE.Vector3; len: number }[]) => {
    let turned = 0;
    const end = new THREE.Vector3();
    segs.forEach((g, i) => {
      if (i < FIRST_LOOSE) {
        out[i].at.copy(g.a);
        out[i].dir.copy(g.dir);
      } else {
        turned += bends[i - FIRST_LOOSE];
        out[i].at.copy(end);
        out[i].dir.copy(tip(g.dir, turned));
      }
      out[i].len = g.len;
      end.copy(out[i].at).addScaledVector(out[i].dir, g.len);
    });
  };
  /**
   * Holding someone `ahead` across and `up` high from its foot (in its own units): laid out of the sea, barely over her
   * rail, and down onto them. Held from somewhere else (`from`, in its own units: a kraken's body hauled up on her
   * rail), it runs from there instead, over and down onto them, and none of it is left in the sea.
   */
  const heldShape = (ahead: number, up: number, out: { at: THREE.Vector3; dir: THREE.Vector3; len: number }[], from?: THREE.Vector3) => {
    // A smooth curve: from deep under the water below it (or from `from`), up, cresting a little above them a short way
    // out from them (the rail), and coming down onto their middle.
    const p0 = from ? from.clone() : new THREE.Vector3(0, -16, -6);
    const p1 = from ? new THREE.Vector3(from.x * 0.7, Math.max(from.y, up) + 6, from.z + (ahead - from.z) * 0.25) : new THREE.Vector3(0, up + 6, ahead * 0.15);
    const p2 = from ? new THREE.Vector3(from.x * 0.2, up + 7, from.z + (ahead - from.z) * 0.75) : new THREE.Vector3(0, up + 9, ahead * 0.75);
    const p3 = new THREE.Vector3(0, up, ahead);
    const point = (u: number, o: THREE.Vector3) => {
      const r = 1 - u;
      return o.set(0, 0, 0).addScaledVector(p0, r * r * r).addScaledVector(p1, 3 * r * r * u).addScaledVector(p2, 3 * r * u * u).addScaledVector(p3, u * u * u);
    };
    // Its segments laid along it end to end, each its own share of the curve's length (as long a share as it has of the arm's).
    const SAMPLES = 64;
    const pts = Array.from({ length: SAMPLES + 1 }, (_, k) => point(k / SAMPLES, new THREE.Vector3()));
    const cum = [0];
    for (let k = 1; k <= SAMPLES; k++) cum.push(cum[k - 1] + pts[k].distanceTo(pts[k - 1]));
    const total = cum[SAMPLES];
    const whole = segs.reduce((n, g) => n + g.len, 0);
    const atLength = (d: number, o: THREE.Vector3) => {
      let k = 1;
      while (k < SAMPLES && cum[k] < d) k++;
      const f = (d - cum[k - 1]) / Math.max(1e-6, cum[k] - cum[k - 1]);
      return o.copy(pts[k - 1]).lerp(pts[k], Math.max(0, Math.min(1, f)));
    };
    let gone = 0;
    segs.forEach((g, i) => {
      const from = (gone / whole) * total;
      gone += g.len;
      const to = (gone / whole) * total;
      atLength(from, out[i].at);
      atLength(to, w);
      out[i].len = Math.max(0.01, w.distanceTo(out[i].at));
      out[i].dir.copy(w).sub(out[i].at).normalize();
    });
  };
  const own = segs.map(() => ({ at: new THREE.Vector3(), dir: new THREE.Vector3(), len: 0 }));
  const hold = segs.map(() => ({ at: new THREE.Vector3(), dir: new THREE.Vector3(), len: 0 }));
  const animate = (a: Anim) => {
    const dt = was < 0 ? 0 : Math.min(0.1, Math.max(0, a.t - was));
    was = a.t;
    const lash = a.act?.kind === "lash" ? a.act.t : -1;
    const coil = a.act?.kind === "coil" ? a.act.t : -1;
    // Holding someone (and doing nothing else), it lays itself over her rail onto them and holds still.
    const held = !a.lying && !!a.holding && lash < 0 && coil < 0;
    holdK += ((held ? 1 : 0) - holdK) * Math.min(1, dt * 3);
    // Its slap (TENTACLE_LASH) and its grip (TENTACLE_COIL) are posed from their keys: drawn back away from her, then
    // thrown forward over her deck. Anything else it leans into; holding someone, it stands straight, its line laid out.
    const want = a.lying ? -HALF_PI * 0.7 : lash >= 0 ? along(TENTACLE_LASH.pose, lash) : coil >= 0 ? along(TENTACLE_COIL.pose, coil) : held ? 0 : a.strike * 0.45;
    shown = lash >= 0 || coil >= 0 ? want : shown + (want - shown) * Math.min(1, dt * 3);
    const lean = shown;
    const shake = lash >= 0 ? along(TENTACLE_LASH.shake, lash) * Math.sin(a.t * 40) * 0.04 : 0;
    const twist = coil >= 0 ? along(TENTACLE_COIL.twist, coil) * Math.sin(a.t * 9) * 0.18 : 0;
    const lift = lash >= 0 ? along(TENTACLE_LASH.lift, lash) * 3 : 0;
    // Its idle sway and bob, gone while it holds someone: then it holds still, locked on them.
    const idle = 1 - holdK;
    const sway = Math.sin(a.t * 1.3) * 0.07 * idle;
    top.rotation.set(lean + shake + sway, Math.sin(a.t * 0.6) * 0.12 * idle + twist, Math.sin(a.t * 1.1) * 0.06 * idle + shake);
    // Dead (Rig.ownFall), it goes limp and slides down into the sea where it stands, over a second and a half or so.
    // Knocked flat and not down, it slumps back across the water and lies there.
    sinking = a.lying && a.down ? Math.min(1, sinking + dt / 1.6) : 0;
    top.position.set(0, a.lying ? -2 - sinking * sinking * 42 : Math.sin(a.t * 1.5) * 0.5 * idle - 2 + lift, 0);
    // The loose tip trails the arm: drawn back, it hangs on forward a moment then follows back further; thrown forward,
    // it lags and then whips over. A little droop of its own weight, and a ripple running up it.
    const bends = trail.map((_, i) => {
      trail[i] += (lean - trail[i]) * Math.min(1, dt * Math.max(1.2, 5.5 - i * 0.45));
      return (trail[i] - lean) * (0.5 + i * 0.12) * 0.35 + 0.02 + Math.sin(a.t * 2.4 - i * 0.7) * 0.02 * idle;
    });
    ownShape(bends, own);
    if (holdK > 0.001 && a.holding) {
      // Where they are, in its own frame (its foot is set 2 down as it stands), to their middle.
      const f = a.holding.from;
      heldShape(a.holding.across * a.scale, (a.holding.up + 0.5) * a.scale + 2, hold, f ? new THREE.Vector3(f.side * a.scale, f.up * a.scale + 2, f.across * a.scale) : undefined);
    }
    segs.forEach((g, i) => {
      const o = own[i];
      const h = holdK > 0.001 && a.holding ? hold[i] : o;
      v.copy(o.at).lerp(h.at, holdK);
      g.part.joint.position.copy(v);
      q.setFromUnitVectors(UP_Y, o.dir);
      q2.setFromUnitVectors(UP_Y, h.dir);
      g.part.skin.quaternion.copy(q).slerp(q2, holdK);
      g.part.skin.scale.set(1, (o.len + (h.len - o.len) * holdK) / g.len, 1);
    });
  };
  return { parts: [body, ...segs.map((g) => g.part)], animate, clean: true, tentacle: true, reshapes: true, ownFall: 0, holdReached: () => holdK };
}

function rigFor(kind: string, top: THREE.Group, look: Look, outfit: Outfit | undefined, asleep: boolean): Rig {
  const rig = rigBody(kind, top, look, outfit, asleep);
  // Every creature declares where effects go on it (CREATURE_ANCHORS); a hero in an outfit is a person.
  rig.anchors = outfit ? anchorsForKind("") : anchorsForKind(kind);
  return rig;
}

function rigBody(kind: string, top: THREE.Group, look: Look, outfit: Outfit | undefined, asleep: boolean): Rig {
  if (outfit) return person(top, look, outfit, asleep);
  switch (kind) {
    case "wolf":
      return wolf(top);
    case "pack_leader":
      return wolf(top, "#4a4f5c", "#2c3039", "#ff4d4d", undefined, true);
    case "bear":
      return bear(top);
    case "giant_wolverine":
      return wolverine(top);
    case "great_bear":
      return bear(top, "#4a3426", "#2a1d15", "#8a7a6a", "#ff4d4d", "#3b291d");
    case "dummy":
      return dummy(top);
    case "squid":
      return squid(top);
    case "kraken":
      return kraken(top);
    case "sea_monster":
      return seaMonster(top);
    case "kraken_arm":
      return krakenArm(top);
    case "shade":
      return ghost(top);
    case "haunt":
      return ghost(top, "#c7b8f0", "#8b74c9", "#2a1838", { crown: "#c9a24a", gem: "#ff4d4d", glare: "#ff4d4d", mantle: "#4b3778", shackles: "#4a4658" });
    case "bat":
      return bat(top);
    case "skeleton":
      return skeleton(top);
    case "slime":
      return slime(top);
    case "ogre":
      return ogre(top);
    case "troll":
      return troll(top);
    case "guardian":
      return golem(top);
    case "sea_turtle":
      return seaTurtle(top);
    case "sea_snake":
      return seaSnake(top);
    case "seagull":
      return seagull(top);
    case "water_elemental":
      return waterElemental(top, look);
    case "spider":
      return spider(top);
    case "broodmother":
      return spider(top, "#2b1d3a", "#140d1f", "#3d2857", "#e23a30", "#ff3b3b", "brood");
    case "sea_imp":
      return seaImp(top);
    case "huntsman_spider":
      // Mottled brown-grey, flat to the ground on long, banded legs, a row of pale eyes glinting across its brow.
      return spider(top, "#6b5d4d", "#2e261e", "#8b7d69", "#cfc4ac", "#ffe9a0", "huntsman");
    case "spiderling":
      return spider(top, "#1b1b1f", "#0b0b0d", "#232328", "#1b1b1f", "#c8463a", "hatchling");
    case "scarred_wolf":
      // Greyer and darker than a Dire Wolf, its coat matted, scarred pale across flank and snout, one ear torn.
      return wolf(top, "#6d6a66", "#3d3a38", "#e8b33a", undefined, false, { matted: true, scars: "#c9b8a4", tornEar: true });
    case "frost_wolf":
      return wolf(top, "#eaf2f8", "#a9c6dc", "#a8e4ff");
    case "ember_hound":
      return wolf(top, "#34302f", "#1c1a1b", "#ff9a2e", "#ff7a1e");
    case "snow_bear":
      return bear(top, "#eef3f6", "#c9d5de", "#dbe4ea", "#1d2230", undefined, "#2b2f3a");
    case "wraith":
      return ghost(top, "#e4f6ff", "#8fc9e8", "#16384f", { rime: "#7ff1ff" });
    case "drowned_cutlass":
      return skeleton(top, "cutlass");
    case "drowned_gunner":
      return skeleton(top, "pistol");
  }
  return person(top, look, undefined, asleep);
}

/**
 * Mud and dust from the ground up: as the figure stands, whatever is near its feet (boots, shins, a coat's
 * hem, the foot of a staff) is stained toward the colour of dirt, most at the sole and none above the knee.
 */
function muddy(scaler: THREE.Group, body: THREE.Material) {
  scaler.updateMatrixWorld(true);
  const toModel = new THREE.Matrix4().copy(scaler.matrixWorld).invert();
  const at = new THREE.Vector3();
  const local = new THREE.Matrix4();
  const tint = new THREE.Color();
  scaler.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o.material !== body) return;
    local.multiplyMatrices(toModel, o.matrixWorld);
    const pos = o.geometry.getAttribute("position");
    const col = o.geometry.getAttribute("color");
    for (let i = 0; i < pos.count; i++) {
      const y = at.fromBufferAttribute(pos, i).applyMatrix4(local).y;
      if (y >= MUD_HEIGHT) continue;
      const k = Math.pow(1 - Math.max(0, y) / MUD_HEIGHT, 1.6) * 0.7;
      tint.fromBufferAttribute(col, i).lerp(MUD, k);
      col.setXYZ(i, tint.r, tint.g, tint.b);
    }
  });
}

/** Seen by the lights only: it is drawn into their shadow maps and nowhere else. */
const SHADOW_ONLY = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });

/**
 * What throws a figure's shadow: its whole body as it stands at rest, in one piece that never moves a limb.
 * Indoors the lights' shadow maps are small and are redrawn while someone walks; a striding figure's arms
 * and legs, redrawn into them a light or two a frame, threw rough shadows that jumped about the walls. A
 * still shape slides across them evenly, as the old shadow cards did. It lies down with the figure.
 */
function castShape(top: THREE.Group, made: THREE.BufferGeometry[]): THREE.Mesh | null {
  top.updateMatrixWorld(true);
  const toTop = new THREE.Matrix4().copy(top.matrixWorld).invert();
  const pieces: THREE.BufferGeometry[] = [];
  top.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !o.userData.body) return;
    const piece = o.geometry.clone();
    piece.deleteAttribute("color");
    piece.deleteAttribute("normal");
    piece.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toTop, o.matrixWorld));
    pieces.push(piece);
  });
  if (pieces.length === 0) return null;
  const shape = mergeGeometries(pieces)!;
  for (const piece of pieces) piece.dispose();
  made.push(shape);
  const mesh = new THREE.Mesh(shape, SHADOW_ONLY);
  mesh.castShadow = true;
  return mesh;
}

/** What is slung too low to show much from the side: in a portrait it is tipped toward the viewer, to show its back. */
export const SEEN_FROM_ABOVE = new Set(["spider", "huntsman_spider", "broodmother", "spiderling"]);

/** The animals that stand side-on in a portrait, as they did in their sprites. */
export const FOUR_LEGGED = new Set(["wolf", "scarred_wolf", "pack_leader", "bear", "giant_wolverine", "great_bear", "frost_wolf", "ember_hound", "snow_bear"]);

// ---------- falling dead ----------

/** Gravity for a body falling, in the figure's units (22 to its height) a second squared: about the real thing. */
const RAG_GRAVITY = 130;
/** Steps a second the fall is worked out in, and rounds of holding each piece together per step. */
const RAG_RATE = 120;
const RAG_ROUNDS = 6;
/** How much of its sideways speed a corner on the ground keeps each step: the ground grips. */
const RAG_GRIP = 0.55;
/**
 * How hard a joint holds the angle it had at the moment of death, per round: a little, so limbs flop but do not fold
 * flat. Held harder, a beast fallen on its side kept its legs out stiff, and from above it looked to be standing.
 */
const RAG_TONE = 0.01;
/** How long a body may go on settling, and how still it must be (units a step) for long enough to call it settled. */
const RAG_MAX = 4;
const RAG_STILL = 0.004;
/**
 * Down, as far as anyone watching can tell (seconds into the fall): on the ground, though it goes on settling by
 * hairs for a while yet (too little to see, but enough that it is seldom still). A body drops its own height under
 * RAG_GRAVITY in about this long; a wolf, measured, is on the ground by 0.55.
 */
const RAG_DOWN = 0.6;
/** How fast the blow that fells it knocks its head away (units a second): enough to topple it over its feet. */
const RAG_PUSH = 40;
/**
 * Turning a body over onto its side or back as it falls: how hard (radians a second squared) and how fast at most
 * (radians a second). Its pieces are boxes, and a box stays put on any flat face: an ogre sat on the bottom of its
 * body, and a bear stood on its four legs with only its head drooping. What carries the rest is turned till it
 * lies down, and held there, from rolling on over (a bear onto its back) or back up onto its legs (a wolf), for as
 * long as it goes on settling.
 */
const RAG_TOPPLE = 30;
const RAG_TOPPLE_SPEED = 3;
/** Lying, as far as that turning goes: the edge of it that stood upright now this near level (the sine of its slope). */
const RAG_LAID_DOWN = 0.2;
/** No piece of it moves faster than this (units a second), whatever the pushing apart of pieces caught in each other asks. */
const RAG_FASTEST = 90;
/** Getting up off the ground, in seconds: the arms and legs are drawn in first, and the body rises after them. */
const RISE_LIMBS = 0.5;
const RISE_BODY_FROM = 0.15;
const RISE_BODY = 0.75;

interface RagPiece {
  part: Part;
  /** Its box's eight corners and its joint: indices into the particles. */
  corners: number[];
  /** The part its box hangs from (null: the one that carries the rest, or one hung straight from the body's top). */
  parent: RagPiece | null;
  /** Its joint's turn, relative to the figure, as it fell, and the middle of its box then. */
  q0: THREE.Quaternion;
  mid0: THREE.Vector3;
  origin0: THREE.Vector3;
  /** Its box's three edges as it fell (corner 0 to 1, 2 and 4), for working out how it has turned since. */
  frame0: THREE.Matrix4;
  depth: number;
}

/** Two particles held `length` apart, `stiff` of the way each round. */
type RagStick = [number, number, number, number];

export interface Ragdoll {
  /** Work the fall on by `dt` seconds and pose the figure to match. False once it has come to rest. */
  step(dt: number): boolean;
  /** Down on the ground and lying still (or given up waiting for it to be), though it may twitch on a little. */
  down(): boolean;
  /** Put every joint back as it was when it fell (for one got up again). */
  restore(): void;
}

const _rq = new THREE.Quaternion();
const _rm = new THREE.Matrix4();
const _rv = new THREE.Vector3();
const _rx = new THREE.Vector3();
const _ry = new THREE.Vector3();
const _rz = new THREE.Vector3();

/** A frame (a turn) from three edges of a box: the first as it is, the second squared to it, the third across both. */
function frameOf(p: Float32Array, c: number[], out: THREE.Matrix4) {
  const at = (i: number, v: THREE.Vector3) => v.set(p[c[i] * 3], p[c[i] * 3 + 1], p[c[i] * 3 + 2]);
  const o = at(0, _rv);
  at(1, _rx).sub(o).normalize();
  at(2, _ry).sub(o);
  _ry.addScaledVector(_rx, -_ry.dot(_rx)).normalize();
  _rz.crossVectors(_rx, _ry);
  return out.makeBasis(_rx, _ry, _rz);
}

/**
 * Let a figure go limp and fall: each part of it a solid box of eight particles, each joint a particle held to
 * the boxes either side of it, all of them dropped under gravity onto the ground under its feet (y = 0 in the
 * figure's own space) and pushed `push` (in that space, along the ground) by the blow that felled it. Each frame
 * the boxes are read back as turns of the joints, so whatever the rig is (a man, a wolf, a bat), it crumples
 * as it is jointed.
 */
function ragdoll(top: THREE.Group, parts: Part[], push: THREE.Vector3): Ragdoll {
  const scaler = top.parent!;
  scaler.updateWorldMatrix(true, true);
  const toFigure = new THREE.Matrix4().copy(scaler.matrixWorld).invert();
  const figureQ = new THREE.Quaternion();
  scaler.getWorldQuaternion(figureQ);
  const fromFigure = figureQ.clone().invert();
  const byJoint = new Map(parts.map((p) => [p.joint as THREE.Object3D, p]));
  const saved = new Map<THREE.Object3D, THREE.Quaternion>(parts.map((p) => [p.joint, p.joint.quaternion.clone()]));
  saved.set(top, top.quaternion.clone());
  const savedTop = top.position.clone();

  const pos: number[] = [];
  const sticks: RagStick[] = [];
  const add = (v: THREE.Vector3) => (pos.push(v.x, v.y, v.z), pos.length / 3 - 1);
  const dist = (a: number, b: number) => Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2]);
  const stick = (a: number, b: number, stiff = 1) => sticks.push([a, b, dist(a, b), stiff]);

  // Each part's box, in the figure's space as it stands now.
  const pieces: RagPiece[] = [];
  const box = new THREE.Box3();
  const piece = new THREE.Box3();
  for (const part of parts) {
    if (part.fluff) continue;
    box.makeEmpty();
    part.skin.updateMatrix();
    for (const o of part.skin.children) {
      if (!(o instanceof THREE.Mesh) || !o.userData.body) continue;
      o.geometry.computeBoundingBox();
      box.union(piece.copy(o.geometry.boundingBox!).applyMatrix4(part.skin.matrix));
    }
    if (box.isEmpty()) box.setFromCenterAndSize(new THREE.Vector3(), new THREE.Vector3(1, 1, 1));
    // Nothing quite flat, so its box always has a turn to read back.
    const size = box.getSize(new THREE.Vector3()).max(new THREE.Vector3(0.8, 0.8, 0.8));
    box.setFromCenterAndSize(box.getCenter(new THREE.Vector3()), size);
    const m = _rm.multiplyMatrices(toFigure, part.joint.matrixWorld);
    const corners: number[] = [];
    for (let i = 0; i < 8; i++) {
      const c = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
      corners.push(add(c.applyMatrix4(m)));
    }
    corners.push(add(new THREE.Vector3().setFromMatrixPosition(m)));
    for (let a = 0; a < 8; a++) for (let b = a + 1; b < 8; b++) stick(corners[a], corners[b]);
    const q0 = new THREE.Quaternion();
    part.joint.getWorldQuaternion(q0).premultiply(fromFigure);
    let depth = 0;
    for (let o = part.joint.parent; o && o !== top; o = o.parent) depth++;
    pieces.push({ part, corners, parent: null, q0, mid0: box.getCenter(new THREE.Vector3()).applyMatrix4(m), origin0: new THREE.Vector3().setFromMatrixPosition(m), frame0: new THREE.Matrix4(), depth });
  }
  if (pieces.length === 0) return { step: () => false, down: () => true, restore() {} };
  const atStart = new Float32Array(pos);
  for (const p of pieces) frameOf(atStart, p.corners, p.frame0);
  // What carries the rest: the biggest part hung straight from the top (a body, a torso).
  const volume = (p: RagPiece) => dist(p.corners[0], p.corners[1]) * dist(p.corners[0], p.corners[2]) * dist(p.corners[0], p.corners[4]);
  const roots = pieces.filter((p) => p.depth === 0);
  const main = (roots.length > 0 ? roots : pieces).reduce((a, b) => (volume(b) > volume(a) ? b : a));
  // Each joint held to the box above it (a part hung from the top, to the main one's), and a little to the angle it had.
  for (const p of pieces) {
    if (p === main) continue;
    let up: THREE.Object3D | null = p.part.joint.parent;
    while (up && up !== top && !byJoint.has(up)) up = up.parent;
    const parentPart = up && up !== top ? byJoint.get(up)! : main.part;
    p.parent = pieces.find((q) => q.part === parentPart) ?? main;
    const joint = p.corners[8];
    for (let i = 0; i < 8; i++) stick(joint, p.parent.corners[i]);
    stick(p.corners[0], p.parent.corners[7], RAG_TONE);
    stick(p.corners[7], p.parent.corners[0], RAG_TONE);
  }
  // The joint particle is carried on its own box too.
  for (const p of pieces) for (let i = 0; i < 8; i++) stick(p.corners[8], p.corners[i]);

  // What carries the rest is turned over till the edge of its box that stood upright lies along the ground: a body
  // onto its back or its front, a beast onto its side. It rolls about its longest edge along the ground (across
  // the shoulders, a beast's length), the way the blow knocks it, and either way for a blow head on to that; one
  // no wider one way than the other (a post) falls the way it was knocked. One squat already (a turtle)
  // is left be.
  const edgeAt = (p: ArrayLike<number>, k: number, out: THREE.Vector3) => {
    const a = main.corners[0];
    const b = main.corners[k];
    return out.set(p[b * 3] - p[a * 3], p[b * 3 + 1] - p[a * 3 + 1], p[b * 3 + 2] - p[a * 3 + 2]);
  };
  const edges = [1, 2, 4].map((k) => {
    const v = edgeAt(pos, k, new THREE.Vector3());
    return { k, length: v.length(), dir: v.normalize() };
  });
  const upright = edges.reduce((a, b) => (Math.abs(b.dir.y) > Math.abs(a.dir.y) ? b : a));
  const [e1, e2] = edges.filter((e) => e !== upright);
  const along = new THREE.Vector3(push.x, 0, push.z).normalize();
  // The way the top of it goes: across its long edge, to the side the blow knocks it.
  const fallTo = new THREE.Vector3();
  if (Math.max(e1.length, e2.length) < Math.min(e1.length, e2.length) * 1.25) fallTo.copy(along);
  else {
    const long = e1.length > e2.length ? e1 : e2;
    fallTo.set(long.dir.x, 0, long.dir.z).cross(_ry.set(0, 1, 0)).normalize();
    const knocked = fallTo.dot(along);
    if (knocked < 0 || (Math.abs(knocked) < 0.2 && Math.random() < 0.5)) fallTo.negate();
  }
  const toppling = upright.length >= Math.min(e1.length, e2.length) * 0.9 && Math.abs(upright.dir.y) > RAG_LAID_DOWN;
  // Turning about this, the top of it goes toward `fallTo`.
  const axis = new THREE.Vector3().crossVectors(_ry.set(0, 1, 0), fallTo).normalize();
  const mid = new THREE.Vector3();
  const n = pos.length / 3;
  // Nothing starts under the ground (a foot drawn a little into it, or one already lying), or it would be thrown out of it.
  let low = 0;
  for (let i = 0; i < n; i++) low = Math.min(low, pos[i * 3 + 1]);
  for (let i = 0; i < n; i++) pos[i * 3 + 1] -= low;
  const now = new Float32Array(pos);
  const was = new Float32Array(pos);
  // Knocked away from the blow, the higher the harder, so it topples over its feet; and a little up.
  const h = 1 / RAG_RATE;
  // Turned over, it is knocked the way it turns, or the two together lay it on an edge (a post on its crosspiece).
  const kick = toppling ? fallTo.clone().multiplyScalar(push.length()) : push;
  for (let i = 0; i < n; i++) {
    const lift = Math.max(0, now[i * 3 + 1]) / FRAME;
    was[i * 3] -= kick.x * lift * h;
    was[i * 3 + 1] -= 6 * lift * h;
    was[i * 3 + 2] -= kick.z * lift * h;
  }
  const order = [...pieces].sort((a, b) => a.depth - b.depth);
  // Where the main joint is in the top's space, and how it is turned there (undone): the top is carried by it.
  top.updateWorldMatrix(true, true);
  const mainAt = new THREE.Vector3().setFromMatrixPosition(_rm.copy(top.matrixWorld).invert().multiply(main.part.joint.matrixWorld));
  const topQ0 = new THREE.Quaternion();
  top.getWorldQuaternion(topQ0).premultiply(fromFigure);
  const mainQ0 = main.q0.clone();
  const mainInTop = topQ0.clone().invert().multiply(main.q0).invert();
  let time = 0;
  let spare = 0;
  let still = 0;

  const solve = () => {
    const keep = 0.998;
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) {
        const j = i * 3 + k;
        const v = Math.max(-RAG_FASTEST * h, Math.min(RAG_FASTEST * h, (now[j] - was[j]) * keep));
        was[j] = now[j];
        now[j] += v;
      }
      now[i * 3 + 1] -= RAG_GRAVITY * h * h;
    }
    // Turning it over: the whole of it pushed round its middle, as one piece, till what carries the rest lies, and
    // then slowed to a stop there. How fast it turns now is read off how all of it moves round the middle.
    if (toppling) {
      mid.set(0, 0, 0);
      for (let i = 0; i < n; i++) (mid.x += now[i * 3]), (mid.y += now[i * 3 + 1]), (mid.z += now[i * 3 + 2]);
      mid.divideScalar(n);
      let spin = 0;
      let reach = 0;
      for (let i = 0; i < n; i++) {
        _rx.set(now[i * 3] - mid.x, now[i * 3 + 1] - mid.y, now[i * 3 + 2] - mid.z);
        _rx.addScaledVector(axis, -_rx.dot(axis));
        _ry.set(now[i * 3] - was[i * 3], now[i * 3 + 1] - was[i * 3 + 1], now[i * 3 + 2] - was[i * 3 + 2]);
        spin += _rz.crossVectors(_rx, _ry).dot(axis);
        reach += _rx.lengthSq();
      }
      spin /= h * (reach || 1);
      const lying = Math.abs(edgeAt(now, upright.k, _rv).normalize().y) <= RAG_LAID_DOWN;
      const want = lying ? 0 : RAG_TOPPLE_SPEED;
      const more = Math.max(-RAG_TOPPLE * h, Math.min(RAG_TOPPLE * h, want - spin));
      // Only ever toward lying: never slowed while it is still getting there, nor turned back once it is past.
      if (lying ? more < 0 && spin > 0 : more > 0) {
        for (let i = 0; i < n; i++) {
          _rx.set(now[i * 3] - mid.x, now[i * 3 + 1] - mid.y, now[i * 3 + 2] - mid.z);
          _rz.crossVectors(axis, _rx).multiplyScalar(more * h);
          now[i * 3] += _rz.x;
          now[i * 3 + 1] += _rz.y;
          now[i * 3 + 2] += _rz.z;
        }
      }
    }
    for (let round = 0; round < RAG_ROUNDS; round++) {
      for (const [a, b, length, stiff] of sticks) {
        const dx = now[b * 3] - now[a * 3];
        const dy = now[b * 3 + 1] - now[a * 3 + 1];
        const dz = now[b * 3 + 2] - now[a * 3 + 2];
        const d = Math.hypot(dx, dy, dz) || 1e-6;
        const k = ((d - length) / d) * 0.5 * stiff;
        now[a * 3] += dx * k;
        now[a * 3 + 1] += dy * k;
        now[a * 3 + 2] += dz * k;
        now[b * 3] -= dx * k;
        now[b * 3 + 1] -= dy * k;
        now[b * 3 + 2] -= dz * k;
      }
      // The ground: nothing goes under it, and what touches it is held back by it.
      for (let i = 0; i < n; i++) {
        if (now[i * 3 + 1] >= 0) continue;
        now[i * 3 + 1] = 0;
        // Stopped dead on it: being pushed up out of it (a foot drawn a little into the ground) is no leap.
        was[i * 3 + 1] = 0;
        was[i * 3] = now[i * 3] - (now[i * 3] - was[i * 3]) * RAG_GRIP;
        was[i * 3 + 2] = now[i * 3 + 2] - (now[i * 3 + 2] - was[i * 3 + 2]) * RAG_GRIP;
      }
    }
    let most = 0;
    for (let j = 0; j < now.length; j++) most = Math.max(most, Math.abs(now[j] - was[j]));
    return most;
  };

  const turned = new THREE.Matrix4();
  const parentQ = new THREE.Quaternion();
  /** Read the boxes back as the figure's pose: the top carried with the main box, every other joint turned with its own. */
  const pose = () => {
    const rel = (p: RagPiece) => {
      frameOf(now, p.corners, turned);
      return _rq.setFromRotationMatrix(turned.multiply(_rm.copy(p.frame0).transpose()));
    };
    // The top: turned as the main box has, and placed so the main joint lands where its particle is.
    top.quaternion.copy(rel(main)).multiply(mainQ0).multiply(mainInTop);
    const j = main.corners[8];
    top.position.set(now[j * 3], now[j * 3 + 1], now[j * 3 + 2]).sub(_rv.copy(mainAt).applyQuaternion(top.quaternion));
    top.updateMatrixWorld(true);
    for (const p of order) {
      if (p === main) continue;
      const want = rel(p).multiply(p.q0);
      p.part.joint.parent!.getWorldQuaternion(parentQ).premultiply(fromFigure);
      p.part.joint.quaternion.copy(parentQ.invert().multiply(want));
      p.part.joint.updateMatrixWorld(true);
    }
  };

  return {
    step(dt) {
      if (time >= RAG_MAX) return false;
      spare += Math.min(dt, 0.1);
      while (spare >= h) {
        spare -= h;
        time += h;
        still = solve() < RAG_STILL ? still + h : 0;
      }
      pose();
      return still < 0.5 && time < RAG_MAX;
    },
    down: () => time >= RAG_DOWN || still >= 0.5,
    restore() {
      for (const [joint, q] of saved) joint.quaternion.copy(q);
      top.position.copy(savedTop);
    },
  };
}

// ---------- the figure ----------

export interface FigurePose {
  /** Seconds on the render clock. */
  time: number;
  /** Distance walked, and whether it is walking now. */
  stride: number;
  walking: boolean;
  /** The lean into an attack: about half a radian as it starts, easing to zero. Either sign. */
  lean: number;
  /** Down in a fight, or asleep. */
  lying: boolean;
  /**
   * Seated: stand the figure with its feet `SITTING_DROP` of its size below the seat's top. A number is how far
   * into the pose it is, 0 (standing) to 1, for sitting down and getting up. Only people sit; a creature stands.
   */
  sitting?: boolean | number;
  /**
   * Sat on the floor where it stands (the sit emote), legs straight out: how far into it, 0 (standing) to 1, for
   * sitting down and getting up. Whoever draws it holds it until the hero walks off. Only people sit.
   */
  floor?: number;
  /**
   * At the oars of a rowboat (a person, seated): where the stroke is, 0 (hands reached forward) to 1 (pulled back
   * in). Whatever the hands held is put down meanwhile, so they can take the oars (see Figure.hands).
   */
  rowing?: number;
  /** Speaking: a townsperson's mouth opens and shuts (only a townsperson's face has a mouth that moves; see lowHead). */
  talking?: boolean;
  /** Over open water (see Anim.afloat). */
  afloat?: boolean;
  /** Working something with both hands before them (see Anim.grip): a person only. */
  grip?: boolean;
}

/** How far below a seat's top a seated figure's origin goes, as a share of its size: its hips, less half a thigh. */
export const SITTING_DROP = 3.7 / FRAME;

export interface Figure {
  /** Stands on its origin, facing +z: place it and turn it about y. */
  readonly root: THREE.Group;
  /** Where effects attach on it, in its own space (fx/anchors.ts): what a condition's look or a move's flash goes by. */
  readonly anchors: AnchorSpec;
  /** How far down it stands from the pose `anchors` are for, in the 22-unit frame's units, now (a flier landed); 0 for most. */
  anchorDrop(): number;
  /** How tall the 22-unit frame is in world units: what a sprite's height used to be. */
  setSize(size: number): void;
  update(pose: FigurePose): void;
  /** A person's head, for a portrait to look at; null for a creature. */
  head(): THREE.Object3D | null;
  /** A person's fists, right then left, for putting oars in; null for a creature. */
  hands(): [THREE.Object3D, THREE.Object3D] | null;
  /**
   * Shoot the bow carried: the figure draws and looses it. Returns the seconds until the arrow leaves the string,
   * for whatever throws the arrow to wait; 0 for a figure with no bow in hand, which does nothing.
   */
  loose(): number;
  /**
   * Strike a blow. "light" is the ordinary one for what is in hand: a cut, with a dagger a leap and a stab
   * downward, with a rapier a straight thrust. "stab" is that thrust at arm's length, with whatever is held. "heavy" is a great two-handed sweep from side to side, or with a weapon
   * in each hand both tossed up, caught points down and jabbed downward. "slices" is two flat side slashes, one
   * each way, the first landing when this says and the second SLICES_APART after. "slam" is the weapon heaved up
   * overhead and brought straight down on the mark (see SLAM). "claw" is a beast rearing up and
   * raking a forepaw down across its front (see CLAW), for one that has claws to swipe with (a bear); for anything
   * else it is "light". "flurry" is such a beast rearing right up and raking with both forepaws by turns (see
   * FLURRY), the first blow landing when this says and the rest at FLURRY_BLOWS. "rake" is such a beast sweeping a
   * forepaw wide and flat across everything before it (see RAKE); for anything else it is "light". "roar" is such a
   * beast rearing right up and bellowing, head thrown back (see ROAR), and returns the seconds until the roar; anything
   * else does nothing and returns 0. "breathe" is a beast on four legs drawing breath and thrusting its head out to
   * breathe on what is before it (see BREATHE), and returns the seconds until the breath bursts out; anything else does
   * nothing and returns 0. "flare" is a beast on four legs hunkering down and springing up as what burns in it bursts
   * out all round (see FLARE), and returns the seconds until it bursts; anything else does nothing and returns 0. "grasp" is a ghost surging in with its arms stretched out to lay its hands on the
   * target (see GRASP); for anything else it is "light". "wail" is a ghost flinging itself up and back to scream (see
   * WAIL), and returns the seconds until the scream; anything else does nothing and returns 0. "engulf" is an ooze pouring
   * itself over the target (see ENGULF); for anything else it is "light". "spit" is an ooze squashing down and springing
   * up to spit (see SPIT), and returns the seconds until the gob leaves it; anything else does nothing and returns 0. "fang"
   * is a spider rearing up and plunging its fangs into the target (see FANG); for anything else it is "light". "web" is a
   * spider arching its abdomen up over its back to throw silk (see WEB), and returns the seconds until the silk leaves it;
   * anything else does nothing and returns 0. "spook" is the head tipped over to one side and the whole body twitching in jerks (see SPOOK), for anything with poses of its own, and returns the seconds until it is at its worst; anything else does nothing and returns 0. "pound" is both fists heaved up overhead and driven down into the ground before
   * its feet (see POUND), for a person or a giant; a creature does nothing and it returns 0. A person, a giant or a skeleton (or a bear clawing) winds up and steps in first, and this
   * returns the seconds until the blow lands, for whatever it hits to wait; a creature lunges at once, as it always
   * did, and this returns 0.
   */
  strike(how?: "light" | "stab" | "heavy" | "slices" | "slam" | "drop" | "pound" | "channel" | "spook" | "claw" | "flurry" | "rake" | "roar" | "breathe" | "flare" | "grasp" | "wail" | "hurl" | "engulf" | "spit" | "fang" | "web" | "lash" | "coil" | "snap"): number;
  /**
   * How bright what glows on it is (eyes, gems, lamps), as a share of its own: 1 as made, more to flare it up (a
   * Guardian channelling). Greyed when down all the same.
   */
  setGlow(k: number): void;
  /** Holding someone (a Kraken's arm with a hero in its coils), where they are from it; or null, let go. A rig that has a hold of its own keeps it. */
  setHolding(at: Holding | null): void;
  /** Whoever it strikes at next, where the blow lands from it (Anim.aim); null: nobody. */
  aimAt(at: { across: number; up: number } | null): void;
  /** How far it has reached out to what it holds (setHolding): 1, all the way (or it has no way of reaching: it holds where it is). */
  holdReached(): number;
  /** Where the glowing pieces of the part tagged `tag` are (Part.glowTag), in the world, as it stands now; null if it has none. */
  glowAt(tag: string): THREE.Vector3 | null;
  /**
   * Cast a spell, or throw something: the casting hand swings round overhead and comes down to point at the mark.
   * Returns the seconds until it points, which is when what is cast should leave; 0 for a creature, which only
   * leans into it. Asked again while one is under way, it does not start over: it returns what is left of the
   * wait, or (already pointing) holds the point and returns 0, so a run of bolts leaves one hand.
   */
  cast(): number;
  /**
   * Play the instrument carried, for a song: a lute is strummed, a flute lifted to the mouth, a bell rung, and notes rise from
   * it. Returns the seconds until the song takes hold, for what it does to wait; 0 for a figure with no instrument,
   * which does nothing. Asked again mid-song, it plays on and returns what is left of the wait.
   */
  play(): number;
  /**
   * Fire the gun or crossbow carried: a pistol is levelled at arm's length, a long one brought to the shoulder,
   * and it goes off with a kick (and, a powder gun, a flash and smoke). Returns the seconds until it goes off, for
   * what it shoots to wait; 0 for a figure with neither, which does nothing.
   */
  fire(): number;
  /**
   * Brace behind a guard: knees bent, a shield brought up before the body (or, with none, what is in hand and the
   * other forearm). Returns the seconds until the guard is up; 0 for a creature, which does nothing.
   */
  guard(): number;
  /**
   * Bellow a challenge (Taunt): drawn back for breath, then the chest thrown out and the arms flung wide, roaring.
   * Returns the seconds until the roar; 0 for a creature, which does nothing.
   */
  taunt(): number;
  /**
   * Howl (a Pack Leader's Howl): sit back on its haunches and throw its head up at the sky (see HOWL). Returns the
   * seconds until the head is right up and the howl rings out; 0 for anything that does not howl, which does nothing.
   */
  howl(): number;
  /**
   * Dive (a Cave Bat's Fell Swoop): pitch nose-down, drop low and sweep the wings back, held for `seconds`, then flare
   * them out to brake and hover again (see DIVE). Anything that does not dive does nothing.
   */
  dive(seconds: number): void;
  /**
   * Work at a trade: `hammer` brings a hammer down on an anvil before the figure, and returns the seconds until it
   * lands, for the sparks and the ring of it to wait; `stir` stirs a pot before it, round and round for half a
   * minute, and returns 0. A creature does nothing and returns 0.
   */
  work(how: "hammer" | "stir" | "peer"): number;
  /** Put down whatever it was in the middle of (a blow, a stir, an emote) and stand easy: to turn and talk to someone. */
  rest(): void;
  /**
   * Wave, cheer, bow, dance or breakdance where it stands (see EMOTES). A dance or a breakdance stops when the figure walks off; anything else
   * asked of it (a blow, a jump) takes over at once. A creature does nothing.
   */
  emote(emote: Emote): void;
  /** Take a blow: the figure flinches from it. */
  hit(): void;
  /**
   * Jump, `air` seconds off the ground: a crouch, a spring with the arms thrown up, the knees drawn up over the top
   * and the feet put out to land, then a deep crouch on landing. The figure stays on its origin: whoever asks
   * carries it through the air. Returns the seconds until the feet leave the ground, for that to wait; 0 for a
   * creature, which only leans into it.
   */
  jump(air: number): number;
  /**
   * Go limp and fall where it stands (a ragdoll; or in a way of its own: a slime melts, Rig.ownFall), knocked along `push` (in the world, along the ground: away from
   * the blow) or, without one, any way. It lies as it fell for as long as it is posed lying; stood up again, it
   * gets up from how it lay (as from any lying down) and takes its usual poses. `onDown` runs once it is down and
   * lying still (at once if it has already fallen, or is got up again first).
   */
  fall(push?: THREE.Vector3, onDown?: () => void): void;
  /** Greyed, for someone down in a fight. */
  setDim(on: boolean): void;
  /** How much of it is left to see, 1 (all there) to 0 (gone): it thins out pixel by pixel as a camera passes through it. */
  setFade(left: number): void;
  /**
   * Show the figure through a tree or a wall it stands behind, as a flat shape of this colour (see silhouette.ts);
   * null stops. Only in a scene drawn with a stencil buffer and with what hides drawn first. Not while it is faded.
   */
  setSilhouette(color: string | null): void;
  dispose(): void;
}

export interface FigureOptions {
  /** Eyes shut. */
  asleep?: boolean;
  /** Fishing: a rod in the right hand in place of whatever weapon is there. "gilded" for a full Catch Book. */
  rod?: boolean | "gilded";
  /** Outline thickness, in model units. */
  edge?: number;
  /** Draw it low-poly whatever the dev toolbox says (a hero with a chosen appearance always is). */
  lowPoly?: boolean;
  /** A townsperson's or an enemy's own name or id, which picks their face (see faceFor); without one, their kind picks it. */
  face?: string;
}

/**
 * The model for a hero class, enemy kind or townsperson, drawn with `look`. Pass a hero's outfit to
 * build them wearing it; without one the kind's stock look is used.
 */
export function makeFigure(kind: string, look: Look, outfit?: Outfit, opts: FigureOptions = {}): Figure {
  const root = new THREE.Group();
  const scaler = new THREE.Group();
  const top = new THREE.Group();
  root.add(scaler);
  scaler.add(top);
  scaler.scale.setScalar(1 / FRAME);
  edge = opts.edge ?? 0.12;
  seed = 20261113;
  tier = TIER.body;
  const extras: { dispose(): void }[] = (spare = []);
  rodInHand = opts.rod ?? false;
  extraParts = [];
  braids = [];
  dangles = [];
  spinners = [];
  flickers = [];
  bodyParts = [];
  beardFront = null;
  castEyes = [];
  mouths = [];
  lids = [];
  googlies = [];
  skirts = [];
  puffs = [];
  figureKind = kind;
  castPace = 1;
  slung = null;
  chosen = outfit?.appearance ?? null;
  lowPoly = !!chosen || !!opts.lowPoly || !BLOCKY_PREF;
  m = lowPoly ? measuresOf(chosen) : USUAL;
  // A hero's own colouring over their class's; a townsperson's or an enemy's own face, and a villager's or a raider's own colouring.
  if (chosen) look = { ...look, skin: chosen.skin, hair: chosen.hair };
  face = !chosen && hasOwnFace(kind) ? faceFor(opts.face ?? kind, kind === "npc" || COLOURED_FOES.has(kind)) : null;
  if (face?.skin && face.hair) look = { ...look, skin: face.skin, hair: face.hair };
  talkFace = lowPoly && !chosen && TOWNSFOLK.test(kind);
  const rig = rigFor(kind, top, look, outfit, !!opts.asleep);
  // Cloudstep Boots: the wearer floats, bobbing, over a little cloud of their own (see HOVER).
  const hovers = outfit?.boots?.ref === "cloudsteps" && !!rig.hands;
  const cloud = hovers ? hoverCloud(top) : null;
  const fade = { value: 1 };
  // Greyed while down (setDim), and how bright its glow is turned up (setGlow).
  let dim = false;
  let glowK = 1;
  const mats: Mats = {
    body: fadeable(bodyMaterial(), fade, "gq-figure-body"),
    outline: inkLine(fadeable(new THREE.MeshBasicMaterial({ color: OUTLINE, side: THREE.BackSide }), fade, "gq-figure-line")),
    glow: fadeable(new THREE.MeshBasicMaterial({ vertexColors: true }), fade, "gq-figure-glow"),
    ink: fadeable(inkMaterial(), fade, "gq-figure-ink"),
  };
  const made: THREE.BufferGeometry[] = [];
  const allParts = [...rig.parts, ...extraParts];
  for (const part of allParts) part.build(mats, made);
  const googly = googlies;
  for (const g of googly) fitGoogly(g);
  const swinging = braids;
  const loose = dangles;
  const turners = spinners;
  const flashers = flickers;
  const spellEyes = castEyes;
  const mouthParts = mouths;
  const lidParts = lids;
  const hems = skirts;
  const clouds = puffs;
  const pace = castPace;
  /** How long an action of this kind takes this figure. */
  const lasts = (kind: Act["kind"]) => ACT_OVER[kind] * (kind === "cast" ? pace : 1);
  // What a swinging weight bumps against: only worth fitting for someone carrying one.
  const body = loose.length > 0 ? bodyCapsules(bodyParts) : [];
  const sling = slung;
  if (!rig.clean) muddy(scaler, mats.body);
  // Each figure breathes on its own beat.
  const beat = Math.random() * 6;
  let swing = 0;
  let last = -1;
  /** Whether what the hands hold is put away (at the oars). */
  let heldAway = false;
  /** The strike or hit asked for (it begins on the next frame), the one under way, and how many there have been. */
  /** Whom it holds, where they are from it (setHolding). */
  let holding: Holding | null = null;
  let aimed: { across: number; up: number } | null = null;
  let asked: Act["kind"] | null = null;
  let action: { kind: Act["kind"]; at: number; n: number; air: number } | null = null;
  /** How long the jump asked for is off the ground. */
  let airtime = 0;
  /** Its shape seen through trees and walls, made the first time it is asked for, and the colour asked for. */
  let through: Silhouette | null = null;
  let throughColor: string | null = null;
  let actions = 0;
  /** Fallen dead: the fall under way (or come to rest), which poses it in place of the rig while it lies. */
  let fallen: { doll: Ragdoll; moving: boolean; onDown?: () => void } | null = null;
  /** Falling in its own way (Rig.ownFall): when it was last felled, on the render clock, and who is to be told it is down, and when. */
  let fellAt = -Infinity;
  let falling: { until: number; onDown: () => void } | null = null;
  /** Told the one fallen is down (fall's onDown), once: it may be got up again before it is. */
  const landed = () => {
    const told = fallen?.onDown;
    if (fallen) fallen.onDown = undefined;
    told?.();
  };
  /** Lying the frame before, to see it get up. */
  let wasLying = false;
  /** A pose: every joint's turn (the top first), and where the top is. */
  type Held = { turns: THREE.Quaternion[]; place: THREE.Vector3 };
  /**
   * Getting up, from `at` on the render clock: from how it lay, through each of the rig's stages of getting up (see
   * GetUp), to the pose the rig gives each frame; a rig with none eases straight there. `posed` is that last pose
   * as the rig gave it the frame before, put back before the rig poses it again: a rig sets only some of a joint's
   * turn (a leg swung forward and back), and would otherwise build on the blend, keeping the twist of how the body
   * lay (legs crossed when it stood).
   */
  let rising: { at: number; from: Held; stages: Held[]; posed: Held } | null = null;
  const risers: THREE.Object3D[] = [top, ...allParts.map((part) => part.joint)];
  const ease = (k: number) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
  const hold = (): Held => ({ turns: risers.map((o) => o.quaternion.clone()), place: top.position.clone() });
  const put = (pose: Held) => {
    risers.forEach((o, i) => o.quaternion.copy(pose.turns[i]));
    top.position.copy(pose.place);
  };
  /**
   * Lay the stages of getting up (posed facing forward, where it stands) along the ground the way the body lies,
   * from where it lies: the first turned about upright so its head points the way the head lay, and getting into it
   * is a roll about the length of the body (not a somersault up through standing and over onto the face). Each stage
   * after turns and comes back to where it stands by its share (see GET_UP_TURNED), and the last of them up onto
   * the feet the rest of the way.
   */
  const turnToLie = (from: Held, stages: Held[]) => {
    const upright = new THREE.Vector3(0, 1, 0);
    const turn = new THREE.Quaternion();
    // Which way the head is, in the body's own frame: what points ahead along the ground in the first stage.
    const headward = new THREE.Vector3(0, 0, 1).applyQuaternion(stages[0].turns[0].clone().invert());
    const lay = headward.applyQuaternion(from.turns[0]);
    const best = Math.hypot(lay.x, lay.z) > 0.2 ? Math.atan2(lay.x, lay.z) : 0;
    const shift = from.place.clone().sub(stages[0].place.clone().applyAxisAngle(upright, best));
    shift.y = 0;
    rig.getUp!.forEach((stage, i) => {
      const left = 1 - GET_UP_TURNED[stage];
      stages[i].turns[0].premultiply(turn.setFromAxisAngle(upright, best * left));
      stages[i].place.applyAxisAngle(upright, best * left).addScaledVector(shift, left);
    });
  };
  const update = (p: FigurePose) => {
    const first = last < 0;
    const dt = last < 0 ? 1 : Math.min(0.1, Math.max(0, p.time - last));
    last = p.time;
    if (asked) [action, asked] = [{ kind: asked, at: p.time, n: ++actions, air: asked === "jump" || asked === "dive" ? airtime : 0 }, null];
    const since = action ? p.time - action.at : 0;
    if (action && (since < 0 || since >= lasts(action.kind) + action.air)) action = null;
    // Walking off ends a dance (or any emote) at once.
    if (action && p.walking && action.kind in EMOTE_OVER) action = null;
    const want = p.walking ? Math.sin(p.stride * 3.6) : 0;
    swing += (want - swing) * Math.min(1, dt * 20);
    const rowing = p.rowing !== undefined && !!rig.hands && !p.lying;
    const anim: Anim = { t: p.time, swing, breath: Math.sin(p.time * 2.2 + beat), strike: Math.min(1, Math.abs(p.lean) * 2), act: action && (rig.acts || (rig.claws && CLAW_ACTS.has(action.kind)) || (rig.howls && action.kind === "howl") || (rig.breathes && action.kind === "breathe") || (rig.flares && action.kind === "flare") || (rig.dives && action.kind === "dive") || (rig.hurts && action.kind === "hit") || (rig.spectral && SPECTRAL_ACTS.has(action.kind)) || (rig.oozes && OOZE_ACTS.has(action.kind)) || (rig.spins && SPIN_ACTS.has(action.kind)) || (rig.tentacle && TENTACLE_ACTS.has(action.kind)) || (rig.snaps && action.kind === "snap")) ? { kind: action.kind, t: action.kind === "cast" ? since / pace : since, n: action.n, air: action.air } : null, scale: 1 / scaler.scale.x, lying: p.lying, sitting: rowing ? 1 : typeof p.sitting === "number" ? Math.max(0, Math.min(1, p.sitting)) : p.sitting ? 1 : 0, floor: rowing || p.lying ? 0 : Math.max(0, Math.min(1, p.floor ?? 0)), oars: rowing ? Math.max(0, Math.min(1, p.rowing!)) : -1, getUp: null, afloat: !!p.afloat, grip: !!p.grip && !p.lying && !!rig.hands, holding: p.lying ? null : holding, aim: p.lying ? null : aimed, down: dim, fell: p.time - fellAt };
    // A rig with no animations of its own is leant into a blow, and a little into a hit, easing off as it always has.
    if (action && !rig.acts && !anim.act) anim.strike = Math.max(anim.strike, Math.min(1, (action.kind === "hit" ? 0.5 : 1.8) * Math.exp(-8 * since)));
    if (sling) stow(sling, p.walking, Math.max(anim.strike, anim.act && anim.act.kind !== "hit" ? 1 : 0), dt);
    // At the oars (or both hands on a gun's handle), whatever was in hand is put away; it is back in hand after.
    const away = rowing || anim.grip;
    if (rig.hands && away !== heldAway) {
      heldAway = away;
      for (const hand of rig.hands) for (const held of hand.children) held.visible = !away;
      for (const thing of rig.carried ?? []) thing.visible = !away;
    }
    // Up off the ground (from a fall, or from lying down): it gets up from how it lay, not all at once.
    if (wasLying && !p.lying && !first) {
      const from = hold();
      if (fallen) {
        landed();
        fallen.doll.restore();
        fallen = null;
      }
      const posed = hold();
      const stages = (rig.getUp ?? []).map((stage) => {
        rig.animate({ ...anim, act: null, strike: 0, swing: 0, getUp: stage });
        return hold();
      });
      if (stages.length > 0) turnToLie(from, stages);
      put(posed);
      rising = { at: p.time, from, stages, posed };
    }
    if (falling && (!p.lying || p.time >= falling.until)) {
      const { onDown } = falling;
      falling = null;
      onDown();
    }
    if (p.lying) rising = null;
    wasLying = p.lying;
    if (fallen && !p.lying) {
      landed();
      fallen.doll.restore();
      fallen = null;
    }
    if (fallen) {
      if (fallen.moving) fallen.moving = fallen.doll.step(first ? 0 : dt);
      if (!fallen.moving || fallen.doll.down()) landed();
    } else {
      if (rising) put(rising.posed);
      rig.animate(anim);
    }
    if (rising) {
      risers.forEach((o, i) => rising!.posed.turns[i].copy(o.quaternion));
      rising.posed.place.copy(top.position);
      const since = p.time - rising.at;
      if (rising.stages.length === 0) {
        // Arms and legs drawn in first, the body rising after them.
        const limbs = ease(since / RISE_LIMBS);
        const rise = ease((since - RISE_BODY_FROM) / RISE_BODY);
        risers.forEach((o, i) => o.quaternion.slerpQuaternions(rising!.from.turns[i], _rq.copy(o.quaternion), o === top ? rise : limbs));
        top.position.lerpVectors(rising.from.place, _rv.copy(top.position), rise);
        if (since >= RISE_BODY_FROM + RISE_BODY) rising = null;
      } else {
        // From one stage to the next, and from the last up onto the feet.
        const times = [...rig.getUp!.map((stage) => GET_UP_TIME[stage]), GET_UP_TIME.stand];
        let stage = 0;
        let into = since;
        while (stage < times.length - 1 && into >= times[stage]) into -= times[stage++];
        const k = ease(into / times[stage]);
        const was = stage === 0 ? rising.from : rising.stages[stage - 1];
        const next = stage < rising.stages.length ? rising.stages[stage] : null;
        risers.forEach((o, i) => o.quaternion.slerpQuaternions(was.turns[i], next ? next.turns[i] : _rq.copy(o.quaternion), k));
        top.position.lerpVectors(was.place, next ? next.place : _rv.copy(top.position), k);
        if (stage === times.length - 1 && into >= times[stage]) rising = null;
      }
    }
    if (swinging.length > 0) swingBraids(swinging, anim);
    if (loose.length > 0) swingDangles(loose, first ? 0 : dt, top, body);
    if (turners.length > 0) turnSpinners(turners, first ? 0 : dt);
    if (flashers.length > 0) flashBolts(flashers, p.time);
    if (hovers) {
      // Floating on Cloudstep Boots, on top of whatever else lifts it (a leap, a stride): lifted on the scaler, which
      // nothing else moves, so the rig's own poses and the caller's placing are left as they are. Down on the
      // ground (or in a seat, or at the oars) it does not float, and its cloud is gone.
      const afloat = !p.lying && !fallen && !rowing && anim.sitting === 0 && anim.floor === 0;
      scaler.position.y = afloat ? (HOVER + HOVER_BOB * Math.sin(p.time * HOVER_RATE + beat)) * scaler.scale.x : 0;
      cloud!.joint.visible = afloat;
    }
    if (clouds.length > 0) drift(clouds, p.time + beat);
    // A long coat's skirts swing with the legs under them, forward and back and out to the side.
    for (const h of hems) {
      h.joint.rotation.set(h.thigh.rotation.x * SKIRT_FOLLOW, 0, h.thigh.rotation.z * SKIRT_FOLLOW);
      h.fold.rotation.x = h.shin.rotation.x * FOLD_FOLLOW;
    }
    if (spellEyes.length > 0) {
      // Eyes that light with a spell: swelling up as it gathers, brightest as it leaves, and out again after.
      const t = anim.act?.kind === "cast" ? anim.act.t / CAST.over : -1;
      const k = t < 0 || t >= 1 ? 0 : Math.sin(Math.PI * Math.min(1, t * 1.25));
      for (const eye of spellEyes) {
        eye.visible = k > 0.02;
        eye.scale.setScalar(Math.max(0.01, k));
      }
    }
    if (googly.length > 0) rollGooglies(googly, first ? 0 : dt, top);
    if (lidParts.length > 0) {
      // A blink every few seconds, on the figure's own beat, so a room of them never blinks together.
      const every = 3 + (beat % 3);
      const shut = !p.lying && (p.time + beat * 7) % every < 0.12;
      for (const lid of lidParts) lid.visible = shut;
    }
    if (mouthParts.length > 0) {
      // Talking: the mouth opens and shuts at the pace of speech, never quite in a rhythm.
      const open = p.talking && !p.lying ? Math.max(0, Math.sin(p.time * 15) * 0.6 + Math.sin(p.time * 6.7 + beat) * 0.5) : 0;
      for (const mouth of mouthParts) mouth.scale.y = 1 + open * 1.5;
    }
  };
  update({ time: 0, stride: 0, walking: false, lean: 0, lying: false });
  last = -1;
  // Its shadow: one still shape at rest, or (one that is drawn far from that, Rig.reshapes) its own pieces as they lie.
  if (rig.reshapes) top.traverse((o) => void (o instanceof THREE.Mesh && o.userData.body && (o.castShadow = true)));
  else {
    const shadow = castShape(top, made);
    if (shadow) top.add(shadow);
  }
  return {
    root,
    anchors: rig.anchors ?? anchorsForKind(""),
    anchorDrop: () => rig.dropped?.() ?? 0,
    setSize: (size) => scaler.scale.setScalar(size / FRAME),
    update,
    head: () => rig.head ?? null,
    hands: () => rig.hands ?? null,
    loose: () => rig.loose?.() ?? 0,
    strike(how = "light") {
      if ((how === "claw" || how === "flurry" || how === "rake" || how === "roar") && rig.claws) {
        asked = how;
        return { claw: CLAW.hit, flurry: FLURRY.hit, rake: RAKE.hit, roar: ROAR.hit }[how];
      }
      // Nothing to rear up and roar with: it does nothing.
      if (how === "roar") return 0;
      if (how === "breathe") {
        // Nothing of its own to breathe with: it does nothing, and the breath comes from where it stands.
        if (!rig.breathes) return 0;
        asked = "breathe";
        return BREATHE.hit;
      }
      if (how === "flare") {
        // Nothing of its own to burst out of: it does nothing, and the burst comes from where it stands.
        if (!rig.flares) return 0;
        asked = "flare";
        return FLARE.hit;
      }
      if ((how === "grasp" || how === "wail" || how === "hurl") && rig.spectral) {
        asked = how;
        return how === "grasp" ? GRASP.hit : how === "hurl" ? HURL.hit : WAIL.peak;
      }
      if (how === "wail") return 0;
      if (how === "grasp" || how === "hurl") how = "light";
      if ((how === "engulf" || how === "spit") && rig.oozes) {
        asked = how;
        return how === "engulf" ? ENGULF.hit : SPIT.hit;
      }
      if (how === "spit") return 0;
      if (how === "engulf") how = "light";
      if ((how === "fang" || how === "web") && rig.spins) {
        asked = how;
        return how === "fang" ? FANG.hit : WEB.hit;
      }
      if (how === "web") return 0;
      if (how === "fang") how = "light";
      if ((how === "lash" || how === "coil") && rig.tentacle) {
        asked = how;
        return how === "lash" ? TENTACLE_LASH.hit : TENTACLE_COIL.hit;
      }
      if (how === "lash" || how === "coil") how = "light";
      if (how === "snap") {
        if (rig.snaps) {
          asked = "snap";
          return KRAKEN_SNAP.hit;
        }
        how = "light";
      }
      if (how === "drop") {
        if (!rig.acts) return 0;
        asked = "drop";
        return SEAT_DROP.hit;
      }
      if (how === "pound") {
        if (!rig.acts) return 0;
        asked = "pound";
        return POUND.hit;
      }
      if (how === "channel" || how === "spook") {
        if (!rig.acts) return 0;
        asked = how;
        return how === "channel" ? CHANNEL.hit : SPOOK.hit;
      }
      if (how === "claw" || how === "flurry" || how === "rake") how = "light";
      const kind = how === "heavy" ? (rig.twin ? "twin" : "heavy") : how === "stab" || how === "slices" || how === "slam" ? how : (rig.light ?? "strike");
      asked = kind;
      return rig.acts ? ACT_HIT[kind] : 0;
    },
    work(how) {
      if (!rig.acts) return 0;
      asked = how;
      return how === "hammer" ? HAMMER.hit : 0;
    },
    rest() {
      asked = null;
      action = null;
    },
    cast() {
      if (rig.acts && action?.kind === "cast" && !asked) {
        const since = last - action.at;
        if (since < CAST.emit * pace) return CAST.emit * pace - since;
        if (since < (CAST.over - 0.25) * pace) {
          action.at = last - CAST.emit * pace;
          return 0;
        }
      }
      asked = "cast";
      return rig.acts ? CAST.emit * pace : 0;
    },
    play() {
      if (!rig.plays) return 0;
      if (action?.kind === "play" && !asked) {
        const since = last - action.at;
        if (since < PLAY.emit) return PLAY.emit - since;
        // Mid-song: play on from where the song took hold.
        action.at = last - PLAY.emit;
        return 0;
      }
      asked = "play";
      return PLAY.emit;
    },
    fire() {
      if (!rig.fires) return 0;
      asked = "fire";
      return (rig.long ? FIRE.long : FIRE.hand).shot;
    },
    guard() {
      if (!rig.acts) return 0;
      asked = "guard";
      return GUARD.hold;
    },
    taunt() {
      if (!rig.acts) return 0;
      asked = "taunt";
      return TAUNT.roar;
    },
    howl() {
      if (!rig.howls) return 0;
      asked = "howl";
      return HOWL.peak;
    },
    dive(seconds) {
      if (!rig.dives) return;
      asked = "dive";
      airtime = Math.max(0, seconds);
    },
    emote(emote) {
      // A sit is not played out but held, as a pose (FigurePose.floor).
      if (rig.acts && emote !== "sit") asked = emote;
    },
    hit() {
      asked = "hit";
    },
    jump(air) {
      asked = "jump";
      airtime = Math.max(0.1, air);
      return rig.acts ? JUMP.spring : 0;
    },
    fall(push, onDown) {
      if (fallen) return onDown?.();
      if (rig.ownFall !== undefined) {
        // Its animate draws the fall, from now; one never drawn yet is simply found lying.
        falling?.onDown();
        falling = null;
        if (last >= 0) fellAt = last;
        if (last < 0 || rig.ownFall === 0) return onDown?.();
        if (onDown) falling = { until: last + rig.ownFall, onDown };
        return;
      }
      // Into the figure's own space, along the ground; a blow from nowhere in particular knocks it any way.
      const dir = push ? push.clone() : new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5);
      dir.applyQuaternion(scaler.getWorldQuaternion(new THREE.Quaternion()).invert());
      dir.y = 0;
      if (dir.lengthSq() < 1e-6) dir.set(0, 0, -1);
      dir.setLength(RAG_PUSH);
      fallen = { doll: ragdoll(top, allParts, dir), moving: true, onDown };
    },
    setDim(on) {
      dim = on;
      mats.body.color.setScalar(on ? 0.5 : 1);
      mats.glow.color.setScalar((on ? 0.4 : 1) * glowK);
      mats.ink.color.setScalar(on ? 0.5 : 1);
    },
    glowAt(tag) {
      let found: THREE.Mesh | null = null;
      root.traverse((o) => {
        if (!found && o instanceof THREE.Mesh && o.userData.glowTag === tag) found = o;
      });
      const mesh = found as THREE.Mesh | null;
      if (!mesh) return null;
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      return mesh.geometry.boundingBox!.getCenter(new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);
    },
    setHolding(at) {
      holding = at;
    },
    aimAt(at) {
      aimed = at;
    },
    holdReached() {
      return rig.holdReached?.() ?? 1;
    },
    setGlow(k) {
      glowK = Math.max(0, k);
      mats.glow.color.setScalar((dim ? 0.4 : 1) * glowK);
    },
    setFade(left) {
      const was = fade.value;
      fade.value = Math.max(0, Math.min(1, left));
      root.visible = fade.value > 0;
      // Thinned away for a camera passing through it, it is not then drawn solid through a wall.
      if (through && fade.value < 1 !== was < 1) through.show(fade.value < 1 ? null : throughColor);
    },
    setSilhouette(color) {
      if (color === throughColor) return;
      throughColor = color;
      if (!through) {
        if (!color) return;
        const bodies: THREE.Mesh[] = [];
        top.traverse((o) => {
          if (o instanceof THREE.Mesh && o.userData.body) bodies.push(o);
        });
        through = makeSilhouette(bodies);
      }
      through.show(fade.value < 1 ? null : color);
    },
    dispose() {
      through?.dispose();
      for (const g of made) g.dispose();
      for (const thing of extras) thing.dispose();
      mats.body.dispose();
      mats.outline.dispose();
      mats.glow.dispose();
      mats.ink.dispose();
    },
  };
}
