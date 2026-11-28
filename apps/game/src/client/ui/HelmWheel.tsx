// The ship's wheel, over the hotbar while your hero stands at the helm: a
// small carved wheel with brass-bound spokes, turned a notch for every lane
// she has been put over, with a brass plate on each side of its rim to put
// her over to port or to starboard, and an arc of pips over it for where
// she lies against her course. While she comes round the plates are dimmed
// and the wheel spins on.
//
// It knows nothing of the rules: the voyage says how far over she is, how
// far she may go, whether she answers yet, and what each plate does
// (zone/Voyage.tsx).

import "./helmwheel.css";

interface Props {
  /** How many lanes she is over (starboard +), and the most either way. */
  over: number;
  lanes: number;
  /** She answers the helm now (not still coming round from the last turn). */
  ready: boolean;
  /** Which way may she still go. */
  canPort: boolean;
  canStarboard: boolean;
  onPort(): void;
  onStarboard(): void;
}

/** How far the wheel turns for a lane: a spoke and a half. */
const TURN_PER_LANE = 34;
const SPOKES = 8;

export function HelmWheel({ over, lanes, ready, canPort, canStarboard, onPort, onStarboard }: Props) {
  const pips = [];
  for (let l = -lanes; l <= lanes; l++) {
    // On an arc over the wheel, port to starboard.
    const a = ((l / lanes) * 52 - 90) * (Math.PI / 180);
    pips.push(<circle key={l} className={`hw-pip ${l === over ? "on" : ""} ${l === 0 ? "mid" : ""}`} cx={60 + Math.cos(a) * 56} cy={64 + Math.sin(a) * 56} r={l === 0 ? 4.2 : 3.4} />);
  }
  const spokes = [];
  for (let i = 0; i < SPOKES; i++) {
    const a = (i / SPOKES) * Math.PI * 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    spokes.push(
      <g key={i}>
        <line className="hw-spoke" x1={60 + c * 9} y1={64 + s * 9} x2={60 + c * 44} y2={64 + s * 44} />
        <line className="hw-handle" x1={60 + c * 37} y1={64 + s * 37} x2={60 + c * 44} y2={64 + s * 44} />
        <circle className="hw-knob" cx={60 + c * 44} cy={64 + s * 44} r={3.6} />
      </g>,
    );
  }
  const where = over === 0 ? "On her course" : `${Math.abs(over)} lane${Math.abs(over) > 1 ? "s" : ""} to ${over < 0 ? "port" : "starboard"}`;
  return (
    <div className={`helm-wheel ${ready ? "" : "turning"}`} role="group" aria-label={`The helm: ${where}`}>
      <button className="hw-plate port" disabled={!ready || !canPort} onClick={onPort} title="Put her over to port: a lane to the left" aria-label="Port">
        <span className="hw-arrow" aria-hidden>
          ◀
        </span>
        <span className="hw-word">Port</span>
      </button>
      <svg className="hw-svg" viewBox="0 0 120 112" aria-hidden>
        <g className="hw-pips">{pips}</g>
        <g className="hw-turn" style={{ transform: `rotate(${over * TURN_PER_LANE}deg)` }}>
          {spokes}
          <circle className="hw-rim-shadow" cx="60" cy="64" r="31" />
          <circle className="hw-rim" cx="60" cy="64" r="31" />
          <circle className="hw-rim-inner" cx="60" cy="64" r="26" />
          {Array.from({ length: SPOKES }, (_, i) => {
            const a = (i / SPOKES) * Math.PI * 2;
            return <circle key={i} className="hw-stud" cx={60 + Math.cos(a) * 28.5} cy={64 + Math.sin(a) * 28.5} r={1.6} />;
          })}
          <circle className="hw-hub" cx="60" cy="64" r="10" />
          <circle className="hw-boss" cx="60" cy="64" r="4.5" />
        </g>
      </svg>
      <button className="hw-plate starboard" disabled={!ready || !canStarboard} onClick={onStarboard} title="Put her over to starboard: a lane to the right" aria-label="Starboard">
        <span className="hw-arrow" aria-hidden>
          ▶
        </span>
        <span className="hw-word">Starboard</span>
      </button>
      <span className="hw-caption">{ready ? where : "She is coming round…"}</span>
    </div>
  );
}
