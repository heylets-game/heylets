// Reading what a client sent. A message is anything at all until each part of it has been looked at: these say what a
// part is, or that it is not one. What is done with a message (actions.ts, devops.ts) sees only what came through here.

import type { HexPos } from "@heylets/core";
import type { Lean } from "./geometry";

/** A client's message, or part of one, with nothing in it looked at yet. */
export type Message = Readonly<Record<string, unknown>>;

/** `raw` as a message: with nothing in it, if it is not one. */
export const messageOf = (raw: unknown): Message => (raw && typeof raw === "object" ? (raw as Message) : {});

/** A name or an id: some text, and not much of it. */
export const isText = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 64;
/** A number that can be reckoned with. */
export const isNumber = (v: unknown): v is number => Number.isFinite(v);
/** A whole number, none or more: a place in a list, or a thing's own number. */
export const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
export const isHex = (v: unknown): v is HexPos => Number.isInteger(messageOf(v).q) && Number.isInteger(messageOf(v).r);

/** The hex it names and nothing else sent with it, or undefined. */
export const hexIn = (v: unknown): HexPos | undefined => (isHex(v) ? { q: v.q, r: v.r } : undefined);
/** Where in a hex something is aimed, or undefined; the rules keep it inside that hex (geometry.ts leanWithin). */
export const leanIn = (v: unknown): Lean | undefined => {
  const { q, r } = messageOf(v);
  return isNumber(q) && isNumber(r) ? { q, r } : undefined;
};
/** A spot or a direction in a ship's own frame, or undefined. */
export const aimIn = (v: unknown): { x: number; y: number } | undefined => {
  const { x, y } = messageOf(v);
  return isNumber(x) && isNumber(y) ? { x, y } : undefined;
};
