// The two panels every place with company has: who is inside, and what they say.

import { useEffect, useRef, type ReactNode } from "react";
import type { Emote } from "@heylets/world";
import { ChatInput } from "../ChatInput";
import { CrewRoster, type RosterMember } from "../CrewRoster";
import { DragPanel } from "../DragPanel";
import type { useHeroSheet } from "../HeroSheet";
import type { ChatLine } from "../useRoom";

/** What every room says about someone in it, as far as the roster needs. */
type Someone = Pick<RosterMember, "id" | "name" | "classId" | "level" | "outfit">;

/** Who is inside: a press on one of them opens their sheet. `tags` is what to say beside a name ("owner"). */
export function InsidePanel({ id, you, heading, people, tags, sheet }: { id: string; you: string; heading: ReactNode; people: Someone[]; tags?(id: string): string[] | undefined; sheet: ReturnType<typeof useHeroSheet> }) {
  return (
    <DragPanel id={id} title="Inside" foldOnPhone className="crew roster-panel">
      <CrewRoster
        you={you}
        heading={heading}
        members={people.map((p) => ({ id: p.id, name: p.name, classId: p.classId, level: p.level, outfit: p.outfit, here: true, tags: tags?.(p.id) }))}
        onOpen={sheet.toggle}
        openId={sheet.open}
      />
    </DragPanel>
  );
}

/** A place's connection, as far as its chat needs it. */
type Speaks = (m: { type: "say"; text: string } | { type: "emote"; emote: Emote }) => void;

/** What is said here, newest at the bottom, and saying something. `empty` is what stands there until somebody has. */
export function ChatPanel({ id, title, lines, empty, placeholder = "Say something…", send, rail }: { id: string; title: string; lines: ChatLine[]; empty: string; placeholder?: string; send: Speaks; rail: HTMLElement | null }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [lines.length]);
  return (
    <DragPanel id={id} title={title} foldOnPhone expandable movable className="chat panel harbor-chat timber">
      <div className="chat-lines">
        {lines.length === 0 && <div className="muted">{empty}</div>}
        {lines.map((l, i) => <div key={i} className="line hero"><strong>{l.name}: </strong>{l.text}</div>)}
        <div ref={end} />
      </div>
      <ChatInput placeholder={placeholder} onSay={(text) => send({ type: "say", text })} onEmote={(emote) => send({ type: "emote", emote })} rail={rail} />
    </DragPanel>
  );
}
