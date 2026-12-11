// The party (party.ts) as the Harbor knows it, and the list that changes it.
//
// The party is shown in the crew roster (CrewRoster's `party`): the heroes you
// play first, outlined as yours. In town a "+" under the roster opens
// PartyPicker, the account's heroes to add to the party or take out of it, and a way to make a new one. The hero this
// device plays is listed first and can be taken out too: the lead then passes to another of the party (party.ts passLead).
// Out on a map the party is as it set out (the server refuses a change there).

import { useEffect, useState } from "react";
import { PARTY_MOST } from "@heylets/world";
import { api, type HeroSlot } from "./api";
import { label } from "./labels";
import { NEW_HERO_HASH } from "./OptionsMenu";
import { actAs, actingHero, useActingHero } from "./party";
import { spriteDataUrl } from "./render/sprites";
import { WoodWindow } from "./ui/WoodWindow";
import "./party.css";

/** The account's heroes, to add to the party of `leader` (the hero this device plays) or take out of it. */
export function PartyPicker({ leader, onClose, onChanged }: { leader: string; onClose(): void; onChanged(): void }) {
  const [heroes, setHeroes] = useState<HeroSlot[] | null>(null);
  const [max, setMax] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () =>
    api.heroes().then(
      (r) => {
        setHeroes(r.heroes);
        setMax(r.max);
      },
      (e: Error) => setError(e.message),
    );
  useEffect(() => {
    void load();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
  const world = heroes?.find((h) => h.id === leader)?.crew ?? null;
  const others = (heroes ?? []).filter((h) => h.id !== leader);
  const members = others.filter((h) => h.party && h.crew?.id === world?.id);
  const full = 1 + members.length >= PARTY_MOST;
  const lead = heroes?.find((h) => h.id === leader) ?? null;
  // Who takes the lead when the hero this device plays leaves the party: the one being acted as, else the first of the rest.
  const heir = members.find((h) => h.id === actingHero()) ?? members[0] ?? null;

  /**
   * The hero this device plays out of the party: the heir leads it, and is played here from now on. The page loads
   * again as them, as switching heroes from the main menu does: the town is joined as the hero this device plays, and
   * its connection is made once, as that hero.
   */
  const passLead = async () => {
    if (!heir) return;
    setBusy(leader);
    setError(null);
    try {
      await api.passLead(leader, heir.id);
      location.reload();
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };

  const change = async (hero: HeroSlot) => {
    setBusy(hero.id);
    setError(null);
    try {
      await (hero.party ? api.leaveParty(hero.id) : api.addToParty(hero.id));
      await load();
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="party-ask" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <WoodWindow className="party-picker" plate="Your party" onClose={onClose}>
        <header className="wood-head timber-head">
          <p>Heroes in your party come onto a map with you, and you play each of them: up to {PARTY_MOST}, you among them. Each keeps their own sheet, pack and XP; the party takes one share of a place's spoils.</p>
        </header>
        <div className="wood-body">
          {!heroes && !error && <p className="muted">Looking for your heroes…</p>}
          {heroes && others.length === 0 && <p className="muted">You have no other heroes yet. Make one, then add them here.</p>}
          <ul className="party-list">
            {lead && (
              <li key={lead.id}>
                <img className="party-face" src={spriteDataUrl(lead.classId)} alt="" />
                <span className="party-who">
                  <span className="party-name">{lead.name} <span className="muted">(you)</span></span>
                  <span className="party-sub muted">Lv {lead.level} {label("class", lead.classId)}</span>
                </span>
                <button
                  className="small"
                  disabled={busy !== null || !heir}
                  title={heir ? `Take ${lead.name} out of the party: you play ${heir.name} from now on` : "Add another hero first: someone has to lead the party"}
                  onClick={() => void passLead()}
                >
                  {busy === leader ? "…" : "Remove"}
                </button>
              </li>
            )}
            {others.map((h) => {
              const elsewhere = !h.party && h.crew?.id !== world?.id;
              return (
                <li key={h.id}>
                  <img className="party-face" src={spriteDataUrl(h.classId)} alt="" />
                  <span className="party-who">
                    <span className="party-name">{h.name}</span>
                    <span className="party-sub muted">
                      Lv {h.level} {label("class", h.classId)}
                      {elsewhere ? (h.crew ? ` · in ${h.crew.name}: comes into this world` : " · comes into this world") : ""}
                    </span>
                  </span>
                  <button className={`small ${h.party ? "" : "primary"}`} disabled={busy !== null || (full && !h.party)} title={full && !h.party ? `Your party is full: ${PARTY_MOST} heroes` : undefined} onClick={() => void change(h)}>
                    {busy === h.id ? "…" : h.party ? "Remove" : "Add"}
                  </button>
                </li>
              );
            })}
          </ul>
          {error && <p className="party-error">{error}</p>}
          {heroes && (
            <div className="party-new">
              <button
                className="small"
                disabled={busy !== null || (max > 0 && heroes.length >= max)}
                title={max > 0 && heroes.length >= max ? `You have ${max} heroes, the most an account can have` : "Make another hero. You play them once they are made; switch back from the main menu"}
                onClick={() => (location.hash = NEW_HERO_HASH)}
              >
                Make a new hero ▸
              </button>
            </div>
          )}
        </div>
      </WoodWindow>
    </div>
  );
}

/**
 * The party in town: the hero this device plays (`you`, who walks the town for all of them) and the rest of the party
 * in the same world, in that order; which of them is being acted as; and the way to act as another, or to read the
 * party again once it has changed. A hero no longer in it is no longer acted as.
 *
 * `inTown`: false while the player is out on a map or at the atlas (the Harbor kept behind). Who is acted as is then
 * the map's to say (ZoneView), and is left alone here: the town's own list may not be read yet, or name nobody at all
 * (with the Harbor never joined, as on opening a map straight from its link), and would take it back to the device's hero.
 */
export function useTownParty(you: string | null, worldId: string | null, inTown = true): { ids: string[]; acting: string; pick(id: string): void; reload(): void } | null {
  const [heroes, setHeroes] = useState<HeroSlot[] | null>(null);
  const selected = useActingHero();
  const reload = () => void api.heroes().then((r) => setHeroes(r.heroes), () => {});
  useEffect(reload, [you]);
  const ids = you ? [you, ...(heroes ?? []).filter((h) => h.id !== you && h.party && h.crew?.id === worldId).map((h) => h.id)].slice(0, PARTY_MOST) : [];
  const acting = selected && ids.includes(selected) ? selected : you;
  useEffect(() => {
    if (inTown && heroes && selected && acting !== selected) actAs(null);
  }, [inTown, heroes, selected, acting]);
  if (!you || !acting) return null;
  return { ids, acting, pick: (id) => actAs(id === you ? null : id), reload };
}
