// The materials a figure is drawn with: the body's soft shading, the ink, the layering of what is worn, and the dither that fades it.

import * as THREE from "three";
import { seed, setSeed } from "./state";

/**
 * Tattoo ink: lit and shaded like the body (with the same floor of light and form shading), see-through by each
 * vertex colour's alpha, never hiding what is behind it from the depth test, and pulled a hair toward the eye over the skin.
 */
export function inkMaterial(): THREE.MeshLambertMaterial {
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
export function roundNormals(g: THREE.BufferGeometry) {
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
export function bodyMaterial(): THREE.MeshLambertMaterial {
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
export const MUD = new THREE.Color("#5a4630");
export const MUD_HEIGHT = 6.5;
export function rand(): number {
  setSeed((seed * 1664525 + 1013904223) >>> 0);
  return seed / 4294967296;
}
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
/**
 * Lets a figure fade away: a share of its pixels, in a fine fixed pattern, are simply not drawn, more of them
 * the further it has faded. It stays solid where it is drawn, so its parts still hide each other properly
 * (which see-through materials would not), and the pattern suits the pixels. `fade.value` is how much of it
 * is left, 1 to 0. Keeps any shader changes the material already has.
 */
export function fadeable<M extends THREE.Material>(material: M, fade: { value: number }, key: string): M {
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
