// The line you type into a place's chat (the Harbor, a hut, the pub), with
// its Say button and the emote wheel (EmoteWheel.tsx). What is being typed is
// kept here and not in the place's view, so a keystroke draws this row again
// and nothing else. A line that is only an emote's name after a slash (/wave)
// is that emote, not a line to say. On a phone the wheel's button is not in the
// row but in the camera's rail (`rail`), as on a map: the row is short of room
// there, and the wheel can be had with the talk folded away.

import { useState } from "react";
import { createPortal } from "react-dom";
import { emoteTyped, type Emote } from "@heylets/world";
import { EmoteWheel } from "./EmoteWheel";
import { PHONE_QUERY, useMedia } from "./useMedia";

interface Props {
  placeholder: string;
  onSay(text: string): void;
  onEmote?(emote: Emote): void;
  /** The view's camera rail (WorldRenderer `rail`), where a phone has the emote wheel's button; without one it stays in the row. */
  rail?: HTMLElement | null;
}

export function ChatInput({ placeholder, onSay, onEmote, rail }: Props) {
  const inRail = useMedia(PHONE_QUERY) && rail;
  const [text, setText] = useState("");
  const say = () => {
    if (!text.trim()) return;
    const emote = onEmote ? emoteTyped(text) : null;
    if (emote) onEmote!(emote);
    else onSay(text);
    setText("");
  };
  return (
    <div className="row">
      {onEmote && (inRail ? createPortal(<EmoteWheel onEmote={onEmote} tab />, inRail) : <EmoteWheel onEmote={onEmote} />)}
      <input value={text} maxLength={200} placeholder={placeholder} enterKeyHint="send" autoComplete="off" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && say()} />
      {/* Pressing it leaves the cursor in the line, so a phone's keyboard stays up and nothing moves from under the finger. */}
      <button disabled={!text.trim()} onMouseDown={(e) => e.preventDefault()} onClick={say}>Say</button>
    </div>
  );
}
