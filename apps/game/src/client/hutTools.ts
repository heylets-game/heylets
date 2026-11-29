// The hut's pixel glyphs (drawn by PixelIcon) and the shape of one of its
// controls: the buttons for a piece being carried, in the strip under the top
// bar (HutView), and the top bar's own tabs. The door is the one every place's top bar shares (ui/menuIcons.ts).

import { DOOR } from "./ui/menuIcons";

export const ICON = {
  move: ["...#....", "..###...", ".#.#.#..", "#######.", ".#.#.#..", "..###...", "...#....", "........"],
  left: ["..#.....", ".##.....", "#######.", ".##....#", "..#....#", ".......#", "..#####.", "........"],
  right: [".....#..", ".....##.", ".#######", "#....##.", "#....#..", "#.......", ".#####..", "........"],
  fineLeft: ["........", "....#...", "...##...", "..###...", "...##...", "....#...", "........", "........"],
  fineRight: ["........", "...#....", "...##...", "...###..", "...##...", "...#....", "........", "........"],
  open: ["........", ".######.", "#......#", "########", "#..##..#", "#......#", "########", "........"],
  rest: ["....###.", "......#.", ".....#..", "....###.", "........", "#.......", "#######.", "#.....#."],
  snap: ["#.#.#.#.", "........", "#.###.#.", "..#.#...", "#.###.#.", "........", "#.#.#.#.", "........"],
  /** Edit mode: decorating the room. */
  hammer: ["#######.", "########", "#######.", "...##...", "...##...", "...##...", "...##...", "...##..."],
  away: ["...##...", "...##...", ".######.", "..####..", "...##...", "#......#", "#......#", "########"],
  /** Hang a fish on a mount. */
  fish: ["........", "......#.", "..####.#", ".#.####.", "#######.", ".######.", "..####.#", "......#."],
  /** The top bar's tabs (ui/TopBar.tsx): the hut itself, the anvil to craft at, a paint roller for walls and floor, the hanging lamp, the door, done. */
  house: ["...##...", "..####..", ".######.", "########", ".#....#.", ".#.##.#.", ".#.##.#.", ".######."],
  anvil: ["........", "########", ".#######", "..#####.", "...###..", "...###..", "..#####.", ".#######"],
  roller: ["######..", "######.#", "######.#", ".......#", "...####.", "...#....", "...#....", "...#...."],
  lamp: ["...##...", "...##...", "..####..", ".#....#.", ".#.##.#.", ".#.##.#.", "..####..", "...##..."],
  door: DOOR,
  check: ["........", ".......#", "......##", "#....##.", "##..##..", ".####...", "..##....", "........"],
  /** Let go of the selected piece. */
  close: ["##....##", "###..###", ".######.", "..####..", "..####..", ".######.", "###..###", "##....##"],
};

export interface ToolAction {
  key: string;
  icon: keyof typeof ICON;
  /** Shown as the tooltip, and read out by screen readers. */
  title: string;
  /** A word or two beside the icon, where there is room for it (the selected piece's bar). Left out: the icon alone. */
  label?: string;
  run(): void;
  active?: boolean;
}
