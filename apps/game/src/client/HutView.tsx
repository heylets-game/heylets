// Inside a hut: a small room drawn by the same renderer as the Harbor, where
// everyone present sees each other and the furniture.
//
// Clicking a piece uses it: the owner rests in their bed, opens their
// chests and changes their look at their wardrobe (ChangeLook), and anyone can warm up at a fire, read a shelf or look at the rest
// (useOf in hutroom.ts). The hero walks over first, and while they stand
// beside something usable its action floats over their head (TileAction).
//
// The bar across the top (ui/TopBar.tsx) holds the hut's panels as drops
// (the Hut itself, Craft, and while decorating Storage and the walls and
// floor), Decorate, the lamp and the door.
//
// Decorating is a mode of its own, the owner's alone ("Decorate" in the top
// bar): Storage, picking pieces up, setting them down, turning them, putting
// them away. There, clicking a piece selects it, and it stays selected (ringed,
// its buttons in the strip over the hero's bar) until its X is pressed or
// another piece is clicked: turned where it stands, moved (carried to a new
// spot, and still selected once it is set down), put away or opened. Leaving
// the mode lets go of it.

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { FISH, formatLength, formatWeight } from "@heylets/world";
import { TOUCH_QUERY, useMedia } from "./useMedia";
import type { FishStock } from "./api";
import { catchIcon } from "./render/catchArt";
import { units } from "./units";
import { useAudioScene } from "./audio/useAudioScene";
import type { HexPos } from "@heylets/core";
import { DEFAULT_APPEARANCE, FURNISHINGS, type PublicHero, besideHexes, coveredHexes, hutPath, isBeside, useOf, useProblem, type FurnishingUse, craftProblem, footprintCentre, furnitureSellPrice, sellFurnitureProblem, floorLook, wallLook, footprintOf, hexCentre, hexSpan, hutDoor, hutRoom, hutTier, isFlat, isMounted, isSmall, nextHutTier, placeProblem, placedFurnishings, poiAt, smallPlaceProblem, turnOf, upgradeProblem, wallPlaceProblem, wrapAngle, type Furnishing } from "@heylets/world";
import { api, type Hut, type Me } from "./api";
import { ChangeLook, LOOK_CHANGED } from "./ChangeLook";
import { ChatInput } from "./ChatInput";
import { CrewRoster } from "./CrewRoster";
import { DragPanel } from "./DragPanel";
import { TopBar, type TopBarItem } from "./ui/TopBar";
import { OptionsMenu } from "./OptionsMenu";
import { LEAVE } from "./ui/menuIcons";
import { HudBar, HudCorner } from "./ui/Hud";
import { InventoryScreen } from "./InventoryScreen";
import { Logbook } from "./Logbook";
import { CostChips, ResourceChips } from "./hutDrops";
import { TileAction } from "./TileAction";
import { ICON, type ToolAction } from "./hutTools";
import { PixelIcon } from "./PixelIcon";
import { WorldRenderer, type PlaceTarget, type RenderState } from "./render/WorldRenderer";
import { HeroSheet, useHeroSheet } from "./HeroSheet";
import { useHut } from "./useHut";
import { FinishPicker } from "./FinishPicker";
import "./hut.css";
import { blurb, label } from "./labels";
import { ThingIcon, furnishingIcon } from "./thingIcons";
import { xpEvents } from "./xpEvents";

const same = (a: HexPos, b: HexPos) => a.q === b.q && a.r === b.r;
/** What there is to build with at home: the pack's materials and everything in the hut's chests (the server spends from both here). */
function homeStock(hut: { resources: Record<string, number | undefined>; stash: { kind: string; qty: number }[] }) {
  const all: Record<string, number | undefined> = { ...hut.resources };
  for (const s of hut.stash) all[s.kind] = (all[s.kind] ?? 0) + s.qty;
  return all;
}
const defOf = (f: Furnishing) => FURNISHINGS[f.defId];
/**
 * A snapped turn: furniture in quarter turns, square to the room's straight walls; a small thing in twenty-fourths
 * (15°). (A piece set down at one of the hex's old sixth turns goes to the nearest quarter the next time it is turned.)
 */
const snapStep = (defId: string) => (isSmall(defId) ? Math.PI / 12 : Math.PI / 2);
/** A free turn's step from a key or a toolbar button: 5°. */
const FINE = Math.PI / 36;
/** The next snapped turn from `angle` in direction `dir`: an angle between notches goes to the nearest one that way. */
function snapTurn(angle: number, dir: 1 | -1, step: number): number {
  const at = angle / step;
  const near = Math.round(at);
  const from = Math.abs(at - near) < 1e-3 ? near : dir > 0 ? Math.floor(at) : Math.ceil(at);
  return wrapAngle((from + dir) * step);
}
/** Turning snaps to notches unless switched off; the choice is remembered on this device. */
const SNAP_KEY = "hut.snap";
const readSnap = () => {
  try {
    return localStorage.getItem(SNAP_KEY) !== "off";
  } catch {
    return true;
  }
};

/** What a piece can do, as short tags under its name. */
function tags(defId: string): string[] {
  const def = FURNISHINGS[defId];
  if (!def) return [];
  const out: string[] = [];
  if (def.size === "small") out.push("small");
  if (def.mount) out.push("wall");
  if (def.flat) out.push("rug");
  if (hexSpan(defId) > 1) out.push(`${hexSpan(defId)} hexes`);
  if (def.light) out.push(def.light === "fire" ? "fire" : "light");
  if (def.surface) out.push("top");
  if (def.storage) out.push(`holds ${def.storage}`);
  if (def.kind === "trophy") out.push("trophy");
  return out;
}

/** Everything that can be crafted, starter recipes first. */
const RECIPES = Object.values(FURNISHINGS).filter((f) => f.recipe).sort((a, b) => Number(!!a.needsBlueprint) - Number(!!b.needsBlueprint));

/** What a use is called, on the button over the hero's head and in the tooltip. */
const USE_VERB: Record<FurnishingUse, string> = { rest: "Rest", open: "Open", dress: "Change look", warm: "Warm up", read: "Read", sit: "Sit", look: "Look" };
/** Which use wins when the hero stands beside several things at once. */
const USE_ORDER: FurnishingUse[] = ["rest", "open", "dress", "warm", "read", "sit"];

/** Which panel a message belongs in. */
type Where = "storage" | "craft" | "hut" | "box";

export function HutView({ ownerId, me, refresh, onLeave }: { ownerId: string; me: Me; refresh(): Promise<unknown>; onLeave(): void }) {
  const finger = useMedia(TOUCH_QUERY);
  const tapWord = finger ? "Tap" : "Click";
  useAudioScene("hut");
  const mount = useRef<HTMLDivElement>(null);
  const renderer = useRef<WorldRenderer | null>(null);
  const [hover, setHover] = useState<HexPos | null>(null);
  /** The furnishing selected while decorating: its buttons show until it is let go (X), whether or not it is being carried. */
  const [selected, setSelected] = useState<number | null>(null);
  /** The selected furnishing, while it is carried to be put down on the next spot clicked. */
  const [holding, setHolding] = useState<number | null>(null);
  /**
   * Whether this player has put the hanging lamp out, for mood light from the
   * room's own candles, lanterns and fires. Each player's own view, remembered per hut.
   */
  const lampKey = `gq.hutLamp.${ownerId}`;
  /** Your gathering stamina, and when you may next rest: bolts on your plate, and the owner's Rest button. Read on the way in and after each rest. */
  const [stamina, setStamina] = useState<Awaited<ReturnType<typeof api.gather>> | null>(null);
  useEffect(() => {
    void api.gather().then(setStamina, () => setStamina(null));
  }, []);
  const [lampOff, setLampOff] = useState(() => {
    try {
      return localStorage.getItem(lampKey) === "off";
    } catch {
      return false;
    }
  });
  const toggleLamp = () =>
    setLampOff((off) => {
      try {
        localStorage.setItem(lampKey, off ? "on" : "off");
      } catch {
        // Storage is off: the choice lasts until the page closes.
      }
      return !off;
    });
  /** How the carried piece is turned, in radians. */
  const [turn, setTurn] = useState(0);
  /** Whether turning snaps to notches (quarter turns, or 15° for small things). Alt flips it while held. */
  const [snap, setSnap] = useState(readSnap);
  const toggleSnap = () =>
    setSnap((on) => {
      try {
        localStorage.setItem(SNAP_KEY, on ? "off" : "on");
      } catch {
        // Private browsing: it is only forgotten.
      }
      return !on;
    });
  /** A placed piece being turned: shown at once, sent once the turning stops. */
  const [turning, setTurning] = useState<{ id: number; angle: number } | null>(null);
  /** The prop under the pointer, for its tooltip. */
  const [hoverProp, setHoverProp] = useState<number | null>(null);
  const chatEnd = useRef<HTMLDivElement>(null);
  /** The container whose contents panel is open. */
  const [opened, setOpened] = useState<number | null>(null);
  /** The owner's materials, blueprints and gold. Re-read after anything is spent. */
  const [own, setOwn] = useState<Hut | null>(null);
  const [busy, setBusy] = useState(false);
  /** The stored piece whose Sell was clicked once: a second click sells it. */
  const [selling, setSelling] = useState<number | null>(null);
  /** Why the room (or the rules, before asking it) said no; shown for a few seconds. */
  const [refusal, setRefusal] = useState<string | null>(null);
  /** The last thing done or refused, shown in the panel it happened in. */
  const [note, setNote] = useState<{ where: Where; text: string; ok: boolean } | null>(null);
  const noteIn = (where: Where) => note && note.where === where ? <p className={note.ok ? "good" : "bad"}>{note.text}</p> : null;

  const hut = useHut(
    ownerId,
    (id, path) => renderer.current?.playEvents([{ t: "moved", heroId: id, path }]),
    (m) => renderer.current?.playEvents(xpEvents(m)),
    (id, text) => renderer.current?.say(id, text),
  );
  const { you, players, furnishings, canEdit, tier, owner, finish } = hut;
  /** Edit mode: the owner is decorating. Everything that changes the room happens only here; outside it a click uses a piece. */
  const [editing, setEditing] = useState(false);
  const decorating = canEdit && editing;
  /** The top bar's drop that is open (ui/TopBar.tsx): "hut", "craft", "storage" or "finish". */
  const [drop, setDrop] = useState<string | null>(null);
  /** The Mounted Fish whose fish is being chosen. */
  const [hanging, setHanging] = useState<number | null>(null);
  /** A piece to use once the hero has walked over to it. */
  const [pending, setPending] = useState<number | null>(null);
  /** Use a placed piece: walk over to it first if need be. Set further down, where everything it needs is known. */
  const usePiece = useRef<(id: number) => void>(() => {});
  const room = useMemo(() => (tier === null ? null : hutRoom(tier)), [tier]);
  const placed = useMemo(() => placedFurnishings(furnishings), [furnishings]);
  // Boats are kept at the pier, not in the hut.
  const boats = furnishings.filter((f) => defOf(f)?.kind === "vessel");
  const stored = furnishings.filter((f) => f.q === null && f.inId === null && defOf(f)?.kind !== "vessel");
  const storedBig = stored.filter((f) => !isSmall(f.defId) && !isMounted(f.defId));
  const storedWall = stored.filter((f) => isMounted(f.defId));
  const storedSmall = stored.filter((f) => isSmall(f.defId));
  const held = furnishings.find((f) => f.id === holding) ?? null;
  const chosen = furnishings.find((f) => f.id === selected) ?? null;

  const scene = useMemo<RenderState | null>(() => {
    if (!you || !room) return null;
    return {
      code: `hut:${ownerId}:${tier}`,
      you,
      map: room,
      heroes: players.map((p) => {
        // Lying on their bed after a rest, until they walk off (HutRoom's lie_down).
        const bed = p.bed !== undefined ? placed.find((f) => f.id === p.bed) : undefined;
        // In the middle of the bed: for a long one, between the hexes it covers rather than on its anchor.
        const pillow = bed && footprintCentre(bed.defId, bed, { x: bed.x, z: bed.z, angle: turnOf(bed) });
        const mid = bed && hexCentre(bed);
        const lying = bed && pillow && mid ? { pos: { q: bed.q, r: bed.r }, asleep: true, at: { x: pillow.x - mid.x, z: pillow.z - mid.z, y: 0.3 } } : { pos: p.pos };
        return { id: p.id, classId: p.classId, label: p.name, outfit: p.outfit, level: p.level, xp: p.xp, floorSit: !!p.sat, ...lying };
      }),
      freeRoam: true,
      indoors: true,
      // Papered and laid as the owner chose from Nell's finishes; bare walls and honey boards otherwise.
      ...(finish.wall && wallLook(finish.wall) ? { walls: { id: finish.wall, look: wallLook(finish.wall)! } } : {}),
      ...(finish.floor && floorLook(finish.floor) ? { floor: { id: finish.floor, look: floorLook(finish.floor)! } } : {}),
      lampOff,
      props: placed.map((f) => {
        const def = defOf(f);
        const small = isSmall(f.defId);
        const mount = def?.mount;
        const turned = turning?.id === f.id ? { facing: 0, angle: turning.angle } : { facing: f.facing, angle: f.angle };
        const fp = footprintOf(f.defId);
        return {
          id: f.id,
          model: def?.model ?? f.defId,
          pos: { q: f.q, r: f.r },
          ...(mount ? { facing: f.facing, angle: 0 } : turned),
          selected: f.id === selected,
          fish: f.fish ? { species: f.fish.species, mm: f.fish.mm } : undefined,
          small,
          mount: !!mount,
          flat: isFlat(f.defId),
          x: f.x,
          z: f.z,
          y: f.y,
          on: f.onId ?? undefined,
          surface: def?.surface,
          ring: mount ? Math.max(mount.w, mount.h) / 2 + 0.08 : Math.max(0.35, (fp.round ? fp.w : Math.hypot(fp.w, fp.d)) / 2 + 0.08),
          covers: !small && !mount && f.onId === null ? coveredHexes(f.defId, f, { x: f.x, z: f.z, angle: turnOf(turned) }) : undefined,
        };
      }),
      holding: held && decorating
        ? { model: defOf(held)?.model ?? held.defId, small: isSmall(held.defId), mount: defOf(held)?.mount, footprint: isSmall(held.defId) || defOf(held)?.mount ? undefined : footprintOf(held.defId), facing: 0, angle: turn }
        : null,
    };
  }, [ownerId, tier, room, players, you, placed, holding, held, decorating, turn, turning, lampOff, stamina, finish]);
  const latest = useRef(scene);
  latest.current = scene;
  const snapRef = useRef(snap);
  snapRef.current = snap;

  // The renderer is created once; its click handler reads the current state through this ref.
  const click = useRef<(pos: HexPos) => void>(() => {});
  click.current = (pos) => {
    const piece = placed.find((f) => same({ q: f.q, r: f.r }, pos) && (decorating || !isFlat(f.defId)));
    setPending(null);
    if (!decorating && piece) {
      usePiece.current(piece.id);
    } else if (decorating && holding !== null) {
      // While something is carried a click sets it down (`place`), so this is not reached; nothing to do if it is.
    } else if (decorating && piece) {
      // Decorating, a click on a piece selects it; on the selected one, picks it up to move it.
      choose(piece.id);
    } else {
      hut.send({ type: "move", to: pos });
    }
  };

  /** Why the carried piece may not go at `target`, by the same rules the server checks, or null if it may. */
  const whyNot = useRef<(target: PlaceTarget) => string | null>(() => null);
  whyNot.current = (target) => {
    if (!held || !room) return "Nothing is being carried.";
    const others = furnishings.filter((f) => f.id !== held.id);
    if (isSmall(held.defId)) {
      const spot = target.on !== undefined ? { on: Number(target.on), x: target.x, z: target.z, angle: turn } : { pos: target.pos, x: target.x, z: target.z, angle: turn };
      return smallPlaceProblem(room, others, held.defId, spot);
    }
    // Its own riders move with it.
    const rest = others.filter((f) => f.onId !== held.id);
    if (isMounted(held.defId)) {
      if (!target.wall) return "Point at a back or side wall.";
      return wallPlaceProblem(room, rest, held.defId, { pos: target.pos, side: target.wall.side, x: target.x, y: target.wall.y });
    }
    return floorTrouble(held, target.pos, { x: target.x, z: target.z, angle: turn }, rest);
  };
  /** Why a floor piece cannot stand at `spot`, by the rules and for anyone standing where it would go (see HutRoom). */
  const floorTrouble = (piece: Furnishing, pos: HexPos, spot: { x: number; z: number; angle: number }, rest: Furnishing[], turningInPlace = false): string | null => {
    if (!room) return "Nothing is being carried.";
    const problem = placeProblem(room, rest, piece.defId, pos, spot);
    if (problem) return problem;
    // A rug goes down under people's feet.
    if (isFlat(piece.defId)) return null;
    const covered = coveredHexes(piece.defId, pos, spot).filter((h) => !turningInPlace || !same(h, pos));
    return players.some((p) => covered.some((h) => same(h, p.pos))) ? "Someone is standing there." : null;
  };
  const place = useRef<(target: PlaceTarget) => void>(() => {});
  place.current = (target) => {
    if (!held) return;
    // A spot it cannot go: say why, and keep hold of it.
    const problem = whyNot.current(target);
    if (problem) return setRefusal(problem);
    if (target.wall) {
      hut.send({ type: "place", id: held.id, to: target.pos, facing: target.wall.side, x: target.x, y: target.wall.y });
    } else {
      hut.send({ type: "place", id: held.id, to: target.pos, x: target.x, z: target.z, angle: turn, ...(target.on !== undefined ? { on: Number(target.on) } : {}) });
    }
    setHolding(null);
  };

  // Turning a placed piece shows at once and is sent when the turning stops, so holding a key down is one save, not thirty.
  const sendTurn = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!turning) return;
    if (sendTurn.current) clearTimeout(sendTurn.current);
    sendTurn.current = setTimeout(() => {
      hut.send({ type: "rotate", id: turning.id, angle: turning.angle });
      sendTurn.current = null;
    }, 220);
  }, [turning]);
  // Once the room has the new turn (or said no), the piece is drawn from what it says again.
  useEffect(() => setTurning(null), [furnishings, hut.refused]);

  /**
   * Turn what is carried. Snapped, it goes to the next notch: a quarter turn
   * for furniture, 15° for a small thing. Free, it turns `by` radians
   * (5° unless said).
   */
  const turnBy = useRef<(dir: 1 | -1, free: boolean, by?: number) => void>(() => {});
  turnBy.current = (dir, free, by = FINE) => {
    if (held) {
      if (isMounted(held.defId)) return;
      return setTurn((from) => (free ? wrapAngle(from + dir * by) : snapTurn(from, dir, snapStep(held.defId))));
    }
    // Not carried: the selected piece turns where it stands, shown at once and sent when the turning stops.
    const piece = decorating ? placed.find((f) => f.id === selected) : undefined;
    if (!piece || isMounted(piece.defId)) return;
    const now = turning?.id === piece.id ? turning.angle : turnOf(piece);
    const angle = free ? wrapAngle(now + dir * by) : snapTurn(now, dir, snapStep(piece.defId));
    // Big pieces can be too long to turn where they stand: say so, and leave it as it is.
    if (!isSmall(piece.defId) && piece.onId === null) {
      const problem = floorTrouble(piece, piece, { x: piece.x, z: piece.z, angle }, furnishings.filter((f) => f.id !== piece.id && f.onId !== piece.id), true);
      if (problem) return setRefusal(problem);
    }
    setTurning({ id: piece.id, angle });
  };
  /** The wheel, while carrying: snapped, a notch per click (not too fast on a trackpad); free, as far as it moves. */
  const lastWheel = useRef(0);
  const wheelTurn = useRef<(dir: 1 | -1, amount: number, alt: boolean) => void>(() => {});
  wheelTurn.current = (dir, amount, alt) => {
    if (snap !== alt) {
      const now = performance.now();
      if (now - lastWheel.current < 90) return;
      lastWheel.current = now;
      turnBy.current(dir, false);
    } else {
      turnBy.current(dir, true, amount * (Math.PI / 18));
    }
  };
  const propClick = useRef<(id: number) => boolean>(() => false);
  propClick.current = (id) => {
    // Outside edit mode a rug is floor: a click on it walks there, like a click on bare boards.
    if (!decorating && isFlat(placed.find((f) => f.id === id)?.defId ?? "")) return false;
    if (!decorating) {
      setPending(null);
      usePiece.current(id);
      return true;
    }
    // While something is carried the click sets it down; otherwise it selects this piece (or moves the selected one).
    if (holding !== null) return false;
    choose(id);
    return true;
  };

  const heroSheet = useHeroSheet(me.player.id);

  /** The camera's rail, once the renderer is made: a phone's emote button goes in it (ChatInput). */
  const [rail, setRail] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const r = new WorldRenderer(mount.current!, {
      onHexClick: (pos) => click.current(pos),
      onHover: setHover,
      onPropClick: (id) => propClick.current(Number(id)),
      onPropHover: (id) => setHoverProp(id === null ? null : Number(id)),
      onPlace: (target) => place.current(target),
      canPlace: (target) => whyNot.current(target) === null,
      onTurnHeld: (dir, amount, alt) => wheelTurn.current(dir, amount, alt),
    });
    renderer.current = r;
    setRail(r.rail);
    if (latest.current) r.setState(latest.current);
    return () => {
      r.dispose();
      renderer.current = null;
    };
  }, []);
  useEffect(() => {
    if (scene) renderer.current?.setState(scene);
  }, [scene]);
  useEffect(() => {
    chatEnd.current?.scrollIntoView({ block: "end" });
  }, [hut.chat.length]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
      // By code as well as key: Alt with a bracket types another character on a Mac.
      const dir = e.code === "BracketLeft" || e.key === "[" ? -1 : e.code === "BracketRight" || e.key === "]" ? 1 : 0;
      if (e.key === "Escape") (setHolding(null), setSelected(null), setOpened(null));
      else if (dir) {
        e.preventDefault();
        turnBy.current(dir, snapRef.current === e.altKey);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Dev-only handle for driving the hut from the console or a test script.
  if (import.meta.env.DEV) (window as unknown as { __hut: unknown }).__hut = { hut, renderer };

  const mine = ownerId === me.player.id;
  /** Re-read the hut. Only the answer to the newest question is kept: an older one that comes back late would show a chest as it was. */
  const ownAsked = useRef(0);
  const loadOwn = () => {
    const asked = ++ownAsked.current;
    return api.hut().then((h) => { if (asked === ownAsked.current) setOwn(h); }, (e: Error) => setNote({ where: "storage", text: e.message, ok: false }));
  };
  useEffect(() => {
    if (mine) void loadOwn();
  }, [mine]);
  /** Craft or upgrade: the server decides, then the panel re-reads what is left. */
  const spend = async (where: Where, fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setNote(null);
    try {
      // Crafting pays a little Harbor XP; say so after what was done.
      const xp = ((await fn()) as { xp?: { text?: string } } | undefined)?.xp?.text;
      setNote({ where, text: xp ? `${done} ${xp}` : done, ok: true });
    } catch (e) {
      setNote({ where, text: (e as Error).message, ok: false });
    } finally {
      await Promise.all([loadOwn(), refresh()]);
      setBusy(false);
    }
  };
  const bigger = tier === null ? null : nextHutTier(tier);
  const title = mine ? "Your hut" : owner ? `${owner.name}'s hut` : "A hut";
  const self = players.find((p) => p.id === you);
  const atDoor = !!self && !!room && poiAt(room, self.pos)?.kind === "door";
  const hoverPiece = (hoverProp !== null ? placed.find((f) => f.id === hoverProp) : undefined) ?? (hover ? placed.find((f) => same({ q: f.q, r: f.r }, hover) && f.onId === null && !isSmall(f.defId)) : undefined);
  /** Over a piece: what it is and gives, and outside edit mode what a click does (or whose it is). */
  const pieceTip = (f: Furnishing) => {
    const about = `${f.label}: ${blurb("furnishing", f.defId)}`;
    if (decorating) return about;
    const use = useOf(f.defId);
    const problem = useProblem(f.defId, canEdit, owner?.name);
    return problem ? `${about} ${problem}` : use === "look" ? about : `${about} Click to ${USE_VERB[use].toLowerCase()}.`;
  };
  const tip = hoverPiece ? pieceTip(hoverPiece) : hover && room && poiAt(room, hover)?.kind === "door" ? "The door" : null;
  /** Ticks once a minute while a rest is cooling down, so "rest again in" counts down. */
  const [clock, setClock] = useState(() => Date.now());
  const coolingUntil = stamina?.restReadyAt ?? 0;
  useEffect(() => {
    if (coolingUntil <= Date.now()) return;
    const t = setInterval(() => setClock(Date.now()), 15_000);
    return () => clearInterval(t);
  }, [coolingUntil]);
  const restIn = Math.max(0, Math.ceil((coolingUntil - clock) / 60_000));
  const tired = !!stamina && stamina.stamina.left < stamina.stamina.max;
  /** Why resting would do nothing right now, or null (the server has the last word). */
  const restBlocked = !stamina ? null : !tired ? "You are not tired. Rest after you have been out gathering." : restIn > 0 ? `You can rest again in ${restIn} min.` : null;
  /** A short note that fades: what a rest did, or why it did nothing. */
  const [notice, setNotice] = useState<{ text: string; ok: boolean; n: number } | null>(null);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);
  const [resting, setResting] = useState(false);
  /** The sea bag and the logbook, opened from the bottom bar. A chest always opens the bag beside it, whether or not it was asked for. */
  const [bag, setBag] = useState(false);
  const [book, setBook] = useState(false);
  /** At the wardrobe: the hero as they are now, for the look changer over the room. */
  const [dressing, setDressing] = useState<PublicHero | null>(null);
  // After a new look is saved (here or from the sheet): the hero again, and everyone in the room sees it.
  const lookSaved = useRef(() => {});
  lookSaved.current = () => {
    void refresh();
    hut.send({ type: "refresh" });
  };
  useEffect(() => {
    const onLook = () => lookSaved.current();
    window.addEventListener(LOOK_CHANGED, onLook);
    return () => window.removeEventListener(LOOK_CHANGED, onLook);
  }, []);
  /** Rest at home (the server checks the cooldown and that you are in your own hut). On a bed, lie down on it for everyone to see. */
  const restAtHome = async (bedId?: number) => {
    setResting(true);
    try {
      const res = await api.rest("hut");
      setStamina(res);
      setClock(Date.now());
      if (bedId !== undefined) hut.send({ type: "lie_down", id: bedId });
      setNotice({ text: `You wake rested: ${res.stamina.left} of ${res.stamina.max} outings.`, ok: true, n: Date.now() });
    } catch (e) {
      setNotice({ text: (e as Error).message, ok: false, n: Date.now() });
    } finally {
      setResting(false);
    }
  };
  /** Do what a piece does, standing beside it (or, for a look, from anywhere). */
  const doUse = useRef<(piece: Furnishing) => void>(() => {});
  doUse.current = (piece) => {
    const about = blurb("furnishing", piece.defId);
    const use = useOf(piece.defId);
    if (use === "rest") {
      if (restBlocked) return setNotice({ text: restBlocked, ok: false, n: Date.now() });
      void restAtHome(piece.id);
    } else if (use === "open") {
      setOpened(piece.id);
    } else if (use === "dress") {
      void api.hero(me.player.id).then(
        ({ hero }) => setDressing(hero),
        (e: Error) => setNotice({ text: e.message, ok: false, n: Date.now() }),
      );
    } else if (use === "warm") {
      setNotice({ text: `You warm your hands at the ${piece.label}. ${about}`, ok: true, n: Date.now() });
    } else if (use === "read") {
      setNotice({ text: `You leaf through the ${piece.label}. ${about}`, ok: true, n: Date.now() });
    } else if (use === "sit") {
      // A stool is walked onto: the walk ends on its hex, and whoever is on a stool's hex is drawn sitting on it.
      // A stool still in storage has no hex to walk to.
      if (!room || !self || piece.q === null || piece.r === null) return;
      const seat = { q: piece.q, r: piece.r };
      if (same(self.pos, seat)) return;
      if (players.some((p) => p.id !== self.id && same(p.pos, seat))) return setNotice({ text: `Someone is sitting on the ${piece.label}.`, ok: false, n: Date.now() });
      if (!hutPath(room, furnishings, self.pos, seat)) return setNotice({ text: `You cannot get to the ${piece.label}.`, ok: false, n: Date.now() });
      hut.send({ type: "move", to: seat });
    } else {
      setNotice({ text: `${piece.label}: ${about}`, ok: true, n: Date.now() });
    }
  };
  usePiece.current = (id) => {
    const piece = placed.find((f) => f.id === id);
    if (!piece || !room || !self) return;
    const use = useOf(piece.defId);
    // A visitor is told what it is and whose it is; the server would refuse them anyway.
    const problem = useProblem(piece.defId, canEdit, owner?.name);
    if (problem) return setNotice({ text: `${piece.label}: ${problem}`, ok: false, n: Date.now() });
    if (use === "look") return doUse.current(piece);
    // Sitting is the walk itself (doUse), from beside the stool or across the room: the same from the button over the head.
    if (use === "sit") return doUse.current(piece);
    // No walk across the room for a rest that will not happen.
    if (use === "rest" && restBlocked) return setNotice({ text: restBlocked, ok: false, n: Date.now() });
    if (isBeside(room, furnishings, piece, self.pos)) return doUse.current(piece);
    const routes = besideHexes(room, furnishings, piece)
      .map((h) => hutPath(room, furnishings, self.pos, h))
      .filter((r): r is HexPos[] => !!r)
      .sort((a, b) => a.length - b.length);
    if (routes.length === 0) return setNotice({ text: `You cannot get to the ${piece.label}.`, ok: false, n: Date.now() });
    hut.send({ type: "move", to: routes[0][routes[0].length - 1] });
    setPending(piece.id);
  };
  // Once the hero has walked over and stopped, use what they walked to. Given up after a while (a refused walk).
  useEffect(() => {
    if (pending === null) return;
    const piece = placed.find((f) => f.id === pending);
    if (!piece || !room || !self || !isBeside(room, furnishings, piece, self.pos)) return;
    // The walk is drawn frame by frame; a tab in the background barely draws, so do not wait on it for ever.
    const since = Date.now();
    const wait = setInterval(() => {
      if (renderer.current?.isWalking(self.id) && Date.now() - since < 3000) return;
      clearInterval(wait);
      setPending(null);
      doUse.current(piece);
    }, 80);
    return () => clearInterval(wait);
  }, [pending, self?.pos.q, self?.pos.r, placed, furnishings, room]);
  useEffect(() => {
    if (pending === null) return;
    const t = setTimeout(() => setPending(null), 10_000);
    return () => clearTimeout(t);
  }, [pending]);
  /** Lying on their bed after a rest: the bar and the button over their head wait until they get up. */
  const asleep = self?.bed !== undefined && placed.some((f) => f.id === self.bed);
  /** What the hero stands beside and may use, for the button over their head: the most useful first. */
  const besideUse = (() => {
    if (decorating || !room || !self || asleep || pending !== null) return null;
    const near = placed.filter((f) => useOf(f.defId) !== "look" && !useProblem(f.defId, canEdit) && isBeside(room, furnishings, f, self.pos));
    near.sort((a, b) => USE_ORDER.indexOf(useOf(a.defId)) - USE_ORDER.indexOf(useOf(b.defId)));
    const piece = near[0];
    if (!piece) return null;
    const use = useOf(piece.defId);
    return { piece, label: use === "open" ? `Open ${piece.label}` : USE_VERB[use] };
  })();
  /** Leave edit mode: whatever was being carried goes back where it was, as Cancel does. */
  const toggleEditing = () => {
    setHolding(null);
    setSelected(null);
    setPending(null);
    // Starting: Storage drops open on a computer, where it leaves the room in view; a phone opens it when asked.
    // Done: the drops that belong to decorating close.
    if (!editing && !matchMedia("(max-width: 760px), (max-height: 520px)").matches) setDrop("storage");
    else if (editing) setDrop((d) => (d === "storage" || d === "finish" ? null : d));
    setEditing((on) => !on);
  };
  /** The bar's Rest: to the bed if there is one placed, else right where you stand. */
  const bed = placed.find((f) => FURNISHINGS[f.defId]?.bed);
  const restFromBar = () => (bed ? usePiece.current(bed.id) : void restAtHome());

  /** Select a piece and pick it up to put it down somewhere (from storage, a chest, or the room); again, put it back. */
  const pick = (id: number) => {
    const piece = furnishings.find((f) => f.id === id);
    if (piece) setTurn(turning?.id === id ? turning.angle : turnOf(piece));
    setSelected(id);
    setHolding((h) => (h === id ? null : id));
    // Out of the way, so the room is in view to put it down.
    setDrop(null);
  };
  /** A click on a piece in the room while decorating: select it, or (already selected) pick it up to move it. */
  const choose = (id: number) => {
    if (selected === id) return pick(id);
    setHolding(null);
    setSelected(id);
    setDrop(null);
  };
  /** Let go of the selected piece: one being carried goes back where it was, as Escape does. */
  const letGo = () => (setHolding(null), setSelected(null));
  /** What is kept in or stands on a piece: a container must be empty before the stall takes it. */
  const contentsOf = (id: number) =>
    furnishings.filter((f) => f.inId === id || f.onId === id).length +
    (own?.stash.filter((s) => s.containerId === id).length ?? 0) +
    (own?.stowed.filter((g) => g.containerId === id).length ?? 0);
  /** Sell a stored piece back to the stall: the first click asks, the second sells. */
  const sell = (f: Furnishing) => {
    if (selling !== f.id) return setSelling(f.id);
    setSelling(null);
    if (holding === f.id) setHolding(null);
    if (selected === f.id) setSelected(null);
    setBusy(true);
    setNote(null);
    void api
      .sellFurniture(f.id)
      .then(({ gold }) => setNote({ where: "storage", text: `Sold the ${f.label} for ${gold} gold.`, ok: true }))
      .catch((e: Error) => setNote({ where: "storage", text: e.message, ok: false }))
      .finally(() => void Promise.all([loadOwn(), refresh()]).finally(() => setBusy(false)));
  };
  const box = opened !== null ? furnishings.find((f) => f.id === opened && defOf(f)?.storage) ?? null : null;
  // Opening a container re-reads what it holds, which may have changed since the panel last looked.
  useEffect(() => {
    if (mine && opened !== null) void loadOwn();
  }, [mine, opened]);
  // A container that is put away (or into another) closes.
  useEffect(() => {
    if (opened !== null && (!box || box.q === null)) setOpened(null);
  }, [opened, box]);
  // Outside edit mode a chest is used standing beside it: walking away closes it.
  const besideBox = !!box && !!room && !!self && isBeside(room, furnishings, box, self.pos);
  useEffect(() => {
    if (!decorating && opened !== null && box && !besideBox) setOpened(null);
  }, [decorating, opened, box, besideBox]);

  // A refusal from the room shows as a toast, and goes after a few seconds.
  useEffect(() => setRefusal(hut.refused), [hut.refused]);
  useEffect(() => {
    if (!refusal) return;
    const t = setTimeout(() => setRefusal(null), 4000);
    return () => clearTimeout(t);
  }, [refusal]);

  /** Buttons to turn a floor piece: to the next notch either way, and 5° either way, plus the snapping switch. */
  const turnTools = (defId: string): ToolAction[] => {
    const notch = isSmall(defId) ? "15°" : "a sixth";
    return [
      { key: "left", icon: "left", title: `Turn left ${notch} ( [ )`, run: () => turnBy.current(-1, false) },
      { key: "fine-left", icon: "fineLeft", title: "Turn left 5° (Alt + [ )", run: () => turnBy.current(-1, true) },
      { key: "fine-right", icon: "fineRight", title: "Turn right 5° (Alt + ] )", run: () => turnBy.current(1, true) },
      { key: "right", icon: "right", title: `Turn right ${notch} ( ] )`, run: () => turnBy.current(1, false) },
      { key: "snap", icon: "snap", title: snap ? `Snapping on: [ ], ] and Shift + wheel turn to the notches. ${tapWord} to turn freely.` : `Snapping off: [ ], ] and Shift + wheel turn freely. ${tapWord} to snap to the notches.`, active: snap, run: toggleSnap },
    ];
  };

  /** The carried piece where it stood in the room, if it was standing there (not just out of storage). */
  const from = held ? placed.find((f) => f.id === held.id) ?? null : null;
  /**
   * Put the carried piece back where it stood, keeping any turn it was given, and still selected; one out of storage
   * goes back there, and is let go.
   */
  const putBack = () => {
    if (!held) return;
    if (!from) return letGo();
    if (from && !isMounted(from.defId) && Math.abs(wrapAngle(turn - turnOf(from))) > 1e-4) {
      // Big pieces can be too long to turn where they stand: say so, and keep hold of it.
      if (!isSmall(from.defId) && from.onId === null) {
        const problem = floorTrouble(from, from, { x: from.x, z: from.z, angle: turn }, furnishings.filter((f) => f.id !== from.id && f.onId !== from.id), true);
        if (problem) return setRefusal(problem);
      }
      setTurning({ id: from.id, angle: turn });
    }
    setHolding(null);
  };
  /** The selected piece where it stands in the room, if it does (not one just out of storage). */
  const standing = chosen ? placed.find((f) => f.id === chosen.id) ?? null : null;
  /** What else can be done with the selected piece standing in the room: move it, open it, hang a fish on it, put it away. */
  const carryActions: ToolAction[] = [];
  if (standing && decorating) {
    if (!held) carryActions.push({ key: "move", icon: "move", label: "Move", title: "Move: pick it up and click where it should go (or click it again)", run: () => pick(standing.id) });
    if (defOf(standing)?.storage) carryActions.push({ key: "open", icon: "open", label: "Open", title: "Open: see what it holds", run: () => (letGo(), setOpened(standing.id)) });
    if (standing.defId === "mounted_fish") carryActions.push({ key: "fish", icon: "fish", label: "Fish", title: standing.fish ? "Change the fish, or take it down" : "Hang a fish from your trophy chest", run: () => (letGo(), setHanging(standing.id)) });
    const onTop = placed.filter((f) => f.onId === standing.id);
    const riders = onTop.length > 0 ? ` (and what stands on it: ${onTop.map((f) => f.label).join(", ")})` : "";
    carryActions.push({ key: "away", icon: "away", label: "Put away", title: `Put away: back into storage${riders}`, run: () => (hut.send({ type: "pick_up", id: standing.id }), letGo()) });
  }

  /** The game menu, for the bottom bar's cog (or the corner's, before the bar is up). */
  const menu = (
    <OptionsMenu
      title={title}
      subtitle={tier !== null ? hutTier(tier).name : undefined}
      actions={[{ label: "Leave", icon: LEAVE, run: onLeave }]}
      reset={hut.status !== "open" || tier === null ? undefined : {
        to: "the door",
        run: () => {
          hut.send({ type: "unstick" });
          renderer.current?.lookAt(hutDoor(tier));
        },
      }}
      resetBlocked="Waiting for the hut to connect."
    />
  );
  /** After a change of gear or a spend: the hut's own stock and the hero both. */
  const reloadAll = () => Promise.all([loadOwn(), refresh()]);
  /** The chest that is open, for its owner: it lies in the middle of the view, with the bag always open beside it. */
  const chestOpen = canEdit ? box : null;
  const bagOpen = bag || !!chestOpen;
  /** Shutting the bag shuts the chest with it. */
  const closeBag = () => {
    setBag(false);
    setOpened(null);
  };

  /** Storage: what is put away, to pick up and place (decorating only). */
  const storagePanel = (
    <div className="hut-storage">
      <p className="muted" title="Furniture goes anywhere inside a hex, wall pieces hang on the back and side walls, and small things go anywhere, or on a table, shelf, dresser or chest.">Pick a piece up, then {tapWord.toLowerCase()} in the room to set it down.</p>
      {noteIn("storage")}
      {stored.length === 0 && <p className="muted">Nothing in storage. Make something under Craft.</p>}
      {boats.length > 0 && <p className="muted">Tied up at the pier: {boats.map((b) => b.label).join(", ")}. Walk off the end of a pier to take it out.</p>}
      {[["Furniture", storedBig], ["On the walls", storedWall], ["Small things", storedSmall]].map(([heading, list]) => (list as Furnishing[]).length > 0 && (
        <div key={heading as string}>
          <h4>{heading as string}</h4>
          <ul className="hut-list">
            {(list as Furnishing[]).map((f) => (
              <li key={f.id} className="hut-stored">
                <button className={holding === f.id ? "selected" : ""} title={`${blurb("furnishing", f.defId)} Pick it up to place it.`} onClick={() => pick(f.id)}>
                  <ThingIcon icon={furnishingIcon(f.defId)} size={27} />{f.label}{tags(f.defId).filter((t) => t !== "small").map((t) => <span key={t} className="tag">{t}</span>)}
                </button>
                {mine && furnitureSellPrice(f.defId) !== null && (() => {
                  const problem = sellFurnitureProblem(f, contentsOf(f.id));
                  const asking = selling === f.id;
                  return (
                    <button
                      className={`small ${asking ? "danger" : ""}`}
                      disabled={busy || !!problem}
                      title={problem ?? `Sell it back to the market stall for ${furnitureSellPrice(f.defId)} gold, half what it costs there.`}
                      onClick={() => sell(f)}
                      onBlur={() => asking && setSelling(null)}
                    >
                      {asking ? `Sell for ${furnitureSellPrice(f.defId)}g?` : `Sell ${furnitureSellPrice(f.defId)}g`}
                    </button>
                  );
                })()}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );

  /** Craft: everything that can be made, and what it costs (the owner's). */
  const craftPanel = (
    <div className="hut-craft">
      {noteIn("craft")}
      {!own ? <p className="muted">Counting your materials…</p> : <>
        <ResourceChips resources={homeStock(own)} all />
        <ul className="hut-recipes">
          {RECIPES.map((def) => {
            const known = !def.needsBlueprint || own.blueprints.includes(def.id);
            const problem = craftProblem(def.id, own.blueprints, homeStock(own), tier ?? undefined);
            return (
              <li key={def.id} className={known ? "" : "locked"}>
                <div className="with-icon">
                  <ThingIcon icon={furnishingIcon(def.id)} size={36} />
                  <span className="grow">
                    <strong>{label("furnishing", def.id)}</strong>
                    <span className="muted"> · {known ? blurb("furnishing", def.id) : "Blueprint not found yet. Chests out on the maps hide them."}</span>
                    {def.minTier && tier !== null && tier < def.minTier && <span className="muted"> Needs a {hutTier(def.minTier).name}.</span>}
                  </span>
                </div>
                <div className="row">
                  <CostChips cost={def.recipe!} have={homeStock(own)} />
                  <span className="spacer" />
                  <button className="small primary" disabled={busy || !!problem} title={problem ?? (def.kind === "vessel" ? "Tied up at the pier when it is done" : "Goes into storage")} onClick={() => void spend("craft", () => api.craft(def.id), def.kind === "vessel" ? `${label("furnishing", def.id)} built. It is tied up at the pier: walk off the end of one to take it out.` : `${label("furnishing", def.id)} crafted. It is in storage.`)}>
                    Craft
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </>}
    </div>
  );

  /** The hut: how big it is, building the next size, and what is in the room. */
  const hutPanel = tier === null ? null : (
    <div className="hut-info">
      {noteIn("hut")}
      <p>{mine ? "Your hut" : `${owner?.name ?? "This"}'s hut`} is a <strong>{hutTier(tier).name}</strong>: a floor of {hutTier(tier).cols} by {hutTier(tier).rows}.</p>
      {canEdit && (!bigger ? <p className="muted">It is as big as huts get.</p> : !own ? <p className="muted">Counting your materials…</p> : <>
        <h4>Build the {bigger.name}</h4>
        <p className="muted">A floor of {bigger.cols} by {bigger.rows}, and a bigger building in the Harbor. Everything placed stays where it stands.</p>
        <div className="row">
          <CostChips cost={bigger.resources} have={homeStock(own)} gold={bigger.gold} haveGold={own.gold} />
        </div>
        {upgradeProblem(tier, own.gold, homeStock(own)) && <p className="muted">{upgradeProblem(tier, own.gold, homeStock(own))}</p>}
        <button className="primary" disabled={busy || !!upgradeProblem(tier, own.gold, homeStock(own))} onClick={() => void spend("hut", () => api.upgradeHut(), `Your hut is now a ${bigger.name}.`)}>
          Build the {bigger.name}
        </button>
      </>)}

      <h4>In the room</h4>
      {placed.length === 0 && <p className="muted">Nothing placed yet.</p>}
      <ul className="hut-list">
        {placed.map((f) => (
          <li key={f.id}>
            {decorating ? (
              <button className={holding === f.id ? "selected" : ""} title={`${blurb("furnishing", f.defId)} Pick it up to move it.`} onClick={() => {
                // Picked from the list, it may be off screen (a phone shows little of the room): bring it into view (pick closes the drop).
                pick(f.id);
                renderer.current?.lookAt({ q: f.q, r: f.r });
              }}>
                <ThingIcon icon={furnishingIcon(f.defId)} size={22} />{f.label}
              </button>
            ) : (
              <span className="with-icon" title={blurb("furnishing", f.defId)}><ThingIcon icon={furnishingIcon(f.defId)} size={22} />{f.label}</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );

  /**
   * While a piece is carried: how to put it down and turn it, and what else to do with it, in the strip over the hero's
   * bar at the bottom (as the Harbor's place buttons are), clear of the room. The ghost stays where it was aimed while
   * the pointer is on these, so a turn shows as it is made.
   */
  /** A button of the selected piece's bar: its icon, and its word where it has one. */
  const barButton = (t: ToolAction, cls = "") => (
    <button key={t.key} className={`${cls} ${t.label ? "hc-labelled" : ""}`} title={t.title} aria-label={t.title} onClick={t.run}>
      <PixelIcon rows={ICON[t.icon]} />
      {t.label && <span>{t.label}</span>}
    </button>
  );
  const choosing = !!chosen && decorating;
  const turnHint = finger ? "Turn it with the buttons here." : `[ and ] or Shift + wheel turn it${snap ? " to the notches; hold Alt to turn freely" : " freely; hold Alt to snap"}.`;
  /** The selected piece's name, and a line under it saying what to do with it now. */
  const carryText = !chosen ? null : (
    <span className="hc-name" title={held && !isMounted(held.defId) ? `${isSmall(held.defId) ? "It goes anywhere in a hex, or on a table, shelf or other top." : "It goes anywhere inside a hex, against a wall or another piece."} ${turnHint}` : isMounted(chosen.defId) ? undefined : turnHint}>
      <strong>{chosen.label}</strong>
      <small>{held ? (isMounted(held.defId) ? `${tapWord} a back or side wall to hang it` : `${tapWord} where it should go`) : isMounted(chosen.defId) ? "Move it, or put it away" : "Turn it here, or move it"}</small>
    </span>
  );
  const turnable = !isMounted(chosen?.defId ?? "") && !!(held || standing);
  const turns = chosen ? turnTools(chosen.defId).filter((t) => t.key !== "snap") : [];
  // Marked so Escape lets go of the piece (this view's own handler) before it opens the game menu.
  const carryButtons = choosing && chosen ? (
    <span className="hut-carry" data-closes-on-escape>
      {turnable && (
        <span className="hc-group">
          <span className="hc-seg" role="group" aria-label="Turn it">{turns.map((t) => barButton(t))}</span>
          <button className="hc-chip" aria-pressed={snap} title={snap ? `Snapping on: turns go to the notches. ${tapWord} to turn freely.` : `Snapping off: turns are free. ${tapWord} to snap to the notches.`} onClick={toggleSnap}>Snap</button>
        </span>
      )}
      {(carryActions.length > 0 || held) && (
        <span className="hc-group">
          {carryActions.map((t) => barButton(t))}
          {held && <button title={from ? "Put it back where it stood, turned as it is now" : "Put it back in storage"} onClick={putBack}>{from ? "Put back" : "Cancel"}</button>}
        </span>
      )}
      <span className="hc-group">
        <button className="hc-close" title="Done with this piece: let go of it (Esc)" aria-label="Let go of it" onClick={letGo}>
          <PixelIcon rows={ICON.close} />
        </button>
      </span>
    </span>
  ) : null;

  /** The top bar: the hut's panels as drops, decorating, the lamp and the door. Storage and the finishes only while decorating. */
  const barItems: TopBarItem[] = [
    ...(hutPanel ? [{ key: "hut", label: "Hut", icon: ICON.house, title: "Hut: its size, building it bigger, and what is in the room", panel: hutPanel, width: 300 }] : []),
    ...(canEdit && mine ? [{ key: "craft", label: "Craft", icon: ICON.anvil, title: "Craft furniture from your materials: it goes into storage", panel: craftPanel, width: 380 }] : []),
    ...(decorating ? [
      { key: "storage", label: "Storage", icon: ICON.open, title: "Storage: pick a piece up to place it", panel: storagePanel, width: 340 },
      { key: "finish", label: "Walls & floor", icon: ICON.roller, title: "Walls, floor and roof: the finishes you bought from Nell", panel: <FinishPicker finish={finish} />, width: 340 },
    ] : []),
    ...(canEdit ? [{
      key: "decorate",
      label: decorating ? "Done" : "Decorate",
      icon: decorating ? ICON.check : ICON.hammer,
      title: decorating ? "Done decorating: back to using things (anything carried goes back where it was)" : "Decorate: move, turn, put away and craft furniture",
      active: decorating,
      run: toggleEditing,
    }] : []),
    { key: "lamp", label: lampOff ? "Lamp off" : "Lamp on", icon: ICON.lamp, title: lampOff ? "Light the hanging lamp" : "Put the hanging lamp out and let the candles, lanterns and fire light the room", active: !lampOff, run: toggleLamp, end: true },
    { key: "leave", label: "Leave", icon: ICON.door, title: "Leave: back to the Harbor", primary: atDoor, run: onLeave, end: true },
  ];

  return (
    <div className={`run hut-view ${canEdit && box ? "box-open" : ""}`}>
      <div className="stage" ref={mount} />
      {hanging !== null && <HangFish mountId={hanging} current={furnishings.find((f) => f.id === hanging)?.fish ?? null} onClose={() => setHanging(null)} />}
      {/* Before the room has you in it there is no bottom bar: the menu's cog waits in the corner. */}
      {!you && (
        <HudCorner menu={menu}>
          <strong>{title}</strong>
          {hut.status !== "open" && !hut.error && <span className="bad">connecting…</span>}
        </HudCorner>
      )}

      {you && <TopBar title={title} subtitle={tier !== null ? hutTier(tier).name : undefined} items={barItems} open={drop} onOpen={setDrop} className="hut-bar" />}

      {refusal ? <div className="toast" role="status">{refusal}</div>
        : notice && <div key={notice.n} className={`toast fade ${notice.ok ? "note" : ""}`} role="status">{notice.text}</div>}

      {you && <>
      <DragPanel id="hut.crew" title="Inside" foldOnPhone className="crew roster-panel">
        <CrewRoster
          you={you}
          heading={<>{players.length} in the hut</>}
          members={players.map((p) => ({ id: p.id, name: p.name, classId: p.classId, level: p.level, outfit: p.outfit, here: true, tags: p.id === ownerId && p.id !== you ? ["owner"] : undefined }))}
          onOpen={heroSheet.toggle}
          openId={heroSheet.open}
        />
      </DragPanel>

      <DragPanel id="hut.chat" title="Hut chat" foldOnPhone expandable movable className="chat panel harbor-chat timber">
        <div className="chat-lines">
          {hut.chat.length === 0 && <div className="muted">Only people inside this hut see what is said here.</div>}
          {hut.chat.map((l, i) => <div key={i} className="line hero"><strong>{l.name}: </strong>{l.text}</div>)}
          <div ref={chatEnd} />
        </div>
        <ChatInput placeholder="Say something…" onSay={(text) => hut.send({ type: "say", text })} onEmote={(emote) => hut.send({ type: "emote", emote })} rail={rail} />
      </DragPanel>

      <HudBar
        me={me}
        place={
          choosing ? carryText : <span className={atDoor ? "" : "muted"}>
            {atDoor ? "The door back to the Harbor."
              : decorating ? `Decorating: ${tapWord.toLowerCase()} a piece to select it, or take one out of Storage. Done when you are finished.`
              : canEdit ? `${tapWord} a hex to walk, or a piece to use it: sleep in the bed, open a chest, change at the wardrobe, sit on a stool.`
              : `Click a piece to look at it, or a stool to sit on it. Only ${owner?.name ?? "the owner"} can move the furniture.`}
          </span>
        }
        meter={canEdit && stamina ? { name: "Energy", note: restIn > 0 ? `gathering outings · rest again in ${restIn} min` : "gathering outings left today", now: stamina.stamina.left, max: stamina.stamina.max, kind: "stamina" } : undefined}
        rest={canEdit ? { run: restFromBar, disabled: resting || !!restBlocked || asleep, hint: restBlocked ?? (bed ? `Walk to your ${bed.label} and sleep: all your gathering outings back, once every twenty minutes` : "Sleep here: all your gathering outings back, once every twenty minutes") } : undefined}
        chips={hut.status !== "open" && !hut.error ? <span className="hud-chip bad">connecting…</span> : undefined}
        onBag={() => (bagOpen ? closeBag() : setBag(true))}
        onBook={() => setBook(true)}
        menu={menu}
      >
        {carryButtons}
      </HudBar>
      {bagOpen && me.character && (
        <InventoryScreen
          key={me.player.id}
          me={me}
          refresh={reloadAll}
          onClose={closeBag}
          onLogbook={() => { closeBag(); setBook(true); }}
          // Shutting the chest leaves the bag as it was before the chest opened it.
          chest={chestOpen ? { box: chestOpen, furnishings, own, send: hut.send, carry: (id) => (setEditing(true), pick(id)), onClose: () => setOpened(null) } : null}
        />
      )}
      {book && me.character && <Logbook key={me.player.id} me={me} refresh={reloadAll} onClose={() => setBook(false)} />}
      {atDoor && self && !decorating && <TileAction renderer={renderer} pos={self.pos} unitId={self.id} label="Leave" run={onLeave} />}
      {!atDoor && self && besideUse && <TileAction renderer={renderer} pos={self.pos} unitId={self.id} label={besideUse.label} run={() => doUse.current(besideUse.piece)} />}
      </>}

      {tip && <div className="tip">{tip}</div>}
      {hut.error && (
        <div className="hut-refused panel">
          <p>{hut.error}</p>
          <button className="primary" onClick={onLeave}>Back to the Harbor</button>
        </div>
      )}
      {dressing && (
        <ChangeLook
          hero={dressing}
          look={dressing.appearance ?? DEFAULT_APPEARANCE}
          onClose={() => setDressing(null)}
          onSaved={() => {
            setDressing(null);
            setNotice({ text: "You close the wardrobe in your new look.", ok: true, n: Date.now() });
          }}
        />
      )}
      {heroSheet.open && <HeroSheet id={heroSheet.open} you={me.player.id} onClose={heroSheet.close} logbook={me.character ? { hero: me.character, open: () => { heroSheet.close(); setBook(true); } } : undefined} />}
    </div>
  );
}


/** Pick a fish from the trophy chest to hang on a Mounted Fish, or take down the one that is there. */
function HangFish({ mountId, current, onClose }: { mountId: number; current: { id: string; species: string; grams: number } | null; onClose(): void }) {
  const u = useSyncExternalStore(units.subscribe, units.get);
  const [stock, setStock] = useState<FishStock | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.fish().then(setStock, (e: Error) => setError(e.message));
  }, []);
  const hang = async (fishId: string | null) => {
    setBusy(true);
    setError(null);
    try {
      await api.hangFish(mountId, fishId);
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <DragPanel id="hut.hangfish" title="Mount a trophy" compact className="panel catch-panel" role="dialog" aria-label="Mount a trophy">
        <header className="gather-head">
          <h2>Mount a trophy</h2>
          <span className="spacer" />
          <button className="small" onClick={onClose}>Close</button>
        </header>
        {current && (
          <p className="row">
            <span className="grow">On it now: <strong>{FISH[current.species]?.name}</strong>, {formatWeight(current.grams, u)}.</span>
            <button className="small" disabled={busy} onClick={() => void hang(null)}>Take it down</button>
          </p>
        )}
        {error && <p className="bad">{error}</p>}
        {!stock && !error && <p className="muted">Opening the trophy chest…</p>}
        {stock && (
          <ul className="catch-list">
            {stock.trophy.map((f) => (
              <li key={f.id} className="catch-row">
                <img src={catchIcon(f.species)} alt="" width={40} height={40} className="catch-row-icon" />
                <span className="grow">
                  <strong>{FISH[f.species].name}</strong>
                  <small className="muted"> {formatWeight(f.grams, u)} · {formatLength(f.mm, u)}</small>
                </span>
                <button className="small primary" disabled={busy} onClick={() => void hang(f.id)}>Hang it</button>
              </li>
            ))}
            {stock.trophy.length === 0 && <li className="muted">Nothing in your trophy chest. Keep a specimen in it from "Your catch", then hang it here.</li>}
          </ul>
        )}
      </DragPanel>
    </div>
  );
}
