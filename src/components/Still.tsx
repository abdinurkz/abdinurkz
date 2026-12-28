import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Kind } from "@/world/plan";

/** A new chapter has no picture of its own until `npm run stills` takes one, so it borrows this one. */
const borrowed: Partial<Record<Kind, string>> = { company: "light", work: "finora" };
const taken = (chapter: string) => existsSync(join(process.cwd(), "public/stills", `${chapter}-wide.webp`));

/**
 * A picture of the chapter, taken from the 3D world. The first one shows while the world loads. The
 * others appear only where the world can't run, or for readers who ask for less motion.
 */
export function Still({ chapter, kind, first = false }: { chapter: string; kind: Kind; first?: boolean }) {
  const file = `/stills/${taken(chapter) ? chapter : (borrowed[kind] ?? chapter)}`;
  return (
    <picture className="still">
      <source media="(max-aspect-ratio: 23/25)" srcSet={`${file}-tall.webp`} />
      {/* The world draws over this picture, so it needs one exact crop for each shape of window. */}
      <img src={`${file}-wide.webp`} alt="" decoding="async" loading={first ? "eager" : "lazy"} fetchPriority={first ? "high" : "low"} />
    </picture>
  );
}
