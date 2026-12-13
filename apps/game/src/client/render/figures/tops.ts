// Every upper-body garment a hero can wear, and its arms.

import { bands, mailCourses } from "./armor";
import { spot, strut } from "./beastKit";
import { lowChest, onChest } from "./chest";
import { Pt, Ring } from "./geometry";
import { faceAt, facet, grown, ringAt } from "./head";
import { APRON, BARNACLE_IRON, BRIGANDINE, DIVE_BRASS, DOUBLET, FROCK, GEAR, GHOST, GHOST_SHADE, GHOST_SHIRT, HALF_PI, JERKIN, JERSEY, JERSEY_BLUE, KEEPER_NAVY, KELP, KELP_DARK, LACE, PAD, SCORCH, SHELL, SHIRT, STAR_ROBE, STOKER_SHIRT, STORM_SLATE, VERDIGRIS, tone } from "./palette";
import { Part } from "./part";
import { SLEEVE, around, lowSleeve, placket } from "./torso";
import { cord, glowStroke, onRing } from "./trim";

export const TOP_CLOTH: Record<string, string> = {
  jersey: JERSEY,
  jerkin: SHIRT,
  gambeson: PAD,
  stoker_apron: STOKER_SHIRT,
  barnacle_mail: BARNACLE_IRON,
  ghostsail: GHOST,
  brigandine: BRIGANDINE,
  keepers_coat: KEEPER_NAVY,
  kelp_robe: KELP,
  star_robe: STAR_ROBE,
  storm_mantle: STORM_SLATE,
  frock_coat: FROCK,
  doublet: DOUBLET,
};
/**
 * A top whose skirts hang below the knee from the hips (see the skirts in buildFigure), by its ref: the skirts' front
 * edge ("trim" for the rarity's colour), how far round from the front they open (radians; a robe barely does), a
 * flap pocket at each hip, and a short cape over the shoulders (lowCape).
 */
interface LongTop {
  edge: string;
  open?: number;
  pocket?: boolean;
  cape?: boolean;
}
export const LONG_TOPS: Record<string, LongTop> = {
  greatcoat: { edge: "trim", pocket: true, cape: true },
  ghostsail: { edge: GHOST_SHADE },
  keepers_coat: { edge: "trim", pocket: true },
  kelp_robe: { edge: KELP_DARK, open: 0.14 },
  star_robe: { edge: GEAR.gold, open: 0.14 },
  storm_mantle: { edge: "trim", open: 0.2, cape: true },
  frock_coat: { edge: GEAR.gold },
};
/**
 * A barnacle on a surface at `at` facing `yaw` (radians about y, 0 straight ahead): a little cone of shell standing
 * out of it, open at its top, dark inside.
 */
function barnacle(part: Part, at: Pt, yaw: number, r: number) {
  const n: Pt = [Math.sin(yaw), 0, Math.cos(yaw)];
  part.cyl(SHELL, r * 0.45, r, r * 1.1, ...at, 8, [HALF_PI, 0, -yaw]);
  part.ball(tone(SHELL, -0.5), r * 0.36, at[0] + n[0] * r * 0.5, at[1], at[2] + n[2] * r * 0.5, 0);
}
/**
 * A top worn on the body, low-poly, by its ref (see TOP_CLOTH). Returns how far forward its front is (for an amulet
 * over it, on the box figure), or null for a ref it does not draw.
 */
export function lowTop(torso: Part, ref: string, skin: string, sh: number, trim: string): number | null {
  const front = (rings: readonly Ring[], by: number) => ringAt(rings, 4.2).rz + ringAt(rings, 4.2).dz + by;
  switch (ref) {
    case "jersey": {
      // Striped Jersey: a sailor's jersey of white banded round in blue from the hips to the shoulders, a ribbed
      // hem, a boat neck of blue, and a patch of the trim on the left breast with an anchor on it.
      const rings = lowChest(torso, skin, JERSEY, sh);
      bands(torso, JERSEY_BLUE, rings, 5.0, -0.4, 0.06, 0.75, 8, 0.18);
      torso.loft(tone(JERSEY, -0.08), [around(rings, -0.7, 0.07), around(rings, -0.25, 0.07)]);
      torso.loft(JERSEY_BLUE, [around(rings, 5.75, 0.07), around(rings, 6.15, 0.05)]);
      const p = onChest(rings, 1.45, 3.85, 0.12);
      spot(torso, trim, 0.52, 0.58, 0.16, ...p.at, [0, p.yaw, 0]);
      const on = (dx: number, dy: number): Pt => [p.at[0] + Math.cos(p.yaw) * dx + Math.sin(p.yaw) * 0.1, p.at[1] + dy, p.at[2] - Math.sin(p.yaw) * dx + Math.cos(p.yaw) * 0.1];
      strut(torso, JERSEY, on(0, 0.35), on(0, -0.32), 0.06);
      strut(torso, JERSEY, on(-0.22, 0.18), on(0.22, 0.18), 0.05);
      cord(torso, JERSEY, [on(-0.3, -0.12), on(-0.16, -0.32), on(0, -0.36), on(0.16, -0.32), on(0.3, -0.12)], 0.05);
      return front(rings, 0.1);
    }
    case "jerkin": {
      // Leather Jerkin: brown leather with no sleeves over a pale shirt, from the hips to the shoulders, open up the
      // front and laced across, with brass eyelets; a dark belt buckled in the trim.
      const rings = lowChest(torso, skin, SHIRT, sh);
      const jerkin = [-0.75, 0.4, 1.6, 3.6, 4.6, 5.3, 5.75].map((y) => around(rings, y, 0.12));
      torso.loft(JERKIN, jerkin);
      torso.loft(tone(JERKIN, -0.12), [around(jerkin, -0.8, 0.03), around(jerkin, -0.55, 0.03)]);
      placket(torso, tone(JERKIN, -0.38), jerkin, 0.3, 1.05, 5.55, 0.04);
      const z = (y: number) => faceAt(jerkin, y) + 0.08;
      for (let i = 0; i < 5; i++) {
        const y = 1.35 + i * 0.85;
        strut(torso, LACE, [-0.45, y, z(y)], [0.45, y + 0.42, z(y + 0.42)], 0.07);
        strut(torso, LACE, [0.45, y, z(y)], [-0.45, y + 0.42, z(y + 0.42)], 0.07);
        for (const x of [-0.48, 0.48]) for (const dy of [0, 0.42]) torso.ball(GEAR.gold, 0.09, x, y + dy, z(y + dy), 0);
      }
      torso.loft(GEAR.dark, [around(jerkin, 0.6, 0.06), around(jerkin, 1.05, 0.06)]);
      torso.box(trim, 0.9, 0.7, 0.3, 0, 0.82, faceAt(jerkin, 0.82) + 0.12);
      return front(jerkin, 0.12);
    }
    case "gambeson": {
      // Quilted Gambeson: a padded coat of pale tan, thick over the chest and down over the hips, quilted in a
      // grid of stitched lines, with a padded collar and toggles of the trim down the front.
      const rings = lowChest(torso, skin, PAD, sh);
      const hip = ringAt(rings, -0.6);
      const quilt: Ring[] = [[-1.5, hip.rx + 0.42, hip.rz + 0.38, hip.dz], ...[-0.6, 0.4, 1.6, 3.6, 4.6, 5.3, 5.75].map((y) => around(rings, y, 0.2))];
      torso.loft(PAD, quilt);
      const stitch = tone(PAD, -0.2);
      bands(torso, stitch, quilt, 5.2, -1.3, 0.015, 0.62, 8, 0.035);
      for (let k = 0; k < 8; k++) cord(torso, stitch, [-1.4, -0.6, 0.4, 1.6, 3.6, 4.6, 5.3].map((y): Pt => {
        const f = facet(quilt, 8, y, k, 0.015);
        return [f.x, y, f.z];
      }), 0.035);
      torso.loft(tone(PAD, -0.06), [[5.95, 2.2, 1.85, -0.05], [6.75, 1.75, 1.55, 0]]);
      torso.loft(tone(PAD, -0.16), [around(quilt, -1.55, 0.03), around(quilt, -1.3, 0.03)]);
      for (const y of [1.1, 2.3, 3.5, 4.7]) {
        torso.box(trim, 0.75, 0.24, 0.24, 0, y, faceAt(quilt, y) + 0.1);
        torso.ball(tone(PAD, -0.25), 0.1, -0.5, y, faceAt(quilt, y) + 0.05, 0);
      }
      return front(quilt, 0.1);
    }
    case "stoker_apron": {
      // Stoker's Apron: a heavy leather apron over a dark shirt, its bib up the chest on straps over the shoulders,
      // riveted in brass at its corners and buckled in the trim, a pocket on it, and scorched black here and there
      // (its skirt hangs from the hips: see lowApronSkirt).
      const rings = lowChest(torso, skin, STOKER_SHIRT, sh, GEAR.dark);
      const bib: Pt[] = [];
      for (const [y, w] of [[0.9, 1.9], [2.4, 1.8], [3.9, 1.6], [5.1, 1.4]] as const) {
        for (const x of [-w, -w / 2, 0, w / 2, w]) bib.push(onChest(rings, x, y, 0.14).at, onChest(rings, x, y, -0.25).at);
      }
      torso.shape(APRON, bib);
      cord(torso, tone(APRON, -0.12), [-1.4, -0.7, 0, 0.7, 1.4].map((x) => onChest(rings, x, 5.1, 0.12).at), 0.1);
      for (const s of [-1, 1]) {
        const back = (y: number, x: number): Pt => {
          const r = ringAt(rings, y);
          return [s * x, y, r.dz - r.rz * Math.sqrt(Math.max(0, 1 - (x / r.rx) ** 2)) - 0.14];
        };
        cord(torso, tone(APRON, -0.1), [onChest(rings, s * 1.3, 5.0, 0.16).at, [s * 1.6, 6.62, 0.3], [s * 1.6, 6.5, -1.05], back(5.3, 1.45), back(3.8, 1.3)], 0.16);
        torso.box(trim, 0.5, 0.5, 0.22, ...onChest(rings, s * 1.3, 4.95, 0.32).at, [0, onChest(rings, s * 1.3, 4.95, 0).yaw, 0]);
      }
      for (const [x, y] of [[-1.75, 1.05], [1.75, 1.05], [-1.35, 4.9], [1.35, 4.9]] as const) torso.ball(DIVE_BRASS, 0.14, ...onChest(rings, x, y, 0.22).at, 0);
      const pocket = onChest(rings, 0.85, 1.7, 0.2);
      torso.box(tone(APRON, -0.1), 1.0, 0.85, 0.2, ...pocket.at, [0, pocket.yaw, 0]);
      for (const [x, y, rx, ry, t] of [[-0.7, 2.5, 0.55, 0.38, 0.5], [0.6, 3.6, 0.42, 0.3, -0.4], [-0.2, 4.5, 0.3, 0.22, 0.2]] as const) {
        const p = onChest(rings, x, y, 0.18);
        spot(torso, SCORCH, rx, ry, 0.1, ...p.at, [0, p.yaw, t]);
      }
      return front(rings, 0.2);
    }
    case "barnacle_mail": {
      // Barnacle Mail: a mail shirt of sea-worn iron in courses of rings down to a skirt over the hips, patched green
      // with verdigris and crusted with barnacles, belted in weed-green, and a sea-glass pearl of the trim at its
      // buckle.
      const rings = lowChest(torso, skin, BARNACLE_IRON, sh, "#3d5a4a");
      const hip = ringAt(rings, -0.6);
      const skirt: Ring[] = [around(rings, 0.55, 0.1), [-1.5, hip.rx + 0.35, hip.rz + 0.3, hip.dz]];
      torso.loft(tone(BARNACLE_IRON, -0.06), skirt, 8);
      const course = tone(BARNACLE_IRON, -0.22);
      bands(torso, course, [...skirt].reverse(), 0.2, -1.4, 0.05);
      bands(torso, course, rings, 5.5, 1.8, 0.03);
      torso.loft(course, [[-1.62, hip.rx + 0.4, hip.rz + 0.35, hip.dz], [-1.3, hip.rx + 0.37, hip.rz + 0.32, hip.dz]], 8);
      for (const [x, y, rx, ry, t, k] of [[-1.3, 3.2, 0.9, 0.6, 0.4, 0], [1.0, 4.6, 0.7, 0.5, -0.3, 0.1], [0.5, 2.0, 0.8, 0.45, 0.2, -0.06], [-0.4, 5.3, 0.5, 0.4, 0, 0.12]] as const) {
        const p = onChest(rings, x, y, 0.08);
        spot(torso, tone(VERDIGRIS, k), rx, ry, 0.12, ...p.at, [0, p.yaw, t]);
      }
      for (const [x, y, r] of [[-2.2, 4.85, 0.42], [-1.75, 4.35, 0.32], [-2.55, 4.2, 0.3], [-1.95, 5.3, 0.26], [1.55, 2.25, 0.38], [1.95, 2.7, 0.3], [2.1, 1.95, 0.26], [-0.8, 0.95, 0.3], [0.2, 3.3, 0.24]] as const) {
        const p = onChest(rings, x, y, 0.06);
        barnacle(torso, p.at, p.yaw, r);
      }
      const pearl = onChest(rings, 0, 1.3, 0.24);
      torso.ring(tone(BARNACLE_IRON, 0.2), 0.4, 0.1, ...pearl.at);
      torso.glowBall(trim, 0.34, ...pearl.at);
      return front(rings, 0.25);
    }
    case "brigandine": {
      // Boarding Brigandine: a coat of deep red cloth over mail, riveted all over the front in rows of brass where the
      // plates inside it are fixed, a dark collar, and a dark belt buckled in the trim.
      const rings = lowChest(torso, skin, GEAR.iron, sh);
      const coat = [-0.75, 0.4, 1.6, 3.6, 4.6, 5.3, 5.75].map((y) => around(rings, y, 0.14));
      torso.loft(BRIGANDINE, coat);
      torso.loft(tone(BRIGANDINE, -0.15), [around(coat, -0.8, 0.03), around(coat, -0.55, 0.03)]);
      torso.loft(tone(BRIGANDINE, -0.22), [around(coat, 5.55, 0.02, -0.03), [6.25, 1.9, 1.7, -0.1]], 8);
      for (const y of [-0.1, 1.9, 2.75, 3.6, 4.45, 5.2]) {
        const r = ringAt(coat, y);
        for (const x of [-2.4, -1.6, -0.8, 0, 0.8, 1.6, 2.4]) if (Math.abs(x) < r.rx * 0.82) torso.ball(GEAR.gold, 0.1, ...onChest(coat, x, y, 0.04).at, 0);
      }
      torso.loft(GEAR.dark, [around(coat, 0.6, 0.06), around(coat, 1.05, 0.06)]);
      torso.box(trim, 0.9, 0.7, 0.3, 0, 0.82, faceAt(coat, 0.82) + 0.12);
      return front(coat, 0.14);
    }
    case "keepers_coat": {
      // Lightkeeper's Coat: a long navy coat, double-breasted with two rows of brass buttons, a stand-up collar,
      // piped down its front edge in the trim (the skirts hang to the shins: see LONG_TOPS).
      const rings = lowChest(torso, skin, KEEPER_NAVY, sh, GEAR.dark);
      torso.loft(tone(KEEPER_NAVY, -0.1), [around(rings, 5.55, 0.18, -0.05), [6.55, 1.95, 1.75, -0.3]], 8);
      placket(torso, tone(KEEPER_NAVY, 0.06), rings, 1.15, 1.9, 5.55, 0.1);
      for (let i = 0; i < 4; i++) {
        const [y0, y1] = [1.9 + (3.65 * i) / 4, 1.9 + (3.65 * (i + 1)) / 4];
        strut(torso, trim, onChest(rings, 1.15, y0, 0.14).at, onChest(rings, 1.15, y1, 0.14).at, 0.09);
      }
      for (const y of [2.5, 3.5, 4.5]) for (const x of [-0.7, 0.7]) torso.ball(GEAR.gold, 0.22, ...onChest(rings, x, y, 0.28).at, 0);
      return ringAt(rings, 4.5).rz * Math.cos(Math.PI / 8) + ringAt(rings, 4.5).dz + 0.1;
    }
    case "kelp_robe": {
      // Kelpweave Robe: a long robe woven of kelp, dark strands hanging down it, a dark cowl collar, and a shell
      // clasp at the collar with a pearl of the trim, glowing.
      const rings = lowChest(torso, skin, KELP, sh, KELP_DARK);
      for (let k = 0; k < 8; k++) {
        if (k === 0) continue;
        const ys = [5.3, 4.6, 3.6, 1.6, 0.4, -0.6].filter((y) => y < 5.3 - (k % 3) * 0.8);
        cord(torso, KELP_DARK, ys.map((y): Pt => {
          const f = facet(rings, 8, y, k, 0.03);
          return [f.x, y, f.z];
        }), 0.07);
      }
      torso.loft(KELP_DARK, [around(rings, 5.55, 0.16, -0.03), [6.45, 2.0, 1.8, -0.15]], 8);
      const clasp = onChest(rings, 0, 5.0, 0.16);
      spot(torso, "#f0dcc8", 0.5, 0.42, 0.18, ...clasp.at, [0, clasp.yaw, 0]);
      torso.glowBall(trim, 0.2, clasp.at[0], clasp.at[1] - 0.05, clasp.at[2] + 0.12);
      return front(rings, 0.12);
    }
    case "star_robe": {
      // Stargazer's Robe: a long indigo robe scattered with little stars that glow, a gold cord round the waist, and a
      // crescent of the trim at the chest, glowing.
      const rings = lowChest(torso, skin, STAR_ROBE, sh);
      for (const [x, y] of [[-1.6, 4.6], [1.9, 3.4], [-0.9, 2.2], [2.2, 1.2], [-2.3, 0.4], [0.6, -0.3], [-0.3, 4.9], [1.2, 5.3]] as const) {
        torso.glowBall("#ffe27a", 0.09, ...onChest(rings, x, y, 0.03).at);
      }
      torso.loft(GEAR.gold, [around(rings, 0.8, 0.07), around(rings, 1.0, 0.07)]);
      for (const dx of [-0.2, 0.2]) strut(torso, GEAR.gold, onChest(rings, dx, 0.9, 0.12).at, onChest(rings, dx * 1.8, -0.4, 0.2).at, 0.06);
      torso.loft(tone(STAR_ROBE, 0.12), [around(rings, 5.6, 0.1, -0.03), [6.3, 1.85, 1.65, -0.1]], 8);
      const moon = onChest(rings, 0, 4.0, 0.12);
      torso.glowBall(trim, 0.34, ...moon.at);
      torso.ball(STAR_ROBE, 0.3, moon.at[0] + 0.18, moon.at[1] + 0.06, moon.at[2] + 0.12, 0);
      return front(rings, 0.15);
    }
    case "storm_mantle": {
      // Stormcaller's Mantle: a long slate robe, a bolt of the trim zigzagging down its front, glowing (the short cape
      // over the shoulders and the skirts: see LONG_TOPS).
      const rings = lowChest(torso, skin, STORM_SLATE, sh, GEAR.dark);
      const zig: Pt[] = [5.2, 4.5, 3.8, 3.1, 2.4, 1.7, 1.0, 0.3, -0.4].map((y, i): Pt => onChest(rings, i % 2 ? 0.35 : -0.35, y, 0.05).at);
      for (let i = 0; i + 1 < zig.length; i++) glowStroke(torso, trim, zig[i], zig[i + 1], 0, 0.11);
      torso.loft(tone(STORM_SLATE, -0.12), [around(rings, 5.55, 0.18, -0.05), [6.55, 1.95, 1.75, -0.3]], 8);
      return front(rings, 0.12);
    }
    case "frock_coat": {
      // Smuggler's Frock Coat: a long wine-red coat, open over a waistcoat of the trim with gold buttons, its lapels
      // edged in gold, and a white jabot at the throat (the skirts: see LONG_TOPS).
      const rings = lowChest(torso, skin, FROCK, sh, GEAR.dark);
      placket(torso, trim, rings, 0.85, 0.6, 5.3, 0.06);
      for (const y of [1.4, 2.3, 3.2, 4.1]) torso.ball(GEAR.gold, 0.12, 0, y, faceAt(rings, y) + 0.14, 0);
      for (const s of [-1, 1]) cord(torso, GEAR.gold, [5.5, 4.2, 2.4, 0.6].map((y, i): Pt => onChest(rings, s * (0.95 + (i === 0 ? 0.2 : 0)), y, 0.1).at), 0.08);
      torso.loft(tone(FROCK, -0.12), [around(rings, 5.55, 0.18, -0.05), [6.45, 1.95, 1.75, -0.25]], 8);
      const jabot = onChest(rings, 0, 5.45, 0.2);
      torso.ball("#f0ebe0", 0.42, ...jabot.at, 0, [1, 1.2, 0.6]);
      return front(rings, 0.15);
    }
    case "doublet": {
      // Minstrel's Doublet: a short mustard doublet slashed down the front to show the trim beneath, gold buttons, a
      // short flared skirt at the waist, and a white ruff.
      const rings = lowChest(torso, skin, DOUBLET, sh);
      for (const x of [-1.7, -0.9, 0.9, 1.7]) for (const y of [2.2, 3.8]) {
        const p = onChest(rings, x, y, 0.04);
        spot(torso, trim, 0.12, 0.55, 0.1, ...p.at, [0, p.yaw, 0]);
      }
      for (const y of [1.6, 2.6, 3.6, 4.6]) torso.ball(GEAR.gold, 0.12, 0, y, faceAt(rings, y) + 0.08, 0);
      const hip = ringAt(rings, -0.6);
      torso.loft(tone(DOUBLET, -0.14), [[-1.1, hip.rx + 0.5, hip.rz + 0.45, hip.dz], around(rings, 0.6, 0.1)], 8);
      torso.loft("#f0ebe0", [[6.0, 2.0, 1.8, 0], [6.25, 2.35, 2.1, 0], [6.5, 2.0, 1.8, 0]], 12);
      return front(rings, 0.1);
    }
    case "ghostsail": {
      // Ghostsail Cloak: a pale grey-white cloak over a dark shirt, round the back and over the shoulders and open
      // down the front, its edges in shade, fastened over the cape with a clasp of the trim, glowing. Its skirts
      // hang to the knees in tatters (drawn with the other long coats) and its cape and hood with the head: see
      // lowGhostCape.
      const rings = lowChest(torso, skin, GHOST_SHIRT, sh);
      for (const s of [-1, 1]) {
        const pts: Pt[] = [];
        for (const y of [0.4, 2.4, 4.4, 5.3, 5.9, 6.3]) {
          const r = ringAt(rings, y);
          for (const deg of [s * 30, s * 60, s * 95, s * 130, s * 160, s * 180]) {
            const a = (deg / 180) * Math.PI;
            pts.push([Math.sin(a) * (r.rx + 0.16), y, Math.cos(a) * (r.rz + 0.16) + r.dz]);
          }
        }
        torso.shape(GHOST, pts);
        const edge = [0.4, 1.4, 2.4, 3.5, 4.5, 5.3, 5.95].map((y): Pt => onRing(rings, y, s * 0.5, 0.18));
        cord(torso, GHOST_SHADE, edge, 0.15);
      }
      return front(rings, 0.15);
    }
  }
  return null;
}
/**
 * The sleeves and what is on the arm for a top drawn by lowTop, on one arm (`s` the side: -1 right, 1 left). `hood`
 * is a hood's mantle over the shoulders, under which nothing stands out from them.
 */
export function lowTopArm(arm: Part, ref: string, s: number, trim: string, hood: boolean) {
  switch (ref) {
    case "jersey":
      lowSleeve(arm, JERSEY, JERSEY_BLUE);
      bands(arm, JERSEY_BLUE, SLEEVE, 0.0, -3.4, 0.05, 0.75, 6, 0.16);
      return;
    case "jerkin":
      // Full shirt sleeves, billowing over the forearm.
      lowSleeve(arm, SHIRT, tone(SHIRT, -0.1));
      arm.loft(SHIRT, [[-3.6, 1.12, 1.12], [-3.0, 1.34, 1.34], [-2.3, 1.22, 1.22]], 6);
      return;
    case "gambeson": {
      const padded = grown(SLEEVE, 0.14);
      arm.loft(PAD, padded, 6);
      bands(arm, tone(PAD, -0.2), padded, 0.3, -3.5, 0.01, 0.6, 6, 0.035);
      arm.loft(tone(PAD, -0.1), [[-4.15, 1.2, 1.2], [-3.45, 1.26, 1.26]], 6);
      return;
    }
    case "stoker_apron":
      // Dark shirt sleeves, and heavy leather gauntlets to the forearm, scorched at their flared tops.
      lowSleeve(arm, STOKER_SHIRT, STOKER_SHIRT);
      arm.loft(APRON, [[-4.2, 1.18, 1.18], [-3.2, 1.3, 1.3], [-2.6, 1.52, 1.52]], 6);
      arm.loft(SCORCH, [[-2.78, 1.56, 1.56], [-2.55, 1.56, 1.56]], 6);
      arm.ball(DIVE_BRASS, 0.12, s * 1.36, -3.4, 0.2, 0);
      return;
    case "barnacle_mail":
      // Mail sleeves, and barnacles and a sprig of coral crusted over the top of the shoulder.
      lowSleeve(arm, BARNACLE_IRON, tone(BARNACLE_IRON, -0.15));
      bands(arm, tone(BARNACLE_IRON, -0.22), SLEEVE, -1.1, -2.7, 0.03, 0.5, 6);
      if (hood) return;
      for (const [x, z, r] of [[0.35, 0.3, 0.36], [0.75, -0.25, 0.3], [0.1, -0.45, 0.26], [0.95, 0.45, 0.24], [-0.2, 0.55, 0.22]] as const) {
        arm.cyl(SHELL, r * 0.45, r, r * 1.1, s * x, 1.3, z, 8);
        arm.ball(tone(SHELL, -0.5), r * 0.36, s * x, 1.3 + r * 0.5, z, 0);
      }
      arm.ball(VERDIGRIS, 0.5, s * 1.25, 0.1, 0.2, 0, [0.4, 1, 1]);
      strut(arm, "#c4604f", [s * 0.45, 1.3, 0.1], [s * 0.6, 2.2, 0.25], 0.12, 0.07);
      strut(arm, "#c4604f", [s * 0.52, 1.75, 0.16], [s * 0.95, 2.15, 0], 0.08, 0.05);
      arm.ball(trim, 0.12, s * 0.6, 2.25, 0.25, 0);
      return;
    case "brigandine":
      // Mail sleeves in courses of rings, and a red shoulder piece riveted in brass, edged in the trim.
      lowSleeve(arm, GEAR.iron, GEAR.steel);
      mailCourses(arm, SLEEVE, -1.1, -2.7, 0.03, 0.5, 6);
      if (hood) return;
      arm.ball(BRIGANDINE, 1.5, s * 0.25, 0.35, 0, 0, [1.05, 0.72, 1.15]);
      for (const z of [-0.6, 0, 0.6]) arm.ball(GEAR.gold, 0.1, s * 1.45, 0.25, z, 0);
      arm.loft(trim, [[-0.7, 1.45, 1.45], [-0.45, 1.45, 1.45]], 8, s * 0.2);
      return;
    case "keepers_coat":
      // Navy sleeves cuffed in gold, piped above the cuff in the trim.
      lowSleeve(arm, KEEPER_NAVY, GEAR.gold);
      arm.loft(trim, [[-3.45, 1.12, 1.12], [-3.28, 1.12, 1.12]], 6);
      return;
    case "kelp_robe":
      // Wide sleeves of kelp flaring at the wrist, hemmed dark.
      arm.loft(KELP, grown(SLEEVE, 0.1), 6);
      arm.loft(KELP, [[-4.1, 1.5, 1.5], [-3.4, 1.26, 1.26]], 6);
      arm.loft(KELP_DARK, [[-4.15, 1.53, 1.53], [-3.95, 1.5, 1.5]], 6);
      return;
    case "star_robe":
      // Wide indigo sleeves flaring at the wrist, cuffed in gold, a star or two on them.
      arm.loft(STAR_ROBE, grown(SLEEVE, 0.1), 6);
      arm.loft(STAR_ROBE, [[-4.1, 1.5, 1.5], [-3.4, 1.26, 1.26]], 6);
      arm.loft(GEAR.gold, [[-4.15, 1.53, 1.53], [-3.97, 1.5, 1.5]], 6);
      for (const [y, a] of [[-1.5, 0.4], [-2.8, -0.9]] as const) arm.glowBall("#ffe27a", 0.08, ...onRing(SLEEVE, y, s * a, 0.12));
      return;
    case "storm_mantle":
      // Slate sleeves, cuffed in the trim.
      lowSleeve(arm, STORM_SLATE, trim);
      return;
    case "frock_coat":
      // Wine-red sleeves with deep turned-back cuffs, edged in gold and buttoned.
      lowSleeve(arm, FROCK, FROCK);
      arm.loft(tone(FROCK, -0.12), [[-3.75, 1.3, 1.3], [-2.95, 1.42, 1.42]], 6);
      arm.loft(GEAR.gold, [[-3.0, 1.45, 1.45], [-2.85, 1.45, 1.45]], 6);
      for (const y of [-3.5, -3.15]) arm.ball(GEAR.gold, 0.09, s * 1.38, y, 0.3, 0);
      return;
    case "doublet": {
      // Puffed sleeves at the shoulder, slashed to show the trim, narrowing to a close sleeve below.
      arm.loft(DOUBLET, [[-3.9, 0.95, 0.95], [-2.6, 1.0, 1.0], [-1.7, 1.12, 1.12], [-1.2, 1.5, 1.5], [0.1, 1.62, 1.62], [0.75, 1.3, 1.3], [0.95, 0.75, 0.75]], 8);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        arm.box(trim, 0.18, 1.0, 0.1, Math.sin(a) * 1.64, -0.45, Math.cos(a) * 1.64, [0, a, 0]);
      }
      arm.loft(tone(DOUBLET, -0.14), [[-4.15, 1.06, 1.06], [-3.6, 1.08, 1.08]], 6);
      return;
    }
    case "ghostsail":
      // Wide pale sleeves, flaring to ragged cuffs with tatters hanging from them.
      arm.loft(GHOST, grown(SLEEVE, 0.12), 6);
      arm.loft(GHOST, [[-4.1, 1.55, 1.55], [-3.4, 1.28, 1.28]], 6);
      for (let k = 0; k < 3; k++) {
        const a = k * 2.1 + s;
        arm.cone(k % 2 ? GHOST : GHOST_SHADE, 0.26, 0.85, Math.sin(a) * 1.3, -4.45, Math.cos(a) * 1.3, 4, [Math.PI, 0, 0]);
      }
      return;
  }
}
