// The dark line round a building, as the people are inked, so a hero and the house behind them are drawn alike.
import * as THREE from "three";
import { FRAME, OUTLINE, inflate } from "../figures";
import { inkLine } from "../fancy";

/**
 * How thick a building's outline is, in world units: a hero's (a 0.12 edge on their 22-unit frame, drawn 1.5
 * tall), made heavier so a building's big plain walls and roofs read as inked from across the plaza.
 */
const BUILDING_EDGE = (0.12 / FRAME) * 1.5 * 1.8;
const INK = inkLine(new THREE.MeshBasicMaterial({ color: OUTLINE, side: THREE.BackSide }));
/** Shapes that are only a face, with no inside: an outline shell round them would show as a dark sheet behind. */
const FLAT_SHAPES = new Set(["PlaneGeometry", "ShapeGeometry", "CircleGeometry", "RingGeometry"]);
/**
 * Ink a building, as the people are inked (figures.ts): round every solid, lit piece of it, a dark shell a
 * little larger than the piece, drawn from the inside only, so it shows as a line round its edges. `scale` is
 * how much the building is drawn larger than its model, so the line is the same width on a hut as on the pub.
 */
export function inkBuilding(g: THREE.Group, scale: number) {
  g.updateMatrixWorld(true);
  const toModel = new THREE.Matrix4().copy(g.matrixWorld).invert();
  const local = new THREE.Matrix4();
  const size = new THREE.Vector3();
  const pieces: THREE.Mesh[] = [];
  g.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o.userData.glow || o.userData.ink) return;
    const m = o.material as THREE.Material;
    if (!(m instanceof THREE.MeshLambertMaterial) || m.transparent || FLAT_SHAPES.has(o.geometry.type)) return;
    pieces.push(o);
  });
  for (const piece of pieces) {
    // How much larger than its own geometry the piece is drawn, inside the model.
    local.multiplyMatrices(toModel, piece.matrixWorld).decompose(new THREE.Vector3(), new THREE.Quaternion(), size);
    const k = (size.x + size.y + size.z) / 3;
    const geo = piece.geometry.index ? piece.geometry.toNonIndexed() : piece.geometry;
    const shell = new THREE.Mesh(inflate(geo, BUILDING_EDGE / (scale * k)), INK);
    if (geo !== piece.geometry) geo.dispose();
    shell.userData.ink = true;
    piece.add(shell);
  }
}
