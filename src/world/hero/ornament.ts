import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type Texture } from "three";

/**
 * Felt patterns for Nur's clothes, drawn from the ram's-horn curls of Kazakh ornament.
 * Everything is painted once into canvases when the hero loads.
 */
type Paint = CanvasRenderingContext2D;

export const FELT = {
  wool: "#f3e4cb",
  red: "#d5322b",
  sky: "#0f93a8",
  deep: "#0b4f66",
  gold: "#f0b64a",
  ink: "#33201c",
};

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!] as const;
};

const texture = (c: HTMLCanvasElement): Texture => {
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = RepeatWrapping;
  t.anisotropy = 8;
  return t;
};

/** One pair of horns around a stem, drawn in a box of the given size with its base at the origin. */
export function horns(g: Paint, size: number, color: string, weight = 0.12) {
  g.save();
  g.scale(size, size);
  g.strokeStyle = color;
  g.lineWidth = weight;
  g.lineCap = "round";
  g.lineJoin = "round";
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(0, -0.36, s * 0.08, -0.56, s * 0.25, -0.72);
    g.bezierCurveTo(s * 0.44, -0.88, s * 0.62, -0.62, s * 0.5, -0.46);
    g.bezierCurveTo(s * 0.41, -0.35, s * 0.26, -0.42, s * 0.3, -0.54);
    g.stroke();
    g.beginPath();
    g.moveTo(0, -0.06);
    g.bezierCurveTo(s * 0.12, -0.02, s * 0.3, -0.06, s * 0.36, -0.17);
    g.stroke();
  }
  g.restore();
}

const diamond = (g: Paint, x: number, y: number, r: number, color: string) => {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x, y - r);
  g.lineTo(x + r * 0.72, y);
  g.lineTo(x, y + r);
  g.lineTo(x - r * 0.72, y);
  g.fill();
};

/** A repeating border of horns, facing up and down in turn. */
function border(g: Paint, x: number, y: number, w: number, h: number, count: number, ink: string, accent: string) {
  const step = w / count;
  for (let i = 0; i < count; i++) {
    const cx = x + step * (i + 0.5);
    g.save();
    g.translate(cx, i % 2 ? y + h * 0.13 : y + h * 0.87);
    if (i % 2) g.scale(1, -1);
    horns(g, h * 0.86, ink, 0.125);
    g.restore();
    diamond(g, x + step * i, y + h / 2, h * 0.13, accent);
  }
}

/** Flecks of wool, so that flat felt catches the light unevenly. */
function fleck(g: Paint, w: number, h: number, amount: number) {
  const image = g.getImageData(0, 0, w, h);
  const d = image.data;
  const size = amount / 2 ** 32;
  let seed = 7;
  for (let i = 0; i < d.length; i += 4) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    const n = seed * size;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  g.putImageData(image, 0, 0);
}

/** Draws the same pattern twice: in colour, and as the mask of threads that can glow. */
function pair(w: number, h: number, base: string, draw: (g: Paint, glow: boolean) => void) {
  const [color, g] = canvas(w, h);
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  draw(g, false);
  fleck(g, w, h, 16);
  const [mask, m] = canvas(w / 2, h / 2);
  m.fillStyle = "#000";
  m.fillRect(0, 0, w, h);
  m.scale(0.5, 0.5);
  draw(m, true);
  return { map: texture(color), glow: texture(mask) };
}

export function coatPattern(scale = 1) {
  const [w, h] = [2048 * scale, 1024 * scale];
  return pair(w, h, FELT.wool, (g, glow) => {
    g.save();
    g.scale(scale, scale);
    const fill = (c: string) => (glow ? "#000" : c);
    const line = (c: string) => (glow ? "#fff" : c);
    // Hem. The bottom of the coat is the bottom of the image.
    g.fillStyle = fill(FELT.red);
    g.fillRect(0, 884, 2048, 104);
    g.fillStyle = line(FELT.gold);
    g.fillRect(0, 876, 2048, 9);
    border(g, 0, 890, 2048, 92, 26, line(FELT.wool), line(FELT.gold));
    // Front edges, either side of the opening.
    for (const s of [-1, 1]) {
      const cx = 1024 + s * 48;
      g.fillStyle = fill(FELT.red);
      g.beginPath();
      g.moveTo(1024 + s * 2, 40);
      g.lineTo(1024 + s * 66, 40);
      g.lineTo(1024 + s * 70, 560);
      g.lineTo(1024 + s * 124, 884);
      g.lineTo(1024 + s * 2, 884);
      g.fill();
      g.strokeStyle = line(FELT.gold);
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo(1024 + s * 66, 40);
      g.lineTo(1024 + s * 70, 560);
      g.lineTo(1024 + s * 124, 884);
      g.stroke();
      for (let i = 0; i < 9; i++) {
        const y = 96 + i * 88;
        const x = cx - s * 14 + s * Math.max(0, (y - 560) / 324) * 40;
        g.save();
        g.translate(x, y + 30);
        horns(g, 50, line(FELT.wool), 0.13);
        g.restore();
      }
    }
    // A sun on the back.
    for (const x of [0, 2048]) {
      g.save();
      g.translate(x, 690);
      for (let i = 0; i < 8; i++) {
        g.save();
        g.rotate((i / 8) * Math.PI * 2);
        g.translate(0, -34);
        horns(g, 92, line(i % 2 ? FELT.sky : FELT.red), 0.115);
        g.restore();
      }
      g.fillStyle = line(FELT.gold);
      g.beginPath();
      g.arc(0, 0, 25, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    g.restore();
  });
}

export function cuffPattern() {
  return pair(1024, 512, FELT.wool, (g, glow) => {
    g.fillStyle = glow ? "#000" : FELT.sky;
    g.fillRect(0, 354, 1024, 130);
    g.fillStyle = glow ? "#fff" : FELT.gold;
    g.fillRect(0, 344, 1024, 11);
    border(g, 0, 366, 1024, 106, 12, glow ? "#fff" : FELT.wool, glow ? "#fff" : FELT.gold);
  });
}

export function crownPattern() {
  return pair(1536, 768, FELT.sky, (g, glow) => {
    const line = (c: string) => (glow ? "#fff" : c);
    for (let i = 0; i < 6; i++) {
      const cx = ((i + 0.5) / 6) * 1536;
      g.save();
      g.translate(cx, 520);
      horns(g, 215, line(FELT.wool), 0.085);
      g.restore();
      diamond(g, cx, 280, 26, line(FELT.gold));
      g.strokeStyle = glow ? "#000" : FELT.deep;
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo((i / 6) * 1536, 0);
      g.lineTo((i / 6) * 1536, 768);
      g.stroke();
    }
  });
}

export function bagPattern() {
  return pair(1024, 1024, FELT.red, (g, glow) => {
    const line = (c: string) => (glow ? "#fff" : c);
    g.fillStyle = glow ? "#000" : FELT.deep;
    g.fillRect(0, 610, 1024, 414);
    for (let i = 0; i < 9; i++) {
      g.fillStyle = glow ? "#000" : i % 2 ? FELT.gold : FELT.wool;
      g.fillRect(0, 640 + i * 40, 1024, 9);
    }
    g.save();
    g.translate(512, 500);
    horns(g, 330, line(FELT.wool), 0.1);
    g.scale(1, -1);
    g.translate(0, 20);
    horns(g, 150, line(FELT.gold), 0.12);
    g.restore();
    for (const x of [190, 834]) {
      g.save();
      g.translate(x, 420);
      horns(g, 150, line(FELT.gold), 0.12);
      g.restore();
    }
  });
}

/** Barred feathers. */
export function plumePattern() {
  const [c, g] = canvas(256, 256);
  g.fillStyle = "#f7ead2";
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = "#6b3a22";
  for (let i = 0; i < 6; i++) g.fillRect(0, 14 + i * 40, 256, 15);
  return texture(c);
}

/** A small sun for the lid of the laptop. */
export function sunPattern() {
  const [c, g] = canvas(256, 256);
  g.fillStyle = "#000";
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = "#fff";
  g.translate(128, 128);
  g.beginPath();
  g.arc(0, 0, 25, 0, Math.PI * 2);
  g.fill();
  for (let i = 0; i < 12; i++) {
    g.rotate(Math.PI / 6);
    g.beginPath();
    g.ellipse(0, -43, 4.5, 11, 0, 0, Math.PI * 2);
    g.fill();
  }
  return texture(c);
}
