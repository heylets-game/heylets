// A sea anemone hugging the rim of one hex (Sea Anemone): a fleshy ring round the hex's edge and two rows of tentacles
// rising off it and leaning out, the long outer ones curling over into the hexes round it, so its middle stays open
// and whoever stands there is seen. Every tentacle is a chain of tapering segments with a wave running up it, so the
// whole thing writhes. Both the lasting look (TacticsLayer) and the cast that grows it (moves/sea_anemone) draw this,
// so the one hands over to the other without a change.
import * as THREE from "three";

/** How it is drawn: a row of tentacles round the rim. */
interface Row {
  count: number;
  /** How far out from the hex's middle they rise (a hex's corner is 1, its edge about 0.87). */
  radius: number;
  /** Their length, from shortest to longest. */
  length: [number, number];
  /** How far they lean out from upright where they rise, and how much more each segment curls out. */
  lean: number;
  curl: number;
  /** How thick they are at the root. */
  thick: number;
}

const ROWS: Row[] = [
  // The short inner row, standing up off the ring's inside edge and leaning out.
  { count: 20, radius: 0.62, length: [0.34, 0.46], lean: 0.25, curl: 0.12, thick: 0.045 },
  // The long outer row, curling out over the edge into the hexes round it.
  { count: 26, radius: 0.74, length: [0.44, 0.56], lean: 0.5, curl: 0.2, thick: 0.05 },
];
/** Segments to a tentacle, and how much thinner each is than the one below it. */
const SEGMENTS = 6;
const TAPER = 0.8;
/** The ring the tentacles rise from. */
const RING = { radius: 0.7, tube: 0.1, squash: 0.55 };

const UP = new THREE.Vector3(0, 1, 0);
const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const AT = new THREE.Vector3();
const DIR = new THREE.Vector3();
const SIZE = new THREE.Vector3();

interface Tentacle {
  angle: number;
  radius: number;
  segment: number;
  lean: number;
  curl: number;
  thick: number;
  phase: number;
  speed: number;
}

export interface AnemoneOptions {
  /** Its colour; the ring is a shade darker and the tentacles pale toward their tips. */
  color: THREE.ColorRepresentation;
  /** Drawn see-through (for a cast that fades into the lasting one). */
  transparent?: boolean;
}

export class Anemone {
  /** Centred on the hex's middle at ground height: place it there. */
  readonly group = new THREE.Group();
  readonly material: THREE.MeshLambertMaterial;
  private ring: THREE.Mesh;
  private tentacles: THREE.InstancedMesh;
  private list: Tentacle[] = [];
  private seed = Math.random() * 100;

  constructor(opts: AnemoneOptions) {
    const base = new THREE.Color(opts.color);
    this.material = new THREE.MeshLambertMaterial({ transparent: opts.transparent ?? false });
    const flesh = new THREE.MeshLambertMaterial({ color: base.clone().offsetHSL(0, 0.02, -0.14), transparent: opts.transparent ?? false });
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(RING.radius, RING.tube, 8, 36), flesh);
    this.ring.rotation.x = Math.PI / 2;
    this.ring.scale.set(1, 1, RING.squash);
    this.ring.position.y = RING.tube * RING.squash * 0.6;
    this.group.add(this.ring);

    for (const row of ROWS) {
      for (let k = 0; k < row.count; k++) {
        const length = row.length[0] + Math.random() * (row.length[1] - row.length[0]);
        this.list.push({
          angle: ((k + (row === ROWS[0] ? 0.5 : 0) + (Math.random() - 0.5) * 0.4) / row.count) * Math.PI * 2,
          radius: row.radius + (Math.random() - 0.5) * 0.04,
          // The segments of a tentacle get shorter as they thin, summing to its length.
          segment: (length * (1 - TAPER)) / (1 - TAPER ** SEGMENTS),
          lean: row.lean * (0.8 + Math.random() * 0.4),
          curl: row.curl * (0.8 + Math.random() * 0.4),
          thick: row.thick * (0.85 + Math.random() * 0.3),
          phase: Math.random() * Math.PI * 2,
          speed: 1.6 + Math.random() * 0.9,
        });
      }
    }
    // A segment: a short tube tapering to TAPER of its width, standing on its foot.
    const geometry = new THREE.CylinderGeometry(TAPER, 1, 1, 6, 1);
    geometry.translate(0, 0.5, 0);
    this.tentacles = new THREE.InstancedMesh(geometry, this.material, this.list.length * SEGMENTS);
    this.tentacles.frustumCulled = false;
    const tint = new THREE.Color();
    const pale = base.clone().lerp(new THREE.Color("#fff0f6"), 0.75);
    let i = 0;
    for (const t of this.list) {
      const shade = (Math.random() - 0.5) * 0.08;
      for (let s = 0; s < SEGMENTS; s++) {
        // Deep at the root, pale at the tip.
        const k = (s / (SEGMENTS - 1)) ** 1.6;
        this.tentacles.setColorAt(i++, tint.copy(base).offsetHSL(0, 0, shade).lerp(pale, k));
      }
    }
    this.group.add(this.tentacles);
    this.update(0);
  }

  /**
   * Pose it at `clock` (seconds): each tentacle bends with a wave running up it and sways side to side. `grow` (0 to 1)
   * is how far it has come up: from short and upright at 0 to full and leaning out at 1.
   */
  update(clock: number, grow = 1) {
    const time = clock + this.seed;
    const out = 0.35 + 0.65 * grow;
    let i = 0;
    for (const t of this.list) {
      const ox = Math.cos(t.angle);
      const oz = Math.sin(t.angle);
      AT.set(ox * t.radius, RING.tube * RING.squash * 0.8, oz * t.radius);
      let bend = t.lean * out;
      let twist = 0;
      let width = t.thick * (0.5 + 0.5 * grow);
      const length = t.segment * (0.15 + 0.85 * grow);
      for (let s = 0; s < SEGMENTS; s++) {
        // A wave runs up the tentacle, swinging harder toward the tip, out and back and side to side.
        const k = (s + 1) / SEGMENTS;
        bend += t.curl * out + Math.sin(time * t.speed + t.phase - s * 0.9) * 0.22 * k;
        twist += Math.sin(time * t.speed * 0.7 + t.phase * 1.3 - s * 0.7) * 0.2 * k;
        // Out along the bend, turned aside by the twist; never curling back in over the middle.
        const lean = Math.min(bend, 2.1);
        const side = Math.sin(lean);
        DIR.set((ox * Math.cos(twist) - oz * Math.sin(twist)) * side, Math.cos(lean), (oz * Math.cos(twist) + ox * Math.sin(twist)) * side);
        Q.setFromUnitVectors(UP, DIR);
        // A touch longer than it steps, so the joints do not open up as it bends.
        SIZE.set(width, length * 1.12, width);
        M.compose(AT, Q, SIZE);
        this.tentacles.setMatrixAt(i++, M);
        AT.addScaledVector(DIR, length);
        // A tip that droops over stays just off the ground.
        AT.y = Math.max(AT.y, 0.03);
        width *= TAPER;
      }
    }
    this.tentacles.instanceMatrix.needsUpdate = true;
    // The ring swells and settles, slowly, as if breathing.
    const breath = 1 + Math.sin(time * 0.9) * 0.03;
    this.ring.scale.set(breath * (0.6 + 0.4 * grow), breath * (0.6 + 0.4 * grow), RING.squash * grow);
  }

  /** Fade it (for a transparent one). */
  setOpacity(opacity: number) {
    this.material.opacity = opacity;
    (this.ring.material as THREE.Material).opacity = opacity;
  }

  dispose() {
    this.tentacles.geometry.dispose();
    this.tentacles.dispose();
    this.ring.geometry.dispose();
    this.material.dispose();
    (this.ring.material as THREE.Material).dispose();
  }
}
