// A number that has changed, or would: arrows the way it goes (one to three, by how much), in green where that is
// better and red where it is worse, the stronger the bigger the change (changeSize.ts). What is written beside the
// arrows is the caller's.

import type { CSSProperties, ReactNode } from "react";
import { changeSize, type ChangeUnit } from "./changeSize";
import "./changeMark.css";

const HOW_MUCH = ["", "a little", "a lot", "hugely"] as const;

export function ChangeMark({ from, to, unit, higherIsBetter, children }: { from: number; to: number; unit?: ChangeUnit; higherIsBetter?: boolean; children?: ReactNode }) {
  const { tone, way, arrows, strength } = changeSize(from, to, { unit, higherIsBetter });
  if (tone === "same") return <span className="change-mark muted">{children ?? "·"}</span>;
  const said = `${tone === "good" ? "Better" : "Worse"}, ${HOW_MUCH[arrows]}`;
  return (
    <span className={`change-mark ${tone}`} style={{ "--strength": `${Math.round(strength * 100)}%` } as CSSProperties} title={said}>
      <span className="change-arrows" role="img" aria-label={said}>{(way === "up" ? "▲" : "▼").repeat(arrows)}</span>
      {children !== undefined && <> {children}</>}
    </span>
  );
}
