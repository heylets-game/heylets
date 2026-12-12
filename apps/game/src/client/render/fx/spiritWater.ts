// The look of a spirit made of seawater, for any ghostly sea creature (a siren, a drowned sailor's wraith): a
// translucent teal body whose edges glow foam-white, with a slow flow of ripples running through it, most solid up
// at `solid` height and fading away below `fadeY`. Works on lofts (fx/loft.ts) or any mesh with normals.
import * as THREE from "three";

export interface SpiritWaterOptions {
  /** Shade of the body's middle, and of its glowing edge. */
  core?: string;
  rim?: string;
  /** Local height at and above which it is fully solid, and at and below which it has faded to a ghost. */
  solid?: number;
  fadeY?: number;
  /** 0 to 1: how much of the body shows at all (to fade a whole spirit in and out). */
  opacity?: number;
  /** How strong the base body is against the rim (higher is more solid). */
  body?: number;
}

export function spiritWaterMaterial(o: SpiritWaterOptions = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uT: { value: 0 },
      uOpacity: { value: o.opacity ?? 1 },
      uBody: { value: o.body ?? 0.42 },
      uSolid: { value: o.solid ?? 0.6 },
      uFadeY: { value: o.fadeY ?? -1.5 },
      uCore: { value: new THREE.Color(o.core ?? "#5cc3d6") },
      uRim: { value: new THREE.Color(o.rim ?? "#eaffff") },
    },
    vertexShader: `varying vec3 vN; varying vec3 vP;
      void main(){ vN = normalize(normalMatrix * normal); vP = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 vN; varying vec3 vP;
      uniform float uT; uniform float uOpacity; uniform float uBody; uniform float uSolid; uniform float uFadeY;
      uniform vec3 uCore; uniform vec3 uRim;
      void main(){
        // 1 - z*z, not 1 - |z|: abs() has a sharp crease wherever an interpolated normal turns edge-on (z = 0),
        // and on a thin lock's facets that crease drew a hard bright line down its length.
        float nz = normalize(vN).z;
        float fres = pow(max(1.0 - nz * nz, 0.0), 1.1);
        float g = smoothstep(uFadeY, uSolid, vP.y);
        float flow = 0.5 + 0.5 * sin(vP.y * 15.0 + vP.x * 6.0 - uT * 2.6);
        vec3 c = mix(uCore, uRim, clamp(fres * 1.15 + flow * 0.2, 0.0, 1.0));
        float a = (uBody + 0.5 * fres + 0.1 * flow) * (0.28 + 0.72 * g) * uOpacity;
        gl_FragColor = vec4(c, a); }`,
  });
}

/** Advance a spirit-water material's flow and set how much of it shows. */
export function flowSpirit(m: THREE.ShaderMaterial, t: number, opacity: number): void {
  m.uniforms.uT!.value = t;
  m.uniforms.uOpacity!.value = opacity;
}

export interface SolidSpiritOptions {
  /** Shade of the body in shadow, in light, and of its sheen at the edges. */
  shade?: string;
  core?: string;
  rim?: string;
}

/**
 * An opaque cousin of the spirit-water look, for parts that must not show through themselves (hair, say): the same
 * teal with soft shading and a pale sheen at the edges, drawn solid with depth written, so overlapping pieces never
 * band. It fades in and out by dithering (`opacity` below 1 drops a screen-door pattern of pixels, with no
 * transparency), so it is still solid at every moment. Uses the same `uT` and `uOpacity` as `flowSpirit` sets.
 */
export function solidSpiritMaterial(o: SolidSpiritOptions = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uT: { value: 0 },
      uOpacity: { value: 1 },
      uShade: { value: new THREE.Color(o.shade ?? "#1f7f9f") },
      uCore: { value: new THREE.Color(o.core ?? "#3aa9c9") },
      uRim: { value: new THREE.Color(o.rim ?? "#d2f9ff") },
    },
    vertexShader: `varying vec3 vN;
      void main(){ vN = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 vN;
      uniform float uT; uniform float uOpacity; uniform vec3 uShade; uniform vec3 uCore; uniform vec3 uRim;
      void main(){
        if (uOpacity < 0.999) {
          // 4x4 ordered dither: a pixel stays when its threshold is under the opacity.
          vec2 f = mod(floor(gl_FragCoord.xy), 4.0);
          float b = mod(f.x * 4.0 + f.y * 9.0 + floor(f.y * 0.5) * 3.0, 16.0);
          if ((b + 0.5) / 16.0 > uOpacity) discard;
        }
        vec3 n = normalize(vN);
        if (!gl_FrontFacing) n = -n;
        float lit = clamp(dot(n, normalize(vec3(-0.35, 0.65, 0.7))) * 0.5 + 0.5, 0.0, 1.0);
        float fres = pow(1.0 - clamp(n.z, 0.0, 1.0), 2.2);
        float sheen = pow(clamp(dot(n, normalize(vec3(0.25, 0.8, 0.55))), 0.0, 1.0), 14.0);
        vec3 c = mix(uShade, uCore, smoothstep(0.1, 0.9, lit));
        c = mix(c, uRim, clamp(fres * 0.45 + sheen * 0.35, 0.0, 1.0));
        gl_FragColor = vec4(c, 1.0); }`,
  });
}
