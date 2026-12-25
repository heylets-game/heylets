// What is adrift round her: drawn where the rules say it is at this moment, breaking on her hull as it meets it, struck
// by her cannon, or blown up.

import * as THREE from "three";
import { SEA_THINGS, driftField, hullOf, hullStrikes, TROUBLE_N, troublePlan, troubleSeed, groupKinds, seaOf, type Drifting, type SeaThingId, type Unit, type VoyageState, type ZoneEvent } from "@heylets/world";
import type { Figure } from "../../render/figures";
import { fireLight, fireball } from "../../render/fireball";
import { audio } from "../../audio/engine";
import { hexToWorld } from "../../render/places/placing";
import { sounds } from "../../audio/gameSounds";
import { plunge, splash, splinters } from "./bursts";
import type { Hull } from "./hull";
import { ROCK_JOLT, SEA_TOP } from "./measures";
import type { Sea } from "./sea";
import { MODELS } from "./things";

/** How long a sunk raft takes going down (seconds). */
const RAFT_SINK_S = 1.6;

/** The drift field, on screen. */
export class Adrift {
  constructor(private readonly sea: Sea, private readonly hull: Hull) {
    sea.group.add(this.flare);
  }

  /** Things struck and being hauled in, kept off the sea's own drawing until they are aboard. */
  readonly reeling = new Set<number>();

  /**
   * The sounds of what the sea brought since the last word from the map's room, from what changed in it: each rock
   * that struck her booms through the hull, and
   * anything that comes up out of the water to join a fight breaks the surface. Nothing on first coming aboard.
   */
  hear(was: VoyageState, now: VoyageState, unitsWere: Unit[], units: Unit[]) {
    const spot = (n: number) => {
      const p = this.sea.adrift.get(n)?.position;
      return p ? { x: p.x, z: p.z } : { x: this.sea.middle.x, z: this.sea.middle.z };
    };
    // Through: the ship's bell, ding ding, from her stern.
    if (!was.outcome && now.outcome === "through") sounds.sea("bell", { x: this.sea.middle.x, z: this.sea.middle.z + 2 });
    // (A thing harpooned is heard with its shot, as the bolt strikes it and as it comes over the rail: `shotsTick`.)
    // (One already seen meeting her here has been heard: foresee.)
    // (A raft sunk by a cannon is heard with its shot: blasted.)
    // (Powder is heard going up: blowUp.)
    const powder = (n: number) => !!SEA_THINGS[this.sea.adrift.get(n)?.userData.kind as SeaThingId]?.blast;
    for (const n of now.struck) if (!was.struck.includes(n) && !this.foreseen.has(n) && !this.doomed.has(n) && !powder(n)) sounds.sea("strike", spot(n));
    const known = new Set(unitsWere.map((u) => u.id));
    for (const u of units) if (u.side === "enemy" && !known.has(u.id)) sounds.sea("breach", hexToWorld(u.pos));
  }

  /**
   * Something adrift a cannonball struck (`blasted`): splinters fly off it; sunk, it breaks up and goes down with
   * whoever was on it, slowly, with spray, and is gone.
   */
  doomed = new Set<number>();
  /** Pieces a wreck will burst into, not shown until the ball that bursts it lands. */
  unborn = new Set<number>();
  blasted(n: number, gone: "sunk" | "broke" | null) {
    // (Burst: its pieces are seen from now, whatever is left to show of it.)
    if (gone === "broke") this.unborn.clear();
    const model = this.sea.adrift.get(n);
    if (!model) return;
    const sunk = gone !== null;
    const at = model.position.clone().setY(SEA_TOP + 0.25);
    const away = new THREE.Vector3(Math.sign(at.x - this.sea.middle.x) || 1, 0, 0);
    for (let i = 0; i < (sunk ? 2 : 1); i++) {
      const bits = splinters(at, away);
      this.sea.throwUp(bits);
    }
    audio.play(["zone.crate_break"], { at: { x: at.x, z: at.z }, gainDb: sunk ? 6 : 2 });
    const spray = splash(at.clone().setY(SEA_TOP), false);
    this.sea.throwUp(spray);
    if (!sunk) return;
    // Blown apart: gone at once in the burst, its pieces adrift where it was (the sea's own drawing has them now).
    if (gone === "broke") {
      this.sea.group.remove(model);
      this.sea.adrift.delete(n);
      this.doomed.delete(n);
      return;
    }
    // Down she goes: lower and lower, listing, until under.
    let age = 0;
    const tilt = (Math.random() - 0.5) * 0.8;
    this.sea.throwUp({
      group: new THREE.Group(),
      step: (dt) => {
        age += dt;
        model.position.y = SEA_TOP - age * 0.55;
        model.rotation.z = tilt * Math.min(1, age);
        model.rotation.x = 0.4 * Math.min(1, age);
        if (age < RAFT_SINK_S) return true;
        this.sea.group.remove(model);
        this.sea.adrift.delete(n);
        this.doomed.delete(n);
        return false;
      },
    });
  }

  /** Kegs a ball or a harpoon is on its way to: one that goes up (blew_up) waits in `blowups` until it gets there. */
  readonly aimedAt = new Set<number>();
  readonly blowups = new Map<number, Extract<ZoneEvent, { t: "blew_up" }>>();
  /** Kegs already seen going up here (against her side: foresee), not to be shown going up twice. */
  private readonly blownUp = new Set<number>();
  /** The light the fireballs throw: always in the scene, at nothing until one goes up (render/fireball.ts). */
  private readonly flare = fireLight();

  /**
   * Powder gone up (blew_up): a fireball where it was, and, if it was against her side, her hull holed; whatever it
   * took with it is blown apart and gone (a wreck's pieces are the sea's own to draw from now).
   */
  blowUp(ev: Extract<ZoneEvent, { t: "blew_up" }>) {
    this.blowups.delete(ev.n);
    const model = this.sea.adrift.get(ev.n);
    const spot = this.sea.seaAt(ev);
    const at = model ? model.position.clone() : new THREE.Vector3(spot.x, SEA_TOP, spot.z);
    if (!this.blownUp.delete(ev.n)) this.flareUp(at, ev.hull > 0);
    if (model) {
      this.sea.group.remove(model);
      this.sea.adrift.delete(ev.n);
    }
    this.doomed.delete(ev.n);
    for (const n of ev.caught) {
      this.blasted(n, "broke");
      this.doomed.delete(n);
    }
  }

  /** A fireball at `at` (a world point on the water), with its boom and a jolt; `holed`: it was against her side. */
  private flareUp(at: THREE.Vector3, holed: boolean) {
    const ball = fireball(at.clone().setY(SEA_TOP), 1, this.flare);
    this.sea.throwUp(ball);
    const spray = plunge(at.clone().setY(SEA_TOP));
    this.sea.throwUp(spray);
    sounds.sea("blast", { x: at.x, z: at.z });
    const near = Math.hypot(at.x - this.sea.middle.x, at.z - this.sea.middle.z);
    this.sea.renderer.shake(holed ? ROCK_JOLT.by * 1.6 : Math.max(0.1, 0.45 - near * 0.03), holed ? ROCK_JOLT.seconds * 1.3 : 0.4);
    if (holed) this.hull.holed(at);
  }

  /**
   * Who is aboard a thing adrift, where that is known: a raft of the stretch's trouble carries the band that will
   * board her (voyage/trouble.ts says who leads it; zone/gen.ts groupKinds makes up the rest for the heroes here, as
   * the map does when it comes aboard).
   */
  private crewOf(thing: Drifting): string[] | undefined {
    if (!this.sea.voyage || thing.n < TROUBLE_N) return undefined;
    const planned = troublePlan(seaOf(this.sea.voyage))[thing.n - TROUBLE_N];
    if (!planned || planned.trouble.what !== "board") return undefined;
    const heroes = this.sea.units.filter((u) => u.side === "hero").length;
    return groupKinds(planned.trouble.lead, Math.max(1, Math.min(6, heroes)), troubleSeed(this.sea.voyage, thing.n));
  }

  /** What is adrift now, in the ship's frame. */
  field(): Drifting[] {
    // (What has met her hull is gone from the sea: a rock broken on her, a raft run aboard, a squid come up.)
    return this.sea.voyage ? driftField(seaOf(this.sea.voyage), this.sea.now(), this.sea.voyage.steers, new Set([...this.sea.voyage.taken, ...this.sea.voyage.struck, ...this.foreseen])) : [];
  }

  /**
   * What has met her hull by now, worked out here as the room will (the sea is the same everywhere: drift.ts
   * hullStrikes), so a rock breaks on her the moment it reaches her side rather than when the room's next word comes
   * (it only sails on every few seconds). Each is shown meeting her once: `foreseen` remembers it until the room says.
   */
  private foreseen = new Set<number>();
  private lookedTo = -1;
  foresee() {
    const [v, voyage] = [this.sea.v, this.sea.voyage];
    if (!v || !voyage || !this.sea.running) {
      this.lookedTo = -1;
      return;
    }
    const t = this.sea.now();
    if (this.lookedTo < 0 || this.lookedTo > t) this.lookedTo = t;
    if (t <= this.lookedTo) return;
    const met = new Set([...voyage.taken, ...voyage.struck, ...this.foreseen]);
    for (const thing of hullStrikes(seaOf(voyage), this.lookedTo, t, voyage.steers, hullOf(v), met)) {
      this.foreseen.add(thing.n);
      const model = this.sea.adrift.get(thing.n);
      if (!model) continue;
      // Powder goes up against her side (what it takes with it is the room's to say: blew_up).
      if (SEA_THINGS[thing.kind].blast) {
        this.flareUp(model.position, true);
        this.blownUp.add(thing.n);
        this.sea.group.remove(model);
        this.sea.adrift.delete(thing.n);
        continue;
      }
      const rock = model.userData.kind === "rock";
      const burst = splash(model.position.clone().setY(SEA_TOP), rock);
      this.sea.throwUp(burst);
      if (rock) {
        sounds.sea("strike", { x: model.position.x, z: model.position.z });
        this.hull.holed(model.position);
      }
      this.sea.group.remove(model);
      this.sea.adrift.delete(thing.n);
    }
    this.lookedTo = t;
  }

  /** Everything adrift, drawn where the sea has it at this moment. */
  draw(clock: number) {
    if (!this.sea.v) return;
    const seen = new Set<number>();
    for (const thing of this.field()) {
      if (this.unborn.has(thing.n)) continue;
      seen.add(thing.n);
      let model = this.sea.adrift.get(thing.n);
      if (!model) {
        model = MODELS[thing.kind](this.crewOf(thing));
        model.userData.turn = (thing.n * 2.399) % (Math.PI * 2);
        this.sea.adrift.set(thing.n, model);
        this.sea.group.add(model);
      }
      const at = this.sea.seaAt(thing);
      // Riding the swell, each on its own beat.
      const beat = clock * 1.6 + thing.n * 1.7;
      const fixed = thing.kind === "rock" || thing.kind === "lurker" || thing.kind === "deep";
      // Trouble comes down bow first, as if it meant to (it is turned about with the sea's run: astern is +z).
      const heading = thing.kind === "raft" || thing.kind === "lurker" || thing.kind === "deep";
      model.position.set(at.x, SEA_TOP + (fixed ? 0 : 0.03 + Math.sin(beat) * 0.035), at.z);
      model.rotation.y = this.sea.turned + (heading ? 0 : model.userData.turn) + (fixed ? 0 : Math.sin(beat * 0.5) * (heading ? 0.08 : 0.25));
      model.userData.kind = thing.kind;
      for (const c of model.children) if (c.userData.ripple) c.scale.setScalar(1 + ((clock * 0.8 + thing.n) % 1) * 0.8);
      // Its band, standing easy as the raft rides the swell.
      for (const f of (model.userData.crew as Figure[] | undefined) ?? []) f.update({ time: clock + thing.n, stride: 0, walking: false, lean: 0, lying: false });
    }
    for (const [n, model] of this.sea.adrift) {
      if (seen.has(n) || this.reeling.has(n) || this.doomed.has(n)) continue;
      // Gone because it met her hull: it breaks on her, or comes aboard, in a burst of spray.
      if (this.sea.voyage?.struck.includes(n) && !SEA_THINGS[model.userData.kind as SeaThingId]?.blast) {
        const rock = model.userData.kind === "rock";
        const burst = splash(model.position.clone().setY(SEA_TOP), rock);
        this.sea.throwUp(burst);
        if (rock) this.hull.holed(model.position);
      }
      this.sea.group.remove(model);
      this.sea.adrift.delete(n);
    }
  }
}
