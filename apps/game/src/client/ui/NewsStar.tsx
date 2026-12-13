// The mark on a button with something waiting behind it: a gold star, twinkling, out past the button's
// bottom-right corner with only its own corner over it, or (`at="point"`) centred on a point of it the
// button names with --news-star-x and --news-star-y, or (`at="inline"`) inside it, in its row after its text. Any button can wear one: give the button
// `position: relative` and the star places itself against it. Its size is --news-star-size, set by the
// button's surroundings (the HUD sizes it by its own unit).
import { PixelIcon } from "../PixelIcon";
import "./newsStar.css";

/** A five-pointed star, in pixels. */
const STAR = ["....#....", "....#....", "...###...", "#########", ".#######.", "..#####..", "..##.##..", ".##...##.", "#.......#"];

export function NewsStar({ label = "something waiting", at = "corner" }: { label?: string; at?: "corner" | "point" | "inline" }) {
  return (
    <span className={`news-star ${at}`} role="img" aria-label={label}>
      <PixelIcon rows={STAR} size={9} />
    </span>
  );
}
