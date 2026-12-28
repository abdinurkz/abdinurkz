/** The name, as plump letters cut from Rubik Black (SIL Open Font License). */
import { readFileSync } from "node:fs";
import opentype from "opentype.js";
import { decompress } from "wawoff2";
import type { Part } from "./nur.ts";
import { abs, hypot, max, min, noise, type Field } from "./sdf.ts";

const FONT = "node_modules/@fontsource/rubik/files/rubik-latin-900-normal.woff2";
const HEIGHT = 3;
const DEPTH = 0.42;
const ROUND = 0.17;

type Segment = [number, number, number, number];

/** Flattens a glyph into straight segments, scaled so that capitals are HEIGHT metres tall. */
function outline(glyph: opentype.Glyph, scale: number) {
  const segments: Segment[] = [];
  let [x, y, sx, sy] = [0, 0, 0, 0];
  const line = (a: number, b: number) => {
    if (a !== x || b !== y) segments.push([x * scale, y * scale, a * scale, b * scale]);
    [x, y] = [a, b];
  };
  const curve = (f: (t: number) => [number, number]) => {
    for (let i = 1; i <= 14; i++) line(...f(i / 14));
  };
  for (const c of glyph.path.commands) {
    const [x0, y0] = [x, y];
    if (c.type === "M") [x, y, sx, sy] = [c.x, c.y, c.x, c.y];
    else if (c.type === "L") line(c.x, c.y);
    else if (c.type === "Q")
      curve((t) => [
        (1 - t) ** 2 * x0 + 2 * (1 - t) * t * c.x1 + t * t * c.x,
        (1 - t) ** 2 * y0 + 2 * (1 - t) * t * c.y1 + t * t * c.y,
      ]);
    else if (c.type === "C")
      curve((t) => [
        (1 - t) ** 3 * x0 + 3 * (1 - t) ** 2 * t * c.x1 + 3 * (1 - t) * t * t * c.x2 + t ** 3 * c.x,
        (1 - t) ** 3 * y0 + 3 * (1 - t) ** 2 * t * c.y1 + 3 * (1 - t) * t * t * c.y2 + t ** 3 * c.y,
      ]);
    else line(sx, sy);
  }
  return segments;
}

/** Distance to the outline: negative inside the letter. */
const flat = (segments: Segment[]) => (x: number, y: number) => {
  let best = Infinity;
  let winding = 0;
  for (const [ax, ay, bx, by] of segments) {
    const [dx, dy, px, py] = [bx - ax, by - ay, x - ax, y - ay];
    const t = max(0, min(1, (px * dx + py * dy) / (dx * dx + dy * dy)));
    best = min(best, hypot(px - dx * t, py - dy * t));
    if (ay <= y !== by <= y) {
      const side = dx * py - dy * px;
      if (by > ay && side > 0) winding++;
      if (by < ay && side < 0) winding--;
    }
  }
  return winding ? -best : best;
};

export async function letters(text: string): Promise<Part[]> {
  const file = await decompress(readFileSync(FONT));
  const font = opentype.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
  const scale = HEIGHT / font.charToGlyph("I").getMetrics().yMax;
  return [...new Set(text)].map((char) => {
    const glyph = font.charToGlyph(char);
    const box = glyph.getMetrics();
    const [x0, x1] = [box.xMin * scale, box.xMax * scale];
    const shape = flat(outline(glyph, scale));
    const field: Field = (x, y, z) => {
      const d = shape(x, y) + 0.02;
      // The face swells a little towards the middle of each stroke, like a stuffed toy.
      const depth = DEPTH + 0.09 * (1 - Math.exp(min(0, d) * 5)) + 0.004 * noise(x * 2.2, y * 2.2, z);
      const a = d + ROUND;
      const b = abs(z) - depth + ROUND;
      return min(max(a, b), 0) + hypot(max(a, 0), max(b, 0)) - ROUND;
    };
    return {
      name: `letter_${char}`,
      pivot: [0, 0, 0],
      field,
      extras: { x0, x1, advance: (glyph.advanceWidth ?? 0) * scale },
      options: {
        bounds: { min: [x0 - 0.12, -0.12, -0.62], max: [x1 + 0.12, HEIGHT + 0.16, 0.62] },
        cell: 0.042,
        triangles: 2600,
        shadeReach: 0.5,
        crease: [0.5, 0.42, 0.5],
      },
    };
  });
}
