// The vote to abandon the map, as the crew on it see it: who called it, how it stands, and a yes and a no. It is up
// while the room says a vote is open (vote.ts); the time left runs down here, and the room settles it, so a stale
// card at worst shows a moment past its end.

import { useEffect, useState } from "react";
import type { VoteView } from "../useZone";

export function AbandonVote({ vote, you, place, ballot }: { vote: VoteView; you: string; place: string; ballot(op: "yes" | "no" | "cancel"): void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, Math.ceil((vote.ends - now) / 1000));
  if (left === 0) return null;
  const yes = vote.yes.filter((id) => vote.of.includes(id)).length;
  const no = vote.no.filter((id) => vote.of.includes(id)).length;
  const mine = vote.yes.includes(you) ? "yes" : vote.no.includes(you) ? "no" : null;
  const caller = vote.by === you;
  return (
    <div className="vote-card panel" role="alertdialog" aria-label="Vote to abandon the map">
      <strong>{caller ? "You have called" : `${vote.name} has called`} a vote to abandon {place}</strong>
      <p className="muted">If most of the crew here agree, everyone goes back to the Harbor, and the place is started afresh next time.</p>
      <p className="vote-count">
        <span className="good">{yes} yes</span> · <span className="bad">{no} no</span> · {vote.of.length} here · {left}s
      </p>
      <div className="row">
        <button className={mine === "yes" ? "primary" : ""} aria-pressed={mine === "yes"} onClick={() => ballot("yes")}>Yes</button>
        <button className={mine === "no" ? "primary" : ""} aria-pressed={mine === "no"} onClick={() => ballot("no")}>No</button>
        {caller && <button className="link" onClick={() => ballot("cancel")}>Call it off</button>}
      </div>
    </div>
  );
}
