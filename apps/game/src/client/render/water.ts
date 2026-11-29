// Fancy water: with "Fancy graphics" on, the sea and the water hexes are
// drawn as one unbroken, moving surface: rolling waves that catch the light,
// the sky's colour on their far slopes, a bright path toward the sun or moon,
// lantern and fire light glancing off them at night, paler shallows and foam
// along the shore. The water's own colour is cut into flat steps with clean
// edges, like the flat-shaded ground beside it; the reflections on it are smooth.
// Every hard edge (a band of tone, foam, a thread of light) is softened over
// one screen pixel, so nothing on the water is drawn in chunky squares.
// It is added to the materials the water already uses,
// and does nothing while the setting is off, so the plain sea is exactly as it was.

import * as THREE from "three";
import type { SeaState } from "./seaState";

const STANDING = 12;
const RIPPLES = 8;

/** Shared by every water material: one clock, one sun, one sky. */
const UNIFORMS = {
  waterTime: { value: 0 },
  waterFancy: { value: 0 },
  waterSunDir: { value: new THREE.Vector3(0, 1, 0) },
  waterGlint: { value: new THREE.Color(0, 0, 0) },
  waterBase: { value: new THREE.Color("#3577cf") },
  waterSky: { value: new THREE.Color("#a9dcf7") },
  waterRain: { value: 0 },
  waterStars: { value: 0 },
  // The moon's reflection: where it lies (x, z) and how bright it is.
  waterMoon: { value: new THREE.Vector3(0, 0, 0) },
  // Things standing in the water, which the sea breaks round: where (x, z), half their length along x, and how wide.
  waterStanding: { value: Array.from({ length: STANDING }, () => new THREE.Vector4(0, 0, 0, 0)) },
  // Rings opening where something touched the water: where (x, z) and when (on the water's clock).
  waterRipples: { value: Array.from({ length: RIPPLES }, () => new THREE.Vector3(0, 0, -99)) },
  // A reflection laid over the water (mirror.ts): its texture, from a water point to it, and whether there is one.
  waterMirrorMap: { value: null as THREE.Texture | null },
  waterMirrorMatrix: { value: new THREE.Matrix4() },
  waterMirrorOn: { value: 0 },
  // The open sea drawn smooth (1, as it is) or in flat facets (0): a dev switch keeps the facets to compare.
  waterSmooth: { value: 1 },
};

/** Draw the open sea smooth, its swell shaded pixel by pixel (as it is), or in flat facets: a dev switch (MapsTab). */
export const waterSmooth = () => UNIFORMS.waterSmooth.value > 0.5;
export function setWaterSmooth(on: boolean) {
  UNIFORMS.waterSmooth.value = on ? 1 : 0;
}

/** The reflection the water shows this frame (mirror.ts), or null for none. */
export function setWaterMirror(map: THREE.Texture | null, matrix: THREE.Matrix4) {
  UNIFORMS.waterMirrorMap.value = map;
  UNIFORMS.waterMirrorOn.value = map ? 1 : 0;
  UNIFORMS.waterMirrorMatrix.value.copy(matrix);
}

/** Something standing in the water for the sea to foam round: rocks, a wreck. */
export type Standing = { x: number; z: number; /** Half its length along x; 0 for something round. */ half: number; /** How far from its middle line its edge is. */ radius: number };

/** Tells the water what stands in it on this map. Anything past the first dozen is left without foam. */
export function setWaterStanding(things: Standing[]) {
  UNIFORMS.waterStanding.value.forEach((v, i) => {
    const t = things[i];
    if (t) v.set(t.x, t.z, t.half, t.radius);
    else v.set(0, 0, 0, 0);
  });
}

/**
 * The night sky on the water.
 * @param stars how clearly the stars show, 0 (day or overcast) to 1
 * @param moonX where the moon's reflection lies on the sea
 * @param moonZ
 * @param moon how bright the moon's reflection is, 0 to 1
 */
export function setWaterNight(stars: number, moonX: number, moonZ: number, moon: number) {
  UNIFORMS.waterStars.value = stars;
  UNIFORMS.waterMoon.value.set(moonX, moonZ, moon);
}

/**
 * How wet one view's ground is, 0 (dry) to 1 (soaked): it darkens, puddles gather, and lights glint off it.
 * Each ground has its own (unlike the clock and the sky, which every view shares): with one for all, the
 * rain on the Harbor seen through the pub's windows put puddles on the tops of the pub's walls, coming and
 * going as the two views took turns to draw.
 */
export function setGroundWet(ground: THREE.Material, wet: number) {
  const own = ground.userData.wet as { value: number } | undefined;
  if (own) own.value = wet;
}

/**
 * How fine one view's painted ground and water are drawn: 1 as they are everywhere a hero walks, more for a
 * map of the world seen from high up, where the same marks at their usual size would make each hex look
 * like a field and not like a piece of a small world.
 */
export function setGroundFine(ground: THREE.Material, fine: number) {
  const own = ground.userData.fine as { value: number } | undefined;
  if (own) own.value = fine;
}

/**
 * The open sea under way, for one view's water (each ground and sea has its own, like `setGroundWet`): `open` 0 is
 * still water as everywhere else, 1 the open sea a ship sails through, with waves running astern and whitecaps by
 * `sea` (seaState.ts). `driftX, driftZ` is how far the sea has run past since the place was drawn, in world units:
 * the waves ride on it, so they go by at the sea's own pace. The open sea is drawn whether or not the fancy
 * graphics are on: without its waves a ship under way looks to stand on a pond. `waves` is the waves' own clock,
 * which runs at the sea's pace (so a change of pace never makes them jump).
 */
export function setOpenSea(material: THREE.Material, open: number, sea: SeaState, waves: number, driftX: number, driftZ: number) {
  const own = material.userData.openSea as { open: { value: number }; sea: { value: THREE.Vector4 }; run: { value: THREE.Vector4 } } | undefined;
  if (!own) return;
  own.open.value = open;
  // (The fourth is spare: gale streaks were drawn with it, and taken out as they did not run with the water.)
  own.sea.value.set(sea.swell, sea.chop, sea.whitecaps, 0);
  own.run.value.set(waves, sea.gloom, driftX, driftZ);
}

let nextRipple = 0;
/** Opens a ring on the water at a spot, as from a footstep at the water's edge. */
export function addWaterRipple(x: number, z: number) {
  UNIFORMS.waterRipples.value[nextRipple].set(x, z, UNIFORMS.waterTime.value);
  nextRipple = (nextRipple + 1) % RIPPLES;
}

const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Once a frame.
 * @param sunDir the direction to the sun or moon
 * @param glint the colour and strength of the sun's or moon's light
 * @param base the sea's own colour right now (it darkens at night and greys in the rain)
 * @param sky the sky's colour, which the waves reflect
 * @param rain how hard it is raining, 0 to 1: raindrops ring the water
 */
export function updateWater(on: boolean, clock: number, sunDir: THREE.Vector3, glint: THREE.Color, base: THREE.Color, sky: THREE.Color, rain: number) {
  UNIFORMS.waterRain.value = rain;
  UNIFORMS.waterFancy.value = on ? 1 : 0;
  // Reduced motion: the water keeps its look but holds still.
  if (!still) UNIFORMS.waterTime.value = clock;
  UNIFORMS.waterSunDir.value.copy(sunDir);
  UNIFORMS.waterGlint.value.copy(glint);
  UNIFORMS.waterBase.value.copy(base);
  UNIFORMS.waterSky.value.copy(sky);
}

/**
 * What each hex of the ground tells the shader, three numbers a hex:
 * whether it is water (1) or not (0); which of its six sides touch land
 * (one bit a side, in the order of `shoreSide`); and, for land, what kind of
 * ground it is (see GROUND_KIND), so its top can be painted to suit. For
 * water the third says what water it is: 0 the sea, 1 cold, 2 dark and
 * still, 3 clear and green.
 */
export function waterAttribute(count: number): THREE.InstancedBufferAttribute {
  return new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
}

/** The kinds of ground that get painted detail on top: 0 is none (it is left one flat colour). */
export const GROUND_KIND: Record<string, number> = { plains: 1, forest: 2, hills: 3, paved: 4 };

/**
 * Which side of a hex faces a neighbour that lies toward (dx, dz) in the world: 0 to 5, matching the shader.
 * The ground's hexes have a corner pointing along +z, so their sides face 30°, 90°, ... round from there.
 */
export function shoreSide(dx: number, dz: number): number {
  const turn = Math.atan2(dx, dz) - Math.PI / 6;
  return ((Math.round(turn / (Math.PI / 3)) % 6) + 6) % 6;
}

/** Smooth noise, and the open sea's height at a point of it (s: world xz, carried with the sea's run): shared by the vertices (which are lifted by it) and the fragments (shaded by it), so the two agree. */
const SEA_SWELL_NOISE = /* glsl */ `float waterNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(waterHash(i), waterHash(i + vec2(1.0, 0.0)), f.x), mix(waterHash(i + vec2(0.0, 1.0)), waterHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;
const SEA_SWELL_HEIGHT = /* glsl */ `float seaHeight(vec2 s) {
  float t = waterRun.x;
  // The rougher the sea (its chop), the less orderly: the crests are bent out of line, the swell comes in sets of
  // bigger and smaller waves, a cross-swell runs over it, and the whole is broken up more. A calm stays regular.
  float rough = clamp(waterSea.y, 0.0, 1.0);
  vec2 bent = s + rough * 2.6 * (vec2(waterNoise(s * 0.09 + vec2(t * 0.04, 0.0)), waterNoise(s * 0.09 + vec2(17.3, -t * 0.035))) - 0.5);
  float sets = 1.0 + rough * 0.75 * (waterNoise(bent * 0.045 + vec2(0.0, -t * 0.05)) * 2.0 - 1.0);
  float h = waterSea.x * sets * (0.62 * sin(dot(bent, vec2(0.12, 0.99)) * 0.9 - t * 1.2) + 0.38 * sin(dot(bent, vec2(-0.42, 0.91)) * 1.37 - t * 1.45 + 1.3));
  h += waterSea.x * rough * 0.32 * sin(dot(bent, vec2(0.93, -0.37)) * 0.68 - t * 1.05 + 2.7);
  h += waterSea.y * (0.17 * sin(dot(bent, vec2(0.71, 0.7)) * 2.6 - t * 2.0 + 0.4) + 0.13 * sin(dot(bent, vec2(-0.83, 0.56)) * 3.1 - t * 2.3 + 2.2) + 0.09 * sin(dot(bent, vec2(0.26, -0.97)) * 3.6 - t * 2.5 + 4.1));
  return h + (waterSea.x + waterSea.y) * (0.34 + 0.3 * rough) * (waterNoise(bent * 0.3 + vec2(0.0, -t * 0.22)) - 0.5);
}
`;
const SEA_SWELL = SEA_SWELL_NOISE + SEA_SWELL_HEIGHT;
/**
 * How far the open sea's surface is lifted and dropped by its swell, world units for each of seaHeight's: the
 * surface itself rises and falls in heavy seas, not only its shading (fancy graphics, smooth water). Whatever is
 * drawn over the water there (a ship's hull) has the waves rise and fall along it.
 */
export const SEA_LIFT = 0.62;
/**
 * The highest a crest is lifted (world units): it rounds off toward this, so even the biggest swell stays under a
 * ship's deck (a Sloop's stands about 0.75 over the water) and never comes up through it. Troughs go as deep as they go.
 */
export const SEA_CREST_MAX = 0.6;
/** How far below its middle the deepest trough can go: the flat far sea is laid that much lower, out of the way. */
export const SEA_TROUGH = 1.15;

/** What a vertex shader needs to lift a surface with the open sea's swell: its uniforms and the swell itself. */
const SEA_LIFT_HEAD = /* glsl */ `
uniform float waterFancy;
uniform float waterOpen;
uniform float waterSmooth;
uniform float waterFine;
uniform vec4 waterSea;
uniform vec4 waterRun;
// The open sea's swell, as the fragments shade it (FRAG_HEAD has the same): here to lift the surface by it.
float waterHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
${SEA_SWELL}`;
/**
 * The open sea's surface lifted and dropped by its own swell (smooth water, fancy graphics): the dense sheet round
 * the view (WorldRenderer seaGrid), the water hexes, and anything that rides on the water (addSeaLift), all from the
 * one seaHeight at each vertex's own place in the world, so they meet.
 */
const SEA_LIFT_BODY = /* glsl */ `
if (waterOpen > 0.5 && waterSmooth > 0.5 && waterFancy > 0.5) {
  #ifdef WATER_TILES
  if (aWater.x > 0.5) {
  #endif
    vec4 liftAt = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
    liftAt = instanceMatrix * liftAt;
    #endif
    vec3 liftWorld = (modelMatrix * liftAt).xyz;
    float lift = seaHeight(liftWorld.xz * waterFine - waterRun.zw) * ${SEA_LIFT.toFixed(3)};
    // Crests rounded off under the deck's height (SEA_CREST_MAX); troughs as deep as they come.
    const float CREST = ${SEA_CREST_MAX.toFixed(3)};
    transformed.y += lift > 0.0 ? CREST * (1.0 - exp(-lift / CREST)) : lift;
  #ifdef WATER_TILES
  }
  #endif
}`;

const VERT_HEAD = /* glsl */ `
#ifdef WATER_TILES
attribute vec3 aWater;
varying vec2 vWaterTile;
varying float vGround;
varying vec2 vWaterLocal;
varying float vWaterTop;
#endif
${SEA_LIFT_HEAD}
varying vec3 vWaterPos;
void main() {`;

// The ground's hexes are drawn a little small, which leaves a dark seam between them, and the water hexes stand a
// touch above the open sea. Water hexes are grown to meet each other and lowered to the sea's level, so it is
// all one unbroken surface.
const VERT_BEGIN = /* glsl */ `#include <begin_vertex>
#ifdef WATER_TILES
if (aWater.x > 0.5) {
  if (waterFancy > 0.5 || waterOpen > 0.5) transformed.xz *= 1.0 / 0.985;
  // Flattened to a sheet at the hex's top (y = 0 in a hex's own space), facing straight up: neither the side of a
  // hex nor the rounding of its rim shows, so water has no hexes in it.
  transformed.y = 0.0;
  #ifndef FLAT_SHADED
  vNormal = normalize( normalMatrix * vec3( 0.0, 1.0, 0.0 ) );
  #endif
}
#endif
${SEA_LIFT_BODY}`;

const VERT_BODY = /* glsl */ `#include <project_vertex>
{
  vec4 waterAt = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  waterAt = instanceMatrix * waterAt;
  #endif
  vWaterPos = (modelMatrix * waterAt).xyz;
  #ifdef WATER_TILES
  vWaterTile = aWater.xy;
  vGround = aWater.z;
  vWaterLocal = position.xz;
  vWaterTop = aWater.x > 0.5 ? 1.0 : step(0.5, normal.y);
  #endif
}`;

const FRAG_HEAD = /* glsl */ `
uniform float waterTime;
uniform float waterFancy;
uniform vec3 waterSunDir;
uniform vec3 waterGlint;
uniform vec3 waterBase;
uniform vec3 waterSky;
uniform float waterRain;
uniform float waterStars;
uniform vec3 waterMoon;
uniform float waterWet;
uniform float waterFine;
// The open sea (setOpenSea): whether this is it, its swell, chop and whitecaps (and a spare), and its waves' clock, its
// gloom and how far it has run past (x, z).
uniform float waterOpen;
uniform vec4 waterSea;
uniform vec4 waterRun;
#ifdef WATER_TILES
varying float vWaterTop;
varying float vGround;
#endif
uniform vec4 waterStanding[${STANDING}];
uniform vec3 waterRipples[${RIPPLES}];
uniform sampler2D waterMirrorMap;
uniform mat4 waterMirrorMatrix;
uniform float waterMirrorOn;
uniform float waterSmooth;
varying vec3 vWaterPos;
#ifdef WATER_TILES
varying vec2 vWaterTile;
varying vec2 vWaterLocal;
#endif
// How far up a wave (0 trough, 1 crest) the open sea's foam begins, at the least: only the peaks break white.
const float WATER_PEAK = 0.86;
// The size of one step of the water's tone.
const float WATER_STEP = 0.1;
// Spray and stars sit in cells this many to a world unit, one fleck at most to a cell.
const float WATER_GRID = 11.0;
float waterHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
vec2 waterHash2(vec2 p) {
  return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453);
}
// step(edge, x), softened over one screen pixel so the line is smooth at any distance.
float waterStep(float edge, float x) {
  float w = max(fwidth(x), 1e-4);
  return smoothstep(edge - w, edge + w, x);
}
// A line h0 wide either side of where d = 0 (d is never below 0). It is never drawn thinner than a screen
// pixel: a thinner one is drawn that wide but fainter, so it fades away evenly instead of breaking into dashes.
float waterLine(float d, float h0) {
  float w = max(fwidth(d), 1e-4);
  float h = max(h0, w);
  return (1.0 - smoothstep(h - w, h + w, d)) * clamp(h0 / w, 0.0, 1.0);
}
// Distance from x to the nearest whole number: for lines that repeat.
float waterNearest(float x) {
  return abs(x - floor(x + 0.5));
}
// How much of the sea one screen pixel covers at a spot, in world units. Unlike the slope of a value worked out
// cell by cell (a distance to a splash in its own square of sea, to the shore of its own hex), it never jumps:
// measured from such a value, the softening goes wild along the cells' borders and draws them as faint lines.
float waterPx(vec2 at) {
  return max(length(fwidth(at)) * 0.7071, 1e-4);
}
// waterStep and waterLine with the softening's width w given, for a value that jumps from cell to cell.
float waterStepW(float edge, float x, float w) {
  return smoothstep(edge - w, edge + w, x);
}
float waterLineW(float d, float h0, float w) {
  float h = max(h0, w);
  return (1.0 - smoothstep(h - w, h + w, d)) * clamp(h0 / w, 0.0, 1.0);
}
// floor(x + 0.5) in flat steps of tone, the jump between two steps softened over one screen pixel.
float waterBands(float x) {
  float f = x + 0.5;
  float w = clamp(fwidth(f), 1e-4, 1.0);
  return floor(f) + smoothstep(1.0 - w, 1.0, fract(f));
}
// Flecks of spray: a round dot in some of the cells round a spot, thrown again ten times a second.
float waterSpray(vec2 at, float salt) {
  vec2 g = at * WATER_GRID;
  vec2 c = floor(g);
  float t = floor(waterTime * 10.0);
  vec2 o = 0.25 + 0.5 * waterHash2(c + t * 0.37 + salt);
  return step(0.6, waterHash(c + t + salt)) * (1.0 - waterStepW(0.3, length(g - c - o), waterPx(at) * WATER_GRID));
}
// A web of wandering cells: small where two cells meet, so a threshold on it draws the web's lines.
float waterWeb(vec2 p, float t) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float nearest = 8.0;
  float next = 8.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 o = 0.5 + 0.4 * sin(t + 6.2832 * waterHash2(i + g));
      float d = length(g + o - f);
      if (d < nearest) {
        next = nearest;
        nearest = d;
      } else if (d < next) next = d;
    }
  }
  return next - nearest;
}
// Now and then a wave breaks: a burst of white and a scatter of spray, then it is gone.
// The sea is cut into big squares, and each has one break at its own moment and a new place every time.
float waterSplash(vec2 at, float size, float every, float salt) {
  vec2 c = floor(at / size);
  float seed = waterHash(c + salt);
  float period = every * (0.7 + 0.6 * seed);
  float turn = waterTime / period + seed * 10.0;
  float u = fract(turn) * period / 0.9;
  if (u > 1.0) return 0.0;
  vec2 centre = (c + 0.25 + 0.5 * waterHash2(c + floor(turn) * 1.7 + salt)) * size;
  float d = length(at - centre);
  float r = 0.12 + 0.5 * u;
  float w = waterPx(at);
  float burst = 1.0 - waterStepW(0.24 * (1.0 - u * 1.8), d, w);
  float spray = (1.0 - waterStepW(r, d, w)) * waterSpray(at, salt) * step(u, 0.7);
  return max(burst, spray);
}
// Rain on the sea: small rings that open where the drops land. More of them the harder it rains.
float waterDrops(vec2 at) {
  if (waterRain <= 0.02) return 0.0;
  vec2 c = floor(at / 1.3);
  float seed = waterHash(c + 5.3);
  float period = 1.4 + 1.6 * seed;
  float turn = waterTime / period + seed * 10.0;
  float u = fract(turn);
  // Each square of sea takes a drop only some of the time: all of the time in a downpour.
  if (waterHash(c + floor(turn) * 3.3) > waterRain) return 0.0;
  vec2 centre = (c + 0.2 + 0.6 * waterHash2(c + floor(turn) * 1.7)) * 1.3;
  float d = length(at - centre);
  return waterLineW(abs(d - (0.06 + 0.34 * u)), 0.05, waterPx(at)) * step(u, 0.75) * (1.0 - u);
}
${SEA_SWELL_NOISE}
// One train of waves: adds its slope (x, y) and its height (z).
void waterTrain(inout vec3 sum, vec2 p, vec2 dir, float tight, float speed, float steep) {
  float phase = dot(p, dir) * tight + waterTime * speed;
  sum += vec3(dir * cos(phase) * steep, sin(phase) * steep);
}
// The height of the open sea at a spot in its own frame (it runs past the ship, so the spot rides with it): two long
// swells and three short trains of chop, all running astern (+z) or across, roughened by slow noise so no two
// waves are alike. Only its slope is ever drawn: the surface stays flat, so nothing on it has to bob.
${SEA_SWELL_HEIGHT}
// The size of one flat facet of the open sea, in world units (a hex is about 1.7 across).
const float SEA_FACET = 0.58;
vec2 seaCorner(vec2 c) {
  return SEA_FACET * vec2(c.x + 0.5 * c.y, 0.866 * c.y);
}
void main() {
  vec3 waterShine = vec3(0.0);`;

const FRAG_BODY = /* glsl */ `#include <color_fragment>
{
  #ifdef WATER_TILES
  // The ground's own detail, painted softly over the top of each hex: no two hexes alike, and nothing that
  // moves. Each kind of ground keeps its colour and gets its own marks, blended in rather than stamped.
  if (waterFancy > 0.5 && vWaterTop > 0.5 && vGround > 0.5 && vWaterTile.x < 0.5) {
    vec2 at = vWaterPos.xz * waterFine;
    // Where the marks gather, broad patches a shade lighter or darker, and two finer mottles.
    float clump = waterNoise(at * 1.4 + 5.0);
    float shade = waterNoise(at * 0.45 + 2.0);
    float fine = waterNoise(at * 6.0 + 11.0);
    float fine2 = waterNoise(at * 8.5 + 23.0);
    vec3 ground = diffuseColor.rgb;
    if (vGround < 1.5) {
      // Grass: sunlit drifts where it gathers, softer shade between, and now and then a small round flower.
      ground *= 0.95 + 0.1 * shade;
      ground = mix(ground, ground * vec3(1.12, 1.14, 0.92), smoothstep(0.6 - 0.15 * clump, 0.82 - 0.15 * clump, fine) * 0.8);
      ground = mix(ground, ground * vec3(0.86, 0.9, 0.88), smoothstep(0.62, 0.86, fine2) * (1.0 - clump) * 0.7);
      vec2 cell = floor(at * 3.0);
      float petal = length(at * 3.0 - cell - (0.2 + 0.6 * waterHash2(cell + 71.0)));
      float flower = (1.0 - smoothstep(0.07, 0.11, petal)) * step(0.93, waterHash(cell + 9.0)) * step(0.5, clump);
      ground = mix(ground, mix(vec3(0.93, 0.9, 0.78), vec3(0.93, 0.76, 0.3), step(0.5, waterHash(cell + 3.0))), flower);
    } else if (vGround < 2.5) {
      // Forest floor: deeper shade, with drifts of fallen leaves and patches of bare dark earth.
      ground *= 0.9 + 0.12 * shade;
      ground = mix(ground, ground * vec3(1.3, 1.02, 0.66), smoothstep(0.68, 0.84, fine) * 0.7);
      ground = mix(ground, ground * 0.8, smoothstep(0.7, 0.86, fine2) * 0.8);
    } else if (vGround < 3.5) {
      // Hills: soft bands through the rock, with paler and darker patches.
      ground *= 0.93 + 0.1 * shade;
      ground *= 1.0 - 0.05 * (0.5 + 0.5 * sin(waterNoise(at * 0.9 + 8.0) * 37.7));
      ground = mix(ground, ground * 1.15, smoothstep(0.7, 0.86, fine) * 0.8);
      ground = mix(ground, ground * 0.82, smoothstep(0.72, 0.88, fine2) * 0.8);
    } else {
      // Laid stone: flags in courses, one or two cells long, each its own shade, with dark joints between them
      // and a worn, mottled face. The courses run on across the hexes, so a floor is one floor.
      vec2 flag = at * vec2(1.3, 1.95);
      float course = floor(flag.y);
      flag.x += waterHash(vec2(course, 7.0)) * 3.0;
      float cell = floor(flag.x);
      float pair = step(0.45, waterHash(vec2(floor(cell * 0.5), course) + 3.0));
      float first = mix(cell, floor(cell * 0.5) * 2.0, pair);
      float wide = 1.0 + pair;
      vec2 within = vec2((flag.x - first) / wide, fract(flag.y));
      ground *= 0.82 + 0.3 * waterHash(vec2(first, course) + 17.0);
      ground *= 0.95 + 0.1 * shade;
      ground = mix(ground, ground * 1.12, smoothstep(0.7, 0.86, fine) * 0.6);
      ground = mix(ground, ground * 0.84, smoothstep(0.72, 0.88, fine2) * 0.6);
      float joint = min(min(within.x, 1.0 - within.x) * wide / 1.3, min(within.y, 1.0 - within.y) / 1.95);
      float soft = waterPx(at);
      ground *= 1.0 + 0.1 * (1.0 - smoothstep(0.03, 0.075, joint));
      ground = mix(ground * 0.48, ground, smoothstep(0.012 - soft, 0.028 + soft, joint));
    }
    diffuseColor.rgb = ground;
  }
  #endif
  #ifdef WATER_TILES
  float waterIs = step(0.5, vWaterTile.x) * max(waterFancy, waterOpen);
  #else
  float waterIs = max(waterFancy, waterOpen);
  #endif
  if (waterIs > 0.5) {
    // Everything is worked out at the spot itself, and every hard edge is softened over a screen pixel.
    vec2 pix = vWaterPos.xz * waterFine;
    vec3 eye = normalize(cameraPosition - vWaterPos);
    vec3 tilt;
    // The tilt the sun's and moon's glints are worked from: finer than the water's own, on the open sea.
    vec3 glintTilt;
    float crest;
    vec3 sea;
    vec3 clear;
    float shallow = 0.0;
    float caustic = 0.0;
    float foam = 0.0;
    // How much of the sky the waves show: less on a heavy, dark sea, which would otherwise wash out pale.
    float skyShow = 1.0;
    if (waterOpen > 0.5) {
      // The open sea under way: its swell shaded smooth, slope and height taken at each spot (waterSmooth). With the
      // dev switch off it is drawn low-poly instead, a sheet of flat triangles riding with the sea as it runs astern,
      // each tilted by the waves under its corners.
      vec2 s = pix - waterRun.zw;
      vec2 g = vec2(s.x - s.y * 0.57735, s.y * 1.1547) / SEA_FACET;
      vec2 gi = floor(g);
      vec2 gf = fract(g);
      float upper = step(1.0, gf.x + gf.y);
      vec2 c0 = gi + vec2(upper);
      vec2 c1 = gi + vec2(1.0, 0.0);
      vec2 c2 = gi + vec2(0.0, 1.0);
      vec3 w = upper > 0.5 ? vec3(gf.x + gf.y - 1.0, 1.0 - gf.y, 1.0 - gf.x) : vec3(1.0 - gf.x - gf.y, gf.x, gf.y);
      vec2 s0 = seaCorner(c0);
      vec2 s1 = seaCorner(c1);
      vec2 s2 = seaCorner(c2);
      vec3 h = vec3(seaHeight(s0), seaHeight(s1), seaHeight(s2));
      vec3 n = cross(vec3(s1.x - s0.x, h.y - h.x, s1.y - s0.y), vec3(s2.x - s0.x, h.z - h.x, s2.y - s0.y));
      tilt = normalize(n * sign(n.y));
      // How high the sea stands here, 0 (a trough) to 1 (a crest): flat over each facet for its colour, and
      // straight across it for the whitecaps, so their edges are a facet's straight lines.
      float reach = 1.1 * waterSea.x + 0.5 * waterSea.y + 0.05;
      float facet = clamp((h.x + h.y + h.z) / 3.0 / reach * 0.5 + 0.5, 0.0, 1.0);
      crest = clamp(dot(w, h) / reach * 0.5 + 0.5, 0.0, 1.0);
      // Smooth (waterSmooth): the same swell, its slope and height taken at the spot itself rather than a facet's.
      // (Its slope, kept for the breaking crests below.)
      vec2 slope = vec2(0.0);
      if (waterSmooth > 0.5) {
        const float E = 0.07;
        float here = seaHeight(s);
        float dx = seaHeight(s + vec2(E, 0.0)) - seaHeight(s - vec2(E, 0.0));
        float dz = seaHeight(s + vec2(0.0, E)) - seaHeight(s - vec2(0.0, E));
        slope = vec2(dx, dz) / (2.0 * E);
        tilt = normalize(vec3(-slope.x, 1.0, -slope.y));
        facet = clamp(here / reach * 0.5 + 0.5, 0.0, 1.0);
        crest = facet;
      }
      float t = waterRun.x;
      // Glints sparkle on small ripples over each facet.
      vec3 fine = vec3(0.0);
      waterTrain(fine, s, vec2(0.6, 0.8), 5.5, 3.0, 0.05 + 0.05 * waterSea.y);
      waterTrain(fine, s, vec2(-0.9, 0.44), 7.9, 3.6, 0.04 + 0.04 * waterSea.y);
      glintTilt = normalize(tilt + vec3(-fine.x, 0.0, -fine.y));

      // Out at sea the water is deeper and bluer than in the shallows, and goes slate grey under a heavy sky.
      float lum = dot(waterBase, vec3(0.2126, 0.7152, 0.0722));
      vec3 deep = mix(waterBase * vec3(0.74, 0.9, 0.98), vec3(lum) * vec3(0.42, 0.56, 0.58), waterRun.y * 0.85);
      clear = deep;
      // The light through a crest: a greener, paler blue near the top of each wave.
      vec3 thin = deep * vec3(0.86, 1.3, 1.22) + vec3(0.0, 0.035, 0.04);
      float tone = clamp(0.78 + 0.32 * facet + 1.6 * (dot(tilt, waterSunDir) - waterSunDir.y), 0.6, 1.45);
      sea = mix(deep, thin, smoothstep(0.55, 0.92, facet)) * tone;

      // Whitecaps: the tops of the highest waves break white, more of them the rougher the sea, in patches that
      // drift and come and go, so a crest breaks, runs on a while, and settles.
      float gusts = waterNoise(s * 0.16 + vec2(t * 0.05, -t * 0.09)) * 0.6 + waterNoise(s * 0.45 - vec2(0.0, t * 0.3)) * 0.4;
      float capAt = mix(1.0, 0.76, waterSea.z) + 0.22 * (0.5 - gusts);
      foam = waterStep(capAt, crest);
      if (waterSmooth > 0.5) {
        // Breaking crests: white along the top of each wave where it stands highest, spilling down its steep front
        // face as it tumbles, frayed into streaks that run along the crest; and behind it, on the back of the wave,
        // thin broken veins of the foam it leaves. (The swell runs the way its longest wave does: seaHeight.)
        vec2 run = normalize(vec2(0.12, 0.99));
        vec2 along = vec2(-run.y, run.x);
        float front = -dot(slope, run) / reach;
        vec2 q = vec2(dot(s, along) * 0.32, dot(s, run) * 2.4 - t * 0.5);
        float fray = waterNoise(q) * 0.65 + waterNoise(q * 2.7 + 7.1) * 0.35;
        // Only the very peaks break: however rough the sea, nothing below PEAK of the way up a wave is white.
        float level = max(capAt + 0.04, WATER_PEAK);
        float steep = clamp(front, 0.0, 1.0);
        // The lip: a bright line along the front of the crest where it tips over, broader where the face is steeper,
        // broken where the fray thins.
        float rim = waterLine(abs(crest - level), 0.014 + 0.026 * steep) * waterStep(-0.05, front) * waterStep(0.4, fray);
        // On top of the crest: foam in a few streaks running along it, not a sheet.
        float top = waterStep(level + 0.03, crest) * waterStep(0.66 - 0.1 * steep, fray);
        // Not pure white: foam on the sea is the sea's own colour whitened, so it never outshines the light on it.
        foam = max(rim, top) * 0.72;
      }
      // Rain rings, fainter than on still water: a rough sea breaks them up.
      foam = max(foam, waterDrops(pix) * 0.3);
      skyShow = 1.0 - 0.55 * waterRun.y;
    } else {
    // Four trains of long, slow waves crossing each other, on a surface bent by slow noise so the
    // pattern never lines up or repeats.
    vec2 p = pix + 2.4 * vec2(waterNoise(pix * 0.21 + waterTime * 0.03), waterNoise(pix * 0.21 + 31.7 - waterTime * 0.025));
    p += 0.7 * vec2(waterNoise(pix * 0.75 - waterTime * 0.05), waterNoise(pix * 0.75 + 9.4 + waterTime * 0.04));
    vec3 waves = vec3(0.0);
    waterTrain(waves, p, vec2(0.8, 0.6), 1.1, 0.7, 0.10);
    waterTrain(waves, p, vec2(-0.5, 0.866), 1.9, 1.0, 0.08);
    waterTrain(waves, p, vec2(0.2, -0.98), 3.3, 1.4, 0.06);
    waterTrain(waves, p, vec2(-0.954, -0.3), 5.6, 1.9, 0.04);
    tilt = normalize(vec3(-waves.x, 1.0, -waves.y));
    glintTilt = tilt;
    crest = waves.z / 0.28 * 0.5 + 0.5;
    // No two stretches of sea alike: a slow, patchy swell lifts some of it and sinks the rest, and wide
    // drifting pools of deeper water lie under it all.
    crest = clamp(crest + (waterNoise(p * 0.8 + waterTime * 0.08) - 0.5) * 0.7, 0.0, 1.0);
    float deep = waterNoise(pix * 0.16 + waterTime * 0.012) * 0.6 + waterNoise(pix * 0.41 - waterTime * 0.02) * 0.4;

    // The water's own colour: clear and a little green, gently deeper in the troughs and brighter on
    // slopes that face the light, in flat steps of tone.
    float tone = (0.84 + 0.34 * crest) * clamp(1.0 + 1.5 * (dot(tilt, waterSunDir) - waterSunDir.y), 0.7, 1.4);
    // Depth: dark pools between the swells, and a pale lip along the top of each wave.
    tone *= 0.8 + 0.34 * smoothstep(0.25, 0.75, deep);
    tone += 0.16 * waterStep(0.86, crest);
    clear = mix(vec3(dot(waterBase, vec3(0.2126, 0.7152, 0.0722))), waterBase, 1.2) * vec3(0.86, 1.14, 1.08) * 1.12;
    sea = clear * (waterBands(tone / WATER_STEP) * WATER_STEP);
    #ifdef WATER_TILES
    // Water of another climate (a hex of water says which, where a hex of land says what ground it is): cold and
    // grey-blue in the frost, dark and still in the mire, clear and green in the dunes.
    if (vGround > 2.5) sea *= vec3(0.74, 1.2, 1.04);
    else if (vGround > 1.5) sea *= vec3(0.5, 0.72, 0.42);
    else if (vGround > 0.5) sea *= vec3(0.7, 0.84, 0.98);
    #endif

    #ifdef WATER_TILES
    // How far this spot is from the nearest side that touches land.
    float edge = 9.0;
    // Rounded: a whole number handed across a triangle can arrive a hair off, and then the wrong sides read as shore.
    float sides = floor(vWaterTile.y + 0.5);
    // The spot, measured from the middle of this hex.
    vec2 local = vWaterLocal;
    for (int k = 0; k < 6; k++) {
      float half_ = floor(sides * 0.5 + 0.01);
      float touches = sides - half_ * 2.0;
      sides = half_;
      float a = radians(30.0 + 60.0 * float(k));
      if (touches > 0.5) edge = min(edge, 0.853 - dot(local, vec2(sin(a), cos(a))));
    }
    // Shallows: paler and greener toward the land.
    float ragged = waterNoise(pix * 2.3 + waterTime * 0.25);
    // (The distance to the shore is each hex's own, so the softening is measured from the spot: see waterPx.)
    float px = waterPx(pix);
    float shoal = smoothstep(0.95, 0.0, edge + 0.12 * ragged) * 3.0 + 0.5;
    shallow = (floor(shoal) + smoothstep(1.0 - min(px * 5.0, 1.0), 1.0, fract(shoal))) / 3.0;
    sea = mix(sea, sea * vec3(0.85, 1.3, 1.2) + vec3(0.0, 0.035, 0.035), shallow * 0.75);
    #endif

    // Caustics: a slow web of light, as on the floor of clear water. Brightest in the shallows.
    {
      // Bent twice, widely and finely, so the web's threads curve like light through ripples.
      vec2 q = pix + 0.6 * vec2(waterNoise(pix * 0.8 + waterTime * 0.06), waterNoise(pix * 0.8 + 11.3 - waterTime * 0.05));
      q += 0.22 * vec2(waterNoise(pix * 2.6 - waterTime * 0.11), waterNoise(pix * 2.6 + 5.9 + waterTime * 0.09));
      float web = waterWeb(q * 0.8 + waterTime * vec2(0.03, 0.02), waterTime * 0.5);
      float fine = waterWeb(q * 1.5 + 17.0 - waterTime * vec2(0.02, 0.04), waterTime * 0.7);
      float light = max(waterLine(web, 0.07), waterLine(fine, 0.05) * 0.55) + waterLine(web, 0.16) * 0.3;
      caustic = min(light, 1.0) * (0.45 + 0.4 * shallow);
      sea = mix(sea, sea * 1.35 + vec3(0.03, 0.09, 0.09), caustic);
    }

    // Foam, all of it white: breaking waves out at sea, then the shore's own.
    foam = max(waterSplash(pix, 3.4, 9.0, 3.1), waterDrops(pix) * 0.8);
    #ifdef WATER_TILES
    // A solid line against the land, and rings of it drifting out from the shore, thinning as they go.
    foam = max(foam, 1.0 - waterStepW(0.07 + 0.08 * ragged, edge, px));
    float reach = clamp(1.0 - edge / 0.95, 0.0, 1.0);
    // Each ring is a band 0.26 * reach of a repeat wide; measured from its middle, so there is no seam where the repeat wraps.
    float ring = waterLineW(waterNearest(edge * 2.4 - waterTime * 0.22 + ragged * 0.35 - 0.13 * reach), 0.13 * reach, px * 2.4) * waterStep(0.3, ragged);
    foam = max(foam, ring * (0.35 + 0.5 * reach));
    // Now and then a wave breaks on the shore: the line swells and throws spray.
    {
      vec2 c = floor(pix / 2.2);
      float seed = waterHash(c + 8.7);
      float period = 5.0 + 5.0 * seed;
      float u = fract(waterTime / period + seed * 10.0) * period / 0.9;
      if (u < 1.0) {
        float swell = sin(u * 3.1416);
        float spray = waterSpray(pix, 8.7);
        foam = max(foam, 1.0 - waterStepW(0.08 + 0.16 * swell, edge, px));
        foam = max(foam, (1.0 - waterStepW(0.12 + 0.34 * swell, edge, px)) * spray);
      }
    }
    #endif
    }
    // The sea breaks round whatever stands in it: a ragged collar of foam at its edge, and a fainter
    // ring that drifts out from it now and then.
    float collar = waterNoise(pix * 3.1 + waterTime * 0.3);
    for (int i = 0; i < ${STANDING}; i++) {
      vec4 it = waterStanding[i];
      if (it.w <= 0.0) continue;
      vec2 off = pix - it.xy;
      off.x -= clamp(off.x, -it.z, it.z);
      float d = length(off) - it.w;
      foam = max(foam, waterLine(abs(d - 0.05 * collar), 0.05 + 0.04 * collar));
      float out_ = fract(waterTime * 0.16 + float(i) * 0.37);
      foam = max(foam, waterLine(abs(d - 0.12 - 0.5 * out_), 0.035) * (1.0 - out_) * 0.55 * waterStep(0.35, collar));
    }
    // Rings where a foot came down at the water's edge.
    for (int i = 0; i < ${RIPPLES}; i++) {
      float age = waterTime - waterRipples[i].z;
      if (age < 0.0 || age > 1.4) continue;
      float d = length(pix - waterRipples[i].xy);
      foam = max(foam, waterLine(abs(d - 0.08 - 0.34 * age), 0.045) * (1.0 - age / 1.4) * 0.8);
    }
    sea = mix(sea, vec3(0.9, 0.96, 1.0), foam * 0.9);

    // Slopes leaning away from the eye show the sky instead of the water.
    float mirror = clamp(0.9 * pow(1.0 - max(dot(tilt, eye), 0.0), 2.0), 0.0, 0.45) * (1.0 - 0.6 * caustic) * skyShow;
    diffuseColor.rgb = sea * (1.0 - mirror);
    waterShine = waterSky * mirror * 0.85;
    // What stands over the water seen in it (mirror.ts): dimmer than itself and tinted by the sea, broken up by the
    // waves, and stronger where the water is seen at a slant.
    if (waterMirrorOn > 0.5) {
      vec4 mp = waterMirrorMatrix * vec4(vWaterPos, 1.0);
      vec2 muv = mp.xy / mp.w + tilt.xz * 0.05;
      vec4 seen = texture2D(waterMirrorMap, muv);
      float slant = 0.45 + 0.4 * pow(1.0 - max(dot(eye, vec3(0.0, 1.0, 0.0)), 0.0), 1.5);
      float k = seen.a * slant * (1.0 - foam) * (1.0 - 0.5 * caustic);
      diffuseColor.rgb *= 1.0 - k;
      waterShine = mix(waterShine, seen.rgb * mix(vec3(1.0), sea * 1.6, 0.35) * 0.75, k);
    }
    // The caustics are light themselves, so the sky's reflection does not hide them: they glow in the colour of
    // the sun or moon, stronger the higher it stands, and warm where a lantern or fire reaches (below).
    vec3 causticGlow = caustic * clear * (0.6 + 0.8 * mirror / 0.45);
    waterShine += causticGlow * (vec3(0.22) + waterGlint * (0.45 + 0.6 * max(waterSunDir.y, 0.0)));

    // The path of light toward the sun or moon: crisp sparkles, and a soft sheen around them.
    // The reflections stay smooth: they are light on the water, not the water's own paint.
    float sun = max(dot(glintTilt, normalize(waterSunDir + eye)), 0.0);
    // The sheen is kept faint, and fainter still over a caustic, so a low sun or moon never washes the web out.
    waterShine += waterGlint * (waterStep(0.3, pow(sun, 260.0)) * 1.6 + pow(sun, 36.0) * 0.07 * (1.0 - 0.7 * caustic));

    // The night sky on the water. Stars: small round points scattered over the sea, coming and going slowly and
    // never twice in the same place. (They do not ride the waves: a star that hops about reads as a flicker.)
    if (waterStars > 0.02) {
      vec2 sky = floor(pix * WATER_GRID);
      float point = 1.0 - smoothstep(0.08, 0.3, length(pix * WATER_GRID - sky - 0.5));
      // Every cell of the sea keeps its own slow clock: about two to three and a half seconds a turn, each starting at its
      // own moment. On each turn of its clock the dice are thrown again for whether a star shows there, so
      // a star fades up out of nothing, fades away to nothing, and the next one comes up somewhere else.
      float own = waterHash(sky * 2.17 + 11.3);
      float turn = waterTime / (1.8 + own * 1.8) + own * 17.0;
      float star = waterHash(sky * 1.31 + 3.7 + floor(turn) * 0.618);
      if (star > 0.992) {
        // Nothing at either end of the turn, brightest in the middle, eased both ways.
        float swell = sin(fract(turn) * 3.14159);
        float twinkle = swell * swell;
        waterShine += vec3(0.75, 0.85, 1.0) * twinkle * point * waterStars * (1.0 - foam) * 0.9;
      }
    }
    // The moon: a broken disc of light lying on the sea, and a path of glints running from it toward the eye.
    if (waterMoon.z > 0.01) {
      vec2 from = pix + tilt.xz * 1.6 - waterMoon.xy;
      float disc = 1.0 - waterStep(0.68, length(from));
      vec2 toEye = normalize(cameraPosition.xz - waterMoon.xy);
      float along = dot(from, toEye);
      float across = abs(dot(from, vec2(-toEye.y, toEye.x)));
      float path = waterStep(0.6, along) * (1.0 - waterStep(7.0, along)) * (1.0 - waterStep(0.55 * (1.0 - along / 7.5), across)) * waterStep(0.62, crest);
      waterShine += vec3(0.8, 0.88, 1.0) * waterMoon.z * (disc * 0.75 + path * 0.5) * (1.0 - foam);
    }

    // Lanterns, windows and fires glance off the waves near them.
    #if NUM_POINT_LIGHTS > 0
    vec3 tiltSeen = normalize((viewMatrix * vec4(tilt, 0.0)).xyz);
    vec3 eyeSeen = normalize(vViewPosition);
    for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
      vec3 toLamp = pointLights[i].position + vViewPosition;
      float far = length(toLamp);
      float reach = getDistanceAttenuation(far, pointLights[i].distance, pointLights[i].decay);
      float lamp = max(dot(tiltSeen, normalize(toLamp / far + eyeSeen)), 0.0);
      waterShine += pointLights[i].color * reach * (pow(lamp, 90.0) * 2.2 + pow(lamp, 14.0) * 0.14 + caustic * 0.9);
    }
    #endif
  }
  #ifdef WATER_TILES
  // Rain on the land: the top of every hex darkens as it gets wet, shallow puddles gather in the low
  // spots, and lanterns and fires glint off both. It dries slowly once the rain stops.
  else if (waterFancy > 0.5 && waterWet > 0.01 && vWaterTop > 0.5) {
    vec2 pix = vWaterPos.xz;
    float low = waterNoise(pix * 0.8 + 3.3) * 0.65 + waterNoise(pix * 2.1 + 1.7) * 0.35;
    // The puddles start small in the lowest spots and spread as the ground wets, and the water in them
    // comes up gradually too, so nothing appears all at once when the rain starts.
    float brim = 0.86 - 0.34 * smoothstep(0.1, 1.0, waterWet);
    float puddle = waterStep(brim, low) * smoothstep(0.08, 0.75, waterWet);
    diffuseColor.rgb *= mix(1.0, 0.72, waterWet);
    // A puddle is a thin film of water: the ground shows through it, barely darker, with a faint
    // sheen of sky on top, a pale line at its brim, and rings where the drops land.
    diffuseColor.rgb *= 1.0 - 0.1 * puddle;
    // Its surface is never quite still: small ripples cross it, as on the sea but finer, so it catches
    // the sky, the sun and the lamps differently from every angle and from moment to moment.
    vec3 fine = vec3(0.0);
    waterTrain(fine, pix, vec2(0.8, 0.6), 7.0, 1.5, 0.06);
    waterTrain(fine, pix, vec2(-0.5, 0.866), 11.0, 2.2, 0.05);
    waterTrain(fine, pix, vec2(0.2, -0.98), 17.0, 3.0, 0.035);
    vec3 film = normalize(vec3(-fine.x, 1.0, -fine.y));
    vec3 eye = normalize(cameraPosition - vWaterPos);
    // More of the sky shows the lower the eye is to the water, and on the ripples that lean away from it.
    float mirror = clamp(1.6 * pow(1.0 - max(dot(film, eye), 0.0), 2.0), 0.0, 0.7);
    waterShine += waterSky * (0.05 + 0.4 * mirror) * puddle;
    float sun = max(dot(film, normalize(waterSunDir + eye)), 0.0);
    // A soft sheen only. Hard single-pixel glints, as on the sea, read as stray white dots on the ground.
    waterShine += waterGlint * pow(sun, 30.0) * 0.16 * puddle;
    waterShine += waterSky * 0.12 * puddle * (1.0 - waterStep(brim + 0.022, low));
    waterShine += vec3(0.5, 0.55, 0.62) * waterDrops(pix) * puddle * 0.4;
    #if NUM_POINT_LIGHTS > 0
    // The ground is not quite flat, so the glint breaks up; a puddle's glint moves with its ripples.
    vec3 lie = normalize(vec3((waterNoise(pix * 3.1) - 0.5) * 0.3, 1.0, (waterNoise(pix * 3.1 + 9.0) - 0.5) * 0.3));
    vec3 lieSeen = normalize((viewMatrix * vec4(mix(lie, film, puddle), 0.0)).xyz);
    vec3 eyeSeen = normalize(vViewPosition);
    for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
      vec3 toLamp = pointLights[i].position + vViewPosition;
      float far = length(toLamp);
      float reach = getDistanceAttenuation(far, pointLights[i].distance, pointLights[i].decay);
      float lamp = max(dot(lieSeen, normalize(toLamp / far + eyeSeen)), 0.0);
      waterShine += pointLights[i].color * reach * waterWet * (pow(lamp, 70.0) * (0.5 + 1.4 * puddle) + pow(lamp, 12.0) * 0.06);
    }
    #endif
  }
  #endif
}`;

/**
 * Teaches something drawn on the water (foam at a bow, a wake) to ride the open sea's swell with it: lifted and
 * dropped as the sea's surface is where each of its points lies. `sea` is the water it rides on (its sea's state
 * is read from there, so the two always agree). Its own "up" must be the world's.
 */
export function addSeaLift(material: THREE.Material, sea: THREE.Material) {
  const own = sea.userData.openSea as { open: { value: number }; sea: { value: THREE.Vector4 }; run: { value: THREE.Vector4 } } | undefined;
  const fine = sea.userData.fine as { value: number } | undefined;
  if (!own || !fine) return;
  const before = material.onBeforeCompile.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    Object.assign(shader.uniforms, { waterFancy: UNIFORMS.waterFancy, waterSmooth: UNIFORMS.waterSmooth, waterOpen: own.open, waterSea: own.sea, waterRun: own.run, waterFine: fine });
    shader.vertexShader = shader.vertexShader.replace("void main() {", `${SEA_LIFT_HEAD}\nvoid main() {`).replace("#include <begin_vertex>", `#include <begin_vertex>\n${SEA_LIFT_BODY}`);
  };
  material.customProgramCacheKey = () => `sea-lifted-${material.type}`;
  material.needsUpdate = true;
}

/**
 * Teaches a material the fancy water. `tiles` is for the ground's hexes, which carry `waterAttribute` as `aWater`
 * and are only partly water; without it the whole surface is open sea.
 */
export function addFancyWater(material: THREE.MeshLambertMaterial, tiles = false) {
  if (tiles) material.defines = { ...material.defines, WATER_TILES: "" };
  const wet = { value: 0 };
  const fine = { value: 1 };
  const openSea = { open: { value: 0 }, sea: { value: new THREE.Vector4() }, run: { value: new THREE.Vector4(1, 0, 0, 0) } };
  material.userData.wet = wet;
  material.userData.fine = fine;
  material.userData.openSea = openSea;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, UNIFORMS, { waterWet: wet, waterFine: fine, waterOpen: openSea.open, waterSea: openSea.sea, waterRun: openSea.run });
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", VERT_HEAD)
      .replace("#include <begin_vertex>", VERT_BEGIN)
      .replace("#include <project_vertex>", VERT_BODY);
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", FRAG_HEAD)
      .replace("#include <color_fragment>", FRAG_BODY)
      .replace("#include <opaque_fragment>", "outgoingLight += waterShine;\n#include <opaque_fragment>");
  };
  // Every water material shares one program for each kind.
  material.customProgramCacheKey = () => (tiles ? "fancy-water-tiles" : "fancy-water-sea");
}
