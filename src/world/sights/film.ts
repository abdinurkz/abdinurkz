import { clamp, smoothstep, TAU } from "../math";

/** The film that plays on the steppe: a leader that counts down, and then a rider under the moon. */
export const FILM = { width: 288, height: 512, rate: 14, length: 15 };

type Pen = CanvasRenderingContext2D;
const { width: W, height: H } = FILM;
const LEADER = 3;

function leader(g: Pen, t: number, family: string) {
  const [cx, cy] = [W / 2, H / 2];
  g.fillStyle = "#e9d3a4";
  g.fillRect(0, 0, W, H);
  const part = t % 1;
  g.fillStyle = "#cfae74";
  g.beginPath();
  g.moveTo(cx, cy);
  g.arc(cx, cy, H, -Math.PI / 2, -Math.PI / 2 + part * TAU);
  g.fill();
  g.strokeStyle = "#4a2418";
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(0, cy);
  g.lineTo(W, cy);
  g.moveTo(cx, 0);
  g.lineTo(cx, H);
  g.moveTo(cx, cy);
  g.lineTo(cx + Math.sin(part * TAU) * H, cy - Math.cos(part * TAU) * H);
  g.stroke();
  g.lineWidth = 5;
  for (const r of [92, 108]) {
    g.beginPath();
    g.arc(cx, cy, r, 0, TAU);
    g.stroke();
  }
  g.fillStyle = "#4a2418";
  g.font = `800 150px ${family}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(String(LEADER - Math.floor(t)), cx, cy + 10);
}

/** A leg from the hip, with a knee. Angles are measured from straight down. */
function leg(g: Pen, x: number, y: number, hip: number, knee: number, size: number) {
  const kx = x + Math.sin(hip) * 21 * size;
  const ky = y + Math.cos(hip) * 21 * size;
  const fx = kx + Math.sin(hip - knee) * 22 * size;
  const fy = ky + Math.cos(hip - knee) * 22 * size;
  g.lineWidth = 9 * size;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(kx, ky);
  g.stroke();
  g.lineWidth = 5.4 * size;
  g.beginPath();
  g.moveTo(kx, ky);
  g.lineTo(fx, fy);
  g.lineTo(fx + 5 * size, fy + 2 * size);
  g.stroke();
}

/** A horse at full gallop, with a rider who holds a lantern. */
function rider(g: Pen, x: number, y: number, time: number) {
  const p = (time * 2.1) % 1;
  const swing = (shift: number, reach: number, lean: number) => Math.sin((p + shift) * TAU) * reach + lean;
  const fold = (shift: number) => 0.25 + 1.25 * Math.max(0, Math.cos((p + shift) * TAU));
  const bob = Math.sin(p * TAU) * 5;
  const pitch = Math.sin((p + 0.2) * TAU) * 0.07;
  g.save();
  g.translate(x, y + bob);
  g.rotate(pitch);
  g.strokeStyle = g.fillStyle = "#1d0c22";
  g.lineCap = g.lineJoin = "round";
  leg(g, 32, 12, swing(0.5, 0.85, 0.25), fold(0.5), 1);
  leg(g, 27, 13, swing(0.62, 0.85, 0.25), fold(0.62), 1);
  leg(g, -31, 9, swing(0, 0.8, -0.1), -fold(0.45) * 0.8, 1.06);
  leg(g, -36, 9, swing(0.1, 0.8, -0.1), -fold(0.55) * 0.8, 1.06);
  // The body, the neck and the head.
  g.beginPath();
  g.moveTo(-44, -8);
  g.bezierCurveTo(-30, -20, 14, -13, 30, -19);
  g.bezierCurveTo(40, -29, 50, -44, 60, -52);
  g.bezierCurveTo(64, -56, 71, -53, 74, -49);
  g.lineTo(88, -36);
  g.bezierCurveTo(89, -31, 84, -28, 80, -30);
  g.lineTo(67, -36);
  g.bezierCurveTo(60, -22, 52, 8, 34, 18);
  g.bezierCurveTo(12, 14, -10, 14, -30, 19);
  g.bezierCurveTo(-46, 18, -51, 4, -44, -8);
  g.fill();
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(64, -54);
  g.lineTo(63, -62);
  g.stroke();
  // The mane and the tail stream behind.
  const wind = (k: number) => Math.sin(time * 13 + k) * 4;
  g.beginPath();
  g.moveTo(60, -54);
  g.quadraticCurveTo(40, -58 + wind(0), 28, -46 + wind(1));
  g.quadraticCurveTo(34, -40, 24, -30 + wind(2));
  g.lineTo(36, -20);
  g.fill();
  g.beginPath();
  g.moveTo(-43, -7);
  g.bezierCurveTo(-62, -20, -74, -8 + wind(3), -92, -14 + wind(4));
  g.bezierCurveTo(-76, 0 + wind(5), -62, 6, -44, 6);
  g.fill();
  // The rider leans into the wind.
  g.beginPath();
  g.moveTo(-14, -12);
  g.quadraticCurveTo(-13, -44, 12, -56);
  g.lineTo(22, -46);
  g.quadraticCurveTo(12, -30, 12, -12);
  g.fill();
  g.beginPath();
  g.moveTo(2, -52);
  g.quadraticCurveTo(-24, -50 + wind(1), -46, -36 + wind(2) * 1.6);
  g.quadraticCurveTo(-28, -30 + wind(3), -12, -18);
  g.fill();
  g.beginPath();
  g.arc(21, -64, 12.5, 0, TAU);
  g.fill();
  g.beginPath();
  g.moveTo(5, -69);
  g.quadraticCurveTo(12, -80, 19, -92);
  g.quadraticCurveTo(30, -82, 37, -67);
  g.fill();
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(14, -48);
  g.lineTo(38, -46);
  g.stroke();
  g.lineWidth = 2.6;
  g.beginPath();
  g.moveTo(36, -44);
  g.lineTo(46, -78);
  g.lineTo(54, -76);
  g.stroke();
  const glow = g.createRadialGradient(55, -68, 1, 55, -68, 34);
  glow.addColorStop(0, "#fff6d8");
  glow.addColorStop(0.2, "#ffd57e");
  glow.addColorStop(1, "rgba(255, 180, 80, 0)");
  g.fillStyle = glow;
  g.fillRect(20, -104, 72, 72);
  g.restore();
}

function hills(g: Pen, color: string, base: number, tall: number, shift: number, waves: number[]) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(0, H);
  for (let x = 0; x <= W; x += 6) {
    let y = 0;
    waves.forEach((w, i) => (y += Math.sin((x + shift) * w + i * 2.1) / (i + 1)));
    g.lineTo(x, base - (y * 0.5 + 0.5) * tall);
  }
  g.lineTo(W, H);
  g.fill();
}

function ride(g: Pen, t: number, time: number) {
  const sky = g.createLinearGradient(0, 0, 0, H * 0.72);
  sky.addColorStop(0, "#c14a2b");
  sky.addColorStop(0.55, "#f08a3c");
  sky.addColorStop(1, "#ffd795");
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  g.fillStyle = "#fff0c8";
  g.beginPath();
  g.arc(W * 0.58, 178, 74, 0, TAU);
  g.fill();
  // Birds cross the sun.
  g.strokeStyle = "#5a2230";
  g.lineWidth = 3;
  for (let i = 0; i < 3; i++) {
    const [x, y, f] = [((time * 16 + i * 26) % (W + 80)) - 40, 104 + i * 15, Math.sin(time * 7 + i) * 6];
    g.beginPath();
    g.moveTo(x - 11, y - f);
    g.quadraticCurveTo(x - 4, y - 5, x, y);
    g.quadraticCurveTo(x + 4, y - 5, x + 11, y - f);
    g.stroke();
  }
  hills(g, "#d2683a", 330, 70, time * 10, [0.018, 0.037]);
  hills(g, "#93374a", 372, 52, time * 32, [0.024, 0.051]);
  hills(g, "#4f1c3d", 420, 22, time * 90, [0.03, 0.07]);
  rider(g, W * 0.45 + Math.sin(time * 0.6) * 16, 372, time);
  hills(g, "#2a0f2b", 452, 16, time * 190, [0.05, 0.13]);
  // The film starts and ends in the dark.
  const dark = 1 - smoothstep(0, 0.5, t) * (1 - smoothstep(FILM.length - LEADER - 0.5, FILM.length - LEADER, t));
  g.fillStyle = `rgba(20, 6, 14, ${clamp(dark)})`;
  g.fillRect(0, 0, W, H);
}

/** Draws the picture at a moment of the film, in seconds. */
export function drawFilm(g: Pen, time: number, family: string) {
  const t = time % FILM.length;
  g.save();
  // The strip never hangs quite still.
  g.translate(0, Math.sin(time * 31) * 0.8);
  if (t < LEADER) leader(g, t, family);
  else ride(g, t - LEADER, time);
  g.restore();
}
