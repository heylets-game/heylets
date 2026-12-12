// The mark on a button with something waiting behind it: a gold star, twinkling, out past the button's
// bottom-right corner with only its own corner over it. Any button can wear one: give the button
// `position: relative` and the star places itself against it. Its size is --news-star-size, set by the
// button's surroundings (the HUD sizes it by its own unit).
import { PixelIcon } from "../PixelIcon";
import "./newsStar.css";

/** A five-pointed star, in pixels. */
const STAR = ["....#....", "....#....", "...###...", "#########", ".#######.", "..#####..", "..##.##..", ".##...##.", "#.......#"];

export function NewsStar({ label = "something waiting" }: { label?: string }) {
  return (
    <span className="news-star" role="img" aria-label={label}>
      <PixelIcon rows={STAR} size={9} />
    </span>
  );
}
