// The bar a voyage shows across the top of the map: in the timber of the new
// UI (theme.css `.timber`), like the walk-in places' top bar (TopBar.tsx).
//
//   [ ⛵ Salvage waters · Brig  | Hull ▮▮▮▮▯ 82/100 | Hold ▣ 3/14 | Course ~~~⛵~~~|~ ]
//   [ ⎈ Helm   ◀ Port   · · ● · ·   Starboard ▶      ready ]
//     At the helm: put her over to dodge rocks or close on salvage.
//
// The first row is how she stands: her gauges (any number, each a share and a
// tone) and how far along her course she is. The second is the station your
// hero stands at, if any: its name and glyph and whatever controls it has
// (zone/Voyage.tsx builds them). Under it, a line of advice. When the voyage
// is over a banner takes the station's place: how it ended, and where next.
//
// It knows nothing of the rules: whoever shows it says what each gauge is.
// So a new gauge (a crew's morale, a storm's strength) or a new station is a
// line in the view, not a change here.

import type { ReactNode } from "react";
import { PixelIcon } from "../PixelIcon";
import "./voyagebar.css";

/** Small pixel glyphs for what a voyage shows (PixelIcon rows). */
export const VOYAGE_GLYPHS = {
  ship: ["....#....", "....##...", "....###..", "....####.", "....#....", "#########", ".#######.", "..#####.."],
  wheel: ["#...#...#", ".#.###.#.", "..#...#..", ".#.....#.", "##..#..##", ".#.....#.", "..#...#..", ".#.###.#.", "#...#...#"],
  crate: ["#######", "##...##", "#.#.#.#", "#..#..#", "#.#.#.#", "##...##", "#######"],
  cannon: ["......##", "....####", "..######", "#######.", ".#..#...", "#.##.#..", ".#..#...", "........"],
  harpoon: ["......##", ".....###", "....##.#", "...##...", "..##....", ".##.....", "##......", "#......."],
  flag: ["#####..", "#######", "#####..", "#......", "#......", "#......", "#......"],
} as const;

export interface VoyageGauge {
  key: string;
  label: string;
  icon?: readonly string[];
  /** What it reads, as text (82/100). */
  value: string;
  /** How full, 0 to 1. */
  share: number;
  /** Its colour: well, getting low, nearly gone, or the sea's blue. */
  tone: "good" | "warn" | "bad" | "sea";
  title?: string;
}

export interface VoyageStation {
  name: string;
  icon?: readonly string[];
  /** Its controls. */
  body: ReactNode;
}

interface Props {
  name: ReactNode;
  subtitle?: ReactNode;
  gauges: VoyageGauge[];
  /** How much of the course is sailed, 0 to 1; left out once she is through or sunk. */
  course?: number;
  station?: VoyageStation | null;
  tip?: ReactNode;
  /** How it ended, in place of the station: a banner and what to do next. */
  outcome?: { tone: "good" | "bad"; title: ReactNode; text: ReactNode; actions: ReactNode } | null;
  /** In a fight the turn order sits across the top of the screen: the bar goes under it. */
  low?: boolean;
}

/** A tone for a share of something that runs out: well over a half, under a half, under a third. */
export const toneOf = (share: number): VoyageGauge["tone"] => (share < 0.35 ? "bad" : share < 0.6 ? "warn" : "good");

export function VoyageBar({ name, subtitle, gauges, course, station, tip, outcome, low }: Props) {
  return (
    <div className={`voyage-bar ${low ? "low" : ""}`} role="status">
      <div className="vb-row timber">
        <span className="vb-name">
          <PixelIcon rows={[...VOYAGE_GLYPHS.ship]} size={18} />
          <span>
            <strong>{name}</strong>
            {subtitle && <small>{subtitle}</small>}
          </span>
        </span>
        {gauges.map((g) => (
          <span key={g.key} className={`vb-gauge ${g.tone}`} title={g.title}>
            {g.icon && <PixelIcon rows={[...g.icon]} size={13} />}
            <span className="vb-gauge-label">{g.label}</span>
            <span className="vb-meter" aria-hidden>
              <span style={{ width: `${Math.max(0, Math.min(1, g.share)) * 100}%` }} />
            </span>
            <span className="vb-value">{g.value}</span>
          </span>
        ))}
        {course !== undefined && (
          <span className="vb-course" title="How far along this stretch of sea she is: through at the flag.">
            <span className="vb-gauge-label">Course</span>
            <span className="vb-track" aria-label={`${Math.round(course * 100)}% sailed`}>
              <span className="vb-wake" style={{ width: `${course * 100}%` }} />
              <span className="vb-boat" style={{ left: `${course * 100}%` }}>
                <PixelIcon rows={[...VOYAGE_GLYPHS.ship]} size={14} />
              </span>
              <span className="vb-goal">
                <PixelIcon rows={[...VOYAGE_GLYPHS.flag]} size={10} />
              </span>
            </span>
          </span>
        )}
      </div>
      {outcome ? (
        <div className={`vb-outcome timber ${outcome.tone}`}>
          <strong>{outcome.title}</strong>
          <span>{outcome.text}</span>
          <span className="vb-actions">{outcome.actions}</span>
        </div>
      ) : (
        (station || tip) && (
          <div className="vb-station timber">
            {station && (
              <span className="vb-station-head">
                {station.icon && <PixelIcon rows={[...station.icon]} size={15} />}
                <strong>{station.name}</strong>
              </span>
            )}
            {station && <span className="vb-station-body">{station.body}</span>}
            {tip && <span className="vb-tip">{tip}</span>}
          </div>
        )
      )}
    </div>
  );
}

/** How far off her course the helm has put her: a pip a lane, the middle her own course, hers lit. */
export function LanePips({ over, lanes }: { over: number; lanes: number }) {
  const pips = [];
  for (let l = -lanes; l <= lanes; l++) pips.push(<span key={l} className={`vb-pip ${l === over ? "on" : ""} ${l === 0 ? "mid" : ""}`} />);
  return (
    <span className="vb-pips" title={over === 0 ? "On her course." : `${Math.abs(over)} lane${Math.abs(over) > 1 ? "s" : ""} to ${over < 0 ? "port" : "starboard"}.`}>
      {pips}
    </span>
  );
}

/** Whether a station can be worked now, or is being made ready (a line hauled in, a gun loaded). */
export function ReadyChip({ ready, yes, no }: { ready: boolean; yes: string; no: string }) {
  return <span className={`vb-chip ${ready ? "ready" : "busy"}`}>{ready ? yes : no}</span>;
}
