// The dev toolbox's Animations tab: every ability that has a move of its own (render/moves/<id>.ts) and every
// condition that has a look of its own (render/conditions/<kind>.ts), each with a button to play it on demand in the
// fight on screen. A move is played from your hero at the last hex the pointer was over, and on the units standing in
// what it covers; a look is put on the unit at that hex (your hero if no one is there). Purely visual: nothing is
// sent to the server and no rule is touched. This is how to review an animation without setting up a fight to see it.

import { useEffect, useState } from "react";
import { ABILITIES, CONDITION_INFO } from "@heylets/world";
import { DevSection } from "../DevSection";
import { looksOf } from "../render/conditions";
import { movedAbilities } from "../render/moves";
import { useFxDev } from "./fxDev";

export function AnimationsTab() {
  const fx = useFxDev();
  const [said, setSaid] = useState("");
  const [find, setFind] = useState("");
  const [stacks, setStacks] = useState(1);
  // What would be played on, kept fresh while the tab is open: the pointer moves over the map without this tab knowing.
  const [aim, setAim] = useState("");
  useEffect(() => {
    if (!fx) return;
    const read = () => setAim(fx.aim());
    read();
    const timer = setInterval(read, 400);
    return () => clearInterval(timer);
  }, [fx]);

  const moves = movedAbilities().filter((id) => `${id} ${ABILITIES[id]?.name ?? ""}`.toLowerCase().includes(find.toLowerCase()));
  const looks = looksOf().filter((kind) => `${kind} ${CONDITION_INFO[kind as keyof typeof CONDITION_INFO]?.name ?? ""}`.toLowerCase().includes(find.toLowerCase()));

  if (!fx) return <p className="muted">Open a map (Maps/combat) and walk into it: animations are played on the map on screen.</p>;
  return (
    <div className="dev-seed">
      <p className="muted">
        Played from <strong>{aim}</strong>. Hover a hex on the map, then press a button: nothing here touches the rules or the server.
      </p>
      <div className="dev-row">
        <label>
          Find
          <input type="text" value={find} placeholder="name" onChange={(e) => setFind(e.target.value)} />
        </label>
      </div>
      <p className="dev-said muted" role="status">{said}</p>
      <DevSection id="anim.moves" title={`Ability animations (${moves.length})`} open>
        {moves.length === 0 && <p className="muted">No ability has a move yet: add render/moves/&lt;ability id&gt;.ts (see render/moves/README.md).</p>}
        <div className="dev-row dev-wrap">
          {moves.map((id) => (
            <button key={id} className="small" title={id} onClick={() => setSaid(fx.playMove(id))}>
              {ABILITIES[id]?.name ?? id}
            </button>
          ))}
        </div>
      </DevSection>
      <DevSection id="anim.looks" title={`Condition looks (${looks.length})`} open>
        {looks.length === 0 && <p className="muted">No condition has a look yet: add render/conditions/&lt;condition kind&gt;.ts (see render/moves/README.md).</p>}
        <div className="dev-row">
          <label>
            Stacks
            <input type="number" min={1} max={20} value={stacks} onChange={(e) => setStacks(Number(e.target.value) || 1)} />
          </label>
          <button className="small" onClick={() => setSaid(fx.clearLooks())}>Take all off</button>
        </div>
        {looks.map((kind) => (
          <div key={kind} className="dev-row">
            <span>{CONDITION_INFO[kind as keyof typeof CONDITION_INFO]?.name ?? kind}</span>
            <button className="small primary" onClick={() => setSaid(fx.applyLook(kind, stacks))}>Put on</button>
            <button className="small" onClick={() => setSaid(fx.removeLook(kind))}>Take off</button>
          </div>
        ))}
      </DevSection>
    </div>
  );
}
