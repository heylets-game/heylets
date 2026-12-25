import { hexDistance, hexNeighbors, type HexGrid, type HexPos } from "@heylets/core";

/** The hex beside `target` nearest to `from` that `open` lets a hero stand on, or null: where to walk to, to have a word with someone. */
export function nearestBeside(target: HexPos, from: HexPos, grid: HexGrid, open: (at: HexPos) => boolean): HexPos | null {
  return hexNeighbors(target, grid).filter(open).sort((a, b) => hexDistance(from, a) - hexDistance(from, b))[0] ?? null;
}
