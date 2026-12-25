// What the sea bag's pieces share: the things in it as they lie on a grid, what is in hand, and what a stack is counted
// under.

import { itemSize, charterItem, charterKey } from "@heylets/world";
import { type Shape } from "../ui/packLayout";
import { type Stack } from "../ui/Slots";
import { U } from "./sizes";

/** Where the pointer is, in screen pixels. */
export type Point = { clientX: number; clientY: number };

export const shapeOf = (s: Stack): Shape => ({ key: s.key, ...(s.t === "gear" ? itemSize(s.item) : { w: 1, h: 1 }) });
/** The biggest a square icon can be drawn in a footprint, on squares `u` pixels wide. */
export const iconPx = (w: number, h: number, u = U) => Math.round(Math.min(w, h) * u * (Math.min(w, h) === 1 ? 0.82 : 0.9));

/** The two grids a thing can lie in: the pack, and the one open beside it (a chest, or your side of a trade). */
export type Zone = "pack" | "chest";
/** What is in hand, and where it was lifted from: a grid, or off the figure. */
export type Held = { stack: Stack; from: Zone | "worn" };
export type Verdict = "ok" | "swap" | "bad";
/** A stack that can be split, and so moved in part: a material's, or (at the town chest) charters'. */
export type Splittable = Extract<Stack, { t: "mat" | "stone" }>;
/** What a stack is counted under on either side: a material's kind, or a charter's kind as an item. Gear is not counted. */
export const countKey = (s: Stack): string => (s.t === "mat" ? s.kind : s.t === "stone" ? charterItem(s.stone) : s.t === "use" ? s.kind : "");
/** The first stack of a kind of thing, which is where it lies when it first arrives. */
export const firstKey = (s: Splittable): string => (s.t === "mat" ? `mat:${s.kind}:0` : `stone:${charterKey(s.stone)}:0`);
/** A decoration kept in a chest lies on its grid too, a square each. */
export const decorKey = (id: number) => `decor:${id}`;
/** How things are handled between the bag and a chest, in the chest's foot. */
export const CHEST_KEYS = { mouse: "Shift-click sends a thing across · right-click splits a stack", touch: "Tap a thing to pick it up · hold it to read or split it" };
