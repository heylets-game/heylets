// A shady back-alley deal (the Rogue's Contraband): a puff of shadowy smoke at their side, a gold coin flipped up
// out of the hand with a glint (paid, off the books: a few more glint away), a dark gloved hand slipping the goods
// out of the smoke, and the goods tossed in a sly low spinning arc to the ally (or popped into the Rogue's own hand
// when it is for themselves), landing with a little catch-flash. What differs between the goods (a bomb, a flask, a
// potion) is the model, its colour and what it sheds in the air, so each Contraband passes those in and keeps the
// deal itself here. `smuggleCues` are the shared sounds of the deal for a move's `sounds.cues`.
import * as THREE from "three";
import type { MoveCue } from "../../audio/moveSounds";
import type { MoveCtx } from "../moves/types";

/** What the deal needs of the move that plays it (a move's own `ctx` is one). */
export type SmuggleHost = Pick<MoveCtx, "fx" | "particles" | "add" | "remove" | "every" | "after" | "arc" | "sound">;

export interface SmuggleOptions {
  /** The Rogue's hand: where the smoke and the goods come from. */
  from: THREE.Vector3;
  /** Where the goods are caught: the ally's chest, or the Rogue's hand again for themselves. */
  to: THREE.Vector3;
  /** The goods' colour: the catch-flash and the smoke's tint. */
  color: string;
  /** Builds a fresh small model of the goods, about 0.3 across, origin at its middle. Its geometry and materials are disposed when the deal ends. */
  build(): THREE.Object3D;
  /** Called every frame while the goods are in the air (for a fuse's sparks, a drip, a glint). `dt` is the frame's seconds. */
  trail?(at: THREE.Vector3, dt: number, age: number): void;
  /** Called as the goods are caught. */
  caught?(at: THREE.Vector3): void;
  /** Cue played as the goods leave the hand (the shared deal has none of its own). */
  tossCue?: string;
  /** When the goods leave the hand and how long they fly, seconds. Defaults 0.5 and 0.5. */
  tossAt?: number;
  flight?: number;
}

const GOLD = "#ffd23f";
const SHADE = "#2b2733";

/** Plays the deal. Returns how long it takes (seconds), and cleans itself up if the move is cut short (call `dispose`). */
export function smuggle(host: SmuggleHost, o: SmuggleOptions): { duration: number; dispose(): void } {
  const self = o.from.distanceTo(o.to) < 0.4;
  const tossAt = o.tossAt ?? 0.5;
  const flight = o.flight ?? 0.5;
  const smokeAt = o.from.clone().add(new THREE.Vector3(0, -0.1, 0));
  const made: THREE.Object3D[] = [];

  // The smoke: a soft shadowy puff round the hand, with a few dark motes that hang a while.
  host.sound("smoke", o.from);
  host.particles.emit({ shape: { kind: "sphere", at: smokeAt, radius: 0.18 }, texture: "smoke", blend: "normal", burst: 9, speed: [0.2, 0.7], rise: 0.5, drag: 1.2, lifetime: [0.5, 0.9], size: [0.2, 0.55], color: [SHADE, "#4a4452", "#2b2733"], opacity: [0, 0.75, 0] });
  host.particles.emit({ shape: { kind: "sphere", at: smokeAt, radius: 0.15 }, texture: "glow", burst: 3, lifetime: [0.3, 0.5], size: [0.2, 0.5], color: [o.color, SHADE], opacity: [0, 0.4, 0] });

  // The coin: flipped up spinning out of the hand with a glint, caught again; two more glint away, tiny, off the books.
  const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.014, 12), new THREE.MeshBasicMaterial({ color: GOLD }));
  coin.visible = false;
  host.add(coin);
  made.push(coin);
  host.after(0.08, () => {
    host.sound("coin", o.from);
    coin.visible = true;
    host.fx.flash(o.from, "#fff3b0", 0.7);
  });
  host.after(0.55, () => {
    host.particles.emit({ shape: { kind: "point", at: o.from.clone().add(new THREE.Vector3(0, 0.55, 0)) }, texture: "sparkle", burst: 5, speed: [0.4, 1.2], spread: Math.PI, lifetime: [0.25, 0.45], size: [0.16, 0.03], color: ["#ffffff", GOLD] });
  });
  for (const [i, late] of [0.18, 0.3].entries()) {
    host.after(late, () => {
      host.particles.emit({ shape: { kind: "point", at: o.from.clone().add(new THREE.Vector3(0.1 * (i ? 1 : -1), 0.15, 0)) }, texture: "speck", burst: 1, direction: new THREE.Vector3(0.4 * (i ? 1 : -1), 1, 0.2), spread: 0.3, speed: [1.4, 2], gravity: 2.5, lifetime: [0.5, 0.7], size: [0.12, 0.05], color: [GOLD, "#fff3b0"] });
      host.particles.emit({ shape: { kind: "point", at: o.from.clone().add(new THREE.Vector3(0, 0.5, 0)) }, texture: "sparkle", burst: 2, speed: [0, 0.5], lifetime: [0.2, 0.35], size: [0.14, 0.03], color: ["#ffffff", GOLD] });
    });
  }

  // The hand: a dark glove that rises out of the smoke holding the goods, then lets go as they are tossed.
  const glove = new THREE.Group();
  const darkMat = new THREE.MeshLambertMaterial({ color: "#1d1b22", flatShading: true, transparent: true });
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.05, 0.14), darkMat);
  glove.add(palm);
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.035, 0.09), darkMat);
    f.position.set(-0.045 + i * 0.03, 0.025, 0.1);
    f.rotation.x = -0.5;
    glove.add(f);
  }
  const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.035, 0.07), darkMat);
  thumb.position.set(0.085, 0.01, 0.03);
  thumb.rotation.y = -0.6;
  glove.add(thumb);
  const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.1), darkMat);
  cuff.position.set(0, -0.02, -0.1);
  glove.add(cuff);
  glove.visible = false;
  host.add(glove);
  made.push(glove);

  const goods = o.build();
  goods.visible = false;
  host.add(goods);
  made.push(goods);

  const rise = new THREE.Vector3(0, 0.22, 0);
  const upOut = o.from.clone().add(rise);
  let tossed = false;
  let caught = false;
  const lookDir = o.to.clone().sub(o.from).setY(0);
  const yaw = lookDir.lengthSq() > 0.01 ? Math.atan2(lookDir.x, lookDir.z) : 0;
  host.after(tossAt, () => {
    if (o.tossCue) host.sound(o.tossCue, o.from);
    tossed = true;
  });
  host.every((dt, age) => {
    // The coin: up and over in the first half second.
    if (coin.visible) {
      const t = (age - 0.08) / 0.5;
      if (t >= 1) coin.visible = false;
      else {
        coin.position.copy(o.from).add(new THREE.Vector3(0, Math.sin(t * Math.PI) * 0.55 + 0.05, 0));
        coin.rotation.set(age * 18, 0, Math.PI / 2 + age * 5);
      }
    }
    // The hand: out of the smoke from 0.25 s, holding the goods up, until they are tossed.
    const g = Math.max(0, Math.min(1, (age - 0.25) / 0.2));
    if (!tossed) {
      glove.visible = g > 0;
      darkMat.opacity = 1;
      glove.position.copy(o.from).add(new THREE.Vector3(0, -0.12 + 0.3 * g, 0));
      glove.rotation.y = yaw;
      goods.visible = g > 0.3;
      goods.position.copy(glove.position).add(new THREE.Vector3(0, 0.12, 0.02));
      goods.rotation.y = age * 3;
      goods.scale.setScalar(Math.min(1, g * 1.4));
    } else {
      // The hand sinks back into the smoke as the goods leave it.
      const sink = Math.min(1, (age - tossAt) / 0.18);
      darkMat.opacity = 1 - sink;
      glove.position.y -= dt * 1.2;
      if (sink >= 1) glove.visible = false;
      const t = Math.min(1, (age - tossAt) / flight);
      const start = upOut;
      // A sly low arc, spinning end over end; for themselves, straight up and back down into the hand.
      const p = self ? o.from.clone().add(new THREE.Vector3(0, 0.12 + Math.sin(t * Math.PI) * 0.7, 0)) : host.arc(start, o.to, 0.45 + start.distanceTo(o.to) * 0.12, t);
      goods.position.copy(p);
      goods.rotation.z = t * Math.PI * 4;
      goods.rotation.x = t * Math.PI * 2;
      o.trail?.(p, dt, age);
      if (t >= 1 && !caught) {
        caught = true;
        host.sound("catch", o.to);
        host.fx.flash(o.to, o.color, 0.9);
        host.particles.emit({ shape: { kind: "point", at: o.to.clone() }, texture: "sparkle", burst: 6, spread: Math.PI, speed: [0.6, 1.8], lifetime: [0.2, 0.4], size: [0.16, 0.03], color: ["#ffffff", o.color] });
        host.particles.emit({ shape: { kind: "point", at: o.to.clone() }, texture: "smoke", blend: "normal", burst: 3, speed: [0.2, 0.5], rise: 0.4, lifetime: [0.3, 0.5], size: [0.15, 0.35], color: [SHADE], opacity: [0, 0.5, 0] });
        o.caught?.(o.to);
        goods.visible = false;
      }
    }
    return age < tossAt + flight + 0.15;
  });

  const dispose = () => {
    for (const m of made) {
      host.remove(m);
      m.traverse((c) => {
        const mesh = c as THREE.Mesh;
        mesh.geometry?.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
    }
  };
  return { duration: tossAt + flight + 0.15, dispose };
}

/** The shared sounds of the deal: a soft whoosh of smoke, a bright coin ting, a soft thump as it is caught. Spread into a move's `sounds.cues`. */
export const smuggleCues: Record<"smoke" | "coin" | "catch", MoveCue> = {
  smoke: {
    length: 0.5,
    render: (k) => {
      k.noise(0, { filter: "lowpass", freq: 500, freqTo: 1800, attack: 0.12, decay: 0.3, gain: 0.2 });
      k.noise(0.03, { filter: "bandpass", freq: 900 * k.wobble(0.1), q: 0.8, attack: 0.1, decay: 0.28, gain: 0.1 });
    },
  },
  coin: {
    length: 0.5,
    render: (k) => {
      const f = 2600 * k.wobble(0.04);
      k.tone(0, { type: "sine", freq: f, attack: 0.002, decay: 0.35, gain: 0.14 });
      k.tone(0, { type: "sine", freq: f * 1.51, attack: 0.002, decay: 0.2, gain: 0.07 });
      k.tone(0.12, { type: "sine", freq: f * 1.2, attack: 0.002, decay: 0.2, gain: 0.04 });
    },
  },
  catch: {
    length: 0.35,
    render: (k) => {
      k.tone(0, { type: "sine", freq: 150 * k.wobble(0.05), freqTo: 80, attack: 0.004, decay: 0.15, gain: 0.3 });
      k.noise(0, { filter: "lowpass", freq: 900, decay: 0.1, gain: 0.18 });
    },
  },
};
