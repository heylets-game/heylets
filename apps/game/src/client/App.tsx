// Three places: the screens before you have a character and a crew, the
// crew's shared Harbor, and a map the crew's ship took them to (a zone). The hash
// carries the map's code so it survives a reload (#zone/BCDF), or a crew
// invite (#crew/BCDFGH). #atlas is the crew's atlas; #hut/<player id> is the
// inside of that crew member's hut; #pub, #smithy, #apothecary, #galley and
// #chartmaker are the insides of those buildings.

import { AskHost } from "./ui/Ask";
import { Suspense, isValidElement, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { afterBoot, dismissBoot } from "./boot";
import { leaveFor } from "./render/handover";
import { compilesAhead } from "./render/graphics";
import { placesStaging } from "./render/preload";
import { KEEPER_HOUSES, isKeeperHouse, type KeeperHouse } from "@heylets/world";
import { loadMe, type Me } from "./api";
import { loadContent } from "./content";
import "./sheets";
import { MainMenu } from "./MainMenu";
import { HarborView } from "./HarborView";
import { HutView } from "./HutView";
import { KeeperView } from "./KeeperView";
import { MAIN_MENU_HASH, NEW_HERO_HASH } from "./OptionsMenu";
import { PubView } from "./PubView";
import { later } from "./later";
import { onActing } from "./party";
import { HeroGearContext, heroGearOf } from "./heroGear";

const pubFromHash = () => location.hash === "#pub";
const menuFromHash = () => location.hash === MAIN_MENU_HASH || location.hash === NEW_HERO_HASH;
/** Inside the smithy, the apothecary, the galley or the Chartmaker (KeeperView). */
const keeperFromHash = (): KeeperHouse | null => {
  const house = location.hash.slice(1);
  return isKeeperHouse(house) ? house : null;
};
/** A zone: a map to walk and fight on (ZoneView). */
const zoneFromHash = () => /^#zone\/([A-Za-z]{4})$/.exec(location.hash)?.[1].toUpperCase() ?? null;
/** The crew's atlas: the world, and where on it they can go (atlas/AtlasView.tsx). */
const atlasFromHash = () => location.hash === "#atlas";
const adminFromHash = () => location.hash === "#admin";
const catchesFromHash = () => location.hash === "#catches";
/** Which development lab the hash names (#lab/<name>), if any: kept as state, so going to one redraws the screen. */
const labFromHash = () => /^#lab\/([a-z]+)$/.exec(location.hash)?.[1] ?? null;
const hutFromHash = () => /^#hut\/([A-Za-z0-9-]{1,64})$/.exec(location.hash)?.[1] ?? null;
const inviteFromHash = () => /^#crew\/([A-Za-z]{6})$/.exec(location.hash)?.[1].toUpperCase() ?? null;
/** The map screen (with every fight's moves and their sounds) and the atlas: the town does without them, so it does not wait for them. */
const ZoneView = later(() => import("./ZoneView").then((m) => m.ZoneView));
const AtlasView = later(() => import("./atlas/AtlasView").then((m) => m.AtlasView));
afterBoot(() => void ZoneView.ahead().then(AtlasView.ahead));
/** Never shown to an ordinary player (the admin page, the catch gallery, the dev toolbox), so fetched only when one is opened. */
const AdminView = lazy(() => import("./admin/AdminView").then((m) => ({ default: m.AdminView })));
const CatchGallery = lazy(() => import("./CatchGallery").then((m) => ({ default: m.CatchGallery })));
const DevToolbox = lazy(() => import("./DevToolbox").then((m) => ({ default: m.DevToolbox })));
/** A bench for the fight interface with made-up data (development only): #lab/fightui. */
const FightUiLab = import.meta.env.DEV ? lazy(() => import("./zone/FightUiLab")) : null;
/** A sample map carrying every kind of zone scenery, in any climate and over any backdrop (development only): #lab/scenery. */
const SceneryLab = import.meta.env.DEV ? lazy(() => import("./SceneryLab")) : null;
/** Every armor and trinket piece, on a hero beside its icons (development only): #lab/wardrobe. */
const WardrobeLab = import.meta.env.DEV ? lazy(() => import("./WardrobeLab")) : null;

export function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [invite, setInvite] = useState(inviteFromHash);
  const [hut, setHut] = useState(hutFromHash);
  const [pub, setPub] = useState(pubFromHash);
  const [menu, setMenu] = useState(menuFromHash);
  const [keeper, setKeeper] = useState(keeperFromHash);
  const [zone, setZone] = useState(zoneFromHash);
  const [atlas, setAtlas] = useState(atlasFromHash);
  const [admin, setAdmin] = useState(adminFromHash);
  const [catches, setCatches] = useState(catchesFromHash);
  const [lab, setLab] = useState(labFromHash);

  /** Only the answer to the newest question is kept: an older one that comes back late would show the pack as it was. */
  const meAsked = useRef(0);
  const refresh = useCallback(() => {
    const asked = ++meAsked.current;
    return loadMe().then((next) => { if (asked === meAsked.current) setMe(next); }, (e: Error) => setError(e.message));
  }, []);
  useEffect(() => {
    // The content overrides need a session, so they load after the first /api/me
    // (which signs a new visitor in as a guest) and before anything is drawn.
    loadMe()
      .then(async (first) => {
        await loadContent();
        setMe(first);
      })
      .catch((e: Error) => setError(e.message));
    // Going somewhere else: the place on the screen leaves its picture up first (render/handover.ts), and the
    // next is made a frame or two later, over it.
    const onHash = () => leaveFor(() => {
      setInvite(inviteFromHash());
      setHut(hutFromHash());
      setPub(pubFromHash());
      setMenu(menuFromHash());
      setKeeper(keeperFromHash());
      setZone(zoneFromHash());
      setAtlas(atlasFromHash());
      setAdmin(adminFromHash());
      setCatches(catchesFromHash());
      setLab(labFromHash());
    });
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [refresh]);

  // Acting as another of the party (on a map): everything the screens show of "you" is that hero's.
  useEffect(() => onActing(() => void refresh()), [refresh]);
  // The hero this player is and what they wear, for every item card's closer look (heroGear.ts).
  const heroGear = useMemo(() => (me ? heroGearOf(me) : null), [me]);

  // The wardrobe lab uses nothing of the server's, so it opens without waiting to be signed in (and with no server at all).
  if (WardrobeLab && lab === "wardrobe") {
    dismissBoot();
    return <Suspense fallback={null}><WardrobeLab /></Suspense>;
  }
  // Nothing to wait for behind the opening screen.
  if (error) dismissBoot();
  if (error) return <div className="centre"><div className="panel">Something went wrong: {error}</div></div>;
  if (!me) return <div className="centre"><div className="panel">Rowing ashore…</div></div>;
  // On a development deployment (local and staging) the dev toolbox sits in the corner of every screen.
  return (
    <HeroGearContext.Provider value={heroGear}>
      <Screen me={me} refresh={refresh} zone={zone} atlas={atlas} invite={invite} hut={hut} pub={pub} keeper={keeper} admin={admin} catches={catches} menu={menu} lab={lab} />
      {me.devTools && <Suspense fallback={null}><DevToolbox me={me} refresh={refresh} /></Suspense>}
      <AskHost />
    </HeroGearContext.Provider>
  );
}

function Screen({ me, refresh, zone, atlas, invite, hut, pub, keeper, admin, catches, menu, lab }: { me: Me; refresh(): Promise<void>; zone: string | null; atlas: boolean; invite: string | null; hut: string | null; pub: boolean; keeper: KeeperHouse | null; admin: boolean; catches: boolean; menu: boolean; lab: string | null }) {
  const ready = me.character?.status === "active";
  const leave = () => (location.hash = "");
  // Somewhere that is not the town: a lab, the admin page, a map, the atlas.
  const elsewhere = FightUiLab && lab === "fightui" ? <Suspense fallback={null}><FightUiLab me={me} refresh={refresh} /></Suspense>
    : SceneryLab && lab === "scenery" ? <Suspense fallback={null}><SceneryLab /></Suspense>
    : WardrobeLab && lab === "wardrobe" ? <Suspense fallback={null}><WardrobeLab /></Suspense>
    : admin ? <Suspense fallback={null}><AdminView me={me} onLeave={leave} /></Suspense>
    // Every catch's sprite and model, side by side: for admins, and on a development deployment.
    : catches && (me.isAdmin || me.devTools || import.meta.env.DEV) ? <Suspense fallback={null}><CatchGallery onLeave={leave} /></Suspense>
    : zone && ready ? <ZoneView key={zone} code={zone} me={me} refresh={refresh} onLeave={leave} />
    : atlas && ready && me.crew ? <AtlasView me={me} refresh={refresh} onLeave={leave} />
    : null;
  // The town is the crew's: before there is a hero and a crew there are only the screens that make them. (An invite
  // to a different crew than your own takes you back to the gate to accept it.)
  const town = ready && !!me.crew && (!invite || invite === me.crew.id);
  // A screen with a view of the world (the town, a map, the atlas) takes the opening screen away itself, once it
  // has something to show (WorldRenderer's reveal). Any other has nothing to wait for.
  const world = isValidElement(elsewhere) ? elsewhere.type === ZoneView || elsewhere.type === AtlasView : town && !menu;
  useEffect(() => {
    if (!world) dismissBoot();
  }, [world]);
  // The main menu (#menu, from the game menu) is the opening screen, with a way back to the town.
  if (!town || menu) return elsewhere ?? <MainMenu me={me} refresh={refresh} invite={invite} onContinue={town ? leave : undefined} />;
  // The whole town is loaded once and kept: the Harbor, the pub and the workshops, each put away (its `resting`)
  // while the player is somewhere else. So nothing is built on walking through a door, or on coming home from a
  // map. A hut is not kept: what is in one is only known on going in.
  const inside = elsewhere ? null : pub ? "pub" : keeper ?? (hut ? "hut" : null);
  return (
    <>
      <HarborView key="harbor" me={me} refresh={refresh} resting={!!elsewhere || !!inside} inside={inside === "hut" ? `hut:${hut}` : inside} />
      <Buildings me={me} refresh={refresh} inside={inside} onLeave={leave} />
      {inside === "hut" && <HutView key={hut} ownerId={hut!} me={me} refresh={refresh} onLeave={leave} />}
      {elsewhere}
    </>
  );
}

/** The town's buildings that are loaded with the game: the pub, then each workshop. */
const BUILDINGS = ["pub", ...KEEPER_HOUSES] as const;

/**
 * The pub and the workshops, all of them, kept for as long as the player is in town or out from it. They are made
 * one after another as the game opens, put away, behind the opening screen (render/preload.ts holds it up until
 * they are ready); the one the player is `inside`, if any, is on the screen.
 *
 * A browser that cannot compile shaders in the background (Firefox: see compilesAhead) would take several times as
 * long over that. There each building is made when it is first walked into, and kept from then on.
 */
function Buildings({ me, refresh, inside, onLeave }: { me: Me; refresh(): Promise<void>; inside: string | null; onLeave(): void }) {
  /** How many have been made so far. One more each turn of the page's loop, so the opening screen goes on moving between them. */
  const [made, setMade] = useState(0);
  const ahead = compilesAhead();
  /** The buildings walked into so far: kept, whether or not they were made with the game. */
  const [seen, setSeen] = useState<readonly string[]>([]);
  if (inside && !seen.includes(inside)) setSeen([...seen, inside]);
  useEffect(() => {
    if (!ahead || made >= BUILDINGS.length) return placesStaging(false);
    placesStaging(true);
    const next = setTimeout(() => setMade((n) => n + 1), 0);
    return () => clearTimeout(next);
  }, [made, ahead]);
  useEffect(() => () => placesStaging(false), []);
  return (
    <>
      {BUILDINGS.map((b, i) => {
        // (The one walked straight into, on a reload inside it, is made at once whatever its turn.)
        if (i >= made && inside !== b && !seen.includes(b)) return null;
        return b === "pub"
          ? <PubView key="pub" me={me} refresh={refresh} onLeave={onLeave} resting={inside !== "pub"} />
          : <KeeperView key={b} shop={b} me={me} refresh={refresh} onLeave={onLeave} resting={inside !== b} />;
      })}
    </>
  );
}
