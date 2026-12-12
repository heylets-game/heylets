// Deflecting (Warden's Deflect): three faint angled steel-blue facets orbit slowly round the body, with a glint now
// and then. Not the ricochet itself: a look is not given events, so a blow glancing off is not drawn.
import * as THREE from "three";
import { defineLookSounds } from "../../audio/moveSounds";
import { defineLook } from "./types";

const STEEL = "#93c5fd";
const FACETS = 4;

export const look = defineLook({
  attach(ctx) {
    const h = ctx.height();
    const s = new THREE.Shape();
    s.moveTo(0, 0.5); s.lineTo(0.32, 0.18); s.lineTo(0.22, -0.2); s.lineTo(0, -0.5); s.lineTo(-0.22, -0.2); s.lineTo(-0.32, 0.18);
    s.closePath();
    const geo = new THREE.ShapeGeometry(s);
    const edges = new THREE.EdgesGeometry(geo);
    const fill = new THREE.MeshBasicMaterial({ color: STEEL, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    const rim = new THREE.LineBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending });
    const root = new THREE.Group();
    for (let i = 0; i < FACETS; i++) {
      const pivot = new THREE.Group();
      for (const o of [new THREE.Mesh(geo, fill), new THREE.LineSegments(edges, rim)]) {
        o.position.set(0, 0, 0.5);
        o.scale.set(h * 0.38, h * 0.38, 1);
        o.rotation.x = -0.2;
        pivot.add(o);
      }
      pivot.rotation.y = (i / FACETS) * Math.PI * 2;
      pivot.position.y = h * (0.4 + 0.1 * (i % 2));
      root.add(pivot);
    }
    ctx.group.add(root);

    const glints = ctx.emit({ shape: { kind: "body", feet: ctx.feet() ?? ctx.group.position, height: h, radius: 0.5, shell: true }, texture: "sparkle", rate: 1.2, speed: 0, lifetime: [0.35, 0.7], size: [0, 0.14, 0], color: ["#ffffff", STEEL], opacity: [0, 1, 0] });

    ctx.every((dt, age) => {
      root.rotation.y += dt * 0.9;
      rim.opacity = 0.25 + 0.15 * Math.sin(age * 2.1);
    });
    return {
      stop: () => {
        glints.stop();
        ctx.group.remove(root);
        geo.dispose();
        edges.dispose();
        fill.dispose();
        rim.dispose();
      },
    };
  },
});

export const sounds = defineLookSounds({
  gain: {
    length: 0.5,
    render: (k) => {
      k.tone(0, { type: "sine", freq: 1200, freqTo: 1800, attack: 0.04, decay: 0.3, gain: 0.05 });
      k.noise(0, { filter: "highpass", freq: 6000, decay: 0.12, gain: 0.05 });
    },
  },
});
