// A voyage's sea in the map view's scene, put together from its pieces:
//
//   sea.ts       what they all share: her place, the time at sea, everything adrift
//   hull.ts      the ship: hull, rig, foam, wake, stations, the wheel
//   adrift.ts    rocks, wrecks, kegs and rafts coming down on her
//   cannons.ts   the cannons and their shots
//   harpoons.ts  the harpoons and their lines
//   aiming.ts    the guns your hero mans, by hand
//
// It steps them each frame, and hands each event of the map's to the pieces that play it. measures.ts, stations.ts,
// things.ts and bursts.ts hold what they are drawn with.

import * as THREE from "three";
import { ENEMIES, SEA_THINGS, onDeck, shipFrame, stationsOn, type SeaThingId, type Unit, type VoyageOptions, type VoyageState, type ZoneEvent } from "@heylets/world";
import type { WorldRenderer } from "../../render/WorldRenderer";
import { hexToWorld } from "../../render/places/placing";
import { sounds } from "../../audio/gameSounds";
import { Adrift } from "./adrift";
import { GunAim } from "./aiming";
import { plunge, splash } from "./bursts";
import { Cannons } from "./cannons";
import { Harpoons } from "./harpoons";
import { Hull } from "./hull";
import { DECK_TOP, SEA_TOP } from "./measures";
import { Sea } from "./sea";

/** A voyage in the map view's scene. */
export class VoyageLayer {
  readonly sea: Sea;
  private readonly hull: Hull;
  readonly drift: Adrift;
  readonly cannons: Cannons;
  readonly harpoons: Harpoons;
  readonly aiming: GunAim;
  private readonly stop: () => void;
  /** Whether she has been built (hull.ts `dress`). */
  private stood = false;

  constructor(renderer: WorldRenderer) {
    this.sea = new Sea(renderer);
    this.hull = new Hull(this.sea);
    this.drift = new Adrift(this.sea, this.hull);
    this.cannons = new Cannons(this.sea);
    this.harpoons = new Harpoons(this.sea, this.drift);
    this.aiming = new GunAim(this.sea, this.cannons, this.harpoons);
    this.stop = renderer.addTicker((dt, camera, clock) => this.tick(clock, dt, camera));
    // For whoever is testing, in local dev: the layer from the console (a rock's strike played by hand, and so on).
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__gqVoyage = this;
  }

  dispose() {
    this.stop();
    this.aiming.dispose();
    this.sea.renderer.setDecked(null);
    this.sea.renderer.setMirror([]);
    this.sea.renderer.setViewDepth(1);
    this.sea.renderer.setSeaSlap(null);
    this.cannons.smoke.dispose();
    this.sea.renderer.setStandPicks([]);
    this.sea.renderer.setSeaFlow(0, 0);
    this.sea.renderer.setSeaBow(null);
    this.sea.renderer.removeObject(this.sea.group);
  }

  /** The creatures in the water already turned to face her (faceHer): each once, as it is first seen. */
  private readonly facing = new Set<string>();

  /**
   * Whatever is up out of the water beside her faces her, as it is first seen (come up now, or found there on a
   * reload): a boss (a kraken) fixes its eyes on her helm; the rest (its arms, a squid) face her amidships.
   */
  private faceHer(units: Unit[]) {
    if (!this.sea.v) return;
    const helm = stationsOn(this.sea.v).find((s) => s.kind === "helm");
    const eyes = helm ? hexToWorld(helm.pos) : this.sea.middle;
    for (const u of units) {
      if (u.side !== "enemy" || u.down || this.facing.has(u.id) || onDeck(this.sea.v, u.pos)) continue;
      this.facing.add(u.id);
      const at = ENEMIES[u.kind]?.boss ? eyes : this.sea.middle;
      this.sea.renderer.faceOnArrival(u.id, { x: at.x, z: at.z });
    }
  }

  set(v: VoyageOptions, voyage: VoyageState, running: boolean, units: Unit[]) {
    if (!this.sea.voyage || this.sea.voyage.t !== voyage.t || this.sea.running !== running) this.sea.told = performance.now();
    if (this.sea.voyage && this.sea.v) this.drift.hear(this.sea.voyage, voyage, this.sea.units, units);
    this.faceHer(units);
    [this.sea.v, this.sea.voyage, this.sea.running, this.sea.units] = [v, voyage, running, units];
    if (this.stood) return;
    this.stood = true;
    this.hull.dress(v);
  }

  /**
   * What an update brought that the sea plays itself: cannon fired, powder gone up, raiders over the rail, and harpoons
   * loosed (your own shot told what it struck, anyone else's played whole).
   */
  events(events: ZoneEvent[], self: string | undefined) {
    if (!this.sea.v) return;
    for (const ev of events) {
      // A cannon fired on something coming down on her: the shot, and what it did when it gets there.
      if (ev.t === "blasted") {
        const station = stationsOn(this.sea.v).find((s) => s.id === ev.station);
        if (!station) continue;
        const n = ev.n;
        const model = n === undefined ? undefined : this.sea.adrift.get(n);
        const gone = ev.sunk ? "sunk" : ev.broke ? "broke" : null;
        if (gone && n !== undefined) this.drift.doomed.add(n);
        // Its pieces are not seen until the ball has burst it.
        for (const p of ev.broke ?? []) this.drift.unborn.add(p);
        // Where the ball goes: what it hit, or the spot it was fired at (and into the sea).
        const from = shipFrame(this.sea.v, station.pos);
        const spot = ev.aim ? this.sea.seaAt({ x: from.x + ev.aim.x, y: from.y + ev.aim.y }) : null;
        const to = model ? model.position.clone().setY(SEA_TOP + 0.3) : spot ? new THREE.Vector3(spot.x, SEA_TOP, spot.z) : null;
        if (n !== undefined && SEA_THINGS[ev.kind as SeaThingId]?.blast) this.drift.aimedAt.add(n);
        const landed = () => {
          if (n !== undefined && this.drift.aimedAt.delete(n) && this.drift.blowups.has(n)) return this.drift.blowUp(this.drift.blowups.get(n)!);
          if (n !== undefined) return this.drift.blasted(n, gone);
          if (!to) return;
          const spout = plunge(to.clone().setY(SEA_TOP));
          this.sea.throwUp(spout);
          sounds.sea("splash", { x: to.x, z: to.z }, 4);
        };
        if (to) this.cannons.fireCannon(station, to, landed);
        else landed();
        continue;
      }
      // A cannon fired in a fight, at someone in the water.
      if (ev.t === "cannon") {
        const station = stationsOn(this.sea.v).find((s) => s.id === ev.station);
        const at = this.sea.renderer.whereIs(ev.target);
        if (station && at) this.cannons.fireCannon(station, new THREE.Vector3(at.x, SEA_TOP + 0.4, at.z));
        continue;
      }
      // A body emptied on her deck is put over the side: a splash in the water beside her, abreast of where it lay.
      if (ev.t === "cleared_body") {
        const lay = hexToWorld(ev.pos);
        const over = this.hull.overTheRail(new THREE.Vector3(lay.x, DECK_TOP, lay.z)).setY(SEA_TOP);
        const spray = splash(over, false);
        this.sea.throwUp(spray);
        sounds.sea("splash", { x: over.x, z: over.z }, -2, 0.25);
        continue;
      }
      // Something beside her crushed her hull itself (a Kraken's Crushing Hold): her timbers crack where it holds her.
      if (ev.t === "hull_crushed") {
        const at = this.sea.renderer.whereIs(ev.id);
        if (at) {
          this.hull.holed(new THREE.Vector3(at.x, SEA_TOP, at.z));
          sounds.sea("strike", { x: at.x, z: at.z });
        }
        continue;
      }
      // Powder gone up: at once, or when the ball or harpoon on its way to it gets there.
      if (ev.t === "blew_up") {
        this.drift.doomed.add(ev.n);
        for (const n of ev.caught) this.drift.doomed.add(n);
        if (this.drift.aimedAt.has(ev.n)) this.drift.blowups.set(ev.n, ev);
        else this.drift.blowUp(ev);
        continue;
      }
      // Raiders come over her rail: each springs up from her side, by the water, onto the deck where it lands.
      if (ev.t === "boarded" && ev.what === "board") {
        for (const id of ev.units) this.sea.renderer.arriveFrom(id, (lands) => this.hull.overTheRail(lands));
        continue;
      }
      if (ev.t !== "harpooned") continue;
      const station = stationsOn(this.sea.v).find((s) => s.id === ev.station);
      if (!station) continue;
      const haul = !!ev.haul && ev.haul.length > 0;
      if (ev.n !== undefined && SEA_THINGS[ev.kind as SeaThingId]?.blast) this.drift.aimedAt.add(ev.n);
      const pending = this.harpoons.shots.get(station.id);
      if (ev.id === self && pending && pending.mine && !pending.result) {
        this.harpoons.struck(pending, ev.n, haul);
        continue;
      }
      // Someone else's (or yours, from another tab): loosed now along their aim.
      const from = shipFrame(this.sea.v, station.pos);
      const end = this.sea.seaAt({ x: from.x + ev.aim.x, y: from.y + ev.aim.y });
      this.harpoons.struck(this.harpoons.shoot(station, new THREE.Vector3(end.x, SEA_TOP, end.z), false), ev.n, haul);
    }
  }

  private tick(clock: number, dt: number, camera: THREE.PerspectiveCamera) {
    this.sea.turn(dt);
    this.aiming.tick(clock, camera);
    this.harpoons.shotsTick(dt);
    this.cannons.tick(dt, clock);
    this.drift.foresee();
    this.harpoons.tetherTick();
    this.harpoons.reloadTick(camera);
    this.hull.helmTick();
    this.sea.burstsTick(dt);
    this.hull.sail(clock, dt, camera);
    this.harpoons.linesTick();
    this.drift.draw(clock);
  }
}
