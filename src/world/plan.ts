import type { SightName } from "./sights";

/** The order and length of the story's chapters. The page and the world both follow this plan. */
export type Kind = "title" | "name" | "fire" | "company" | "work" | "sky" | "end";

export type Chapter = {
  id: string;
  kind: Kind;
  /** How far the reader scrolls while the words are on screen, in screen heights. */
  hold: number;
  /** How far the reader scrolls on the way to the next chapter, in screen heights. */
  travel: number;
  /** The best moment to stop at, from 0 at the start of the hold to 1 at its end. */
  rest: number;
  /** Nur is the elder in this chapter. */
  elder?: boolean;
  /** The side of the road on which the fire stands: 1 is right and -1 is left. The words take the other side. */
  side?: 1 | -1;
  /** What stands beside the fire. */
  sight?: SightName;
};
/** A chapter with its place in the story, from its first moment to the moment Nur moves on. */
export type Beat = Chapter & { start: number; end: number };
export type Plan = { beats: Beat[]; length: number };

export function planFor(companies: { id: string; sight?: SightName }[], works: { id: string; elder?: boolean }[]): Plan {
  const chapters: Chapter[] = [
    { id: "title", kind: "title", hold: 0.5, travel: 1.3, rest: 0 },
    { id: "name", kind: "name", hold: 1.1, travel: 2, rest: 0.5 },
    { id: "light", kind: "fire", hold: 1.5, travel: 2, rest: 0.8, side: 1 },
    ...companies.map(({ id, sight }, i): Chapter => ({ id, kind: "company", hold: 1.8, travel: 1.9, rest: 0.82, side: i % 2 ? 1 : -1, sight })),
    ...works.map(({ id, elder }): Chapter => ({ id, kind: "work", hold: 1.1, travel: 1, rest: 0.5, elder })),
    { id: "tools", kind: "sky", hold: 1.6, travel: 2.4, rest: 0.85 },
    { id: "contact", kind: "end", hold: 0.4, travel: 0, rest: 1 },
  ];
  // The walk from the last fire goes all the way into the yurt.
  const last = chapters.findLast((c) => c.kind === "company" || c.kind === "fire");
  if (last) last.travel = 3;
  let at = 0;
  const beats = chapters.map((chapter) => {
    const start = at;
    const end = start + chapter.hold;
    at = end + chapter.travel;
    return { ...chapter, start, end };
  });
  return { beats, length: at };
}

export const restOf = (beat: Beat) => beat.start + (beat.end - beat.start) * beat.rest;
