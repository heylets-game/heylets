// Inside the smithy, the apothecary, the galley or the Chartmaker: a small room
// drawn by the same renderer as the pub and the huts, with the keeper at their
// work (Greta hammering at her anvil, Ansel stirring his cauldron, Gorm
// chopping at his block, Tilda holding a stone to her wheel). Walk up to them
// (or click them) and they put it down to talk to you, up close
// (useConversation); ask to see what they sell and do, and they are back at it
// while they deal with you (and the apothecary haggles). The door at the front leads back to
// the Harbor. Some rooms have someone else working in them too, at a spot of
// their own (`partners`): Hollis, the trader, at his counter in Charter &
// Trade, who is walked up to and talked to the same way and opens his own board.
//
// Unlike the pub, nobody else is in here: the room is this player's own copy
// and the walking is worked out in the browser (the rules are still
// packages/world/src/keepers.ts). Everything that costs anything goes
// through the server, as before.

import { useCallback, useEffect, useMemo, useRef, useState, useLayoutEffect } from "react";
import * as THREE from "three";
import { type HexPos } from "@heylets/core";
import { TOUCH_QUERY, useMedia } from "./useMedia";
import { useOwnLook } from "./ownLook";
import { KEEPER_PLACES, dealerTalk, fittingHexes, keeperPath, keeperRoom, keeperTalk, keeperWallPieces, outfitOf, type Conversation, type KeeperHouse, type KeeperPartner } from "@heylets/world";
import { api, type ApothecaryView, type GalleyView, type Me, type SmithyView } from "./api";
import { useAudioScene } from "./audio/useAudioScene";
import { InventoryScreen } from "./InventoryScreen";
import { toOwned } from "./items";
import { Logbook } from "./Logbook";
import { OptionsMenu } from "./OptionsMenu";
import { DOOR, LEAVE, TALK } from "./ui/menuIcons";
import { TopBar } from "./ui/TopBar";
import { audio } from "./audio/engine";
import { SpellFx } from "./render/SpellFx";
import { WorldRenderer, hexToWorld, type RenderState } from "./render/WorldRenderer";
import { withLook } from "./render/sprites";
import { TileAction } from "./TileAction";
import { HudBar } from "./ui/Hud";
import { ApothecaryKeeperPanel, GalleyKeeperPanel } from "./works/KeeperPanels";
import { SmithyKeeperPanel } from "./works/SmithyPanel";
import { ChartmakerKeeperPanel } from "./works/ChartmakerPanel";
import { DealerPanel, type DealerTab } from "./board/DealerPanel";
import { useConversation } from "./useConversation";
import "./hut.css";
import "./pub.css";

const same = (a: HexPos, b: HexPos) => a.q === b.q && a.r === b.r;

/** What each kind of partner's business is: the word with them, and what the room says they do. A new kind is a line here and its panel below. */
const PARTNER_DEALS: Record<KeeperPartner["deals"], { talk: () => Conversation; does: string }> = {
  materials: { talk: dealerTalk, does: "buys and sells materials, and has supply contracts" },
};
const partnerTalk = (p: KeeperPartner) => PARTNER_DEALS[p.deals].talk();

/**
 * `resting`: the player is somewhere else, and the shop is kept, built but put away: not drawn, its keeper not
 * heard, none of its panels up. It is made that way with the game (App's Buildings), so that walking in is at once.
 */
export function KeeperView({ shop, me, refresh, onLeave, resting = false }: { shop: KeeperHouse; me: Me; refresh(): Promise<unknown>; onLeave(): void; resting?: boolean }) {
  const finger = useMedia(TOUCH_QUERY);
  useAudioScene("hut", !resting);
  const born = useRef(resting);
  const away = useRef(resting);
  away.current = resting;
  const place = KEEPER_PLACES[shop];
  const { keeper } = place;
  const partners = useMemo(() => place.partners ?? [], [place]);
  const room = useMemo(() => keeperRoom(shop), [shop]);
  const door = useMemo(() => room.pois.find((p) => p.kind === "door")!.pos, [room]);
  const c = me.character!;
  const you = me.player.id;

  const mount = useRef<HTMLDivElement>(null);
  const renderer = useRef<WorldRenderer | null>(null);
  const [hover, setHover] = useState<HexPos | null>(null);
  /** Where you stand. You come in at the door. */
  const [pos, setPos] = useState<HexPos>(door);
  const posRef = useRef(pos);
  posRef.current = pos;

  /**
   * The shop as the server has it: what is for sale, what your gear would cost to work, and what you hold. The
   * Chartmaker has none: it sells from no stock, nobody had to build it, and what you carry is in `me`.
   */
  const [view, setView] = useState<ApothecaryView | SmithyView | GalleyView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const reload = useCallback(
    () => (shop === "chartmaker" ? Promise.resolve() : (shop === "apothecary" ? api.apothecary() : shop === "smithy" ? api.smithy() : api.galley()).then(setView, (e: Error) => setLoadError(e.message))),
    [shop],
  );
  useEffect(() => {
    void reload();
  }, [reload]);

  /** What you are wearing, for how you are drawn. */
  const worn = useMemo(() => withLook(outfitOf(me.inventory.map(toOwned).filter((i) => i.equipped)), c.appearance), [me.inventory, c.appearance]);
  // Drawn in what the bag shows while a change of gear is on its way; otherwise in what the pack says is worn.
  const outfit = useOwnLook(worn)!;

  const scene = useMemo<RenderState>(
    () => ({
      code: shop,
      you,
      map: room,
      heroes: [
        // (In the room even while it is put away, standing at the door: so the room is drawn once, unseen, with
        // you in it, and walking in has no figure to make.)
        { id: you, classId: c.class_id, pos, label: c.name, outfit, level: c.level, xp: c.xp },
        // The keeper stands among their work and is drawn like anyone else.
        { id: keeper.id, classId: keeper.look, pos: place.keeperPos, label: keeper.name },
        // And anyone who works here with them, at their own spot.
        ...partners.map((p) => ({ id: p.keeper.id, classId: p.keeper.look, pos: p.pos, label: p.keeper.name })),
      ],
      freeRoam: true,
      indoors: true,
      // Every keeper keeps the lamp out and the shop dim, lit in pools with dark between: the apothecary by candles,
      // the cauldron's fire and the green glow of the brew; the smithy by the forge, a lantern and a candle; the
      // galley by the range's fire, and candles and a lantern round the walls; the Chartmaker by the work lamp on the
      // wheel's bench, candles, and the blue of the charters in their case.
      lampOff: true,
      gloom: true,
      // Each shop's walls dressed to its trade: rough stone and sooted timber; green wainscot and old printed paper;
      // oxblood boards, a row of tiles and limewash; slate-blue boards under plaster stencilled with cut stones.
      walls: shop,
      // A forge stands on stone: the smithy is flagged; the apothecary and the galley keep their boards.
      floor: shop === "smithy" ? "flags" : "planks",
      props: [
        ...place.fittings.map((f) => ({ id: f.id, model: f.model, pos: { q: f.q, r: f.r }, facing: f.facing, x: f.x, z: f.z, angle: f.angle, flush: f.flush, covers: f.covers ? fittingHexes(f) : undefined })),
        // What hangs on the walls (the smith's weapons), each on its wall hex's side facing the room.
        ...keeperWallPieces(shop).map((w) => ({ id: w.id, model: w.model, pos: w.pos, facing: w.side, mount: true, x: 0, y: w.y })),
      ],
    }),
    [shop, you, room, c.class_id, c.name, c.level, c.xp, pos, outfit, keeper, place, partners],
  );
  const latest = useRef(scene);
  latest.current = scene;

  /** Walk to a hex, if there is a way there. The renderer plays the walk once React has moved you. */
  const walk = useRef((_to: HexPos) => {});
  walk.current = (to) => {
    const path = keeperPath(shop, room, posRef.current, to);
    if (!path) return;
    setPos(path[path.length - 1]);
    queueMicrotask(() => renderer.current?.playEvents([{ t: "moved", heroId: you, path }]));
  };

  useEffect(() => {
    const r = new WorldRenderer(mount.current!, {
      // Clicking the keeper (or a partner) walks you up to stand in front of them.
      onHexClick: (to) => {
        const partner = partnerOn.current(to);
        if (partner) return talkTo.current(partner);
        return same(to, place.keeperPos) ? talkTo.current() : walk.current(to);
      },
      onHover: setHover,
    }, { resting: born.current });
    renderer.current = r;
    // (Before the room is built: its lights are part of what the room's shaders are compiled for.)
    const sparks = new SpellFx(r);
    r.setState(latest.current);
    // The keeper at their work the whole time, you there or not: Greta's hammer rings on the anvil about once a
    // second, with a spray of sparks off the work as it lands; Ansel goes round and round his cauldron; Gorm's
    // cleaver comes down on his block, the same blow as the hammer's with an edge on it, and a thump for a ring.
    const { how } = place.work;
    const piece = place.fittings.find((f) => f.id === place.work.fitting)!;
    const spot = hexToWorld(piece);
    const at = { x: spot.x + (piece.x ?? 0) + (place.work.spot?.x ?? 0), z: spot.z + (piece.z ?? 0) + (place.work.spot?.z ?? 0) };
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const later = (fn: () => void, ms: number) => {
      const t = setTimeout(() => {
        timers.delete(t);
        fn();
      }, ms);
      timers.add(t);
    };
    // A blow about once a second; a stir runs half a minute, asked again just before it ends. Holding a stone to
    // the wheel is the same going round and round as a stir; peering over a chart is as long, the glass going round.
    const round = how === "stir" || how === "grind" || how === "peer";
    const beat = round ? 29_000 : how === "chop" ? 1300 : 1150;
    const go = () => {
      // Nobody is in to see or hear it, or they have put it down to talk to you: looked at again in a second.
      if (away.current || chatting.current) return later(go, 1000);
      const wait = r.work(keeper.id, how === "peer" ? "peer" : round ? "stir" : "hammer", at);
      if (!round && wait > 0) {
        later(() => {
          // Off the work on the anvil's face, which stands on the floor (its top, not 0). A cleaver strikes no sparks.
          if (how === "hammer") sparks.burst(new THREE.Vector3(at.x, r.floorTop() + 0.47, at.z), "#ffb84a", 7);
          audio.play(how === "hammer" ? "gather.pick" : "gather.chop", { at });
        }, wait * 1000);
      }
      // Now and then a breath between blows, so it is not a metronome (the cook stops to line up the next fish
      // more often than the smith stops at all). A stir just goes round and round.
      later(go, round ? beat : beat + (Math.random() < (how === "chop" ? 0.35 : 0.2) ? 900 : Math.random() * 200));
    };
    later(go, 600);
    return () => {
      for (const t of timers) clearTimeout(t);
      sparks.dispose();
      r.dispose();
      renderer.current = null;
    };
  }, [place, keeper]);
  useEffect(() => {
    renderer.current?.setState(scene);
  }, [scene]);
  // Put away as the player leaves (a layout effect: before the next place's view is made, in the same pass), back
  // at the door for next time, with the bag and the book shut.
  useLayoutEffect(() => {
    if (!resting) return;
    renderer.current?.setResting(true);
    setHover(null);
    setPos(door);
    // Stood there, not walked there: an empty walk stops whatever walk was under way.
    queueMicrotask(() => renderer.current?.playEvents([{ t: "moved", heroId: you, path: [] }]));
    setBag(false);
    setBook(false);
    talk.close();
    setShopOpen(false);
    setPartnerDeal(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resting, door, you]);
  // And brought back as they walk in, fading in over where they came from (render/handover.ts), with the shop
  // read again: what it sells and what your gear would cost to work may have changed.
  useEffect(() => {
    if (resting) return;
    renderer.current?.setResting(false);
    void reload();
  }, [resting, reload]);

  const atDoor = same(pos, door);
  const atKeeper = same(pos, place.stand);
  /** The partner whose spot you stand in front of, if any. */
  const atPartner = partners.find((p) => same(pos, p.stand)) ?? null;
  /** The partner on a hex (their own, or the one in front of them), for a click. */
  const partnerOn = useRef((_at: HexPos): KeeperPartner | undefined => undefined);
  partnerOn.current = (at) => partners.find((p) => same(at, p.pos) || same(at, p.stand));
  const open = shop === "chartmaker" || !!view?.built;
  /** Their panel was asked for (from the conversation); stepping away puts it away. */
  const [shopOpen, setShopOpen] = useState(false);
  /** A partner's board (Hollis's trading or his contracts), asked for from a word with him. */
  const [partnerDeal, setPartnerDeal] = useState<DealerTab | null>(null);
  const talk = useConversation({
    world: renderer,
    you,
    at: pos,
    onOpen: (what) => {
      if (what === "shop") setShopOpen(true);
      else if (what === "trade" || what === "contracts") setPartnerDeal(what);
    },
    panelOpen: shopOpen || !!partnerDeal,
    closePanels: () => {
      setShopOpen(false);
      setPartnerDeal(null);
    },
  });
  /** Talking: the keeper has put their work down. */
  const chatting = useRef(false);
  chatting.current = !!talk.active;
  /** Walk up to the keeper (or a partner), or, there already, talk. */
  const talkTo = useRef((_p?: KeeperPartner) => {});
  talkTo.current = (p) => {
    const stand = p ? p.stand : place.stand;
    if (!same(posRef.current, stand)) return walk.current(stand);
    talk.begin(p ? partnerTalk(p) : keeperTalk(shop));
  };
  // Walking up to the keeper: they turn to talk (or, with the shop not built, only a word of greeting). Walking away puts the panel away.
  useEffect(() => {
    if (!atKeeper) return setShopOpen(false);
    if (open) talk.begin(keeperTalk(shop));
    else renderer.current?.say(keeper.id, keeper.hello);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [atKeeper, keeper, shop]);
  // And up to a partner: a word with them; walking away puts their board away.
  useEffect(() => {
    if (!atPartner) return setPartnerDeal(null);
    talk.begin(partnerTalk(atPartner));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [atPartner]);
  const say = useCallback((text: string) => renderer.current?.say(keeper.id, text), [keeper]);
  /** Dealing with the keeper: their panel is up, and the hotbar is put away so the list has the screen. */
  const dealing = open && atKeeper && shopOpen;
  /** Dealing with a partner, their board up. */
  const partnerDealing = !!atPartner && !!partnerDeal;
  // Done with the panel: back to talking to them (the camera never left).
  const panel = { reload, refresh, onSay: say, onDone: () => setShopOpen(false) };
  // While dealing, the camera brings the keeper clear of the panel so you can watch them work: to the right of it
  // on a wide screen (the panel is on the left), above it on a phone (it is docked along the bottom). Stepping
  // away puts the camera back on the middle of the room.
  useEffect(() => {
    const r = renderer.current;
    // (In a conversation the camera is the conversation's.)
    if (!r || talk.active) return;
    const k = partnerDealing && atPartner ? atPartner.pos : place.keeperPos;
    const phone = typeof matchMedia === "function" && matchMedia("(max-width: 760px)").matches;
    r.lookAt(dealing || partnerDealing ? (phone ? { q: k.q - 2, r: k.r + 3 } : { q: k.q - 1, r: k.r }) : place.look ?? { q: place.keeperPos.q, r: place.keeperPos.r + 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dealing, partnerDealing, atPartner, place, !!talk.active]);

  const [bag, setBag] = useState(false);
  const [book, setBook] = useState(false);
  // The bag can change what is carried (and so what the smith can work on): read the shop again when it shuts.
  const closeBag = () => {
    setBag(false);
    void reload();
  };

  const hoverPartner = hover && partners.find((p) => same(hover, p.pos) || same(hover, p.stand));
  const tip = !hover ? null
    : hoverPartner ? (same(hover, hoverPartner.pos) ? `${hoverPartner.keeper.name}, ${hoverPartner.keeper.trade}. Click to walk up: ${PARTNER_DEALS[hoverPartner.deals].does}.` : `Where you stand to deal with ${hoverPartner.keeper.short}`)
    : same(hover, place.keeperPos) ? `${keeper.name}, ${keeper.trade}. Click to walk up and talk.`
    : same(hover, place.stand) ? `Where you stand to deal with ${keeper.short}`
    : same(hover, door) ? "The door back to the Harbor"
    : null;
  const refused = loadError ?? (view && !view.built ? `The crew has not built ${place.title.toLowerCase()} yet. It is a crew project at the works.` : null);

  // Put away: only the stage is kept, with the view built on it. (The stage is keyed, here and below, so it is the
  // same element either way and keeps its canvas.)
  if (resting) return <div className={`run hut-view keeper-view keeper-view-${shop}`} style={{ display: "none" }}><div key="stage" className="stage" ref={mount} /></div>;
  return (
    <div className={`run hut-view keeper-view keeper-view-${shop}`}>
      <div key="stage" className="stage" ref={mount} />

      {dealing && (shop === "chartmaker"
        ? <ChartmakerKeeperPanel me={me} refresh={refresh} onSay={say} onDone={panel.onDone} />
        : shop === "apothecary" ? <ApothecaryKeeperPanel view={view as ApothecaryView} setView={setView} {...panel} />
        : shop === "smithy" ? <SmithyKeeperPanel me={me} view={view as SmithyView} setView={setView} {...panel} />
        : <GalleyKeeperPanel onDone={panel.onDone} />)}
      {partnerDealing && <DealerPanel tab={partnerDeal!} refresh={refresh} onClose={() => setPartnerDeal(null)} />}

      {/* Put away while dealing with the keeper, as at the pub's game tables: the panel has the screen, and its own
          way back ("Step away"). It comes back as you step away. */}
      {talk.node}

      {/* The room's name on its sign in the top left, what to do here behind its knob, and the ways to talk and to
          leave. Put away with the bottom bar. */}
      {!dealing && !partnerDealing && !talk.active && (
        <TopBar
          sign
          title={place.title}
          help={<>{finger ? "Tap" : "Click"} {keeper.short} to walk up: {shop === "chartmaker" ? "have charters drawn up and worked, or sell gems." : shop === "galley" ? "he has nothing to sell." : shop === "smithy" ? "have gear raised, or a new piece made." : "buy, brew, or haggle."}{partners.map((p) => ` ${p.keeper.short}, at the counter, ${PARTNER_DEALS[p.deals].does}.`).join("")}</>}
          items={[
            ...(refused ? [] : [
              { key: "keeper", label: `Talk to ${keeper.short}`, icon: TALK, title: `Walk up to ${keeper.name}, ${keeper.trade}`, primary: !atPartner && !atDoor, run: () => talkTo.current() },
              ...partners.map((p) => ({ key: p.keeper.id, label: `Talk to ${p.keeper.short}`, icon: TALK, title: `Walk up to ${p.keeper.name}, ${p.keeper.trade}`, primary: atPartner === p, run: () => talkTo.current(p) })),
            ]),
            { key: "leave", label: "Leave", icon: DOOR, title: "Leave: back to the Harbor", primary: atDoor, run: onLeave, end: true },
          ]}
          className="keeper-top"
        />
      )}
      {!dealing && !partnerDealing && !talk.active && <HudBar
        me={me}
        onBag={() => (bag ? closeBag() : setBag(true))}
        onBook={() => setBook(true)}
        menu={
          <OptionsMenu
            title={place.title}
            subtitle={me.crew?.name}
            actions={[{ label: "Leave", icon: LEAVE, run: onLeave }]}
            reset={{
              to: "the door",
              run: () => {
                setPos(door);
                queueMicrotask(() => renderer.current?.playEvents([{ t: "moved", heroId: you, path: [] }]));
                renderer.current?.lookAt(door);
              },
            }}
          />
        }
      />}
      {bag && <InventoryScreen key={me.player.id} me={me} refresh={refresh} onClose={closeBag} onLogbook={() => { closeBag(); setBook(true); }} />}
      {book && <Logbook key={me.player.id} me={me} refresh={refresh} onClose={() => setBook(false)} />}
      {atDoor && !refused && <TileAction renderer={renderer} pos={pos} unitId={you} label="Leave" run={onLeave} />}

      {tip && <div className="tip">{tip}</div>}
      {refused && (
        <div className="hut-refused panel">
          <p>{refused}</p>
          <button className="primary" onClick={onLeave}>Back to the Harbor</button>
        </div>
      )}
    </div>
  );
}
