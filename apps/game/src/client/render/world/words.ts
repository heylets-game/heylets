// What is written over the figures: names and plates, badges and marks, speech in bubbles, and the words and numbers that
// rise off them. A part of WorldRenderer (see "The renderer's parts" in the README): it is given what it needs of the
// renderer as a WordsHost, and the renderer keeps the public methods and passes them on.
import * as THREE from "three";
import { MIN_ZOOM } from "./cameraRig";
import { type MovingFigure, LYING } from "./motion";
import { type PlateStats, type PlateTone, type Badge, bubbleTexture, textTexture, markTexture, badgesKey, badgeTexture, plateKey, labelTexture } from "../sprites";
import type { Effects } from "./effects";
import { OVERLAY_LAYER } from "../post";
import { sounds } from "../../audio/gameSounds";

/** Seconds between one pickup told over a hero's head and the next. */
const PICKUP_GAP = 0.55;
/** Closer than this, the level's medallion on a plate grows, to MEDAL_CLOSE times its size at MEDAL_NEAR, as near as the camera comes. */
const MEDAL_FROM = 16;
const MEDAL_NEAR = MIN_ZOOM;
const MEDAL_CLOSE = 1.6;
/** The level medallion's size at a camera distance (PlateStats.medal), in tenths, so plates are redrawn only on a step. */
function medalAt(dist: number): number {
  const close = THREE.MathUtils.clamp((MEDAL_FROM - dist) / (MEDAL_FROM - MEDAL_NEAR), 0, 1);
  return Math.round((1 + (MEDAL_CLOSE - 1) * close) * 10) / 10;
}
/** How tall a mark is drawn, against a badge's 0.3; and how far it bobs, and how fast it bobs and pulses. */
const MARK = { tall: 0.64, bob: 0.07, speed: 2.6 };

/** Something a unit just said, hanging over its head for a few seconds. */
interface Bubble {
  sprite: THREE.Sprite;
  width: number;
  rows: number;
  age: number;
  life: number;
  /** Pixels it has been lifted (and, at the top of the view, moved aside) to clear other bubbles and tags; eased. */
  raise: number;
  shift: number;
}

/** Plate pixels between a seated player's head and the edge of their chat bubble. */
const SIDE_GAP = 14;

/** Seconds a bubble stays up: a little longer for a longer line. */
const bubbleLife = (text: string) => Math.min(7, 4 + text.length / 40);
const BUBBLE_FADE = 0.6;

interface Floater {
  sprite: THREE.Sprite;
  age: number;
  /** Seconds before it has faded out; 1 unless set. */
  life?: number;
  /** World units it rises per second; 1.4 unless set. */
  rise?: number;
}

/** XP motes: gold and pale blue, like the XP bar lighting up. */
const XP_MOTES = ["#ffd23f", "#ffe98a", "#bfe6ff", "#8fd3ff"];

/** What of a figure this part keeps: what is written over it, and where. */
export interface WordedFigure extends MovingFigure {
  /** Its name tag goes once it is down and lying (see UnitWords.nameless). */
  nameless?: boolean;
  /** The hex it stands on, so plates on one hex can be stacked. */
  hex?: string;
  /** Every hex it stands on, for one on more than one (ENEMIES `size`): pointing at any of them shows its plate. */
  hexes?: string[];
  /** How high the top of its model is over its feet, standing: its plate sits on it. */
  top?: number;
  /**
   * Its plate this frame (see layoutPlates): whether it is drawn, how high its foot is over the unit's feet in world
   * units, and how many plate pixels above that it starts, clear of any plate under it on the same hex.
   */
  plateShown?: boolean;
  plateLift?: number;
  plateRaise?: number;
  /**
   * Sharing its hex with other plates: where the column of them stands (the middle of those on the hex, so it is
   * one straight column), and how many plate pixels up its top is, for whatever hangs over it. Null alone.
   */
  plateColumn?: { x: number; z: number; top: number } | null;
  /** Its status badges, and what they were last drawn for. */
  badges?: THREE.Sprite | null;
  badgesKey?: string;
  /** Its mark (UnitWords.mark), and what it was last drawn for. */
  mark?: THREE.Sprite | null;
  markKey?: string;
  label: THREE.Sprite | null;
  labelText: string;
  /** What its tag should show, kept so the XP glow can redraw it between updates. */
  labelWant?: { label?: string; plate?: PlateStats; tone?: PlateTone; size: number; asleep?: boolean; stack?: number };
  /** The XP bar glows until this time on the render clock; `glowing` is whether it is drawn so now. */
  glowUntil: number;
  glowing: boolean;
  /** Which of the heroes on its hex it is, so its speech clears every plate stacked there. */
  stack: number;
}

/** What is to be written over a unit. */
export interface UnitWords {
  /** The conditions on it, shown as a row of badges over its head until each wears off. */
  effects?: Badge[];
  /**
   * One badge held over it, larger, bobbing and pulsing, and shown whatever its plate and badges do (a fight hides
   * those but for whoever is acting or pointed at): what must be seen from across the field. A hero down (DOWN_MARK).
   */
  mark?: Badge;
  size: number;
  label?: string;
  /** HP and any shield, and for a hero their level, drawn with the name. */
  plate?: PlateStats;
  /** Whose it is, which colours the name and the HP (see PlateTone). */
  tone?: PlateTone;
  /** Several sharing a hex: which of them this is, so their plates are stacked instead of overlapping. */
  stack?: number;
  down?: boolean;
  /** Its name tag goes once it is down and lying (a dead enemy): it would only be in the way. A fallen hero keeps theirs, to be found and helped up. */
  nameless?: boolean;
  asleep?: boolean;
}

/** What the words need of the renderer. */
export interface WordsHost {
  unit(id: string): WordedFigure | undefined;
  units(): Iterable<[string, WordedFigure]>;
  /** The render clock, seconds. */
  now(): number;
  /** Run `run` in `seconds` from now, on the render clock. */
  later(run: () => void, seconds: number): void;
  /** Your own hero's id. */
  you(): string | undefined;
  /** In a fight, where a plate shows only for whoever is acting or pointed at. */
  fighting(): boolean;
  acting(id: string): boolean;
  /** The hex under the pointer (see key), or null. */
  pointedAt(): string | null;
  /** Nothing is written over this one for now (two in a conversation: the box has their words). */
  quiet(id: string): boolean;
  /** The ground there has come up, on arriving at a place that rises. */
  reached(x: number, z: number): boolean;
  /** Where a player seated at a table's bubble hangs from, or null. */
  seatedAt(id: string): THREE.Vector3 | null;
  /** A place on the map as it is drawn. */
  poiObject(id: string): THREE.Object3D | undefined;
  /** How far the camera sits from what it looks at, and how it is tilted. */
  distance(): number;
  pitch(): number;
  /** How much finer than its plates the view is drawn. */
  fine(): number;
  /** Height of the view on the page, in pixels. */
  viewHeight(): number;
  canvas(): HTMLCanvasElement;
  readonly camera: THREE.PerspectiveCamera;
  /** What the figures stand in. */
  readonly group: THREE.Group;
  readonly effects: Effects;
}

export class Words {
  constructor(private readonly host: WordsHost) {}

  private plateSpot = new THREE.Vector3();
  private floaters: Floater[] = [];
  /** The height of one view pixel, in the units an unattenuated sprite is sized in, this frame. */
  private labelRow = 0;
  /** Speech over units' heads, by unit id; kept apart from the unit so a change of gear does not cut it short. */
  private bubbles = new Map<string, Bubble>();

  /**
   * Show a line of chat in a speech bubble over a unit (a hero, a keeper, one of the pub's people)
   * for a few seconds. A new line from the same unit replaces the last. Text only.
   */
  say(unitId: string, text: string) {
    const clean = text.replace(/\s+/g, " ").trim();
    if (!clean || !this.host.unit(unitId)) return;
    this.dropBubble(unitId);
    const { texture, width, rows } = bubbleTexture(clean);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, sizeAttenuation: false, opacity: 0 }));
    sprite.renderOrder = 8;
    sprite.visible = false;
    sprite.layers.set(OVERLAY_LAYER);
    this.host.group.add(sprite);
    this.bubbles.set(unitId, { sprite, width, rows, age: 0, life: bubbleLife(clean), raise: 0, shift: 0 });
  }

  private dropBubble(unitId: string) {
    const b = this.bubbles.get(unitId);
    if (!b) return;
    this.host.group.remove(b.sprite);
    b.sprite.material.map?.dispose();
    b.sprite.material.dispose();
    this.bubbles.delete(unitId);
  }

  /**
   * Hang each bubble over its speaker's head, above their tag, and lift any that
   * would cover another bubble or a tag, lowest on screen first. Worked in view
   * pixels, so a bubble's pixels stay on the view's.
   */
  private placeBubbles(dt: number) {
    if (this.bubbles.size === 0) return;
    // In plate pixels, which are PIXEL screen pixels each however finely the world is drawn.
    const W = this.host.canvas().width / this.host.fine();
    const H = this.host.canvas().height / this.host.fine();
    const v = new THREE.Vector3();
    const screen = (unit: WordedFigure, anchor?: THREE.Vector3 | null) => {
      if (anchor) v.copy(anchor).project(this.host.camera);
      else v.set(unit.feet.x, unit.feet.y + unit.head, unit.feet.z).project(this.host.camera);
      return { x: ((v.x + 1) / 2) * W, y: ((v.y + 1) / 2) * H, behind: v.z > 1 };
    };
    type Box = { l: number; r: number; b: number; t: number };
    const taken: Box[] = [];
    // Plates being drawn, where each one sits (see layoutPlates): its foot may be above the head when it shares a hex.
    const tagTop = new Map<WordedFigure, number>();
    for (const unit of this.figures()) {
      if (!unit.label?.visible) continue;
      const head = screen(unit);
      const at = screen(unit, unit.label.position);
      const rows = unit.label.userData.rows as number;
      const w = rows * (unit.label.userData.aspect as number);
      const bottom = at.y + (unit.plateRaise ?? 5);
      tagTop.set(unit, bottom + rows - head.y);
      taken.push({ l: at.x - w / 2, r: at.x + w / 2, b: bottom, t: bottom + rows });
    }
    const placing: { id: string; b: Bubble; unit: WordedFigure; x: number; y: number; base: number; anchor: THREE.Vector3 | null; fixed: number }[] = [];
    for (const [id, b] of this.bubbles) {
      b.age += dt;
      const unit = this.host.unit(id);
      if (b.age >= b.life) {
        this.dropBubble(id);
        continue;
      }
      if (!unit || this.host.quiet(id)) {
        b.sprite.visible = false;
        continue;
      }
      // A player seated at a table: the bubble hangs beside their head, on the side nearer the edge of the view, where the zoomed-in table leaves room.
      const anchor = this.host.seatedAt(id);
      const at = screen(unit, anchor);
      if (at.behind) {
        b.sprite.visible = false;
        continue;
      }
      const fixed = anchor ? (at.x < W / 2 ? 1 : -1) * -(b.width / 2 + SIDE_GAP) : 0;
      placing.push({ id, b, unit, x: at.x, y: at.y, base: anchor ? -b.rows / 2 : (tagTop.get(unit) ?? 3) + 2, anchor, fixed });
    }
    placing.sort((p, q) => p.y + p.base - (q.y + q.base));
    const overlaps = (l: number, r: number, bottom: number, rows: number) => taken.find((o) => o.l < r && o.r > l && o.b < bottom + rows && o.t > bottom);
    for (const p of placing) {
      const { b, unit } = p;
      const half = b.width / 2;
      let bottom = p.y + p.base;
      let shift = p.fixed;
      for (let pass = 0; pass < 24; pass++) {
        const hit = overlaps(p.x + p.fixed - half, p.x + p.fixed + half, bottom, b.rows);
        if (!hit) break;
        bottom = hit.t + 1;
      }
      // Lifted off the top of the view: stay on screen, and step aside instead.
      const ceiling = H - 2 - b.rows;
      if (bottom > ceiling && ceiling > p.y + p.base) {
        bottom = ceiling;
        let side = 0;
        for (let pass = 0; pass < 24; pass++) {
          const hit = overlaps(p.x + shift - half, p.x + shift + half, bottom, b.rows);
          if (!hit) break;
          const right = hit.r + 1 - (p.x + shift - half);
          const left = hit.l - 1 - (p.x + shift + half);
          // Pick a side once, the nearer one, so it does not bounce between two neighbours.
          if (!side) side = right <= -left ? 1 : -1;
          shift += side > 0 ? right : left;
        }
      }
      // Kept inside the view sideways too.
      shift = Math.max(2 + half - p.x, Math.min(W - 2 - half - p.x, shift));
      taken.push({ l: p.x + shift - half, r: p.x + shift + half, b: bottom, t: bottom + b.rows });
      const want = bottom - (p.y + p.base);
      // Eased so a bubble slides out of the way instead of jumping, but snapped to whole pixels.
      const k = 1 - Math.exp(-dt * 14);
      b.raise += (want - b.raise) * k;
      b.shift += (shift - b.shift) * k;
      if (Math.abs(want - b.raise) < 0.5) b.raise = want;
      if (Math.abs(shift - b.shift) < 0.5) b.shift = shift;
      const s = b.sprite;
      s.visible = true;
      if (p.anchor) s.position.copy(p.anchor);
      else s.position.set(unit.feet.x, unit.feet.y + unit.head, unit.feet.z);
      s.center.set(0.5 - Math.round(b.shift) / b.width, -(p.base + Math.round(b.raise)) / b.rows);
      const tall = b.rows * this.labelRow;
      s.scale.set(tall * (b.width / b.rows), tall, 1);
      s.material.opacity = Math.min(1, b.age / 0.15, (b.life - b.age) / BUBBLE_FADE);
    }
  }

  /** Text rising off a unit: damage, healing, a condition's name. */
  floatOver(id: string, text: string, color: string) {
    this.float(id, text, color);
  }

  private float(unitId: string, text: string, color: string, opts: { life?: number; rise?: number; height?: number; at?: THREE.Vector3 } = {}) {
    const unit = this.host.unit(unitId);
    if (!unit) return;
    const map = textTexture(text, color);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false }));
    const height = opts.height ?? 0.45;
    // The texture is 24 rows tall and as wide as the text needs: keep its pixels square.
    sprite.scale.set((height * map.image.width) / 24, height, 1);
    sprite.position.copy(opts.at ?? unit.root.position.clone().add(new THREE.Vector3(0, unit.size + 0.5, 0)));
    sprite.renderOrder = 10;
    this.host.effects.fxGroup.add(sprite);
    this.floaters.push({ sprite, age: 0, life: opts.life, rise: opts.rise });
  }

  /**
   * What a hero just picked up, told over their head one thing at a time (gold, then XP, then the rest), each
   * rising off the plate and fading in about a second, a beat after the one before. XP is the Harbor's own pop,
   * motes and all. Easier to take in than the feed. `clear`: screen pixels to leave free over the plate, for a
   * button floating there, so the text rises above it rather than behind it.
   */
  pickups(unitId: string, lines: { text: string; color: string; xp?: number }[], opts: { clear?: number } = {}) {
    lines.forEach((line, i) =>
      this.host.later(() => {
        if (line.xp) return this.xpGain(unitId, line.xp);
        const unit = this.host.unit(unitId);
        if (!unit) return;
        const head = unit.goal.clone().add(new THREE.Vector3(0, unit.size * 0.75, 0.05));
        const top = Math.max(head.y + 0.4, this.plateTop(unit) ?? 0) + this.pixelsHigh(head, opts.clear ?? 0);
        this.float(unitId, line.text, line.color, { life: 1.05, rise: 0.6, height: 0.38, at: new THREE.Vector3(head.x, top + 0.3, head.z) });
      }, i * PICKUP_GAP),
    );
  }

  /**
   * A hero earned XP: a short burst of gold and pale-blue pixel motes rising
   * off their head and fading, a crisp "+N XP", and their plate's XP bar lit
   * up for a moment. `levelUp` adds a bigger flourish: more motes, a gold
   * burst, a ring of motes thrown outward and "LEVEL UP" over the top.
   */
  xpGain(unitId: string, amount: number, levelUp = false) {
    const unit = this.host.unit(unitId);
    if (!unit || !(amount > 0 || levelUp)) return;
    if (levelUp && unitId === this.host.you()) sounds.levelUp();
    const head = unit.goal.clone().add(new THREE.Vector3(0, unit.size * 0.75, 0.05));
    // Everything rises clear of the plate, which floats a fixed number of screen pixels over the head.
    const top = Math.max(head.y + 0.4, this.plateTop(unit) ?? 0);
    const above = (y: number) => new THREE.Vector3(head.x, y, head.z);
    const count = levelUp ? 22 : 10;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.6;
      const spread = levelUp ? 0.55 : 0.35;
      const from = head.clone().add(new THREE.Vector3(Math.cos(a) * spread * Math.random(), Math.random() * 0.25, Math.sin(a) * 0.1));
      const to = new THREE.Vector3(from.x + Math.cos(a) * (levelUp ? 0.45 : 0.15), top + 0.15 + Math.random() * (levelUp ? 0.9 : 0.45), from.z);
      const life = 0.7 + Math.random() * 0.4;
      // The mote is 4 of its tile's 16 pixels: about two of a hero sprite's pixels across.
      const size = 0.4 + Math.random() * 0.25;
      // Each mote starts a little late, so the burst ripples rather than pops.
      const delay = Math.random() * 0.18;
      this.host.later(() => this.host.effects.spawnFx("mote", XP_MOTES[i % XP_MOTES.length], false, { from, to, life, size: [size, size * 0.5], spin: 0, fade: true }), delay);
    }
    if (amount > 0) this.float(unitId, `+${amount} XP`, "#ffe27a", { life: 1.1, rise: 0.6, height: 0.4, at: above(top + 0.3) });
    unit.glowUntil = this.host.now() + (levelUp ? 1.2 : 0.7);
    this.applyLabel(unit);
    if (levelUp) {
      this.host.effects.spawnFx("burst", "#ffd23f", false, { from: head, to: head, life: 0.45, size: [0.8, 2.4], spin: 0.6, fade: true });
      this.host.later(() => this.float(unitId, "LEVEL UP", "#ffd23f", { life: 1.6, rise: 0.5, height: 0.5, at: above(top + 0.8) }), 0.25);
    }
  }

  /** Text rising off a place: the damage a crate takes. */
  floatAt(poiId: string, text: string, color: string) {
    const g = this.host.poiObject(poiId);
    if (!g) return;
    const box = new THREE.Box3().setFromObject(g);
    if (box.isEmpty()) return;
    const map = textTexture(text, color);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false }));
    sprite.scale.set((0.45 * map.image.width) / 24, 0.45, 1);
    sprite.position.set((box.min.x + box.max.x) / 2, box.max.y + 0.35, (box.min.z + box.max.z) / 2);
    sprite.renderOrder = 10;
    this.host.effects.fxGroup.add(sprite);
    this.floaters.push({ sprite, age: 0 });
  }

  /** Put away a mark's sprite (`old`), and make one for `mark` in its place (markTexture), over everything else: null for none. */
  private markSprite(old: THREE.Sprite | null, mark: Badge | undefined): THREE.Sprite | null {
    if (old) {
      old.material.map?.dispose();
      old.material.dispose();
      this.host.group.remove(old);
    }
    if (!mark) return null;
    const { texture, aspect } = markTexture(mark);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true }));
    sprite.renderOrder = 7;
    sprite.layers.set(OVERLAY_LAYER);
    sprite.userData.aspect = aspect;
    this.host.group.add(sprite);
    return sprite;
  }

  /** Drawn afresh: the plates' faces have loaded, and those drawn before they had are in a stand-in's. */
  redrawPlates() {
    for (const unit of this.figures()) {
      unit.labelText = "";
      this.applyLabel(unit);
    }
  }

  /** The start of a frame, before anything is moved: which plates are drawn in it, and how big. */
  layOut() {
    // The height of one view pixel, in the units an unattenuated sprite is sized in.
    this.labelRow = (this.host.fine() * 2 * Math.tan(THREE.MathUtils.degToRad(this.host.camera.fov / 2))) / this.host.canvas().height;
    const medal = medalAt(this.host.distance());
    if (medal !== this.medal) {
      this.medal = medal;
      for (const unit of this.figures()) this.applyLabel(unit);
    }
    this.layoutPlates();
  }

  /** Hang a unit's plate over it where it stands this frame: its feet at `ground`, and `perch` up on a stool. */
  hangPlate(id: string, unit: WordedFigure, ground: number, perch: number) {
    const { label, root: { position: p } } = unit;
    if (!label) return;
    // A plate waits for the ground under it to come up, and in a fight for its turn or the pointer (see layoutPlates).
    label.visible = unit.root.visible && unit.plateShown !== false && !this.host.quiet(id) && this.host.reached(p.x, p.z);
    const column = unit.plateColumn;
    label.position.set(column?.x ?? p.x, ground + (unit.plateLift ?? label.userData.lift) + perch, column?.z ?? p.z);
    const rows = label.userData.rows as number;
    label.center.set(0.5, -(unit.plateRaise ?? 5) / rows);
    const tall = rows * this.labelRow;
    label.scale.set(tall * label.userData.aspect, tall, 1);
  }

  /** Hang a unit's badges and its mark over it, over its plate if that is drawn. */
  hangBadges(id: string, unit: WordedFigure, ground: number) {
    const p = unit.root.position;
    if (unit.badges) {
      // Over the name tag or plate, and with it hidden in a fight while the plate is.
      unit.badges.visible = unit.root.visible && unit.plateShown !== false && !this.host.quiet(id);
      const bar = ground + unit.head + 0.4;
      const tag = this.plateTop(unit);
      const over = tag !== null ? Math.max(bar, tag + 0.2) : bar;
      const tall = 0.3;
      unit.badges.position.set(p.x, over, p.z);
      unit.badges.scale.set(tall * (unit.badges.userData.aspect as number), tall, 1);
    }
    if (unit.mark) {
      // Over its tag (a fallen hero keeps theirs), or its head; hidden only with the unit, or in a quiet moment.
      unit.mark.visible = unit.root.visible && !this.host.quiet(id);
      const tag = this.plateTop(unit);
      const base = Math.max(ground + unit.head + 0.4, tag !== null ? tag + 0.2 : 0);
      const beat = this.host.now() * MARK.speed;
      unit.mark.position.set(p.x, base + MARK.bob * Math.sin(beat), p.z);
      unit.mark.scale.set(MARK.tall * (unit.mark.userData.aspect as number), MARK.tall, 1);
      unit.mark.material.opacity = 0.75 + 0.25 * Math.sin(beat * 1.5);
    }
  }

  /** The end of a frame: the bubbles put over their speakers. */
  step(dt: number) {
    this.placeBubbles(dt);

    // An XP glow on a plate has run its course: draw the bar plain again.
    for (const unit of this.figures()) if (unit.glowing && this.host.now() >= unit.glowUntil) this.applyLabel(unit);
  }

  /** What rises off the figures, rising: after the effects have moved on, since a blow of theirs that lands in this frame starts some of it. */
  rise(dt: number) {
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.age += dt;
      const life = f.life ?? 1.0;
      f.sprite.position.y += dt * (f.rise ?? 1.4);
      // Holds solid for the first part of its life, then fades.
      f.sprite.material.opacity = Math.max(0, Math.min(1, (1 - f.age / life) * 1.6));
      if (f.age >= life) {
        this.dropFloater(f);
        this.floaters.splice(i, 1);
      }
    }
  }

  /** What a unit is to have over it: its plate, its badges, its mark. */
  dress(unit: WordedFigure, w: UnitWords) {
    unit.labelWant = { label: w.label, plate: w.plate, tone: w.tone, size: w.size, asleep: w.asleep, stack: w.stack };
    this.applyLabel(unit);

    // What it is under, badged over its head until each wears off. Redrawn only when the list or a count changes.
    const effects = w.down ? [] : (w.effects ?? []);
    const key = badgesKey(effects);
    if (key !== (unit.badgesKey ?? "")) {
      unit.badgesKey = key;
      if (unit.badges) {
        unit.badges.material.map?.dispose();
        unit.badges.material.dispose();
        this.host.group.remove(unit.badges);
        unit.badges = null;
      }
      if (effects.length > 0) {
        const { texture, aspect } = badgeTexture(effects);
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true }));
        sprite.renderOrder = 7;
        sprite.layers.set(OVERLAY_LAYER);
        sprite.userData.aspect = aspect;
        unit.badges = sprite;
        this.host.group.add(sprite);
      }
    }
    // Its mark, if it has one: redrawn only when it changes.
    const marks = w.mark ? [w.mark] : [];
    const markKey = badgesKey(marks);
    if (markKey !== (unit.markKey ?? "")) {
      unit.markKey = markKey;
      unit.mark = this.markSprite(unit.mark ?? null, w.mark);
    }
  }

  /** Everything over a unit that is gone, put away. */
  undress(unit: WordedFigure) {
    if (unit.badges) {
      this.host.group.remove(unit.badges);
      unit.badges.material.map?.dispose();
      unit.badges.material.dispose();
    }
    unit.mark = this.markSprite(unit.mark ?? null, undefined);
    this.dropLabel(unit);
  }

  dispose() {
    for (const id of [...this.bubbles.keys()]) this.dropBubble(id);
    for (const f of this.floaters) this.dropFloater(f);
    this.floaters = [];
  }

  private *figures() {
    for (const [, unit] of this.host.units()) yield unit;
  }

  private dropFloater(f: Floater) {
    this.host.effects.fxGroup.remove(f.sprite);
    f.sprite.material.map?.dispose();
    f.sprite.material.dispose();
  }

  /** How much world height looks `px` screen pixels tall, straight up the screen at `at`. */
  private pixelsHigh(at: THREE.Vector3, px: number): number {
    if (!(px > 0)) return 0;
    const depth = -this.plateSpot.copy(at).applyMatrix4(this.host.camera.matrixWorldInverse).z;
    const height = this.host.viewHeight();
    if (!(depth > 0) || !(height > 0)) return 0;
    const perPx = (2 * Math.tan(THREE.MathUtils.degToRad(this.host.camera.fov / 2)) * depth) / height;
    // A world-height rise looks shorter by the camera's tilt, as for the plate.
    return (px * perPx) / Math.max(0.3, Math.cos(this.host.pitch()));
  }

  /** Where the top of a unit's plate is, in world height, as it is drawn now. Null without a plate, or with it hidden. */
  private plateTop(unit: WordedFigure): number | null {
    const label = unit.label;
    if (!label || !label.visible) return null;
    const rows = label.userData.rows as number;
    // An unattenuated sprite's size scales with its distance in front of the camera.
    const depth = -this.plateSpot.copy(label.position).applyMatrix4(this.host.camera.matrixWorldInverse).z;
    const row = (this.host.fine() * 2 * Math.tan(THREE.MathUtils.degToRad(this.host.camera.fov / 2))) / this.host.canvas().height;
    if (!(depth > 0) || !(rows > 0)) return null;
    // The plate is offset straight up the screen; a world-height rise looks shorter by the camera's tilt.
    const tilt = Math.max(0.3, Math.cos(this.host.pitch()));
    // In a column of plates on one hex, the top of the whole column, so what hangs over it clears them all.
    const top = unit.plateColumn?.top ?? (unit.plateRaise ?? 5) + rows;
    return label.position.y + (top * row * depth) / tilt;
  }

  /** The world height that clears a unit and everything hung over it as drawn now: its plate, its badges, its mark. For something drawn above them all. */
  topOf(unit: WordedFigure, head: number): number {
    let top = Math.max(head, this.plateTop(unit) ?? head);
    for (const hung of [unit.badges, unit.mark]) if (hung?.visible) top = Math.max(top, hung.position.y + hung.scale.y * (1 - hung.center.y));
    return top;
  }

  /**
   * Which plates are drawn this frame, and where. Out of a fight, everyone's. In one, a plate would only clutter
   * the field: it shows for whoever's turn it is, and for whoever is on the hex under the pointer (or the one a tap
   * on a touch screen is showing), and nobody else.
   *
   * Plates shown on one hex (a friend and an enemy can share it) stand in a column from the highest head there, in
   * the order they stand on it, each clear of the one under it. A plate alone on its hex sits just over its own head.
   */
  private layoutPlates() {
    const fighting = this.host.fighting();
    const pointed = this.host.pointedAt();
    const byHex = new Map<string, WordedFigure[]>();
    for (const [id, unit] of this.host.units()) {
      unit.plateShown = !fighting || this.host.acting(id) || (pointed !== null && (unit.hexes?.includes(pointed) ?? unit.hex === pointed));
      if (!unit.label || !unit.plateShown || !unit.root.visible || this.host.quiet(id)) continue;
      const hex = unit.hex ?? id;
      const on = byHex.get(hex);
      if (on) on.push(unit);
      else byHex.set(hex, [unit]);
    }
    for (const unit of this.figures()) unit.plateColumn = null;
    for (const on of byHex.values()) {
      on.sort((a, b) => a.stack - b.stack);
      const lift = Math.max(...on.map((u) => u.label!.userData.lift as number));
      let raise = 5;
      for (const unit of on) {
        unit.plateLift = on.length > 1 ? lift : (unit.label!.userData.lift as number);
        unit.plateRaise = raise;
        raise += (unit.label!.userData.rows as number) + 2;
      }
      if (on.length > 1) {
        const x = on.reduce((s, u) => s + u.feet.x, 0) / on.length;
        const z = on.reduce((s, u) => s + u.feet.z, 0) / on.length;
        for (const unit of on) unit.plateColumn = { x, z, top: raise - 2 };
      }
    }
  }

  /** Draw (or redraw) a unit's name tag or plate: on a change, and as an XP glow on its bar starts and ends. */
  applyLabel(unit: WordedFigure) {
    const lw = unit.labelWant;
    if (!lw) return;
    unit.glowing = this.host.now() < unit.glowUntil;
    // Zoomed in close, a hero's level is on a bigger medallion (medalAt).
    const sized = lw.plate?.level !== undefined && this.medal !== 1 ? { ...lw.plate, medal: this.medal } : lw.plate;
    const plate = sized && unit.glowing ? { ...sized, glow: true } : sized;
    // A dead enemy, fallen, goes without its name.
    const label = unit.nameless && unit.down && unit.lying ? undefined : lw.label;
    // A plate with no name to it still shows its bars; a tag with no name is nothing.
    const labelKey = label !== undefined && (label || plate?.hp !== undefined) ? plateKey(label, plate, lw.tone) : "";
    if (labelKey !== unit.labelText) {
      this.dropLabel(unit);
      unit.labelText = labelKey;
      if (label !== undefined && labelKey) {
        const { texture, aspect, rows } = labelTexture(label, plate, lw.tone);
        // A fixed size on screen, whatever the zoom: `rows` plate pixels tall, each PIXEL screen pixels.
        unit.label = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, sizeAttenuation: false }));
        unit.label.layers.set(OVERLAY_LAYER);
        unit.label.userData.aspect = aspect;
        unit.label.userData.rows = rows;
        unit.label.userData.lift = lw.asleep ? lw.size * LYING + 0.3 : (unit.top ?? lw.size) + 0.3;
        unit.label.renderOrder = 7;
        // Until the frame loop lays it out (see layoutPlates): five of its own pixels clear of the head.
        unit.label.center.set(0.5, -5 / rows);
        this.host.group.add(unit.label);
      }
    }
  }

  private dropLabel(unit: WordedFigure) {
    if (!unit.label) return;
    this.host.group.remove(unit.label);
    unit.label.material.map?.dispose();
    unit.label.material.dispose();
    unit.label = null;
  }
  /** How big the plates' level medallions are drawn now (medalAt), so a step in zoom redraws them. */
  private medal = 1;
}
