// The bar a voyage shows across the top of the map: in the timber of the new
// UI (theme.css `.timber`), like the walk-in places' top bar (TopBar.tsx).
//
//   [ ⛵ Salvage waters · Brig  | Hull ▮▮▮▮▯ 82/100 | Hold ▣ 3/14 | Course ~~~⛵~~~|~ | (i) ]
//   [ ✚ Cannon   Fire at the squid   LOADED ]
//
// The first row is how she stands: her gauges (any number, each a share and a
// tone) and how far along her course she is, and an info icon whose tooltip
// says what to do where you stand. The second is the station your hero stands
// at, if any, with whatever controls it has (zone/Voyage.tsx builds them), and
// a passing word (why a tap did nothing). When the voyage is over a banner
// takes its place: how it ended, and where next. Alerts (she is leaking) hang
// just under the first row, each with an effect of its own if it has one.
//
// The helm's controls are not here: they are a wheel over the hotbar while
// your hero stands at it (ui/HelmWheel.tsx).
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

/**
 * A warning hung under the bar while something is wrong (she is leaking). `effect` animates it: "drip" lets water drops
 * fall from it. Whoever shows the bar says what each alert is, as with the gauges.
 */
export interface VoyageAlert {
  key: string;
  text: ReactNode;
  title?: string;
  effect?: "drip";
}

interface Props {
  name: ReactNode;
  subtitle?: ReactNode;
  gauges: VoyageGauge[];
  /** How much of the course is sailed, 0 to 1; left out once she is through or sunk. */
  course?: number;
  station?: VoyageStation | null;
  /** Warnings under the first row, while they last. */
  alerts?: VoyageAlert[];
  /** What to do where you stand: on the info icon's tooltip. */
  help?: ReactNode;
  /** A passing word under the bar (why a tap did nothing), shown while it lasts. */
  notice?: ReactNode;
  /** How it ended, in place of the station: a banner and what to do next. */
  outcome?: { tone: "good" | "bad"; title: ReactNode; text: ReactNode; actions: ReactNode } | null;
  /** In a fight: folded small into the top left corner, clear of the turn order (her gauges' meters and the station's controls only). */
  compact?: boolean;
}

/** A tone for a share of something that runs out: well over a half, under a half, under a third. */
export const toneOf = (share: number): VoyageGauge["tone"] => (share < 0.35 ? "bad" : share < 0.6 ? "warn" : "good");

export function VoyageBar({ name, subtitle, gauges, course, station, alerts = [], help, notice, outcome, compact }: Props) {
  return (
    <div className={`voyage-bar ${compact ? "compact" : ""}`} role="status">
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
        {course !== undefined && !compact && (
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
        {help && (
          <span className="vb-info">
            <button className="vb-info-button" aria-label="What to do here" aria-describedby="vb-help">i</button>
            <span className="vb-info-tip" id="vb-help" role="tooltip">
              {help}
            </span>
          </span>
        )}
      </div>
      {alerts.length > 0 && (
        <div className="vb-alerts">
          {alerts.map((a) => (
            <span key={a.key} className={`vb-alert timber ${a.effect ?? ""}`} title={a.title} role="alert">
              <strong>{a.text}</strong>
              {a.effect === "drip" && (
                <span className="vb-drops" aria-hidden>
                  <i />
                  <i />
                  <i />
                </span>
              )}
            </span>
          ))}
        </div>
      )}
      {outcome ? (
        <div className={`vb-outcome timber ${outcome.tone}`}>
          <strong>{outcome.title}</strong>
          <span>{outcome.text}</span>
          <span className="vb-actions">{outcome.actions}</span>
        </div>
      ) : (
        (station || notice) && (
          <div className="vb-station timber">
            {station && (
              <span className="vb-station-head">
                {station.icon && <PixelIcon rows={[...station.icon]} size={15} />}
                <strong>{station.name}</strong>
              </span>
            )}
            {station && <span className="vb-station-body">{station.body}</span>}
            {notice && <span className="vb-tip">{notice}</span>}
          </div>
        )
      )}
    </div>
  );
}

/** Whether a station can be worked now, or is being made ready (a line hauled in, a gun loaded). */
export function ReadyChip({ ready, yes, no }: { ready: boolean; yes: string; no: string }) {
  return <span className={`vb-chip ${ready ? "ready" : "busy"}`}>{ready ? yes : no}</span>;
}

