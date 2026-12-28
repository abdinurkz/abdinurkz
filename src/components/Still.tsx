import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Kind } from "@/world/plan";

/** A new chapter has no picture of its own until `npm run stills` takes one, so it borrows this one. */
const borrowed: Partial<Record<Kind, string>> = { company: "light", work: "finora" };
const taken = (chapter: string) => existsSync(join(process.cwd(), "public/stills", `${chapter}-wide.webp`));

/** The picture for each shape of window, up to this aspect ratio. Wider windows take the wide one. */
const shapes = [["tall", "11/10"]];
/** The world fits the name into the window, so the first picture has to do that for more shapes. */
const firstShapes = [["tall", "3/5"], ["tablet", "4/5"], ["square", "11/10"], ["desk", "3/2"]];

/**
 * A picture of the chapter, taken from the 3D world. The first one shows while the world loads. The
 * others appear only where the world can't run, or for readers who ask for less motion.
 */
export function Still({ chapter, kind, first = false }: { chapter: string; kind: Kind; first?: boolean }) {
  const file = `/stills/${taken(chapter) ? chapter : (borrowed[kind] ?? chapter)}`;
  return (
    <picture className="still">
      {(first ? firstShapes : shapes).map(([shape, ratio]) => <source key={shape} media={`(max-aspect-ratio: ${ratio})`} srcSet={`${file}-${shape}.webp`} />)}
      {/* The world draws over this picture, so it needs one exact crop for each shape of window. */}
      <img src={`${file}-wide.webp`} alt="" decoding="async" loading={first ? "eager" : "lazy"} fetchPriority={first ? "high" : "low"} />
    </picture>
  );
}
