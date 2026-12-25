// The hexes the world is drawn on: how high each stands, the shape of its column, and the few sums every part of the
// renderer does with them.
import * as THREE from "three";
import { type Tile, BASE_HEIGHT, ENEMIES, SUMMONS } from "@heylets/world";
import type { HexPos } from "@heylets/core";
import { hexTop, TILE_RADIUS, TILE_FILLET } from "../ambience";

export const tileTop = (t: Tile | undefined) => (!t ? 0.2 : t.biome === "water" ? 0.14 : 0.35 + t.h * 1.1);
/** A room's floor, which wall pieces' heights are measured from. */
export const FLOOR_TOP = tileTop({ q: 0, r: 0, biome: "floor", h: BASE_HEIGHT.floor });
export const key = (p: HexPos) => `${p.q},${p.r}`;

/** To the nearest thousandth, so offsets sent to the server stay short. */
export const round = (n: number) => Math.round(n * 1000) / 1000;
/** Nothing of the ground is drawn below this: y = 0. */
export const GROUND_FLOOR = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
/** A hex of ground reaches this far down from its top: further than the tallest rock stands, so its foot is always under the sea. */
export const TILE_DEPTH = 3;
/**
 * One hex of ground: a column with its top at y = 0, the rim of the top rounded over into the wall (see hexTop).
 * A point toward +z, like the cylinder it replaces. Its height is never scaled (an instance is placed with its
 * top where it belongs), so the rounding is the same on a low hex as on a high one.
 */
export function hexColumn(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const vertex = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
    positions.push(x, y, z);
    normals.push(nx, ny, nz);
  };
  hexTop(vertex);
  for (let i = 0; i < 6; i++) {
    const [ax, az] = [Math.sin((i * Math.PI) / 3) * TILE_RADIUS, Math.cos((i * Math.PI) / 3) * TILE_RADIUS];
    const [bx, bz] = [Math.sin(((i + 1) * Math.PI) / 3) * TILE_RADIUS, Math.cos(((i + 1) * Math.PI) / 3) * TILE_RADIUS];
    const [ox, oz] = [Math.sin(((i + 0.5) * Math.PI) / 3), Math.cos(((i + 0.5) * Math.PI) / 3)];
    for (const [x, y, z] of [[ax, -TILE_FILLET, az], [ax, -TILE_DEPTH, az], [bx, -TILE_DEPTH, bz], [ax, -TILE_FILLET, az], [bx, -TILE_DEPTH, bz], [bx, -TILE_FILLET, bz]]) vertex(x, y, z, ox, 0, oz);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  return geo;
}

/** Small deterministic hash for per-tile variation. */
export const noise = (q: number, r: number, salt: number) => {
  const n = Math.sin(q * 127.1 + r * 311.7 + salt * 74.7) * 43758.5453;
  return n - Math.floor(n);
};

/** How many hexes an enemy of this kind stands on (ENEMIES `size`): it is drawn in the middle of them all. */
export const hexesOf = (kind: string): number => ENEMIES[kind.split("|")[0]]?.size ?? SUMMONS[kind]?.size ?? 1;
