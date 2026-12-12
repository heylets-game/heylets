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
